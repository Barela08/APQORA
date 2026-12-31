export type UserRole = 'user' | 'support_admin' | 'admin' | 'super_admin';
export type AdminRoleType = 'support_admin' | 'admin' | 'super_admin';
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
  category: 'hardware' | 'media' | 'network' | 'system';
}

export type PermissionKey =
  | 'internet'
  | 'camera'
  | 'microphone'
  | 'location'
  | 'contacts'
  | 'notifications'
  | 'file_access'
  | 'media_access'
  | 'network_state'
  | 'vibrate'
  | 'biometric';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  providerIds: string[];
  customMaxApps: number | null;
  customMaxBuildsPerMonth: number | null;
  buildsUsedThisMonth: number;
  totalApps: number;
  totalDownloads: number;
  deletionRequestedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminRoleRecord {
  uid: string;
  email: string;
  role: AdminRoleType;
  assignedBy: string;
  assignedAt: string;
}

export interface AdminNoteRecord {
  id: string;
  userId: string;
  authorId: string;
  authorEmail: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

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
  ownerEmail: string;
  appName: string;
  packageName: string;
  websiteUrl: string;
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
  artifactSizeBytes: number | null;
  sha256Checksum: string | null;
  downloadToken: string | null;
  downloadUrl: string | null;
  publicPageUrl?: string | null;
  directDownloadUrl?: string | null;
  downloadRevoked?: boolean;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revokedReason?: string | null;
  downloadCount: number;
  lastDownloadedAt: string | null;
  iconDataUrl?: string | null;
  apkVerified?: boolean;
  signerFingerprint?: string | null;
  sourceExportToken?: string | null;
  sourceExportUrl?: string | null;
  workerMode: 'android_sdk_worker' | 'external_build_worker' | 'source_generator_only' | 'unavailable';
  logs: BuildLogEntry[];
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface PublicDownloadInfo {
  token: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  artifactFilename: string;
  artifactSizeBytes: number;
  sha256Checksum: string;
  downloadCount: number;
  lastDownloadedAt: string | null;
  createdAt: string;
  iconDataUrl: string | null;
  apkVerified: boolean;
  signerFingerprint: string | null;
  revoked: boolean;
  revokedReason: string | null;
  publicPageUrl: string;
  directDownloadUrl: string;
  qrUrl: string;
}

export interface AdminDownloadLinkRecord {
  token: string;
  buildId: string;
  appId: string;
  userId: string;
  appName: string;
  packageName: string;
  versionName: string;
  artifactType: 'signed_apk' | 'gradle_project_zip';
  artifactFilename: string;
  artifactSizeBytes: number;
  sha256Checksum: string;
  downloadCount: number;
  lastDownloadedAt: string | null;
  createdAt: string;
  revoked: boolean;
  revokedAt: string | null;
  revokedBy: string | null;
  revokedReason: string | null;
  publicPageUrl: string;
  directDownloadUrl: string;
  qrUrl: string;
}

export interface DownloadEventRecord {
  id: string;
  buildId: string;
  appId: string;
  userId: string;
  appName?: string;
  versionName?: string;
  token: string;
  downloadedAt: string;
  userAgent: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'build' | 'account' | 'system' | 'support';
  read: boolean;
  link: string | null;
  createdAt: string;
}

export interface InquiryRecord {
  id: string;
  userId: string | null;
  fullName: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  resolved: boolean;
  adminReply: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: AdminRoleType;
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
  globalMaxAppsPerUser: number;
  globalMaxBuildsPerMonth: number;
  googleOAuthEnabled: boolean;
  fcmEnabled: boolean;
  buildWorkerUrl: string;
  storageBucketLabel: string;
  sessionTimeoutMinutes: number;
  auditLoggingEnabled: boolean;
  notificationsEnabled: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  category: 'build_worker' | 'signing' | 'database' | 'push' | 'auth' | 'email' | 'security';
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
  externalWorkerConfigured?: boolean;
  apkBuildReady?: boolean;
  artifactStorageCount?: number;
  artifactStorageBytes?: number;
  integrations: IntegrationStatus[];
}

export type MailLogType =
  | 'verification'
  | 'admin_broadcast'
  | 'admin_direct'
  | 'support_reply'
  | 'smtp_test';

export interface MailLogRecord {
  id: string;
  to: string;
  subject: string;
  type: MailLogType;
  status: 'sent' | 'failed';
  error: string | null;
  messageId: string | null;
  actorEmail: string;
  sentAt: string;
}

export interface SmtpSettingsPublic {
  configured: boolean;
  source: 'admin_panel' | 'env' | 'none';
  host: string;
  port: number;
  secure: boolean;
  user: string;
  hasPassword: boolean;
  fromEmail: string;
  fromName: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: 'APQORA',
  companyName: 'HackifyPro',
  tagline: 'Turn Any Website Into an Android App.',
  supportEmail: 'support@hackifypro.com',
  maintenanceMode: false,
  maintenanceMessage: 'APQORA is undergoing scheduled maintenance. Please check back shortly.',
  allowNewRegistrations: true,
  requireHttpsUrls: true,
  maxUploadSizeMb: 2,
  globalMaxAppsPerUser: 25,
  globalMaxBuildsPerMonth: 100,
  googleOAuthEnabled: true,
  fcmEnabled: false,
  buildWorkerUrl: '',
  storageBucketLabel: 'Local ephemeral artifacts / Configure private object storage',
  sessionTimeoutMinutes: 1440,
  auditLoggingEnabled: true,
  notificationsEnabled: true,
  updatedAt: new Date(0).toISOString(),
};

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  {
    id: 'internet',
    androidPermission: 'android.permission.INTERNET',
    label: 'Internet Access',
    description: 'Loads your website pages, styles, APIs, and web assets inside WebView.',
    whyNeeded: 'Required by every website-backed Android app to reach your server.',
    requiresRuntime: false,
    category: 'network',
  },
  {
    id: 'network_state',
    androidPermission: 'android.permission.ACCESS_NETWORK_STATE',
    label: 'Network Connectivity Check',
    description: 'Detects offline state to display your custom fallback screen cleanly.',
    whyNeeded: 'Prevents raw browser error pages when a device loses signal.',
    requiresRuntime: false,
    category: 'network',
  },
  {
    id: 'camera',
    androidPermission: 'android.permission.CAMERA',
    label: 'Camera',
    description: 'Allows your website to capture photos, scan QR codes, or start video calls.',
    whyNeeded: 'Requested at runtime only when your site invokes WebRTC or camera upload.',
    requiresRuntime: true,
    category: 'hardware',
  },
  {
    id: 'microphone',
    androidPermission: 'android.permission.RECORD_AUDIO',
    label: 'Microphone',
    description: 'Enables voice recording, audio uploads, and real-time voice/video calls.',
    whyNeeded: 'Requested at runtime only when your site calls getUserMedia audio.',
    requiresRuntime: true,
    category: 'hardware',
  },
  {
    id: 'location',
    androidPermission: 'android.permission.ACCESS_FINE_LOCATION',
    label: 'Precise Location',
    description: 'Provides GPS coordinates for maps, delivery tracking, and store locators.',
    whyNeeded: 'Requested at runtime only when your website calls navigator.geolocation.',
    requiresRuntime: true,
    category: 'hardware',
  },
  {
    id: 'contacts',
    androidPermission: 'android.permission.READ_CONTACTS',
    label: 'Contacts Access',
    description: 'Allows messaging and chat apps to read device contacts for finding friends.',
    whyNeeded: 'Requested on first launch so users can connect with contacts inside the app.',
    requiresRuntime: true,
    category: 'system',
  },
  {
    id: 'notifications',
    androidPermission: 'android.permission.POST_NOTIFICATIONS',
    label: 'Push Notifications',
    description: 'Android 13+ runtime permission to show native FCM notifications.',
    whyNeeded: 'Requires Firebase Cloud Messaging configuration (google-services.json).',
    requiresRuntime: true,
    category: 'system',
  },
  {
    id: 'file_access',
    androidPermission: 'android.permission.READ_EXTERNAL_STORAGE',
    label: 'File Selection & Upload',
    description: 'Supports <input type="file"> document pickers and downloads via DownloadManager.',
    whyNeeded: 'Scoped to Android 12 and below; modern Android uses system photo/file pickers.',
    requiresRuntime: true,
    category: 'media',
  },
  {
    id: 'media_access',
    androidPermission: 'android.permission.READ_MEDIA_IMAGES',
    label: 'Media Library Access',
    description: 'Lets users pick photos from the Android 13+ gallery for uploads.',
    whyNeeded: 'Needed only if your website offers media galleries or profile photo uploads.',
    requiresRuntime: true,
    category: 'media',
  },
  {
    id: 'vibrate',
    androidPermission: 'android.permission.VIBRATE',
    label: 'Haptic Feedback',
    description: 'Triggers subtle device vibration via the origin-restricted APQORA bridge.',
    whyNeeded: 'Enhances mobile feedback for confirmations and interactive alerts.',
    requiresRuntime: false,
    category: 'system',
  },
  {
    id: 'biometric',
    androidPermission: 'android.permission.USE_BIOMETRIC',
    label: 'Biometric Prompt',
    description: 'Declares support for fingerprint/face confirmation in native extensions.',
    whyNeeded: 'Optional capability for apps adding biometric verification in Android Studio.',
    requiresRuntime: false,
    category: 'system',
  },
];

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'nbgamer126@gmail.com';
export const BOOTSTRAPPED_SUPER_ADMIN_EMAILS = [
  'nbgamer126@gmail.com',
  'hackifypro@gmail.com',
] as const;

export function isBootstrappedSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (BOOTSTRAPPED_SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}
