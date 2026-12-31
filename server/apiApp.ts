import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response, type NextFunction } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { ARTIFACTS_DIR, DATA_DIR, newId } from './store.js';
import {
  analyzeWebsiteSafely,
  createRateLimiter,
  resolveSafeChildPath,
} from './security.js';
import { generateAndroidProjectZip } from './androidGenerator.js';
import {
  compileSignedApkLocally,
  dispatchToExternalWorker,
} from './apkBuilder.js';
import {
  dispatchCircleCiBuild,
  downloadCircleCiArtifactByJob,
  getCircleCiConfig,
  makeSignedPipelineRef,
  parseSignedCircleToken,
  parseSignedPipelineRef,
  pollCircleCiBuild,
} from './circleciBuilder.js';
import {
  dispatchGitHubActionsBuild,
  downloadAndExtractGhArtifact,
  getGitHubActionsConfig,
  parseSignedGhToken,
  pollGitHubActionsBuild,
} from './githubActionsBuilder.js';
import { probeEnvironment } from './workerProbe.js';
import {
  buildBrandedEmail,
  consumeVerificationToken,
  createVerificationToken,
  getEffectiveSmtpConfig,
  getPublicSmtpStatus,
  isUserSmtpVerified,
  listMailLogs,
  saveSmtpSettings,
  sendMailAndLog,
  testSmtpConnection,
} from './mailer.js';
import {
  getFirebaseProjectId,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from './firebaseAuth.js';
import {
  isValidHexColor,
  isValidPackageName,
  isValidSemver,
  isValidVersionCode,
  isValidWebsiteUrl,
} from '../src/lib/validation.js';
import {
  isBootstrappedSuperAdminEmail,
  type AppConfig,
  type BuildLogEntry,
} from '../src/lib/types.js';

declare global {
  namespace Express {
    interface Request {
      firebaseUser?: VerifiedFirebaseUser;
      firebaseIdToken?: string;
    }
  }
}

interface ArtifactIndexEntry {
  token: string;
  buildId: string;
  appId: string;
  userId: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode?: number;
  artifactType: 'signed_apk' | 'gradle_project_zip';
  artifactFilename: string;
  artifactRelativePath: string;
  artifactSizeBytes: number;
  sha256Checksum: string;
  iconDataUrl?: string | null;
  apkVerified?: boolean;
  signerFingerprint?: string | null;
  downloadCount: number;
  lastDownloadedAt: string | null;
  revoked?: boolean;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revokedReason?: string | null;
  createdAt: string;
}

interface SourceExportEntry {
  token: string;
  buildId: string;
  userId: string;
  filename: string;
  relativePath: string;
  sizeBytes: number;
  sha256Checksum: string;
  createdAt: string;
}

const ARTIFACT_INDEX_FILE = path.join(DATA_DIR, 'artifacts-index.json');
const SOURCE_EXPORT_INDEX_FILE = path.join(DATA_DIR, 'source-exports-index.json');

function ensureArtifactDirs(): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(ARTIFACTS_DIR)) fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, value: unknown): boolean {
  try {
    if (!ensureArtifactDirs()) return false;
    const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
    return true;
  } catch {
    return false;
  }
}

function loadArtifactIndex(): Record<string, ArtifactIndexEntry> {
  return readJsonFile<Record<string, ArtifactIndexEntry>>(ARTIFACT_INDEX_FILE, {});
}

function saveArtifactIndex(index: Record<string, ArtifactIndexEntry>): void {
  writeJsonAtomic(ARTIFACT_INDEX_FILE, index);
}

function loadSourceExports(): Record<string, SourceExportEntry> {
  return readJsonFile<Record<string, SourceExportEntry>>(SOURCE_EXPORT_INDEX_FILE, {});
}

function saveSourceExports(index: Record<string, SourceExportEntry>): void {
  writeJsonAtomic(SOURCE_EXPORT_INDEX_FILE, index);
}

function readFirestoreDbId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { firestoreDatabaseId?: string };
      return cfg.firestoreDatabaseId || '(default)';
    }
  } catch {
    // ignore
  }
  return '(default)';
}

const DEFAULT_PORT = Number(process.env.PORT || 3000);
const PERMISSION_KEYS = [
  'internet',
  'camera',
  'microphone',
  'location',
  'contacts',
  'notifications',
  'file_access',
  'media_access',
  'network_state',
  'vibrate',
  'biometric',
] as const;

const appConfigSchema = z.object({
  websiteUrl: z.string().min(4).max(500),
  appName: z.string().trim().min(2).max(60),
  packageName: z
    .string()
    .trim()
    .min(5)
    .max(150)
    .refine(isValidPackageName, 'Invalid Android package name (e.g., com.company.app)'),
  versionName: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .refine(isValidSemver, 'Use semantic versioning (e.g., 1.0.0)'),
  versionCode: z.number().int().refine(isValidVersionCode, 'Version code must be an integer >= 1'),
  orientation: z.enum(['portrait', 'landscape', 'sensor']),
  statusBarStyle: z.enum(['light', 'dark', 'auto']),
  statusBarColor: z.string().refine(isValidHexColor, 'Use 6-digit hex color'),
  navigationBarColor: z.string().refine(isValidHexColor, 'Use 6-digit hex color'),
  themeMode: z.enum(['light', 'dark', 'system']),
  splashBgColor: z.string().refine(isValidHexColor, 'Use 6-digit hex color'),
  splashDurationMs: z.number().int().min(0).max(5000),
  splashTagline: z.string().max(120),
  iconDataUrl: z.string().max(500_000).nullable().optional().default(null),
  permissions: z.array(z.enum(PERMISSION_KEYS)).min(1),
  externalLinkHandling: z.enum(['in_app_browser', 'system_browser', 'block']),
  backButtonBehavior: z.enum(['history_then_exit', 'confirm_exit', 'reload_home']),
  fileUploadEnabled: z.boolean(),
  fileDownloadEnabled: z.boolean(),
  shareSheetEnabled: z.boolean(),
  pullToRefreshEnabled: z.boolean(),
  deepLinkScheme: z.string().max(32),
  deepLinkHost: z.string().max(150),
  offlineMessage: z.string().max(300),
  loadingIndicator: z.enum(['progress_bar', 'spinner', 'none']),
  pushNotificationsEnabled: z.boolean(),
  allowedOrigins: z.array(z.string().max(250)).max(20),
});

