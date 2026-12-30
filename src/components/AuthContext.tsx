import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  DEFAULT_PLATFORM_SETTINGS,
  type AdminRoleRecord,
  type PlatformSettings,
  type UserProfile,
  type UserRole,
} from '../lib/types';
import { createNotification, fetchPlatformSettings } from '../lib/firestoreData';
import { evaluateAdminLimits } from '../lib/validation';

export interface LimitSummary {
  maxApps: number;
  maxBuilds: number;
  canCreateApp: boolean;
  canTriggerBuild: boolean;
  remainingApps: number;
  remainingBuilds: number;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: UserProfile | null;
  settings: PlatformSettings;
  limits: LimitSummary;
  authReady: boolean;
  signInWithGoogle: () => Promise<UserProfile>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<UserProfile>;
  sendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<void>;
  completePasswordReset: (oobCode: string, newPassword: string) => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
  updateUserProfile: (updates: { fullName: string; avatarUrl?: string | null }) => Promise<void>;
  requestAccountDeletion: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user') {
    return new Error('Google sign-in popup was closed before finishing.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Popup was blocked by your browser. Please allow popups and try again.');
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'This sign-in provider is not enabled yet in Firebase Console (Authentication → Sign-in method). Google Sign-In is ready once enabled.'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('An account with this email already exists.');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new Error('Invalid email or password.');
  }
  if (code === 'auth/weak-password') {
    return new Error('Password must be at least 6 characters (8+ recommended).');
  }
  if (code === 'auth/requires-recent-login') {
    return new Error('For security, please sign out and sign back in before changing your password.');
  }
  if (code === 'auth/too-many-requests') {
    return new Error('Too many attempts. Please wait a moment and try again.');
  }
  return err instanceof Error ? err : new Error('Authentication failed.');
}

async function resolveEffectiveRole(fbUser: FirebaseUser): Promise<UserRole> {
  if (
    fbUser.emailVerified &&
    fbUser.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()
  ) {
    return 'super_admin';
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
    if (adminSnap.exists()) {
      const data = adminSnap.data() as AdminRoleRecord;
      if (data.role === 'super_admin' || data.role === 'admin' || data.role === 'support_admin') {
        return data.role;
      }
    }
  } catch {
    // Non-admin users or unprovisioned admin docs default to standard user
  }
  return 'user';
}

