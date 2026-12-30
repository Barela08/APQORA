import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgressFromSteps,
  getGitHubActionsConfig,
  makeSignedGhToken,
  parseSignedGhToken,
  prepareConfigForDispatch,
} from './githubActionsBuilder';
import type { AppConfig } from '../src/lib/types';

const sampleConfig: AppConfig = {
  websiteUrl: 'https://example.com',
  appName: 'HAXCHAT',
  packageName: 'com.hackifypro.haxchat',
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

test('getGitHubActionsConfig validates required token and owner/repo format', () => {
  const prevToken = process.env.APQORA_GH_TOKEN;
  const prevRepo = process.env.APQORA_GH_REPO;
  try {
    delete process.env.APQORA_GH_TOKEN;
    delete process.env.APQORA_GH_REPO;
    assert.equal(getGitHubActionsConfig(), null);

    process.env.APQORA_GH_TOKEN = 'ghp_test_token_123';
    process.env.APQORA_GH_REPO = 'invalid-repo-format';
    assert.equal(getGitHubActionsConfig(), null);

    process.env.APQORA_GH_REPO = 'Barela08/APQORA';
    const cfg = getGitHubActionsConfig();
    assert.ok(cfg);
    assert.equal(cfg.owner, 'Barela08');
    assert.equal(cfg.repoName, 'APQORA');
    assert.equal(cfg.workflow, 'build-apk.yml');
  } finally {
    if (prevToken === undefined) delete process.env.APQORA_GH_TOKEN;
    else process.env.APQORA_GH_TOKEN = prevToken;
    if (prevRepo === undefined) delete process.env.APQORA_GH_REPO;
    else process.env.APQORA_GH_REPO = prevRepo;
  }
});

test('makeSignedGhToken and parseSignedGhToken verify HMAC signature and reject tampering', () => {
  const secret = 'ghp_mock_signing_secret_xyz';
  const token = makeSignedGhToken(987654321, secret);
  assert.match(token, /^gh_987654321_[a-zA-Z0-9_-]{20}$/);
  assert.equal(parseSignedGhToken(token, secret), 987654321);
  // Wrong secret rejected
  assert.equal(parseSignedGhToken(token, 'ghp_other_secret'), null);
  // Tampered artifact ID rejected
  const tampered = token.replace('987654321', '987654322');
  assert.equal(parseSignedGhToken(tampered, secret), null);
});

test('prepareConfigForDispatch keeps small icons and strips oversized icons under GitHub 65KB limit', () => {
  const small = prepareConfigForDispatch({
    ...sampleConfig,
    iconDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.equal(small.iconOmitted, false);
  assert.ok(small.configJson.includes('iVBORw0KGgo='));

  const huge = prepareConfigForDispatch({
    ...sampleConfig,
    iconDataUrl: `data:image/png;base64,${'A'.repeat(60_000)}`,
  });
  assert.equal(huge.iconOmitted, true);
  assert.equal(JSON.parse(huge.configJson).iconDataUrl, null);
  assert.ok(huge.configJson.length < 5_000);
});

test('computeProgressFromSteps maps workflow steps to white-label percentages without GitHub mentions', () => {
  const early = computeProgressFromSteps([
    { name: 'Validate build ID', status: 'completed', conclusion: 'success' },
    { name: 'Setup OpenJDK 17', status: 'in_progress', conclusion: null },
  ]);
  assert.equal(early.progress, 28);
  assert.ok(!/github|ubuntu|gradle/i.test(early.stageLabel));

  const compiling = computeProgressFromSteps([
    { name: 'Generate Kotlin/Gradle Android project', status: 'completed', conclusion: 'success' },
    { name: 'Compile Android APK', status: 'in_progress', conclusion: null },
  ]);
  assert.equal(compiling.progress, 82);
  assert.match(compiling.stageLabel, /compiling/i);
  assert.ok(!/github|ubuntu|actions/i.test(compiling.stageLabel));

  const done = computeProgressFromSteps([
    { name: 'Upload compiled APK artifact', status: 'completed', conclusion: 'success' },
  ]);
  assert.equal(done.progress, 98);
});
