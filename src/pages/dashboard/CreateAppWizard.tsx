import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Globe,
  Loader2,
  ShieldCheck,
  Upload,
  AlertTriangle,
  Wrench,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useAuth } from '../../components/AuthContext';
import { apiUrl } from '../../lib/apiBase';
import {
  PERMISSION_CATALOG,
  type AppConfig,
  type BuildRecord,
  type PermissionKey,
  type WebsiteAnalysis,
} from '../../lib/types';
import {
  derivePackageNameFromUrl,
  isValidHexColor,
  isValidPackageName,
  isValidSemver,
  isValidWebsiteUrl,
} from '../../lib/validation';
import {
  createApplication,
  createNotification,
  saveBuildRecord,
} from '../../lib/firestoreData';

const STEPS = [
  'Website URL',
  'Identity',
  'Icon & Splash',
  'Permissions',
  'WebView',
  'Review & Build',
];

async function resizeImageFileToPngDataUrl(file: File, size = 192): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read icon file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Uploaded file is not a valid image.'));
      img.onload = () => {
        const drawToDataUrl = (dim: number, mime: string, quality?: number): string => {
          const canvas = document.createElement('canvas');
          canvas.width = dim;
          canvas.height = dim;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.clearRect(0, 0, dim, dim);
          const scale = Math.min(dim / img.width, dim / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, (dim - w) / 2, (dim - h) / 2, w, h);
          return canvas.toDataURL(mime, quality);
        };
        try {
          const attempts: Array<() => string> = [
            () => drawToDataUrl(size, 'image/png'),
            () => drawToDataUrl(144, 'image/png'),
            () => drawToDataUrl(192, 'image/webp', 0.88),
            () => drawToDataUrl(160, 'image/webp', 0.82),
            () => drawToDataUrl(128, 'image/webp', 0.78),
            () => drawToDataUrl(128, 'image/jpeg', 0.82),
          ];
          let chosen = attempts[0]();
          for (const attempt of attempts) {
            const candidate = attempt();
            if (candidate.startsWith('data:image/') && candidate.length <= 38_000) {
              chosen = candidate;
              break;
            }
            if (candidate.length < chosen.length) chosen = candidate;
          }
          resolve(chosen);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Failed to process icon image.'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const CreateAppWizard: React.FC = () => {
  const { user, settings, limits, apiFetch, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<WebsiteAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [building, setBuilding] = useState(false);

  const [config, setConfig] = useState<AppConfig>({
    websiteUrl: '',
    appName: '',
    packageName: '',
    versionName: '1.0.0',
    versionCode: 1,
    orientation: 'portrait',
    statusBarStyle: 'light',
    statusBarColor: '#0F172A',
    navigationBarColor: '#0F172A',
    themeMode: 'system',
    splashBgColor: '#0F172A',
    splashDurationMs: 1200,
    splashTagline: 'Turn Any Website Into an Android App.',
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
    offlineMessage: 'You appear to be offline. Check your connection and try again.',
    loadingIndicator: 'progress_bar',
    pushNotificationsEnabled: false,
    allowedOrigins: [],
  });

  const update = <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleAnalyze = async () => {
    setErrorMsg('');
    const check = isValidWebsiteUrl(config.websiteUrl, settings.requireHttpsUrls);
    if (!check.valid || !check.normalized) {
      setErrorMsg(check.error || 'Enter a valid URL.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await apiFetch<{ analysis: WebsiteAnalysis }>('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          url: check.normalized,
          requireHttps: settings.requireHttpsUrls,
        }),
      });
      setAnalysis(res.analysis);
      const finalUrl = res.analysis.finalUrl || check.normalized;
      let host = '';
      let origin = '';
      try {
        const u = new URL(finalUrl);
        host = u.hostname;
        origin = u.origin;
      } catch {
        // ignore
      }
      setConfig((prev) => ({
        ...prev,
        websiteUrl: finalUrl,
        appName:
          prev.appName ||
          (res.analysis.title || host.replace(/^www\./, '') || 'My Android App')
            .slice(0, 50)
            .trim(),
        packageName: prev.packageName || derivePackageNameFromUrl(finalUrl),
        statusBarColor:
          res.analysis.themeColor && isValidHexColor(res.analysis.themeColor)
            ? res.analysis.themeColor
            : prev.statusBarColor,
        deepLinkHost: prev.deepLinkHost || host,
        allowedOrigins: origin ? [origin] : prev.allowedOrigins,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Website analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    const maxBytes = (settings.maxUploadSizeMb || 2) * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg(`Icon image must be smaller than ${settings.maxUploadSizeMb} MB.`);
      return;
    }
    try {
      const dataUrl = await resizeImageFileToPngDataUrl(file, 192);
      update('iconDataUrl', dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process icon image.');
    }
  };

  const togglePermission = (id: PermissionKey) => {
    if (id === 'internet') return; // always required
    setConfig((prev) => {
      const exists = prev.permissions.includes(id);
      const next = exists
        ? prev.permissions.filter((p) => p !== id)
        : [...prev.permissions, id];
      return {
        ...prev,
        permissions: next,
      };
    });
  };

  const canProceed = (): boolean => {
    if (step === 0) {
      return isValidWebsiteUrl(config.websiteUrl, settings.requireHttpsUrls).valid;
    }
    if (step === 1) {
      return (
        config.appName.trim().length >= 2 &&
        isValidPackageName(config.packageName) &&
        isValidSemver(config.versionName) &&
        config.versionCode >= 1
      );
    }
    if (step === 2) {
      return isValidHexColor(config.splashBgColor) && isValidHexColor(config.statusBarColor);
    }
    return true;
  };

  const handleNext = () => {
    setErrorMsg('');
    if (!canProceed()) {
      if (step === 0) {
        setErrorMsg(
          isValidWebsiteUrl(config.websiteUrl, settings.requireHttpsUrls).error ||
            'Enter a valid website URL.'
        );
      } else if (step === 1) {
        setErrorMsg(
          'Check your app name (min 2 chars), package ID (e.g., com.company.app), and version (e.g., 1.0.0).'
        );
      } else if (step === 2) {
        setErrorMsg('Colors must be valid 6-digit hex codes (e.g., #0F172A).');
      }
      return;
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleBuild = async () => {
    if (!user) return;
    setErrorMsg('');
    if (!limits.canCreateApp) {
      setErrorMsg(
        `You have reached your current application limit (${limits.maxApps}). Contact an administrator if you need a higher limit.`
      );
      return;
    }
    if (!limits.canTriggerBuild) {
      setErrorMsg(
        `You have reached your monthly build limit (${limits.maxBuilds}). Contact an administrator if you need more builds.`
      );
      return;
    }

    setBuilding(true);
    try {
      const normalizedCheck = isValidWebsiteUrl(config.websiteUrl, settings.requireHttpsUrls);
      if (!normalizedCheck.valid || !normalizedCheck.normalized) {
        throw new Error(normalizedCheck.error || 'Invalid website URL.');
      }
      const origin = new URL(normalizedCheck.normalized).origin;
      const finalConfig: AppConfig = {
        ...config,
        websiteUrl: normalizedCheck.normalized,
        appName: config.appName.trim(),
        packageName: config.packageName.trim(),
        versionName: config.versionName.trim(),
        allowedOrigins: config.allowedOrigins.length > 0 ? config.allowedOrigins : [origin],
      };

      const appRecord = await createApplication({
        user,
        config: finalConfig,
        latestAnalysis: analysis,
      });

      const { auth } = await import('../../lib/firebase');
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch(apiUrl('/api/build'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          appId: appRecord.id,
          config: finalConfig,
          requireHttps: settings.requireHttpsUrls,
        }),
      });
      const buildRes = (await response.json().catch(() => ({}))) as {
        build?: BuildRecord;
        trackingRef?: string | null;
        error?: string;
      };
      if (!buildRes.build) {
        throw new Error(buildRes.error || 'APK build request failed.');
      }
      if (buildRes.trackingRef) {
        try {
          localStorage.setItem(`apqora_tref_${buildRes.build.id}`, buildRes.trackingRef);
        } catch {
          // ignore storage quota errors
        }
      }

      await saveBuildRecord(buildRes.build);
      await createNotification({
        userId: user.uid,
        title:
          buildRes.build.status === 'completed'
            ? `Signed APK ready for ${appRecord.appName}`
            : ['queued', 'building'].includes(buildRes.build.status)
            ? `APK build started for ${appRecord.appName}`
            : `Build failed for ${appRecord.appName}`,
        message:
          buildRes.build.status === 'completed'
            ? 'Your signed APK, public download link, and QR code are ready.'
            : ['queued', 'building'].includes(buildRes.build.status)
            ? 'Your Android APK is building. Live progress updates automatically.'
            : buildRes.build.errorMessage || 'Android build worker is unavailable.',
        type: 'build',
        link: `/dashboard/builds/${buildRes.build.id}`,
      }).catch(() => {});

      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: ['apps', user.uid] });
      await queryClient.invalidateQueries({ queryKey: ['builds', user.uid] });
      await queryClient.invalidateQueries({ queryKey: ['notifications', user.uid] });

      navigate(`/dashboard/builds/${buildRes.build.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Build generation failed.');
    } finally {
      setBuilding(false);
    }
  };

  return (
    <DashboardLayout
      title="Create New Android App"
      breadcrumb="Create App Wizard"
    >
      <div className="space-y-6">
        {/* Progress Stepper */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
          {STEPS.map((label, idx) => {
            const active = idx === step;
            const done = idx < step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => idx <= step && setStep(idx)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : done
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span className="font-mono tabular-nums">{idx + 1}</span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 sm:p-8 space-y-6">
          {/* Step 0: URL Analysis */}
          {step === 0 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Enter your website URL
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  APQORA preserves your live website exactly as it is inside an origin-locked Android WebView.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="url"
                  value={config.websiteUrl}
                  onChange={(e) => update('websiteUrl', e.target.value)}
                  placeholder="https://example.com"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={analyzing}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {analyzing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                  <span>Analyze Website</span>
                </button>
              </div>

              {analysis && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Website analyzed ({analysis.statusCode} · {analysis.responseTimeMs}ms)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
                    <div><span className="font-semibold">Title:</span> {analysis.title || '—'}</div>
                    <div><span className="font-semibold">HTTPS:</span> {analysis.isHttps ? 'Yes (Valid)' : 'No'}</div>
                    <div className="sm:col-span-2 truncate">
                      <span className="font-semibold">Final URL:</span> {analysis.finalUrl}
                    </div>
                  </div>
                  {analysis.warnings.length > 0 && (
                    <ul className="list-disc pl-5 text-amber-800 dark:text-amber-300 space-y-1">
                      {analysis.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Step 1: Identity */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Application identity
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Configure how your app appears on Android launchers and app stores.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Application Name
                  </label>
                  <input
                    value={config.appName}
                    onChange={(e) => update('appName', e.target.value)}
                    maxLength={60}
                    placeholder="My Business App"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Android Package Name
                  </label>
                  <input
                    value={config.packageName}
                    onChange={(e) => update('packageName', e.target.value.toLowerCase())}
                    placeholder="com.company.webapp"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Version Name
                  </label>
                  <input
                    value={config.versionName}
                    onChange={(e) => update('versionName', e.target.value)}
                    placeholder="1.0.0"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Version Code
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={config.versionCode}
                    onChange={(e) => update('versionCode', Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Screen Orientation
                  </label>
                  <select
                    value={config.orientation}
                    onChange={(e) => update('orientation', e.target.value as AppConfig['orientation'])}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                    <option value="sensor">Auto / Sensor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Theme Mode
                  </label>
                  <select
                    value={config.themeMode}
                    onChange={(e) => update('themeMode', e.target.value as AppConfig['themeMode'])}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                  >
                    <option value="system">Follow System</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Icon & Splash */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Launcher icon &amp; splash screen
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Uploaded icons are automatically optimized to crisp 192×192 PNGs for Android packaging.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                {config.iconDataUrl ? (
                  <img
                    src={config.iconDataUrl}
                    alt="App launcher icon preview"
                    className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div
                    className="w-20 h-20 rounded-2xl flex items-center justify-center text-white text-xl font-bold border border-slate-200 dark:border-slate-700"
                    style={{ backgroundColor: config.splashBgColor }}
                  >
                    {(config.appName || 'AQ').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload App Icon (PNG / JPG / WebP)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleIconUpload}
                      className="hidden"
                    />
                  </label>
                  {config.iconDataUrl && (
                    <button
                      type="button"
                      onClick={() => update('iconDataUrl', null)}
                      className="block text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Remove custom icon
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Splash Background
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={isValidHexColor(config.splashBgColor) ? config.splashBgColor : '#0F172A'}
                      onChange={(e) => update('splashBgColor', e.target.value)}
                      className="w-10 h-10 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                    <input
                      value={config.splashBgColor}
                      onChange={(e) => update('splashBgColor', e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Status Bar Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={isValidHexColor(config.statusBarColor) ? config.statusBarColor : '#0F172A'}
                      onChange={(e) => update('statusBarColor', e.target.value)}
                      className="w-10 h-10 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                    <input
                      value={config.statusBarColor}
                      onChange={(e) => update('statusBarColor', e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Splash Duration (ms)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    step={100}
                    value={config.splashDurationMs}
                    onChange={(e) =>
                      update('splashDurationMs', Math.max(0, Math.min(5000, Number(e.target.value) || 0)))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Splash Tagline
                </label>
                <input
                  value={config.splashTagline}
                  onChange={(e) => update('splashTagline', e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {/* Step 3: Permissions (All Unlocked) */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Android permissions
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  All permissions are unlocked — enable only what your website actually uses.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {PERMISSION_CATALOG.map((perm) => {
                  const checked = config.permissions.includes(perm.id);
                  const lockedRequired = perm.id === 'internet';
                  return (
                    <label
                      key={perm.id}
                      className={`rounded-lg border p-4 flex items-start gap-3 transition-colors ${
                        checked
                          ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/25'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      } ${lockedRequired ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedRequired}
                        onChange={() => togglePermission(perm.id)}
                        className="mt-0.5 accent-emerald-600"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {perm.label}
                          {lockedRequired && (
                            <span className="ml-2 text-[11px] font-normal text-slate-500">
                              Required
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {perm.androidPermission}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          {perm.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 4: Native WebView Options */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Native WebView behavior
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Control uploads, downloads, navigation, sharing, deep links, and offline fallback.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { key: 'fileUploadEnabled' as const, label: 'File Upload Picker (<input type="file">)' },
                  { key: 'fileDownloadEnabled' as const, label: 'Native Downloads (DownloadManager)' },
                  { key: 'shareSheetEnabled' as const, label: 'Android Share Sheet Bridge' },
                  { key: 'pullToRefreshEnabled' as const, label: 'Pull-to-Refresh Gesture' },
                  { key: 'pushNotificationsEnabled' as const, label: 'FCM Push Notification Hooks' },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(config[key])}
                      onChange={(e) => update(key, e.target.checked)}
                      className="accent-emerald-600"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    External Links
                  </label>
                  <select
                    value={config.externalLinkHandling}
                    onChange={(e) =>
                      update('externalLinkHandling', e.target.value as AppConfig['externalLinkHandling'])
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm"
                  >
                    <option value="system_browser">Open in System Browser</option>
                    <option value="in_app_browser">Open In-App</option>
                    <option value="block">Block External Links</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Back Button
                  </label>
                  <select
                    value={config.backButtonBehavior}
                    onChange={(e) =>
                      update('backButtonBehavior', e.target.value as AppConfig['backButtonBehavior'])
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm"
                  >
                    <option value="history_then_exit">Web History, then Exit</option>
                    <option value="confirm_exit">Confirm Before Exit</option>
                    <option value="reload_home">Reload Home</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Loading Indicator
                  </label>
                  <select
                    value={config.loadingIndicator}
                    onChange={(e) =>
                      update('loadingIndicator', e.target.value as AppConfig['loadingIndicator'])
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm"
                  >
                    <option value="progress_bar">Top Progress Bar</option>
                    <option value="spinner">Center Spinner</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Deep Link Scheme (optional)
                  </label>
                  <input
                    value={config.deepLinkScheme}
                    onChange={(e) => update('deepLinkScheme', e.target.value.toLowerCase())}
                    placeholder="myapp"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Deep Link Host (optional)
                  </label>
                  <input
                    value={config.deepLinkHost}
                    onChange={(e) => update('deepLinkHost', e.target.value.toLowerCase())}
                    placeholder="example.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Offline Fallback Message
                </label>
                <input
                  value={config.offlineMessage}
                  onChange={(e) => update('offlineMessage', e.target.value)}
                  maxLength={300}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {/* Step 5: Review & Build */}
          {step === 5 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Review &amp; generate project
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Verify your Android configuration before generating your project archive, permanent download URL, and QR code.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {[
                  ['Application Name', config.appName],
                  ['Website URL', config.websiteUrl],
                  ['Package Name', config.packageName],
                  ['Version', `${config.versionName} (code ${config.versionCode})`],
                  ['Permissions', `${config.permissions.length} selected (${config.permissions.join(', ')})`],
                  ['Push Notifications', config.pushNotificationsEnabled ? 'Enabled (add google-services.json)' : 'Disabled'],
                  ['Deep Link', config.deepLinkHost ? `${config.deepLinkScheme || 'https'}://${config.deepLinkHost}` : 'None'],
                ].map(([label, value]) => (
                  <div key={label} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</span>
                    <span className="font-medium text-slate-900 dark:text-white sm:text-right break-all">
                      {value}
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
                <Wrench className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  APQORA compiles genuine signed Android APKs only when an Android SDK + Gradle + release keystore worker is connected. If no worker is configured, the build records an honest configuration error instead of generating a fake APK or renamed ZIP.
                </span>
              </div>

              <button
                type="button"
                disabled={building}
                onClick={handleBuild}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {building ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>{building ? 'Building Signed APK…' : 'Create App & Build Signed APK'}</span>
              </button>
            </div>
          )}

          {/* Wizard Navigation */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0 || building}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            {step < STEPS.length - 1 && (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};
