import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { isBlockedHostname, isPrivateOrReservedIp, isValidWebsiteUrl } from '../src/lib/validation.js';
import type { WebsiteAnalysis } from '../src/lib/types.js';

// SESSION_SECRET read from env with safe ephemeral CSPRNG fallback (never hardcoded)
const SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
  ? process.env.SESSION_SECRET
  : crypto.randomBytes(32).toString('hex');

export interface SessionPayload {
  userId: string;
  role: 'user' | 'admin';
  iat: number;
  exp: number;
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signSessionToken(userId: string, role: 'user' | 'admin', ttlSeconds = 60 * 60 * 24): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    userId,
    role,
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.userId || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function resolveSafeChildPath(baseDir: string, relativePath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  if (resolvedTarget === resolvedBase) return null;
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}

export function safeTimingEqualString(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

// Simple fixed-window per-IP rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }
    existing.count += 1;
    next();
  };
}

async function assertPublicHost(parsedUrl: URL): Promise<void> {
  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) {
    throw new Error(`Blocked destination host: ${hostname}`);
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Destination IP resolves to a private, loopback, or reserved network.');
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve DNS for ${hostname}`);
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error(`Blocked resolved IP address (${record.address}) for ${hostname}`);
    }
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaTag(html: string, nameOrProp: string): string | null {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

function extractFavicon(html: string, baseUrl: string): string | null {
  const linkRegex = /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/gi;
  const matches = html.match(linkRegex) || [];
  for (const tag of matches) {
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (hrefMatch?.[1]) {
      try {
        const resolved = new URL(hrefMatch[1], baseUrl);
        if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
          return resolved.toString();
        }
      } catch {
        // ignore invalid icon URL
      }
    }
  }
  try {
    return new URL('/favicon.ico', baseUrl).toString();
  } catch {
    return null;
  }
}

export async function analyzeWebsiteSafely(rawUrl: string, requireHttps: boolean): Promise<WebsiteAnalysis> {
  const check = isValidWebsiteUrl(rawUrl, requireHttps);
  if (!check.valid || !check.normalized) {
    throw new Error(check.error || 'Invalid website URL.');
  }

  const startedAt = Date.now();
  const redirectChain: string[] = [];
  let currentUrl = check.normalized;
  let finalResponse: globalThis.Response | null = null;
  const maxRedirects = 5;
  const warnings: string[] = [];

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Unsupported redirect protocol.');
    }
    await assertPublicHost(parsed);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response: globalThis.Response;
    try {
      response = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'APQORA-Analyzer/1.0 (+https://hackifypro.com)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });
    } finally {
      clearTimeout(timeout);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        finalResponse = response;
        break;
      }
      if (hop === maxRedirects) {
        throw new Error('Website exceeded maximum redirect limit (5 hops).');
      }
      const nextUrl = new URL(location, parsed.toString());
      if (nextUrl.protocol !== 'https:' && nextUrl.protocol !== 'http:') {
        throw new Error('Blocked unsafe redirect protocol.');
      }
      redirectChain.push(currentUrl);
      currentUrl = nextUrl.toString();
      continue;
    }

    finalResponse = response;
    break;
  }

  if (!finalResponse) {
    throw new Error('Could not obtain a response from the website.');
  }

  const finalParsed = new URL(currentUrl);
  const isHttps = finalParsed.protocol === 'https:';
  if (!isHttps) {
    warnings.push('Final destination does not use HTTPS. Android 9+ blocks cleartext traffic by default.');
  }

  const contentType = finalResponse.headers.get('content-type') || '';
  const xFrame = finalResponse.headers.get('x-frame-options');
  if (xFrame) {
    warnings.push(`Site sends X-Frame-Options: ${xFrame} (native Android WebView is unaffected, unlike browser iframes).`);
  }

  let html = '';
  if (contentType.toLowerCase().includes('text/html') || contentType === '') {
    const reader = finalResponse.body?.getReader();
    if (reader) {
      const decoder = new TextDecoder('utf-8');
      let totalBytes = 0;
      const maxBytes = 256 * 1024;
      while (totalBytes < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
      }
      try {
        await reader.cancel();
      } catch {
        // ignore cancel error
      }
    }
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]).slice(0, 120) : finalParsed.hostname;
  const description = (
    extractMetaTag(html, 'description') ||
    extractMetaTag(html, 'og:description') ||
    ''
  ).slice(0, 300);
  const themeColor = extractMetaTag(html, 'theme-color');
  const ogImageRaw = extractMetaTag(html, 'og:image');
  let ogImage: string | null = null;
  if (ogImageRaw) {
    try {
      const resolvedOg = new URL(ogImageRaw, currentUrl);
      if (resolvedOg.protocol === 'https:' || resolvedOg.protocol === 'http:') {
        ogImage = resolvedOg.toString();
      }
    } catch {
      ogImage = null;
    }
  }
  const faviconUrl = extractFavicon(html, currentUrl);

  if (finalResponse.status >= 400) {
    warnings.push(`Website returned HTTP ${finalResponse.status}. Confirm the URL is publicly accessible.`);
  }

  return {
    requestedUrl: check.normalized,
    finalUrl: currentUrl,
    isHttps,
    sslValid: isHttps,
    statusCode: finalResponse.status,
    redirectChain,
    title,
    description,
    faviconUrl,
    themeColor,
    ogImage,
    responseTimeMs: Date.now() - startedAt,
    contentType: contentType.split(';')[0] || 'unknown',
    analyzedAt: new Date().toISOString(),
    warnings,
  };
}
