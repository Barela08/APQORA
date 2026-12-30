import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PlanRecord, PublicUser } from '../lib/types';

export interface QuotaSummary {
  maxApps: number;
  maxBuilds: number;
  canCreateApp: boolean;
  canTriggerBuild: boolean;
  remainingApps: number;
  remainingBuilds: number;
}

export interface PublicConfig {
  settings: {
    platformName: string;
    companyName: string;
    tagline: string;
    supportEmail: string;
    maintenanceMode: boolean;
    maintenanceMessage: string;
    allowNewRegistrations: boolean;
    requireHttpsUrls: boolean;
  };
  plans: PlanRecord[];
  adminSetupRequired: boolean;
  adminPasscodeConfigured: boolean;
}

interface AuthContextValue {
  user: PublicUser | null;
  plan: PlanRecord | null;
  quota: QuotaSummary | null;
  token: string | null;
  publicConfig: PublicConfig | null;
  loadingConfig: boolean;
  login: (email: string, password: string) => Promise<PublicUser>;
  register: (fullName: string, email: string, password: string) => Promise<PublicUser>;
  claimAdmin: (fullName: string, email: string, password: string, passcode?: string) => Promise<PublicUser>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  refreshPublicConfig: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Bearer token stored strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const [user, setUser] = useState<PublicUser | null>(null);
  const [plan, setPlan] = useState<PlanRecord | null>(null);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);

  const apiFetch = useCallback(async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (tokenRef.current && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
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

  const refreshPublicConfig = useCallback(async () => {
    try {
      const cfg = await apiFetch<PublicConfig>('/api/public/config');
      setPublicConfig(cfg);
    } finally {
      setLoadingConfig(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    refreshPublicConfig().catch(() => setLoadingConfig(false));
  }, [refreshPublicConfig]);

  const refreshMe = useCallback(async () => {
    if (!tokenRef.current) return;
    const data = await apiFetch<{ user: PublicUser; plan: PlanRecord; quota: QuotaSummary }>('/api/auth/me');
    setUser(data.user);
    setPlan(data.plan);
    setQuota(data.quota);
  }, [apiFetch]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<{
        token: string;
        user: PublicUser;
        plan: PlanRecord;
        quota: QuotaSummary;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      tokenRef.current = data.token;
      setToken(data.token);
      setUser(data.user);
      setPlan(data.plan);
      setQuota(data.quota);
      return data.user;
    },
    [apiFetch]
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      const data = await apiFetch<{
        token: string;
        user: PublicUser;
        plan: PlanRecord;
        quota: QuotaSummary;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password }),
      });
      tokenRef.current = data.token;
      setToken(data.token);
      setUser(data.user);
      setPlan(data.plan);
      setQuota(data.quota);
      return data.user;
    },
    [apiFetch]
  );

  const claimAdmin = useCallback(
    async (fullName: string, email: string, password: string, passcode = '') => {
      const data = await apiFetch<{
        token: string;
        user: PublicUser;
        plan: PlanRecord;
      }>('/api/auth/admin-setup', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password, passcode }),
      });
      tokenRef.current = data.token;
      setToken(data.token);
      setUser(data.user);
      setPlan(data.plan);
      await refreshPublicConfig();
      return data.user;
    },
    [apiFetch, refreshPublicConfig]
  );

  const logout = useCallback(() => {
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setPlan(null);
    setQuota(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        plan,
        quota,
        token,
        publicConfig,
        loadingConfig,
        login,
        register,
        claimAdmin,
        logout,
        refreshMe,
        refreshPublicConfig,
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
