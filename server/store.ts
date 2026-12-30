import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ApplicationRecord,
  AuditLogRecord,
  BuildRecord,
  ContactInquiry,
  DownloadEventRecord,
  NotificationRecord,
  PaymentRecord,
  PlanRecord,
  PlatformSettings,
  PublicUser,
  UserRecord,
} from '../src/lib/types';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const ARTIFACTS_DIR = path.join(DATA_DIR, 'artifacts');
const STORE_FILE = path.join(DATA_DIR, 'apqora-store.json');

export interface ApqoraStore {
  users: UserRecord[];
  plans: PlanRecord[];
  applications: ApplicationRecord[];
  builds: BuildRecord[];
  downloadEvents: DownloadEventRecord[];
  notifications: NotificationRecord[];
  payments: PaymentRecord[];
  inquiries: ContactInquiry[];
  auditLogs: AuditLogRecord[];
  settings: PlatformSettings;
}

function createInitialPlans(): PlanRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'free',
      name: 'Free',
      tagline: 'For evaluating APQORA on a single website',
      priceMonthlyUsd: 0,
      priceYearlyUsd: 0,
      currency: 'USD',
      maxApps: 1,
      maxBuildsPerMonth: 3,
      isPublic: true,
      isActive: true,
      features: {
        customBranding: false,
        customSplash: false,
        advancedPermissions: false,
        pushNotifications: false,
        deepLinks: false,
        priorityQueue: false,
        teamAccess: false,
        dedicatedWorker: false,
        versionHistory: true,
      },
      highlights: [
        '1 Android application',
        '3 builds per month',
        'Standard WebView permissions',
        'Permanent download link & QR code',
      ],
      updatedAt: now,
    },
    {
      id: 'pro',
      name: 'Pro',
      tagline: 'For founders and product teams shipping live apps',
      priceMonthlyUsd: 29,
      priceYearlyUsd: 290,
      currency: 'USD',
      maxApps: 10,
      maxBuildsPerMonth: 50,
      isPublic: true,
      isActive: true,
      features: {
        customBranding: true,
        customSplash: true,
        advancedPermissions: true,
        pushNotifications: true,
        deepLinks: true,
        priorityQueue: true,
        teamAccess: false,
        dedicatedWorker: false,
        versionHistory: true,
      },
      highlights: [
        'Up to 10 Android applications',
        '50 builds per month',
        'Camera, Microphone, Location & Push permissions',
        'Custom app icon, splash screen & deep links',
      ],
      updatedAt: now,
    },
    {
      id: 'business',
      name: 'Business',
      tagline: 'For agencies and multi-brand organizations',
      priceMonthlyUsd: 79,
      priceYearlyUsd: 790,
      currency: 'USD',
      maxApps: 50,
      maxBuildsPerMonth: 250,
      isPublic: true,
      isActive: true,
      features: {
        customBranding: true,
        customSplash: true,
        advancedPermissions: true,
        pushNotifications: true,
        deepLinks: true,
        priorityQueue: true,
        teamAccess: true,
        dedicatedWorker: false,
        versionHistory: true,
      },
      highlights: [
        'Up to 50 Android applications',
        '250 builds per month',
        'All supported runtime & biometric permissions',
        'Team access & priority support',
      ],
      updatedAt: now,
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      tagline: 'For dedicated build clusters and custom SLAs',
      priceMonthlyUsd: 249,
      priceYearlyUsd: 2490,
      currency: 'USD',
      maxApps: 500,
      maxBuildsPerMonth: 2000,
      isPublic: true,
      isActive: true,
      features: {
        customBranding: true,
        customSplash: true,
        advancedPermissions: true,
        pushNotifications: true,
        deepLinks: true,
        priorityQueue: true,
        teamAccess: true,
        dedicatedWorker: true,
        versionHistory: true,
      },
      highlights: [
        '500 Android applications & 2,000 monthly builds',
        'Dedicated Linux Android SDK build workers',
        'Custom keystore vault & security reviews',
        'Direct engineering support from HackifyPro',
      ],
      updatedAt: now,
    },
  ];
}

function createDefaultStore(): ApqoraStore {
  return {
    users: [],
    plans: createInitialPlans(),
    applications: [],
    builds: [],
    downloadEvents: [],
    notifications: [],
    payments: [],
    inquiries: [],
    auditLogs: [],
    settings: {
      platformName: 'APQORA',
      companyName: 'HackifyPro',
      tagline: 'Turn Any Website Into an Android App.',
      supportEmail: 'support@hackifypro.com',
      maintenanceMode: false,
      maintenanceMessage: 'APQORA is undergoing scheduled maintenance. Please check back shortly.',
      allowNewRegistrations: true,
      requireHttpsUrls: true,
      maxUploadSizeMb: 2,
      updatedAt: new Date().toISOString(),
    },
  };
}

let cachedStore: ApqoraStore | null = null;

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(ARTIFACTS_DIR)) {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  }
}

export function getStore(): ApqoraStore {
  if (cachedStore) return cachedStore;
  ensureDirs();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ApqoraStore>;
      const fallback = createDefaultStore();
      cachedStore = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : fallback.plans,
        applications: Array.isArray(parsed.applications) ? parsed.applications : [],
        builds: Array.isArray(parsed.builds) ? parsed.builds : [],
        downloadEvents: Array.isArray(parsed.downloadEvents) ? parsed.downloadEvents : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        settings: parsed.settings ? { ...fallback.settings, ...parsed.settings } : fallback.settings,
      };
      return cachedStore;
    } catch {
      // Corrupt store file fallback — do not crash boot
    }
  }
  cachedStore = createDefaultStore();
  saveStore();
  return cachedStore;
}

export function saveStore(): void {
  ensureDirs();
  const store = cachedStore ?? createDefaultStore();
  const tmpFile = `${STORE_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function sanitizeUser(user: UserRecord): PublicUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...rest } = user;
  return rest;
}

export function addNotification(params: {
  userId: string;
  title: string;
  message: string;
  type: NotificationRecord['type'];
  link?: string | null;
}): NotificationRecord {
  const store = getStore();
  const notification: NotificationRecord = {
    id: newId('ntf'),
    userId: params.userId,
    title: params.title,
    message: params.message,
    type: params.type,
    read: false,
    link: params.link ?? null,
    createdAt: new Date().toISOString(),
  };
  store.notifications.unshift(notification);
  if (store.notifications.length > 1000) {
    store.notifications = store.notifications.slice(0, 1000);
  }
  saveStore();
  return notification;
}

export function addAuditLog(params: {
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): AuditLogRecord {
  const store = getStore();
  const entry: AuditLogRecord = {
    id: newId('aud'),
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    details: params.details,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 2000) {
    store.auditLogs = store.auditLogs.slice(0, 2000);
  }
  saveStore();
  return entry;
}
