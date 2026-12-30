import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, Copy, Download, ExternalLink, Loader2, QrCode } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import { listUserBuilds, recordBuildDownload } from '../../lib/firestoreData';
import type { BuildRecord } from '../../lib/types';
import { formatBytes, formatDate } from '../../lib/validation';

function isSignedApkBuild(b: BuildRecord): boolean {
  return (
    b.status === 'completed' &&
    b.artifactType === 'signed_apk' &&
    Boolean(b.downloadToken) &&
    Boolean(b.artifactFilename?.toLowerCase().endsWith('.apk'))
  );
}

function getPublicUrl(b: BuildRecord): string {
  return b.publicPageUrl || `${window.location.origin}/download/${b.downloadToken}`;
}

export const DownloadsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const buildsQuery = useQuery({
    queryKey: ['builds', user?.uid],
    queryFn: () => listUserBuilds(user!.uid),
    enabled: !!user?.uid,
  });

  const apks = (buildsQuery.data ?? []).filter(isSignedApkBuild);

  const handleCopy = async (b: BuildRecord) => {
    try {
      await navigator.clipboard.writeText(getPublicUrl(b));
      setCopiedId(b.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownload = async (b: BuildRecord) => {
    if (!b.downloadToken || b.downloadRevoked) return;
    await recordBuildDownload(b);
    await queryClient.invalidateQueries({ queryKey: ['builds', user?.uid] });
    const a = document.createElement('a');
    a.href = `/api/downloads/${b.downloadToken}`;
    a.download = b.artifactFilename || `${b.packageName}-v${b.versionName}.apk`;
    a.click();
  };

  return (
    <DashboardLayout title="APK Downloads" breadcrumb="Dashboard / Downloads">
      {buildsQuery.isLoading ? (
        <div className="py-12 flex justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : apks.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No signed APK files have been compiled yet. Configure an Android build worker and trigger a build to get direct APK downloads and public sharing links.
          </p>
          <div className="flex justify-center gap-3">
            <Link
              to="/dashboard/create"
              className="inline-flex px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              Create New App
            </Link>
            <Link
              to="/dashboard/builds"
              className="inline-flex px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              View Build History
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {apks.map((b) => {
            const publicUrl = getPublicUrl(b);
            return (
              <div
                key={b.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      to={`/dashboard/builds/${b.id}`}
                      className="text-sm font-display font-bold text-slate-900 dark:text-white hover:underline"
                    >
                      {b.appName} v{b.versionName}
                    </Link>
                    {b.downloadRevoked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                        <Ban className="w-3.5 h-3.5" />
                        <span>Link Revoked</span>
                      </span>
                    ) : (
                      <BuildStatusText status={b.status} />
                    )}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {formatBytes(b.artifactSizeBytes)} · {formatDate(b.createdAt)} · {b.downloadCount} downloads
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 truncate max-w-xl">
                    <span className="truncate">{publicUrl}</span>
                    {!b.downloadRevoked && (
                      <a
                        href={publicUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-700 dark:text-emerald-400 shrink-0"
                        aria-label="Open public download page"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(b)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedId === b.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === b.id ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(b.downloadRevoked)}
                    onClick={() => handleDownload(b)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download APK</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
};

export const QrDownloadPage: React.FC = () => {
  const { user } = useAuth();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const buildsQuery = useQuery({
    queryKey: ['builds', user?.uid],
    queryFn: () => listUserBuilds(user!.uid),
    enabled: !!user?.uid,
  });

  const apks = (buildsQuery.data ?? []).filter((b) => isSignedApkBuild(b) && !b.downloadRevoked);

  const handleCopy = async (b: BuildRecord) => {
    try {
      await navigator.clipboard.writeText(getPublicUrl(b));
      setCopiedId(b.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <DashboardLayout title="QR Code Downloads" breadcrumb="Dashboard / QR Codes">
      {buildsQuery.isLoading ? (
        <div className="py-12 flex justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : apks.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Active QR codes appear here once a signed APK build is ready. Each QR points directly to the public no-login download URL.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {apks.map((b) => {
            const qrUrl = `/api/downloads/${b.downloadToken}/qr`;
            return (
              <div
                key={b.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col items-center text-center space-y-3"
              >
                <img
                  src={qrUrl}
                  alt={`QR for ${b.appName} v${b.versionName}`}
                  className="w-40 h-40 rounded-lg border border-slate-200 bg-white p-1.5"
                />
                <div className="min-w-0 w-full">
                  <div className="text-sm font-display font-bold text-slate-900 dark:text-white truncate">
                    {b.appName}
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    v{b.versionName} · {b.downloadCount} downloads
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCopy(b)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    {copiedId === b.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === b.id ? 'Copied' : 'Public Link'}</span>
                  </button>
                  <a
                    href={qrUrl}
                    download={`${b.packageName}-v${b.versionName}-qr.png`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Save PNG</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
};
