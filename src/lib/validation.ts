import type { AdminRoleType, UserRole } from './types.js';

export const PACKAGE_NAME_REGEX = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/;
export const SEMVER_REGEX = /^\d+\.\d+(\.\d+)?(-[a-zA-Z0-9.]+)?$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
export const DEEP_LINK_SCHEME_REGEX = /^[a-z][a-z0-9+.-]{1,24}$/;

export function isValidPackageName(name: string): boolean {
  if (!name || name.length > 150) return false;
  return PACKAGE_NAME_REGEX.test(name.trim());
}

export function isValidSemver(version: string): boolean {
  if (!version || version.length > 32) return false;
  return SEMVER_REGEX.test(version.trim());
}

export function isValidVersionCode(code: number): boolean {
  return Number.isInteger(code) && code >= 1 && code <= 2147483647;
}

export function isValidHexColor(color: string): boolean {
  return HEX_COLOR_REGEX.test(color.trim());
}

export function isValidWebsiteUrl(
  rawUrl: string,
  requireHttps = true
): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Website URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid full URL including https://' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only http:// and https:// URLs are supported.' };
  }
  if (requireHttps && parsed.protocol !== 'https:') {
    return { valid: false, error: 'HTTPS is required for secure Android WebView packaging.' };
  }
  if (!parsed.hostname || parsed.hostname.length > 253) {
    return { valid: false, error: 'Invalid website hostname.' };
  }
  return { valid: true, normalized: parsed.toString() };
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }

  if (normalized.includes(':')) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }

  const parts = normalized.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  );
}

export function derivePackageNameFromUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    const parts = host
      .split('.')
      .filter(Boolean)
      .map((part) => part.replace(/[^a-z0-9_]/g, ''))
      .filter(Boolean)
      .map((part) => (/^[a-z]/.test(part) ? part : `app${part}`));
    if (parts.length >= 2) {
      return [...parts].reverse().join('.') + '.app';
    }
    if (parts.length === 1) {
      return `com.${parts[0]}.app`;
    }
  } catch {
    // ignore invalid URL
  }
  return 'com.example.webapp';
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isAnyAdminRole(role: UserRole | null | undefined): role is AdminRoleType {
  return role === 'super_admin' || role === 'admin' || role === 'support_admin';
}

export function canPerformAdminAction(
  role: UserRole | null | undefined,
  action:
    | 'view_admin'
    | 'view_users'
    | 'manage_users'
    | 'delete_users'
    | 'manage_apps'
    | 'manage_builds'
    | 'manage_inquiries'
    | 'add_notes'
    | 'manage_settings'
    | 'manage_roles'
    | 'view_audit'
): boolean {
  if (!isAnyAdminRole(role)) return false;
  switch (action) {
    case 'view_admin':
    case 'view_users':
    case 'manage_inquiries':
    case 'add_notes':
    case 'view_audit':
      return true;
    case 'manage_users':
    case 'delete_users':
    case 'manage_apps':
    case 'manage_builds':
    case 'manage_settings':
      return role === 'admin' || role === 'super_admin';
    case 'manage_roles':
      return role === 'super_admin';
    default:
      return false;
  }
}

export function formatRoleLabel(role: UserRole): string {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'admin') return 'Admin';
  if (role === 'support_admin') return 'Support Admin';
  return 'User';
}

export function evaluateAdminLimits(options: {
  globalMaxApps: number;
  globalMaxBuildsPerMonth: number;
  currentAppCount: number;
  buildsUsedThisMonth: number;
  customMaxApps?: number | null;
  customMaxBuildsPerMonth?: number | null;
  role?: UserRole;
}): {
  maxApps: number;
  maxBuilds: number;
  canCreateApp: boolean;
  canTriggerBuild: boolean;
  remainingApps: number;
  remainingBuilds: number;
} {
  if (isAnyAdminRole(options.role) && options.role !== 'support_admin') {
    const maxApps = options.customMaxApps ?? 10000;
    const maxBuilds = options.customMaxBuildsPerMonth ?? 100000;
    return {
      maxApps,
      maxBuilds,
      canCreateApp: true,
      canTriggerBuild: true,
      remainingApps: Math.max(0, maxApps - options.currentAppCount),
      remainingBuilds: Math.max(0, maxBuilds - options.buildsUsedThisMonth),
    };
  }
  const maxApps = options.customMaxApps ?? options.globalMaxApps;
  const maxBuilds = options.customMaxBuildsPerMonth ?? options.globalMaxBuildsPerMonth;
  const remainingApps = Math.max(0, maxApps - options.currentAppCount);
  const remainingBuilds = Math.max(0, maxBuilds - options.buildsUsedThisMonth);
  return {
    maxApps,
    maxBuilds,
    canCreateApp: options.currentAppCount < maxApps,
    canTriggerBuild: options.buildsUsedThisMonth < maxBuilds,
    remainingApps,
    remainingBuilds,
  };
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function newClientId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}
