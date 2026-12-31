import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  buildCircleCiArtifactsUrl,
  CCI_PARAM_CHUNK_SIZE,
  CCI_PARAM_MAX_CHUNKS,
  classifyCircleCiJobStatus,
  computeCircleCiProgress,
  fetchCircleCiArtifact,
  getCircleCiConfig,
  isCircleCiArtifactHost,
  listCircleCiJobArtifacts,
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

  // High-entropy base64 icon exceeds max compressed chunk budget (90 * 500 = 45,000) -> cleanly stripped
  const randomIcon = crypto.randomBytes(50_000).toString('base64');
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

test('fetchCircleCiArtifact strips Authorization on multi-hop redirect to external storage', async () => {
  assert.equal(isCircleCiArtifactHost('circleci.com'), true);
  assert.equal(isCircleCiArtifactHost('output.circle-artifacts.com'), true);
  assert.equal(isCircleCiArtifactHost('s3.amazonaws.com'), false);
  assert.equal(isCircleCiArtifactHost('evil-circleci.com'), false);

  const seen: Array<{ url: string; auth: string | undefined }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const hdrs = init?.headers as Record<string, string> | undefined;
    seen.push({ url, auth: hdrs?.Authorization });
    if (seen.length === 1) {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://output.circle-artifacts.com/output/job/1/app.apk' },
      });
    }
    if (seen.length === 2) {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://circle-production-action-output.s3.amazonaws.com/app.apk?sig=1' },
      });
    }
    return new Response('apk-bytes', { status: 200 });
  };

  const res = await fetchCircleCiArtifact(
    'https://circleci.com/api/v2/artifact/1',
    'CCIPAT_secret_12345',
    fakeFetch
  );
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'apk-bytes');
  assert.equal(seen.length, 3);
  assert.equal(seen[0].auth, 'Bearer CCIPAT_secret_12345');
  assert.equal(seen[1].auth, 'Bearer CCIPAT_secret_12345');
  assert.equal(seen[2].auth, undefined);
});

test('classifyCircleCiJobStatus treats pre-run states as queued and only real errors as failed', () => {
  for (const s of ['queued', 'blocked', 'not_run', 'not_running', 'pending', 'on_hold', 'created', 'scheduled', 'initializing', 'waiting', 'retried', '']) {
    assert.equal(classifyCircleCiJobStatus(s), 'queued', `expected queued for ${s}`);
  }
  assert.equal(classifyCircleCiJobStatus('running'), 'building');
  assert.equal(classifyCircleCiJobStatus('success'), 'completed');
  assert.equal(classifyCircleCiJobStatus('canceled'), 'cancelled');
  assert.equal(classifyCircleCiJobStatus('cancelled'), 'cancelled');
  for (const s of ['failed', 'failing', 'timedout', 'infrastructure_fail', 'error', 'terminated-unknown', 'unauthorized', 'not_found']) {
    assert.equal(classifyCircleCiJobStatus(s), 'failed', `expected failed for ${s}`);
  }
});

test('buildCircleCiArtifactsUrl omits /job/ and listCircleCiJobArtifacts supports v1.1 fallback on 404', async () => {
  assert.equal(
    buildCircleCiArtifactsUrl('gh/Barela08/APQORA', 17, 'v2'),
    'https://circleci.com/api/v2/project/gh/Barela08/APQORA/17/artifacts'
  );
  assert.equal(
    buildCircleCiArtifactsUrl('gh/Barela08/APQORA', 17, 'v1.1'),
    'https://circleci.com/api/v1.1/project/gh/Barela08/APQORA/17/artifacts'
  );

  // v2 success
  const v2Items = await listCircleCiJobArtifacts('gh/Barela08/APQORA', 17, 'tok', async (url) => {
    assert.equal(String(url), 'https://circleci.com/api/v2/project/gh/Barela08/APQORA/17/artifacts');
    return new Response(JSON.stringify({ items: [{ path: 'apqora/bld_1/app.apk', url: 'https://output.circle-artifacts.com/app.apk' }] }), {
      status: 200,
    });
  });
  assert.equal(v2Items.length, 1);
  assert.equal(v2Items[0].path, 'apqora/bld_1/app.apk');

  // v2 404 -> v1.1 array fallback
  const calls: string[] = [];
  const v1Items = await listCircleCiJobArtifacts('gh/Barela08/APQORA', 17, 'tok', async (url) => {
    calls.push(String(url));
    if (calls.length === 1) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify([{ path: 'apqora/bld_1/app.apk', url: 'https://output.circle-artifacts.com/app.apk' }]), {
      status: 200,
    });
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0], 'https://circleci.com/api/v2/project/gh/Barela08/APQORA/17/artifacts');
  assert.equal(calls[1], 'https://circleci.com/api/v1.1/project/gh/Barela08/APQORA/17/artifacts');
  assert.equal(v1Items.length, 1);
});
