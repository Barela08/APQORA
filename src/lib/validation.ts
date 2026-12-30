import { PLAN_RANK, PlanRecord, PermissionKey, PERMISSION_CATALOG } from './types';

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

export function isValidWebsiteUrl(rawUrl: string, requireHttps = true): { valid: boolean; normalized?: string; error?: string } {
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

  // IPv4-mapped IPv6
  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }

  // IPv6 checks
  if (normalized.includes(':')) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    return false;
  }

  const parts = normalized.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }
  return false;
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

export function canUsePermission(planId: string, permissionKey: PermissionKey): boolean {
  const def = PERMISSION_CATALOG.find((p) => p.id === permissionKey);
  if (!def) return false;
  const userRank = PLAN_RANK[planId] ?? 0;
  const requiredRank = PLAN_RANK[def.minPlan] ?? 0;
  return userRank >= requiredRank;
}

export function evaluateQuota(options: {
  plan: PlanRecord;
  currentAppCount: number;
  buildsUsedThisMonth: number;
  customMaxApps?: number | null;
  customMaxBuildsPerMonth?: number | null;
}): {
  maxApps: number;
  maxBuilds: number;
  canCreateApp: boolean;
  canTriggerBuild: boolean;
  remainingApps: number;
  remainingBuilds: number;
} {
  const maxApps = options.customMaxApps ?? options.plan.maxApps;
  const maxBuilds = options.customMaxBuildsPerMonth ?? options.plan.maxBuildsPerMonth;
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
