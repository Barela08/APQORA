import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  PlusCircle,
  Smartphone,
  Hammer,
  Download,
  QrCode,
  Bell,
  Settings,
  HelpCircle,
  Shield,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { ApqoraLogo } from './ApqoraLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import { useAuth } from './AuthContext';
import { formatRoleLabel, isAnyAdminRole } from '../lib/validation';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Overview', Icon: LayoutDashboard, exact: true },
  { to: '/dashboard/create', label: 'Create New App', Icon: PlusCircle },
  { to: '/dashboard/apps', label: 'My Applications', Icon: Smartphone },
  { to: '/dashboard/builds', label: 'Build History', Icon: Hammer },
  { to: '/dashboard/downloads', label: 'APK Downloads', Icon: Download },
  { to: '/dashboard/qr', label: 'QR Code Downloads', Icon: QrCode },
  { to: '/dashboard/notifications', label: 'Notifications', Icon: Bell },
  { to: '/dashboard/settings', label: 'Account Settings', Icon: Settings },
  { to: '/dashboard/support', label: 'Help & Support', Icon: HelpCircle },
];

export const DashboardLayout: React.FC<{
  title: string;
  breadcrumb?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, breadcrumb, actions, children }) => {
  const { user, logout, settings, sendVerificationEmail, refreshVerificationStatus } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState('');

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <Link to="/" className="whitespace-nowrap shrink-0">
          <ApqoraLogo variant="horizontal" size="sm" />
        </Link>
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Dashboard navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {SIDEBAR_ITEMS.map(({ to, label, Icon, exact }) => {
          const active = exact
            ? location.pathname === to
            : location.pathname === to || location.pathname.startsWith(`${to}/`);
          return (
            <Link
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </Link>
          );
        })}

        {isAnyAdminRole(user?.role) && (
          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
            <Link
              to="/admin"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Shield className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Admin Console</span>
            </Link>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <div className="text-xs">
          <div className="font-semibold text-slate-900 dark:text-white truncate">{user?.fullName}</div>
          <div className="text-slate-500 dark:text-slate-400 truncate">
            {user ? formatRoleLabel(user.role) : ''} · {user?.email}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <ThemeSwitcher compact />
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Product of {settings.companyName}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      <aside className="hidden lg:block w-60 shrink-0 bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {navContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-64 max-w-[85vw] bg-white dark:bg-[#0F172A] h-full border-r border-slate-200 dark:border-slate-800 z-10">
            {navContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#0B1117]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open dashboard menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {breadcrumb && (
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {breadcrumb}
                </div>
              )}
              <h1 className="text-base sm:text-lg font-display font-bold tracking-tight truncate">
                {title}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">{actions}</div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-6xl w-full mx-auto">
          {user && !user.emailVerified && (
            <div className="mb-5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div>
                <span className="font-semibold">Verify your email address:</span>{' '}
                <span>{user.email} is not verified yet.</span>
                {verifyMsg && <span className="ml-2 font-medium text-emerald-700 dark:text-emerald-400">{verifyMsg}</span>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await sendVerificationEmail();
                      setVerifyMsg('Verification email sent.');
                    } catch (e) {
                      setVerifyMsg(e instanceof Error ? e.message : 'Unable to send email.');
                    }
                  }}
                  className="px-3 py-1.5 rounded-md border border-amber-400 dark:border-amber-700 font-medium cursor-pointer"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await refreshVerificationStatus();
                    setVerifyMsg(ok ? 'Email verified!' : 'Still pending verification.');
                  }}
                  className="px-3 py-1.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer"
                >
                  I&apos;ve Verified
                </button>
              </div>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
};
