import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import QRCode from 'qrcode';
import { z } from 'zod';
import {
  ARTIFACTS_DIR,
  addAuditLog,
  addNotification,
  getStore,
  newId,
  sanitizeUser,
  saveStore,
} from './server/store';
import {
  analyzeWebsiteSafely,
  createRateLimiter,
  hashPassword,
  resolveSafeChildPath,
  safeTimingEqualString,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './server/security';
import { generateAndroidProjectZip } from './server/androidGenerator';
import { probeEnvironment } from './server/workerProbe';
import {
  canUsePermission,
  evaluateQuota,
  isValidHexColor,
  isValidPackageName,
  isValidSemver,
  isValidVersionCode,
  isValidWebsiteUrl,
} from './src/lib/validation';
import type { AppConfig, PermissionKey, PlanRecord, UserRecord } from './src/lib/types';

declare global {
  namespace Express {
    interface Request {
      authUser?: UserRecord;
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const PERMISSION_KEYS = [
  'internet',
  'camera',
  'microphone',
  'location',
  'notifications',
  'file_access',
  'media_access',
  'network_state',
  'vibrate',
  'biometric',
] as const;

const appConfigSchema = z.object({
  websiteUrl: z.string().min(4).max(500),
  appName: z.string().trim().min(2).max(50),
  packageName: z.string().trim().min(5).max(150).refine(isValidPackageName, 'Invalid Android package name (e.g., com.company.app)'),
  versionName: z.string().trim().min(1).max(32).refine(isValidSemver, 'Use semantic versioning (e.g., 1.0.0)'),
  versionCode: z.number().int().refine(isValidVersionCode, 'Version code must be an integer >= 1'),
  orientation: z.enum(['portrait', 'landscape', 'sensor']),
  statusBarStyle: z.enum(['light', 'dark', 'auto']),
  statusBarColor: z.string().refine(isValidHexColor, 'Use 6-digit hex color'),
  navigationBarColor: z.string().refine(isValidHexColor, 'Use 6-digit hex color'),
  themeMode: z.enum(['light', 'dark', 'system']),
  splashBgColor: z.string().refine(isValidHexColor, 'Use 6-digit hex color'),
  splashDurationMs: z.number().int().min(0).max(5000),
  splashTagline: z.string().max(120),
  iconDataUrl: z.string().max(3_000_000).nullable().optional().default(null),
  permissions: z.array(z.enum(PERMISSION_KEYS)).min(1),
  externalLinkHandling: z.enum(['in_app_browser', 'system_browser', 'block']),
  backButtonBehavior: z.enum(['history_then_exit', 'confirm_exit', 'reload_home']),
  fileUploadEnabled: z.boolean(),
  fileDownloadEnabled: z.boolean(),
  shareSheetEnabled: z.boolean(),
  pullToRefreshEnabled: z.boolean(),
  deepLinkScheme: z.string().max(32),
  deepLinkHost: z.string().max(150),
  offlineMessage: z.string().max(300),
  loadingIndicator: z.enum(['progress_bar', 'spinner', 'none']),
  pushNotificationsEnabled: z.boolean(),
  allowedOrigins: z.array(z.string().max(250)).max(20),
});

function getUserPlan(user: UserRecord): PlanRecord {
  const store = getStore();
  return (
    store.plans.find((p) => p.id === user.planId) ||
    store.plans.find((p) => p.id === 'free') ||
    store.plans[0]
  );
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && /^https?:\/\//.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
  const user = getStore().users.find((u) => u.id === payload.userId);
  if (!user) {
    return res.status(401).json({ error: 'Account not found.' });
  }
  if (user.status === 'suspended') {
    return res.status(403).json({ error: 'Account is suspended. Contact HackifyPro support.' });
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator access required.' });
    }
    next();
  });
}

function validatePlanConstraints(user: UserRecord, config: AppConfig): string | null {
  const plan = getUserPlan(user);
  for (const perm of config.permissions) {
    if (!canUsePermission(plan.id, perm as PermissionKey)) {
      return `Your ${plan.name} plan does not include the "${perm}" permission. Upgrade to unlock it.`;
    }
  }
  if (config.pushNotificationsEnabled && !plan.features.pushNotifications && user.role !== 'admin') {
    return `Push notifications require a plan with FCM support.`;
  }
  if ((config.deepLinkScheme || config.deepLinkHost) && !plan.features.deepLinks && user.role !== 'admin') {
    return `Deep links require a Pro plan or higher.`;
  }
  if (config.iconDataUrl && !plan.features.customBranding && user.role !== 'admin') {
    return `Custom app icon uploads require a Pro plan or higher.`;
  }
  return null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  const authLimiter = createRateLimiter(30, 60_000);
  const analyzeLimiter = createRateLimiter(20, 60_000);

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'APQORA', owner: 'HackifyPro', timestamp: new Date().toISOString() });
  });

  // Public config & plans
  app.get('/api/public/config', (_req, res) => {
    const store = getStore();
    const hasAdmin = store.users.some((u) => u.role === 'admin');
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    res.json({
      settings: {
        platformName: store.settings.platformName,
        companyName: store.settings.companyName,
        tagline: store.settings.tagline,
        supportEmail: store.settings.supportEmail,
        maintenanceMode: store.settings.maintenanceMode,
        maintenanceMessage: store.settings.maintenanceMessage,
        allowNewRegistrations: store.settings.allowNewRegistrations,
        requireHttpsUrls: store.settings.requireHttpsUrls,
      },
      plans: store.plans.filter((p) => p.isPublic && p.isActive),
      adminSetupRequired: !hasAdmin,
      adminPasscodeConfigured: envPasscodeConfigured,
    });
  });

  // Contact inquiry submission
  app.post('/api/public/contact', authLimiter, (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      company: z.string().trim().max(120).optional().default(''),
      topic: z.string().trim().min(2).max(80),
      message: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid form fields.' });
    }
    const store = getStore();
    const inquiry = {
      id: newId('inq'),
      ...parsed.data,
      createdAt: new Date().toISOString(),
      resolved: false,
    };
    store.inquiries.unshift(inquiry);
    saveStore();
    res.status(201).json({ id: inquiry.id, message: 'Inquiry received by the HackifyPro team.' });
  });

  // Permanent Download URL & QR Code
  app.get('/api/downloads/:token', (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid download token.' });
    }
    const store = getStore();
    const build = store.builds.find((b) => b.downloadToken === token);
    if (!build || !build.artifactRelativePath || !build.artifactFilename) {
      return res.status(404).json({ error: 'Build artifact not found for this permanent link.' });
    }
    const fullPath = resolveSafeChildPath(ARTIFACTS_DIR, build.artifactRelativePath);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored artifact file is unavailable on this host.' });
    }

    const now = new Date().toISOString();
    build.downloadCount += 1;
    build.lastDownloadedAt = now;
    const parentApp = store.applications.find((a) => a.id === build.appId);
    if (parentApp) {
      parentApp.totalDownloads += 1;
    }
    store.downloadEvents.unshift({
      id: newId('dl'),
      buildId: build.id,
      appId: build.appId,
      userId: build.userId,
      token,
      downloadedAt: now,
      userAgent: String(req.headers['user-agent'] || 'unknown').slice(0, 200),
    });
    if (store.downloadEvents.length > 5000) {
      store.downloadEvents = store.downloadEvents.slice(0, 5000);
    }
    saveStore();

    const contentType = build.artifactType === 'signed_apk'
      ? 'application/vnd.android.package-archive'
      : 'application/zip';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${build.artifactFilename.replace(/"/g, '')}"`);
    if (build.sha256Checksum) {
      res.setHeader('X-Checksum-Sha256', build.sha256Checksum);
    }
    res.sendFile(fullPath);
  });

  app.get('/api/downloads/:token/qr', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid download token.' });
    }
    const store = getStore();
    const build = store.builds.find((b) => b.downloadToken === token);
    if (!build) {
      return res.status(404).json({ error: 'Build not found.' });
    }
    const targetUrl = `${getBaseUrl(req)}/api/downloads/${token}`;
    try {
      const pngBuffer = await QRCode.toBuffer(targetUrl, {
        type: 'png',
        width: 360,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(pngBuffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });

  // Auth routes
  app.post('/api/auth/register', authLimiter, (req, res) => {
    const store = getStore();
    if (!store.settings.allowNewRegistrations) {
      return res.status(403).json({ error: 'New registrations are currently disabled by administrator.' });
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
    }
    const normalizedEmail = parsed.data.email.toLowerCase();
    if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const { salt, hash } = hashPassword(parsed.data.password);
    const now = new Date().toISOString();
    const user: UserRecord = {
      id: newId('usr'),
      fullName: parsed.data.fullName,
      email: normalizedEmail,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'user',
      status: 'active',
      emailVerified: false,
      avatarUrl: null,
      planId: 'free',
      subscriptionStatus: 'free',
      subscriptionExpiresAt: null,
      customMaxApps: null,
      customMaxBuildsPerMonth: null,
      buildsUsedThisMonth: 0,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      deletionRequestedAt: null,
    };
    store.users.push(user);
    saveStore();

    addNotification({
      userId: user.id,
      title: 'Welcome to APQORA',
      message: 'Your account is active on the Free plan. Create your first Android project from the dashboard.',
      type: 'account',
      link: '/dashboard/create',
    });

    const token = signSessionToken(user.id, user.role);
    const plan = getUserPlan(user);
    const quota = evaluateQuota({
      plan,
      currentAppCount: 0,
      buildsUsedThisMonth: 0,
    });
    res.status(201).json({ token, user: sanitizeUser(user), plan, quota });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid email and password.' });
    }
    const store = getStore();
    const user = store.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!user || !verifyPassword(parsed.data.password, user.passwordSalt, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account is suspended. Please contact support.' });
    }
    user.lastLoginAt = new Date().toISOString();
    saveStore();

    if (user.role === 'admin') {
      addAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        action: 'admin.login',
        targetType: 'user',
        targetId: user.id,
        details: 'Administrator signed in to APQORA console.',
      });
    }

    const token = signSessionToken(user.id, user.role);
    const plan = getUserPlan(user);
    const appCount = store.applications.filter((a) => a.userId === user.id).length;
    const quota = evaluateQuota({
      plan,
      currentAppCount: appCount,
      buildsUsedThisMonth: user.buildsUsedThisMonth,
      customMaxApps: user.customMaxApps,
      customMaxBuildsPerMonth: user.customMaxBuildsPerMonth,
    });
    res.json({ token, user: sanitizeUser(user), plan, quota });
  });

  // First-run admin setup/claim (atomic & locks once claimed unless ADMIN_PASSCODE matches)
  app.post('/api/auth/admin-setup', authLimiter, (req, res) => {
    const store = getStore();
    const hasAdmin = store.users.some((u) => u.role === 'admin');
    const envPasscode = process.env.ADMIN_PASSCODE || '';

    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      password: z.string().min(8).max(128),
      passcode: z.string().optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin setup input.' });
    }

    if (envPasscode.length > 0) {
      if (!safeTimingEqualString(parsed.data.passcode, envPasscode)) {
        return res.status(403).json({ error: 'Invalid administrator setup passcode.' });
      }
    } else if (hasAdmin) {
      return res.status(403).json({
        error: 'Initial administrator account has already been claimed. Sign in or configure ADMIN_PASSCODE on the server.',
      });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = store.users.find((u) => u.email.toLowerCase() === email);
    const { salt, hash } = hashPassword(parsed.data.password);
    const now = new Date().toISOString();

    let adminUser: UserRecord;
    if (existing) {
      existing.role = 'admin';
      existing.fullName = parsed.data.fullName;
      existing.passwordSalt = salt;
      existing.passwordHash = hash;
      existing.planId = 'enterprise';
      existing.subscriptionStatus = 'active';
      existing.updatedAt = now;
      existing.lastLoginAt = now;
      adminUser = existing;
    } else {
      adminUser = {
        id: newId('adm'),
        fullName: parsed.data.fullName,
        email,
        passwordHash: hash,
        passwordSalt: salt,
        role: 'admin',
        status: 'active',
        emailVerified: true,
        avatarUrl: null,
        planId: 'enterprise',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: null,
        customMaxApps: null,
        customMaxBuildsPerMonth: null,
        buildsUsedThisMonth: 0,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
        deletionRequestedAt: null,
      };
      store.users.push(adminUser);
    }
    saveStore();

    addAuditLog({
      actorId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'admin.claim',
      targetType: 'user',
      targetId: adminUser.id,
      details: hasAdmin
        ? 'Administrator provisioned via ADMIN_PASSCODE.'
        : 'Initial first-run administrator account claimed.',
    });

    const token = signSessionToken(adminUser.id, 'admin');
    const plan = getUserPlan(adminUser);
    res.status(201).json({ token, user: sanitizeUser(adminUser), plan });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const plan = getUserPlan(user);
    const appCount = store.applications.filter((a) => a.userId === user.id).length;
    const quota = evaluateQuota({
      plan,
      currentAppCount: appCount,
      buildsUsedThisMonth: user.buildsUsedThisMonth,
      customMaxApps: user.customMaxApps,
      customMaxBuildsPerMonth: user.customMaxBuildsPerMonth,
    });
    res.json({ user: sanitizeUser(user), plan, quota });
  });

  app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
    const schema = z.object({ email: z.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
    res.json({
      smtpConfigured,
      message: smtpConfigured
        ? 'If an account matches this email, password reset instructions have been queued.'
        : 'SMTP email delivery is not configured on this server yet. Contact your APQORA administrator to reset your password.',
    });
  });

  app.post('/api/auth/change-password', requireAuth, (req, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    }
    const user = req.authUser!;
    if (!verifyPassword(parsed.data.currentPassword, user.passwordSalt, user.passwordHash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    const { salt, hash } = hashPassword(parsed.data.newPassword);
    user.passwordSalt = salt;
    user.passwordHash = hash;
    user.updatedAt = new Date().toISOString();
    saveStore();
    res.json({ message: 'Password updated successfully.' });
  });

  app.patch('/api/profile', requireAuth, (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      avatarUrl: z.string().max(1_500_000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
    }
    const user = req.authUser!;
    user.fullName = parsed.data.fullName;
    if (parsed.data.avatarUrl !== undefined) {
      if (parsed.data.avatarUrl === null || parsed.data.avatarUrl.startsWith('data:image/png;base64,') || parsed.data.avatarUrl.startsWith('data:image/jpeg;base64,')) {
        user.avatarUrl = parsed.data.avatarUrl;
      }
    }
    user.updatedAt = new Date().toISOString();
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  app.post('/api/profile/request-deletion', requireAuth, (req, res) => {
    const user = req.authUser!;
    user.status = 'pending_deletion';
    user.deletionRequestedAt = new Date().toISOString();
    user.updatedAt = new Date().toISOString();
    saveStore();
    addNotification({
      userId: user.id,
      title: 'Account deletion requested',
      message: 'Your deletion request has been logged for administrator review.',
      type: 'account',
    });
    res.json({ user: sanitizeUser(user) });
  });

  // Live SSRF-protected website analysis
  app.post('/api/analyze', requireAuth, analyzeLimiter, async (req, res) => {
    const schema = z.object({ url: z.string().min(4).max(500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid website URL.' });
    }
    try {
      const settings = getStore().settings;
      const analysis = await analyzeWebsiteSafely(parsed.data.url, settings.requireHttpsUrls);
      res.json({ analysis });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Website analysis failed.' });
    }
  });

  // Dashboard overview (real DB aggregates only)
  app.get('/api/dashboard/overview', requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const userApps = store.applications.filter((a) => a.userId === user.id);
    const userBuilds = store.builds.filter((b) => b.userId === user.id);
    const plan = getUserPlan(user);
    const quota = evaluateQuota({
      plan,
      currentAppCount: userApps.length,
      buildsUsedThisMonth: user.buildsUsedThisMonth,
      customMaxApps: user.customMaxApps,
      customMaxBuildsPerMonth: user.customMaxBuildsPerMonth,
    });
    const totalDownloads = userApps.reduce((sum, a) => sum + a.totalDownloads, 0);
    const successfulApks = userBuilds.filter((b) => b.status === 'completed').length;
    const sourceReadyBuilds = userBuilds.filter((b) => b.status === 'awaiting_worker').length;
    const failedBuilds = userBuilds.filter((b) => b.status === 'failed').length;
    const unreadNotifications = store.notifications.filter((n) => n.userId === user.id && !n.read).length;

    res.json({
      stats: {
        totalApps: userApps.length,
        totalBuilds: userBuilds.length,
        successfulBuilds: successfulApks,
        sourceReadyBuilds,
        failedBuilds,
        totalDownloads,
        unreadNotifications,
      },
      plan,
      quota,
      recentBuilds: userBuilds.slice(0, 6),
      recentApps: userApps.slice(0, 4),
    });
  });

  // Applications CRUD
  app.get('/api/apps', requireAuth, (req, res) => {
    const apps = getStore().applications.filter((a) => a.userId === req.authUser!.id);
    res.json({ apps });
  });

  app.post('/api/apps', requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const parsed = appConfigSchema.safeParse(req.body?.config);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid app configuration.' });
    }
    const urlCheck = isValidWebsiteUrl(parsed.data.websiteUrl, store.settings.requireHttpsUrls);
    if (!urlCheck.valid || !urlCheck.normalized) {
      return res.status(400).json({ error: urlCheck.error || 'Invalid website URL.' });
    }

    const plan = getUserPlan(user);
    const userAppCount = store.applications.filter((a) => a.userId === user.id).length;
    const quota = evaluateQuota({
      plan,
      currentAppCount: userAppCount,
      buildsUsedThisMonth: user.buildsUsedThisMonth,
      customMaxApps: user.customMaxApps,
      customMaxBuildsPerMonth: user.customMaxBuildsPerMonth,
    });
    if (!quota.canCreateApp && user.role !== 'admin') {
      return res.status(403).json({
        error: `App limit reached (${quota.maxApps} max on ${plan.name} plan). Upgrade to create more apps.`,
      });
    }

    const config: AppConfig = {
      ...parsed.data,
      websiteUrl: urlCheck.normalized,
      iconDataUrl: parsed.data.iconDataUrl ?? null,
    };
    const planError = validatePlanConstraints(user, config);
    if (planError) {
      return res.status(403).json({ error: planError });
    }

    const now = new Date().toISOString();
    const newApp = {
      id: newId('app'),
      userId: user.id,
      config,
      latestAnalysis: req.body?.latestAnalysis ?? null,
      status: 'active' as const,
      disableReason: null,
      lastBuildId: null,
      lastBuildStatus: null,
      totalBuilds: 0,
      totalDownloads: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.applications.unshift(newApp);
    saveStore();
    res.status(201).json({ app: newApp });
  });

  app.get('/api/apps/:id', requireAuth, (req, res) => {
    const store = getStore();
    const appRec = store.applications.find((a) => a.id === req.params.id);
    if (!appRec) return res.status(404).json({ error: 'Application not found.' });
    if (appRec.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const builds = store.builds.filter((b) => b.appId === appRec.id);
    res.json({ app: appRec, builds });
  });

  app.patch('/api/apps/:id', requireAuth, (req, res) => {
    const store = getStore();
    const appRec = store.applications.find((a) => a.id === req.params.id);
    if (!appRec) return res.status(404).json({ error: 'Application not found.' });
    if (appRec.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const parsed = appConfigSchema.safeParse(req.body?.config);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid app configuration.' });
    }
    const config: AppConfig = {
      ...parsed.data,
      iconDataUrl: parsed.data.iconDataUrl ?? null,
    };
    const planError = validatePlanConstraints(req.authUser!, config);
    if (planError) {
      return res.status(403).json({ error: planError });
    }
    appRec.config = config;
    appRec.updatedAt = new Date().toISOString();
    saveStore();
    res.json({ app: appRec });
  });

  app.delete('/api/apps/:id', requireAuth, (req, res) => {
    const store = getStore();
    const idx = store.applications.findIndex((a) => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Application not found.' });
    const target = store.applications[idx];
    if (target.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }
    store.applications.splice(idx, 1);
    saveStore();
    res.json({ deleted: true });
  });

  // Trigger real Android project build (and honest worker check)
  app.post('/api/apps/:id/build', requireAuth, async (req, res) => {
    const store = getStore();
    const user = req.authUser!;
    const appRec = store.applications.find((a) => a.id === req.params.id);
    if (!appRec) return res.status(404).json({ error: 'Application not found.' });
    if (appRec.userId !== user.id && user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }
    if (appRec.status === 'disabled') {
      return res.status(403).json({ error: `This application is disabled: ${appRec.disableReason || 'Policy hold'}` });
    }

    const plan = getUserPlan(user);
    const userAppCount = store.applications.filter((a) => a.userId === user.id).length;
    const quota = evaluateQuota({
      plan,
      currentAppCount: userAppCount,
      buildsUsedThisMonth: user.buildsUsedThisMonth,
      customMaxApps: user.customMaxApps,
      customMaxBuildsPerMonth: user.customMaxBuildsPerMonth,
    });
    if (!quota.canTriggerBuild && user.role !== 'admin') {
      return res.status(403).json({
        error: `Monthly build quota reached (${quota.maxBuilds} builds on ${plan.name} plan).`,
      });
    }

    const buildId = newId('bld');
    const startedAt = new Date().toISOString();
    const probe = await probeEnvironment();

    const buildRecord = {
      id: buildId,
      appId: appRec.id,
      userId: appRec.userId,
      appName: appRec.config.appName,
      packageName: appRec.config.packageName,
      versionName: appRec.config.versionName,
      versionCode: appRec.config.versionCode,
      websiteUrl: appRec.config.websiteUrl,
      permissions: appRec.config.permissions,
      status: 'initializing' as const,
      artifactType: null as 'signed_apk' | 'gradle_project_zip' | null,
      artifactFilename: null as string | null,
      artifactRelativePath: null as string | null,
      artifactSizeBytes: null as number | null,
      sha256Checksum: null as string | null,
      downloadToken: null as string | null,
      downloadUrl: null as string | null,
      downloadCount: 0,
      lastDownloadedAt: null as string | null,
      workerMode: (probe.canCompileRealApk ? 'android_sdk_worker' : 'source_generator_only') as
        | 'android_sdk_worker'
        | 'source_generator_only',
      logs: [],
      errorMessage: null as string | null,
      startedAt,
      completedAt: null as string | null,
      createdAt: startedAt,
    };

    try {
      const result = await generateAndroidProjectZip(buildId, appRec.config);
      const token = crypto.randomBytes(18).toString('base64url');
      const permanentUrl = `${getBaseUrl(req)}/api/downloads/${token}`;

      const completedBuild = {
        ...buildRecord,
        // Honest status: awaiting_worker when Android SDK/Gradle/Keystore are unavailable
        status: 'awaiting_worker' as const,
        artifactType: 'gradle_project_zip' as const,
        artifactFilename: result.filename,
        artifactRelativePath: result.relativePath,
        artifactSizeBytes: result.sizeBytes,
        sha256Checksum: result.sha256Checksum,
        downloadToken: token,
        downloadUrl: permanentUrl,
        logs: result.logs,
        completedAt: new Date().toISOString(),
      };

      store.builds.unshift(completedBuild);
      appRec.lastBuildId = completedBuild.id;
      appRec.lastBuildStatus = completedBuild.status;
      appRec.totalBuilds += 1;
      appRec.updatedAt = completedBuild.completedAt;
      user.buildsUsedThisMonth += 1;
      saveStore();

      addNotification({
        userId: appRec.userId,
        title: `Project ready: ${appRec.config.appName} v${appRec.config.versionName}`,
        message: 'Kotlin/Gradle project ZIP generated with permanent download link and QR code. Connect an Android SDK worker or run GitHub Actions to compile the signed APK.',
        type: 'build',
        link: `/dashboard/builds/${completedBuild.id}`,
      });

      res.status(201).json({ build: completedBuild, probe });
    } catch (err) {
      const failedBuild = {
        ...buildRecord,
        status: 'failed' as const,
        errorMessage: err instanceof Error ? err.message : 'Build generation failed.',
        logs: [
          {
            timestamp: new Date().toISOString(),
            level: 'error' as const,
            stage: 'generator',
            message: err instanceof Error ? err.message : 'Build generation failed.',
          },
        ],
        completedAt: new Date().toISOString(),
      };
      store.builds.unshift(failedBuild);
      appRec.lastBuildId = failedBuild.id;
      appRec.lastBuildStatus = 'failed';
      appRec.totalBuilds += 1;
      saveStore();
      res.status(500).json({ error: failedBuild.errorMessage, build: failedBuild });
    }
  });

  app.get('/api/builds', requireAuth, (req, res) => {
    const builds = getStore().builds.filter((b) => b.userId === req.authUser!.id);
    res.json({ builds });
  });

  app.get('/api/builds/:id', requireAuth, (req, res) => {
    const build = getStore().builds.find((b) => b.id === req.params.id);
    if (!build) return res.status(404).json({ error: 'Build not found.' });
    if (build.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }
    res.json({ build });
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req, res) => {
    const notifications = getStore().notifications.filter((n) => n.userId === req.authUser!.id);
    res.json({ notifications });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
    const store = getStore();
    const item = store.notifications.find((n) => n.id === req.params.id && n.userId === req.authUser!.id);
    if (item) {
      item.read = true;
      saveStore();
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req, res) => {
    const store = getStore();
    for (const item of store.notifications) {
      if (item.userId === req.authUser!.id) item.read = true;
    }
    saveStore();
    res.json({ ok: true });
  });

  // Payments & Plan Upgrade Requests (honest: never auto-marks paid without provider confirmation)
  app.get('/api/payments', requireAuth, (req, res) => {
    const payments = getStore().payments.filter((p) => p.userId === req.authUser!.id);
    res.json({ payments });
  });

  app.post('/api/payments/request-upgrade', requireAuth, (req, res) => {
    const schema = z.object({
      planId: z.string().min(1).max(40),
      billingCycle: z.enum(['monthly', 'yearly']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Select a valid plan and billing cycle.' });
    }
    const store = getStore();
    const targetPlan = store.plans.find((p) => p.id === parsed.data.planId && p.isActive);
    if (!targetPlan) {
      return res.status(404).json({ error: 'Selected plan not found.' });
    }
    const user = req.authUser!;
    const amountUsd = parsed.data.billingCycle === 'yearly'
      ? targetPlan.priceYearlyUsd
      : targetPlan.priceMonthlyUsd;

    if (amountUsd === 0) {
      user.planId = targetPlan.id;
      user.subscriptionStatus = 'free';
      user.updatedAt = new Date().toISOString();
      saveStore();
      return res.json({ upgraded: true, plan: targetPlan, message: `Switched to ${targetPlan.name} plan.` });
    }

    const providerConfigured = Boolean(process.env.PAYMENT_PROVIDER_SECRET);
    const payment = {
      id: newId('pay'),
      userId: user.id,
      planId: targetPlan.id,
      amountUsd,
      currency: targetPlan.currency,
      status: 'pending_verification' as const,
      provider: providerConfigured ? 'configured_provider' : 'unconfigured_manual_review',
      providerReference: null,
      createdAt: new Date().toISOString(),
    };
    store.payments.unshift(payment);
    saveStore();

    addNotification({
      userId: user.id,
      title: `Upgrade request pending: ${targetPlan.name}`,
      message: providerConfigured
        ? 'Awaiting verified payment confirmation.'
        : 'Payment provider is not connected yet. Your upgrade request is queued for administrator verification.',
      type: 'subscription',
      link: '/dashboard/billing',
    });

    res.status(202).json({
      upgraded: false,
      payment,
      providerConfigured,
      message: providerConfigured
        ? 'Upgrade request recorded. Complete payment to activate.'
        : 'No payment provider is configured yet. Request logged as pending_verification for admin review—no payment was simulated.',
    });
  });

  // Public environment readiness summary (for Dashboard notices, no secrets)
  app.get('/api/environment/status', requireAuth, async (_req, res) => {
    const probe = await probeEnvironment();
    res.json({
      canCompileRealApk: probe.canCompileRealApk,
      canSignReleaseApk: probe.canSignReleaseApk,
      checkedAt: probe.checkedAt,
    });
  });

  // ================= ADMIN ROUTES =================
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    const store = getStore();
    const probe = await probeEnvironment();
    const verifiedRevenue = store.payments
      .filter((p) => p.status === 'verified')
      .reduce((sum, p) => sum + p.amountUsd, 0);
    const totalDownloads = store.downloadEvents.length;
    const activeSubscriptions = store.users.filter((u) => u.subscriptionStatus === 'active').length;

    res.json({
      stats: {
        totalUsers: store.users.length,
        activeUsers: store.users.filter((u) => u.status === 'active').length,
        totalApps: store.applications.length,
        totalBuilds: store.builds.length,
        completedApks: store.builds.filter((b) => b.status === 'completed').length,
        sourceReadyBuilds: store.builds.filter((b) => b.status === 'awaiting_worker').length,
        queuedBuilds: store.builds.filter((b) => b.status === 'queued' || b.status === 'pending').length,
        failedBuilds: store.builds.filter((b) => b.status === 'failed').length,
        totalDownloads,
        verifiedRevenueUsd: verifiedRevenue,
        activeSubscriptions,
        openInquiries: store.inquiries.filter((i) => !i.resolved).length,
      },
      probe,
      recentAuditLogs: store.auditLogs.slice(0, 10),
    });
  });

  app.get('/api/admin/workers', requireAdmin, async (_req, res) => {
    const probe = await probeEnvironment();
    res.json({ probe });
  });

  app.get('/api/admin/users', requireAdmin, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const store = getStore();
    const users = store.users
      .filter((u) => !q || u.email.toLowerCase().includes(q) || u.fullName.toLowerCase().includes(q))
      .map((u) => ({
        ...sanitizeUser(u),
        appCount: store.applications.filter((a) => a.userId === u.id).length,
        buildCount: store.builds.filter((b) => b.userId === u.id).length,
      }));
    res.json({ users });
  });

  app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
    const schema = z.object({
      status: z.enum(['active', 'suspended']).optional(),
      planId: z.string().min(1).max(40).optional(),
      customMaxApps: z.number().int().min(0).max(10000).nullable().optional(),
      customMaxBuildsPerMonth: z.number().int().min(0).max(100000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user update payload.' });
    }
    const store = getStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    if (parsed.data.status) target.status = parsed.data.status;
    if (parsed.data.planId && store.plans.some((p) => p.id === parsed.data.planId)) {
      target.planId = parsed.data.planId;
      target.subscriptionStatus = parsed.data.planId === 'free' ? 'free' : 'active';
    }
    if (parsed.data.customMaxApps !== undefined) target.customMaxApps = parsed.data.customMaxApps;
    if (parsed.data.customMaxBuildsPerMonth !== undefined) {
      target.customMaxBuildsPerMonth = parsed.data.customMaxBuildsPerMonth;
    }
    target.updatedAt = new Date().toISOString();
    saveStore();

    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.user.update',
      targetType: 'user',
      targetId: target.id,
      details: `Updated status=${target.status}, plan=${target.planId}`,
    });
    res.json({ user: sanitizeUser(target) });
  });

  app.get('/api/admin/apps', requireAdmin, (_req, res) => {
    const store = getStore();
    const apps = store.applications.map((a) => {
      const owner = store.users.find((u) => u.id === a.userId);
      return { ...a, ownerEmail: owner?.email || 'unknown' };
    });
    res.json({ apps });
  });

  app.patch('/api/admin/apps/:id', requireAdmin, (req, res) => {
    const schema = z.object({
      status: z.enum(['active', 'disabled']),
      disableReason: z.string().max(300).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status payload.' });
    const store = getStore();
    const target = store.applications.find((a) => a.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Application not found.' });
    target.status = parsed.data.status;
    target.disableReason = parsed.data.status === 'disabled' ? (parsed.data.disableReason || 'Disabled by administrator') : null;
    target.updatedAt = new Date().toISOString();
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: `admin.app.${target.status}`,
      targetType: 'application',
      targetId: target.id,
      details: target.disableReason || 'Application re-enabled.',
    });
    res.json({ app: target });
  });

  app.get('/api/admin/builds', requireAdmin, (_req, res) => {
    res.json({ builds: getStore().builds });
  });

  app.post('/api/admin/builds/:id/retry', requireAdmin, async (req, res) => {
    const store = getStore();
    const existing = store.builds.find((b) => b.id === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Build not found.' });
    const appRec = store.applications.find((a) => a.id === existing.appId);
    if (!appRec) return res.status(404).json({ error: 'Parent application no longer exists.' });

    const newBuildId = newId('bld');
    try {
      const result = await generateAndroidProjectZip(newBuildId, appRec.config);
      const token = crypto.randomBytes(18).toString('base64url');
      const now = new Date().toISOString();
      const retried = {
        ...existing,
        id: newBuildId,
        status: 'awaiting_worker' as const,
        artifactType: 'gradle_project_zip' as const,
        artifactFilename: result.filename,
        artifactRelativePath: result.relativePath,
        artifactSizeBytes: result.sizeBytes,
        sha256Checksum: result.sha256Checksum,
        downloadToken: token,
        downloadUrl: `${getBaseUrl(req)}/api/downloads/${token}`,
        downloadCount: 0,
        lastDownloadedAt: null,
        logs: result.logs,
        errorMessage: null,
        startedAt: now,
        completedAt: now,
        createdAt: now,
      };
      store.builds.unshift(retried);
      appRec.lastBuildId = retried.id;
      appRec.lastBuildStatus = retried.status;
      appRec.totalBuilds += 1;
      saveStore();
      addAuditLog({
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'admin.build.retry',
        targetType: 'build',
        targetId: retried.id,
        details: `Retried build from ${existing.id}`,
      });
      res.status(201).json({ build: retried });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Retry failed.' });
    }
  });

  app.post('/api/admin/builds/:id/cancel', requireAdmin, (req, res) => {
    const store = getStore();
    const target = store.builds.find((b) => b.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Build not found.' });
    target.status = 'cancelled';
    target.completedAt = new Date().toISOString();
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.build.cancel',
      targetType: 'build',
      targetId: target.id,
      details: 'Build cancelled by administrator.',
    });
    res.json({ build: target });
  });

  app.get('/api/admin/downloads', requireAdmin, (_req, res) => {
    res.json({ events: getStore().downloadEvents });
  });

  app.get('/api/admin/plans', requireAdmin, (_req, res) => {
    res.json({ plans: getStore().plans });
  });

  const planSchema = z.object({
    id: z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/),
    name: z.string().trim().min(2).max(60),
    tagline: z.string().trim().max(160),
    priceMonthlyUsd: z.number().min(0).max(100000),
    priceYearlyUsd: z.number().min(0).max(1000000),
    currency: z.string().trim().min(3).max(6),
    maxApps: z.number().int().min(0).max(100000),
    maxBuildsPerMonth: z.number().int().min(0).max(1000000),
    isPublic: z.boolean(),
    isActive: z.boolean(),
    features: z.object({
      customBranding: z.boolean(),
      customSplash: z.boolean(),
      advancedPermissions: z.boolean(),
      pushNotifications: z.boolean(),
      deepLinks: z.boolean(),
      priorityQueue: z.boolean(),
      teamAccess: z.boolean(),
      dedicatedWorker: z.boolean(),
      versionHistory: z.boolean(),
    }),
    highlights: z.array(z.string().max(140)).max(10),
  });

  app.post('/api/admin/plans', requireAdmin, (req, res) => {
    const parsed = planSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan details.' });
    }
    const store = getStore();
    if (store.plans.some((p) => p.id === parsed.data.id)) {
      return res.status(409).json({ error: 'A plan with this ID already exists.' });
    }
    const plan: PlanRecord = { ...parsed.data, updatedAt: new Date().toISOString() };
    store.plans.push(plan);
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.plan.create',
      targetType: 'plan',
      targetId: plan.id,
      details: `Created plan ${plan.name} ($${plan.priceMonthlyUsd}/mo)`,
    });
    res.status(201).json({ plan });
  });

  app.patch('/api/admin/plans/:id', requireAdmin, (req, res) => {
    const parsed = planSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan update.' });
    }
    const store = getStore();
    const target = store.plans.find((p) => p.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Plan not found.' });
    Object.assign(target, parsed.data, { updatedAt: new Date().toISOString() });
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.plan.update',
      targetType: 'plan',
      targetId: target.id,
      details: `Updated plan ${target.name} ($${target.priceMonthlyUsd}/mo, ${target.maxApps} apps)`,
    });
    res.json({ plan: target });
  });

  app.delete('/api/admin/plans/:id', requireAdmin, (req, res) => {
    if (req.params.id === 'free') {
      return res.status(400).json({ error: 'The default Free plan cannot be deleted.' });
    }
    const store = getStore();
    const idx = store.plans.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Plan not found.' });
    const [removed] = store.plans.splice(idx, 1);
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.plan.delete',
      targetType: 'plan',
      targetId: removed.id,
      details: `Removed plan ${removed.name}`,
    });
    res.json({ deleted: true });
  });

  app.get('/api/admin/payments', requireAdmin, (_req, res) => {
    const store = getStore();
    const payments = store.payments.map((p) => ({
      ...p,
      userEmail: store.users.find((u) => u.id === p.userId)?.email || 'unknown',
    }));
    res.json({ payments });
  });

  app.post('/api/admin/payments/:id/review', requireAdmin, (req, res) => {
    const schema = z.object({
      decision: z.enum(['verified', 'failed']),
      providerReference: z.string().trim().max(120).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid payment review payload.' });
    const store = getStore();
    const payment = store.payments.find((p) => p.id === req.params.id);
    if (!payment) return res.status(404).json({ error: 'Payment record not found.' });

    if (parsed.data.decision === 'verified' && !parsed.data.providerReference) {
      return res.status(400).json({ error: 'Provide a verified payment/invoice reference before approving.' });
    }

    payment.status = parsed.data.decision;
    payment.providerReference = parsed.data.providerReference || null;

    const user = store.users.find((u) => u.id === payment.userId);
    if (user && parsed.data.decision === 'verified') {
      user.planId = payment.planId;
      user.subscriptionStatus = 'active';
      user.subscriptionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      addNotification({
        userId: user.id,
        title: `Subscription activated: ${payment.planId.toUpperCase()}`,
        message: `Verified payment reference ${payment.providerReference}. Your plan limits are now active.`,
        type: 'subscription',
        link: '/dashboard/billing',
      });
    }
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: `admin.payment.${parsed.data.decision}`,
      targetType: 'payment',
      targetId: payment.id,
      details: parsed.data.providerReference || 'Marked failed/rejected.',
    });
    res.json({ payment });
  });

  app.get('/api/admin/inquiries', requireAdmin, (_req, res) => {
    res.json({ inquiries: getStore().inquiries });
  });

  app.patch('/api/admin/inquiries/:id', requireAdmin, (req, res) => {
    const store = getStore();
    const item = store.inquiries.find((i) => i.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Inquiry not found.' });
    item.resolved = Boolean(req.body?.resolved);
    saveStore();
    res.json({ inquiry: item });
  });

  app.get('/api/admin/audit-logs', requireAdmin, (_req, res) => {
    res.json({ logs: getStore().auditLogs });
  });

  app.get('/api/admin/settings', requireAdmin, (_req, res) => {
    res.json({ settings: getStore().settings });
  });

  app.patch('/api/admin/settings', requireAdmin, (req, res) => {
    const schema = z.object({
      platformName: z.string().trim().min(2).max(40).optional(),
      companyName: z.string().trim().min(2).max(60).optional(),
      tagline: z.string().trim().min(4).max(120).optional(),
      supportEmail: z.string().trim().email().optional(),
      maintenanceMode: z.boolean().optional(),
      maintenanceMessage: z.string().trim().max(300).optional(),
      allowNewRegistrations: z.boolean().optional(),
      requireHttpsUrls: z.boolean().optional(),
      maxUploadSizeMb: z.number().int().min(1).max(20).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid settings payload.' });
    const store = getStore();
    Object.assign(store.settings, parsed.data, { updatedAt: new Date().toISOString() });
    saveStore();
    addAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.settings.update',
      targetType: 'settings',
      targetId: 'platform',
      details: `Updated settings (${Object.keys(parsed.data).join(', ')})`,
    });
    res.json({ settings: store.settings });
  });

  // Unknown API route returns JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware OR production static build
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`APQORA (HackifyPro) server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start APQORA server:', err);
  process.exit(1);
});
