import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ThemeProvider } from './components/ThemeProvider';
import { AuthProvider, useAuth } from './components/AuthContext';
import { HomePage } from './pages/public/HomePage';
import {
  BrandIdentityPage,
  ContactPage,
  DocsPage,
  FaqPage,
  FeaturesPage,
  HowItWorksPage,
  PrivacyPage,
  TermsPage,
} from './pages/public/PublicPages';
import { ForgotPasswordPage, LoginPage, RegisterPage, VerifyEmailPage } from './pages/auth/AuthPages';
import { PublicDownloadPage } from './pages/public/PublicDownloadPage';
import { OverviewPage } from './pages/dashboard/OverviewPage';
import { CreateAppWizard } from './pages/dashboard/CreateAppWizard';
import { AppDetailsPage, MyAppsPage } from './pages/dashboard/AppsPages';
import { BuildDetailPage, BuildHistoryPage } from './pages/dashboard/BuildsPages';
import { DownloadsPage, QrDownloadPage } from './pages/dashboard/DownloadsAndQrPage';
import {
  NotificationsPage,
  SettingsPage,
  SupportPage,
} from './pages/dashboard/AccountPages';
import {
  AdminAccessGate,
  AdminAppsPage,
  AdminAuditLogsPage,
  AdminBuildsPage,
  AdminDownloadsPage,
  AdminInquiriesPage,
  AdminLoginPage,
  AdminOverviewPage,
  AdminRolesPage,
  AdminSettingsPage,
  AdminUsersPage,
  AdminWorkersPage,
} from './pages/admin/AdminPages';
import { AdminMailPage } from './pages/admin/AdminMailPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, firebaseUser, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1117]">
        <div className="inline-flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Checking session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }

  if (!user.emailVerified && !firebaseUser?.emailVerified) {
    return (
      <Navigate
        to={`/verify-email?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }
  return <>{children}</>;
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public website (no pricing or subscription routes) */}
            <Route path="/" element={<HomePage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/docs" element={<DocsPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/support" element={<ContactPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/brand" element={<BrandIdentityPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/download/:token" element={<PublicDownloadPage />} />

            {/* Authentication */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ForgotPasswordPage />} />

            {/* Authenticated User Dashboard */}
            <Route path="/dashboard" element={<ProtectedRoute><OverviewPage /></ProtectedRoute>} />
            <Route path="/dashboard/create" element={<ProtectedRoute><CreateAppWizard /></ProtectedRoute>} />
            <Route path="/dashboard/apps" element={<ProtectedRoute><MyAppsPage /></ProtectedRoute>} />
            <Route path="/dashboard/apps/:id" element={<ProtectedRoute><AppDetailsPage /></ProtectedRoute>} />
            <Route path="/dashboard/builds" element={<ProtectedRoute><BuildHistoryPage /></ProtectedRoute>} />
            <Route path="/dashboard/builds/:id" element={<ProtectedRoute><BuildDetailPage /></ProtectedRoute>} />
            <Route path="/dashboard/downloads" element={<ProtectedRoute><DownloadsPage /></ProtectedRoute>} />
            <Route path="/dashboard/qr" element={<ProtectedRoute><QrDownloadPage /></ProtectedRoute>} />
            <Route path="/dashboard/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
            <Route path="/dashboard/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
            <Route path="/dashboard/support" element={<ProtectedRoute><SupportPage /></ProtectedRoute>} />

            {/* Role-Based Administrator Console (dedicated login at /admin and /admin/login) */}
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminAccessGate><AdminOverviewPage /></AdminAccessGate>} />
            <Route path="/admin/users" element={<AdminAccessGate><AdminUsersPage /></AdminAccessGate>} />
            <Route path="/admin/apps" element={<AdminAccessGate><AdminAppsPage /></AdminAccessGate>} />
            <Route path="/admin/builds" element={<AdminAccessGate><AdminBuildsPage /></AdminAccessGate>} />
            <Route path="/admin/workers" element={<AdminAccessGate><AdminWorkersPage /></AdminAccessGate>} />
            <Route path="/admin/downloads" element={<AdminAccessGate><AdminDownloadsPage /></AdminAccessGate>} />
            <Route path="/admin/mail" element={<AdminAccessGate><AdminMailPage /></AdminAccessGate>} />
            <Route path="/admin/inquiries" element={<AdminAccessGate><AdminInquiriesPage /></AdminAccessGate>} />
            <Route path="/admin/roles" element={<AdminAccessGate requireSuperAdmin><AdminRolesPage /></AdminAccessGate>} />
            <Route path="/admin/settings" element={<AdminAccessGate><AdminSettingsPage /></AdminAccessGate>} />
            <Route path="/admin/audit-logs" element={<AdminAccessGate><AdminAuditLogsPage /></AdminAccessGate>} />

            {/* Graceful redirects for removed routes */}
            <Route path="/pricing" element={<Navigate to="/features" replace />} />
            <Route path="/dashboard/billing" element={<Navigate to="/dashboard/settings" replace />} />
            <Route path="/dashboard/usage" element={<Navigate to="/dashboard" replace />} />
            <Route path="/admin/plans" element={<Navigate to="/admin/settings" replace />} />
            <Route path="/admin/payments" element={<Navigate to="/admin" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
