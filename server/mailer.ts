import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer, { type Transporter } from 'nodemailer';
import { DATA_DIR, newId } from './store.js';
import type { MailLogRecord, MailLogType, SmtpSettingsPublic } from '../src/lib/types.js';

export interface SmtpConfigStored {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromEmail: string;
  fromName: string;
  updatedAt: string;
  updatedBy: string;
}

export interface EffectiveSmtpConfig {
  configured: boolean;
  source: 'admin_panel' | 'env' | 'none';
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromEmail: string;
  fromName: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface VerificationTokenEntry {
  tokenHash: string;
  uid: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  used: boolean;
  usedAt: string | null;
}

interface VerifiedUserEntry {
  uid: string;
  email: string;
  verifiedAt: string;
  method: 'smtp';
}

const DEFAULT_MAIL_FROM_NAME = 'APQORA (HackifyPro)';
const MAX_MAIL_LOGS = 500;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const memorySmtpOverrides = new Map<string, SmtpConfigStored>();

function getDataDir(): string {
  return process.env.APQORA_DATA_DIR ? path.resolve(process.env.APQORA_DATA_DIR) : DATA_DIR;
}

function getSmtpFile(): string {
  return path.join(getDataDir(), 'smtp-settings.json');
}

function getMailLogsFile(): string {
  return path.join(getDataDir(), 'mail-logs.json');
}

function getVerificationTokensFile(): string {
  return path.join(getDataDir(), 'email-verifications.json');
}

function getVerifiedUsersFile(): string {
  return path.join(getDataDir(), 'verified-users.json');
}

function ensureDir(filePath: string): boolean {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, value: unknown): boolean {
  try {
    if (!ensureDir(filePath)) return false;
    const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, filePath);
    return true;
  } catch {
    return false;
  }
}

