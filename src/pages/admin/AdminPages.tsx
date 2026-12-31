import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
  Save,
  RotateCcw,
  Ban,
  Check,
  ExternalLink,
  Copy,
  Download,
  QrCode,
  Link2,
  LogOut,
  Mail,
  Send,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { ApqoraLogo } from '../../components/ApqoraLogo';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';
import { BuildStatusText } from '../../components/StatusText';
import { useAuth } from '../../components/AuthContext';
import { apiUrl } from '../../lib/apiBase';
import { db } from '../../lib/firebase';
import {
  adminAddUserNote,
  adminDeleteUserNote,
  adminListAllAdmins,
  adminListAllApps,
  adminListAllBuilds,
  adminListAllUsers,
  adminListAuditLogs,
  adminListDownloadEvents,
  adminListInquiries,
  adminListUserNotes,
  saveBuildRecord,
  savePlatformSettings,
  writeAuditLog,
} from '../../lib/firestoreData';
import type {
  AdminDownloadLinkRecord,
  AdminRoleType,
  ApplicationRecord,
  BuildRecord,
  EnvironmentProbeResult,
  InquiryRecord,
  PlatformSettings,
  UserProfile,
} from '../../lib/types';
import {
  canPerformAdminAction,
  formatBytes,
  formatDate,
  formatDateTime,
  formatRoleLabel,
  isAnyAdminRole,
  isSafeHttpUrl,
} from '../../lib/validation';

