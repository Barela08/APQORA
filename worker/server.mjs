import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 8080);
const SECRET = process.env.APQORA_BUILD_WORKER_SECRET || '';

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { ok: true, service: 'apqora-android-worker' });
  }

  if (req.method !== 'POST' || pathname !== '/build') {
    return sendJson(res, 404, { error: 'Not found' });
  }

  if (SECRET) {
    const auth = req.headers.authorization || '';
    const expected = `Bearer ${SECRET}`;
    const a = Buffer.from(auth);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return sendJson(res, 401, { error: 'Unauthorized worker request' });
    }
  }

  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20 * 1024 * 1024) {
      return sendJson(res, 413, { error: 'Payload too large' });
    }
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON payload' });
  }

  const { buildId, projectZipBase64 } = payload || {};
  if (!buildId || !projectZipBase64) {
    return sendJson(res, 400, { error: 'buildId and projectZipBase64 are required' });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apqora-apk-'));
  const zipPath = path.join(tmpDir, 'project.zip');
  try {
    fs.writeFileSync(zipPath, Buffer.from(projectZipBase64, 'base64'));
    await execFileAsync('unzip', ['-q', zipPath, '-d', tmpDir], { timeout: 30_000 });

    const dirs = fs.readdirSync(tmpDir).filter((d) =>
      fs.existsSync(path.join(tmpDir, d, 'settings.gradle.kts'))
    );
    const projectDir = dirs.length > 0 ? path.join(tmpDir, dirs[0]) : tmpDir;

    let keystorePath = process.env.APQORA_KEYSTORE_PATH || '';
    if ((!keystorePath || !fs.existsSync(keystorePath)) && process.env.APQORA_KEYSTORE_BASE64) {
      const cleaned = process.env.APQORA_KEYSTORE_BASE64.replace(/\s+/g, '');
      const decoded = Buffer.from(cleaned, 'base64');
      if (decoded.length > 0) {
        keystorePath = path.join(tmpDir, 'apqora-release.jks');
        fs.writeFileSync(keystorePath, decoded, { mode: 0o600 });
      }
    }
    if (!keystorePath || !fs.existsSync(keystorePath)) {
      throw new Error(
        'Release keystore is not configured on the build worker (set APQORA_KEYSTORE_PATH or APQORA_KEYSTORE_BASE64).'
      );
    }

    try {
      await execFileAsync(
        'gradle',
        [
          'assembleRelease',
          '--no-daemon',
          '--parallel',
          '--build-cache',
          '--configure-on-demand',
          '-x',
          'lintVitalRelease',
          '-x',
          'lintVitalAnalyzeRelease',
        ],
        {
          cwd: projectDir,
          timeout: 300_000,
          env: { ...process.env, APQORA_KEYSTORE_PATH: keystorePath },
          maxBuffer: 10 * 1024 * 1024,
        }
      );
    } catch (gradleErr) {
      const stderr = String(gradleErr?.stderr || '').trim().slice(-1200);
      const stdout = String(gradleErr?.stdout || '').trim().slice(-800);
      const detail = stderr || stdout || (gradleErr instanceof Error ? gradleErr.message : 'Gradle build failed');
      throw new Error(`Gradle assembleRelease failed: ${detail}`);
    }

    const apkPath = path.join(
      projectDir,
      'app',
      'build',
      'outputs',
      'apk',
      'release',
      'app-release.apk'
    );
    if (!fs.existsSync(apkPath)) {
      throw new Error('Gradle finished without producing app-release.apk');
    }

    let signerFingerprint = null;
    try {
      const { stdout } = await execFileAsync('apksigner', ['verify', '--print-certs', apkPath], {
        timeout: 15_000,
      });
      const m = stdout.match(/SHA-256 digest:\s*([a-fA-F0-9]+)/);
      if (m) signerFingerprint = m[1].toUpperCase();
    } catch {
      // Leave null if apksigner missing
    }

    const apkBuffer = fs.readFileSync(apkPath);
    const headers = {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': apkBuffer.byteLength,
    };
    if (signerFingerprint) {
      headers['X-APK-Signer-SHA256'] = signerFingerprint;
    }
    res.writeHead(200, headers);
    res.end(apkBuffer);
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'APK compilation failed' });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`APQORA Android Build Worker listening on :${PORT}`);
});
