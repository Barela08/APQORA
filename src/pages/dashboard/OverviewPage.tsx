import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, ArrowRight, Wrench } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import type { ApplicationRecord, BuildRecord, PlanRecord } from '../../lib/types';
import type { QuotaSummary } from '../../components/AuthContext';
import { formatDateTime } from '../../lib/validation';

interface OverviewResponse {
  stats: {
    totalApps: number;
    totalBuilds: number;
    successfulBuilds: number;
    sourceReadyBuilds: number;
    failedBuilds: number;
    totalDownloads: number;
    unreadNotifications: number;
  };
  plan: PlanRecord;
  quota: QuotaSummary;
  recentBuilds: BuildRecord[];
  recentApps: ApplicationRecord[];
}

export const OverviewPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [envStatus, setEnvStatus] = useState<{ canCompileRealApk: boolean; canSignReleaseApk: boolean } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<OverviewResponse>('/api/dashboard/overview'),
      apiFetch<{ canCompileRealApk: boolean; canSignReleaseApk: boolean }>('/api/environment/status'),
    ])
      .then(([ov, env]) => {
        setData(ov);
        setEnvStatus(env);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard.'))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  return (
    <DashboardLayout
      title="Overview"
      breadcrumb="Dashboard"
      actions={
        <Link
          to="/dashboard/create"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Create App</span>
        </Link>
      }
    >
      {error && (
        <div role="alert" className="mb-6 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {envStatus && !envStatus.canCompileRealApk && (
        <div className="mb-6 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          <Wrench className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-semibold">Android SDK worker not connected on this server</div>
            <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
              Builds currently generate real, complete Kotlin/Gradle Android Studio project ZIP archives with SHA-256 checksums, permanent download links, QR codes, and a ready GitHub Actions workflow. No fake APK binaries are generated.{' '}
              <Link to="/docs" className="underline font-medium">Setup instructions</Link>
            </p>
          </div>
        </div>
      )}

      {loading || !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {/* KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Applications</div>
              <div className="mt-2 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {data.stats.totalApps}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.quota.remainingApps} remaining of {data.quota.maxApps}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Project Builds</div>
              <div className="mt-2 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {data.stats.totalBuilds}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.stats.successfulBuilds} signed APK · {data.stats.sourceReadyBuilds} source ready
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Downloads</div>
              <div className="mt-2 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {data.stats.totalDownloads}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.stats.failedBuilds} failed builds
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Current Plan</div>
              <div className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-white">
                {data.plan.name}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.quota.remainingBuilds} monthly builds left
              </div>
            </div>
          </div>

          {/* Recent builds */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">Recent Builds</h2>
              <Link to="/dashboard/builds" className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                View all builds →
              </Link>
            </div>

            {data.recentBuilds.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center space-y-3">
                <h3 className="font-display font-bold text-slate-900 dark:text-white">No builds yet</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  Start the Create App wizard to analyze your HTTPS website, choose permissions, and generate your first real Android Kotlin/Gradle project.
                </p>
                <Link
                  to="/dashboard/create"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
                >
                  <span>Create First Android App</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">Application</th>
                      <th className="py-3 px-4 font-semibold">Version</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Downloads</th>
                      <th className="py-3 px-4 font-semibold text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {data.recentBuilds.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <Link to={`/dashboard/builds/${b.id}`} className="font-medium text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400">
                            {b.appName}
                          </Link>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{b.packageName}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {b.versionName} ({b.versionCode})
                        </td>
                        <td className="py-3 px-4"><BuildStatusText status={b.status} /></td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{b.downloadCount}</td>
                        <td className="py-3 px-4 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(b.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardLayout>
  );
};
