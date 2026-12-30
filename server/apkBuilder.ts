import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import JSZip from 'jszip';
import type { AppConfig, BuildLogEntry } from '../src/lib/types.js';
import { ARTIFACTS_DIR } from './store.js';
import { resolveSafeChildPath } from './security.js';
import { generateAndroidProjectZip } from './androidGenerator.js';

const execFileAsync = promisify(execFile);

export interface ApkValidationResult {
  valid: boolean;
  reason?: string;
  hasManifest: boolean;
  hasDex: boolean;
  hasSignatureBlock: boolean;
  sha256Checksum: string;
}

export interface CompiledApkResult {
  relativePath: string;
  filename: string;
  sizeBytes: number;
  sha256Checksum: string;
  apkVerified: boolean;
  signerFingerprint: string | null;
  workerMode: 'android_sdk_worker' | 'external_build_worker';
  logs: BuildLogEntry[];
}

function logEntry(level: BuildLogEntry['level'], stage: string, message: string): BuildLogEntry {
  return { timestamp: new Date().toISOString(), level, stage, message };
}

/**
 * Verifies that a binary buffer is a genuine Android APK archive (never a renamed source ZIP).
 * Checks ZIP magic bytes, AndroidManifest.xml, classes.dex, and v1/v2/v3 signing markers.
 */
export async function validateApkBuffer(buffer: Buffer): Promise<ApkValidationResult> {
  const sha256Checksum = crypto.createHash('sha256').update(buffer).digest('hex');

  if (buffer.length < 1024) {
    return {
      valid: false,
      reason: 'Artifact is too small to be a valid Android APK.',
      hasManifest: false,
      hasDex: false,
      hasSignatureBlock: false,
      sha256Checksum,
    };
  }

  // ZIP local file header magic bytes: PK\x03\x04
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    return {
      valid: false,
      reason: 'Artifact does not start with valid APK/ZIP archive headers.',
      hasManifest: false,
      hasDex: false,
      hasSignatureBlock: false,
      sha256Checksum,
    };
  }

  const hasV2SigBlock = buffer.includes(Buffer.from('APK Sig Block 42', 'ascii'));

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      valid: false,
      reason: 'Artifact archive is corrupted or unreadable.',
      hasManifest: false,
      hasDex: false,
      hasSignatureBlock: false,
      sha256Checksum,
    };
  }

  const filenames = Object.keys(zip.files);
  const hasManifest = filenames.includes('AndroidManifest.xml');
  const hasDex = filenames.some((name) => /^classes\d*\.dex$/.test(name));
  const hasV1MetaInf = filenames.some(
    (name) =>
      name.startsWith('META-INF/') &&
      (name.endsWith('.RSA') || name.endsWith('.DSA') || name.endsWith('.EC') || name.endsWith('.SF'))
  );
  const hasSignatureBlock = hasV2SigBlock || hasV1MetaInf;

  if (!hasManifest) {
    return {
      valid: false,
      reason: 'Archive is missing AndroidManifest.xml at root (looks like source code, not a compiled APK).',
      hasManifest,
      hasDex,
      hasSignatureBlock,
      sha256Checksum,
    };
  }

  if (!hasDex) {
    return {
      valid: false,
      reason: 'Archive is missing compiled DEX bytecode (classes.dex).',
      hasManifest,
      hasDex,
      hasSignatureBlock,
      sha256Checksum,
    };
  }

  if (!hasSignatureBlock) {
    return {
      valid: false,
      reason: 'APK is unsigned (no v1 META-INF or v2/v3 APK Signing Block found).',
      hasManifest,
      hasDex,
      hasSignatureBlock,
      sha256Checksum,
    };
  }

  return {
    valid: true,
    hasManifest,
    hasDex,
    hasSignatureBlock,
    sha256Checksum,
  };
}

/**
 * Compiles a genuine signed APK using a locally installed Android SDK + Gradle + Keystore.
 * Only called when probeEnvironment().canCompileRealApk && canSignReleaseApk are true.
 */
