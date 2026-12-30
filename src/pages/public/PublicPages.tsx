import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp, Shield, Terminal, Layers, Globe } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { ApqoraLogo } from '../../components/ApqoraLogo';
import { useAuth } from '../../components/AuthContext';
import { PERMISSION_CATALOG } from '../../lib/types';

export const FeaturesPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-14">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-2">APQORA by HackifyPro</p>
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Platform features
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400 leading-relaxed">
          Every configuration option directly generates native Kotlin code, AndroidManifest permissions, resource XML, and Gradle build metadata.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { Icon: Globe, title: 'Live Website Analysis', desc: 'Checks HTTP status, HTTPS validity, redirect chains (up to 5 hops), title, meta description, theme color, and favicon with strict private-IP protection.' },
          { Icon: Shield, title: 'Fail-Closed WebView Security', desc: 'Cancels invalid SSL certificates, blocks cleartext HTTP traffic, enforces mixed-content restrictions, and limits the JavaScript bridge strictly to your allowed origins.' },
          { Icon: Layers, title: 'Real Android Project Output', desc: 'Generates Kotlin MainActivity, ApqoraBridge, ApqoraMessagingService (optional FCM), network_security_config.xml, file_paths.xml, offline.html, and Gradle Kotlin DSL scripts.' },
          { Icon: Terminal, title: 'CI-Ready Signing Workflow', desc: 'Bundles .github/workflows/build-apk.yml inside every generated archive so you can compile and sign release APKs cleanly on GitHub Actions or any Linux Android SDK worker.' },
        ].map(({ Icon, title, desc }) => (
          <div key={title} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6">
            <Icon className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mb-3" />
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">{title}</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Supported Android permissions</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-semibold">Permission</th>
                <th className="py-3 px-4 font-semibold">Android Constant</th>
                <th className="py-3 px-4 font-semibold">Prompt Type</th>
                <th className="py-3 px-4 font-semibold">Minimum Plan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {PERMISSION_CATALOG.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                    <div>{p.label}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-normal">{p.description}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">{p.androidPermission}</td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                    {p.requiresRuntime ? 'Runtime on use' : 'Install-time'}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">{p.minPlan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </PublicLayout>
);

export const HowItWorksPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div className="max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          How APQORA works
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">
          From live website URL to verified Android project archive, permanent download link, and signed APK compilation.
        </p>
      </div>
      <ol className="space-y-4">
        {[
          { step: '01', title: 'Analyze your existing website', body: 'Enter your HTTPS URL. APQORA verifies reachability, redirects, SSL protocol, metadata, and favicon without modifying a single byte of your website.' },
          { step: '02', title: 'Configure identity & branding', body: 'Set application name, reverse-domain package ID, semantic version name, integer version code, orientation, status/navigation bar colors, splash screen background, and optional PNG app icon.' },
          { step: '03', title: 'Select explicit permissions', body: 'Enable only the Android permissions your website genuinely uses—Camera, Microphone, Location, Notifications, File Access, Media, or Haptic Feedback. Runtime permissions prompt only when invoked.' },
          { step: '04', title: 'Configure native WebView behavior', body: 'Set external link handling, back button behavior, file upload/download support, Android share sheet, pull-to-refresh, deep link schemes, offline screen copy, and allowed origin allowlists.' },
          { step: '05', title: 'Generate, verify & distribute', body: 'APQORA produces a real Kotlin/Gradle project ZIP with SHA-256 checksum, permanent download endpoint, and scannable QR code. When connected to a Linux Android SDK + Keystore build worker (or via the included GitHub Actions workflow), it compiles and signs the release APK.' },
        ].map((item) => (
          <li key={item.step} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex gap-5">
            <span className="font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
              {item.step}
            </span>
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">{item.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="pt-4">
        <Link to="/register" className="inline-flex items-center px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold">
          Create your account
        </Link>
      </div>
    </div>
  </PublicLayout>
);

export const PricingPage: React.FC = () => {
  const { publicConfig, user } = useAuth();
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const plans = publicConfig?.plans || [];

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              Pricing &amp; plans
            </h1>
            <p className="mt-3 text-slate-600 dark:text-slate-400">
              Plans, limits, and feature entitlements are strictly enforced on the server and editable live inside the APQORA Admin Panel.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 self-start">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                cycle === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle('yearly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                cycle === 'yearly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Yearly
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {plans.map((plan) => {
            const price = cycle === 'yearly' ? plan.priceYearlyUsd : plan.priceMonthlyUsd;
            return (
              <div
                key={plan.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col justify-between"
              >
                <div>
                  <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">{plan.name}</h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 min-h-[32px]">{plan.tagline}</p>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-4xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                      ${price}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      / {cycle === 'yearly' ? 'year' : 'month'}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {plan.maxApps} apps · {plan.maxBuildsPerMonth} builds/mo
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                    {plan.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to={user ? '/dashboard/billing' : '/register'}
                  className="mt-8 w-full inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors"
                >
                  {price === 0 ? 'Get Started Free' : `Choose ${plan.name}`}
                </Link>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Note: Paid upgrades remain in pending verification status until a configured payment provider confirms settlement or an administrator verifies your invoice reference. APQORA never simulates paid subscriptions.
        </p>
      </div>
    </PublicLayout>
  );
};

export const DocsPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div>
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Documentation
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">
          Architecture overview, Android SDK worker setup, signing configuration, and security safeguards for APQORA (a product of HackifyPro).
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">1. Dedicated Android SDK build worker</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Android Gradle builds require OpenJDK 17, Gradle 8.7+, and Android SDK Build-Tools 34. Because standard serverless environments do not ship these binaries, APQORA honestly probes the host and generates a complete Kotlin/Gradle project ZIP when no Android SDK worker is attached.
        </p>
        <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`# Generate release signing keystore on a secure worker host
keytool -genkey -v -keystore apqora-release.jks \\
  -keyalg RSA -keysize 2048 -validity 10000 -alias apqora

# Export server-only environment variables
ANDROID_SDK_ROOT=/opt/android-sdk
APQORA_KEYSTORE_PATH=/etc/apqora/apqora-release.jks
APQORA_KEYSTORE_PASSWORD=your_keystore_password
APQORA_KEY_ALIAS=apqora
APQORA_KEY_PASSWORD=your_key_password

# Compile inside any extracted APQORA project ZIP
gradle assembleRelease`}
        </pre>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">2. Origin-restricted JavaScript bridge</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Web pages running on an explicitly allowlisted origin can invoke supported native Android features exposed under <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">window.ApqoraNative</code>:
        </p>
        <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// Trigger native Android share sheet (when enabled)
window.ApqoraNative?.shareText("Check this out", "Shared from app", window.location.href);

// Trigger bounded haptic vibration 10ms–400ms (when VIBRATE permission enabled)
window.ApqoraNative?.vibrate(40);`}
        </pre>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">3. Push notifications (FCM)</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Browser web-push notifications do not automatically become native Android push notifications. To enable real FCM delivery, select the Push Notifications permission in the wizard, supply your project&apos;s <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">google-services.json</code> inside <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">app/</code> before compiling, and configure <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">FCM_SERVER_KEY</code> on your backend sender.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">4. GitHub Actions compilation</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Every generated project ZIP includes <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">.github/workflows/build-apk.yml</code> so teams can build signed APKs automatically on Ubuntu runners without maintaining local build servers.
        </p>
      </section>
    </div>
  </PublicLayout>
);

export const FaqPage: React.FC = () => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const faqs = [
    { q: 'Does APQORA modify or redesign my existing website?', a: 'No. Your original website remains hosted and untouched on your own infrastructure. The generated Android app loads your HTTPS URL inside a native WebView with optional Android capabilities.' },
    { q: 'Why does my build show "Source Ready (Worker Required)" instead of a compiled APK?', a: 'This environment does not have OpenJDK, Gradle, Android SDK, or a release signing keystore installed. Rather than generating a fake APK binary, APQORA generates a genuine, compilable Kotlin/Gradle Android Studio project ZIP with SHA-256 verification and a ready GitHub Actions workflow.' },
    { q: 'Are download links and QR codes permanent?', a: 'Yes. Each build receives one immutable artifact file, one permanent /api/downloads/:token endpoint, and one QR code pointing directly to that URL. Rebuilding a new version creates a separate artifact without overwriting older builds.' },
    { q: 'Who owns APQORA?', a: 'APQORA is a product of HackifyPro.' },
    { q: 'Are paid subscriptions simulated?', a: 'No. When no payment provider secret is configured, plan upgrade requests are saved as pending_verification until settled by a configured payment provider or approved with a verified invoice reference by an administrator.' },
  ];

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Frequently asked questions
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Straightforward answers about APQORA builds, security, and subscriptions.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          {faqs.map((item, idx) => {
            const expanded = openIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenIdx(expanded ? null : idx)}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{item.q}</span>
                  {expanded ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>
                {expanded && (
                  <p className="px-6 pb-5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </PublicLayout>
  );
};

export const ContactPage: React.FC = () => {
  const { apiFetch, publicConfig } = useAuth();
  const [form, setForm] = useState({ fullName: '', email: '', company: '', topic: 'General Support', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentId, setSentId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ id: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setSentId(res.id);
      setForm({ fullName: '', email: '', company: '', topic: 'General Support', message: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Contact HackifyPro
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Reach the APQORA engineering and sales team ({publicConfig?.settings.supportEmail || 'support@hackifypro.com'}).
          </p>
        </div>

        {sentId ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-6 space-y-2">
            <h2 className="font-display font-bold text-emerald-900 dark:text-emerald-200">Inquiry received</h2>
            <p className="text-sm text-emerald-800 dark:text-emerald-300">
              Your message was saved (reference <span className="font-mono">{sentId}</span>) and is visible to administrators in the APQORA Admin Console.
            </p>
            <button
              type="button"
              onClick={() => setSentId(null)}
              className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
            >
              Send another inquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-8 space-y-5">
            {error && <div className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-4 py-3">{error}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="c-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Full name</label>
                <input id="c-name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
              </div>
              <div>
                <label htmlFor="c-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Email address</label>
                <input id="c-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="c-company" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Company (optional)</label>
                <input id="c-company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
              </div>
              <div>
                <label htmlFor="c-topic" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Topic</label>
                <select id="c-topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                  <option>General Support</option>
                  <option>Enterprise / Dedicated Worker</option>
                  <option>Billing &amp; Plan Upgrade</option>
                  <option>Security Report</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="c-msg" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Message</label>
              <textarea id="c-msg" required rows={5} minLength={10} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
            </div>
            <button type="submit" disabled={submitting} className="px-6 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer">
              {submitting ? 'Sending…' : 'Submit Inquiry'}
            </button>
          </form>
        )}
      </div>
    </PublicLayout>
  );
};

export const BrandIdentityPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-2">Brand Identity System · HackifyPro</p>
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          APQORA Logo Identity
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">
          Flat geometric monogram inspired by the letter A and web-to-mobile transformation. Palette pairs deep charcoal (#0F172A), rich emerald (#059669), and a restrained cyan accent (#06B6D4).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 flex flex-col justify-between min-h-[190px]">
          <div className="text-xs text-slate-500 dark:text-slate-400">01. Primary Horizontal Logo</div>
          <div className="py-4">
            <ApqoraLogo variant="horizontal" size="lg" showTagline />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 flex flex-col justify-between min-h-[190px]">
          <div className="text-xs text-slate-500 dark:text-slate-400">02. Standalone Brand Symbol</div>
          <div className="py-4 flex justify-center">
            <ApqoraLogo variant="symbol" size="xl" />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 flex flex-col justify-between min-h-[190px]">
          <div className="text-xs text-slate-500 dark:text-slate-400">03. Square App Icon</div>
          <div className="py-4 flex justify-center">
            <ApqoraLogo variant="icon" size="xl" />
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-8 flex flex-col justify-between min-h-[170px]">
          <div className="text-xs text-slate-400">04. Dark Background Version</div>
          <div className="py-4">
            <ApqoraLogo variant="mono-light" size="lg" />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-8 flex flex-col justify-between min-h-[170px]">
          <div className="text-xs text-slate-500">05. Light Background Version</div>
          <div className="py-4">
            <ApqoraLogo variant="mono-dark" size="lg" />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-8 flex flex-col justify-between min-h-[170px]">
          <div className="text-xs text-slate-500 dark:text-slate-400">06. Color Palette Tokens</div>
          <div className="grid grid-cols-3 gap-2 pt-3">
            <div><div className="h-9 rounded bg-[#0F172A]" /><div className="mt-1 font-mono text-[10px]">#0F172A</div></div>
            <div><div className="h-9 rounded bg-[#059669]" /><div className="mt-1 font-mono text-[10px]">#059669</div></div>
            <div><div className="h-9 rounded bg-[#06B6D4]" /><div className="mt-1 font-mono text-[10px]">#06B6D4</div></div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">Brand Identity Reference Sheet</h2>
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white">
          <img
            src="/assets/aistudio/WhatsApp_Image_2026-12-30_at_2.03.17_PM_7b5ac48c.jpeg"
            alt="APQORA Brand Identity System reference sheet"
            referrerPolicy="no-referrer"
            className="w-full h-auto object-contain"
          />
        </div>
      </div>
    </div>
  </PublicLayout>
);

export const PrivacyPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
      <h1 className="text-3xl font-display font-bold text-slate-900 dark:text-white">Privacy Policy</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        APQORA is a product of HackifyPro. We collect only the account details, website URLs, and Android application settings necessary to generate your requested project archives, enforce subscription limits, and maintain permanent download endpoints.
      </p>
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        Passwords are hashed with per-user random salts using scrypt. Session bearer tokens remain in browser memory and are not stored in third-party ad trackers. Users may request account deletion from Account Settings at any time.
      </p>
    </div>
  </PublicLayout>
);

export const TermsPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
      <h1 className="text-3xl font-display font-bold text-slate-900 dark:text-white">Terms &amp; Conditions</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        By using APQORA (a product of HackifyPro), you confirm that you own or have explicit authorization to package any website URL submitted to the platform. Applications attempting phishing, unauthorized scraping, or malicious payloads may be disabled by administrators.
      </p>
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        Generated Android apps preserve the original website as served by your host. You remain responsible for Play Store compliance, privacy disclosures, and safeguarding your Android release signing keystore.
      </p>
    </div>
  </PublicLayout>
);