// ---------------------------------------------------------------------------
// Dedicated Administrator Login (separate URL: /admin & /admin/login)
// Real Firebase Authentication only — zero hardcoded passwords.
// ---------------------------------------------------------------------------
export const AdminLoginPage: React.FC = () => {
  const { user, authReady, loginWithEmail, settings, logout } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1117]">
        <div className="inline-flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Verifying administrator session…</span>
        </div>
      </div>
    );
  }

  if (user && isAnyAdminRole(user.role)) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('Enter your administrator email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const profile = await loginWithEmail(email.trim(), password);
      if (!isAnyAdminRole(profile.role)) {
        await logout();
        setErrorMsg(`Access denied: ${profile.email} does not have administrator privileges.`);
        return;
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Administrator sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      <header className="h-16 px-4 sm:px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <Link to="/" className="whitespace-nowrap shrink-0">
          <ApqoraLogo variant="horizontal" size="sm" />
        </Link>
        <ThemeSwitcher compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6 text-emerald-700 dark:text-emerald-400" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Admin Console Sign In
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Restricted portal · {settings.platformName} ({settings.companyName})
            </p>
          </div>

          {user && !isAnyAdminRole(user.role) && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
              <span className="truncate">Signed in as {user.email} (not admin)</span>
              <button
                type="button"
                onClick={() => void logout()}
                className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@hackifypro.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Sign In to Admin Console</span>
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <Link to="/" className="hover:text-slate-900 dark:hover:text-white">
              ← Return Home
            </Link>
            <Link to="/forgot-password" className="text-emerald-700 dark:text-emerald-400 hover:underline">
              Reset password
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

// ---------------------------------------------------------------------------
// RBAC Access Gate (renders dedicated AdminLoginPage directly on /admin)
// ---------------------------------------------------------------------------
export const AdminAccessGate: React.FC<{
  requireSuperAdmin?: boolean;
  children: React.ReactNode;
}> = ({ requireSuperAdmin = false, children }) => {
  const { user, authReady, logout } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1117]">
        <div className="inline-flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Verifying administrator session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AdminLoginPage />;
  }

  if (!isAnyAdminRole(user.role) || (requireSuperAdmin && user.role !== 'super_admin')) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1117] px-4">
        <div className="max-w-md w-full rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#0F172A] p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            Access Restricted
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Signed in as <strong>{user.email}</strong> ({formatRoleLabel(user.role)}).{' '}
            {requireSuperAdmin
              ? 'This section requires Super Admin privileges.'
              : 'You do not have administrator permissions for the APQORA console.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign In as Admin</span>
            </button>
            <Link
              to="/dashboard"
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              User Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

// ---------------------------------------------------------------------------
// 1. Admin Overview
// ---------------------------------------------------------------------------
export const AdminOverviewPage: React.FC = () => {
  const { apiFetch } = useAuth();

  const usersQ = useQuery({ queryKey: ['admin-users'], queryFn: adminListAllUsers });
  const appsQ = useQuery({ queryKey: ['admin-apps'], queryFn: adminListAllApps });
  const buildsQ = useQuery({ queryKey: ['admin-builds'], queryFn: adminListAllBuilds });
  const auditQ = useQuery({ queryKey: ['admin-audit'], queryFn: adminListAuditLogs });
  const envQ = useQuery({
    queryKey: ['env-status'],
    queryFn: () => apiFetch<EnvironmentProbeResult>('/api/environment/status'),
  });

  const users = usersQ.data ?? [];
  const apps = appsQ.data ?? [];
  const builds = buildsQ.data ?? [];
  const logs = auditQ.data ?? [];

  const activeUsers = users.filter((u) => u.status === 'active').length;
  const suspendedUsers = users.filter((u) => u.status === 'suspended').length;
  const successBuilds = builds.filter((b) => b.status === 'completed' || b.status === 'awaiting_worker').length;
  const failedBuilds = builds.filter((b) => b.status === 'failed').length;
  const pendingBuilds = builds.filter((b) =>
    ['pending', 'queued', 'initializing', 'building', 'signing', 'validating'].includes(b.status)
  ).length;
  const totalDownloads = builds.reduce((sum, b) => sum + (b.downloadCount || 0), 0);

  return (
    <AdminLayout title="Platform Overview">
      <div className="space-y-6">
        {(usersQ.isError || appsQ.isError || buildsQ.isError) && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-800 dark:text-red-300">
            Could not load some platform records from Firestore:{' '}
            {((usersQ.error || appsQ.error || buildsQ.error) instanceof Error
              ? (usersQ.error || appsQ.error || buildsQ.error as Error).message
              : 'Database error')}
            . Verify Firestore Security Rules and your authorized domain in Firebase Console.
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            ['Total Users', users.length],
            ['Active Users', activeUsers],
            ['Suspended Users', suspendedUsers],
            ['Total Applications', apps.length],
            ['Ready Builds', successBuilds],
            ['Failed Builds', failedBuilds],
            ['Pending / Queued', pendingBuilds],
            ['Total Downloads', totalDownloads],
          ].map(([label, val]) => (
            <div
              key={String(label)}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
              <div className="mt-2 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {usersQ.isLoading ? '—' : val}
              </div>
            </div>
          ))}
        </div>

        {/* Worker Health Summary */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {envQ.data?.apkBuildReady ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <Wrench className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-1">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Build Worker &amp; Artifact Storage Health
              </h2>
              <p className="text-slate-600 dark:text-slate-400">
                {envQ.isError
                  ? `Unable to reach backend API (/api/environment/status): ${
                      envQ.error instanceof Error ? envQ.error.message : 'Server error'
                    }.`
                  : envQ.data
                  ? envQ.data.apkBuildReady
                    ? envQ.data.externalWorkerConfigured
                      ? 'External Android APK build worker connected and ready to compile signed APKs.'
                      : 'Local Android SDK worker available for signed APK compilation.'
                    : 'No Android build worker configured. APK builds return an honest worker error until an SDK host or external worker is connected.'
                  : 'Checking environment…'}
              </p>
              {envQ.data && (
                <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                  Stored artifacts: {envQ.data.artifactStorageCount ?? 0} files (
                  {formatBytes(envQ.data.artifactStorageBytes ?? 0)})
                </p>
              )}
            </div>
          </div>
          <Link
            to="/admin/workers"
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
          >
            Inspect Workers
          </Link>
        </section>

        {/* Quick Admin Operations */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            to="/admin/mail"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 hover:border-emerald-500 transition-colors flex items-start gap-3.5"
          >
            <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div className="space-y-0.5">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Mail &amp; SMTP Center
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure SMTP settings, test delivery, email users or broadcast announcements, and inspect sent mail logs.
              </p>
            </div>
          </Link>
          <Link
            to="/admin/inquiries"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 hover:border-emerald-500 transition-colors flex items-start gap-3.5"
          >
            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
              <Send className="w-5 h-5 text-slate-700 dark:text-slate-300" />
            </div>
            <div className="space-y-0.5">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Support Inquiries
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review incoming support tickets and send direct SMTP email replies right from the console.
              </p>
            </div>
          </Link>
        </div>

        {/* Recent Admin Activity */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Recent Activity
            </h2>
            <Link
              to="/admin/audit-logs"
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              All Audit Logs
            </Link>
          </div>
          {logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No administrative actions recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.slice(0, 8).map((l) => (
                <div key={l.id} className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">{l.action}</span>{' '}
                    <span className="text-slate-500">by {l.actorEmail}</span>
                    <div className="text-slate-500 mt-0.5">{l.details}</div>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                    {formatDateTime(l.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 2. User Management (with Detail Drawer, Notes, Limits, Delete, Audit Trail)
// ---------------------------------------------------------------------------
export const AdminUsersPage: React.FC = () => {
  const { user: actor } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserProfile['status']>('all');
  const [selected, setSelected] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editMaxApps, setEditMaxApps] = useState('');
  const [editMaxBuilds, setEditMaxBuilds] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const canManage = canPerformAdminAction(actor?.role, 'manage_users');
  const canDelete = canPerformAdminAction(actor?.role, 'delete_users');

  const usersQ = useQuery({ queryKey: ['admin-users'], queryFn: adminListAllUsers });
  const appsQ = useQuery({ queryKey: ['admin-apps'], queryFn: adminListAllApps });
  const buildsQ = useQuery({ queryKey: ['admin-builds'], queryFn: adminListAllBuilds });
  const auditQ = useQuery({ queryKey: ['admin-audit'], queryFn: adminListAuditLogs });

  const notesQ = useQuery({
    queryKey: ['admin-notes', selected?.uid],
    queryFn: () => adminListUserNotes(selected!.uid),
    enabled: !!selected?.uid,
  });

  const openUser = (u: UserProfile) => {
    setSelected(u);
    setEditName(u.fullName);
    setEditMaxApps(u.customMaxApps !== null && u.customMaxApps !== undefined ? String(u.customMaxApps) : '');
    setEditMaxBuilds(
      u.customMaxBuildsPerMonth !== null && u.customMaxBuildsPerMonth !== undefined
        ? String(u.customMaxBuildsPerMonth)
        : ''
    );
    setConfirmDelete(false);
    setMsg('');
    setErr('');
    setNoteInput('');
  };

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-audit'] });
  };

  const saveUserEdits = async () => {
    if (!selected || !actor || !isAnyAdminRole(actor.role) || !canManage) return;
    setErr('');
    setMsg('');
    try {
      const parsedApps = editMaxApps.trim() === '' ? null : Math.max(0, Number(editMaxApps));
      const parsedBuilds = editMaxBuilds.trim() === '' ? null : Math.max(0, Number(editMaxBuilds));
      const patch = {
        fullName: editName.trim().slice(0, 100) || selected.fullName,
        customMaxApps: parsedApps !== null && Number.isFinite(parsedApps) ? Math.round(parsedApps) : null,
        customMaxBuildsPerMonth:
          parsedBuilds !== null && Number.isFinite(parsedBuilds) ? Math.round(parsedBuilds) : null,
        updatedAt: new Date().toISOString(),
      };
      await updateDoc(doc(db, 'users', selected.uid), patch);
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'UPDATE_USER_PROFILE',
        targetType: 'user',
        targetId: selected.uid,
        details: `Updated ${selected.email} (name=${patch.fullName}, maxApps=${patch.customMaxApps ?? 'global'}, maxBuilds=${patch.customMaxBuildsPerMonth ?? 'global'})`,
      });
      setSelected({ ...selected, ...patch });
      setMsg('User profile and limits updated.');
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Update failed.');
    }
  };

  const setUserStatus = async (u: UserProfile, status: 'active' | 'suspended') => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    setErr('');
    setMsg('');
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        status,
        updatedAt: new Date().toISOString(),
      });
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: status === 'suspended' ? 'SUSPEND_USER' : 'ACTIVATE_USER',
        targetType: 'user',
        targetId: u.uid,
        details: `${status === 'suspended' ? 'Suspended' : 'Activated'} account ${u.email}`,
      });
      setSelected(selected?.uid === u.uid ? { ...selected, status } : selected);
      setMsg(`Account status set to ${status}.`);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to change status.');
    }
  };

  const handleDeleteUser = async (u: UserProfile) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'users', u.uid));
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'DELETE_USER_RECORD',
        targetType: 'user',
        targetId: u.uid,
        details: `Deleted Firestore user profile for ${u.email}`,
      });
      setSelected(null);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Delete failed.');
    }
  };

  const handleAddNote = async () => {
    if (!selected || !actor || !noteInput.trim()) return;
    try {
      await adminAddUserNote({ userId: selected.uid, actor, content: noteInput });
      setNoteInput('');
      await queryClient.invalidateQueries({ queryKey: ['admin-notes', selected.uid] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save note.');
    }
  };

  const filtered = (usersQ.data ?? []).filter((u) => {
    if (statusFilter !== 'all' && u.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const userApps = selected ? (appsQ.data ?? []).filter((a) => a.userId === selected.uid) : [];
  const userBuilds = selected ? (buildsQ.data ?? []).filter((b) => b.userId === selected.uid) : [];
  const userAudits = selected ? (auditQ.data ?? []).filter((l) => l.targetId === selected.uid) : [];

  return (
    <AdminLayout title="User Management">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search users by name or email…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="pending_deletion">Pending Deletion</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">User</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Usage</th>
                <th className="py-3 px-4 font-semibold">Registered</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {usersQ.isLoading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center">
                    <Loader2 className="w-5 h-5 animate-spin inline text-slate-400" />
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{u.fullName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">{formatRoleLabel(u.role)}</td>
                    <td className="py-3 px-4 text-xs font-medium capitalize">
                      <span
                        className={
                          u.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : u.status === 'suspended'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {u.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {u.totalApps ?? 0} apps · {u.buildsUsedThisMonth ?? 0} builds
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDate(u.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openUser(u)}
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* User Detail Drawer */}
        {selected && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div className="fixed inset-0 bg-black/50" onClick={() => setSelected(null)} />
            <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#0F172A] h-full overflow-y-auto border-l border-slate-200 dark:border-slate-800 p-6 space-y-6">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                    {selected.fullName}
                  </h2>
                  <p className="text-xs text-slate-500">{selected.email} · {formatRoleLabel(selected.role)}</p>
                  <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                    Joined {formatDateTime(selected.createdAt)} · Last login {formatDateTime(selected.lastLoginAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {msg && <div className="text-xs text-emerald-700 dark:text-emerald-400">{msg}</div>}
              {err && <div className="text-xs text-red-600 dark:text-red-400">{err}</div>}

              {/* Edit Profile & Custom Limits */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Profile &amp; Admin-Controlled Limits
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Full Name
                    </label>
                    <input
                      disabled={!canManage}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Max Apps Override
                    </label>
                    <input
                      disabled={!canManage}
                      type="number"
                      min={0}
                      placeholder="Global"
                      value={editMaxApps}
                      onChange={(e) => setEditMaxApps(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Monthly Builds Override
                    </label>
                    <input
                      disabled={!canManage}
                      type="number"
                      min={0}
                      placeholder="Global"
                      value={editMaxBuilds}
                      onChange={(e) => setEditMaxBuilds(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div className="flex items-end">
                    {canManage && (
                      <button
                        type="button"
                        onClick={saveUserEdits}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Status & Deletion Actions */}
              {canManage && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {selected.status === 'active' ? (
                    <button
                      type="button"
                      onClick={() => setUserStatus(selected, 'suspended')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Suspend Account</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setUserStatus(selected, 'active')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Activate / Reactivate</span>
                    </button>
                  )}

                  {canDelete && (
                    confirmDelete ? (
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(selected)}
                          className="px-3 py-2 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                        >
                          Confirm Delete Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-red-700 dark:text-red-400 border border-red-300 dark:border-red-900 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Account</span>
                      </button>
                    )
                  )}
                </div>
              )}

              {/* Usage Breakdown */}
              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Apps ({userApps.length}) &amp; Builds ({userBuilds.length})
                </h3>
                {userApps.length === 0 ? (
                  <p className="text-xs text-slate-500">No applications created by this user.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {userApps.map((a) => (
                      <li key={a.id} className="flex justify-between gap-2">
                        <span className="font-medium truncate">{a.appName}</span>
                        <span className="font-mono text-slate-500">{a.totalBuilds} builds · {a.totalDownloads} dl</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Internal Admin Notes */}
              <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Internal Admin Notes
                </h3>
                <div className="flex gap-2">
                  <input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add internal note (never visible to user)…"
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddNote}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-2">
                  {(notesQ.data ?? []).map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{n.authorEmail} · {formatDateTime(n.createdAt)}</span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminDeleteUserNote(n.id);
                              await queryClient.invalidateQueries({ queryKey: ['admin-notes', selected.uid] });
                            }}
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                      <p className="text-slate-700 dark:text-slate-200">{n.content}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Account Audit History */}
              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Account Audit History
                </h3>
                {userAudits.length === 0 ? (
                  <p className="text-xs text-slate-500">No admin actions recorded for this account.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {userAudits.map((l) => (
                      <li key={l.id} className="border-b border-slate-100 dark:border-slate-800 pb-2">
                        <div className="font-semibold">{l.action}</div>
                        <div className="text-slate-500">{l.details}</div>
                        <div className="text-[11px] text-slate-400">{l.actorEmail} · {formatDateTime(l.createdAt)}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 3. Application Management
// ---------------------------------------------------------------------------
export const AdminAppsPage: React.FC = () => {
  const { user: actor } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [selected, setSelected] = useState<ApplicationRecord | null>(null);
  const [disableReason, setDisableReason] = useState('');
  const canManage = canPerformAdminAction(actor?.role, 'manage_apps');

  const appsQ = useQuery({ queryKey: ['admin-apps'], queryFn: adminListAllApps });

  const filtered = (appsQ.data ?? []).filter((a) => {
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.appName.toLowerCase().includes(q) ||
      a.packageName.toLowerCase().includes(q) ||
      a.websiteUrl.toLowerCase().includes(q) ||
      a.ownerEmail.toLowerCase().includes(q)
    );
  });

  const toggleStatus = async (a: ApplicationRecord) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    const nextStatus = a.status === 'active' ? 'disabled' : 'active';
    const reason = nextStatus === 'disabled' ? disableReason.trim().slice(0, 300) || 'Disabled by administrator' : null;
    await updateDoc(doc(db, 'applications', a.id), {
      status: nextStatus,
      disableReason: reason,
      updatedAt: new Date().toISOString(),
    });
    await writeAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: nextStatus === 'disabled' ? 'DISABLE_APP' : 'ENABLE_APP',
      targetType: 'application',
      targetId: a.id,
      details: `${nextStatus} ${a.packageName}${reason ? ` (${reason})` : ''}`,
    });
    setDisableReason('');
    setSelected({ ...a, status: nextStatus, disableReason: reason });
    await queryClient.invalidateQueries({ queryKey: ['admin-apps'] });
  };

  const removeApp = async (a: ApplicationRecord) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    await deleteDoc(doc(db, 'applications', a.id));
    await writeAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_APP',
      targetType: 'application',
      targetId: a.id,
      details: `Removed abusive/deleted app ${a.packageName} (${a.ownerEmail})`,
    });
    setSelected(null);
    await queryClient.invalidateQueries({ queryKey: ['admin-apps'] });
  };

  return (
    <AdminLayout title="Application Management">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search app, package, URL, or owner…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Application</th>
                <th className="py-3 px-4 font-semibold">Owner</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Builds / DL</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{a.appName}</div>
                    <div className="font-mono text-xs text-slate-500">{a.packageName}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{a.ownerEmail}</td>
                  <td className="py-3 px-4 text-xs font-medium capitalize">
                    <span className={a.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                      {a.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums">
                    {a.totalBuilds} / {a.totalDownloads}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelected(a)}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selected && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div className="fixed inset-0 bg-black/50" onClick={() => setSelected(null)} />
            <div className="relative z-10 w-full max-w-lg bg-white dark:bg-[#0F172A] h-full overflow-y-auto border-l border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-display font-bold">{selected.appName}</h2>
                  <p className="font-mono text-xs text-slate-500">{selected.packageName}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="p-1.5 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="text-xs space-y-2">
                <div><strong>Owner:</strong> {selected.ownerEmail}</div>
                <div className="flex items-center gap-1.5">
                  <strong>URL:</strong>{' '}
                  {isSafeHttpUrl(selected.websiteUrl) ? (
                    <a href={selected.websiteUrl} target="_blank" rel="noreferrer" className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 truncate">
                      {selected.websiteUrl}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span>{selected.websiteUrl}</span>
                  )}
                </div>
                <div><strong>Permissions:</strong> {selected.config.permissions.join(', ')}</div>
                <div><strong>Version:</strong> {selected.config.versionName} ({selected.config.versionCode})</div>
                {selected.disableReason && (
                  <div className="text-red-700 dark:text-red-400"><strong>Disable Reason:</strong> {selected.disableReason}</div>
                )}
              </div>
              {canManage && (
                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  {selected.status === 'active' && (
                    <input
                      value={disableReason}
                      onChange={(e) => setDisableReason(e.target.value)}
                      placeholder="Reason for disabling (optional)…"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs"
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => toggleStatus(selected)}
                      className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      {selected.status === 'active' ? 'Disable Application' : 'Re-enable Application'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeApp(selected)}
                      className="px-4 py-2 rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 text-xs font-semibold cursor-pointer"
                    >
                      Delete App
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 4. Build Management
// ---------------------------------------------------------------------------
export const AdminBuildsPage: React.FC = () => {
  const { user: actor, settings } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<BuildRecord | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryError, setRetryError] = useState('');
  const canManage = canPerformAdminAction(actor?.role, 'manage_builds');

  const buildsQ = useQuery({ queryKey: ['admin-builds'], queryFn: adminListAllBuilds });
  const appsQ = useQuery({ queryKey: ['admin-apps'], queryFn: adminListAllApps });

  const filtered = (buildsQ.data ?? []).filter(
    (b) => statusFilter === 'all' || b.status === statusFilter
  );

  const handleCancel = async (b: BuildRecord) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    await updateDoc(doc(db, 'builds', b.id), {
      status: 'cancelled',
      completedAt: new Date().toISOString(),
    });
    await writeAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CANCEL_BUILD',
      targetType: 'build',
      targetId: b.id,
      details: `Cancelled build ${b.appName} v${b.versionName}`,
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-builds'] });
    setSelected(null);
  };

  const handleRetry = async (b: BuildRecord) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    const app = (appsQ.data ?? []).find((a) => a.id === b.appId);
    if (!app) return;
    setRetryingId(b.id);
    setRetryError('');
    try {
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
          config: app.config,
          requireHttps: settings.requireHttpsUrls,
        }),
      });
      const res = (await response.json().catch(() => ({}))) as {
        build?: BuildRecord;
        trackingRef?: string | null;
        error?: string;
      };
      if (!res.build) {
        setRetryError(res.error || 'Build retry failed.');
        return;
      }
      if (res.trackingRef) {
        try {
          localStorage.setItem(`apqora_tref_${res.build.id}`, res.trackingRef);
        } catch {
          // ignore storage quota errors
        }
      }
      await saveBuildRecord({ ...res.build, userId: app.userId });
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'RETRY_BUILD',
        targetType: 'build',
        targetId: res.build.id,
        details: `Retried build for ${app.appName} (new id ${res.build.id}, status ${res.build.status})`,
      });
      if (res.build.status === 'failed' && res.build.errorMessage) {
        setRetryError(res.build.errorMessage);
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-builds'] });
    } catch (e) {
      setRetryError(e instanceof Error ? e.message : 'Build retry failed.');
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <AdminLayout title="Builds & Queue">
      <div className="space-y-5">
        {retryError && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-300 flex items-center justify-between gap-3">
            <span>{retryError}</span>
            <button type="button" onClick={() => setRetryError('')} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed (Signed APK)</option>
            <option value="failed">Failed</option>
            <option value="awaiting_worker">Worker Required</option>
            <option value="queued">Queued</option>
            <option value="pending">Pending</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Application</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Size</th>
                <th className="py-3 px-4 font-semibold">Downloads</th>
                <th className="py-3 px-4 font-semibold">Created</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="font-semibold">{b.appName} v{b.versionName}</div>
                    <div className="font-mono text-xs text-slate-500">{b.packageName}</div>
                  </td>
                  <td className="py-3 px-4"><BuildStatusText status={b.status} /></td>
                  <td className="py-3 px-4 text-xs tabular-nums">{formatBytes(b.artifactSizeBytes)}</td>
                  <td className="py-3 px-4 text-xs tabular-nums">{b.downloadCount}</td>
                  <td className="py-3 px-4 text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(b.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelected(b)}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Logs
                    </button>
                    {canManage && ['failed', 'cancelled', 'awaiting_worker'].includes(b.status) && (
                      <button
                        type="button"
                        disabled={retryingId === b.id}
                        onClick={() => handleRetry(b)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{retryingId === b.id ? 'Retrying…' : 'Retry'}</span>
                      </button>
                    )}
                    {canManage && ['pending', 'queued'].includes(b.status) && (
                      <button
                        type="button"
                        onClick={() => handleCancel(b)}
                        className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setSelected(null)} />
            <div className="relative z-10 max-w-2xl w-full rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold">
                  Build Logs · {selected.appName} v{selected.versionName}
                </h2>
                <button type="button" onClick={() => setSelected(null)} className="cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {selected.errorMessage && (
                <div className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-3 rounded-lg">
                  {selected.errorMessage}
                </div>
              )}
              <div className="bg-slate-950 text-slate-200 font-mono text-xs p-4 rounded-lg max-h-80 overflow-y-auto space-y-1">
                {selected.logs.map((entry, idx) => (
                  <div key={idx}>
                    <span className="text-slate-500">{entry.timestamp.slice(11, 19)}</span>{' '}
                    <span className="text-cyan-400">[{entry.stage}]</span> {entry.message}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 5. Workers & Integrations
// ---------------------------------------------------------------------------
export const AdminWorkersPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const envQ = useQuery({
    queryKey: ['env-status'],
    queryFn: () => apiFetch<EnvironmentProbeResult>('/api/environment/status'),
  });

  const data = envQ.data;

  return (
    <AdminLayout title="Workers & Health">
      {envQ.isLoading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
        </div>
      ) : !data ? (
        <div className="text-sm text-red-600">Unable to probe server environment.</div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500">Runtime</div>
              <div className="mt-1 text-sm font-mono font-semibold">Node {data.nodeVersion} · {data.platform}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500">Signed APK Build Worker</div>
              <div className={`mt-1 text-sm font-semibold ${data.apkBuildReady ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                {data.apkBuildReady
                  ? data.externalWorkerConfigured
                    ? 'External Worker Ready'
                    : 'Local SDK Ready'
                  : 'Not Configured'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
              <div className="text-xs text-slate-500">Artifact Storage</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums">
                {data.artifactStorageCount ?? 0} files ({formatBytes(data.artifactStorageBytes ?? 0)})
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {data.integrations.map((intg) => (
              <div
                key={intg.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                    {intg.name}
                  </h2>
                  <span
                    className={`text-xs font-semibold ${
                      intg.configured
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {intg.configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{intg.detail}</p>
                {!intg.configured && intg.setupSteps.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-slate-500 space-y-0.5 pt-1">
                    {intg.setupSteps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 6. Public APK Download Links & Download Activity
// ---------------------------------------------------------------------------
export const AdminDownloadsPage: React.FC = () => {
  const { user: actor, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [revokingToken, setRevokingToken] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const canManage = canPerformAdminAction(actor?.role, 'manage_builds');

  const linksQ = useQuery({
    queryKey: ['admin-download-links'],
    queryFn: () => apiFetch<{ links: AdminDownloadLinkRecord[] }>('/api/admin/downloads'),
  });

  const dlQ = useQuery({ queryKey: ['admin-downloads'], queryFn: adminListDownloadEvents });

  const links = (linksQ.data?.links ?? []).filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.appName.toLowerCase().includes(q) ||
      l.packageName.toLowerCase().includes(q) ||
      l.token.toLowerCase().includes(q)
    );
  });
  const events = dlQ.data ?? [];

  const copyLink = async (link: AdminDownloadLinkRecord) => {
    try {
      await navigator.clipboard.writeText(link.publicPageUrl);
      setCopiedToken(link.token);
      setTimeout(() => setCopiedToken((prev) => (prev === link.token ? null : prev)), 2000);
    } catch {
      setErrorMsg('Could not copy link to clipboard.');
    }
  };

  const handleRevoke = async (link: AdminDownloadLinkRecord) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    setBusyToken(link.token);
    setErrorMsg('');
    setFeedback('');
    const reason = revokeReason.trim().slice(0, 300) || 'Link revoked by administrator.';
    try {
      const res = await apiFetch<{ link: AdminDownloadLinkRecord }>(
        `/api/admin/downloads/${encodeURIComponent(link.token)}/revoke`,
        {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }
      );
      if (link.buildId) {
        await updateDoc(doc(db, 'builds', link.buildId), {
          downloadRevoked: true,
          revokedAt: res.link.revokedAt || new Date().toISOString(),
          revokedBy: actor.email,
          revokedReason: res.link.revokedReason || reason,
        }).catch(() => {});
      }
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'REVOKE_DOWNLOAD_LINK',
        targetType: 'download',
        targetId: link.buildId || link.token,
        details: `Revoked public link for ${link.appName} v${link.versionName} (${reason})`,
      });
      setRevokingToken(null);
      setRevokeReason('');
      setFeedback(`Revoked public download link for ${link.appName} v${link.versionName}.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-download-links'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-builds'] });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to revoke link.');
    } finally {
      setBusyToken(null);
    }
  };

  const handleRestore = async (link: AdminDownloadLinkRecord) => {
    if (!actor || !isAnyAdminRole(actor.role) || !canManage) return;
    setBusyToken(link.token);
    setErrorMsg('');
    setFeedback('');
    try {
      await apiFetch<{ link: AdminDownloadLinkRecord }>(
        `/api/admin/downloads/${encodeURIComponent(link.token)}/restore`,
        { method: 'POST' }
      );
      if (link.buildId) {
        await updateDoc(doc(db, 'builds', link.buildId), {
          downloadRevoked: false,
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
        }).catch(() => {});
      }
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'RESTORE_DOWNLOAD_LINK',
        targetType: 'download',
        targetId: link.buildId || link.token,
        details: `Restored public link for ${link.appName} v${link.versionName}`,
      });
      setFeedback(`Restored public download link for ${link.appName} v${link.versionName}.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-download-links'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-builds'] });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to restore link.');
    } finally {
      setBusyToken(null);
    }
  };

  return (
    <AdminLayout title="Public Download Links & Activity">
      <div className="space-y-8">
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

        {/* Section 1: Public Download Links (with Revoke / Restore) */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Link2 className="w-4 h-4 text-emerald-600" />
                <span>Public APK Download Links</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect, share, revoke, or restore public unauthenticated download tokens.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search app, package, or token…"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] pl-9 pr-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Application</th>
                  <th className="py-3 px-4 font-semibold">Public URL</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Downloads</th>
                  <th className="py-3 px-4 font-semibold">Size</th>
                  <th className="py-3 px-4 font-semibold text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {linksQ.isLoading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center">
                      <Loader2 className="w-5 h-5 animate-spin inline text-slate-400" />
                    </td>
                  </tr>
                ) : linksQ.isError ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-red-600">
                      Could not load public download links from server.
                    </td>
                  </tr>
                ) : links.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No public APK download links exist yet.
                    </td>
                  </tr>
                ) : (
                  links.map((link) => (
                    <React.Fragment key={link.token}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {link.appName}{' '}
                            <span className="font-mono text-xs font-normal text-slate-500">
                              v{link.versionName}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {link.packageName}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="flex items-center gap-2 max-w-[260px]">
                            <span className="font-mono truncate text-slate-700 dark:text-slate-300">
                              /download/{link.token}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyLink(link)}
                              title="Copy public download link"
                              className="text-slate-400 hover:text-emerald-600 cursor-pointer shrink-0"
                            >
                              {copiedToken === link.token ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <Link
                              to={`/download/${link.token}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Open public page"
                              className="text-slate-400 hover:text-emerald-600 shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400">
                            <a
                              href={link.directDownloadUrl}
                              className="inline-flex items-center gap-1 hover:text-emerald-600"
                            >
                              <Download className="w-3 h-3" />
                              <span>APK</span>
                            </a>
                            <a
                              href={link.qrUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 hover:text-emerald-600"
                            >
                              <QrCode className="w-3 h-3" />
                              <span>QR</span>
                            </a>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {link.revoked ? (
                            <div>
                              <span className="font-semibold text-red-700 dark:text-red-400">
                                Revoked
                              </span>
                              {link.revokedReason && (
                                <div className="text-[11px] text-slate-500 max-w-[180px] truncate">
                                  {link.revokedReason}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {link.downloadCount}
                          </div>
                          <div className="text-[11px] text-slate-500 whitespace-nowrap">
                            {link.lastDownloadedAt
                              ? formatDateTime(link.lastDownloadedAt)
                              : 'Never'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                          {formatBytes(link.artifactSizeBytes)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {canManage &&
                            (link.revoked ? (
                              <button
                                type="button"
                                disabled={busyToken === link.token}
                                onClick={() => handleRestore(link)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{busyToken === link.token ? 'Restoring…' : 'Restore'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setRevokingToken(revokingToken === link.token ? null : link.token);
                                  setRevokeReason('');
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Revoke</span>
                              </button>
                            ))}
                        </td>
                      </tr>
                      {revokingToken === link.token && (
                        <tr className="bg-red-50/50 dark:bg-red-950/20">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <input
                                value={revokeReason}
                                onChange={(e) => setRevokeReason(e.target.value)}
                                placeholder="Reason for revoking this public link (optional)…"
                                className="flex-1 rounded-lg border border-red-300 dark:border-red-900 bg-white dark:bg-[#0B1117] px-3 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={busyToken === link.token}
                                onClick={() => handleRevoke(link)}
                                className="px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                {busyToken === link.token ? 'Revoking…' : 'Confirm Revoke'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRevokingToken(null);
                                  setRevokeReason('');
                                }}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Download Event History */}
        <section className="space-y-3">
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Download Event History
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Application</th>
                  <th className="py-3 px-4 font-semibold">Build ID</th>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">User Agent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-slate-500">
                      No download events recorded yet.
                    </td>
                  </tr>
                ) : (
                  events.map((e) => (
                    <tr key={e.id}>
                      <td className="py-3 px-4 font-medium">
                        {e.appName || e.appId} {e.versionName ? `v${e.versionName}` : ''}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{e.buildId}</td>
                      <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                        {formatDateTime(e.downloadedAt)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 truncate max-w-xs">{e.userAgent}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 7. Support & Contact Inquiries
// ---------------------------------------------------------------------------
export const AdminInquiriesPage: React.FC = () => {
  const { user: actor, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const inquiriesQ = useQuery({ queryKey: ['admin-inquiries'], queryFn: adminListInquiries });

  const updateInquiry = async (inq: InquiryRecord, status: InquiryRecord['status']) => {
    if (!actor || !isAnyAdminRole(actor.role)) return;
    const reply = (replyDrafts[inq.id] ?? inq.adminReply ?? '').trim().slice(0, 2000) || null;
    await updateDoc(doc(db, 'inquiries', inq.id), {
      status,
      resolved: status === 'resolved',
      adminReply: reply,
      updatedAt: new Date().toISOString(),
    });
    await writeAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_INQUIRY',
      targetType: 'inquiry',
      targetId: inq.id,
      details: `Marked inquiry from ${inq.email} as ${status}`,
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-inquiries'] });
  };

  const sendEmailReply = async (inq: InquiryRecord) => {
    if (!actor || !isAnyAdminRole(actor.role)) return;
    const reply = (replyDrafts[inq.id] ?? inq.adminReply ?? '').trim();
    if (!reply) {
      setFeedback((prev) => ({
        ...prev,
        [inq.id]: { ok: false, text: 'Write a reply message before sending email.' },
      }));
      return;
    }
    setSendingId(inq.id);
    setFeedback((prev) => {
      const next = { ...prev };
      delete next[inq.id];
      return next;
    });
    try {
      await apiFetch('/api/admin/mail/send', {
        method: 'POST',
        body: JSON.stringify({
          recipients: [inq.email],
          subject: `Re: ${inq.topic} — APQORA Support`,
          message: `Hi ${inq.fullName},\n\n${reply}\n\nBest regards,\nAPQORA Support (HackifyPro)`,
          type: 'support_reply',
        }),
      });
      await updateInquiry(inq, 'in_progress');
      setFeedback((prev) => ({
        ...prev,
        [inq.id]: { ok: true, text: `Email reply sent to ${inq.email} via SMTP.` },
      }));
      await queryClient.invalidateQueries({ queryKey: ['admin-mail-logs'] });
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [inq.id]: {
          ok: false,
          text: err instanceof Error ? err.message : 'Failed to send email reply via SMTP.',
        },
      }));
    } finally {
      setSendingId(null);
    }
  };

  const items = inquiriesQ.data ?? [];

  return (
    <AdminLayout title="Support Inquiries">
      <div className="space-y-4">
        {items.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center text-sm text-slate-500">
            No inquiries or support tickets yet.
          </div>
        ) : (
          items.map((inq) => (
            <div
              key={inq.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{inq.fullName}</span>{' '}
                  <span className="text-slate-500">({inq.email})</span> ·{' '}
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">{inq.topic}</span>
                </div>
                <span className="uppercase font-semibold text-slate-500">
                  {inq.status.replace('_', ' ')} · {formatDateTime(inq.createdAt)}
                </span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">{inq.message}</p>
              <textarea
                rows={3}
                value={replyDrafts[inq.id] ?? inq.adminReply ?? ''}
                onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))}
                placeholder="Write a reply to save on the ticket or email directly via SMTP…"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs"
              />
              {feedback[inq.id] && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs ${
                    feedback[inq.id].ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                      : 'bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900'
                  }`}
                >
                  {feedback[inq.id].text}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sendingId === inq.id}
                  onClick={() => sendEmailReply(inq)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {sendingId === inq.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Send Email Reply</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateInquiry(inq, 'in_progress')}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Save Reply / In Progress
                </button>
                <button
                  type="button"
                  onClick={() => updateInquiry(inq, 'resolved')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Mark Resolved
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 8. Admin Role Management (Super Admin Only)
// ---------------------------------------------------------------------------
export const AdminRolesPage: React.FC = () => {
  const { user: actor } = useAuth();
  const queryClient = useQueryClient();
  const [targetUid, setTargetUid] = useState('');
  const [targetRole, setTargetRole] = useState<AdminRoleType>('admin');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const adminsQ = useQuery({ queryKey: ['admin-roles'], queryFn: adminListAllAdmins });
  const usersQ = useQuery({ queryKey: ['admin-users'], queryFn: adminListAllUsers });

  const assignRole = async () => {
    if (!actor || actor.role !== 'super_admin') return;
    setMsg('');
    setErr('');
    const target = (usersQ.data ?? []).find((u) => u.uid === targetUid);
    if (!target) {
      setErr('Select a registered user first.');
      return;
    }
    try {
      const now = new Date().toISOString();
      await setDoc(doc(db, 'admins', target.uid), {
        uid: target.uid,
        email: target.email,
        role: targetRole,
        assignedBy: actor.uid,
        assignedAt: now,
      });
      await updateDoc(doc(db, 'users', target.uid), { role: targetRole, updatedAt: now });
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: 'super_admin',
        action: 'ASSIGN_ADMIN_ROLE',
        targetType: 'admin',
        targetId: target.uid,
        details: `Assigned ${targetRole} to ${target.email}`,
      });
      setMsg(`Assigned ${formatRoleLabel(targetRole)} to ${target.email}.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Role assignment failed.');
    }
  };

  const revokeRole = async (uid: string, email: string) => {
    if (!actor || actor.role !== 'super_admin') return;
    if (uid === actor.uid) {
      setErr('You cannot revoke your own Super Admin role.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'admins', uid));
      await updateDoc(doc(db, 'users', uid), { role: 'user', updatedAt: new Date().toISOString() });
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: 'super_admin',
        action: 'REVOKE_ADMIN_ROLE',
        targetType: 'admin',
        targetId: uid,
        details: `Revoked administrator role from ${email}`,
      });
      setMsg(`Revoked admin role from ${email}.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Revocation failed.');
    }
  };

  return (
    <AdminLayout title="Admin Role Management">
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h2 className="text-sm font-display font-bold">Assign Administrator Role</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm"
            >
              <option value="">Select user…</option>
              {(usersQ.data ?? []).map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.fullName} ({u.email})
                </option>
              ))}
            </select>
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as AdminRoleType)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm"
            >
              <option value="support_admin">Support Admin (View + Support)</option>
              <option value="admin">Admin (Users, Apps, Builds, Settings)</option>
              <option value="super_admin">Super Admin (Full Control)</option>
            </select>
            <button
              type="button"
              onClick={assignRole}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
            >
              Assign Role
            </button>
          </div>
          {msg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{msg}</p>}
          {err && <p className="text-xs text-red-600">{err}</p>}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Administrator</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Assigned</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(adminsQ.data ?? []).map((a) => (
                <tr key={a.uid}>
                  <td className="py-3 px-4 font-medium">{a.email}</td>
                  <td className="py-3 px-4 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatRoleLabel(a.role)}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums text-slate-500">
                    {formatDateTime(a.assignedAt)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => revokeRole(a.uid, a.email)}
                      className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 9. Platform Settings (All Admin-Controlled Limits & Flags)
// ---------------------------------------------------------------------------
export const AdminSettingsPage: React.FC = () => {
  const { user: actor, settings, refreshSettings } = useAuth();
  const [form, setForm] = useState<PlatformSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !isAnyAdminRole(actor.role)) return;
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      await savePlatformSettings(form, actor.email);
      await writeAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'UPDATE_PLATFORM_SETTINGS',
        targetType: 'settings',
        targetId: 'global',
        details: `Updated platform settings (maxApps=${form.globalMaxAppsPerUser}, maxBuilds=${form.globalMaxBuildsPerMonth}, maintenance=${form.maintenanceMode})`,
      });
      await refreshSettings();
      setMsg('Platform settings saved.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title="Platform Settings">
      <form onSubmit={handleSave} className="max-w-3xl space-y-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h2 className="text-sm font-display font-bold">Branding &amp; Support</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Platform Name</label>
              <input value={form.platformName} onChange={(e) => setForm({ ...form, platformName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Company Name</label>
              <input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tagline</label>
              <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Support Email</label>
              <input value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm" />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h2 className="text-sm font-display font-bold">Global Usage Limits (Replaces Subscriptions)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Max Apps / User</label>
              <input type="number" min={1} value={form.globalMaxAppsPerUser} onChange={(e) => setForm({ ...form, globalMaxAppsPerUser: Number(e.target.value) || 1 })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Max Builds / Month</label>
              <input type="number" min={1} value={form.globalMaxBuildsPerMonth} onChange={(e) => setForm({ ...form, globalMaxBuildsPerMonth: Number(e.target.value) || 1 })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Max Icon Upload (MB)</label>
              <input type="number" min={1} max={20} value={form.maxUploadSizeMb} onChange={(e) => setForm({ ...form, maxUploadSizeMb: Number(e.target.value) || 2 })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm font-mono" />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
          <h2 className="text-sm font-display font-bold">Security, Auth &amp; Workers</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            {[
              ['allowNewRegistrations', 'Allow new registrations'],
              ['googleOAuthEnabled', 'Enable Google Sign-In button'],
              ['requireHttpsUrls', 'Require HTTPS website URLs'],
              ['fcmEnabled', 'FCM Push Integration Active'],
              ['auditLoggingEnabled', 'Audit logging enabled'],
              ['notificationsEnabled', 'User notifications enabled'],
              ['maintenanceMode', 'Maintenance mode banner'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form[key as keyof PlatformSettings])}
                  onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                  className="accent-emerald-600"
                />
                <span className="text-xs">{label}</span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Build Worker URL (optional)</label>
              <input value={form.buildWorkerUrl} onChange={(e) => setForm({ ...form, buildWorkerUrl: e.target.value })} placeholder="https://worker.hackifypro.com" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Storage Bucket Label</label>
              <input value={form.storageBucketLabel} onChange={(e) => setForm({ ...form, storageBucketLabel: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Maintenance Message</label>
              <input value={form.maintenanceMessage} onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs" />
            </div>
          </div>
        </section>

        {msg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{msg}</p>}
        {err && <p className="text-xs text-red-600">{err}</p>}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Save Platform Settings</span>
        </button>
      </form>
    </AdminLayout>
  );
};

// ---------------------------------------------------------------------------
// 10. Audit Logs
// ---------------------------------------------------------------------------
export const AdminAuditLogsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const logsQ = useQuery({ queryKey: ['admin-audit'], queryFn: adminListAuditLogs });

  const filtered = (logsQ.data ?? []).filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorEmail.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  return (
    <AdminLayout title="Audit Logs">
      <div className="space-y-5">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, admin email, or details…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] pl-9 pr-3 py-2 text-sm"
          />
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Action</th>
                <th className="py-3 px-4 font-semibold">Actor</th>
                <th className="py-3 px-4 font-semibold">Details</th>
                <th className="py-3 px-4 font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-sm text-slate-500">
                    No matching audit entries.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold">{l.action}</td>
                    <td className="py-3 px-4 text-xs">
                      {l.actorEmail} ({formatRoleLabel(l.actorRole)})
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{l.details}</td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(l.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
};
