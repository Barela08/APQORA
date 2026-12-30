import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Loader2,
  MailCheck,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useAuth } from '../../components/AuthContext';
import {
  listUserInquiries,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  submitInquiry,
} from '../../lib/firestoreData';
import { formatDateTime, formatRoleLabel } from '../../lib/validation';

async function resizeAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable.'));
        const ratio = Math.max(size / img.width, size / img.height);
        const w = img.width * ratio;
        const h = img.height * ratio;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const notifsQuery = useQuery({
    queryKey: ['notifications', user?.uid],
    queryFn: () => listUserNotifications(user!.uid),
    enabled: !!user?.uid,
  });

  const items = notifsQuery.data ?? [];

  return (
    <DashboardLayout
      title="Notifications"
      breadcrumb="Dashboard / Notifications"
      actions={
        items.some((n) => !n.read) ? (
          <button
            type="button"
            onClick={async () => {
              await markAllNotificationsRead(items);
              await queryClient.invalidateQueries({ queryKey: ['notifications', user?.uid] });
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Mark all read
          </button>
        ) : undefined
      }
    >
      {notifsQuery.isLoading ? (
        <div className="py-12 flex justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center text-sm text-slate-500">
          You have no notifications yet.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                n.read ? 'opacity-75' : 'bg-emerald-50/30 dark:bg-emerald-950/15'
              }`}
            >
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {formatDateTime(n.createdAt)} · {n.type}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link && (
                  <Link
                    to={n.link}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Open
                  </Link>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markNotificationRead(n.id);
                      await queryClient.invalidateQueries({ queryKey: ['notifications', user?.uid] });
                    }}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    user,
    updateUserProfile,
    changePassword,
    sendVerificationEmail,
    refreshVerificationStatus,
    requestAccountDeletion,
  } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');
  const [pwdErr, setPwdErr] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const [verifyMsg, setVerifyMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileErr('');
    try {
      const resized = await resizeAvatar(file);
      setAvatarUrl(resized);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to upload avatar.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    if (fullName.trim().length < 2) {
      setProfileErr('Enter at least 2 characters for your name.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserProfile({ fullName, avatarUrl });
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg('');
    setPwdErr('');
    if (newPassword.length < 8) {
      setPwdErr('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdErr('Passwords do not match.');
      return;
    }
    setSavingPwd(true);
    try {
      await changePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg('Password updated.');
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setSavingPwd(false);
    }
  };

  const hasPasswordProvider = user?.providerIds?.includes('password');

  return (
    <DashboardLayout title="Account Settings" breadcrumb="Dashboard / Settings">
      <div className="max-w-3xl space-y-6">
        {/* Profile Section */}
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5"
        >
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Profile Information
          </h2>

          <div className="flex items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt=""
                className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-emerald-700 text-white flex items-center justify-center text-lg font-bold">
                {(user?.fullName || 'U').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Avatar</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
              <div className="text-xs text-slate-500">
                Role: <strong className="text-slate-700 dark:text-slate-200">{user ? formatRoleLabel(user.role) : 'User'}</strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                disabled
                value={user?.email || ''}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
              <MailCheck
                className={`w-4 h-4 ${
                  user?.emailVerified ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
              <span>
                {user?.emailVerified ? 'Email verified' : 'Email not verified yet'}
                {verifyMsg ? ` · ${verifyMsg}` : ''}
              </span>
            </div>
            {!user?.emailVerified && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await sendVerificationEmail();
                      setVerifyMsg('Verification sent.');
                    } catch (err) {
                      setVerifyMsg(err instanceof Error ? err.message : 'Error sending.');
                    }
                  }}
                  className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await refreshVerificationStatus();
                    setVerifyMsg(ok ? 'Verified!' : 'Still pending.');
                  }}
                  className="text-slate-700 dark:text-slate-200 font-semibold hover:underline cursor-pointer"
                >
                  Refresh
                </button>
              </div>
            )}
          </div>

          {profileErr && <p className="text-xs text-red-600">{profileErr}</p>}
          {profileMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{profileMsg}</p>}

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Profile</span>
          </button>
        </form>

        {/* Password Change */}
        <form
          onSubmit={handlePasswordSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Password &amp; Sign-In Providers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Connected providers: {user?.providerIds?.join(', ') || 'Firebase Auth'}
            </p>
          </div>

          {hasPasswordProvider ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              {pwdErr && <p className="text-xs text-red-600">{pwdErr}</p>}
              {pwdMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{pwdMsg}</p>}
              <button
                type="submit"
                disabled={savingPwd}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {savingPwd ? 'Updating…' : 'Update Password'}
              </button>
            </>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              You signed in with Google OAuth. Password management is handled through your Google account.
            </p>
          )}
        </form>

        {/* Account Deletion Request */}
        <section className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0F172A] p-6 space-y-3">
          <h2 className="text-base font-display font-bold text-red-800 dark:text-red-400">
            Account Deletion Request
          </h2>
          {user?.status === 'pending_deletion' ? (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Deletion request submitted on {formatDateTime(user.deletionRequestedAt)}. An administrator will process it.
            </p>
          ) : confirmDelete ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                Confirm requesting permanent account deletion?
              </span>
              <button
                type="button"
                onClick={async () => {
                  await requestAccountDeletion();
                  setConfirmDelete(false);
                }}
                className="px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold cursor-pointer"
              >
                Confirm Request
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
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
              <span>Request account deletion</span>
            </button>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};

export const SupportPage: React.FC = () => {
  const { user, settings } = useAuth();
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState('Technical Support');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');

  const ticketsQuery = useQuery({
    queryKey: ['my-inquiries', user?.uid],
    queryFn: () => listUserInquiries(user!.uid),
    enabled: !!user?.uid,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErr('');
    setSent(false);
    if (message.trim().length < 10) {
      setErr('Please describe your issue in at least 10 characters.');
      return;
    }
    setSending(true);
    try {
      await submitInquiry({
        userId: user.uid,
        fullName: user.fullName,
        email: user.email,
        topic,
        message: message.trim(),
      });
      setMessage('');
      setSent(true);
      await queryClient.invalidateQueries({ queryKey: ['my-inquiries', user.uid] });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to send support ticket.');
    } finally {
      setSending(false);
    }
  };

  return (
    <DashboardLayout title="Help & Support" breadcrumb="Dashboard / Support">
      <div className="max-w-3xl space-y-6">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Submit a Support Ticket
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Handled directly by HackifyPro administrators ({settings.supportEmail}).
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Topic
            </label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
            >
              <option value="Technical Support">Technical Support</option>
              <option value="Build & APK Issue">Build &amp; APK Issue</option>
              <option value="Account & Access">Account &amp; Access</option>
              <option value="Limit Adjustment">Usage Limit Adjustment</option>
              <option value="Feature Request">Feature Request</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Message
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              placeholder="Include your app name or build ID if relevant…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
            />
          </div>
          {err && <p className="text-xs text-red-600">{err}</p>}
          {sent && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Support ticket submitted.</span>
            </p>
          )}
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {sending && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Submit Ticket</span>
          </button>
        </form>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Your Support History
            </h2>
          </div>
          {ticketsQuery.isLoading ? (
            <div className="p-8 flex justify-center text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : (ticketsQuery.data ?? []).length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No support tickets yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(ticketsQuery.data ?? []).map((t) => (
                <div key={t.id} className="p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">{t.topic}</span>
                    <span className="font-medium uppercase text-slate-500">{t.status.replace('_', ' ')}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{t.message}</p>
                  {t.adminReply && (
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                      <span className="font-semibold">Admin reply:</span> {t.adminReply}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(t.createdAt)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};