export async function compileSignedApkLocally(
  buildId: string,
  config: AppConfig
): Promise<CompiledApkResult> {
  const logs: BuildLogEntry[] = [];
  const project = await generateAndroidProjectZip(buildId, config);
  logs.push(...project.logs.filter((l) => l.stage !== 'worker'));

  const projectZipPath = resolveSafeChildPath(ARTIFACTS_DIR, project.relativePath);
  if (!projectZipPath || !fs.existsSync(projectZipPath)) {
    throw new Error('Generated Gradle project archive missing before compilation.');
  }

  const workDir = path.join(ARTIFACTS_DIR, `${buildId}-gradle-work`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    logs.push(logEntry('info', 'extract', 'Extracting Kotlin/Gradle workspace for compilation…'));
    const zip = await JSZip.loadAsync(fs.readFileSync(projectZipPath));
    let rootFolder = workDir;
    const entries = Object.keys(zip.files);
    const firstDir = entries[0]?.split('/')[0];

    for (const rel of entries) {
      const file = zip.files[rel];
      const dest = resolveSafeChildPath(workDir, rel);
      if (!dest) continue;
      if (file.dir) {
        fs.mkdirSync(dest, { recursive: true });
      } else {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, await file.async('nodebuffer'));
      }
    }
    if (firstDir && fs.existsSync(path.join(workDir, firstDir, 'settings.gradle.kts'))) {
      rootFolder = path.join(workDir, firstDir);
    }

    logs.push(logEntry('info', 'gradle', 'Running gradle assembleRelease…'));
    const { stdout } = await execFileAsync('gradle', ['assembleRelease', '--no-daemon'], {
      cwd: rootFolder,
      timeout: 300_000,
      env: { ...process.env },
      maxBuffer: 10 * 1024 * 1024,
    });
    if (stdout) {
      logs.push(logEntry('info', 'gradle', stdout.trim().slice(-400)));
    }

    const apkCandidate = path.join(
      rootFolder,
      'app',
      'build',
      'outputs',
      'apk',
      'release',
      'app-release.apk'
    );
    if (!fs.existsSync(apkCandidate)) {
      throw new Error('Gradle finished without producing app-release.apk.');
    }

    const apkBuffer = fs.readFileSync(apkCandidate);
    let signerFingerprint: string | null = null;
    try {
      const { stdout: certOut } = await execFileAsync(
        'apksigner',
        ['verify', '--print-certs', apkCandidate],
        { timeout: 15_000 }
      );
      const match = certOut.match(/SHA-256 digest:\s*([a-fA-F0-9]+)/);
      if (match) signerFingerprint = match[1].toUpperCase();
      logs.push(logEntry('info', 'signing', 'apksigner verified APK release signature.'));
    } catch (sigErr) {
      logs.push(
        logEntry(
          'warn',
          'signing',
          `apksigner check skipped or unavailable: ${sigErr instanceof Error ? sigErr.message : 'unknown'}`
        )
      );
    }

    const validation = await validateApkBuffer(apkBuffer);
    if (!validation.valid) {
      throw new Error(validation.reason || 'Compiled APK failed integrity validation.');
    }

    const safeSlug = config.packageName.replace(/[^a-z0-9._-]/gi, '_');
    const filename = `${safeSlug}-v${config.versionName}.apk`;
    const relativePath = path.join(buildId, filename);
    const destPath = resolveSafeChildPath(ARTIFACTS_DIR, relativePath);
    if (!destPath) throw new Error('Unsafe APK storage path rejected.');

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, apkBuffer);

    logs.push(logEntry('info', 'artifact', `Stored verified signed APK: ${filename} (${apkBuffer.byteLength} bytes).`));
    logs.push(logEntry('info', 'checksum', `SHA-256: ${validation.sha256Checksum}`));

    return {
      relativePath,
      filename,
      sizeBytes: apkBuffer.byteLength,
      sha256Checksum: validation.sha256Checksum,
      apkVerified: true,
      signerFingerprint,
      workerMode: 'android_sdk_worker',
      logs,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Dispatches build request to an isolated external Android SDK/Gradle build worker.
 * Contract: POST {workerUrl}/build with Authorization: Bearer {secret}
 * Expected response: binary application/vnd.android.package-archive (or JSON { apkBase64, signerFingerprint, logs })
 */
export async function dispatchToExternalWorker(
  workerUrl: string,
  workerSecret: string,
  buildId: string,
  config: AppConfig
): Promise<CompiledApkResult> {
  const logs: BuildLogEntry[] = [];
  const cleanUrl = workerUrl.trim().replace(/\/$/, '');
  if (!/^https?:\/\//.test(cleanUrl)) {
    throw new Error('APQORA_BUILD_WORKER_URL must start with https:// or http://.');
  }
  try {
    const workerHost = new URL(cleanUrl).hostname.toLowerCase();
    const selfHosts = [
      process.env.APP_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : '',
    ]
      .filter(Boolean)
      .map((u) => {
        try {
          return new URL(String(u)).hostname.toLowerCase();
        } catch {
          return '';
        }
      });
    if (selfHosts.includes(workerHost)) {
      throw new Error(
        `APQORA_BUILD_WORKER_URL cannot point to the web app itself (${workerHost}). Deploy /worker/Dockerfile on a separate Linux host (Cloud Run, Railway, Fly.io, or VPS) with Android SDK & Gradle.`
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('cannot point to the web app')) {
      throw err;
    }
  }

  const project = await generateAndroidProjectZip(buildId, config);
  logs.push(...project.logs.filter((l) => l.stage !== 'worker'));

  const projectZipPath = resolveSafeChildPath(ARTIFACTS_DIR, project.relativePath);
  if (!projectZipPath || !fs.existsSync(projectZipPath)) {
    throw new Error('Project archive unavailable for worker dispatch.');
  }
  const projectZipBase64 = fs.readFileSync(projectZipPath).toString('base64');

  logs.push(logEntry('info', 'worker', `Dispatching APK build to external worker: ${cleanUrl}/build`));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180_000);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (workerSecret) {
      headers.Authorization = `Bearer ${workerSecret}`;
    }

    const res = await fetch(`${cleanUrl}/build`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        buildId,
        packageName: config.packageName,
        appName: config.appName,
        versionName: config.versionName,
        versionCode: config.versionCode,
        projectZipBase64,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`External build worker returned HTTP ${res.status}: ${errText.slice(0, 240)}`);
    }

    const contentType = res.headers.get('content-type') || '';
    let apkBuffer: Buffer;
    let signerFingerprint: string | null = res.headers.get('x-apk-signer-sha256') || null;

    if (contentType.includes('application/json')) {
      const json = (await res.json()) as {
        apkBase64?: string;
        signerFingerprint?: string | null;
        logs?: BuildLogEntry[];
        error?: string;
      };
      if (json.error) throw new Error(json.error);
      if (!json.apkBase64) throw new Error('Build worker JSON response did not include apkBase64.');
      apkBuffer = Buffer.from(json.apkBase64, 'base64');
      if (json.signerFingerprint) signerFingerprint = json.signerFingerprint;
      if (Array.isArray(json.logs)) logs.push(...json.logs.slice(0, 30));
    } else {
      const arr = await res.arrayBuffer();
      apkBuffer = Buffer.from(arr);
    }

    const validation = await validateApkBuffer(apkBuffer);
    if (!validation.valid) {
      throw new Error(
        `Build worker artifact rejected: ${validation.reason || 'Not a valid signed APK.'}`
      );
    }

    const safeSlug = config.packageName.replace(/[^a-z0-9._-]/gi, '_');
    const filename = `${safeSlug}-v${config.versionName}.apk`;
    const relativePath = path.join(buildId, filename);
    const destPath = resolveSafeChildPath(ARTIFACTS_DIR, relativePath);
    if (!destPath) throw new Error('Unsafe APK storage path rejected.');

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, apkBuffer);

    logs.push(logEntry('info', 'validation', 'Verified APK manifest, classes.dex bytecode, and signing block.'));
    logs.push(logEntry('info', 'artifact', `Stored signed APK: ${filename} (${apkBuffer.byteLength} bytes).`));
    logs.push(logEntry('info', 'checksum', `SHA-256: ${validation.sha256Checksum}`));

    return {
      relativePath,
      filename,
      sizeBytes: apkBuffer.byteLength,
      sha256Checksum: validation.sha256Checksum,
      apkVerified: true,
      signerFingerprint,
      workerMode: 'external_build_worker',
      logs,
    };
  } finally {
    clearTimeout(timeout);
  }
}