export function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripQuotes(value: string): string {
  const trimmed = String(value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function parseFromAddress(
  rawFrom: string,
  fallbackEmail: string,
  fallbackName = DEFAULT_MAIL_FROM_NAME
): { fromEmail: string; fromName: string } {
  const cleaned = stripQuotes(rawFrom);
  if (!cleaned) {
    return { fromEmail: stripQuotes(fallbackEmail), fromName: stripQuotes(fallbackName) || DEFAULT_MAIL_FROM_NAME };
  }
  const match = cleaned.match(/^(.*?)<([^<>]+)>$/);
  if (match) {
    const parsedName = stripQuotes(match[1]).replace(/[\r\n"<>]/g, '').trim();
    const parsedEmail = match[2].trim();
    return {
      fromEmail: parsedEmail || stripQuotes(fallbackEmail),
      fromName: parsedName || stripQuotes(fallbackName) || DEFAULT_MAIL_FROM_NAME,
    };
  }
  return {
    fromEmail: cleaned,
    fromName: stripQuotes(fallbackName) || DEFAULT_MAIL_FROM_NAME,
  };
}

function parseBool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const v = stripQuotes(value).toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes') return true;
    if (v === 'false' || v === '0' || v === 'no') return false;
  }
  return fallback;
}

function parsePort(value: unknown, fallback = 587): number {
  const n = Number(stripQuotes(String(value ?? '')));
  if (!Number.isFinite(n) || n < 1 || n > 65535) return fallback;
  return Math.round(n);
}

function loadStoredSmtp(): SmtpConfigStored | null {
  const file = getSmtpFile();
  const parsed = fs.existsSync(file) ? readJson<Partial<SmtpConfigStored> | null>(file, null) : null;
  if (!parsed || typeof parsed !== 'object') {
    return memorySmtpOverrides.get(file) ?? null;
  }
  return {
    host: String(parsed.host || '').trim(),
    port: parsePort(parsed.port, 587),
    secure: parseBool(parsed.secure, parsePort(parsed.port, 587) === 465),
    user: String(parsed.user || '').trim(),
    password: String(parsed.password || ''),
    fromEmail: String(parsed.fromEmail || '').trim(),
    fromName: String(parsed.fromName || DEFAULT_MAIL_FROM_NAME).trim() || DEFAULT_MAIL_FROM_NAME,
    updatedAt: String(parsed.updatedAt || new Date(0).toISOString()),
    updatedBy: String(parsed.updatedBy || 'admin'),
  };
}

export function getEffectiveSmtpConfig(): EffectiveSmtpConfig {
  const stored = loadStoredSmtp();
  const envHost = stripQuotes(String(process.env.SMTP_HOST || ''));
  const envPort = parsePort(process.env.SMTP_PORT, 587);
  const rawEnvSecure =
    process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== ''
      ? parseBool(process.env.SMTP_SECURE, envPort === 465)
      : envPort === 465;
  // Port 465 always requires implicit SSL/TLS; auto-correct accidental SMTP_SECURE=false on 465
  const envSecure = envPort === 465 ? true : envPort === 587 ? false : rawEnvSecure;
  const envUser = stripQuotes(String(process.env.SMTP_USER || ''));
  const envPassword = stripQuotes(String(process.env.SMTP_PASSWORD || process.env.SMTP_PASS || ''));
  const envFromNameFallback =
    stripQuotes(String(process.env.SMTP_FROM_NAME || '')) || DEFAULT_MAIL_FROM_NAME;
  const parsedEnvFrom = parseFromAddress(
    String(process.env.SMTP_FROM || ''),
    envUser,
    envFromNameFallback
  );

  if (stored && stored.host) {
    const port = stored.port || envPort;
    const secure = port === 465 ? true : stored.secure;
    const user = stored.user || '';
    const password = stored.password || '';
    const parsedStoredFrom = parseFromAddress(
      stored.fromEmail,
      user || parsedEnvFrom.fromEmail,
      stored.fromName || parsedEnvFrom.fromName
    );
    const fromEmail = parsedStoredFrom.fromEmail;
    const configured = Boolean(stored.host && fromEmail && (!user || password));
    return {
      configured,
      source: 'admin_panel',
      host: stored.host,
      port,
      secure,
      user,
      password,
      fromEmail,
      fromName: parsedStoredFrom.fromName,
      updatedAt: stored.updatedAt,
      updatedBy: stored.updatedBy,
    };
  }

  if (envHost) {
    const fromEmail = parsedEnvFrom.fromEmail;
    const configured = Boolean(envHost && fromEmail && (!envUser || envPassword));
    return {
      configured,
      source: 'env',
      host: envHost,
      port: envPort,
      secure: envSecure,
      user: envUser,
      password: envPassword,
      fromEmail,
      fromName: parsedEnvFrom.fromName,
      updatedAt: null,
      updatedBy: null,
    };
  }

  return {
    configured: false,
    source: 'none',
    host: '',
    port: 587,
    secure: false,
    user: '',
    password: '',
    fromEmail: '',
    fromName: DEFAULT_MAIL_FROM_NAME,
    updatedAt: null,
    updatedBy: null,
  };
}

export function getPublicSmtpStatus(): SmtpSettingsPublic {
  const cfg = getEffectiveSmtpConfig();
  return {
    configured: cfg.configured,
    source: cfg.source,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    user: cfg.user,
    hasPassword: Boolean(cfg.password),
    fromEmail: cfg.fromEmail,
    fromName: cfg.fromName,
    updatedAt: cfg.updatedAt,
    updatedBy: cfg.updatedBy,
  };
}

export interface SaveSmtpInput {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password?: string;
  clearPassword?: boolean;
  fromEmail: string;
  fromName: string;
}

export function saveSmtpSettings(input: SaveSmtpInput, actorEmail: string): SmtpSettingsPublic {
  const existing = loadStoredSmtp();
  const nextPassword = input.clearPassword
    ? ''
    : input.password && input.password.length > 0
    ? input.password
    : existing?.password || '';

  const record: SmtpConfigStored = {
    host: input.host.trim(),
    port: parsePort(input.port, 587),
    secure: Boolean(input.secure),
    user: input.user.trim(),
    password: nextPassword,
    fromEmail: input.fromEmail.trim(),
    fromName: input.fromName.trim() || DEFAULT_MAIL_FROM_NAME,
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail,
  };

  const file = getSmtpFile();
  memorySmtpOverrides.set(file, record);
  writeJsonAtomic(file, record);
  return getPublicSmtpStatus();
}

function createTransporter(cfg: EffectiveSmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

function formatFromHeader(cfg: EffectiveSmtpConfig): string {
  const safeName = cfg.fromName.replace(/[\r\n"<>]/g, '').trim() || DEFAULT_MAIL_FROM_NAME;
  const email = cfg.fromEmail.replace(/[\r\n<>]/g, '').trim();
  return `"${safeName}" <${email}>`;
}

export function buildBrandedEmail(options: {
  preheader?: string;
  heading: string;
  bodyText: string;
  actionLabel?: string;
  actionUrl?: string;
  footerNote?: string;
}): { html: string; text: string } {
  const safeHeading = escapeHtml(options.heading);
  const safeBodyHtml = escapeHtml(options.bodyText).replace(/\r?\n/g, '<br />');
  const safePreheader = escapeHtml(options.preheader || options.heading);
  const safeFooter = escapeHtml(
    options.footerNote || 'APQORA is a product of HackifyPro. Turn Any Website Into an Android App.'
  );

  const validActionUrl =
    options.actionUrl && /^https?:\/\//i.test(options.actionUrl) ? options.actionUrl : null;
  const actionBlock =
    validActionUrl && options.actionLabel
      ? `<div style="margin:24px 0;">
          <a href="${escapeHtml(validActionUrl)}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
            ${escapeHtml(options.actionLabel)}
          </a>
        </div>
        <p style="font-size:12px;color:#64748b;word-break:break-all;margin:0 0 16px;">
          If the button does not work, copy and paste this link into your browser:<br />
          <a href="${escapeHtml(validActionUrl)}" style="color:#047857;">${escapeHtml(validActionUrl)}</a>
        </p>`
      : '';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeHeading}</title>
  </head>
  <body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <span style="display:none;max-height:0;overflow:hidden;">${safePreheader}</span>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="background:#0f172a;padding:20px 28px;">
                <span style="font-size:18px;font-weight:800;letter-spacing:0.12em;color:#ffffff;">APQORA</span>
                <span style="font-size:12px;color:#94a3b8;margin-left:10px;">by HackifyPro</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#0f172a;">${safeHeading}</h1>
                <div style="font-size:14px;line-height:1.65;color:#334155;">${safeBodyHtml}</div>
                ${actionBlock}
              </td>
            </tr>
            <tr>
              <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;font-size:12px;color:#64748b;">
                ${safeFooter}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textParts = [options.heading, '', options.bodyText];
  if (validActionUrl && options.actionLabel) {
    textParts.push('', `${options.actionLabel}: ${validActionUrl}`);
  }
  textParts.push(
    '',
    '---',
    options.footerNote || 'APQORA is a product of HackifyPro. Turn Any Website Into an Android App.'
  );

  return { html, text: textParts.join('\n') };
}

export function listMailLogs(limit = 200): MailLogRecord[] {
  const logs = readJson<MailLogRecord[]>(getMailLogsFile(), []);
  return Array.isArray(logs) ? logs.slice(0, limit) : [];
}

function appendMailLog(entry: MailLogRecord): void {
  const existing = readJson<MailLogRecord[]>(getMailLogsFile(), []);
  const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_MAIL_LOGS);
  writeJsonAtomic(getMailLogsFile(), next);
}

export async function sendMailAndLog(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
  type: MailLogType;
  actorEmail: string;
}): Promise<MailLogRecord> {
  const cfg = getEffectiveSmtpConfig();
  const baseLog: MailLogRecord = {
    id: newId('mail'),
    to: options.to.trim().toLowerCase(),
    subject: options.subject.trim().slice(0, 200),
    type: options.type,
    status: 'failed',
    error: null,
    messageId: null,
    actorEmail: options.actorEmail,
    sentAt: new Date().toISOString(),
  };

  if (!cfg.configured) {
    const failed: MailLogRecord = {
      ...baseLog,
      error: 'SMTP server is not configured yet. Configure SMTP in Admin → Mail & SMTP or backend environment variables.',
    };
    appendMailLog(failed);
    return failed;
  }

  try {
    const transporter = createTransporter(cfg);
    const info = await transporter.sendMail({
      from: formatFromHeader(cfg),
      to: baseLog.to,
      subject: baseLog.subject,
      text: options.text,
      html: options.html,
    });
    const sent: MailLogRecord = {
      ...baseLog,
      status: 'sent',
      messageId: info.messageId || null,
    };
    appendMailLog(sent);
    return sent;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed.';
    const failed: MailLogRecord = {
      ...baseLog,
      error: message.slice(0, 400),
    };
    appendMailLog(failed);
    return failed;
  }
}

export async function testSmtpConnection(options: {
  testRecipient?: string;
  actorEmail: string;
}): Promise<{ ok: boolean; verified: boolean; testMail?: MailLogRecord; error?: string }> {
  const cfg = getEffectiveSmtpConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      verified: false,
      error: 'SMTP settings are incomplete. Provide host, port, from email, and credentials if required.',
    };
  }

  try {
    const transporter = createTransporter(cfg);
    await transporter.verify();
  } catch (err) {
    return {
      ok: false,
      verified: false,
      error: err instanceof Error ? err.message : 'Unable to connect or authenticate with SMTP server.',
    };
  }

  if (options.testRecipient && options.testRecipient.trim()) {
    const emailContent = buildBrandedEmail({
      heading: 'APQORA SMTP Connection Verified',
      bodyText: `This is a real test email sent from your APQORA Admin Console via ${cfg.host}:${cfg.port}.\n\nYour SMTP configuration is working properly.`,
      footerNote: 'Sent as an SMTP test from APQORA (a product of HackifyPro).',
    });
    const log = await sendMailAndLog({
      to: options.testRecipient.trim(),
      subject: 'APQORA SMTP Test Email',
      text: emailContent.text,
      html: emailContent.html,
      type: 'smtp_test',
      actorEmail: options.actorEmail,
    });
    return {
      ok: log.status === 'sent',
      verified: true,
      testMail: log,
      error: log.error || undefined,
    };
  }

  return { ok: true, verified: true };
}

