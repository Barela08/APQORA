import React, { useEffect, useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import { PublicLayout } from '../../components/PublicLayout';
import { ApqoraLogo } from '../../components/ApqoraLogo';
import type {
  ApplicationRecord,
  AuditLogRecord,
  BuildRecord,
  ContactInquiry,
  DownloadEventRecord,
  EnvironmentProbeResult,
  PaymentRecord,
  PlanRecord,
  PlatformSettings,
  PublicUser,
} from '../../lib/types';
import { formatDateTime } from '../../lib/validation';

// Inline First-Run Admin Claim / Access Gate
export const AdminAccessGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, publicConfig, claimAdmin, login } = useAuth();
  const [mode, setMode] = useState<'claim' | 'login'>(
    publicConfig?.adminSetupRequired ? 'claim' : 'login'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (publicConfig?.adminSetupRequired) setMode('claim');
  }, [publicConfig?.adminSetupRequired]);

  if (user?.role === 'admin') return <>{children}</>;

  const allowClaim = Boolean(publicConfig?.adminSetupRequired || publicConfig?.adminPasscodeConfigured);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'claim' && allowClaim) {
        await claimAdmin(fullName, email, password, passcode);
      } else {
        const logged = await login(email, password);
        if (logged.role !== 'admin') {
          setError('Signed-in account does not have administrator privileges.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 space-y-5">
          <ApqoraLogo variant="horizontal" size="md" />
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              {mode === 'claim' && allowClaim ? 'Claim Administrator Account' : 'Administrator Sign In'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {mode === 'claim' && allowClaim
                ? publicConfig?.adminPasscodeConfigured
                  ? 'Provide the server ADMIN_PASSCODE to provision an admin account.'
                  : 'First-run setup: create the initial APQORA administrator account. Locks permanently once claimed.'
                : 'Restricted to authorized HackifyPro / APQORA administrators.'}
            </p>
          </div>

          {error && <div role="alert" className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg p-3">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'claim' && allowClaim && (
              <div>
                <label htmlFor="adm-name" className="block text-xs font-medium mb-1">Full name</label>
                <input id="adm-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
              </div>
            )}
            <div>
              <label htmlFor="adm-email" className="block text-xs font-medium mb-1">Email</label>
              <input id="adm-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
            </div>
            <div>
              <label htmlFor="adm-pw" className="block text-xs font-medium mb-1">Password</label>
              <input id="adm-pw" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
            </div>
            {mode === 'claim' && publicConfig?.adminPasscodeConfigured && (
              <div>
                <label htmlFor="adm-code" className="block text-xs font-medium mb-1">ADMIN_PASSCODE</label>
                <input id="adm-code" type="password" required value={passcode} onChange={(e) => setPasscode(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
              </div>
            )}
            <button type="submit" disabled={busy} className="w-full h-10 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer">
              {busy ? 'Working…' : mode === 'claim' && allowClaim ? 'Claim Admin Access' : 'Sign In as Admin'}
            </button>
          </form>

          {allowClaim && (
            <button type="button" onClick={() => setMode(mode === 'claim' ? 'login' : 'claim')} className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline w-full text-center cursor-pointer">
              {mode === 'claim' ? 'Already have an admin account? Sign in' : 'Need to claim initial admin?'}
            </button>
          )}
        </div>
      </div>
    </PublicLayout>
  );
};

export const AdminOverviewPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<{
    stats: Record<string, number>;
    probe: EnvironmentProbeResult;
    recentAuditLogs: AuditLogRecord[];
  } | null>(null);

  useEffect(() => {
    apiFetch<{ stats: Record<string, number>; probe: EnvironmentProbeResult; recentAuditLogs: AuditLogRecord[] }>('/api/admin/overview').then(setData);
  }, [apiFetch]);

  return (
    <AdminLayout title="Overview">
      {!data ? (
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 animate-pulse bg-white dark:bg-[#0F172A]" />
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Registered Users', val: data.stats.totalUsers },
              { label: 'Applications', val: data.stats.totalApps },
              { label: 'Total Builds', val: data.stats.totalBuilds },
              { label: 'Total Downloads', val: data.stats.totalDownloads },
              { label: 'Signed APKs', val: data.stats.completedApks },
              { label: 'Source Ready Builds', val: data.stats.sourceReadyBuilds },
              { label: 'Verified Revenue', val: `$${data.stats.verifiedRevenueUsd}` },
              { label: 'Open Inquiries', val: data.stats.openInquiries },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
                <div className="text-xs text-slate-500">{k.label}</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">{k.val}</div>
              </div>
            ))}
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-display font-bold">Recent Audit Logs</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Details</th>
                    <th className="py-2.5 px-4 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {data.recentAuditLogs.length === 0 ? (
                    <tr><td colSpan={4} className="py-6 text-center text-slate-500">No audit entries yet.</td></tr>
                  ) : (
                    data.recentAuditLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2.5 px-4 font-mono">{l.action}</td>
                        <td className="py-2.5 px-4">{l.actorEmail}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{l.details}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-slate-500 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </AdminLayout>
  );
};

export const AdminUsersPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [users, setUsers] = useState<(PublicUser & { appCount: number; buildCount: number })[]>([]);
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [q, setQ] = useState('');

  const load = (query = '') => {
    Promise.all([
      apiFetch<{ users: (PublicUser & { appCount: number; buildCount: number })[] }>(`/api/admin/users?q=${encodeURIComponent(query)}`),
      apiFetch<{ plans: PlanRecord[] }>('/api/admin/plans'),
    ]).then(([u, p]) => {
      setUsers(u.users);
      setPlans(p.plans);
    });
  };
  useEffect(() => {
    load(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const updateUser = async (id: string, body: Record<string, unknown>) => {
    await apiFetch(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    load(q);
  };

  return (
    <AdminLayout title="Users">
      <div className="mb-4">
        <input type="search" placeholder="Search users by name or email…" value={q} onChange={(e) => setQ(e.target.value)} className="w-full max-w-sm h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm" />
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Plan</th>
              <th className="py-3 px-4 text-right">Apps / Builds</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-4">
                  <div className="font-medium">{u.fullName} {u.role === 'admin' ? '· Admin' : ''}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="py-3 px-4">
                  <select aria-label={`Plan for ${u.email}`} value={u.planId} onChange={(e) => updateUser(u.id, { planId: e.target.value })} className="h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                    {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </td>
                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{u.appCount} / {u.buildCount}</td>
                <td className="py-3 px-4 text-xs">{u.status}</td>
                <td className="py-3 px-4 text-right">
                  {u.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => updateUser(u.id, { status: u.status === 'suspended' ? 'active' : 'suspended' })}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
};

export const AdminAppsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [apps, setApps] = useState<(ApplicationRecord & { ownerEmail: string })[]>([]);

  const load = () => {
    apiFetch<{ apps: (ApplicationRecord & { ownerEmail: string })[] }>('/api/admin/apps').then((r) => setApps(r.apps));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleStatus = async (app: ApplicationRecord) => {
    await apiFetch(`/api/admin/apps/${app.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: app.status === 'active' ? 'disabled' : 'active', disableReason: 'Disabled via admin console' }),
    });
    load();
  };

  return (
    <AdminLayout title="Applications">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <th className="py-3 px-4">Application</th>
              <th className="py-3 px-4">Owner</th>
              <th className="py-3 px-4">Last Build</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {apps.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">No applications created yet.</td></tr>
            ) : (
              apps.map((a) => (
                <tr key={a.id}>
                  <td className="py-3 px-4">
                    <div className="font-semibold">{a.config.appName}</div>
                    <div className="text-xs font-mono text-slate-500">{a.config.packageName}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{a.ownerEmail}</td>
                  <td className="py-3 px-4"><BuildStatusText status={a.lastBuildStatus} /></td>
                  <td className="py-3 px-4 text-xs">{a.status}</td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={() => toggleStatus(a)} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                      {a.status === 'active' ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
};

export const AdminBuildsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [builds, setBuilds] = useState<BuildRecord[]>([]);
  const load = () => {
    apiFetch<{ builds: BuildRecord[] }>('/api/admin/builds').then((r) => setBuilds(r.builds));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AdminLayout title="Builds & Queue">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <th className="py-3 px-4">Build</th>
              <th className="py-3 px-4">App</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Downloads</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {builds.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">No builds queued or recorded yet.</td></tr>
            ) : (
              builds.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 px-4 font-mono text-xs">{b.id}</td>
                  <td className="py-3 px-4">{b.appName} v{b.versionName}</td>
                  <td className="py-3 px-4"><BuildStatusText status={b.status} /></td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{b.downloadCount}</td>
                  <td className="py-3 px-4 text-right space-x-3">
                    <button type="button" onClick={async () => { await apiFetch(`/api/admin/builds/${b.id}/retry`, { method: 'POST' }); load(); }} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">Retry</button>
                    {b.status !== 'cancelled' && (
                      <button type="button" onClick={async () => { await apiFetch(`/api/admin/builds/${b.id}/cancel`, { method: 'POST' }); load(); }} className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer">Cancel</button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
};

export const AdminWorkersPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [probe, setProbe] = useState<EnvironmentProbeResult | null>(null);
  useEffect(() => {
    apiFetch<{ probe: EnvironmentProbeResult }>('/api/admin/workers').then((r) => setProbe(r.probe));
  }, [apiFetch]);

  return (
    <AdminLayout title="Build Workers & Integrations">
      {!probe ? (
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 animate-pulse bg-white dark:bg-[#0F172A]" />
      ) : (
        <div className="space-y-4">
          <div className="text-xs text-slate-500">
            Host: {probe.platform} · Node {probe.nodeVersion} · Checked {formatDateTime(probe.checkedAt)}
          </div>
          {probe.integrations.map((int) => (
            <div key={int.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm">{int.name}</h2>
                <span className={`text-xs font-semibold ${int.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  {int.configured ? 'Configured' : 'Not Configured'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{int.detail}</p>
              <div className="text-xs font-mono text-slate-500">Required env: {int.requiredEnvVars.join(', ')}</div>
              {!int.configured && (
                <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {int.setupSteps.map((s) => <li key={s}>• {s}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </AdminLayout>
  );
};

export const AdminDownloadsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [events, setEvents] = useState<DownloadEventRecord[]>([]);
  useEffect(() => {
    apiFetch<{ events: DownloadEventRecord[] }>('/api/admin/downloads').then((r) => setEvents(r.events));
  }, [apiFetch]);

  return (
    <AdminLayout title="Downloads Ledger">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">Build</th>
              <th className="py-3 px-4">User Agent</th>
              <th className="py-3 px-4 text-right">Downloaded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {events.length === 0 ? (
              <tr><td colSpan={3} className="py-8 text-center text-slate-500">No download events recorded yet.</td></tr>
            ) : (
              events.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-3 px-4 font-mono">{ev.buildId}</td>
                  <td className="py-3 px-4 truncate max-w-md text-slate-600 dark:text-slate-400">{ev.userAgent}</td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatDateTime(ev.downloadedAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
};

export const AdminPlansPage: React.FC = () => {
  const { apiFetch, refreshPublicConfig } = useAuth();
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [editing, setEditing] = useState<PlanRecord | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<{ plans: PlanRecord[] }>('/api/admin/plans').then((r) => setPlans(r.plans));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    await apiFetch(`/api/admin/plans/${editing.id}`, { method: 'PATCH', body: JSON.stringify(editing) });
    setMsg(`Saved ${editing.name} plan.`);
    setEditing(null);
    load();
    await refreshPublicConfig();
  };

  return (
    <AdminLayout title="Plans & Pricing">
      {msg && <div className="mb-4 text-xs text-emerald-700 dark:text-emerald-400">{msg}</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {plans.map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold">{p.name}</h2>
              <button type="button" onClick={() => setEditing(p)} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">Edit</button>
            </div>
            <div className="text-sm font-mono tabular-nums">${p.priceMonthlyUsd}/mo · ${p.priceYearlyUsd}/yr</div>
            <div className="text-xs text-slate-500">{p.maxApps} apps · {p.maxBuildsPerMonth} builds/mo · {p.isActive ? 'Active' : 'Inactive'}</div>
          </div>
        ))}
      </div>

      {editing && (
        <form onSubmit={savePlan} className="mt-6 rounded-xl border border-emerald-600 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h3 className="font-display font-bold">Edit {editing.name} Plan</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div><label className="block text-xs mb-1">Monthly USD</label><input type="number" min={0} value={editing.priceMonthlyUsd} onChange={(e) => setEditing({ ...editing, priceMonthlyUsd: Number(e.target.value) })} className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
            <div><label className="block text-xs mb-1">Yearly USD</label><input type="number" min={0} value={editing.priceYearlyUsd} onChange={(e) => setEditing({ ...editing, priceYearlyUsd: Number(e.target.value) })} className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
            <div><label className="block text-xs mb-1">Max Apps</label><input type="number" min={0} value={editing.maxApps} onChange={(e) => setEditing({ ...editing, maxApps: Number(e.target.value) })} className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
            <div><label className="block text-xs mb-1">Builds / Month</label><input type="number" min={0} value={editing.maxBuildsPerMonth} onChange={(e) => setEditing({ ...editing, maxBuildsPerMonth: Number(e.target.value) })} className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
          </div>
          <div className="flex gap-3">
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">Save Changes</button>
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer">Cancel</button>
          </div>
        </form>
      )}
    </AdminLayout>
  );
};

export const AdminPaymentsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [payments, setPayments] = useState<(PaymentRecord & { userEmail: string })[]>([]);
  const load = () => {
    apiFetch<{ payments: (PaymentRecord & { userEmail: string })[] }>('/api/admin/payments').then((r) => setPayments(r.payments));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const review = async (id: string, decision: 'verified' | 'failed') => {
    const providerReference = decision === 'verified' ? `ADMIN-VERIFIED-${Date.now()}` : '';
    await apiFetch(`/api/admin/payments/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, providerReference }) });
    load();
  };

  return (
    <AdminLayout title="Payments & Upgrade Reviews">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Plan</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {payments.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">No payment requests yet.</td></tr>
            ) : (
              payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 text-xs">{p.userEmail}</td>
                  <td className="py-3 px-4 text-xs uppercase font-semibold">{p.planId}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">${p.amountUsd}</td>
                  <td className="py-3 px-4 text-xs">{p.status}</td>
                  <td className="py-3 px-4 text-right space-x-3">
                    {p.status === 'pending_verification' && (
                      <>
                        <button type="button" onClick={() => review(p.id, 'verified')} className="text-xs font-semibold text-emerald-700 cursor-pointer">Approve</button>
                        <button type="button" onClick={() => review(p.id, 'failed')} className="text-xs font-semibold text-red-700 cursor-pointer">Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
};

export const AdminInquiriesPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const load = () => {
    apiFetch<{ inquiries: ContactInquiry[] }>('/api/admin/inquiries').then((r) => setInquiries(r.inquiries));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AdminLayout title="Contact Inquiries">
      <div className="space-y-4">
        {inquiries.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 text-center text-sm text-slate-500">No contact inquiries yet.</div>
        ) : (
          inquiries.map((inq) => (
            <div key={inq.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-sm">{inq.fullName} · {inq.topic}</div>
                  <div className="text-xs text-slate-500">{inq.email} {inq.company ? `· ${inq.company}` : ''}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => { await apiFetch(`/api/admin/inquiries/${inq.id}`, { method: 'PATCH', body: JSON.stringify({ resolved: !inq.resolved }) }); load(); }}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  {inq.resolved ? 'Resolved (reopen)' : 'Mark resolved'}
                </button>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">{inq.message}</p>
            </div>
          ))
        )}
      </div>
    </AdminLayout>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { apiFetch, refreshPublicConfig } = useAuth();
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    apiFetch<{ settings: PlatformSettings }>('/api/admin/settings').then((r) => setSettings(r.settings));
  }, [apiFetch]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    await apiFetch('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(settings) });
    await refreshPublicConfig();
    setMsg('Platform settings saved.');
  };

  return (
    <AdminLayout title="Platform Settings">
      {settings && (
        <form onSubmit={save} className="max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <div><label className="block text-xs font-medium mb-1">Platform Name</label><input value={settings.platformName} onChange={(e) => setSettings({ ...settings, platformName: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
          <div><label className="block text-xs font-medium mb-1">Owner Company</label><input value={settings.companyName} onChange={(e) => setSettings({ ...settings, companyName: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
          <div><label className="block text-xs font-medium mb-1">Support Email</label><input value={settings.supportEmail} onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" /></div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={settings.allowNewRegistrations} onChange={(e) => setSettings({ ...settings, allowNewRegistrations: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
            <span>Allow new user registrations</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={settings.requireHttpsUrls} onChange={(e) => setSettings({ ...settings, requireHttpsUrls: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
            <span>Require HTTPS website URLs</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={settings.maintenanceMode} onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
            <span>Maintenance mode banner</span>
          </label>
          {msg && <div className="text-xs text-emerald-700 dark:text-emerald-400">{msg}</div>}
          <button type="submit" className="px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold cursor-pointer">Save Settings</button>
        </form>
      )}
    </AdminLayout>
  );
};

export const AdminAuditLogsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  useEffect(() => {
    apiFetch<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs').then((r) => setLogs(r.logs));
  }, [apiFetch]);

  return (
    <AdminLayout title="Audit Logs">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Actor</th>
              <th className="py-3 px-4">Details</th>
              <th className="py-3 px-4 text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {logs.length === 0 ? (
              <tr><td colSpan={4} className="py-8 text-center text-slate-500">No audit entries recorded yet.</td></tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-3 px-4 font-mono">{l.action}</td>
                  <td className="py-3 px-4">{l.actorEmail}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{l.details}</td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
};