async function syncUserDocument(fbUser: FirebaseUser): Promise<UserProfile> {
  const userRef = doc(db, 'users', fbUser.uid);
  const now = new Date().toISOString();
  const effectiveRole = await resolveEffectiveRole(fbUser);
  const providerIds = fbUser.providerData.map((p) => p.providerId).filter(Boolean);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${fbUser.uid}`);
  }

  if (!snap.exists()) {
    const newProfile: UserProfile = {
      uid: fbUser.uid,
      fullName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'APQORA User').slice(0, 100),
      email: (fbUser.email || '').toLowerCase(),
      avatarUrl: fbUser.photoURL || null,
      role: effectiveRole === 'super_admin' ? 'super_admin' : 'user',
      status: 'active',
      emailVerified: fbUser.emailVerified,
      providerIds,
      customMaxApps: null,
      customMaxBuildsPerMonth: null,
      buildsUsedThisMonth: 0,
      totalApps: 0,
      totalDownloads: 0,
      deletionRequestedAt: null,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(userRef, newProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${fbUser.uid}`);
    }
    await createNotification({
      userId: fbUser.uid,
      title: 'Welcome to APQORA',
      message:
        'Your account is ready. Analyze any HTTPS website to generate real Kotlin/Gradle Android projects with permanent download links and QR codes.',
      type: 'account',
      link: '/dashboard/create',
    }).catch(() => {});
    return newProfile;
  }

  const existing = snap.data() as UserProfile;
  if (existing.status === 'suspended') {
    await signOut(auth);
    throw new Error('Your account has been suspended by an administrator. Contact HackifyPro support.');
  }

  const patch: Partial<UserProfile> = {
    lastLoginAt: now,
    updatedAt: now,
    emailVerified: fbUser.emailVerified,
    providerIds,
  };

  try {
    await updateDoc(userRef, patch);
  } catch {
    // non-fatal sync error
  }

  return {
    ...existing,
    ...patch,
    role: effectiveRole === 'super_admin' ? 'super_admin' : existing.role,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [authReady, setAuthReady] = useState(false);

  const refreshSettings = useCallback(async () => {
    const next = await fetchPlatformSettings();
    setSettings(next);
  }, []);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await syncUserDocument(fbUser);
        setUser(profile);
      } catch (err) {
        console.error('Auth profile sync error:', err);
        setUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  const refreshProfile = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    const profile = await syncUserDocument(fbUser);
    setUser(profile);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await syncUserDocument(cred.user);
      setFirebaseUser(cred.user);
      setUser(profile);
      return profile;
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await syncUserDocument(cred.user);
      setFirebaseUser(cred.user);
      setUser(profile);
      return profile;
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const registerWithEmail = useCallback(async (fullName: string, email: string, password: string) => {
    try {
      const currentSettings = await fetchPlatformSettings();
      if (!currentSettings.allowNewRegistrations) {
        throw new Error('New account registrations are currently paused by the administrator.');
      }
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user).catch(() => {});
      const profile = await syncUserDocument(cred.user);
      setFirebaseUser(cred.user);
      setUser(profile);
      return profile;
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const sendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Sign in required.');
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const verified = auth.currentUser.emailVerified;
    setFirebaseUser(auth.currentUser);
    await refreshProfile();
    return verified;
  }, [refreshProfile]);

  const requestPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const completePasswordReset = useCallback(async (oobCode: string, newPassword: string) => {
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const changePassword = useCallback(async (newPassword: string) => {
    if (!auth.currentUser) throw new Error('Sign in required.');
    try {
      await updatePassword(auth.currentUser, newPassword);
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const updateUserProfile = useCallback(
    async (updates: { fullName: string; avatarUrl?: string | null }) => {
      if (!auth.currentUser || !user) throw new Error('Sign in required.');
      const trimmedName = updates.fullName.trim().slice(0, 100);
      await updateProfile(auth.currentUser, { displayName: trimmedName });
      const payload: Record<string, unknown> = {
        fullName: trimmedName,
        updatedAt: new Date().toISOString(),
      };
      if (updates.avatarUrl !== undefined) {
        payload.avatarUrl = updates.avatarUrl;
      }
      try {
        await updateDoc(doc(db, 'users', user.uid), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
      setUser((prev) =>
        prev
          ? {
              ...prev,
              fullName: trimmedName,
              avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl : prev.avatarUrl,
            }
          : prev
      );
    },
    [user]
  );

  const requestAccountDeletion = useCallback(async () => {
    if (!user) return;
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        status: 'pending_deletion',
        deletionRequestedAt: now,
        updatedAt: now,
      });
      await createNotification({
        userId: user.uid,
        title: 'Account deletion requested',
        message: 'Your request has been logged for administrator review.',
        type: 'account',
      }).catch(() => {});
      setUser((prev) =>
        prev ? { ...prev, status: 'pending_deletion', deletionRequestedAt: now } : prev
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  }, [user]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setUser(null);
  }, []);

  const apiFetch = useCallback(async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (auth.currentUser && !headers.has('Authorization')) {
      const idToken = await auth.currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${idToken}`);
    }
    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
    }
    return data as T;
  }, []);

  const limits = evaluateAdminLimits({
    globalMaxApps: settings.globalMaxAppsPerUser,
    globalMaxBuildsPerMonth: settings.globalMaxBuildsPerMonth,
    currentAppCount: user?.totalApps ?? 0,
    buildsUsedThisMonth: user?.buildsUsedThisMonth ?? 0,
    customMaxApps: user?.customMaxApps,
    customMaxBuildsPerMonth: user?.customMaxBuildsPerMonth,
    role: user?.role,
  });

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        settings,
        limits,
        authReady,
        signInWithGoogle,
        loginWithEmail,
        registerWithEmail,
        sendVerificationEmail,
        refreshVerificationStatus,
        requestPasswordReset,
        completePasswordReset,
        changePassword,
        updateUserProfile,
        requestAccountDeletion,
        logout,
        refreshProfile,
        refreshSettings,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
