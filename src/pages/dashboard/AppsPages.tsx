import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PlusCircle,
  Search,
  Hammer,
  Trash2,
  Loader2,
  ExternalLink,
  AlertTriangle,
  ArrowLeft,
  Save,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import { apiUrl } from '../../lib/apiBase';
import {
  createNotification,
  deleteApplication,
  getApplication,
  listAppBuilds,
  listUserApps,
  saveBuildRecord,
  updateApplicationConfig,
} from '../../lib/firestoreData';
import { PERMISSION_CATALOG, type AppConfig, type BuildRecord, type PermissionKey } from '../../lib/types';
import { formatDate, formatDateTime, isSafeHttpUrl } from '../../lib/validation';

export const MyAppsPage: React.FC = () => {
  const { user } = useAuth();
  const [search, setSearch] = useState('');

  const appsQuery = useQuery({
    queryKey: ['apps', user?.uid],
    queryFn: () => listUserApps(user!.uid),
    enabled: !!user?.uid,
  });

  const filtered = (appsQuery.data ?? []).filter((app) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      app.appName.toLowerCase().includes(q) ||
      app.packageName.toLowerCase().includes(q) ||
      app.websiteUrl.toLowerCase().includes(q)
    );
  });

  return (
    <DashboardLayout
      title="My Applications"
      breadcrumb="Dashboard / Applications"
      actions={
        <Link
          to="/dashboard/create"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap"
        >
          <PlusCircle className="w-4 h-4" />
          <span>New App</span>
        </Link>
      }
    >
      <div className="space-y-5">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search apps, package IDs, URLs…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] pl-9 pr-3 py-2 text-sm"
          />
        </div>

        {appsQuery.isLoading ? (
          <div className="py-12 flex justify-center text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {search ? 'No applications match your search.' : 'No applications created yet.'}
            </p>
            {!search && (
              <Link
                to="/dashboard/create"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Create Your First App</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((app) => (
              <Link
                key={app.id}
                to={`/dashboard/apps/${app.id}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 hover:border-emerald-500/50 transition-colors space-y-4"
              >
                <div className="flex items-start gap-3.5">
                  {app.config.iconDataUrl ? (
                    <img
                      src={app.config.iconDataUrl}
                      alt=""
                      className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0"
                      style={{ backgroundColor: app.config.splashBgColor || '#0F172A' }}
                    >
                      {app.appName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white truncate">
                        {app.appName}
                      </h2>
                      <span
                        className={`text-[11px] font-semibold ${
                          app.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {app.status === 'active' ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                      {app.packageName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {app.websiteUrl}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <BuildStatusText status={app.lastBuildStatus} />
                  <span className="tabular-nums">
                    {app.totalBuilds} builds · {app.totalDownloads} downloads · {formatDate(app.createdAt)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export const AppDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, settings, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [rebuilding, setRebuilding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftVersion, setDraftVersion] = useState('');
  const [draftOffline, setDraftOffline] = useState('');
  const [draftPermissions, setDraftPermissions] = useState<PermissionKey[]>(['internet']);
  const syncedAppKeyRef = useRef<string>('');

  const appQuery = useQuery({
    queryKey: ['app', id],
    queryFn: () => getApplication(id!),
    enabled: !!id,
  });

  const app = appQuery.data;

  useEffect(() => {
    if (!app) return;
    const syncKey = `${app.id}|${app.updatedAt || ''}`;
    if (syncedAppKeyRef.current === syncKey) return;
    syncedAppKeyRef.current = syncKey;
    setDraftName(app.config.appName);
    setDraftVersion(app.config.versionName);
    setDraftOffline(app.config.offlineMessage);
    const validIds = new Set<PermissionKey>(PERMISSION_CATALOG.map((p) => p.id));
    const existingPerms: PermissionKey[] = Array.isArray(app.config.permissions)
      ? app.config.permissions.filter((p): p is PermissionKey => validIds.has(p as PermissionKey))
      : ['internet'];
    setDraftPermissions(
      existingPerms.includes('internet') ? existingPerms : ['internet', ...existingPerms]
    );
  }, [app]);

  const togglePermission = (permId: PermissionKey) => {
    if (permId === 'internet') return;
    setDraftPermissions((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
    );
  };

  const buildsQuery = useQuery({
    queryKey: ['app-builds', id, user?.uid],
    queryFn: () => listAppBuilds(id!, user!.uid),
    enabled: !!id && !!user?.uid,
  });

  const builds = buildsQuery.data ?? [];

  const handleSave = async () => {
    if (!app) return;
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const nextPermissions: PermissionKey[] = draftPermissions.includes('internet')
        ? draftPermissions
        : ['internet', ...draftPermissions];
      const nextConfig: AppConfig = {
        ...app.config,
        appName: draftName.trim() || app.config.appName,
        versionName: draftVersion.trim() || app.config.versionName,
        offlineMessage: draftOffline.trim(),
        permissions: nextPermissions,
      };
      await updateApplicationConfig(app.id, nextConfig);
      await queryClient.invalidateQueries({ queryKey: ['app', app.id] });
      await queryClient.invalidateQueries({ queryKey: ['apps', user?.uid] });
      setFeedback('Configuration updated. Click Rebuild to apply changes to your APK.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRebuild = async () => {
    if (!app || !user) return;
    if (app.status === 'disabled') {
      setErrorMsg('This application has been disabled by an administrator.');
      return;
    }
    setRebuilding(true);
    setErrorMsg('');
    try {
      const nextPermissions: PermissionKey[] = draftPermissions.includes('internet')
        ? draftPermissions
        : ['internet', ...draftPermissions];
      const nextConfig: AppConfig = {
        ...app.config,
        appName: draftName.trim() || app.config.appName,
        versionName: draftVersion.trim() || app.config.versionName,
        versionCode: app.config.versionCode + 1,
        offlineMessage: draftOffline.trim(),
        permissions: nextPermissions,
      };
      await updateApplicationConfig(app.id, nextConfig);

      const { auth } = await import('../../lib/firebase');
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch(apiUrl('/api/build'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          appId: app.id,
          config: nextConfig,
          requireHttps: settings.requireHttpsUrls,
        }),
      });
      const res = (await response.json().catch(() => ({}))) as {
        build?: BuildRecord;
        trackingRef?: string | null;
        error?: string;
      };
      if (!res.build) throw new Error(res.error || 'Build request failed.');
      if (res.trackingRef) {
        try {
          localStorage.setItem(`apqora_tref_${res.build.id}`, res.trackingRef);
        } catch {
          // ignore storage quota errors
        }
      }
      await saveBuildRecord(res.build);
      await createNotification({
        userId: user.uid,
        title:
          res.build.status === 'completed'
            ? `Signed APK ready for ${nextConfig.appName}`
            : ['queued', 'building'].includes(res.build.status)
            ? `APK build started for ${nextConfig.appName}`
            : `Build failed for ${nextConfig.appName}`,
        message:
          res.build.status === 'completed'
            ? `Version ${nextConfig.versionName} (code ${nextConfig.versionCode}) APK ready to download.`
            : ['queued', 'building'].includes(res.build.status)
            ? 'Your Android APK is building. Live progress updates automatically.'
            : res.build.errorMessage || 'Android build worker unavailable.',
        type: 'build',
        link: `/dashboard/builds/${res.build.id}`,
      }).catch(() => {});
      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: ['app', app.id] });
      await queryClient.invalidateQueries({ queryKey: ['app-builds', app.id, user.uid] });
      await queryClient.invalidateQueries({ queryKey: ['builds', user.uid] });
      navigate(`/dashboard/builds/${res.build.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rebuild failed.');
    } finally {
      setRebuilding(false);
    }
  };

  const handleDelete = async () => {
    if (!app || !user) return;
    try {
      await deleteApplication(app.id, user.uid);
      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: ['apps', user.uid] });
      navigate('/dashboard/apps', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  if (appQuery.isLoading) {
    return (
      <DashboardLayout title="Application Details">
        <div className="py-12 flex justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      </DashboardLayout>
    );
  }

  if (!app) {
    return (
      <DashboardLayout title="Application Not Found">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            This application could not be found or you do not have access to it.
          </p>
          <Link to="/dashboard/apps" className="text-sm font-semibold text-emerald-700 hover:underline">
            Back to My Applications
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title={app.appName}
      breadcrumb="Dashboard / Applications"
      actions={
        <button
          type="button"
          disabled={rebuilding || app.status === 'disabled'}
          onClick={handleRebuild}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
        >
          {rebuilding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hammer className="w-4 h-4" />}
          <span>Rebuild v{app.config.versionCode + 1}</span>
        </button>
      }
    >
      <div className="space-y-6">
        <Link
          to="/dashboard/apps"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Applications</span>
        </Link>

        {app.status === 'disabled' && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 flex items-start gap-2.5 text-sm text-red-800 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              This application was disabled by an administrator.
              {app.disableReason ? ` Reason: ${app.disableReason}` : ''}
            </span>
          </div>
        )}

        {feedback && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-800 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Quick Configuration */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Configuration
              </h2>
              <p className="font-mono text-xs text-slate-500 mt-0.5">{app.packageName}</p>
            </div>
            {isSafeHttpUrl(app.websiteUrl) && (
              <a
                href={app.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <span>{app.websiteUrl}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Application Name
              </label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Version Name (code: {app.config.versionCode})
              </label>
              <input
                value={draftVersion}
                onChange={(e) => setDraftVersion(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Offline Fallback Message
              </label>
              <input
                value={draftOffline}
                onChange={(e) => setDraftOffline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Android Permissions ({draftPermissions.length} selected)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Save or Rebuild to apply new permissions in the APK
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PERMISSION_CATALOG.map((perm) => {
                const checked = draftPermissions.includes(perm.id);
                const locked = perm.id === 'internet';
                return (
                  <label
                    key={perm.id}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                      checked
                        ? 'border-emerald-500/60 bg-emerald-50/60 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/40 dark:bg-[#0B1117]'
                    } ${locked ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer hover:border-emerald-500/40'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => togglePermission(perm.id)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <span>{perm.label}</span>
                        {locked && (
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            (Required)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {perm.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Changes</span>
            </button>

            {confirmDelete ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-red-700 dark:text-red-400 font-medium">Delete permanently?</span>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="px-3 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-semibold cursor-pointer"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete App</span>
              </button>
            )}
          </div>
        </section>

        {/* Build History for App */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Build History ({builds.length})
            </h2>
          </div>
          {builds.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No builds yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {builds.map((b) => (
                <Link
                  key={b.id}
                  to={`/dashboard/builds/${b.id}`}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      v{b.versionName} <span className="font-mono text-xs text-slate-500">({b.versionCode})</span>
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {formatDateTime(b.createdAt)} · {b.downloadCount} downloads
                    </div>
                  </div>
                  <BuildStatusText status={b.status} />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};
