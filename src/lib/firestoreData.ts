import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_PLATFORM_SETTINGS,
  type AdminNoteRecord,
  type AdminRoleRecord,
  type AdminRoleType,
  type AppConfig,
  type ApplicationRecord,
  type AuditLogRecord,
  type BuildRecord,
  type DownloadEventRecord,
  type InquiryRecord,
  type NotificationRecord,
  type PlatformSettings,
  type UserProfile,
  type WebsiteAnalysis,
} from './types';
import { newClientId } from './validation';

function sortByDateDesc<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (!snap.exists()) return DEFAULT_PLATFORM_SETTINGS;
    return { ...DEFAULT_PLATFORM_SETTINGS, ...(snap.data() as Partial<PlatformSettings>) };
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

export async function savePlatformSettings(
  settings: PlatformSettings,
  updatedByEmail: string
): Promise<PlatformSettings> {
  const payload: PlatformSettings = {
    ...settings,
    platformName: settings.platformName.trim().slice(0, 40),
    companyName: settings.companyName.trim().slice(0, 60),
    tagline: settings.tagline.trim().slice(0, 140),
    supportEmail: settings.supportEmail.trim().slice(0, 150),
    maintenanceMessage: (settings.maintenanceMessage || '').trim().slice(0, 300),
    buildWorkerUrl: (settings.buildWorkerUrl || '').trim().slice(0, 300),
    storageBucketLabel: (settings.storageBucketLabel || '').trim().slice(0, 200),
    globalMaxAppsPerUser: Math.max(1, Math.min(100000, Math.round(settings.globalMaxAppsPerUser))),
    globalMaxBuildsPerMonth: Math.max(
      1,
      Math.min(1000000, Math.round(settings.globalMaxBuildsPerMonth))
    ),
    maxUploadSizeMb: Math.max(1, Math.min(50, Math.round(settings.maxUploadSizeMb))),
    sessionTimeoutMinutes: Math.max(5, Math.min(43200, Math.round(settings.sessionTimeoutMinutes))),
    updatedAt: new Date().toISOString(),
    updatedBy: updatedByEmail.slice(0, 150),
  };
  try {
    await setDoc(doc(db, 'platformSettings', 'global'), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformSettings/global');
  }
}

export async function writeAuditLog(params: {
  actorId: string;
  actorEmail: string;
  actorRole: AdminRoleType;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  const id = newClientId('aud');
  const record: AuditLogRecord = {
    id,
    actorId: params.actorId,
    actorEmail: params.actorEmail.slice(0, 150),
    actorRole: params.actorRole,
    action: params.action.slice(0, 100),
    targetType: params.targetType.slice(0, 60),
    targetId: params.targetId.slice(0, 128),
    details: params.details.slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'auditLogs', id), record);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function createNotification(params: {
  userId: string;
  title: string;
  message: string;
  type: NotificationRecord['type'];
  link?: string | null;
}): Promise<NotificationRecord> {
  const id = newClientId('ntf');
  const record: NotificationRecord = {
    id,
    userId: params.userId,
    title: params.title.slice(0, 140),
    message: params.message.slice(0, 600),
    type: params.type,
    read: false,
    link: params.link ?? null,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'notifications', id), record);
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function listUserNotifications(userId: string): Promise<NotificationRecord[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return sortByDateDesc(snap.docs.map((d) => d.data() as NotificationRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(items: NotificationRecord[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.slice(0, 400).forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

// Applications
export async function listUserApps(userId: string): Promise<ApplicationRecord[]> {
  try {
    const q = query(
      collection(db, 'applications'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return sortByDateDesc(snap.docs.map((d) => d.data() as ApplicationRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function getApplication(appId: string): Promise<ApplicationRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'applications', appId));
    return snap.exists() ? (snap.data() as ApplicationRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `applications/${appId}`);
  }
}

export async function createApplication(params: {
  id?: string;
  user: UserProfile;
  config: AppConfig;
  latestAnalysis: WebsiteAnalysis | null;
}): Promise<ApplicationRecord> {
  const id = params.id || newClientId('app');
  const now = new Date().toISOString();
  const record: ApplicationRecord = {
    id,
    userId: params.user.uid,
    ownerEmail: params.user.email,
    appName: params.config.appName.trim().slice(0, 60),
    packageName: params.config.packageName.trim(),
    websiteUrl: params.config.websiteUrl.trim(),
    config: params.config,
    latestAnalysis: params.latestAnalysis,
    status: 'active',
    disableReason: null,
    lastBuildId: null,
    lastBuildStatus: null,
    totalBuilds: 0,
    totalDownloads: 0,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'applications', id), record);
    await updateDoc(doc(db, 'users', params.user.uid), {
      totalApps: increment(1),
      updatedAt: now,
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `applications/${id}`);
  }
}

export async function updateApplicationConfig(
  appId: string,
  config: AppConfig,
  latestAnalysis?: WebsiteAnalysis | null
): Promise<void> {
  const payload: Record<string, unknown> = {
    appName: config.appName.trim().slice(0, 60),
    packageName: config.packageName.trim(),
    websiteUrl: config.websiteUrl.trim(),
    config,
    updatedAt: new Date().toISOString(),
  };
  if (latestAnalysis !== undefined) {
    payload.latestAnalysis = latestAnalysis;
  }
  try {
    await updateDoc(doc(db, 'applications', appId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `applications/${appId}`);
  }
}

export async function deleteApplication(appId: string, userId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'applications', appId));
    await updateDoc(doc(db, 'users', userId), {
      totalApps: increment(-1),
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `applications/${appId}`);
  }
}

// Builds
export async function listUserBuilds(userId: string): Promise<BuildRecord[]> {
  try {
    const q = query(collection(db, 'builds'), where('userId', '==', userId), limit(150));
    const snap = await getDocs(q);
    return sortByDateDesc(snap.docs.map((d) => d.data() as BuildRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'builds');
  }
}

export async function listAppBuilds(appId: string, userId: string): Promise<BuildRecord[]> {
  try {
    const q = query(
      collection(db, 'builds'),
      where('userId', '==', userId),
      where('appId', '==', appId),
      limit(50)
    );
    const snap = await getDocs(q);
    return sortByDateDesc(snap.docs.map((d) => d.data() as BuildRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'builds');
  }
}

export async function getBuildRecord(buildId: string): Promise<BuildRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'builds', buildId));
    return snap.exists() ? (snap.data() as BuildRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `builds/${buildId}`);
  }
}

export async function saveBuildRecord(build: BuildRecord): Promise<void> {
  const now = new Date().toISOString();
  try {
    await setDoc(doc(db, 'builds', build.id), build);
    await updateDoc(doc(db, 'applications', build.appId), {
      lastBuildId: build.id,
      lastBuildStatus: build.status,
      totalBuilds: increment(1),
      updatedAt: now,
    });
    await updateDoc(doc(db, 'users', build.userId), {
      buildsUsedThisMonth: increment(1),
      updatedAt: now,
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `builds/${build.id}`);
  }
}

export async function recordBuildDownload(build: BuildRecord): Promise<void> {
  if (!build.downloadToken) return;
  const now = new Date().toISOString();
  const eventId = newClientId('dl');
  const event: DownloadEventRecord = {
    id: eventId,
    buildId: build.id,
    appId: build.appId,
    userId: build.userId,
    appName: build.appName,
    versionName: build.versionName,
    token: build.downloadToken,
    downloadedAt: now,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 240) : 'web',
  };
  try {
    await setDoc(doc(db, 'downloadEvents', eventId), event);
    await updateDoc(doc(db, 'builds', build.id), {
      downloadCount: increment(1),
      lastDownloadedAt: now,
    });
    await updateDoc(doc(db, 'applications', build.appId), {
      totalDownloads: increment(1),
      updatedAt: now,
    }).catch(() => {});
    await updateDoc(doc(db, 'users', build.userId), {
      totalDownloads: increment(1),
      updatedAt: now,
    }).catch(() => {});
  } catch {
    // Do not block the actual file download if analytics write hits a temporary limit
  }
}

// Inquiries & Support
export async function submitInquiry(params: {
  userId?: string | null;
  fullName: string;
  email: string;
  company?: string;
  topic: string;
  message: string;
}): Promise<InquiryRecord> {
  const id = newClientId('inq');
  const now = new Date().toISOString();
  const record: InquiryRecord = {
    id,
    userId: params.userId ?? null,
    fullName: params.fullName.trim().slice(0, 100),
    email: params.email.trim().toLowerCase().slice(0, 150),
    company: (params.company || '').trim().slice(0, 120),
    topic: params.topic.trim().slice(0, 80),
    message: params.message.trim().slice(0, 2000),
    status: 'open',
    resolved: false,
    adminReply: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'inquiries', id), record);
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `inquiries/${id}`);
  }
}

export async function listUserInquiries(userId: string): Promise<InquiryRecord[]> {
  try {
    const q = query(collection(db, 'inquiries'), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    return sortByDateDesc(snap.docs.map((d) => d.data() as InquiryRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inquiries');
  }
}

// ---------------- ADMIN QUERIES ----------------

export async function adminListAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(500)));
    return sortByDateDesc(snap.docs.map((d) => d.data() as UserProfile));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminListAllAdmins(): Promise<AdminRoleRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(100)));
    return snap.docs.map((d) => d.data() as AdminRoleRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function adminListAllApps(): Promise<ApplicationRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'applications'), limit(500)));
    return sortByDateDesc(snap.docs.map((d) => d.data() as ApplicationRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function adminListAllBuilds(): Promise<BuildRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'builds'), limit(500)));
    return sortByDateDesc(snap.docs.map((d) => d.data() as BuildRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'builds');
  }
}

