/**
 * Resolves backend API URLs.
 * - Empty VITE_API_BASE_URL (default): uses same-origin relative /api/* paths (full-stack Node/Express host).
 * - Set VITE_API_BASE_URL (e.g. https://apqora-api.example.com): directs /api/* calls to the separate backend server when the frontend is hosted statically (e.g. Vercel).
 */
export function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim();
  return raw ? raw.replace(/\/+$/, '') : '';
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}
