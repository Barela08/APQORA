import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { ApqoraLogo } from './ApqoraLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import { useAuth } from './AuthContext';

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/docs', label: 'Docs' },
  { to: '/contact', label: 'Contact' },
];

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, publicConfig } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1117] dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B1117]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Brand mark */}
          <Link to="/" className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-600 rounded">
            <ApqoraLogo variant="horizontal" size="md" />
          </Link>

          {/* Zone 2: Concise single-line nav links */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
            {NAV_LINKS.map((link) => {
              const active = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? '/dashboard' : '/login'}
              className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Sign In'}
            </Link>
            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117] px-4 py-4 space-y-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 text-sm font-medium rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {link.label}
              </Link>
            ))}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <Link
                to={user ? '/dashboard' : '/register'}
                onClick={() => setMobileOpen(false)}
                className="w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                {user ? 'Open Dashboard' : 'Create Account'}
              </Link>
              {!user && (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {publicConfig?.settings.maintenanceMode && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-4 py-2.5 text-center text-sm text-amber-900 dark:text-amber-200">
          {publicConfig.settings.maintenanceMessage}
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-2 space-y-4">
              <ApqoraLogo variant="horizontal" size="md" showTagline />
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
                Website-to-Android application builder with real Kotlin and Gradle project generation, origin-restricted native WebView security, permanent download links, and QR distribution.
              </p>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                APQORA is a product of <span className="text-emerald-700 dark:text-emerald-400 font-semibold">HackifyPro</span>.
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400 mb-3">
                Platform
              </h3>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><Link to="/features" className="hover:text-slate-900 dark:hover:text-white">Features</Link></li>
                <li><Link to="/how-it-works" className="hover:text-slate-900 dark:hover:text-white">How It Works</Link></li>
                <li><Link to="/pricing" className="hover:text-slate-900 dark:hover:text-white">Pricing</Link></li>
                <li><Link to="/brand" className="hover:text-slate-900 dark:hover:text-white">Brand Identity</Link></li>
                <li><Link to="/docs" className="hover:text-slate-900 dark:hover:text-white">Documentation</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400 mb-3">
                Company &amp; Legal
              </h3>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><Link to="/faq" className="hover:text-slate-900 dark:hover:text-white">FAQ</Link></li>
                <li><Link to="/contact" className="hover:text-slate-900 dark:hover:text-white">Contact</Link></li>
                <li><Link to="/privacy" className="hover:text-slate-900 dark:hover:text-white">Privacy Policy</Link></li>
                <li><Link to="/terms" className="hover:text-slate-900 dark:hover:text-white">Terms &amp; Conditions</Link></li>
                <li><Link to="/admin" className="hover:text-slate-900 dark:hover:text-white">Admin Console</Link></li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              © {new Date().getFullYear()} HackifyPro · APQORA. All rights reserved.
            </p>
            <ThemeSwitcher />
          </div>
        </div>
      </footer>
    </div>
  );
};
