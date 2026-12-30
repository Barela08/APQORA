import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { updateDoc, doc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  PlusCircle,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import { apiUrl } from '../../lib/apiBase';
import { db } from '../../lib/firebase';
import {
  getApplication,
  getBuildRecord,
  listUserBuilds,
  recordBuildDownload,
  saveBuildRecord,
} from '../../lib/firestoreData';
import type { BuildRecord } from '../../lib/types';
import { formatBytes, formatDateTime } from '../../lib/validation';

export const BuildHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const buildsQuery = useQuery({
    queryKey: ['builds', user?.uid],
    queryFn: () => listUserBuilds(user!.uid),
    enabled: !!user?.uid,
  });

  const builds = buildsQuery.data ?? [];

  return (
    <DashboardLayout title="Build History" breadcrumb="Dashboard / Builds">
      {buildsQuery.isLoading ? (
        <div className="py-12 flex justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : builds.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No APK builds recorded yet. Create an app to trigger your first Android build.
          </p>
          <Link
            to="/dashboard/create"
            className="inline-flex px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
          >
            Create New App
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Application</th>
                <th className="py-3 px-4 font-semibold">Version</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">APK Size</th>
                <th className="py-3 px-4 font-semibold">Downloads</th>
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-4 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {builds.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{b.appName}</div>
                    <div className="font-mono text-xs text-slate-500">{b.packageName}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">
                    v{b.versionName} ({b.versionCode})
                  </td>
                  <td className="py-3 px-4">
                    <BuildStatusText status={b.status} />
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {b.artifactType === 'signed_apk' ? formatBytes(b.artifactSizeBytes) : '—'}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {b.downloadCount}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(b.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Link
                      to={`/dashboard/builds/${b.id}`}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardLayout>
  );
};

export const BuildDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, settings, apiFetch } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [copied, setCopied] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [exportingSource, setExportingSource] = useState(false);
  const [exportError, setExportError] = useState('');
  const [showDevExport, setShowDevExport] = useState(false);

  const buildQuery = useQuery({
    queryKey: ['build', id],
    queryFn: () => getBuildRecord(id!),
    enabled: !!id,
  });

  const build = buildQuery.data;

  const isRealSignedApk =
    build?.status === 'completed' &&
    build.artifactType === 'signed_apk' &&
    Boolean(build.downloadToken) &&
    Boolean(build.artifactFilename?.toLowerCase().endsWith('.apk'));

  const publicPageUrl =
    build?.publicPageUrl ||
    (build?.downloadToken ? `${window.location.origin}/download/${build.downloadToken}` : null);
  const directApkUrl =
    build?.directDownloadUrl ||
    (build?.downloadToken ? `/api/downloads/${build.downloadToken}` : null);
  const qrUrl =
    isRealSignedApk && build?.downloadToken && !build.downloadRevoked
      ? `/api/downloads/${build.downloadToken}/qr`
      : null;

  const handleCopy = async () => {
    if (!publicPageUrl) return;
    try {
      await navigator.clipboard.writeText(publicPageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked
    }
  };

  const handleDirectApkDownload = async () => {
    if (!build || !isRealSignedApk || !directApkUrl || build.downloadRevoked) return;
    await recordBuildDownload(build);
    await queryClient.invalidateQueries({ queryKey: ['build', build.id] });
    await queryClient.invalidateQueries({ queryKey: ['builds', user?.uid] });
    const a = document.createElement('a');
    a.href = directApkUrl;
    a.download = build.artifactFilename || `${build.packageName}-v${build.versionName}.apk`;
    a.click();
  };

  const handleRetryBuild = async () => {
    if (!build || !user) return;
    setRetrying(true);
    setExportError('');
    try {
      const appRecord = await getApplication(build.appId);
      if (!appRecord) throw new Error('Parent application not found.');

      const { auth } = await import('../../lib/firebase');
      const token = await auth.currentUser?.getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(apiUrl('/api/build'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          appId: appRecord.id,
          config: appRecord.config,
          requireHttps: settings.requireHttpsUrls,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { build?: BuildRecord; error?: string };
      if (!json.build) {
        throw new Error(json.error || 'Build failed.');
      }
      await saveBuildRecord(json.build);
      await queryClient.invalidateQueries({ queryKey: ['builds', user.uid] });
      navigate(`/dashboard/builds/${json.build.id}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetrying(false);
    }
  };

  const handleDeveloperSourceExport = async () => {
    if (!build || !user) return;
    setExportingSource(true);
    setExportError('');
    try {
      const appRecord = await getApplication(build.appId);
      if (!appRecord) throw new Error('Parent application not found.');

      const { auth } = await import('../../lib/firebase');
      const token = await auth.currentUser?.getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(apiUrl('/api/builds/export-source?download=1'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ buildId: build.id, config: appRecord.config }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Source export failed (${res.status}).`);
      }

      const disposition = res.headers.get('Content-Disposition') || '';
      const nameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename = nameMatch?.[1] || `${build.packageName}-android-project.zip`;

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Developer source export failed.');
    } finally {
      setExportingSource(false);
    }
  };

  if (buildQuery.isLoading) {
    return (
      <DashboardLayout title="Build Result">
        <div className="py-12 flex justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      </DashboardLayout>
    );
  }

  if (!build) {
    return (
      <DashboardLayout title="Build Not Found">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">Build record not found.</p>
          <Link to="/dashboard/builds" className="text-sm font-semibold text-emerald-700 hover:underline">
            Back to Build History
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title={`${build.appName} v${build.versionName}`}
      breadcrumb="Dashboard / Build Result"
    >
      <div className="space-y-6">
        <Link
          to="/dashboard/builds"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Build History</span>
        </Link>

        {/* Revoked Link Alert */}
        {build.downloadRevoked && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 flex items-start gap-3 text-xs text-red-900 dark:text-red-200">
            <Ban className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Public Download Link Revoked</div>
              <p className="mt-0.5">
                {build.revokedReason || 'An administrator revoked the public link and QR code for this build.'}
              </p>
            </div>
          </div>
        )}

        {/* Genuine Signed APK Result Layout */}
        {isRealSignedApk ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-7 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  {build.iconDataUrl ? (
                    <img
                      src={build.iconDataUrl}
                      alt=""
                      className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-[#0F172A] text-emerald-400 flex items-center justify-center border border-slate-200 dark:border-slate-700">
                      <Smartphone className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <h2 className="text-xl font-display font-extrabold text-slate-900 dark:text-white">
                      {build.appName}
                    </h2>
                    <div className="font-mono text-xs text-slate-500">{build.packageName}</div>
                    <div className="mt-1">
                      <BuildStatusText status={build.status} />
                    </div>
                  </div>
                </div>
                {build.apkVerified && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Signature Verified</span>
                  </span>
                )}
              </div>

              {/* Clean Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <div className="text-slate-500">Version</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                    v{build.versionName} ({build.versionCode})
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">APK File Size</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatBytes(build.artifactSizeBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Total Downloads</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {build.downloadCount}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Build Date</div>
                  <div className="font-medium text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatDateTime(build.createdAt)}
                  </div>
                </div>
              </div>

              {/* 4 Main Actions (NO misleading ZIP button) */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={Boolean(build.downloadRevoked)}
                  onClick={handleDirectApkDownload}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download APK</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Link Copied' : 'Copy Public Link'}</span>
                </button>
                {qrUrl && (
                  <a
                    href={qrUrl}
                    download={`${build.packageName}-v${build.versionName}-qr.png`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Download QR Code</span>
                  </a>
                )}
                <Link
                  to={`/dashboard/apps/${build.appId}`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Create New Version</span>
                </Link>
              </div>

              {/* Public Link Display */}
              {publicPageUrl && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold">Public Download URL (no login required)</span>
                    <a
                      href={publicPageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                    >
                      <span>Open Page</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <input
                    readOnly
                    value={publicPageUrl}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-200"
                  />
                </div>
              )}

              {/* Checksum */}
              {build.sha256Checksum && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    SHA-256 Checksum
                  </div>
                  <div className="font-mono text-[11px] break-all rounded-lg bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 px-3 py-2 text-slate-600 dark:text-slate-300">
                    {build.sha256Checksum}
                  </div>
                </div>
              )}
            </div>

            {/* QR Code Panel */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col items-center justify-center text-center space-y-3">
              {qrUrl ? (
                <>
                  <img
                    src={qrUrl}
                    alt={`QR code for ${build.appName}`}
                    className="w-48 h-48 rounded-lg border border-slate-200 bg-white p-2"
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Anyone scanning this code opens the public download page and downloads the APK without logging in.
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500">QR unavailable while link is revoked.</p>
              )}
            </div>
          </div>
        ) : (
          /* Honest Worker Error / Failed Build Panel — NEVER falsely reports APK success! */
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#0F172A] p-6 sm:p-7 space-y-5">
            <div className="flex items-start gap-3.5">
              <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-2 min-w-0">
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {build.status === 'awaiting_worker'
                    ? 'No Signed APK Produced — Worker Required'
                    : 'APK Build Failed — Worker Configuration Required'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  {build.errorMessage ||
                    'An Android SDK/Gradle build worker with a release signing keystore is required to compile genuine signed APKs. APQORA never generates fake APKs or renames ZIP files to .apk.'}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-3">
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Option 1 — Free APK Build via GitHub Actions (No Server Required):
                </div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Click <strong>Export Source ZIP</strong> below (contains your complete Kotlin/Gradle project + <span className="font-mono">.github/workflows/build-apk.yml</span>).</li>
                  <li>Extract and push the folder to a GitHub repository.</li>
                  <li>Open the repo&apos;s <strong>Actions</strong> tab to download your compiled installable <span className="font-mono">.apk</span> artifact (add <span className="font-mono">APQORA_KEYSTORE_BASE64</span> secret for release signing).</li>
                </ol>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Option 2 — Direct In-App Signed APK Builds:
                </div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Deploy the bundled <span className="font-mono">/worker/Dockerfile</span> container on Cloud Run, Railway, Fly.io, or a VPS with OpenJDK 17, Gradle 8.7, Android SDK 34, and your release keystore.</li>
                  <li>Set <span className="font-mono">APQORA_BUILD_WORKER_URL</span> and <span className="font-mono">APQORA_BUILD_WORKER_SECRET</span> on the APQORA backend.</li>
                  <li>Click <strong>Retry APK Build</strong> below once the worker is online.</li>
                </ol>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={retrying}
                onClick={handleRetryBuild}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {retrying ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                <span>Retry APK Build</span>
              </button>
              <button
                type="button"
                disabled={exportingSource}
                onClick={handleDeveloperSourceExport}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-600/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-60 text-sm font-semibold cursor-pointer"
              >
                {exportingSource ? <Loader2 className="w-4 h-4 animate-spin" /> : <Code2 className="w-4 h-4" />}
                <span>Export Source ZIP (Not an APK)</span>
              </button>
              <Link
                to={`/dashboard/apps/${build.appId}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Edit App / New Version</span>
              </Link>
              <button
                type="button"
                onClick={() => setShowDevExport((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer sm:ml-auto"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{showDevExport ? 'Hide Export Info' : 'About Source ZIP'}</span>
              </button>
            </div>

            {showDevExport && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-900 dark:text-white">Developer Source Export (Not an APK):</strong>{' '}
                  Export the raw Kotlin/Gradle Android Studio project to compile locally or via GitHub Actions.
                </div>
                <button
                  type="button"
                  disabled={exportingSource}
                  onClick={handleDeveloperSourceExport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                >
                  {exportingSource ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
                  <span>Export Source ZIP</span>
                </button>
              </div>
            )}

            {exportError && (
              <p className="text-xs text-red-600 dark:text-red-400">{exportError}</p>
            )}
          </div>
        )}

        {/* Build Logs */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Build Logs ({build.logs?.length || 0})
            </h2>
          </div>
          <div className="bg-slate-950 text-slate-200 font-mono text-xs p-4 space-y-2.5 sm:space-y-1.5 max-h-96 overflow-y-auto overflow-x-hidden">
            {build.logs && build.logs.length > 0 ? (
              build.logs.map((entry, idx) => (
                <div
                  key={idx}
                  className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-3 border-b border-slate-800/70 sm:border-0 pb-2 sm:pb-0 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-slate-500 tabular-nums">
                      {entry.timestamp.slice(11, 19)}
                    </span>
                    <span
                      className={`uppercase w-11 ${
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warn'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {entry.level}
                    </span>
                    <span className="text-cyan-400">[{entry.stage}]</span>
                  </div>
                  <span className="break-words min-w-0 leading-relaxed text-slate-200">
                    {entry.message}
                  </span>
                </div>
              ))
            ) : (
              <div className="text-slate-500">No log entries recorded.</div>
            )}
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
};
