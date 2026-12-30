import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Globe, Lock, Upload } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useAuth } from '../../components/AuthContext';
import { PERMISSION_CATALOG, type AppConfig, type PermissionKey, type WebsiteAnalysis } from '../../lib/types';
import {
  canUsePermission,
  derivePackageNameFromUrl,
  isValidPackageName,
  isValidSemver,
  isValidVersionCode,
  isValidWebsiteUrl,
} from '../../lib/validation';

const STEPS = [
  'Website URL',
  'App Details',
  'Permissions',
  'Advanced',
  'Review & Build',
];

export const CreateAppWizard: React.FC = () => {
  const { apiFetch, plan, user, publicConfig, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialUrl = searchParams.get('url') || '';

  const [step, setStep] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<WebsiteAnalysis | null>(null);
  const [error, setError] = useState('');
  const [building, setBuilding] = useState(false);
  const [newOrigin, setNewOrigin] = useState('');

  const [config, setConfig] = useState<AppConfig>({
    websiteUrl: initialUrl,
    appName: '',
    packageName: initialUrl ? derivePackageNameFromUrl(initialUrl) : 'com.example.webapp',
    versionName: '1.0.0',
    versionCode: 1,
    orientation: 'portrait',
    statusBarStyle: 'light',
    statusBarColor: '#0F172A',
    navigationBarColor: '#0F172A',
    themeMode: 'system',
    splashBgColor: '#0F172A',
    splashDurationMs: 1200,
    splashTagline: '',
    iconDataUrl: null,
    permissions: ['internet', 'network_state'],
    externalLinkHandling: 'system_browser',
    backButtonBehavior: 'history_then_exit',
    fileUploadEnabled: true,
    fileDownloadEnabled: true,
    shareSheetEnabled: true,
    pullToRefreshEnabled: true,
    deepLinkScheme: '',
    deepLinkHost: '',
    offlineMessage: 'You appear to be offline. Check your connection and tap retry to reload.',
    loadingIndicator: 'progress_bar',
    pushNotificationsEnabled: false,
    allowedOrigins: [],
  });

  const requireHttps = publicConfig?.settings.requireHttpsUrls ?? true;

  const handleAnalyze = async () => {
    setError('');
    const check = isValidWebsiteUrl(config.websiteUrl, requireHttps);
    if (!check.valid || !check.normalized) {
      setError(check.error || 'Enter a valid website URL.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await apiFetch<{ analysis: WebsiteAnalysis }>('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({ url: check.normalized }),
      });
      setAnalysis(res.analysis);
      const origin = new URL(res.analysis.finalUrl).origin;
      setConfig((prev) => ({
        ...prev,
        websiteUrl: res.analysis.finalUrl,
        appName: prev.appName || res.analysis.title.slice(0, 40) || 'My Web App',
        packageName:
          prev.packageName === 'com.example.webapp'
            ? derivePackageNameFromUrl(res.analysis.finalUrl)
            : prev.packageName,
        allowedOrigins: Array.from(new Set([origin, ...prev.allowedOrigins])),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Website analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleIconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'image/png') {
      setError('Upload a square PNG image for your Android app icon.');
      return;
    }
    if (file.size > 1_500_000) {
      setError('Icon file must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setConfig((prev) => ({ ...prev, iconDataUrl: reader.result as string }));
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const togglePermission = (id: PermissionKey) => {
    if (id === 'internet') return; // Required for WebView apps
    setConfig((prev) => {
      const exists = prev.permissions.includes(id);
      const next = exists ? prev.permissions.filter((p) => p !== id) : [...prev.permissions, id];
      return {
        ...prev,
        permissions: next,
        pushNotificationsEnabled: id === 'notifications' ? !exists : prev.pushNotificationsEnabled,
      };
    });
  };

  const validateCurrentStep = (): string | null => {
    if (step === 0) {
      const check = isValidWebsiteUrl(config.websiteUrl, requireHttps);
      if (!check.valid) return check.error || 'Enter a valid website URL.';
    }
    if (step === 1) {
      if (config.appName.trim().length < 2) return 'Application name must be at least 2 characters.';
      if (!isValidPackageName(config.packageName)) {
        return 'Package name must follow reverse-domain format, e.g., com.company.app';
      }
      if (!isValidSemver(config.versionName)) {
        return 'Use semantic version format such as 1.0.0';
      }
      if (!isValidVersionCode(config.versionCode)) {
        return 'Version code must be an integer >= 1.';
      }
    }
    return null;
  };

  const nextStep = () => {
    const err = validateCurrentStep();
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const prevStep = () => {
    setError('');
    setStep((s) => Math.max(0, s - 1));
  };

  const handleCreateAndBuild = async () => {
    setError('');
    setBuilding(true);
    try {
      const created = await apiFetch<{ app: { id: string } }>('/api/apps', {
        method: 'POST',
        body: JSON.stringify({ config, latestAnalysis: analysis }),
      });
      const built = await apiFetch<{ build: { id: string } }>(`/api/apps/${created.app.id}/build`, {
        method: 'POST',
      });
      await refreshMe();
      navigate(`/dashboard/builds/${built.build.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create or build application.');
    } finally {
      setBuilding(false);
    }
  };

  const currentPlanId = user?.role === 'admin' ? 'enterprise' : plan?.id || 'free';

  return (
    <DashboardLayout title="Create New Android App" breadcrumb="Dashboard / Create App">
      <div className="space-y-6 max-w-4xl">
        {/* Stepper */}
        <nav aria-label="Wizard steps" className="flex flex-wrap gap-2">
          {STEPS.map((label, idx) => {
            const active = idx === step;
            const done = idx < step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => idx <= step && setStep(idx)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : done
                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 cursor-pointer'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 cursor-default'
                }`}
              >
                <span className="font-mono tabular-nums">
                  {done ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : `0${idx + 1}`}
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-8 space-y-6">
          {/* Step 1: Website URL */}
          {step === 0 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">Step 1 — Website URL</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Enter your live website address. APQORA verifies reachability, redirects, HTTPS, title, favicon, and metadata without modifying your site.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="url"
                  aria-label="Website URL"
                  placeholder="https://example.com"
                  value={config.websiteUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, websiteUrl: e.target.value }))}
                  className="flex-1 h-11 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyze}
                  className="h-11 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Globe className="w-4 h-4" />
                  <span>{analyzing ? 'Analyzing…' : 'Analyze Website'}</span>
                </button>
              </div>

              {analysis && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-5 space-y-3 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{analysis.title}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all mt-0.5">
                        {analysis.finalUrl}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                      HTTP {analysis.statusCode} · {analysis.responseTimeMs}ms
                    </span>
                  </div>
                  {analysis.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{analysis.description}</p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <span>HTTPS: {analysis.isHttps ? 'Valid' : 'Not HTTPS'}</span>
                    <span>Redirects: {analysis.redirectChain.length}</span>
                    <span>Content-Type: {analysis.contentType}</span>
                  </div>
                  {analysis.warnings.length > 0 && (
                    <ul className="text-xs text-amber-800 dark:text-amber-300 space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                      {analysis.warnings.map((w) => (
                        <li key={w}>• {w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Step 2: App Details */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">Step 2 — Android App Details</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Configure identity, version metadata, orientation, colors, and icon.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="app-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Application name</label>
                  <input id="app-name" value={config.appName} onChange={(e) => setConfig({ ...config, appName: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
                </div>
                <div>
                  <label htmlFor="pkg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Package name</label>
                  <input id="pkg-name" value={config.packageName} onChange={(e) => setConfig({ ...config, packageName: e.target.value.trim() })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono" />
                </div>
                <div>
                  <label htmlFor="ver-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Version name</label>
                  <input id="ver-name" value={config.versionName} onChange={(e) => setConfig({ ...config, versionName: e.target.value.trim() })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono" />
                </div>
                <div>
                  <label htmlFor="ver-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Version code</label>
                  <input id="ver-code" type="number" min={1} value={config.versionCode} onChange={(e) => setConfig({ ...config, versionCode: Number(e.target.value) || 1 })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label htmlFor="orientation" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Screen orientation</label>
                  <select id="orientation" value={config.orientation} onChange={(e) => setConfig({ ...config, orientation: e.target.value as AppConfig['orientation'] })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                    <option value="sensor">Auto / Sensor</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="theme-pref" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Theme preference</label>
                  <select id="theme-pref" value={config.themeMode} onChange={(e) => setConfig({ ...config, themeMode: e.target.value as AppConfig['themeMode'] })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    <option value="system">System default</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="status-color" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Status bar color</label>
                  <div className="flex gap-2">
                    <input id="status-color" type="color" value={config.statusBarColor} onChange={(e) => setConfig({ ...config, statusBarColor: e.target.value })} className="h-10 w-12 rounded border border-slate-300 dark:border-slate-700" />
                    <input value={config.statusBarColor} onChange={(e) => setConfig({ ...config, statusBarColor: e.target.value })} className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label htmlFor="splash-color" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Splash background</label>
                  <div className="flex gap-2">
                    <input id="splash-color" type="color" value={config.splashBgColor} onChange={(e) => setConfig({ ...config, splashBgColor: e.target.value })} className="h-10 w-12 rounded border border-slate-300 dark:border-slate-700" />
                    <input value={config.splashBgColor} onChange={(e) => setConfig({ ...config, splashBgColor: e.target.value })} className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono" />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Custom App Icon (PNG, optional — requires Pro plan)
                </div>
                <div className="flex items-center gap-4">
                  {config.iconDataUrl && (
                    <img src={config.iconDataUrl} alt="Uploaded app icon preview" className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 object-cover" />
                  )}
                  <label className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium ${plan?.features.customBranding || user?.role === 'admin' ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800' : 'opacity-50 cursor-not-allowed'}`}>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload PNG Icon</span>
                    <input type="file" accept="image/png" disabled={!(plan?.features.customBranding || user?.role === 'admin')} onChange={handleIconUpload} className="hidden" />
                  </label>
                  {config.iconDataUrl && (
                    <button type="button" onClick={() => setConfig({ ...config, iconDataUrl: null })} className="text-xs text-red-600 cursor-pointer">
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Permissions */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">Step 3 — Android Permissions</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Only explicitly selected permissions are written to AndroidManifest.xml. Runtime permissions are requested only when your website uses the feature.
                </p>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {PERMISSION_CATALOG.map((perm) => {
                  const allowed = canUsePermission(currentPlanId, perm.id);
                  const checked = config.permissions.includes(perm.id);
                  return (
                    <label
                      key={perm.id}
                      className={`flex items-start gap-3 p-4 ${allowed ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40' : 'opacity-60 cursor-not-allowed'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!allowed || perm.id === 'internet'}
                        onChange={() => togglePermission(perm.id)}
                        className="mt-1 h-4 w-4 accent-emerald-600"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">{perm.label}</span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{perm.androidPermission}</span>
                          {!allowed && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                              <Lock className="w-3 h-3" /> {perm.minPlan} plan
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{perm.description}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-500 mt-0.5">Why needed: {perm.whyNeeded}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 4: Advanced Configuration */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">Step 4 — Advanced Configuration</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Configure WebView navigation rules, native integrations, offline fallback copy, and allowlisted origins.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ext-link" className="block text-xs font-medium mb-1.5">External link handling</label>
                  <select id="ext-link" value={config.externalLinkHandling} onChange={(e) => setConfig({ ...config, externalLinkHandling: e.target.value as AppConfig['externalLinkHandling'] })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    <option value="system_browser">Open in system browser</option>
                    <option value="in_app_browser">Open inside WebView</option>
                    <option value="block">Block external origins</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="back-btn" className="block text-xs font-medium mb-1.5">Back button behavior</label>
                  <select id="back-btn" value={config.backButtonBehavior} onChange={(e) => setConfig({ ...config, backButtonBehavior: e.target.value as AppConfig['backButtonBehavior'] })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    <option value="history_then_exit">Navigate history, then exit</option>
                    <option value="confirm_exit">Confirm dialog before exit</option>
                    <option value="reload_home">Return to start URL</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="loading-ind" className="block text-xs font-medium mb-1.5">Loading indicator</label>
                  <select id="loading-ind" value={config.loadingIndicator} onChange={(e) => setConfig({ ...config, loadingIndicator: e.target.value as AppConfig['loadingIndicator'] })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    <option value="progress_bar">Top progress bar</option>
                    <option value="spinner">Minimal indicator</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dl-scheme" className="block text-xs font-medium mb-1.5">Deep link host (Pro+)</label>
                  <input id="dl-scheme" disabled={!(plan?.features.deepLinks || user?.role === 'admin')} placeholder="app.yourdomain.com" value={config.deepLinkHost} onChange={(e) => setConfig({ ...config, deepLinkHost: e.target.value.trim() })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono disabled:opacity-50" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {[
                  { key: 'fileUploadEnabled', label: 'Enable file uploads (<input type="file">)' },
                  { key: 'fileDownloadEnabled', label: 'Enable DownloadManager file downloads' },
                  { key: 'shareSheetEnabled', label: 'Enable native Android share sheet' },
                  { key: 'pullToRefreshEnabled', label: 'Enable swipe pull-to-refresh' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config[opt.key as keyof AppConfig])}
                      onChange={(e) => setConfig({ ...config, [opt.key]: e.target.checked })}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              <div>
                <label htmlFor="offline-msg" className="block text-xs font-medium mb-1.5">Offline error message</label>
                <input id="offline-msg" value={config.offlineMessage} onChange={(e) => setConfig({ ...config, offlineMessage: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
              </div>

              <div>
                <div className="text-xs font-medium mb-1.5">Allowed website origins (JS bridge &amp; navigation)</div>
                <div className="flex gap-2 mb-2">
                  <input
                    placeholder="https://cdn.yourdomain.com"
                    value={newOrigin}
                    onChange={(e) => setNewOrigin(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = newOrigin.trim();
                      if (!trimmed) return;
                      try {
                        const origin = new URL(trimmed).origin;
                        setConfig((prev) => ({ ...prev, allowedOrigins: Array.from(new Set([...prev.allowedOrigins, origin])) }));
                        setNewOrigin('');
                      } catch {
                        setError('Enter a valid origin URL such as https://app.example.com');
                      }
                    }}
                    className="px-3 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Add origin
                  </button>
                </div>
                <div className="space-y-1">
                  {config.allowedOrigins.map((origin) => (
                    <div key={origin} className="flex items-center justify-between text-xs font-mono bg-slate-50 dark:bg-slate-900 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-800">
                      <span>{origin}</span>
                      <button type="button" onClick={() => setConfig((prev) => ({ ...prev, allowedOrigins: prev.allowedOrigins.filter((o) => o !== origin) }))} className="text-red-600 cursor-pointer">Remove</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step 5: Review & Build */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">Step 5 — Review &amp; Start Build</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Verify your Android app configuration before generating the project archive.
                </p>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm border-t border-b border-slate-200 dark:border-slate-800 py-5">
                <div><dt className="text-xs text-slate-500">Application Name</dt><dd className="font-semibold">{config.appName}</dd></div>
                <div><dt className="text-xs text-slate-500">Package Name</dt><dd className="font-mono text-xs">{config.packageName}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Website URL</dt><dd className="font-mono text-xs break-all">{config.websiteUrl}</dd></div>
                <div><dt className="text-xs text-slate-500">Version</dt><dd className="font-mono text-xs">{config.versionName} (code {config.versionCode})</dd></div>
                <div><dt className="text-xs text-slate-500">Current Plan</dt><dd className="font-medium">{plan?.name || 'Free'}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Permissions ({config.permissions.length})</dt><dd className="font-mono text-xs">{config.permissions.join(', ')}</dd></div>
              </dl>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                By starting this build, APQORA creates your application record and runs the real Kotlin/Gradle generator. If an Android SDK build worker is not attached on this server, your build is saved honestly as Source Ready (Worker Required) with a permanent downloadable project ZIP, SHA-256 hash, and QR code.
              </p>
            </div>
          )}

          {/* Footer controls */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={prevStep}
              disabled={step === 0 || building}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={nextStep}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
              >
                <span>Continue</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={building}
                onClick={handleCreateAndBuild}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                <span>{building ? 'Generating Project…' : 'Confirm & Generate Build'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};
