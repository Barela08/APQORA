import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Lock, QrCode, ShieldCheck, Smartphone, Wrench } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { ApqoraAppIcon } from '../../components/ApqoraLogo';
import { useAuth } from '../../components/AuthContext';

export const HomePage: React.FC = () => {
  const { user, publicConfig } = useAuth();
  const navigate = useNavigate();
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (trimmed) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setUrlError('Use an https:// or http:// website address.');
          return;
        }
      } catch {
        setUrlError('Enter a full URL such as https://example.com');
        return;
      }
    }
    setUrlError('');
    const query = trimmed ? `?url=${encodeURIComponent(trimmed)}` : '';
    navigate(user ? `/dashboard/create${query}` : `/register${query}`);
  };

  return (
    <PublicLayout>
      {/* Hero section */}
      <section className="bg-white dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
              A product of HackifyPro · Android WebView Build Platform
            </p>
            <h1 className="text-balance font-display font-extrabold tracking-tight text-slate-900 dark:text-white text-[clamp(2.25rem,4.5vw,3.75rem)] leading-[1.08]">
              Turn Any Website Into an Android App.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              APQORA analyzes your live HTTPS website, configures only the native Android permissions you choose, and generates genuine Kotlin and Gradle Android projects ready for signed APK compilation, permanent download links, and QR code distribution.
            </p>

            <form onSubmit={handleStart} className="pt-2 max-w-xl">
              <label htmlFor="hero-url" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Website URL to package
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="hero-url"
                  type="url"
                  inputMode="url"
                  placeholder="https://yourdomain.com"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError('');
                  }}
                  className="w-full sm:flex-1 h-12 min-h-[48px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  className="h-12 px-6 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <span>Build Android App</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              {urlError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{urlError}</p>
              )}
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Original website stays completely unchanged · HTTPS validation · Real SHA-256 verified artifacts
              </p>
            </form>
          </div>

          {/* Right column: Authentic architecture pipeline blueprint card */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-6 sm:p-8 h-full flex flex-col justify-between">
              <div className="flex items-center gap-3 pb-6 border-b border-slate-200 dark:border-slate-800">
                <ApqoraAppIcon className="w-11 h-11 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display font-bold text-slate-900 dark:text-white text-sm">
                    APQORA Build Pipeline
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Kotlin · Android SDK 34 · Gradle 8
                  </div>
                </div>
              </div>

              <ol className="my-6 space-y-4">
                {[
                  { num: '01', title: 'Live URL & SSL Analysis', desc: 'Checks redirects, HTTPS status, metadata, and favicon with SSRF protection.' },
                  { num: '02', title: 'Permissions & WebView Config', desc: 'Declares only explicitly selected runtime permissions and trusted origins.' },
                  { num: '03', title: 'Kotlin & Gradle Generation', desc: 'Outputs MainActivity.kt, origin-restricted bridge, manifest, and offline screen.' },
                  { num: '04', title: 'Artifact, Checksum & QR', desc: 'Assigns one permanent download endpoint with SHA-256 hash and scannable QR.' },
                ].map((step) => (
                  <li key={step.num} className="flex items-start gap-3.5">
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-0.5 tabular-nums">
                      {step.num}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">{step.title}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">{step.desc}</div>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Zero mock APKs</span>
                <span aria-hidden="true">·</span>
                <span>Fail-closed SSL</span>
                <span aria-hidden="true">·</span>
                <span>HackifyPro</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities asymmetric grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            Built for real Android packaging, not fake wrappers
          </h2>
          <p className="mt-3 text-slate-600 dark:text-slate-400 leading-relaxed">
            Every toggle in APQORA maps directly to real AndroidManifest entries, Kotlin WebView handlers, and Gradle build configuration.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7">
            <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mb-4" />
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              Origin-restricted WebView security
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              Generated apps fail closed on invalid SSL certificates, disable cleartext HTTP traffic and file-scheme access, block mixed content, and restrict native JavaScript bridge calls strictly to your allowlisted HTTPS origins.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600 shrink-0" /><span>Custom WebViewClient &amp; SSL cancellation</span></div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600 shrink-0" /><span>Android DownloadManager file downloads</span></div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600 shrink-0" /><span>On-demand runtime camera, mic &amp; GPS</span></div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600 shrink-0" /><span>Bundled offline fallback screen</span></div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7">
            <QrCode className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mb-4" />
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              Permanent link &amp; QR code
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Every build gets one immutable artifact path, one stable download URL, a real scannable PNG QR code, SHA-256 verification checksum, and live download tracking.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7">
            <Wrench className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mb-4" />
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              Honest build worker reporting
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              APQORA probes the server for Java, Gradle, Android SDK, and release keystore credentials. If a worker is not attached, it never fabricates an APK—instead it delivers the complete Kotlin/Gradle project ZIP with a ready GitHub Actions workflow.
            </p>
          </div>

          <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7">
            <Lock className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mb-4" />
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              Server-side plan enforcement &amp; admin console
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              Manage plans, pricing, feature flags, quotas, user status, build queue, payment reviews, contact inquiries, and platform settings from a dedicated administrator console backed by audit logs.
            </p>
            <div className="mt-5 flex flex-wrap gap-4 text-sm">
              <Link to="/pricing" className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                View subscription plans →
              </Link>
              <Link to="/docs" className="font-medium text-slate-700 dark:text-slate-300 hover:underline">
                Read technical documentation →
              </Link>
              <Link to="/brand" className="font-medium text-slate-700 dark:text-slate-300 hover:underline">
                Inspect APQORA brand identity →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Plans preview */}
      {publicConfig && publicConfig.plans.length > 0 && (
        <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
                  Transparent plans
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  All quotas and capabilities are enforced server-side and configurable from the APQORA Admin Panel.
                </p>
              </div>
              <Link
                to="/pricing"
                className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                Full comparison →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {publicConfig.plans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col justify-between"
                >
                  <div>
                    <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                      {plan.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 min-h-[32px]">
                      {plan.tagline}
                    </p>
                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                        ${plan.priceMonthlyUsd}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">/ month</span>
                    </div>
                    <div className="mt-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {plan.maxApps} apps · {plan.maxBuildsPerMonth} builds/mo
                    </div>
                    <ul className="mt-5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      {plan.highlights.map((h) => (
                        <li key={h} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    to={user ? '/dashboard/billing' : '/register'}
                    className="mt-6 w-full inline-flex items-center justify-center px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {plan.priceMonthlyUsd === 0 ? 'Start Free' : `Select ${plan.name}`}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Closing CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-slate-900 px-6 sm:px-10 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2.5">
              <Smartphone className="w-6 h-6 text-emerald-400" />
              <span>Ready to package your website?</span>
            </h2>
            <p className="text-sm text-slate-300 max-w-xl">
              Create your account, analyze your HTTPS website, configure Android permissions, and download a real Kotlin/Gradle project in minutes. Product of HackifyPro.
            </p>
          </div>
          <Link
            to={user ? '/dashboard/create' : '/register'}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
};
