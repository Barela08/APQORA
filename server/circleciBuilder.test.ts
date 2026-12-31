import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  CCI_PARAM_CHUNK_SIZE,
  CCI_PARAM_MAX_CHUNKS,
  computeCircleCiProgress,
  getCircleCiConfig,
  makeSignedCircleToken,
  makeSignedPipelineRef,
  parseSignedCircleToken,
  parseSignedPipelineRef,
  prepareConfigBase64ForCircleCi,
  prepareConfigParamsForCircleCi,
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

test('makeSignedPipelineRef and parseSignedPipelineRef verify HMAC and reject tampering', () => {
  const secret = 'CCIPAT_secret_12345';
  const pipelineId = '123e4567-e89b-12d3-a456-426614174000';
  const ref = makeSignedPipelineRef(pipelineId, secret);
  assert.match(ref, /^prf_[0-9a-f-]{36}_[a-zA-Z0-9_-]{20}$/);
  assert.equal(parseSignedPipelineRef(ref, secret), pipelineId);
  assert.equal(parseSignedPipelineRef(ref, 'CCIPAT_wrong'), null);
  assert.equal(parseSignedPipelineRef(ref.replace('426614174000', '426614174001'), secret), null);
  assert.equal(parseSignedPipelineRef('not-a-ref', secret), null);
});

test('prepareConfigParamsForCircleCi compresses and chunks under CircleCI 512-char limit', () => {
  const normal = prepareConfigParamsForCircleCi(sampleConfig);
  assert.equal(normal.iconOmitted, false);
  assert.ok(normal.chunkCount >= 1 && normal.chunkCount <= CCI_PARAM_MAX_CHUNKS);
  for (const [k, v] of Object.entries(normal.params)) {
    assert.match(k, /^c\d{2}$/);
    assert.ok(v.length <= CCI_PARAM_CHUNK_SIZE && v.length <= 512);
  }
  const joined = prepareConfigBase64ForCircleCi(sampleConfig).configB64;
  const decoded = JSON.parse(zlib.gunzipSync(Buffer.from(joined, 'base64')).toString('utf8'));
  assert.equal(decoded.appName, 'HAXCHAT');

  // High-entropy base64 icon exceeds max compressed chunk budget -> cleanly stripped
  const randomIcon = crypto.randomBytes(40_000).toString('base64');
  const huge = prepareConfigParamsForCircleCi({
    ...sampleConfig,
    iconDataUrl: `data:image/png;base64,${randomIcon}`,
  });
  assert.equal(huge.iconOmitted, true);
  assert.ok(huge.chunkCount <= CCI_PARAM_MAX_CHUNKS);
  const hugeJoined = prepareConfigBase64ForCircleCi({
    ...sampleConfig,
    iconDataUrl: `data:image/png;base64,${randomIcon}`,
  }).configB64;
  assert.equal(JSON.parse(zlib.gunzipSync(Buffer.from(hugeJoined, 'base64')).toString('utf8')).iconDataUrl, null);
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
