import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Check, Download, QrCode } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useAuth } from '../../components/AuthContext';
import type { BuildRecord } from '../../lib/types';
import { formatBytes, formatDate } from '../../lib/validation';

export const DownloadsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [builds, setBuilds] = useState<BuildRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ builds: BuildRecord[] }>('/api/builds')
      .then((res) => setBuilds(res.builds.filter((b) => Boolean(b.downloadToken))))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  const copy = async (b: BuildRecord) => {
    if (!b.downloadUrl) return;
    await navigator.clipboard.writeText(b.downloadUrl);
    setCopiedId(b.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <DashboardLayout title="APK & Project Downloads" breadcrumb="Dashboard / Downloads">
      {loading ? (
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      ) : builds.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center text-sm text-slate-500">
          No downloadable artifacts yet. Generate a build to receive a permanent download link.
        </div>
      ) : (
        <div className="space-y-4">
          {builds.map((b) => (
            <div key={b.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <Link to={`/dashboard/builds/${b.id}`} className="font-display font-bold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400">
                  {b.appName} v{b.versionName}
                </Link>
                <div className="text-xs font-mono text-slate-500 truncate">{b.packageName} · {formatBytes(b.artifactSizeBytes)}</div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {b.artifactType === 'signed_apk' ? 'Signed APK' : 'Kotlin/Gradle Project ZIP'} · {b.downloadCount} downloads · {formatDate(b.createdAt)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button type="button" onClick={() => copy(b)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer">
                  {copiedId === b.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === b.id ? 'Copied' : 'Copy Link'}</span>
                </button>
                <a href={`/api/downloads/${b.downloadToken}`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold">
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};

export const QrDownloadPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [builds, setBuilds] = useState<BuildRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ builds: BuildRecord[] }>('/api/builds')
      .then((res) => setBuilds(res.builds.filter((b) => Boolean(b.downloadToken))))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  return (
    <DashboardLayout title="QR Download" breadcrumb="Dashboard / QR Download">
      {loading ? (
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      ) : builds.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center text-sm text-slate-500">
          No QR codes generated yet. Build an application to produce a scannable permanent QR code.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {builds.map((b) => (
            <div key={b.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col items-center text-center space-y-3">
              <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                <img src={`/api/downloads/${b.downloadToken}/qr`} alt={`QR code for ${b.appName}`} className="w-36 h-36" />
              </div>
              <div>
                <div className="font-display font-bold text-sm text-slate-900 dark:text-white">{b.appName} v{b.versionName}</div>
                <div className="font-mono text-[11px] text-slate-500">{b.packageName}</div>
              </div>
              <a href={`/api/downloads/${b.downloadToken}/qr`} download={`${b.packageName}-qr.png`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
                <QrCode className="w-3.5 h-3.5" />
                <span>Download QR PNG</span>
              </a>
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};