// ---------------------------------------------------------------------------
// Cryptographic SMTP Email Verification Token Store
// ---------------------------------------------------------------------------

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createVerificationToken(uid: string, email: string): {
  rawToken: string;
  expiresAt: string;
} {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const expiresAt = new Date(now + VERIFICATION_TTL_MS).toISOString();

  const existing = readJson<Record<string, VerificationTokenEntry>>(getVerificationTokensFile(), {});
  // Prune expired or previously used tokens for this user
  const next: Record<string, VerificationTokenEntry> = {};
  for (const [key, entry] of Object.entries(existing)) {
    const isExpired = Date.parse(entry.expiresAt) <= now;
    if (!isExpired && entry.uid !== uid) {
      next[key] = entry;
    }
  }
  next[tokenHash] = {
    tokenHash,
    uid,
    email: email.trim().toLowerCase(),
    createdAt: new Date(now).toISOString(),
    expiresAt,
    used: false,
    usedAt: null,
  };
  writeJsonAtomic(getVerificationTokensFile(), next);
  return { rawToken, expiresAt };
}

export function consumeVerificationToken(rawToken: string): {
  ok: boolean;
  uid?: string;
  email?: string;
  error?: string;
} {
  const trimmed = String(rawToken || '').trim();
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(trimmed)) {
    return { ok: false, error: 'Invalid verification token format.' };
  }

  const tokenHash = hashToken(trimmed);
  const tokens = readJson<Record<string, VerificationTokenEntry>>(getVerificationTokensFile(), {});
  const entry = tokens[tokenHash];
  if (!entry) {
    return { ok: false, error: 'Verification link is invalid or has already been replaced.' };
  }
  if (entry.used) {
    return { ok: false, error: 'This verification link has already been used.' };
  }
  if (Date.parse(entry.expiresAt) <= Date.now()) {
    return { ok: false, error: 'This verification link has expired. Please request a new one.' };
  }

  const nowIso = new Date().toISOString();
  entry.used = true;
  entry.usedAt = nowIso;
  tokens[tokenHash] = entry;
  writeJsonAtomic(getVerificationTokensFile(), tokens);

  const verifiedUsers = readJson<Record<string, VerifiedUserEntry>>(getVerifiedUsersFile(), {});
  verifiedUsers[entry.uid] = {
    uid: entry.uid,
    email: entry.email,
    verifiedAt: nowIso,
    method: 'smtp',
  };
  writeJsonAtomic(getVerifiedUsersFile(), verifiedUsers);

  return { ok: true, uid: entry.uid, email: entry.email };
}

export function isUserSmtpVerified(uid?: string | null): boolean {
  if (!uid) return false;
  const verifiedUsers = readJson<Record<string, VerifiedUserEntry>>(getVerifiedUsersFile(), {});
  return Boolean(verifiedUsers[uid]);
}
