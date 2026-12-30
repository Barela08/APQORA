import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPerformAdminAction,
  derivePackageNameFromUrl,
  evaluateAdminLimits,
  formatBytes,
  formatRoleLabel,
  isAnyAdminRole,
  isBlockedHostname,
  isPrivateOrReservedIp,
  isSafeHttpUrl,
  isValidHexColor,
  isValidPackageName,
  isValidSemver,
  isValidWebsiteUrl,
} from './validation';

test('package name validation enforces reverse-domain Android format', () => {
  assert.equal(isValidPackageName('com.hackifypro.apqora'), true);
  assert.equal(isValidPackageName('org.example.app_v2'), true);
  assert.equal(isValidPackageName('invalid'), false);
  assert.equal(isValidPackageName('com.uppercase.App'), false);
  assert.equal(isValidPackageName('two.segments'), false);
});

test('website URL validation enforces HTTPS when required', () => {
  assert.equal(isValidWebsiteUrl('https://hackifypro.com', true).valid, true);
  assert.equal(isValidWebsiteUrl('http://hackifypro.com', true).valid, false);
  assert.equal(isValidWebsiteUrl('http://hackifypro.com', false).valid, true);
  assert.equal(isValidWebsiteUrl('javascript:alert(1)', false).valid, false);
  assert.equal(isValidWebsiteUrl('not-a-url', true).valid, false);
});

test('SSRF guards block private IPs and internal hostnames', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  assert.equal(isBlockedHostname('localhost'), true);
  assert.equal(isBlockedHostname('metadata.google.internal'), true);
  assert.equal(isBlockedHostname('example.com'), false);
});

test('RBAC permissions enforce 3-tier admin hierarchy', () => {
  assert.equal(isAnyAdminRole('user'), false);
  assert.equal(isAnyAdminRole('support_admin'), true);
  assert.equal(isAnyAdminRole('admin'), true);
  assert.equal(isAnyAdminRole('super_admin'), true);

  assert.equal(canPerformAdminAction('user', 'view_admin'), false);
  assert.equal(canPerformAdminAction('support_admin', 'view_users'), true);
  assert.equal(canPerformAdminAction('support_admin', 'manage_inquiries'), true);
  assert.equal(canPerformAdminAction('support_admin', 'manage_settings'), false);
  assert.equal(canPerformAdminAction('support_admin', 'delete_users'), false);
  assert.equal(canPerformAdminAction('support_admin', 'manage_roles'), false);

  assert.equal(canPerformAdminAction('admin', 'manage_users'), true);
  assert.equal(canPerformAdminAction('admin', 'manage_apps'), true);
  assert.equal(canPerformAdminAction('admin', 'manage_settings'), true);
  assert.equal(canPerformAdminAction('admin', 'manage_roles'), false);

  assert.equal(canPerformAdminAction('super_admin', 'manage_roles'), true);
  assert.equal(formatRoleLabel('super_admin'), 'Super Admin');
  assert.equal(formatRoleLabel('support_admin'), 'Support Admin');
});

test('evaluateAdminLimits applies global and per-user overrides without plans', () => {
  const globalUser = evaluateAdminLimits({
    globalMaxApps: 10,
    globalMaxBuildsPerMonth: 25,
    currentAppCount: 10,
    buildsUsedThisMonth: 5,
    role: 'user',
  });
  assert.equal(globalUser.canCreateApp, false);
  assert.equal(globalUser.canTriggerBuild, true);
  assert.equal(globalUser.remainingBuilds, 20);

  const overrideUser = evaluateAdminLimits({
    globalMaxApps: 10,
    globalMaxBuildsPerMonth: 25,
    currentAppCount: 12,
    buildsUsedThisMonth: 5,
    customMaxApps: 30,
    role: 'user',
  });
  assert.equal(overrideUser.canCreateApp, true);
  assert.equal(overrideUser.remainingApps, 18);

  const adminUser = evaluateAdminLimits({
    globalMaxApps: 1,
    globalMaxBuildsPerMonth: 1,
    currentAppCount: 50,
    buildsUsedThisMonth: 50,
    role: 'super_admin',
  });
  assert.equal(adminUser.canCreateApp, true);
  assert.equal(adminUser.canTriggerBuild, true);
});

test('helper formatters and validators behave predictably', () => {
  assert.equal(isValidSemver('1.0.0'), true);
  assert.equal(isValidSemver('2.4'), true);
  assert.equal(isValidSemver('v1'), false);
  assert.equal(isValidHexColor('#0F172A'), true);
  assert.equal(isValidHexColor('#fff'), false);
  assert.equal(derivePackageNameFromUrl('https://www.hackifypro.com'), 'com.hackifypro.app');
  assert.equal(isSafeHttpUrl('https://example.com'), true);
  assert.equal(isSafeHttpUrl('javascript:void(0)'), false);
  assert.equal(formatBytes(1536), '1.5 KB');
});
