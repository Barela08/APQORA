import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  AlertCircle,
  Clock,
  Users,
  User as UserIcon,
  AtSign,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../components/AuthContext';
import { adminListAllUsers, writeAuditLog } from '../../lib/firestoreData';
import type { MailLogRecord, SmtpSettingsPublic } from '../../lib/types';
import { formatDateTime, isAnyAdminRole } from '../../lib/validation';

type MailTab = 'smtp' | 'compose' | 'logs';
type RecipientMode = 'single' | 'all' | 'custom';

const SMTP_PRESETS: Array<{ label: string; host: string; port: number; secure: boolean }> = [
  { label: 'Gmail', host: 'smtp.gmail.com', port: 465, secure: true },
  { label: 'Brevo', host: 'smtp-relay.brevo.com', port: 587, secure: false },
  { label: 'Hostinger', host: 'smtp.hostinger.com', port: 465, secure: true },
  { label: 'Zoho', host: 'smtp.zoho.com', port: 465, secure: true },
  { label: 'Resend', host: 'smtp.resend.com', port: 465, secure: true },
];

const MAIL_TYPE_LABELS: Record<MailLogRecord['type'], string> = {
  verification: 'Verification',
  admin_broadcast: 'Broadcast',
  admin_direct: 'Direct Mail',
  support_reply: 'Support Reply',
  smtp_test: 'SMTP Test',
};

