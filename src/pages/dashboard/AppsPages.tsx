import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PlusCircle, Trash2, Hammer } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import type { ApplicationRecord, BuildRecord } from '../../lib/types';
import { formatDate } from '../../lib/validation';

export const MyAppsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ apps: ApplicationRecord[] }>('/api/apps')
      .then((res) => setApps(res.apps))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load apps.'))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  const filtered = apps.filter(
    (a) =>
      a.config.appName.toLowerCase().includes(search.toLowerCase()) ||
      a.config.packageName.toLowerCase().includes(search.toLowerCase()) ||
      a.config.websiteUrl.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <DashboardLayout
      title="My Applications"
      breadcrumb="Dashboard / Applications"
      actions={
        <Link to="/dashboard/create" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap">
          <PlusCircle className="w-4 h-4" />
          <span>New App</span>
        </Link>
      }
    >
      {error && <div className="mb-4 text-sm text-red-700 dark:text-red-400">{error}</div>}
      <div className="mb-5">
        <input
          type="search"
          aria-label="Search applications"
          placeholder="Search by app name, package, or URL…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-sm h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm"
        />
      </div>

      {loading ? (
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {apps.length === 0 ? 'You have not created any Android applications yet.' : 'No applications match your search.'}
          </p>
          {apps.length === 0 && (
            <Link to="/dashboard/create" className="inline-flex items-center px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold">
              Create your first app
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((app) => (
            <Link
              key={app.id}
              to={`/dashboard/apps/${app.id}`}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 hover:border-emerald-600/60 transition-colors block space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                    {app.config.appName}
                  </h2>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {app.config.packageName}
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  v{app.config.versionName}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">{app.config.websiteUrl}</div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                <BuildStatusText status={app.lastBuildStatus} />
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {app.totalDownloads} downloads · {formatDate(app.createdAt)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};

export const AppDetailsPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { apiFetch, refreshMe } = useAuth();
  const [appRec, setAppRec] = useState<ApplicationRecord | null>(null);
  const [builds, setBuilds] = useState<BuildRecord[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    if (!id) return;
    apiFetch<{ app: ApplicationRecord; builds: BuildRecord[] }>(`/api/apps/${id}`)
      .then((res) => {
        setAppRec(res.app);
        setBuilds(res.builds);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load application.'));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleRebuild = async () => {
    if (!appRec) return;
    setBusy(true);
    setError('');
    try {
      const nextCode = appRec.config.versionCode + 1;
      await apiFetch(`/api/apps/${appRec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ config: { ...appRec.config, versionCode: nextCode } }),
      });
      const res = await apiFetch<{ build: BuildRecord }>(`/api/apps/${appRec.id}/build`, { method: 'POST' });
      await refreshMe();
      navigate(`/dashboard/builds/${res.build.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger build.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!appRec) return;
    setBusy(true);
    try {
      await apiFetch(`/api/apps/${appRec.id}`, { method: 'DELETE' });
      await refreshMe();
      navigate('/dashboard/apps');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
      setBusy(false);
    }
  };

  return (
    <DashboardLayout
      title={appRec?.config.appName || 'Application Details'}
      breadcrumb="Dashboard / Applications / Details"
      actions={
        appRec && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleRebuild}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Hammer className="w-4 h-4" />
              <span>{busy ? 'Building…' : 'Build New Version'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              aria-label="Delete application"
              className="inline-flex items-center justify-center p-2 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )
      }
    >
      {error && <div className="mb-4 text-sm text-red-700 dark:text-red-400">{error}</div>}
      {appRec && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6">
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              <div><dt className="text-xs text-slate-500">Package Name</dt><dd className="font-mono text-xs mt-0.5">{appRec.config.packageName}</dd></div>
              <div><dt className="text-xs text-slate-500">Version</dt><dd className="font-mono text-xs mt-0.5">{appRec.config.versionName} (code {appRec.config.versionCode})</dd></div>
              <div><dt className="text-xs text-slate-500">Status</dt><dd className="mt-0.5"><BuildStatusText status={appRec.lastBuildStatus} /></dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Website URL</dt><dd className="font-mono text-xs mt-0.5 break-all">{appRec.config.websiteUrl}</dd></div>
              <div><dt className="text-xs text-slate-500">Downloads</dt><dd className="font-mono text-xs mt-0.5 tabular-nums">{appRec.totalDownloads}</dd></div>
              <div className="sm:col-span-3"><dt className="text-xs text-slate-500">Enabled Permissions</dt><dd className="font-mono text-xs mt-0.5">{appRec.config.permissions.join(', ')}</dd></div>
            </dl>
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-display font-bold">Build History</h2>
            {builds.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 text-sm text-slate-500">
                No builds created for this app yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-3 px-4 font-semibold">Build ID</th>
                      <th className="py-3 px-4 font-semibold">Version</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Downloads</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {builds.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-4">
                          <Link to={`/dashboard/builds/${b.id}`} className="font-mono text-xs text-emerald-700 dark:text-emerald-400 hover:underline">
                            {b.id}
                          </Link>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums">{b.versionName} ({b.versionCode})</td>
                        <td className="py-3 px-4"><BuildStatusText status={b.status} /></td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{b.downloadCount}</td>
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
