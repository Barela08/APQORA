import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import {
  ApqoraLogo,
  getApqoraSvgMarkup,
  type ApqoraLogoVariant,
} from '../../components/ApqoraLogo';
import { PERMISSION_CATALOG } from '../../lib/types';
import { submitInquiry } from '../../lib/firestoreData';
import { useAuth } from '../../components/AuthContext';

export const FeaturesPage: React.FC = () => {
  const { user } = useAuth();
  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16">
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
            Platform Capabilities
          </p>
          <h1 className="text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
            Every native capability included — no subscription locks
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            APQORA packages your website as-is inside a production-oriented Android Kotlin WebView shell. Usage limits, if needed, are managed solely through administrator settings.
          </p>
        </div>

        <div className="space-y-4">
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            Android Permission Catalog
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">Capability</th>
                  <th className="py-3.5 px-4 font-semibold">Android Permission</th>
                  <th className="py-3.5 px-4 font-semibold">Prompt Type</th>
                  <th className="py-3.5 px-4 font-semibold">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {PERMISSION_CATALOG.map((perm) => (
                  <tr key={perm.id}>
                    <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {perm.label}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {perm.androidPermission}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {perm.requiresRuntime ? 'Runtime prompt' : 'Install-time'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {perm.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Ready to wrap your website?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Start with live URL inspection, configure native Android permissions, and compile a verified signed APK through your build worker.
            </p>
          </div>
          <Link
            to={user ? '/dashboard/create' : '/register'}
            className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            {user ? 'Create New App' : 'Create Account'}
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
};

export const HowItWorksPage: React.FC = () => {
  const steps = [
    {
      num: '01',
      title: 'Enter & analyze your website URL',
      body: 'APQORA runs an SSRF-protected server check against your live HTTPS site, collecting status code, redirects, page title, theme color, favicon, and security warnings.',
    },
    {
      num: '02',
      title: 'Configure identity & branding',
      body: 'Set your Android application name, reverse-domain package ID, version name/code, custom launcher icon, splash background, tagline, duration, and status bar colors.',
    },
    {
      num: '03',
      title: 'Select permissions & WebView behavior',
      body: 'Toggle camera, microphone, location, file picker, downloads, native sharing, pull-to-refresh, back navigation, external links, deep links, and push notification readiness.',
    },
    {
      num: '04',
      title: 'Compile, sign & validate the APK',
      body: 'An attached local Android SDK host or external build worker compiles with Gradle, signs the release APK, and validates its manifest, DEX bytecode, and signature block before completion. If no worker is connected, APQORA reports an honest worker error rather than faking an APK.',
    },
    {
      num: '05',
      title: 'Distribute via public link & QR code',
      body: 'Each verified APK receives one immutable public URL (/download/:token) that requires no login, plus a matching QR PNG image, SHA-256 verification header, download tracking, and administrator revocation controls.',
    },
  ];

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
        <div className="space-y-3">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
            Workflow
          </p>
          <h1 className="text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
            How APQORA builds your Android app
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Built by HackifyPro to preserve your original website intact while providing genuine Android packaging and transparent build diagnostics.
          </p>
        </div>

        <ol className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
          {steps.map((s) => (
            <li key={s.num} className="py-7 flex gap-6">
              <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0 pt-0.5">
                {s.num}
              </span>
              <div className="space-y-1.5">
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {s.title}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {s.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </PublicLayout>
  );
};

export const DocsPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
          Documentation
        </p>
        <h1 className="text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
          Technical &amp; Build Reference
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Reference guides for compiling exported APQORA Gradle projects, configuring release signing, and connecting Firebase services.
        </p>
      </div>

      <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-8">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
          1. Connecting an Android APK Build Worker
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          To compile genuine, signed, installable APKs from this web platform, deploy the included container in <span className="font-mono text-xs">/worker/Dockerfile</span> (OpenJDK 17, Gradle 8.7, Android SDK Build-Tools 34.0.0) and configure two server environment variables:
        </p>
        <pre className="rounded-lg bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
{`APQORA_BUILD_WORKER_URL=https://your-worker-host.example.com
APQORA_BUILD_WORKER_SECRET=your-long-random-bearer-secret`}
        </pre>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Developers may also use the optional <strong>Developer Option → Export Source ZIP</strong> action on the build error screen to inspect or compile the Kotlin/Gradle project manually in Android Studio.
        </p>
      </section>

      <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-8">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
          2. Firebase Authentication Setup
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          APQORA uses real Firebase Authentication for Google Sign-In and Email/Password accounts. In your Firebase Console under <strong>Authentication → Sign-in method</strong>, ensure both <strong>Google</strong> and <strong>Email/Password</strong> providers are enabled and add your hosting domain under Authorized Domains.
        </p>
      </section>

      <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-8">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
          3. Push Notifications (FCM)
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Enabling Push Notifications adds <span className="font-mono text-xs">android.permission.POST_NOTIFICATIONS</span> and Firebase Messaging stubs in the exported Android project. Place your own <span className="font-mono text-xs">google-services.json</span> inside <span className="font-mono text-xs">app/</span> before compiling a release APK.
        </p>
      </section>

      <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-8">
        <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
          4. WebView Security Architecture
        </h2>
        <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400 list-disc pl-5">
          <li>HTTPS enforcement enabled by default; cleartext traffic blocked.</li>
          <li>JavaScript bridge verifies active origin before dispatching native actions.</li>
          <li>Server-side website analyzer resolves DNS and rejects private/loopback IP ranges.</li>
          <li>Every backend API route verifies a real Firebase ID token signature (RS256).</li>
        </ul>
      </section>
    </div>
  </PublicLayout>
);

export const FaqPage: React.FC = () => {
  const faqs = [
    {
      q: 'Are there subscription tiers or locked Android features?',
      a: 'No. Every account has access to the full set of Android permissions and WebView capabilities. Operational usage limits are managed centrally by platform administrators.',
    },
    {
      q: 'Will APQORA redesign my website?',
      a: 'No. APQORA wraps your existing live website inside a native Android Kotlin WebView so your content, layout, authentication, and backend continue working identically.',
    },
    {
      q: 'What happens if no Android build worker is connected?',
      a: 'Honesty matters. APQORA never renames a ZIP file to .apk or fakes a successful APK build. If neither a local Android SDK nor an external build worker (APQORA_BUILD_WORKER_URL) is configured, the build clearly fails with worker setup instructions and an optional developer source export.',
    },
    {
      q: 'Do visitors need to log in to download an APK from a shared link or QR code?',
      a: 'No. Each verified signed APK gets one permanent public link (/download/:token) and matching QR code. Anyone with the link can download the APK directly without logging in, unless an administrator revokes the link.',
    },
    {
      q: 'Who builds and maintains APQORA?',
      a: 'APQORA is a product of HackifyPro.',
    },
  ];

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
        <div className="space-y-3">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
            FAQ
          </p>
          <h1 className="text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
            Frequently Asked Questions
          </h1>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
          {faqs.map((item) => (
            <div key={item.q} className="py-6 space-y-2">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                {item.q}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </div>
    </PublicLayout>
  );
};

const contactSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100),
  email: z.string().trim().email('Enter a valid email address').max(150),
  company: z.string().trim().max(120).optional(),
  topic: z.string().trim().min(2).max(80),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
});

type ContactFormValues = z.infer<typeof contactSchema>;

export const ContactPage: React.FC = () => {
  const { user, settings } = useAuth();
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      fullName: user?.fullName || '',
      email: user?.email || '',
      company: '',
      topic: 'Technical Support',
      message: '',
    },
  });

  const onSubmit = async (values: ContactFormValues) => {
    setSubmitError('');
    try {
      await submitInquiry({
        userId: user?.uid ?? null,
        fullName: values.fullName,
        email: values.email,
        company: values.company || '',
        topic: values.topic,
        message: values.message,
      });
      setSubmitted(true);
      reset({ fullName: '', email: '', company: '', topic: 'Technical Support', message: '' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to send message right now.');
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
        <div className="space-y-3">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
            Contact HackifyPro
          </p>
          <h1 className="text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
            Get in touch
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Reach out for build worker integration, Android signing questions, or platform support. Direct inquiries go straight to the APQORA Admin Console ({settings.supportEmail}).
          </p>
        </div>

        {submitted ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-6 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                Inquiry received
              </h2>
              <p className="text-sm text-emerald-800 dark:text-emerald-300">
                Your message has been saved and our HackifyPro team will review it inside the APQORA Support Console.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 underline cursor-pointer"
              >
                Send another message
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-8 space-y-5"
          >
            {submitError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  {...register('fullName')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  placeholder="Alex Rivera"
                />
                {errors.fullName && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.fullName.message}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  {...register('email')}
                  type="email"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  placeholder="you@domain.com"
                />
                {errors.email && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.email.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Company / Organization (optional)
                </label>
                <input
                  {...register('company')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  placeholder="HackifyPro"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Topic
                </label>
                <select
                  {...register('topic')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="Technical Support">Technical Support</option>
                  <option value="Build Worker Setup">Build Worker Setup</option>
                  <option value="Security Report">Security Report</option>
                  <option value="Account Issue">Account Issue</option>
                  <option value="General Inquiry">General Inquiry</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Message
              </label>
              <textarea
                {...register('message')}
                rows={5}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="Describe your question or issue clearly..."
              />
              {errors.message && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.message.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Send Inquiry</span>
            </button>
          </form>
        )}
      </div>
    </PublicLayout>
  );
};

export const BrandIdentityPage: React.FC = () => {
  const variants: {
    id: ApqoraLogoVariant;
    title: string;
    description: string;
    bgClass: string;
    size: 'md' | 'lg' | 'xl';
  }[] = [
    {
      id: 'horizontal',
      title: 'Primary Horizontal',
      description: 'Light surface default lockup with emerald blade, charcoal wing, and cyan signal accent.',
      bgClass: 'bg-white border-slate-200',
      size: 'lg',
    },
    {
      id: 'dark-bg',
      title: 'Dark-Background Lockup',
      description: 'Optimized contrast for deep charcoal headers, splash screens, and dark themes.',
      bgClass: 'bg-[#0F172A] border-slate-800',
      size: 'lg',
    },
    {
      id: 'symbol',
      title: 'Standalone Symbol',
      description: 'Geometric "A" monogram representing web-to-Android transformation via negative space.',
      bgClass: 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800',
      size: 'xl',
    },
    {
      id: 'icon',
      title: 'Square Application Icon',
      description: 'Rounded Android launcher icon geometry centered on deep charcoal.',
      bgClass: 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800',
      size: 'xl',
    },
    {
      id: 'mono-dark',
      title: 'Monochrome Dark',
      description: 'Single-ink charcoal mark for print documents, invoices, and high-contrast stickers.',
      bgClass: 'bg-white border-slate-200',
      size: 'lg',
    },
    {
      id: 'mono-light',
      title: 'Monochrome Light',
      description: 'Single-ink white mark for photography overlays, dark badges, and watermarks.',
      bgClass: 'bg-[#0B1117] border-slate-800',
      size: 'lg',
    },
  ];

  const downloadSvg = (variant: ApqoraLogoVariant) => {
    const svg = getApqoraSvgMarkup(variant);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apqora-logo-${variant}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const palette = [
    { name: 'Deep Charcoal', hex: '#0F172A', role: 'Primary anchor & typography' },
    { name: 'Emerald Green', hex: '#059669', role: 'Primary brand action & apex blade' },
    { name: 'Signal Emerald', hex: '#10B981', role: 'Stepped bridge transformation accent' },
    { name: 'Subtle Cyan', hex: '#06B6D4', role: 'Inner negative-space digital accent' },
  ];

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-emerald-700 dark:text-emerald-400">
            Brand Identity · HackifyPro
          </p>
          <h1 className="text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
            APQORA Visual System
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Built around a sharp geometric &ldquo;A&rdquo; monogram with negative space conveying website-to-Android transformation. Tagline: <strong>Turn Any Website Into an Android App.</strong>
          </p>
        </div>

        {/* 6 Live SVG Variants */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {variants.map((v) => (
            <div
              key={v.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex flex-col"
            >
              <div className={`h-48 flex items-center justify-center border-b ${v.bgClass} p-6`}>
                <ApqoraLogo variant={v.id} size={v.size} showTagline={v.id === 'horizontal' || v.id === 'dark-bg'} />
              </div>
              <div className="p-5 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                    {v.title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{v.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadSvg(v.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>SVG</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Color Palette */}
        <section className="space-y-4">
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            Color Palette
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {palette.map((c) => (
              <div
                key={c.hex}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden"
              >
                <div className="h-20" style={{ backgroundColor: c.hex }} />
                <div className="p-4 space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{c.name}</div>
                  <div className="font-mono text-xs text-emerald-700 dark:text-emerald-400">{c.hex}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{c.role}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Reference Concept Sheet */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Original Brand Reference Sheet
            </h2>
            <a
              href="/assets/aistudio/WhatsApp_Image_2026-12-30_at_2.03.17_PM_7b5ac48c.jpeg"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <span>Open full size</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-30_at_2.03.17_PM_7b5ac48c.jpeg"
              alt="APQORA Brand Identity Reference Sheet"
              className="w-full rounded-lg object-cover max-h-[540px]"
            />
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};

export const PrivacyPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-semibold uppercase tracking-wider">
        <ShieldCheck className="w-4 h-4" />
        <span>Legal · HackifyPro</span>
      </div>
      <h1 className="text-3xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
        Privacy Policy
      </h1>
      <div className="space-y-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        <p>
          APQORA is a product of HackifyPro. We collect only the information necessary to authenticate your account, store your Android application configurations, track build artifacts, and provide support.
        </p>
        <p>
          Authentication is handled securely through Firebase Authentication (Google Sign-In and Email/Password). Application records, build history, download counts, and support inquiries are stored in Firebase Firestore with owner-scoped access controls.
        </p>
        <p>
          When you request website analysis, our server fetches metadata from the URL you provide while blocking private and internal network addresses. We do not sell your personal information or website configuration data.
        </p>
        <p>
          You may update your profile or submit an account deletion request at any time inside Account Settings.
        </p>
      </div>
    </div>
  </PublicLayout>
);

export const TermsPage: React.FC = () => (
  <PublicLayout>
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-semibold uppercase tracking-wider">
        <ShieldCheck className="w-4 h-4" />
        <span>Legal · HackifyPro</span>
      </div>
      <h1 className="text-3xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
        Terms &amp; Conditions
      </h1>
      <div className="space-y-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        <p>
          APQORA is operated by HackifyPro. By using APQORA, you confirm that you own or have explicit authorization to package every website URL you submit.
        </p>
        <p>
          You must not use APQORA to wrap phishing sites, malware hosts, illegal content, or third-party brands without consent. Administrators may suspend accounts or disable applications that violate these rules.
        </p>
        <p>
          APQORA operates without subscription plans. Operational usage limits may be adjusted by administrators to protect platform stability.
        </p>
        <p>
          Signed APK compilation requires a configured Android SDK build worker. APQORA never fabricates APK binaries or mislabels source archives as installable APKs.
        </p>
      </div>
    </div>
  </PublicLayout>
);
