import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Globe,
  ShieldCheck,
  QrCode,
  Layers,
  Smartphone,
  Wrench,
  Bell,
  Camera,
  Share2,
} from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { ApqoraLogo } from '../../components/ApqoraLogo';
import { useAuth } from '../../components/AuthContext';

export const HomePage: React.FC = () => {
  const { user, settings } = useAuth();

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117] overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
                A Product of {settings.companyName}
              </p>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-display font-extrabold tracking-tight leading-[1.08] text-slate-900 dark:text-white">
                Turn Any Website Into an Android App.
              </h1>
              <p className="text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                Package your existing website inside a native Android Kotlin WebView without redesigning it. Configure permissions, icons, splash screens, deep links, and receive permanent download links with scannable QR codes.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to={user ? '/dashboard/create' : '/register'}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors"
                >
                  <span>{user ? 'Create Android App' : 'Get Started'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/how-it-works"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  See How It Works
                </Link>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                No subscription tiers or paywalls. All permissions and native WebView options are available out of the box.
              </p>
            </div>

            {/* Clean Architectural Pipeline Visual (not a cliché phone mockup) */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-6 sm:p-8 space-y-5">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                  <ApqoraLogo variant="horizontal" size="sm" />
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Kotlin · Gradle
                  </span>
                </div>

                <div className="space-y-4">
                  {[
                    {
                      step: '01',
                      title: 'Analyze Live URL',
                      detail: 'Checks HTTPS, redirects, metadata, and SSRF safety.',
                      Icon: Globe,
                    },
                    {
                      step: '02',
                      title: 'Configure Native Shell',
                      detail: 'Icons, splash screen, permissions, sharing & deep links.',
                      Icon: Layers,
                    },
                    {
                      step: '03',
                      title: 'Compile & Sign APK',
                      detail: 'Builds and validates a genuine signed Android APK via SDK worker.',
                      Icon: Wrench,
                    },
                    {
                      step: '04',
                      title: 'Public Download & QR',
                      detail: 'One permanent /download link (no login) and matching QR PNG.',
                      Icon: QrCode,
                    },
                  ].map(({ step, title, detail, Icon }) => (
                    <div key={step} className="flex items-start gap-3.5">
                      <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-0.5 tabular-nums w-5 shrink-0">
                        {step}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                          <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span>{title}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Matrix */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Native Android integration without touching your site
          </h2>
          <p className="mt-3 text-slate-600 dark:text-slate-400 leading-relaxed">
            Every APQORA configuration exports clean, inspectable Kotlin and AndroidManifest.xml rules tuned for your original website.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
          {[
            {
              Icon: Smartphone,
              title: 'Origin-Locked WebView',
              body: 'Restricts navigation and the native JavaScript bridge exclusively to your verified website origin while opening external links safely.',
            },
            {
              Icon: Camera,
              title: 'Camera, Mic & Location',
              body: 'Runtime Android permission flows wired for WebRTC video, audio uploads, QR scanners, and geolocation APIs.',
            },
            {
              Icon: Share2,
              title: 'Files, Downloads & Sharing',
              body: 'Full <input type="file"> picker support, DownloadManager integration, pull-to-refresh, and native Android share sheet.',
            },
            {
              Icon: Bell,
              title: 'Push Notifications & Deep Links',
              body: 'Custom URI schemes, App Link host verification, and Firebase Cloud Messaging readiness when google-services.json is configured.',
            },
            {
              Icon: QrCode,
              title: 'Public Links & QR Codes',
              body: 'Every signed APK receives one permanent, no-login /download link and downloadable QR PNG with SHA-256 checksum verification.',
            },
            {
              Icon: ShieldCheck,
              title: 'Honest Build Pipeline',
              body: 'Never ships fake APKs or renamed ZIPs. Validates every APK signature before marking success and clearly reports worker status.',
            },
          ].map(({ Icon, title, body }) => (
            <div key={title} className="space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-5">
              <Icon className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Brand System Highlight */}
      <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <h2 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              Engineered by {settings.companyName}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              APQORA ships with complete Firebase Authentication (Google Sign-In &amp; Email/Password), role-based administration, audit logging, and an updated geometric brand identity available for download.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/brand"
              className="px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              View Brand Identity
            </Link>
            <Link
              to={user ? '/dashboard' : '/register'}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
            >
              {user ? 'Open Dashboard' : 'Create Account'}
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
