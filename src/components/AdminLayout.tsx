import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Smartphone,
  Hammer,
  Server,
  Download,
  Mail,
  MessageSquare,
  ShieldCheck,
  Settings,
  FileText,
  ArrowLeft,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { ApqoraLogo } from './ApqoraLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import { useAuth } from './AuthContext';
import { canPerformAdminAction, formatRoleLabel } from '../lib/validation';

interface NavItem {
  to: string;
  label: string;
  Icon: React.FC<{ className?: string }>;
  exact?: boolean;
  superAdminOnly?: boolean;
  hideForSupport?: boolean;
}

const ADMIN_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Overview', Icon: LayoutDashboard, exact: true },
  { to: '/admin/users', label: 'Users', Icon: Users },
  { to: '/admin/apps', label: 'Applications', Icon: Smartphone },
  { to: '/admin/builds', label: 'Builds & Queue', Icon: Hammer },
  { to: '/admin/workers', label: 'Workers & Health', Icon: Server },
  { to: '/admin/downloads', label: 'Downloads', Icon: Download },
  { to: '/admin/mail', label: 'Mail & SMTP', Icon: Mail, hideForSupport: true },
  { to: '/admin/inquiries', label: 'Support Inquiries', Icon: MessageSquare },
  { to: '/admin/roles', label: 'Admin Roles', Icon: ShieldCheck, superAdminOnly: true },
  { to: '/admin/settings', label: 'Platform Settings', Icon: Settings, hideForSupport: true },
  { to: '/admin/audit-logs', label: 'Audit Logs', Icon: FileText },
];

export const AdminLayout: React.FC<{
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, actions, children }) => {
  const { user, logout, settings } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleItems = ADMIN_ITEMS.filter((item) => {
    if (item.superAdminOnly && !canPerformAdminAction(user?.role, 'manage_roles')) return false;
    if (item.hideForSupport && !canPerformAdminAction(user?.role, 'manage_settings')) return false;
    return true;
  });

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <Link to="/admin" className="whitespace-nowrap shrink-0">
          <ApqoraLogo variant="horizontal" size="sm" />
        </Link>
        <button
          type="button"
          aria-label="Close admin sidebar"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 pt-3 pb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Admin Console
        </span>
        {user && (
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            {formatRoleLabel(user.role)}
          </span>
        )}
      </div>

      <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
        {visibleItems.map(({ to, label, Icon, exact }) => {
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

        <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
          <Link
            to="/dashboard"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>User Dashboard</span>
          </Link>
        </div>
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <div className="text-xs">
          <div className="font-semibold text-slate-900 dark:text-white truncate">{user?.fullName}</div>
          <div className="text-slate-500 dark:text-slate-400 truncate">{user?.email}</div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <ThemeSwitcher compact />
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          {settings.platformName} · Product of {settings.companyName}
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
              aria-label="Open admin menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">Admin Console</div>
              <h1 className="text-base sm:text-lg font-display font-bold tracking-tight truncate">{title}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">{actions}</div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
