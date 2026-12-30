import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Copy, Check, Download, QrCode } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import type { BuildRecord } from '../../lib/types';
import { formatBytes, formatDateTime } from '../../lib/validation';

export const BuildHistoryPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [builds, setBuilds] = useState<BuildRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ builds: BuildRecord[] }>('/api/builds')
      .then((res) => setBuilds(res.builds))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  return (
    <DashboardLayout title="Build History" breadcrumb="Dashboard / Builds">
      {loading ? (
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      ) : builds.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center text-sm text-slate-500">
          No build records yet. Create an app to generate your first Kotlin/Gradle Android project.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-3 px-4 font-semibold">App</th>
                <th className="py-3 px-4 font-semibold">Version</th>
                <th className="py-3 px-4 font-semibold">Artifact</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Downloads</th>
                <th className="py-3 px-4 font-semibold text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {builds.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <Link to={`/dashboard/builds/${b.id}`} className="font-semibold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400">
                      {b.appName}
                    </Link>
                    <div className="font-mono text-xs text-slate-500">{b.packageName}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">{b.versionName} ({b.versionCode})</td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                    {b.artifactType === 'signed_apk' ? 'Signed APK' : b.artifactType === 'gradle_project_zip' ? 'Gradle Project ZIP' : '—'}
                    {b.artifactSizeBytes ? ` · ${formatBytes(b.artifactSizeBytes)}` : ''}
                  </td>
                  <td className="py-3 px-4"><BuildStatusText status={b.status} /></td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{b.downloadCount}</td>
                  <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">{formatDateTime(b.createdAt)}</td>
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
  const { id } = useParams();
  const { apiFetch } = useAuth();
  const [build, setBuild] = useState<BuildRecord | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!id) return;
    apiFetch<{ build: BuildRecord }>(`/api/builds/${id}`)
      .then((res) => setBuild(res.build))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load build.'));
  }, [apiFetch, id]);

  const copyLink = async () => {
    if (!build?.downloadUrl) return;
    await navigator.clipboard.writeText(build.downloadUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <DashboardLayout
      title={build ? `${build.appName} v${build.versionName}` : 'Build Details'}
      breadcrumb="Dashboard / Builds / Result"
    >
      {error && <div className="text-sm text-red-700 dark:text-red-400 mb-4">{error}</div>}
      {build && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <BuildStatusText status={build.status} />
                <span className="font-mono text-xs text-slate-500">{build.id}</span>
              </div>

              {build.status === 'awaiting_worker' && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <strong>Honest build notice:</strong> This server does not have OpenJDK, Gradle, Android SDK, or a release keystore installed. APQORA generated a genuine, complete Kotlin/Gradle Android Studio project ZIP (including <span className="font-mono">.github/workflows/build-apk.yml</span>) rather than pretending a mock APK was compiled.
                </div>
              )}

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div><dt className="text-xs text-slate-500">Package Name</dt><dd className="font-mono text-xs mt-0.5">{build.packageName}</dd></div>
                <div><dt className="text-xs text-slate-500">Version</dt><dd className="font-mono text-xs mt-0.5">{build.versionName} (code {build.versionCode})</dd></div>
                <div><dt className="text-xs text-slate-500">Artifact Size</dt><dd className="font-mono text-xs mt-0.5 tabular-nums">{formatBytes(build.artifactSizeBytes)}</dd></div>
                <div><dt className="text-xs text-slate-500">Downloads</dt><dd className="font-mono text-xs mt-0.5 tabular-nums">{build.downloadCount}</dd></div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">SHA-256 Checksum</dt>
                  <dd className="font-mono text-xs break-all mt-0.5 text-slate-700 dark:text-slate-300">{build.sha256Checksum || '—'}</dd>
                </div>
                {build.downloadUrl && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Permanent Download URL</dt>
                    <dd className="mt-1 flex items-center gap-2">
                      <input readOnly value={build.downloadUrl} className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs" />
                      <button type="button" onClick={copyLink} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </dd>
                  </div>
                )}
              </dl>

              {build.downloadToken && (
                <div className="flex flex-wrap gap-3 pt-2">
                  <a
                    href={`/api/downloads/${build.downloadToken}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
                  >
                    <Download className="w-4 h-4" />
                    <span>{build.artifactType === 'signed_apk' ? 'Download Signed APK' : 'Download Kotlin/Gradle Project ZIP'}</span>
                  </a>
                  <a
                    href={`/api/downloads/${build.downloadToken}/qr`}
                    download={`${build.packageName}-qr.png`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Download QR PNG</span>
                  </a>
                </div>
              )}
            </div>

            {build.downloadToken && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col items-center justify-center text-center space-y-3">
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <img
                    src={`/api/downloads/${build.downloadToken}/qr`}
                    alt={`QR code for ${build.appName} permanent download link`}
                    className="w-44 h-44"
                  />
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">Scan to download</div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Resolves to the exact same permanent artifact URL as the button.
                </p>
              </div>
            )}
          </div>

          {/* Real build logs */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-300">Build Logs</div>
            <div className="space-y-1.5 font-mono text-xs overflow-x-auto">
              {build.logs.map((entry, idx) => (
                <div key={idx} className="flex gap-3">
                  <span className="text-slate-500 shrink-0 tabular-nums">{entry.stage}</span>
                  <span className={entry.level === 'error' ? 'text-red-400' : entry.level === 'warn' ? 'text-amber-300' : 'text-emerald-300'}>
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </DashboardLayout>
  );
};
