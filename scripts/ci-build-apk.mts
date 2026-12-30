import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { generateAndroidProjectZip } from '../server/androidGenerator.js';
import type { AppConfig } from '../src/lib/types.js';

function appendOutput(key: string, value: string): void {
  const outPath = process.env.GITHUB_OUTPUT;
  const safeVal = value.replace(/[\r\n]+/g, ' ').trim();
  if (outPath) {
    fs.appendFileSync(outPath, `${key}=${safeVal}\n`, 'utf8');
  }
}

async function main() {
  const buildId = (process.env.BUILD_ID || '').trim();
  const rawConfig = process.env.CONFIG_JSON || '';

  if (!/^bld_[a-zA-Z0-9_-]{4,64}$/.test(buildId)) {
    throw new Error(`Invalid BUILD_ID: ${buildId}`);
  }
  if (!rawConfig) {
    throw new Error('CONFIG_JSON environment variable is empty.');
  }

  const parsed = JSON.parse(rawConfig) as Partial<AppConfig>;
  if (!parsed.websiteUrl || !parsed.appName || !parsed.packageName) {
    throw new Error('CONFIG_JSON must include websiteUrl, appName, and packageName.');
  }

  const config: AppConfig = {
    websiteUrl: String(parsed.websiteUrl),
    appName: String(parsed.appName),
    packageName: String(parsed.packageName),
    versionName: String(parsed.versionName || '1.0.0'),
    versionCode: Number.isInteger(parsed.versionCode) ? Number(parsed.versionCode) : 1,
    orientation: parsed.orientation || 'portrait',
    statusBarStyle: parsed.statusBarStyle || 'auto',
    statusBarColor: parsed.statusBarColor || '#0F172A',
    navigationBarColor: parsed.navigationBarColor || '#0F172A',
    themeMode: parsed.themeMode || 'system',
    splashBgColor: parsed.splashBgColor || '#0F172A',
    splashDurationMs: typeof parsed.splashDurationMs === 'number' ? parsed.splashDurationMs : 1200,
    splashTagline: String(parsed.splashTagline || ''),
    iconDataUrl: typeof parsed.iconDataUrl === 'string' ? parsed.iconDataUrl : null,
    permissions: Array.isArray(parsed.permissions) && parsed.permissions.length > 0 ? parsed.permissions : ['internet'],
    externalLinkHandling: parsed.externalLinkHandling || 'system_browser',
    backButtonBehavior: parsed.backButtonBehavior || 'history_then_exit',
    fileUploadEnabled: Boolean(parsed.fileUploadEnabled),
    fileDownloadEnabled: Boolean(parsed.fileDownloadEnabled),
    shareSheetEnabled: Boolean(parsed.shareSheetEnabled),
    pullToRefreshEnabled: Boolean(parsed.pullToRefreshEnabled),
    deepLinkScheme: String(parsed.deepLinkScheme || ''),
    deepLinkHost: String(parsed.deepLinkHost || ''),
    offlineMessage: String(parsed.offlineMessage || 'Please check your internet connection and tap retry.'),
    loadingIndicator: parsed.loadingIndicator || 'progress_bar',
    pushNotificationsEnabled: Boolean(parsed.pushNotificationsEnabled),
    allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins : [],
  };

  const dataDir = path.resolve(process.env.APQORA_DATA_DIR || '/tmp/apqora-ci-data');
  const result = await generateAndroidProjectZip(buildId, config);
  const zipPath = path.join(dataDir, 'artifacts', result.relativePath);
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Generated project ZIP not found at ${zipPath}`);
  }

  const extractRoot = '/tmp/apqora-ci-project';
  fs.rmSync(extractRoot, { recursive: true, force: true });
  fs.mkdirSync(extractRoot, { recursive: true });

  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
  const resolvedRoot = path.resolve(extractRoot) + path.sep;
  let firstDir = '';
  for (const [rel, entry] of Object.entries(zip.files)) {
    const dest = path.resolve(extractRoot, rel);
    if (!dest.startsWith(resolvedRoot)) continue;
    if (!firstDir && rel.includes('/')) firstDir = rel.split('/')[0];
    if (entry.dir) {
      fs.mkdirSync(dest, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, await entry.async('nodebuffer'));
    }
  }

  const candidateDir = firstDir && fs.existsSync(path.join(extractRoot, firstDir, 'settings.gradle.kts'))
    ? path.join(extractRoot, firstDir)
    : extractRoot;

  const pkgSlug = config.packageName.replace(/[^a-z0-9._-]/gi, '_');
  appendOutput('project_dir', candidateDir);
  appendOutput('pkg_slug', pkgSlug);
  appendOutput('version_name', config.versionName);
  appendOutput('version_code', String(config.versionCode));
  appendOutput('app_name', config.appName);
  appendOutput('package_name', config.packageName);

  console.log(`Generated Kotlin/Gradle project in ${candidateDir} (${result.generatedFiles.length} files).`);
}

main().catch((err) => {
  console.error('CI Android project generation failed:', err);
  process.exit(1);
});
