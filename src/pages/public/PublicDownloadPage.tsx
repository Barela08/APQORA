import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { ApqoraLogo } from '../../components/ApqoraLogo';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';
import type { PublicDownloadInfo } from '../../lib/types';
import { apiUrl } from '../../lib/apiBase';
import { formatBytes, formatDate } from '../../lib/validation';

/**
 * Unauthenticated public download page for shared APK links (/download/:token).
 * Never redirects to login, and never exposes owner emails, user IDs, or build logs.
 */
export const PublicDownloadPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const [info, setInfo] = useState<PublicDownloadInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [started, setStarted] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!token) {
        setErrorMsg('Invalid download link.');
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(apiUrl(`/api/downloads/${encodeURIComponent(token)}/info`));
        const data = (await res.json().catch(() => ({}))) as PublicDownloadInfo & { error?: string };
        if (!active) return;
        if (!res.ok) {
          setErrorMsg(data.error || 'This APK download link is unavailable.');
          setInfo(null);
        } else {
          setInfo(data);
        }
      } catch {
        if (active) setErrorMsg('Unable to reach the download server. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (info && !info.revoked && params.get('autodownload') === '1' && !started) {
      setStarted(true);
      const a = document.createElement('a');
      a.href = apiUrl(`/api/downloads/${encodeURIComponent(info.token)}`);
      a.download = info.artifactFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }, [info, params, started]);

  const handleDownload = () => {
    if (!info || info.revoked) return;
    setStarted(true);
    const a = document.createElement('a');
    a.href = apiUrl(`/api/downloads/${encodeURIComponent(info.token)}`);
    a.download = info.artifactFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setInfo((prev) => (prev ? { ...prev, downloadCount: prev.downloadCount + 1 } : prev));
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1117] dark:text-slate-100">
      <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117] flex items-center justify-between">
        <Link to="/" className="shrink-0">
          <ApqoraLogo variant="horizontal" size="sm" />
        </Link>
        <ThemeSwitcher compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-6">
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-3 text-sm text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span>Loading APK details…</span>
            </div>
          ) : errorMsg || !info ? (
            <div className="py-8 text-center space-y-4">
              <AlertTriangle className="w-10 h-10 text-amber-600 mx-auto" />
              <div className="space-y-1.5">
                <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                  Download Unavailable
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {errorMsg || 'This APK download link does not exist or has expired.'}
                </p>
              </div>
              <Link
                to="/"
                className="inline-flex px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Visit APQORA
              </Link>
            </div>
          ) : info.revoked ? (
            <div className="py-8 text-center space-y-4">
              <Ban className="w-10 h-10 text-red-600 mx-auto" />
              <div className="space-y-1.5">
                <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                  Download Link Revoked
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {info.revokedReason || 'This public APK download link has been disabled by an administrator.'}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* App Identity */}
              <div className="flex items-center gap-4">
                {info.iconDataUrl ? (
                  <img
                    src={info.iconDataUrl}
                    alt={`${info.appName} icon`}
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[#0F172A] dark:bg-emerald-950 text-emerald-400 flex items-center justify-center border border-slate-200 dark:border-slate-700 shrink-0">
                    <Smartphone className="w-7 h-7" />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-2xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                    {info.appName}
                  </h1>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {info.packageName}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{info.apkVerified ? 'Verified Signed Android APK' : 'Signed Android APK'}</span>
                  </div>
                </div>
              </div>

              {/* Clean Metadata Grid */}
              <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 p-4 text-center">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-500">Version</div>
                  <div className="mt-0.5 text-sm font-mono font-bold tabular-nums">v{info.versionName}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-500">Size</div>
                  <div className="mt-0.5 text-sm font-mono font-bold tabular-nums">
                    {formatBytes(info.artifactSizeBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-500">Downloads</div>
                  <div className="mt-0.5 text-sm font-mono font-bold tabular-nums">
                    {info.downloadCount}
                  </div>
                </div>
              </div>

              {/* Primary Direct Download Action */}
              <button
                type="button"
                onClick={handleDownload}
                className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-base font-display font-bold transition-colors cursor-pointer"
              >
                <Download className="w-5 h-5" />
                <span>Download APK</span>
              </button>

              {started && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Download started. If it doesn&apos;t begin automatically, tap{' '}
                    <a
                      href={`/api/downloads/${encodeURIComponent(info.token)}`}
                      className="font-semibold underline"
                    >
                      direct APK link
                    </a>
                    .
                  </span>
                </div>
              )}

              {/* Checksum */}
              <div className="text-xs space-y-1">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="font-semibold">SHA-256 Checksum</span>
                  <span className="tabular-nums">{formatDate(info.createdAt)}</span>
                </div>
                <div className="font-mono text-[11px] break-all rounded-lg bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 px-3 py-2 text-slate-600 dark:text-slate-300">
                  {info.sha256Checksum}
                </div>
              </div>

              {/* Basic Installation Instructions */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  How to Install on Android
                </h2>
                <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  <li>Tap <strong>Download APK</strong> above to save <span className="font-mono">{info.artifactFilename}</span> to your device.</li>
                  <li>Open the downloaded file from your browser or Downloads folder.</li>
                  <li>If prompted, allow installation from this source in Android settings.</li>
                  <li>Tap <strong>Install</strong> and launch <strong>{info.appName}</strong>.</li>
                </ol>
              </div>
            </>
          )}
        </div>
      </main>

      <footer className="py-5 px-4 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117]">
        Served securely by <strong>APQORA</strong> · A product of <strong>HackifyPro</strong>. No account required to download.
      </footer>
    </div>
  );
};
