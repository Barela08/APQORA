export type UserRole = 'user' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'pending_deletion';
export type BuildStatus =
  | 'pending'
  | 'queued'
  | 'initializing'
  | 'building'
  | 'signing'
  | 'validating'
  | 'completed'
  | 'awaiting_worker'
  | 'failed'
  | 'cancelled';

export interface PermissionDefinition {
  id: PermissionKey;
  androidPermission: string;
  label: string;
  description: string;
  whyNeeded: string;
  requiresRuntime: boolean;
  minPlan: PlanId;
  category: 'hardware' | 'media' | 'network' | 'system';
}

export type PermissionKey =
  | 'internet'
  | 'camera'
  | 'microphone'
  | 'location'
  | 'notifications'
  | 'file_access'
  | 'media_access'
  | 'network_state'
  | 'vibrate'
  | 'biometric';

export type PlanId = 'free' | 'pro' | 'business' | 'enterprise';

export interface PlanFeatures {
  customBranding: boolean;
  customSplash: boolean;
  advancedPermissions: boolean;
  pushNotifications: boolean;
  deepLinks: boolean;
  priorityQueue: boolean;
  teamAccess: boolean;
  dedicatedWorker: boolean;
  versionHistory: boolean;
}

export interface PlanRecord {
  id: PlanId | string;
  name: string;
  tagline: string;
  priceMonthlyUsd: number;
  priceYearlyUsd: number;
  currency: string;
  maxApps: number;
  maxBuildsPerMonth: number;
  isPublic: boolean;
  isActive: boolean;
  features: PlanFeatures;
  highlights: string[];
  updatedAt: string;
}

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  avatarUrl: string | null;
  planId: string;
  subscriptionStatus: 'active' | 'expired' | 'pending_payment' | 'free';
  subscriptionExpiresAt: string | null;
  customMaxApps: number | null;
  customMaxBuildsPerMonth: number | null;
  buildsUsedThisMonth: number;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  deletionRequestedAt: string | null;
}

export type PublicUser = Omit<UserRecord, 'passwordHash' | 'passwordSalt'>;

export interface WebsiteAnalysis {
  requestedUrl: string;
  finalUrl: string;
  isHttps: boolean;
  sslValid: boolean;
  statusCode: number;
  redirectChain: string[];
  title: string;
  description: string;
  faviconUrl: string | null;
  themeColor: string | null;
  ogImage: string | null;
  responseTimeMs: number;
  contentType: string;
  analyzedAt: string;
  warnings: string[];
}

export interface AppConfig {
  websiteUrl: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  orientation: 'portrait' | 'landscape' | 'sensor';
  statusBarStyle: 'light' | 'dark' | 'auto';
  statusBarColor: string;
  navigationBarColor: string;
  themeMode: 'light' | 'dark' | 'system';
  splashBgColor: string;
  splashDurationMs: number;
  splashTagline: string;
  iconDataUrl: string | null;
  permissions: PermissionKey[];
  externalLinkHandling: 'in_app_browser' | 'system_browser' | 'block';
  backButtonBehavior: 'history_then_exit' | 'confirm_exit' | 'reload_home';
  fileUploadEnabled: boolean;
  fileDownloadEnabled: boolean;
  shareSheetEnabled: boolean;
  pullToRefreshEnabled: boolean;
  deepLinkScheme: string;
  deepLinkHost: string;
  offlineMessage: string;
  loadingIndicator: 'progress_bar' | 'spinner' | 'none';
  pushNotificationsEnabled: boolean;
  allowedOrigins: string[];
}

export interface ApplicationRecord {
  id: string;
  userId: string;
  config: AppConfig;
  latestAnalysis: WebsiteAnalysis | null;
  status: 'active' | 'disabled';
  disableReason: string | null;
  lastBuildId: string | null;
  lastBuildStatus: BuildStatus | null;
  totalBuilds: number;
  totalDownloads: number;
  createdAt: string;
  updatedAt: string;
}

export interface BuildLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  stage: string;
  message: string;
}

