import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCircleCiProgress,
  getCircleCiConfig,
  makeSignedCircleToken,
  parseSignedCircleToken,
  prepareConfigBase64ForCircleCi,
} from './circleciBuilder';
import type { AppConfig } from '../src/lib/types';

const sampleConfig: AppConfig = {
  websiteUrl: 'https://example.com',
  appName: 'HAXCHAT',
  packageName: 'site.nileshbarela.haxchat.app',
  versionName: '1.0.0',
  versionCode: 1,
  orientation: 'portrait',
  statusBarStyle: 'light',
  statusBarColor: '#0F172A',
  navigationBarColor: '#0F172A',
  themeMode: 'dark',
  splashBgColor: '#0F172A',
  splashDurationMs: 1200,
  splashTagline: 'Secure Messaging',
  iconDataUrl: null,
  permissions: ['internet'],
  externalLinkHandling: 'system_browser',
  backButtonBehavior: 'history_then_exit',
  fileUploadEnabled: true,
  fileDownloadEnabled: true,
  shareSheetEnabled: true,
  pullToRefreshEnabled: true,
  deepLinkScheme: '',
  deepLinkHost: '',
  offlineMessage: 'Offline',
  loadingIndicator: 'progress_bar',
  pushNotificationsEnabled: false,
  allowedOrigins: ['https://example.com'],
};

test('getCircleCiConfig supports explicit slug, APQORA_GH_REPO fallback, and strips quotes', () => {
  const prevTok = process.env.APQORA_CIRCLECI_TOKEN;
  const prevSlug = process.env.APQORA_CIRCLECI_PROJECT_SLUG;
  const prevGh = process.env.APQORA_GH_REPO;
  try {
    delete process.env.APQORA_CIRCLECI_TOKEN;
    delete process.env.APQORA_CIRCLECI_PROJECT_SLUG;
    delete process.env.APQORA_GH_REPO;
    assert.equal(getCircleCiConfig(), null);

    process.env.APQORA_CIRCLECI_TOKEN = '"CCIPAT_test_token"';
    process.env.APQORA_GH_REPO = 'Barela08/APQORA';
    const fallback = getCircleCiConfig();
    assert.ok(fallback);
    assert.equal(fallback.token, 'CCIPAT_test_token');
    assert.equal(fallback.projectSlug, 'gh/Barela08/APQORA');

    process.env.APQORA_CIRCLECI_PROJECT_SLUG = 'github/Barela08/CustomRepo/';
    const explicit = getCircleCiConfig();
    assert.ok(explicit);
    assert.equal(explicit.projectSlug, 'gh/Barela08/CustomRepo');
  } finally {
    if (prevTok === undefined) delete process.env.APQORA_CIRCLECI_TOKEN;
    else process.env.APQORA_CIRCLECI_TOKEN = prevTok;
    if (prevSlug === undefined) delete process.env.APQORA_CIRCLECI_PROJECT_SLUG;
    else process.env.APQORA_CIRCLECI_PROJECT_SLUG = prevSlug;
    if (prevGh === undefined) delete process.env.APQORA_GH_REPO;
    else process.env.APQORA_GH_REPO = prevGh;
  }
});

test('makeSignedCircleToken and parseSignedCircleToken verify HMAC and reject tampering', () => {
  const secret = 'CCIPAT_secret_12345';
  const token = makeSignedCircleToken(42, secret);
  assert.match(token, /^cci_42_[a-zA-Z0-9_-]{20}$/);
  assert.equal(parseSignedCircleToken(token, secret), 42);
  assert.equal(parseSignedCircleToken(token, 'CCIPAT_wrong'), null);
  assert.equal(parseSignedCircleToken(token.replace('cci_42_', 'cci_43_'), secret), null);
});

test('prepareConfigBase64ForCircleCi encodes config safely and strips oversized icons', () => {
  const normal = prepareConfigBase64ForCircleCi(sampleConfig);
  assert.equal(normal.iconOmitted, false);
  const decoded = JSON.parse(Buffer.from(normal.configB64, 'base64').toString('utf8'));
  assert.equal(decoded.appName, 'HAXCHAT');

  const huge = prepareConfigBase64ForCircleCi({
    ...sampleConfig,
    iconDataUrl: `data:image/png;base64,${'A'.repeat(220_000)}`,
  });
  assert.equal(huge.iconOmitted, true);
  assert.equal(JSON.parse(Buffer.from(huge.configB64, 'base64').toString('utf8')).iconDataUrl, null);
});

test('computeCircleCiProgress returns white-label percentages from steps or elapsed time', () => {
  const est = computeCircleCiProgress([], 30_000);
  assert.ok(est.progress >= 25 && est.progress <= 45);
  assert.ok(!/circleci|github|gradle/i.test(est.stageLabel));

  const compiling = computeCircleCiProgress(
    [
      { name: 'Generate Android project', actions: [{ status: 'success' }] },
      { name: 'Compile and sign APK', actions: [{ status: 'running' }] },
    ],
    40_000
  );
  assert.equal(compiling.progress, 78);
  assert.match(compiling.stageLabel, /compiling/i);
  assert.ok(!/circleci|github/i.test(compiling.stageLabel));
});
