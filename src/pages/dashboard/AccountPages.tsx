import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useAuth } from '../../components/AuthContext';
import type { NotificationRecord, PaymentRecord } from '../../lib/types';
import { formatDateTime } from '../../lib/validation';

export const BillingPage: React.FC = () => {
  const { apiFetch, publicConfig, plan: currentPlan, user, refreshMe } = useAuth();
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadPayments = () => {
    apiFetch<{ payments: PaymentRecord[] }>('/api/payments')
      .then((res) => setPayments(res.payments))
      .catch(() => {});
  };

  useEffect(() => {
    loadPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestUpgrade = async (planId: string) => {
    setMessage('');
    setError('');
    try {
      const res = await apiFetch<{ message: string }>('/api/payments/request-upgrade', {
        method: 'POST',
        body: JSON.stringify({ planId, billingCycle: cycle }),
      });
      setMessage(res.message);
      loadPayments();
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upgrade request failed.');
    }
  };

  return (
    <DashboardLayout title="Plans & Billing" breadcrumb="Dashboard / Billing">
      <div className="space-y-8">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500">Current Subscription</div>
            <div className="text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
              {currentPlan?.name || 'Free'}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Status: {user?.subscriptionStatus || 'free'} · {currentPlan?.maxApps} apps · {currentPlan?.maxBuildsPerMonth} builds/month
            </div>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 self-start">
            <button type="button" onClick={() => setCycle('monthly')} className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${cycle === 'monthly' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}>Monthly</button>
            <button type="button" onClick={() => setCycle('yearly')} className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${cycle === 'yearly' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}>Yearly</button>
          </div>
        </div>

        {message && <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">{message}</div>}
        {error && <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-400">{error}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {(publicConfig?.plans || []).map((p) => {
            const isCurrent = p.id === currentPlan?.id;
            const price = cycle === 'yearly' ? p.priceYearlyUsd : p.priceMonthlyUsd;
            return (
              <div key={p.id} className={`rounded-xl border p-5 flex flex-col justify-between bg-white dark:bg-[#0F172A] ${isCurrent ? 'border-emerald-600' : 'border-slate-200 dark:border-slate-800'}`}>
                <div>
                  <h3 className="font-display font-bold text-lg">{p.name}</h3>
                  <div className="mt-2 text-3xl font-display font-bold tabular-nums">${price}<span className="text-xs font-normal text-slate-500">/{cycle === 'yearly' ? 'yr' : 'mo'}</span></div>
                  <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {p.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" /><span>{h}</span></li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => requestUpgrade(p.id)}
                  className="mt-5 w-full py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {isCurrent ? 'Current Plan' : price === 0 ? 'Switch to Free' : `Request ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>

        <section className="space-y-3">
          <h2 className="text-base font-display font-bold">Billing &amp; Upgrade Requests</h2>
          {payments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 text-sm text-slate-500">
              No payment records yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-3 px-4 font-semibold">Reference</th>
                    <th className="py-3 px-4 font-semibold">Plan</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="py-3 px-4 font-mono text-xs">{pay.id}</td>
                      <td className="py-3 px-4 uppercase text-xs font-semibold">{pay.planId}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">${pay.amountUsd}</td>
                      <td className="py-3 px-4 text-xs">{pay.status}</td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums">{formatDateTime(pay.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};

export const UsagePage: React.FC = () => {
  const { quota, plan, user } = useAuth();
  const maxApps = quota?.maxApps || 1;
  const maxBuilds = quota?.maxBuilds || 1;
  const usedApps = maxApps - (quota?.remainingApps ?? 0);
  const usedBuilds = user?.buildsUsedThisMonth ?? 0;

  return (
    <DashboardLayout title="Usage Statistics" breadcrumb="Dashboard / Usage">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-3">
          <div className="text-sm font-semibold">Applications Used ({plan?.name || 'Free'} plan)</div>
          <div className="text-2xl font-display font-bold tabular-nums">{usedApps} / {maxApps}</div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, (usedApps / maxApps) * 100)}%` }} />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-3">
          <div className="text-sm font-semibold">Monthly Builds Used</div>
          <div className="text-2xl font-display font-bold tabular-nums">{usedBuilds} / {maxBuilds}</div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, (usedBuilds / maxBuilds) * 100)}%` }} />
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export const NotificationsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);

  const load = () => {
    apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications').then((res) => setItems(res.notifications));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    load();
  };

  return (
    <DashboardLayout
      title="Notifications"
      breadcrumb="Dashboard / Notifications"
      actions={
        items.some((n) => !n.read) ? (
          <button type="button" onClick={markAllRead} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
            Mark all read
          </button>
        ) : null
      }
    >
      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center text-sm text-slate-500">
          No notifications yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          {items.map((n) => (
            <div key={n.id} className={`p-5 flex items-start justify-between gap-4 ${n.read ? 'opacity-70' : ''}`}>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                {n.link && <Link to={n.link} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-block pt-1">Open →</Link>}
              </div>
              <div className="text-xs text-slate-400 whitespace-nowrap tabular-nums">{formatDateTime(n.createdAt)}</div>
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};

export const SettingsPage: React.FC = () => {
  const { user, apiFetch, refreshMe } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [profileMsg, setProfileMsg] = useState('');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [err, setErr] = useState('');

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setProfileMsg('');
    try {
      await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ fullName }) });
      await refreshMe();
      setProfileMsg('Profile saved.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Update failed.');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setPwMsg('');
    try {
      await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) });
      setPwForm({ currentPassword: '', newPassword: '' });
      setPwMsg('Password updated.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Password change failed.');
    }
  };

  const requestDeletion = async () => {
    try {
      await apiFetch('/api/profile/request-deletion', { method: 'POST' });
      await refreshMe();
      setProfileMsg('Account deletion request recorded.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Request failed.');
    }
  };

  return (
    <DashboardLayout title="Account Settings" breadcrumb="Dashboard / Settings">
      <div className="max-w-2xl space-y-6">
        {err && <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-400">{err}</div>}
        <form onSubmit={saveProfile} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h2 className="font-display font-bold text-base">Profile</h2>
          <div>
            <label htmlFor="s-name" className="block text-xs font-medium mb-1">Full name</label>
            <input id="s-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
          </div>
          <div className="text-xs text-slate-500">Email: {user?.email} · Role: {user?.role} · Status: {user?.status}</div>
          {profileMsg && <div className="text-xs text-emerald-700 dark:text-emerald-400">{profileMsg}</div>}
          <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold cursor-pointer">Save Profile</button>
        </form>

        <form onSubmit={changePassword} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h2 className="font-display font-bold text-base">Change Password</h2>
          <div>
            <label htmlFor="cur-pw" className="block text-xs font-medium mb-1">Current password</label>
            <input id="cur-pw" type="password" required value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
          </div>
          <div>
            <label htmlFor="new-pw" className="block text-xs font-medium mb-1">New password (min. 8 characters)</label>
            <input id="new-pw" type="password" required minLength={8} value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
          </div>
          {pwMsg && <div className="text-xs text-emerald-700 dark:text-emerald-400">{pwMsg}</div>}
          <button type="submit" className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer">Update Password</button>
        </form>

        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0F172A] p-6 space-y-3">
          <h2 className="font-display font-bold text-base text-red-700 dark:text-red-400">Account Deletion Request</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">Submit a deletion request for administrator review.</p>
          <button type="button" onClick={requestDeletion} className="px-4 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold cursor-pointer">
            Request Account Deletion
          </button>
        </div>
      </div>
    </DashboardLayout>
  );
};

export const SupportPage: React.FC = () => (
  <DashboardLayout title="Help & Support" breadcrumb="Dashboard / Support">
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4 max-w-2xl">
      <h2 className="font-display font-bold text-lg">HackifyPro Support for APQORA</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        Need help setting up your dedicated Linux Android SDK worker, release keystore signing, or Play Store submission? Review the documentation or reach out directly.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link to="/docs" className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold">Open Documentation</Link>
        <Link to="/contact" className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium">Contact HackifyPro</Link>
      </div>
    </div>
  </DashboardLayout>
);