export const AdminMailPage: React.FC = () => {
  const { user: actor, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<MailTab>('smtp');

  // SMTP form state
  const [host, setHost] = useState('');
  const [port, setPort] = useState(587);
  const [secure, setSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('APQORA (HackifyPro)');
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [smtpMsg, setSmtpMsg] = useState('');
  const [smtpErr, setSmtpErr] = useState('');

  // SMTP test state
  const [testRecipient, setTestRecipient] = useState(actor?.email || '');
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [testErr, setTestErr] = useState('');

  // Compose state
  const [recipientMode, setRecipientMode] = useState<RecipientMode>('single');
  const [selectedUserEmail, setSelectedUserEmail] = useState('');
  const [customEmails, setCustomEmails] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingMail, setSendingMail] = useState(false);
  const [composeMsg, setComposeMsg] = useState('');
  const [composeErr, setComposeErr] = useState('');

  // Log filter state
  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | 'sent' | 'failed'>('all');

  const smtpQ = useQuery({
    queryKey: ['admin-smtp'],
    queryFn: () => apiFetch<{ smtp: SmtpSettingsPublic }>('/api/admin/smtp'),
  });

  const logsQ = useQuery({
    queryKey: ['admin-mail-logs'],
    queryFn: () => apiFetch<{ logs: MailLogRecord[] }>('/api/admin/mail/logs'),
  });

  const usersQ = useQuery({
    queryKey: ['admin-users'],
    queryFn: adminListAllUsers,
    retry: 1,
  });

  const smtp = smtpQ.data?.smtp;

  useEffect(() => {
    if (!smtp) return;
    setHost(smtp.host || '');
    setPort(smtp.port || 587);
    setSecure(Boolean(smtp.secure));
    setSmtpUser(smtp.user || '');
    setFromEmail(smtp.fromEmail || '');
    setFromName(smtp.fromName || 'APQORA (HackifyPro)');
    setClearPassword(false);
  }, [smtp]);

  useEffect(() => {
    if (!testRecipient && actor?.email) {
      setTestRecipient(actor.email);
    }
  }, [actor?.email, testRecipient]);

  const users = usersQ.data ?? [];
  const logs = logsQ.data?.logs ?? [];

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((item) => {
      if (logStatusFilter !== 'all' && item.status !== logStatusFilter) return false;
      if (!q) return true;
      return (
        item.to.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        (item.error || '').toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logStatusFilter]);

  const sentTotal = logs.filter((l) => l.status === 'sent').length;
  const failedTotal = logs.filter((l) => l.status === 'failed').length;

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpMsg('');
    setSmtpErr('');
    if (!host.trim() || !fromEmail.trim()) {
      setSmtpErr('SMTP host and From email are required.');
      return;
    }
    setSavingSmtp(true);
    try {
      await apiFetch<{ smtp: SmtpSettingsPublic }>('/api/admin/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          host: host.trim(),
          port: Number(port) || 587,
          secure,
          user: smtpUser.trim(),
          password: smtpPassword,
          clearPassword,
          fromEmail: fromEmail.trim(),
          fromName: fromName.trim() || 'APQORA (HackifyPro)',
        }),
      });
      setSmtpPassword('');
      setClearPassword(false);
      setSmtpMsg('SMTP settings saved securely on the server.');
      if (actor && isAnyAdminRole(actor.role)) {
        await writeAuditLog({
          actorId: actor.uid,
          actorEmail: actor.email,
          actorRole: actor.role,
          action: 'UPDATE_SMTP_SETTINGS',
          targetType: 'settings',
          targetId: 'smtp',
          details: `Updated SMTP host=${host.trim()} port=${port} secure=${secure} from=${fromEmail.trim()}`,
        }).catch(() => {});
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-smtp'] });
      await queryClient.invalidateQueries({ queryKey: ['env-status'] });
    } catch (err) {
      setSmtpErr(err instanceof Error ? err.message : 'Failed to save SMTP settings.');
    } finally {
      setSavingSmtp(false);
    }
  };

  const handleTestSmtp = async () => {
    setTestMsg('');
    setTestErr('');
    setTestingSmtp(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        verified: boolean;
        testMail?: MailLogRecord;
        error?: string;
      }>('/api/admin/smtp/test', {
        method: 'POST',
        body: JSON.stringify({
          testRecipient: testRecipient.trim() || undefined,
        }),
      });
      if (res.ok) {
        setTestMsg(
          testRecipient.trim()
            ? `SMTP verified and test email sent to ${testRecipient.trim()}.`
            : 'SMTP connection and authentication verified successfully.'
        );
      } else {
        setTestErr(res.error || 'SMTP test failed.');
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-mail-logs'] });
    } catch (err) {
      setTestErr(err instanceof Error ? err.message : 'SMTP connection test failed.');
    } finally {
      setTestingSmtp(false);
    }
  };

  const computedRecipients = useMemo(() => {
    if (recipientMode === 'single') {
      return selectedUserEmail ? [selectedUserEmail.trim().toLowerCase()] : [];
    }
    if (recipientMode === 'all') {
      return Array.from(
        new Set(users.map((u) => (u.email || '').trim().toLowerCase()).filter(Boolean))
      );
    }
    return Array.from(
      new Set(
        customEmails
          .split(/[,;\n]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      )
    );
  }, [recipientMode, selectedUserEmail, users, customEmails]);

  const handleSendMail = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposeMsg('');
    setComposeErr('');
    if (computedRecipients.length === 0) {
      setComposeErr('Select or enter at least one valid recipient email address.');
      return;
    }
    if (!subject.trim() || !message.trim()) {
      setComposeErr('Subject and message body are required.');
      return;
    }
    setSendingMail(true);
    try {
      const mailType = recipientMode === 'all' ? 'admin_broadcast' : 'admin_direct';
      const res = await apiFetch<{
        ok: boolean;
        total: number;
        sentCount: number;
        failedCount: number;
        error?: string;
      }>('/api/admin/mail/send', {
        method: 'POST',
        body: JSON.stringify({
          recipients: computedRecipients,
          subject: subject.trim(),
          message: message.trim(),
          type: mailType,
        }),
      });
      if (res.sentCount > 0) {
        setComposeMsg(
          res.failedCount > 0
            ? `Delivered ${res.sentCount} of ${res.total} emails (${res.failedCount} failed — inspect Mail Logs).`
            : `Successfully sent ${res.sentCount} email${res.sentCount === 1 ? '' : 's'} via SMTP.`
        );
        setSubject('');
        setMessage('');
        if (recipientMode === 'custom') setCustomEmails('');
      } else {
        setComposeErr(res.error || 'No emails could be delivered. Check SMTP settings and Mail Logs.');
      }
      if (actor && isAnyAdminRole(actor.role)) {
        await writeAuditLog({
          actorId: actor.uid,
          actorEmail: actor.email,
          actorRole: actor.role,
          action: mailType === 'admin_broadcast' ? 'SEND_BROADCAST_MAIL' : 'SEND_DIRECT_MAIL',
          targetType: 'mail',
          targetId: mailType,
          details: `Sent "${subject.trim()}" to ${res.sentCount}/${res.total} recipient(s)`,
        }).catch(() => {});
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-mail-logs'] });
    } catch (err) {
      setComposeErr(err instanceof Error ? err.message : 'Failed to send email.');
    } finally {
      setSendingMail(false);
    }
  };

  const applyPreset = (preset: (typeof SMTP_PRESETS)[number]) => {
    setHost(preset.host);
    setPort(preset.port);
    setSecure(preset.secure);
  };

  return (
    <AdminLayout
      title="Mail & SMTP Center"
      actions={
        <button
          type="button"
          onClick={() => {
            void queryClient.invalidateQueries({ queryKey: ['admin-smtp'] });
            void queryClient.invalidateQueries({ queryKey: ['admin-mail-logs'] });
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Top Summary Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">SMTP Status</div>
              <div
                className={`mt-1 text-sm font-display font-bold ${
                  smtpQ.isError
                    ? 'text-red-700 dark:text-red-400'
                    : smtp?.configured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {smtpQ.isLoading
                  ? 'Checking…'
                  : smtpQ.isError
                  ? 'API Error'
                  : smtp?.configured
                  ? `Active (${smtp.source === 'admin_panel' ? 'Admin' : 'Env'})`
                  : 'Not Configured'}
              </div>
              {smtpQ.isError && (
                <div className="text-[11px] text-red-600 dark:text-red-400 truncate max-w-[200px]">
                  Backend unreachable
                </div>
              )}
              {!smtpQ.isError && smtp?.host && (
                <div className="font-mono text-[11px] text-slate-500 truncate max-w-[200px]">
                  {smtp.host}:{smtp.port}
                </div>
              )}
            </div>
            <Server className="w-5 h-5 text-slate-400 shrink-0" />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Emails Sent</div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {sentTotal}
              </div>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Failed Deliveries</div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {failedTotal}
              </div>
            </div>
            <AlertCircle className={`w-5 h-5 shrink-0 ${failedTotal > 0 ? 'text-red-500' : 'text-slate-400'}`} />
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          {[
            { id: 'smtp' as const, label: 'SMTP Settings', Icon: Server },
            { id: 'compose' as const, label: 'Compose & Broadcast', Icon: Send },
            { id: 'logs' as const, label: `Mail Logs (${logs.length})`, Icon: Clock },
          ].map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: SMTP Configuration & Live Test */}
        {activeTab === 'smtp' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleSaveSmtp}
              className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5"
            >
              <div className="space-y-1">
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  Outgoing SMTP Server Configuration
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Used for user email verification links, support inquiry replies, and admin broadcast emails. Settings saved here override backend environment variables.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Quick Presets:
                </span>
                {SMTP_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {smtpQ.isError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                  Unable to load SMTP status from backend API:{' '}
                  {smtpQ.error instanceof Error ? smtpQ.error.message : 'Server error'}. Check your latest Vercel deployment and function logs.
                </div>
              )}
              {smtpMsg && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  {smtpMsg}
                </div>
              )}
              {smtpErr && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                  {smtpErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    SMTP Host
                  </label>
                  <input
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Port
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={port}
                    onChange={(e) => {
                      const nextPort = Number(e.target.value) || 587;
                      setPort(nextPort);
                      if (nextPort === 465) setSecure(true);
                      if (nextPort === 587) setSecure(false);
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={secure}
                  onChange={(e) => setSecure(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Use SSL/TLS immediately (enable for port 465, leave off for STARTTLS port 587)</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    SMTP Username
                  </label>
                  <input
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="you@gmail.com"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    SMTP Password / App Password
                  </label>
                  <input
                    type="password"
                    value={smtpPassword}
                    disabled={clearPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    placeholder={
                      smtp?.hasPassword
                        ? 'Saved on server (leave blank to keep)'
                        : 'Enter SMTP password / app key'
                    }
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm disabled:opacity-50"
                  />
                  {smtp?.hasPassword && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 mt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearPassword}
                        onChange={(e) => setClearPassword(e.target.checked)}
                        className="accent-red-600"
                      />
                      <span>Remove saved password</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    From Email
                  </label>
                  <input
                    type="email"
                    value={fromEmail}
                    onChange={(e) => setFromEmail(e.target.value)}
                    placeholder="no-reply@hackifypro.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    From Display Name
                  </label>
                  <input
                    value={fromName}
                    onChange={(e) => setFromName(e.target.value)}
                    placeholder="APQORA (HackifyPro)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500">
                  {smtp?.updatedAt
                    ? `Last updated by ${smtp.updatedBy || 'admin'} on ${formatDateTime(smtp.updatedAt)}`
                    : 'Passwords are never sent back to the browser.'}
                </span>
                <button
                  type="submit"
                  disabled={savingSmtp}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingSmtp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save SMTP Settings</span>
                </button>
              </div>
            </form>

            {/* Right Sidebar: Live Test & Hosting Note */}
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Mail className="w-4 h-4 text-emerald-600" />
                    <span>Test Delivery</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Verifies the live SMTP handshake and sends a real test email. Save your settings first.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Test Recipient Email
                  </label>
                  <input
                    type="email"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm"
                  />
                </div>
                {testMsg && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                    {testMsg}
                  </div>
                )}
                {testErr && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                    {testErr}
                  </div>
                )}
                <button
                  type="button"
                  disabled={testingSmtp}
                  onClick={handleTestSmtp}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-sm font-semibold text-slate-900 dark:text-white cursor-pointer"
                >
                  {testingSmtp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>Verify &amp; Send Test Email</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] p-5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Environment Variable Keys
                </h4>
                <p>
                  Configure these environment variables in your Vercel / Node backend settings so SMTP stays active permanently across restarts:
                </p>
                <div className="font-mono text-[11px] bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-0.5 text-slate-700 dark:text-slate-300">
                  <div>SMTP_HOST=smtp.gmail.com</div>
                  <div>SMTP_PORT=465</div>
                  <div>SMTP_SECURE=true</div>
                  <div>SMTP_USER=hackifypro@gmail.com</div>
                  <div>SMTP_PASS=your-16-char-app-password</div>
                  <div>SMTP_FROM=&quot;HackifyPro Alert&quot; &lt;hackifypro@gmail.com&gt;</div>
                </div>
                <p className="text-[11px] leading-relaxed">
                  For Gmail, use a 16-character Google App Password (with 2-Step Verification enabled), and keep <span className="font-mono">SMTP_SECURE=true</span> for port 465 (or <span className="font-mono">false</span> for port 587). On Vercel serverless, Admin UI edits are stored temporarily and env vars are recommended for permanent persistence.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Compose & Send Email (Single / All Users / Custom) */}
        {activeTab === 'compose' && (
          <form
            onSubmit={handleSendMail}
            className="max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5"
          >
            <div className="space-y-1">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Send Email from Admin Console
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Send branded APQORA / HackifyPro emails directly to a user, broadcast to all registered users, or message any custom email address.
              </p>
            </div>

            {!smtp?.configured && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                SMTP is not configured yet. Open the <strong>SMTP Settings</strong> tab first so emails can be delivered.
              </div>
            )}

            {composeMsg && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                {composeMsg}
              </div>
            )}
            {composeErr && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                {composeErr}
              </div>
            )}

            {/* Recipient mode selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'single' as const, label: 'Single User', Icon: UserIcon },
                { id: 'all' as const, label: `All Users (${users.length})`, Icon: Users },
                { id: 'custom' as const, label: 'Custom Email(s)', Icon: AtSign },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRecipientMode(id)}
                  className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    recipientMode === id
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {recipientMode === 'single' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Registered User
                </label>
                <select
                  value={selectedUserEmail}
                  onChange={(e) => setSelectedUserEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm"
                >
                  <option value="">Choose a user…</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.email}>
                      {u.fullName} ({u.email})
                    </option>
                  ))}
                </select>
                {users.length === 0 && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    No users loaded from Firestore yet. You can also use &ldquo;Custom Email(s)&rdquo;.
                  </p>
                )}
              </div>
            )}

            {recipientMode === 'all' && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                This message will be delivered individually to{' '}
                <strong>{computedRecipients.length}</strong> unique registered user email
                {computedRecipients.length === 1 ? '' : 's'} (up to 200 per batch).
              </div>
            )}

            {recipientMode === 'custom' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Recipient Email Address(es)
                </label>
                <input
                  value={customEmails}
                  onChange={(e) => setCustomEmails(e.target.value)}
                  placeholder="user1@example.com, user2@example.com"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Separate multiple addresses with commas. Detected: {computedRecipients.length}.
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Subject
              </label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Important update from APQORA (HackifyPro)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Message
              </label>
              <textarea
                rows={7}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your announcement, reply, or update here…"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-500">
                Recipients: <strong className="tabular-nums">{computedRecipients.length}</strong>
              </span>
              <button
                type="submit"
                disabled={sendingMail || computedRecipients.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {sendingMail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{recipientMode === 'all' ? 'Send Broadcast' : 'Send Email'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Sent & Failed Mail Logs */}
        {activeTab === 'logs' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search recipient, subject, or error…"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value as 'all' | 'sent' | 'failed')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm"
              >
                <option value="all">All Statuses</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Recipient</th>
                    <th className="py-3 px-4 font-semibold">Subject</th>
                    <th className="py-3 px-4 font-semibold">Type</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logsQ.isLoading ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center">
                        <Loader2 className="w-5 h-5 animate-spin inline text-slate-400" />
                      </td>
                    </tr>
                  ) : filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                        No email deliveries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-white text-xs">
                            {log.to}
                          </div>
                          <div className="text-[11px] text-slate-400">by {log.actorEmail}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200 max-w-xs truncate">
                            {log.subject}
                          </div>
                          {log.error && (
                            <div className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 max-w-xs truncate" title={log.error}>
                              {log.error}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap text-slate-600 dark:text-slate-400">
                          {MAIL_TYPE_LABELS[log.type] || log.type}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              log.status === 'sent'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {log.status === 'sent' ? 'Sent' : 'Failed'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {formatDateTime(log.sentAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};
