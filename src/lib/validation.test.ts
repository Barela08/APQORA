import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidPackageName,
  isValidSemver,
  isValidVersionCode,
  isValidWebsiteUrl,
  isPrivateOrReservedIp,
  isBlockedHostname,
  derivePackageNameFromUrl,
  canUsePermission,
  evaluateQuota,
  escapeXml,
} from './validation';
import { PlanRecord } from './types';

test('package name validation accepts valid reverse-domain names and rejects invalid ones', () => {
  assert.equal(isValidPackageName('com.hackifypro.apqora'), true);
  assert.equal(isValidPackageName('io.example.my_app2'), true);
  assert.equal(isValidPackageName('com.example'), false);
  assert.equal(isValidPackageName('Com.Example.App'), false);
  assert.equal(isValidPackageName('com.123.app'), false);
  assert.equal(isValidPackageName('com.example.app;rm -rf /'), false);
});

test('semver and versionCode validation enforce Android constraints', () => {
  assert.equal(isValidSemver('1.0.0'), true);
  assert.equal(isValidSemver('2.4'), true);
  assert.equal(isValidSemver('1.0.0-beta.1'), true);
  assert.equal(isValidSemver('v1.0.0'), false);
  assert.equal(isValidVersionCode(1), true);
  assert.equal(isValidVersionCode(42), true);
  assert.equal(isValidVersionCode(0), false);
  assert.equal(isValidVersionCode(1.5), false);
});

test('website URL validation enforces HTTPS when required', () => {
  assert.equal(isValidWebsiteUrl('https://example.com', true).valid, true);
  assert.equal(isValidWebsiteUrl('http://example.com', true).valid, false);
  assert.equal(isValidWebsiteUrl('http://example.com', false).valid, true);
  assert.equal(isValidWebsiteUrl('javascript:alert(1)', true).valid, false);
  assert.equal(isValidWebsiteUrl('file:///etc/passwd', false).valid, false);
});

test('SSRF IP classifier blocks loopback, private, link-local, metadata, and ULA addresses', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);
});

test('blocked hostname rejects localhost and internal domains', () => {
  assert.equal(isBlockedHostname('localhost'), true);
  assert.equal(isBlockedHostname('api.localhost'), true);
  assert.equal(isBlockedHostname('metadata.google.internal'), true);
  assert.equal(isBlockedHostname('example.com'), false);
});

test('derivePackageNameFromUrl creates valid package name from domain', () => {
  const pkg = derivePackageNameFromUrl('https://www.hackifypro.com/app');
  assert.equal(pkg, 'com.hackifypro.app');
  assert.equal(isValidPackageName(pkg), true);
});

test('permission plan gating restricts pro/business permissions on free plan', () => {
  assert.equal(canUsePermission('free', 'internet'), true);
  assert.equal(canUsePermission('free', 'file_access'), true);
  assert.equal(canUsePermission('free', 'camera'), false);
  assert.equal(canUsePermission('pro', 'camera'), true);
  assert.equal(canUsePermission('pro', 'biometric'), false);
  assert.equal(canUsePermission('business', 'biometric'), true);
});

test('evaluateQuota enforces plan limits and custom admin overrides', () => {
  const freePlan: PlanRecord = {
    id: 'free',
    name: 'Free',
    tagline: 'Starter',
    priceMonthlyUsd: 0,
    priceYearlyUsd: 0,
    currency: 'USD',
    maxApps: 1,
    maxBuildsPerMonth: 3,
    isPublic: true,
    isActive: true,
    features: {
      customBranding: false,
      customSplash: false,
      advancedPermissions: false,
      pushNotifications: false,
      deepLinks: false,
      priorityQueue: false,
      teamAccess: false,
      dedicatedWorker: false,
      versionHistory: false,
    },
    highlights: [],
    updatedAt: new Date().toISOString(),
  };

  const atLimit = evaluateQuota({ plan: freePlan, currentAppCount: 1, buildsUsedThisMonth: 3 });
  assert.equal(atLimit.canCreateApp, false);
  assert.equal(atLimit.canTriggerBuild, false);

  const overridden = evaluateQuota({
    plan: freePlan,
    currentAppCount: 1,
    buildsUsedThisMonth: 3,
    customMaxApps: 5,
    customMaxBuildsPerMonth: 10,
  });
  assert.equal(overridden.canCreateApp, true);
  assert.equal(overridden.canTriggerBuild, true);
  assert.equal(overridden.remainingApps, 4);
  assert.equal(overridden.remainingBuilds, 7);
});

test('escapeXml escapes dangerous XML characters', () => {
  assert.equal(escapeXml('A & "B" <C>'), 'A &amp; &quot;B&quot; &lt;C&gt;');
});
