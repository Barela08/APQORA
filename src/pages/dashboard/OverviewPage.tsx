import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  PlusCircle,
  Smartphone,
  Hammer,
  Download,
  Bell,
  Wrench,
  ArrowRight,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import {
  listUserApps,
  listUserBuilds,
  listUserNotifications,
} from '../../lib/firestoreData';
import type { EnvironmentProbeResult } from '../../lib/types';
import { formatDate } from '../../lib/validation';

export const OverviewPage: React.FC = () => {
  const { user, limits, apiFetch } = useAuth();

  const appsQuery = useQuery({
    queryKey: ['apps', user?.uid],
    queryFn: () => listUserApps(user!.uid),
    enabled: !!user?.uid,
  });

  const buildsQuery = useQuery({
    queryKey: ['builds', user?.uid],
    queryFn: () => listUserBuilds(user!.uid),
    enabled: !!user?.uid,
  });

  const notifsQuery = useQuery({
    queryKey: ['notifications', user?.uid],
    queryFn: () => listUserNotifications(user!.uid),
    enabled: !!user?.uid,
  });

  const envQuery = useQuery({
    queryKey: ['env-status'],
    queryFn: () => apiFetch<EnvironmentProbeResult>('/api/environment/status'),
    enabled: !!user?.uid,
    staleTime: 60_000,
  });

  const apps = appsQuery.data ?? [];
  const builds = buildsQuery.data ?? [];
  const notifications = notifsQuery.data ?? [];
  const unreadCount = notifications.filter((n) => !n.read).length;
  const totalDownloads = builds.reduce((sum, b) => sum + (b.downloadCount || 0), 0);
  const loading = appsQuery.isLoading || buildsQuery.isLoading;

  return (
    <DashboardLayout
      title={`Welcome, ${user?.fullName?.split(' ')[0] || 'Builder'}`}
      breadcrumb="Dashboard Overview"
      actions={
        <Link
          to="/dashboard/create"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Create New App</span>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Clean KPI Row (No Plan Card) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: 'Applications',
              value: apps.length,
              sub: `Limit: ${limits.maxApps}`,
              Icon: Smartphone,
              to: '/dashboard/apps',
            },
            {
              label: 'Total Builds',
              value: builds.length,
              sub: `${user?.buildsUsedThisMonth ?? 0} / ${limits.maxBuilds} this month`,
              Icon: Hammer,
              to: '/dashboard/builds',
            },
            {
              label: 'Total Downloads',
              value: totalDownloads,
              sub: 'Across all permanent links',
              Icon: Download,
              to: '/dashboard/downloads',
            },
            {
              label: 'Unread Alerts',
              value: unreadCount,
              sub: 'Account & build updates',
              Icon: Bell,
              to: '/dashboard/notifications',
            },
          ].map(({ label, value, sub, Icon, to }) => (
            <Link
              key={label}
              to={to}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 hover:border-emerald-500/50 transition-colors"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{label}</span>
                <Icon className="w-4 h-4" />
              </div>
              <div className="mt-2 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {loading ? '—' : value}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">{sub}</div>
            </Link>
          ))}
        </div>

        {/* Honest Worker Readiness Banner */}
        {envQuery.data && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              {envQuery.data.apkBuildReady ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <Wrench className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="text-xs space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {envQuery.data.apkBuildReady
                    ? envQuery.data.externalWorkerConfigured
                      ? 'Android Build Worker Connected'
                      : 'Android SDK Worker Ready'
                    : 'Android Build Worker Not Configured'}
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  {envQuery.data.apkBuildReady
                    ? 'Signed APK builds are enabled. Completed APKs receive a public no-login download link and QR code.'
                    : 'APQORA never generates fake APKs. Connect an external Android build worker (APQORA_BUILD_WORKER_URL) or local SDK/keystore to compile signed installable APKs.'}
                </p>
              </div>
            </div>
            <Link
              to="/docs"
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Worker setup
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Applications */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Recent Applications
              </h2>
              <Link
                to="/dashboard/apps"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {appsQuery.isLoading ? (
              <div className="p-8 flex justify-center text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : apps.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  You haven&apos;t created any Android apps yet.
                </p>
                <Link
                  to="/dashboard/create"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Create Your First App</span>
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {apps.slice(0, 5).map((app) => (
                  <li key={app.id}>
                    <Link
                      to={`/dashboard/apps/${app.id}`}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {app.config.iconDataUrl ? (
                          <img
                            src={app.config.iconDataUrl}
                            alt=""
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div
                            className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                            style={{ backgroundColor: app.config.splashBgColor || '#0F172A' }}
                          >
                            {app.appName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {app.appName}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                            {app.packageName}
                          </div>
                        </div>
                      </div>
                      <BuildStatusText status={app.lastBuildStatus} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent Builds */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Recent Builds
              </h2>
              <Link
                to="/dashboard/builds"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <span>Build history</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {buildsQuery.isLoading ? (
              <div className="p-8 flex justify-center text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : builds.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No builds recorded yet. Start your first Android APK build from Create New App.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {builds.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <Link
                      to={`/dashboard/builds/${b.id}`}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {b.appName}{' '}
                          <span className="font-mono text-xs font-normal text-slate-500">
                            v{b.versionName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatDate(b.createdAt)} · {b.downloadCount} downloads
                        </div>
                      </div>
                      <BuildStatusText status={b.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
};
