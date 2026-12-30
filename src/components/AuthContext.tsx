import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { apiUrl } from '../lib/apiBase';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_PLATFORM_SETTINGS,
  isBootstrappedSuperAdminEmail,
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

export interface RegisterResult {
  profile: UserProfile;
  verificationSent: boolean;
  verificationProvider?: 'smtp' | 'firebase';
  verificationError?: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: UserProfile | null;
  settings: PlatformSettings;
  limits: LimitSummary;
  authReady: boolean;
  signInWithGoogle: () => Promise<UserProfile | null>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<RegisterResult>;
  sendVerificationEmail: () => Promise<'smtp' | 'firebase'>;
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
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `This domain (${host}) is not authorized for Firebase sign-in. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Google sign-in popup was closed before finishing.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Popup was blocked by your browser. Please allow popups and try again.');
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return new Error(
      'Google Sign-In is not enabled in Firebase Console (Authentication → Sign-in method → Google → Enable).'
    );
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return new Error(
      'An account already exists with this email using Email/Password. Please sign in with your password instead.'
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
    return new Error('Too many email/auth requests. Please wait a few minutes and try again (auth/too-many-requests).');
  }
  if (code === 'auth/quota-exceeded') {
    return new Error('Daily email quota exceeded in Firebase Authentication. Try again later or configure a custom SMTP sender in Firebase Console (auth/quota-exceeded).');
  }
  if (
    code === 'auth/unauthorized-continue-uri' ||
    code === 'auth/invalid-continue-uri' ||
    code === 'auth/missing-continue-uri'
  ) {
    return new Error(
      `Verification redirect URL is not authorized in Firebase (${host}). Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains (${code}).`
    );
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Network error while contacting Firebase Authentication. Check your internet connection.');
  }
  const baseMsg = err instanceof Error ? err.message : 'Authentication failed.';
  return new Error(code ? `${baseMsg} (${code})` : baseMsg);
}

async function fetchServerVerificationStatus(fbUser: FirebaseUser): Promise<{
  emailVerified: boolean;
  smtpVerified: boolean;
}> {
  try {
    const idToken = await fbUser.getIdToken();
    const res = await fetch(apiUrl('/api/auth/verification-status'), {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return { emailVerified: false, smtpVerified: false };
    const data = (await res.json()) as { emailVerified?: boolean; smtpVerified?: boolean };
    return {
      emailVerified: Boolean(data.emailVerified),
      smtpVerified: Boolean(data.smtpVerified),
    };
  } catch {
    return { emailVerified: false, smtpVerified: false };
  }
}

async function sendVerificationViaSmtpOrFirebase(fbUser: FirebaseUser): Promise<'smtp' | 'firebase'> {
  try {
    const idToken = await fbUser.getIdToken();
    const res = await fetch(apiUrl('/api/auth/send-verification'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
    });
    const text = await res.text();
    let data: { ok?: boolean; error?: string; code?: string } = {};
    try {
      data = text ? (JSON.parse(text) as { ok?: boolean; error?: string; code?: string }) : {};
    } catch {
      data = {};
    }
    if (res.ok && data.ok) {
      return 'smtp';
    }
    // If SMTP is configured on backend but failed delivery, surface that real SMTP error
    if (res.status === 502 || data.code === 'smtp_send_failed') {
      throw new Error(data.error || 'Failed to deliver verification email via SMTP.');
    }
    // If rate-limited by backend
    if (res.status === 429) {
      throw new Error(data.error || 'Too many verification email requests. Please wait a minute and try again.');
    }
    // Otherwise (503 SMTP not configured, 404 static host without backend) fall back to Firebase
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('SMTP') || err.message.includes('Too many verification'))
    ) {
      throw err;
    }
    // Network error reaching backend -> fall back to Firebase email verification
  }
  await sendEmailVerification(fbUser);
  return 'firebase';
}

async function resolveEffectiveRole(fbUser: FirebaseUser): Promise<UserRole> {
  if (isBootstrappedSuperAdminEmail(fbUser.email)) {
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
  const [effectiveRole, serverVerify] = await Promise.all([
    resolveEffectiveRole(fbUser),
    fbUser.emailVerified
      ? Promise.resolve({ emailVerified: true, smtpVerified: false })
      : fetchServerVerificationStatus(fbUser),
  ]);
  const effectiveVerified = Boolean(
    fbUser.emailVerified || serverVerify.emailVerified || isBootstrappedSuperAdminEmail(fbUser.email)
  );
  const providerIds = fbUser.providerData.map((p) => p.providerId).filter(Boolean);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    if (isBootstrappedSuperAdminEmail(fbUser.email)) {
      // Allow bootstrapped admin session into /admin/mail even if Firestore rules require Firebase email_verified
      return {
        uid: fbUser.uid,
        fullName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'APQORA Admin').slice(0, 100),
        email: (fbUser.email || '').toLowerCase(),
        avatarUrl: fbUser.photoURL || null,
        role: 'super_admin',
        status: 'active',
        emailVerified: true,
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
    }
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
      emailVerified: effectiveVerified,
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
    emailVerified: fbUser.emailVerified || existing.emailVerified || serverVerify.smtpVerified,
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
    emailVerified: effectiveVerified,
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
    getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          const profile = await syncUserDocument(result.user);
          setFirebaseUser(result.user);
          setUser(profile);
        }
      })
      .catch((err) => {
        console.error('Google redirect sign-in error:', friendlyAuthError(err).message);
      });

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

  const signInWithGoogle = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await syncUserDocument(cred.user);
      setFirebaseUser(cred.user);
      setUser(profile);
      return profile;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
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

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string): Promise<RegisterResult> => {
      try {
        const currentSettings = await fetchPlatformSettings();
        if (!currentSettings.allowNewRegistrations) {
          throw new Error('New account registrations are currently paused by the administrator.');
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: fullName.trim() });

        let verificationSent = false;
        let verificationProvider: 'smtp' | 'firebase' | undefined;
        let verificationError: string | undefined;
        try {
          verificationProvider = await sendVerificationViaSmtpOrFirebase(cred.user);
          verificationSent = true;
        } catch (verifyErr) {
          verificationError = friendlyAuthError(verifyErr).message;
          console.error('Verification email error:', verifyErr);
        }

        const profile = await syncUserDocument(cred.user);
        setFirebaseUser(cred.user);
        setUser(profile);
        return { profile, verificationSent, verificationProvider, verificationError };
      } catch (err) {
        throw friendlyAuthError(err);
      }
    },
    []
  );

  const sendVerificationEmail = useCallback(async (): Promise<'smtp' | 'firebase'> => {
    if (!auth.currentUser) throw new Error('Sign in required.');
    try {
      return await sendVerificationViaSmtpOrFirebase(auth.currentUser);
    } catch (err) {
      throw friendlyAuthError(err);
    }
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const serverVerify = auth.currentUser.emailVerified
      ? { emailVerified: true, smtpVerified: false }
      : await fetchServerVerificationStatus(auth.currentUser);
    const verified = Boolean(
      auth.currentUser.emailVerified ||
        serverVerify.emailVerified ||
        isBootstrappedSuperAdminEmail(auth.currentUser.email)
    );
    setFirebaseUser(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      await auth.currentUser.getIdToken(true).catch(() => {});
    }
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
    const targetUrl = apiUrl(url);
    const res = await fetch(targetUrl, { ...options, headers });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    let isJson = false;
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      isJson = true;
    } catch {
      data = {};
    }
    if (!res.ok) {
      if (res.status === 404 && !isJson) {
        throw new Error(
          'Backend API endpoint (/api/*) is unavailable on this deployment. Redeploy with api/index.ts + vercel.json (or set VITE_API_BASE_URL to your backend host).'
        );
      }
      if (res.status === 403 && !isJson) {
        throw new Error(
          'API request was blocked by a hosting firewall/security challenge (403). Disable Vercel Attack Challenge Mode or allow /api/* routes in Vercel Firewall.'
        );
      }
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