export interface BuildRecord {
  id: string;
  appId: string;
  userId: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  websiteUrl: string;
  permissions: PermissionKey[];
  status: BuildStatus;
  artifactType: 'signed_apk' | 'gradle_project_zip' | null;
  artifactFilename: string | null;
  artifactRelativePath: string | null;
  artifactSizeBytes: number | null;
  sha256Checksum: string | null;
  downloadToken: string | null;
  downloadUrl: string | null;
  downloadCount: number;
  lastDownloadedAt: string | null;
  workerMode: 'android_sdk_worker' | 'source_generator_only';
  logs: BuildLogEntry[];
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface DownloadEventRecord {
  id: string;
  buildId: string;
  appId: string;
  userId: string;
  token: string;
  downloadedAt: string;
  userAgent: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'build' | 'subscription' | 'account' | 'system';
  read: boolean;
  link: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  planId: string;
  amountUsd: number;
  currency: string;
  status: 'pending_verification' | 'verified' | 'failed' | 'cancelled';
  provider: string;
  providerReference: string | null;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  fullName: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  createdAt: string;
  resolved: boolean;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface PlatformSettings {
  platformName: string;
  companyName: string;
  tagline: string;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewRegistrations: boolean;
  requireHttpsUrls: boolean;
  maxUploadSizeMb: number;
  updatedAt: string;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  category: 'build_worker' | 'signing' | 'database' | 'push' | 'payments' | 'email' | 'security';
  configured: boolean;
  detail: string;
  requiredEnvVars: string[];
  setupSteps: string[];
}

export interface EnvironmentProbeResult {
  checkedAt: string;
  nodeVersion: string;
  platform: string;
  canCompileRealApk: boolean;
  canSignReleaseApk: boolean;
  integrations: IntegrationStatus[];
}

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  {
    id: 'internet',
    androidPermission: 'android.permission.INTERNET',
    label: 'Internet Access',
    description: 'Loads your website pages, styles, APIs, and web assets inside WebView.',
    whyNeeded: 'Required by every website-backed Android app to reach your server.',
    requiresRuntime: false,
    minPlan: 'free',
    category: 'network',
  },
  {
    id: 'network_state',
    androidPermission: 'android.permission.ACCESS_NETWORK_STATE',
    label: 'Network Connectivity Check',
    description: 'Detects offline state to display your custom fallback screen cleanly.',
    whyNeeded: 'Prevents raw browser error pages when a device loses signal.',
    requiresRuntime: false,
    minPlan: 'free',
    category: 'network',
  },
  {
    id: 'camera',
    androidPermission: 'android.permission.CAMERA',
    label: 'Camera',
    description: 'Allows your website to capture photos, scan QR codes, or start video calls.',
    whyNeeded: 'Requested at runtime only when your site invokes WebRTC or camera upload.',
    requiresRuntime: true,
    minPlan: 'pro',
    category: 'hardware',
  },
  {
    id: 'microphone',
    androidPermission: 'android.permission.RECORD_AUDIO',
    label: 'Microphone',
    description: 'Enables voice recording, audio uploads, and real-time voice/video calls.',
    whyNeeded: 'Requested at runtime only when your site calls getUserMedia audio.',
    requiresRuntime: true,
    minPlan: 'pro',
    category: 'hardware',
  },
  {
    id: 'location',
    androidPermission: 'android.permission.ACCESS_FINE_LOCATION',
    label: 'Precise Location',
    description: 'Provides GPS coordinates for maps, delivery tracking, and store locators.',
    whyNeeded: 'Requested at runtime only when your website calls navigator.geolocation.',
    requiresRuntime: true,
    minPlan: 'pro',
    category: 'hardware',
  },
  {
    id: 'notifications',
    androidPermission: 'android.permission.POST_NOTIFICATIONS',
    label: 'Push Notifications',
    description: 'Android 13+ runtime permission to show native FCM notifications.',
    whyNeeded: 'Requires Firebase Cloud Messaging configuration on your app & server.',
    requiresRuntime: true,
    minPlan: 'pro',
    category: 'system',
  },
  {
    id: 'file_access',
    androidPermission: 'android.permission.READ_EXTERNAL_STORAGE',
    label: 'File Selection & Upload',
    description: 'Supports <input type="file"> document pickers and downloads via DownloadManager.',
    whyNeeded: 'Scoped to Android 12 and below; modern Android uses system photo/file pickers.',
    requiresRuntime: true,
    minPlan: 'free',
    category: 'media',
  },
  {
    id: 'media_access',
    androidPermission: 'android.permission.READ_MEDIA_IMAGES',
    label: 'Media Library Access',
    description: 'Lets users pick photos from the Android 13+ gallery for uploads.',
    whyNeeded: 'Needed only if your website offers media galleries or profile photo uploads.',
    requiresRuntime: true,
    minPlan: 'pro',
    category: 'media',
  },
  {
    id: 'vibrate',
    androidPermission: 'android.permission.VIBRATE',
    label: 'Haptic Feedback',
    description: 'Triggers subtle device vibration via the origin-restricted APQORA bridge.',
    whyNeeded: 'Enhances mobile feedback for confirmations and interactive alerts.',
    requiresRuntime: false,
    minPlan: 'free',
    category: 'system',
  },
  {
    id: 'biometric',
    androidPermission: 'android.permission.USE_BIOMETRIC',
    label: 'Biometric Prompt',
    description: 'Declares support for fingerprint/face confirmation in native extensions.',
    whyNeeded: 'Optional capability for apps adding biometric verification in Android Studio.',
    requiresRuntime: false,
    minPlan: 'business',
    category: 'system',
  },
];

export const PLAN_RANK: Record<string, number> = {
  free: 0,
  pro: 1,
  business: 2,
  enterprise: 3,
};