export async function adminListDownloadEvents(): Promise<DownloadEventRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'downloadEvents'), limit(500)));
    return [...snap.docs.map((d) => d.data() as DownloadEventRecord)].sort((a, b) =>
      (b.downloadedAt || '').localeCompare(a.downloadedAt || '')
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'downloadEvents');
  }
}

export async function adminListInquiries(): Promise<InquiryRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'inquiries'), limit(300)));
    return sortByDateDesc(snap.docs.map((d) => d.data() as InquiryRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inquiries');
  }
}

export async function adminListAuditLogs(): Promise<AuditLogRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'auditLogs'), limit(500)));
    return sortByDateDesc(snap.docs.map((d) => d.data() as AuditLogRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function adminListUserNotes(userId: string): Promise<AdminNoteRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'adminNotes'), where('userId', '==', userId), limit(100))
    );
    return sortByDateDesc(snap.docs.map((d) => d.data() as AdminNoteRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminNotes');
  }
}

export async function adminAddUserNote(params: {
  userId: string;
  actor: UserProfile;
  content: string;
}): Promise<AdminNoteRecord> {
  const id = newClientId('note');
  const now = new Date().toISOString();
  const note: AdminNoteRecord = {
    id,
    userId: params.userId,
    authorId: params.actor.uid,
    authorEmail: params.actor.email,
    content: params.content.trim().slice(0, 2000),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'adminNotes', id), note);
    return note;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `adminNotes/${id}`);
  }
}

export async function adminDeleteUserNote(noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'adminNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `adminNotes/${noteId}`);
  }
}