function getBaseUrl(req: Request): string {
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol || 'http';
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0] ||
    req.headers.host ||
    `localhost:${DEFAULT_PORT}`;
  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    return `${proto}://${host}`;
  }
  if (process.env.APP_URL && /^https?:\/\//.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  return `${proto}://${host}`;
}

async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const idToken = header.slice(7).trim();
  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified) {
    return res
      .status(401)
      .json({ error: 'Firebase session token is invalid or expired. Please sign in again.' });
  }
  req.firebaseUser = verified;
  req.firebaseIdToken = idToken;
  next();
}

function requireVerifiedEmail(req: Request, res: Response, next: NextFunction) {
  const fbUser = req.firebaseUser;
  if (!fbUser) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const verified =
    Boolean(fbUser.emailVerified) ||
    isUserSmtpVerified(fbUser.uid) ||
    isBootstrappedSuperAdminEmail(fbUser.email);
  if (!verified) {
    return res.status(403).json({
      error: 'Please verify your email address before analyzing websites or building apps.',
    });
  }
  next();
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  await requireFirebaseAuth(req, res, async () => {
    const user = req.firebaseUser;
    if (!user) return res.status(401).json({ error: 'Unauthorized.' });

    // Authorized bootstrapped super admin (still requires valid signed Firebase ID token)
    if (isBootstrappedSuperAdminEmail(user.email)) {
      return next();
    }

    // Check delegated admin document via Firestore REST using caller's own Bearer token
    const projectId = getFirebaseProjectId();
    const dbId = readFirestoreDbId();
    if (!projectId || !req.firebaseIdToken) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    try {
      const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(user.uid)}`;
      const r = await fetch(restUrl, {
        headers: { Authorization: `Bearer ${req.firebaseIdToken}` },
      });
      if (!r.ok) {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      const docJson = (await r.json()) as {
        fields?: { role?: { stringValue?: string } };
      };
      const role = docJson.fields?.role?.stringValue || '';
      if (role === 'super_admin' || role === 'admin' || role === 'support_admin') {
        return next();
      }
      return res.status(403).json({ error: 'Administrator privileges required.' });
    } catch {
      return res.status(403).json({ error: 'Unable to verify administrator privileges.' });
    }
  });
}

function logNow(level: BuildLogEntry['level'], stage: string, message: string): BuildLogEntry {
  return { timestamp: new Date().toISOString(), level, stage, message };
}

function formatAdminLink(baseUrl: string, e: ArtifactIndexEntry) {
  return {
    token: e.token,
    buildId: e.buildId,
    appId: e.appId,
    userId: e.userId,
    appName: e.appName,
    packageName: e.packageName,
    versionName: e.versionName,
    artifactType: e.artifactType,
    artifactFilename: e.artifactFilename,
    artifactSizeBytes: e.artifactSizeBytes,
    sha256Checksum: e.sha256Checksum,
    downloadCount: e.downloadCount,
    lastDownloadedAt: e.lastDownloadedAt,
    createdAt: e.createdAt,
    revoked: Boolean(e.revoked),
    revokedAt: e.revokedAt ?? null,
    revokedBy: e.revokedBy ?? null,
    revokedReason: e.revokedReason ?? null,
    publicPageUrl: `${baseUrl}/download/${e.token}`,
    directDownloadUrl: `${baseUrl}/api/downloads/${e.token}`,
    qrUrl: `${baseUrl}/api/downloads/${e.token}/qr`,
  };
}

/**
 * Shared Express API app used by both the standalone Node server (server.ts)
 * and Vercel Serverless Functions (api/index.ts). Contains zero Vite imports.
 */
export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Optional CORS for split frontend/backend hosting
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (allowedOrigins.length > 0) {
    app.use('/api', (req, res, next) => {
      const origin = String(req.headers.origin || '').replace(/\/+$/, '');
      if (origin && allowedOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        if (req.method === 'OPTIONS') return res.status(204).end();
      }
      next();
    });
  }

  const analyzeLimiter = createRateLimiter(25, 60_000);
  const buildLimiter = createRateLimiter(15, 60_000);
  const publicDownloadLimiter = createRateLimiter(60, 60_000);
  const verifyMailLimiter = createRateLimiter(5, 60_000);
  const adminMailLimiter = createRateLimiter(30, 60_000);

  function getFrontendBaseUrl(req: Request): string {
    const originHeader = String(req.headers.origin || '').trim().replace(/\/+$/, '');
    if (originHeader && allowedOrigins.includes(originHeader)) {
      return originHeader;
    }
    if (originHeader && req.headers.host && originHeader.includes(req.headers.host)) {
      return originHeader;
    }
    if (allowedOrigins.length > 0 && /^https?:\/\//.test(allowedOrigins[0])) {
      return allowedOrigins[0];
    }
    return getBaseUrl(req);
  }

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    const smtp = getEffectiveSmtpConfig();
    res.json({
      ok: true,
      service: 'APQORA',
      owner: 'HackifyPro',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
      smtpConfigured: smtp.configured,
      smtpSource: smtp.source,
      timestamp: new Date().toISOString(),
    });
  });

  // Check caller's verification status across Firebase Auth and server-side SMTP verification
  app.get('/api/auth/verification-status', requireFirebaseAuth, (req, res) => {
    const fbUser = req.firebaseUser!;
    const firebaseVerified = Boolean(fbUser.emailVerified);
    const smtpVerified = isUserSmtpVerified(fbUser.uid);
    const isAdminEmail = isBootstrappedSuperAdminEmail(fbUser.email);
    res.json({
      emailVerified: firebaseVerified || smtpVerified || isAdminEmail,
      firebaseVerified,
      smtpVerified,
      smtpConfigured: getEffectiveSmtpConfig().configured,
    });
  });

  // Send cryptographic verification email via configured SMTP server
  app.post('/api/auth/send-verification', requireFirebaseAuth, verifyMailLimiter, async (req, res) => {
    const fbUser = req.firebaseUser!;
    if (!fbUser.email) {
      return res.status(400).json({ error: 'Account has no email address associated with it.' });
    }
    const cfg = getEffectiveSmtpConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        error: 'SMTP server is not configured on this backend yet.',
        code: 'smtp_not_configured',
      });
    }

    const { rawToken } = createVerificationToken(fbUser.uid, fbUser.email);
    const frontendBase = getFrontendBaseUrl(req);
    const verifyUrl = `${frontendBase}/verify-email?token=${encodeURIComponent(rawToken)}`;

    const emailContent = buildBrandedEmail({
      preheader: 'Verify your APQORA email address to unlock your workspace.',
      heading: 'Verify your email address',
      bodyText: `Welcome to APQORA (a product of HackifyPro).\n\nClick the button below to verify ${fbUser.email} and unlock your dashboard and website-to-Android builder.\n\nThis verification link expires in 24 hours and can be used once.`,
      actionLabel: 'Verify Email Address',
      actionUrl: verifyUrl,
      footerNote: 'If you did not create an APQORA account, you can safely ignore this email.',
    });

    const log = await sendMailAndLog({
      to: fbUser.email,
      subject: 'Verify your APQORA account email',
      text: emailContent.text,
      html: emailContent.html,
      type: 'verification',
      actorEmail: 'system@apqora',
    });

    if (log.status !== 'sent') {
      return res.status(502).json({
        error: log.error || 'Failed to deliver verification email via SMTP.',
        code: 'smtp_send_failed',
      });
    }

    return res.json({ ok: true, provider: 'smtp', messageId: log.messageId });
  });

  // Public SMTP verification token endpoint (supports both JSON and browser redirect)
  app.get('/api/auth/verify-email', publicDownloadLimiter, (req, res) => {
    const token = String(req.query.token || '').trim();
    const wantsJson =
      req.query.format === 'json' || String(req.headers.accept || '').includes('application/json');
    const result = consumeVerificationToken(token);

    if (wantsJson) {
      if (!result.ok) {
        return res.status(400).json({ ok: false, error: result.error || 'Invalid verification link.' });
      }
      return res.json({ ok: true, email: result.email });
    }

    const base = getFrontendBaseUrl(req);
    if (!result.ok) {
      return res.redirect(
        302,
        `${base}/verify-email?verifyError=${encodeURIComponent(result.error || 'Invalid verification link.')}`
      );
    }
    return res.redirect(302, `${base}/verify-email?verified=1`);
  });

  // Live SSRF-protected website analysis (requires verified Firebase ID token & email)
  app.post('/api/analyze', requireFirebaseAuth, requireVerifiedEmail, analyzeLimiter, async (req, res) => {
    const schema = z.object({
      url: z.string().min(4).max(500),
      requireHttps: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid website URL.' });
    }
    try {
      const analysis = await analyzeWebsiteSafely(parsed.data.url, parsed.data.requireHttps);
      res.json({ analysis });
    } catch (error) {
      res
        .status(400)
        .json({ error: error instanceof Error ? error.message : 'Website analysis failed.' });
    }
  });

  // Real signed APK build endpoint — NEVER fakes an APK or substitutes a ZIP as the APK result!
  app.post('/api/build', requireFirebaseAuth, requireVerifiedEmail, buildLimiter, async (req, res) => {
    const bodySchema = z.object({
      appId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      config: appConfigSchema,
      requireHttps: z.boolean().optional().default(true),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid app configuration.' });
    }

    const urlCheck = isValidWebsiteUrl(parsed.data.config.websiteUrl, parsed.data.requireHttps);
    if (!urlCheck.valid || !urlCheck.normalized) {
      return res.status(400).json({ error: urlCheck.error || 'Invalid website URL.' });
    }

    const config: AppConfig = {
      ...parsed.data.config,
      websiteUrl: urlCheck.normalized,
      iconDataUrl: parsed.data.config.iconDataUrl ?? null,
    };

    const buildId = newId('bld');
    const startedAt = new Date().toISOString();
    const probe = await probeEnvironment();
    const externalWorkerUrl = (process.env.APQORA_BUILD_WORKER_URL || '').trim();
    const externalWorkerSecret = (process.env.APQORA_BUILD_WORKER_SECRET || '').trim();
    const cciConfig = getCircleCiConfig();
    const ghConfig = getGitHubActionsConfig();

    if (!(probe.canCompileRealApk && probe.canSignReleaseApk) && !externalWorkerUrl && (cciConfig || ghConfig)) {
      try {
        const dispatch = cciConfig
          ? await dispatchCircleCiBuild(buildId, config)
          : await dispatchGitHubActionsBuild(buildId, config);
        const queuedBuild = {
          id: buildId,
          appId: parsed.data.appId,
          userId: req.firebaseUser!.uid,
          appName: config.appName,
          packageName: config.packageName,
          versionName: config.versionName,
          versionCode: config.versionCode,
          websiteUrl: config.websiteUrl,
          permissions: config.permissions,
          status: 'queued' as const,
          artifactType: null,
          artifactFilename: null,
          artifactSizeBytes: null,
          sha256Checksum: null,
          downloadToken: null,
          downloadUrl: null,
          publicPageUrl: null,
          directDownloadUrl: null,
          downloadRevoked: false,
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
          downloadCount: 0,
          lastDownloadedAt: null,
          iconDataUrl: config.iconDataUrl,
          apkVerified: false,
          signerFingerprint: null,
          sourceExportToken: null,
          sourceExportUrl: null,
          workerMode: 'external_build_worker' as const,
          logs: dispatch.logs.slice(0, 80),
          errorMessage: null,
          startedAt,
          completedAt: null,
          createdAt: startedAt,
        };
        const trackingRef =
          cciConfig && 'pipelineId' in dispatch && dispatch.pipelineId
            ? makeSignedPipelineRef(dispatch.pipelineId, cciConfig.token)
            : null;
        return res.status(202).json({
          build: queuedBuild,
          trackingRef,
          probe: {
            canCompileRealApk: probe.canCompileRealApk,
            canSignReleaseApk: probe.canSignReleaseApk,
            externalWorkerConfigured: true,
          },
        });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Cloud APK build dispatch failed.';
        const failedBuild = {
          id: buildId,
          appId: parsed.data.appId,
          userId: req.firebaseUser!.uid,
          appName: config.appName,
          packageName: config.packageName,
          versionName: config.versionName,
          versionCode: config.versionCode,
          websiteUrl: config.websiteUrl,
          permissions: config.permissions,
          status: 'failed' as const,
          artifactType: null,
          artifactFilename: null,
          artifactSizeBytes: null,
          sha256Checksum: null,
          downloadToken: null,
          downloadUrl: null,
          publicPageUrl: null,
          directDownloadUrl: null,
          downloadRevoked: false,
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
          downloadCount: 0,
          lastDownloadedAt: null,
          iconDataUrl: config.iconDataUrl,
          apkVerified: false,
          signerFingerprint: null,
          sourceExportToken: null,
          sourceExportUrl: null,
          workerMode: 'external_build_worker' as const,
          logs: [
            logNow('info', 'init', `Requested APK build for ${config.packageName} v${config.versionName} (${config.versionCode}).`),
            logNow('error', 'worker', errorMessage),
          ],
          errorMessage,
          startedAt,
          completedAt: new Date().toISOString(),
          createdAt: startedAt,
        };
        return res.status(502).json({ error: errorMessage, build: failedBuild });
      }
    }

    if (!(probe.canCompileRealApk && probe.canSignReleaseApk) && !externalWorkerUrl) {
      const errorMessage =
        'Android APK build worker is not configured on this server. For free automatic APK builds without a server, set APQORA_GH_TOKEN and APQORA_GH_REPO (e.g. Barela08/APQORA) to use the included .github/workflows/build-apk.yml workflow. Alternatively, deploy /worker/Dockerfile and set APQORA_BUILD_WORKER_URL (and APQORA_BUILD_WORKER_SECRET). No fake APK was generated.';
      const failedBuild = {
        id: buildId,
        appId: parsed.data.appId,
        userId: req.firebaseUser!.uid,
        appName: config.appName,
        packageName: config.packageName,
        versionName: config.versionName,
        versionCode: config.versionCode,
        websiteUrl: config.websiteUrl,
        permissions: config.permissions,
        status: 'failed' as const,
        artifactType: null,
        artifactFilename: null,
        artifactSizeBytes: null,
        sha256Checksum: null,
        downloadToken: null,
        downloadUrl: null,
        publicPageUrl: null,
        directDownloadUrl: null,
        downloadRevoked: false,
        revokedAt: null,
        revokedBy: null,
        revokedReason: null,
        downloadCount: 0,
        lastDownloadedAt: null,
        iconDataUrl: config.iconDataUrl,
        apkVerified: false,
        signerFingerprint: null,
        sourceExportToken: null,
        sourceExportUrl: null,
        workerMode: 'unavailable' as const,
        logs: [
          logNow('info', 'init', `Requested signed APK build for ${config.packageName} v${config.versionName} (${config.versionCode}).`),
          logNow('info', 'probe', 'Checking local Android SDK/Gradle toolchain, GitHub Actions builder, and external worker configuration…'),
          logNow('error', 'worker', errorMessage),
        ],
        errorMessage,
        startedAt,
        completedAt: new Date().toISOString(),
        createdAt: startedAt,
      };
      return res.status(503).json({
        error: errorMessage,
        build: failedBuild,
        probe: {
          canCompileRealApk: probe.canCompileRealApk,
          canSignReleaseApk: probe.canSignReleaseApk,
          externalWorkerConfigured: false,
          githubActionsConfigured: false,
        },
      });
    }

    try {
      const compiled =
        probe.canCompileRealApk && probe.canSignReleaseApk
          ? await compileSignedApkLocally(buildId, config)
          : await dispatchToExternalWorker(externalWorkerUrl, externalWorkerSecret, buildId, config);

      const token = crypto.randomBytes(24).toString('base64url');
      const baseUrl = getBaseUrl(req);
      const publicPageUrl = `${baseUrl}/download/${token}`;
      const directDownloadUrl = `${baseUrl}/api/downloads/${token}`;
      const completedAt = new Date().toISOString();

      const index = loadArtifactIndex();
      index[token] = {
        token,
        buildId,
        appId: parsed.data.appId,
        userId: req.firebaseUser!.uid,
        appName: config.appName,
        packageName: config.packageName,
        versionName: config.versionName,
        versionCode: config.versionCode,
        artifactType: 'signed_apk',
        artifactFilename: compiled.filename,
        artifactRelativePath: compiled.relativePath,
        artifactSizeBytes: compiled.sizeBytes,
        sha256Checksum: compiled.sha256Checksum,
        iconDataUrl: config.iconDataUrl,
        apkVerified: compiled.apkVerified,
        signerFingerprint: compiled.signerFingerprint,
        downloadCount: 0,
        lastDownloadedAt: null,
        revoked: false,
        revokedAt: null,
        revokedBy: null,
        revokedReason: null,
        createdAt: completedAt,
      };
      saveArtifactIndex(index);

      return res.status(201).json({
        build: {
          id: buildId,
          appId: parsed.data.appId,
          userId: req.firebaseUser!.uid,
          appName: config.appName,
          packageName: config.packageName,
          versionName: config.versionName,
          versionCode: config.versionCode,
          websiteUrl: config.websiteUrl,
          permissions: config.permissions,
          status: 'completed' as const,
          artifactType: 'signed_apk' as const,
          artifactFilename: compiled.filename,
          artifactSizeBytes: compiled.sizeBytes,
          sha256Checksum: compiled.sha256Checksum,
          downloadToken: token,
          downloadUrl: publicPageUrl,
          publicPageUrl,
          directDownloadUrl,
          downloadRevoked: false,
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
          downloadCount: 0,
          lastDownloadedAt: null,
          iconDataUrl: config.iconDataUrl,
          apkVerified: compiled.apkVerified,
          signerFingerprint: compiled.signerFingerprint,
          sourceExportToken: null,
          sourceExportUrl: null,
          workerMode: compiled.workerMode,
          logs: compiled.logs.slice(0, 80),
          errorMessage: null,
          startedAt,
          completedAt,
          createdAt: startedAt,
        },
        probe: {
          canCompileRealApk: probe.canCompileRealApk,
          canSignReleaseApk: probe.canSignReleaseApk,
          externalWorkerConfigured: Boolean(externalWorkerUrl),
        },
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'APK compilation failed.';
      const failedBuild = {
        id: buildId,
        appId: parsed.data.appId,
        userId: req.firebaseUser!.uid,
        appName: config.appName,
        packageName: config.packageName,
        versionName: config.versionName,
        versionCode: config.versionCode,
        websiteUrl: config.websiteUrl,
        permissions: config.permissions,
        status: 'failed' as const,
        artifactType: null,
        artifactFilename: null,
        artifactSizeBytes: null,
        sha256Checksum: null,
        downloadToken: null,
        downloadUrl: null,
        publicPageUrl: null,
        directDownloadUrl: null,
        downloadRevoked: false,
        revokedAt: null,
        revokedBy: null,
        revokedReason: null,
        downloadCount: 0,
        lastDownloadedAt: null,
        iconDataUrl: config.iconDataUrl,
        apkVerified: false,
        signerFingerprint: null,
        sourceExportToken: null,
        sourceExportUrl: null,
        workerMode: externalWorkerUrl ? ('external_build_worker' as const) : ('android_sdk_worker' as const),
        logs: [
          logNow('info', 'init', `Started APK build for ${config.packageName} v${config.versionName}.`),
          logNow('error', 'build', errorMessage),
        ],
        errorMessage,
        startedAt,
        completedAt: new Date().toISOString(),
        createdAt: startedAt,
      };
      return res.status(502).json({ error: errorMessage, build: failedBuild });
    }
  });

  // Separate explicit developer export: Kotlin/Gradle source ZIP
  app.post('/api/builds/export-source', requireFirebaseAuth, requireVerifiedEmail, buildLimiter, async (req, res) => {
    const bodySchema = z.object({
      buildId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      config: appConfigSchema,
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid app configuration.' });
    }
    try {
      const result = await generateAndroidProjectZip(`${parsed.data.buildId}-src`, parsed.data.config);
      if (req.query.download === '1') {
        const fullPath = resolveSafeChildPath(ARTIFACTS_DIR, result.relativePath);
        if (!fullPath || !fs.existsSync(fullPath)) {
          return res.status(500).json({ error: 'Generated source archive could not be read.' });
        }
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename.replace(/"/g, '')}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-APQORA-SHA256', result.sha256Checksum);
        return res.sendFile(fullPath);
      }

      const token = crypto.randomBytes(20).toString('base64url');
      const index = loadSourceExports();
      index[token] = {
        token,
        buildId: parsed.data.buildId,
        userId: req.firebaseUser!.uid,
        filename: result.filename,
        relativePath: result.relativePath,
        sizeBytes: result.sizeBytes,
        sha256Checksum: result.sha256Checksum,
        createdAt: new Date().toISOString(),
      };
      saveSourceExports(index);

      const url = `${getBaseUrl(req)}/api/source-exports/${token}`;
      res.status(201).json({
        sourceExportToken: token,
        sourceExportUrl: url,
        filename: result.filename,
        sizeBytes: result.sizeBytes,
        sha256Checksum: result.sha256Checksum,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to export developer source project.',
      });
    }
  });

  app.get('/api/source-exports/:token', publicDownloadLimiter, (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid export token.' });
    }
    const index = loadSourceExports();
    const entry = index[token];
    if (!entry) {
      return res.status(404).json({ error: 'Developer source export not found.' });
    }
    const fullPath = resolveSafeChildPath(ARTIFACTS_DIR, entry.relativePath);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Source archive is unavailable on this host.' });
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${entry.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fullPath);
  });

  // Poll cloud build status for a queued/building APK (requires Firebase Auth + verified email)
  app.get('/api/builds/:buildId/status', requireFirebaseAuth, requireVerifiedEmail, async (req, res) => {
    const buildId = String(req.params.buildId || '').trim();
    if (!/^bld_[a-zA-Z0-9_-]{4,64}$/.test(buildId)) {
      return res.status(400).json({ error: 'Invalid build ID.' });
    }
    const cciCfg = getCircleCiConfig();
    const useCircle = Boolean(cciCfg);
    const useGh = Boolean(getGitHubActionsConfig());
    if (!useCircle && !useGh) {
      return res.status(503).json({
        error: 'Cloud builder is not configured on this server.',
        status: 'unavailable',
      });
    }
    try {
      const rawRef = String(req.query.ref || '').trim();
      const pipelineIdHint =
        cciCfg && rawRef ? parseSignedPipelineRef(rawRef, cciCfg.token) : null;
      const result = useCircle
        ? await pollCircleCiBuild(buildId, pipelineIdHint)
        : await pollGitHubActionsBuild(buildId);
      if (result.status === 'completed' && result.artifact) {
        const { artifact } = result;
        const baseUrl = getBaseUrl(req);
        const publicPageUrl = `${baseUrl}/download/${artifact.downloadToken}`;
        const directDownloadUrl = `${baseUrl}/api/downloads/${artifact.downloadToken}`;
        const completedAt = artifact.metadata.completedAt || new Date().toISOString();

        const index = loadArtifactIndex();
        index[artifact.downloadToken] = {
          token: artifact.downloadToken,
          buildId,
          appId: '',
          userId: req.firebaseUser!.uid,
          appName: artifact.metadata.appName,
          packageName: artifact.metadata.packageName,
          versionName: artifact.metadata.versionName,
          versionCode: artifact.metadata.versionCode,
          artifactType: 'signed_apk',
          artifactFilename: artifact.filename,
          artifactRelativePath: artifact.relativePath,
          artifactSizeBytes: artifact.sizeBytes,
          sha256Checksum: artifact.sha256Checksum,
          iconDataUrl: null,
          apkVerified: artifact.apkVerified,
          signerFingerprint: artifact.signerFingerprint,
          downloadCount: index[artifact.downloadToken]?.downloadCount ?? 0,
          lastDownloadedAt: index[artifact.downloadToken]?.lastDownloadedAt ?? null,
          revoked: index[artifact.downloadToken]?.revoked ?? false,
          revokedAt: index[artifact.downloadToken]?.revokedAt ?? null,
          revokedBy: index[artifact.downloadToken]?.revokedBy ?? null,
          revokedReason: index[artifact.downloadToken]?.revokedReason ?? null,
          createdAt: completedAt,
        };
        saveArtifactIndex(index);

        return res.json({
          status: 'completed',
          progress: 100,
          stageLabel: 'APK ready!',
          signingMode: artifact.signingMode,
          logs: result.logs,
          errorMessage: null,
          artifact: {
            artifactType: 'signed_apk' as const,
            artifactFilename: artifact.filename,
            artifactSizeBytes: artifact.sizeBytes,
            sha256Checksum: artifact.sha256Checksum,
            downloadToken: artifact.downloadToken,
            downloadUrl: publicPageUrl,
            publicPageUrl,
            directDownloadUrl,
            apkVerified: artifact.apkVerified,
            signerFingerprint: artifact.signerFingerprint,
            signingMode: artifact.signingMode,
            completedAt,
          },
        });
      }

      return res.json({
        status: result.status,
        progress: result.progress,
        stageLabel: result.stageLabel,
        signingMode: null,
        logs: result.logs,
        errorMessage: result.errorMessage,
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to check build progress.',
      });
    }
  });

  // Helper to resolve stateless signed tokens (CircleCI cci_* or GitHub Actions gh_*) on cold serverless containers
  async function resolveRemoteArtifactByToken(token: string) {
    const cciCfg = getCircleCiConfig();
    if (cciCfg) {
      const jobNum = parseSignedCircleToken(token, cciCfg.token);
      if (jobNum) {
        return downloadCircleCiArtifactByJob(jobNum, cciCfg);
      }
    }
    const ghCfg = getGitHubActionsConfig();
    if (ghCfg) {
      const artifactId = parseSignedGhToken(token, ghCfg.token);
      if (artifactId) {
        return downloadAndExtractGhArtifact(artifactId, ghCfg);
      }
    }
    return null;
  }

  function isValidRemoteSignedToken(token: string): boolean {
    const cciCfg = getCircleCiConfig();
    if (cciCfg && parseSignedCircleToken(token, cciCfg.token)) return true;
    const ghCfg = getGitHubActionsConfig();
    if (ghCfg && parseSignedGhToken(token, ghCfg.token)) return true;
    return false;
  }

  // Public unauthenticated metadata endpoint for /download/:token
  app.get('/api/downloads/:token/info', publicDownloadLimiter, async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid download token.' });
    }
    const baseUrl = getBaseUrl(req);
    const index = loadArtifactIndex();
    const entry = index[token];
    if (entry && entry.artifactType === 'signed_apk') {
      return res.json({
        token: entry.token,
        appName: entry.appName,
        packageName: entry.packageName,
        versionName: entry.versionName,
        versionCode: entry.versionCode ?? 1,
        artifactFilename: entry.artifactFilename,
        artifactSizeBytes: entry.artifactSizeBytes,
        sha256Checksum: entry.sha256Checksum,
        downloadCount: entry.downloadCount,
        lastDownloadedAt: entry.lastDownloadedAt,
        createdAt: entry.createdAt,
        iconDataUrl: entry.iconDataUrl ?? null,
        apkVerified: Boolean(entry.apkVerified),
        signerFingerprint: entry.signerFingerprint ?? null,
        revoked: Boolean(entry.revoked),
        revokedReason: entry.revoked ? entry.revokedReason || 'Link revoked by administrator.' : null,
        publicPageUrl: `${baseUrl}/download/${entry.token}`,
        directDownloadUrl: `${baseUrl}/api/downloads/${entry.token}`,
        qrUrl: `${baseUrl}/api/downloads/${entry.token}/qr`,
      });
    }

    try {
      const extracted = await resolveRemoteArtifactByToken(token);
      if (!extracted) {
        return res.status(404).json({ error: 'APK download link not found.' });
      }
      return res.json({
        token,
        appName: extracted.metadata.appName,
        packageName: extracted.metadata.packageName,
        versionName: extracted.metadata.versionName,
        versionCode: extracted.metadata.versionCode ?? 1,
        artifactFilename: extracted.filename,
        artifactSizeBytes: extracted.apkBuffer.byteLength,
        sha256Checksum: extracted.sha256Checksum,
        downloadCount: 0,
        lastDownloadedAt: null,
        createdAt: extracted.metadata.completedAt,
        iconDataUrl: null,
        apkVerified: true,
        signerFingerprint: extracted.signerFingerprint,
        revoked: false,
        revokedReason: null,
        publicPageUrl: `${baseUrl}/download/${token}`,
        directDownloadUrl: `${baseUrl}/api/downloads/${token}`,
        qrUrl: `${baseUrl}/api/downloads/${token}/qr`,
      });
    } catch {
      return res.status(404).json({ error: 'APK artifact is no longer available or expired.' });
    }
  });

  // Public unauthenticated direct APK download endpoint
  app.get('/api/downloads/:token', publicDownloadLimiter, async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid download token.' });
    }
    const index = loadArtifactIndex();
    const entry = index[token];
    if (entry) {
      if (entry.revoked) {
        return res.status(410).json({
          error: entry.revokedReason || 'This public download link has been revoked by an administrator.',
        });
      }
      if (entry.artifactType !== 'signed_apk' || !entry.artifactFilename.toLowerCase().endsWith('.apk')) {
        return res.status(415).json({
          error: 'No compiled APK file is attached to this token. Only genuine signed APKs may be downloaded via this endpoint.',
        });
      }
      const fullPath = resolveSafeChildPath(ARTIFACTS_DIR, entry.artifactRelativePath);
      if (fullPath && fs.existsSync(fullPath)) {
        if (req.method !== 'HEAD') {
          entry.downloadCount += 1;
          entry.lastDownloadedAt = new Date().toISOString();
          saveArtifactIndex(index);
        }
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${entry.artifactFilename.replace(/"/g, '')}"`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        if (entry.sha256Checksum) {
          res.setHeader('X-Checksum-Sha256', entry.sha256Checksum);
        }
        return res.sendFile(fullPath);
      }
    }

    try {
      const extracted = await resolveRemoteArtifactByToken(token);
      if (!extracted) {
        return res.status(404).json({ error: 'APK not found for this public link.' });
      }
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${extracted.filename.replace(/"/g, '')}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Checksum-Sha256', extracted.sha256Checksum);
      return res.send(extracted.apkBuffer);
    } catch {
      return res.status(404).json({ error: 'Stored APK artifact is unavailable or expired.' });
    }
  });

  // Public unauthenticated QR PNG
  app.get('/api/downloads/:token/qr', publicDownloadLimiter, async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid download token.' });
    }
    const index = loadArtifactIndex();
    const entry = index[token];
    const isRemoteValid = isValidRemoteSignedToken(token);
    if ((!entry || entry.artifactType !== 'signed_apk') && !isRemoteValid) {
      return res.status(404).json({ error: 'APK download link not found.' });
    }
    if (entry?.revoked) {
      return res.status(410).json({ error: 'This download link has been revoked.' });
    }
    const publicDownloadUrl = `${getBaseUrl(req)}/download/${token}`;
    try {
      const pngBuffer = await QRCode.toBuffer(publicDownloadUrl, {
        type: 'png',
        width: 360,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(pngBuffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });

  // Admin: list all public download links
  app.get('/api/admin/downloads', requireAdminAuth, (req, res) => {
    const index = loadArtifactIndex();
    const baseUrl = getBaseUrl(req);
    const links = Object.values(index)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .map((entry) => formatAdminLink(baseUrl, entry));
    res.json({ links });
  });

  // Admin: revoke a public download link
  app.post('/api/admin/downloads/:token/revoke', requireAdminAuth, (req, res) => {
    const token = String(req.params.token || '').trim();
    const schema = z.object({ reason: z.string().trim().max(300).optional() });
    const parsed = schema.safeParse(req.body || {});
    const index = loadArtifactIndex();
    const entry = index[token];
    if (!entry) return res.status(404).json({ error: 'Download token not found.' });

    entry.revoked = true;
    entry.revokedAt = new Date().toISOString();
    entry.revokedBy = req.firebaseUser?.email || req.firebaseUser?.uid || 'admin';
    entry.revokedReason =
      parsed.success && parsed.data.reason
        ? parsed.data.reason
        : 'Link revoked by administrator.';
    saveArtifactIndex(index);

    res.json({ link: formatAdminLink(getBaseUrl(req), entry) });
  });

  // Admin: restore a revoked public download link
  app.post('/api/admin/downloads/:token/restore', requireAdminAuth, (req, res) => {
    const token = String(req.params.token || '').trim();
    const index = loadArtifactIndex();
    const entry = index[token];
    if (!entry) return res.status(404).json({ error: 'Download token not found.' });

    entry.revoked = false;
    entry.revokedAt = null;
    entry.revokedBy = null;
    entry.revokedReason = null;
    saveArtifactIndex(index);

    res.json({ link: formatAdminLink(getBaseUrl(req), entry) });
  });

  // Admin: get masked SMTP configuration (NEVER returns stored password)
  app.get('/api/admin/smtp', requireAdminAuth, (_req, res) => {
    res.json({ smtp: getPublicSmtpStatus() });
  });

  // Admin: update runtime SMTP configuration
  app.put('/api/admin/smtp', requireAdminAuth, (req, res) => {
    const schema = z.object({
      host: z.string().trim().min(1, 'SMTP host is required').max(200),
      port: z.number().int().min(1).max(65535),
      secure: z.boolean(),
      user: z.string().trim().max(200).optional().default(''),
      password: z.string().max(400).optional().default(''),
      clearPassword: z.boolean().optional().default(false),
      fromEmail: z.string().trim().email('Enter a valid From email address').max(200),
      fromName: z.string().trim().min(1).max(120).optional().default('APQORA (HackifyPro)'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid SMTP settings.' });
    }
    const actorEmail = req.firebaseUser?.email || 'admin';
    const smtp = saveSmtpSettings(parsed.data, actorEmail);
    return res.json({ smtp });
  });

  // Admin: test SMTP connection and optionally send a real test email
  app.post('/api/admin/smtp/test', requireAdminAuth, adminMailLimiter, async (req, res) => {
    const schema = z.object({
      testRecipient: z
        .string()
        .trim()
        .email('Enter a valid test recipient email')
        .max(200)
        .optional()
        .or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid test recipient email.' });
    }
    const actorEmail = req.firebaseUser?.email || 'admin';
    const result = await testSmtpConnection({
      testRecipient: parsed.data.testRecipient || undefined,
      actorEmail,
    });
    if (!result.ok) {
      return res.status(502).json(result);
    }
    return res.json(result);
  });

  // Admin: send direct, broadcast, or support reply email via SMTP and record delivery logs
  app.post('/api/admin/mail/send', requireAdminAuth, adminMailLimiter, async (req, res) => {
    const schema = z.object({
      recipients: z
        .array(z.string().trim().email('One or more recipient emails are invalid').max(200))
        .min(1)
        .max(200),
      subject: z.string().trim().min(2, 'Subject is required').max(200),
      message: z.string().trim().min(2, 'Message body is required').max(10_000),
      type: z.enum(['admin_direct', 'admin_broadcast', 'support_reply']).optional().default('admin_direct'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email payload.' });
    }

    const cfg = getEffectiveSmtpConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        error: 'SMTP server is not configured. Save your SMTP settings first in Admin → Mail & SMTP.',
      });
    }

    const uniqueRecipients = Array.from(
      new Set(parsed.data.recipients.map((email) => email.trim().toLowerCase()))
    );
    const actorEmail = req.firebaseUser?.email || 'admin';
    const branded = buildBrandedEmail({
      preheader: parsed.data.subject,
      heading: parsed.data.subject,
      bodyText: parsed.data.message,
      footerNote:
        parsed.data.type === 'support_reply'
          ? 'This reply was sent from APQORA Support (a product of HackifyPro).'
          : 'This message was sent from the APQORA Admin Console (a product of HackifyPro).',
    });

    const logs = [];
    for (const recipient of uniqueRecipients) {
      const log = await sendMailAndLog({
        to: recipient,
        subject: parsed.data.subject,
        text: branded.text,
        html: branded.html,
        type: parsed.data.type,
        actorEmail,
      });
      logs.push(log);
    }

    const sentCount = logs.filter((l) => l.status === 'sent').length;
    const failedCount = logs.length - sentCount;
    return res.status(sentCount > 0 || failedCount === 0 ? 200 : 502).json({
      ok: sentCount > 0 && failedCount === 0,
      total: logs.length,
      sentCount,
      failedCount,
      logs,
      error: failedCount > 0 && sentCount === 0 ? logs[0]?.error || 'SMTP delivery failed.' : undefined,
    });
  });

  // Admin: list sent/failed email logs
  app.get('/api/admin/mail/logs', requireAdminAuth, (_req, res) => {
    res.json({ logs: listMailLogs(250) });
  });

  // Honest environment / worker probe
  app.get('/api/environment/status', requireFirebaseAuth, requireVerifiedEmail, async (_req, res) => {
    const probe = await probeEnvironment();
    res.json(probe);
  });

  // Unknown API route returns JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Return JSON errors instead of default HTML 500 pages
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error.';
    console.error('APQORA API error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  return app;
}
