import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { generateAndroidProjectZip } from './androidGenerator';
import { ARTIFACTS_DIR } from './store';
import type { AppConfig } from '../src/lib/types';

// Minimal valid 1x1 PNG (68 bytes)
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

const baseConfig: AppConfig = {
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
  splashTagline: 'Secure Chat',
  iconDataUrl: TINY_PNG_DATA_URL,
  permissions: ['internet', 'network_state', 'camera', 'microphone', 'location', 'contacts', 'notifications', 'media_access'],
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

test('generateAndroidProjectZip embeds uploaded logo as adaptive + legacy launcher icons', async () => {
  const buildId = `bld_gen_test_${Date.now()}`;
  const res = await generateAndroidProjectZip(buildId, baseConfig);
  const zipPath = path.join(ARTIFACTS_DIR, res.relativePath);
  try {
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(zip.files);
    assert.ok(names.some((n) => n.endsWith('res/drawable-nodpi/apqora_custom_icon.png')));
    assert.ok(names.some((n) => n.endsWith('res/mipmap-nodpi/ic_launcher.png')));
    assert.ok(names.some((n) => n.endsWith('res/mipmap-nodpi/ic_launcher_round.png')));
    assert.ok(names.some((n) => n.endsWith('res/mipmap-anydpi-v26/ic_launcher.xml')));
    assert.ok(names.some((n) => n.endsWith('res/mipmap-anydpi-v26/ic_launcher_round.xml')));

    const adaptiveEntry = names.find((n) => n.endsWith('res/mipmap-anydpi-v26/ic_launcher.xml'))!;
    const adaptiveXml = await zip.file(adaptiveEntry)!.async('string');
    assert.match(adaptiveXml, /@drawable\/apqora_custom_icon/);
  } finally {
    fs.rmSync(path.join(ARTIFACTS_DIR, buildId), { recursive: true, force: true });
  }
});

test('generateAndroidProjectZip configures startup permissions, CookieManager, adjustResize, and WebView fixes', async () => {
  const buildId = `bld_gen_perm_${Date.now()}`;
  const res = await generateAndroidProjectZip(buildId, baseConfig);
  const zipPath = path.join(ARTIFACTS_DIR, res.relativePath);
  try {
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(zip.files);
    const manifest = await zip.file(names.find((n) => n.endsWith('AndroidManifest.xml'))!)!.async('string');
    assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
    assert.match(manifest, /android:hardwareAccelerated="true"/);
    assert.match(manifest, /android:icon="@mipmap\/ic_launcher"/);
    assert.match(manifest, /ACCESS_FINE_LOCATION/);
    assert.match(manifest, /ACCESS_COARSE_LOCATION/);
    assert.match(manifest, /READ_CONTACTS/);
    assert.match(manifest, /READ_MEDIA_IMAGES/);
    assert.match(manifest, /READ_MEDIA_VIDEO/);
    assert.match(manifest, /READ_MEDIA_AUDIO/);
    assert.match(manifest, /MODIFY_AUDIO_SETTINGS/);
    assert.match(manifest, /POST_NOTIFICATIONS/);
    assert.match(manifest, /CAMERA/);
    assert.match(manifest, /RECORD_AUDIO/);
    assert.match(manifest, /com\.google\.firebase\.messaging\.default_notification_icon/);
    assert.match(manifest, /android:resource="@drawable\/apqora_custom_icon"/);

    const mainKt = await zip.file(names.find((n) => n.endsWith('MainActivity.kt'))!)!.async('string');
    assert.match(mainKt, /CookieManager\.getInstance\(\)/);
    assert.match(mainKt, /setAcceptThirdPartyCookies/);
    assert.match(mainKt, /requestAllStartupPermissions\(\)/);
    assert.match(mainKt, /Manifest\.permission\.READ_CONTACTS/);
    assert.match(mainKt, /cb\.invoke\(pendingGeoOrigin, granted, granted\)/);
    assert.match(mainKt, /callback\?\.invoke\(origin, true, true\)/);
    assert.match(mainKt, /runOnUiThread/);
    assert.match(mainKt, /replace\("; wv", ""\)/);
    assert.match(mainKt, /useWideViewPort = true/);
    assert.match(mainKt, /loadWithOverviewMode = true/);
    assert.match(mainKt, /isAllowedNavigationUrl/);
    assert.match(mainKt, /file:\/\/\/android_asset\/offline\.html/);
    assert.match(mainKt, /setGeolocationEnabled\(true\)/);
    assert.match(mainKt, /currentPageUrl/);
    assert.match(mainKt, /injectNativeWebBridge\(\)/);
    assert.match(mainKt, /window\.Notification = ApqoraNotification/);
    assert.match(mainKt, /navigator\.permissions\.query/);
    assert.match(mainKt, /setSupportMultipleWindows\(true\)/);
    assert.match(mainKt, /override fun onCreateWindow/);
    assert.match(mainKt, /override fun onCloseWindow/);
    assert.match(mainKt, /fun isAllowedOAuthUrl/);
    assert.match(mainKt, /accounts\.google\.com/);
    assert.match(mainKt, /fun buildCleanMobileUserAgent/);
    assert.ok(mainKt.includes('Regex("Version/\\\\d+\\\\.\\\\d+\\\\s*")'), 'Expected properly escaped Kotlin regex in buildCleanMobileUserAgent');
    assert.ok(mainKt.includes('Regex("\\\\s{2,}")'), 'Expected properly escaped whitespace regex in buildCleanMobileUserAgent');
    assert.match(mainKt, /requested_perms_set/);
    assert.match(mainKt, /getStringSet\("requested_perms_set"/);

    const popupSection = mainKt.slice(mainKt.indexOf('fun openPopupWindow'), mainKt.indexOf('fun configureWebView'));
    assert.ok(popupSection.length > 0);
    assert.doesNotMatch(popupSection, /addJavascriptInterface/);

    const bridgeKt = await zip.file(names.find((n) => n.endsWith('ApqoraBridge.kt'))!)!.async('string');
    assert.match(bridgeKt, /fun getPermissionState/);
    assert.match(bridgeKt, /fun requestPermission/);
    assert.match(bridgeKt, /fun showNotification/);
    assert.match(bridgeKt, /fun getContacts/);
    assert.match(bridgeKt, /READ_CONTACTS/);
    assert.match(bridgeKt, /R\.drawable\.apqora_custom_icon/);
    assert.match(bridgeKt, /setLargeIcon/);

    const proguard = await zip.file(names.find((n) => n.endsWith('proguard-rules.pro'))!)!.async('string');
    assert.match(proguard, /MainActivity/);
    assert.match(proguard, /JavascriptInterface/);
  } finally {
    fs.rmSync(path.join(ARTIFACTS_DIR, buildId), { recursive: true, force: true });
  }
});

test('generateAndroidProjectZip uses uploaded logo in FCM notification service', async () => {
  const buildId = `bld_gen_fcm_${Date.now()}`;
  const res = await generateAndroidProjectZip(buildId, { ...baseConfig, pushNotificationsEnabled: true });
  const zipPath = path.join(ARTIFACTS_DIR, res.relativePath);
  try {
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(zip.files);
    const fcmKt = await zip.file(names.find((n) => n.endsWith('ApqoraMessagingService.kt'))!)!.async('string');
    assert.match(fcmKt, /setSmallIcon\(R\.drawable\.apqora_custom_icon\)/);
    assert.match(fcmKt, /BitmapFactory\.decodeResource\(resources, R\.drawable\.apqora_custom_icon\)/);
    assert.match(fcmKt, /setLargeIcon/);
  } finally {
    fs.rmSync(path.join(ARTIFACTS_DIR, buildId), { recursive: true, force: true });
  }
});
