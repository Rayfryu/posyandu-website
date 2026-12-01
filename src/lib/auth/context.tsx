import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { AuthMode, PosyanduSettings, UserProfile, UserRole } from '../types';

interface AuthMePayload {
  user: UserProfile | null;
  settings: PosyanduSettings;
  mode: AuthMode;
  needsInitialAdminSetup: boolean;
  supabaseSchemaMissing?: boolean;
}

interface AuthContextValue {
  user: UserProfile | null;
  settings: PosyanduSettings | null;
  mode: AuthMode;
  needsInitialAdminSetup: boolean;
  supabaseSchemaMissing: boolean;
  loading: boolean;
  error: string | null;
  refreshSession: () => Promise<void>;
  loginStaff: (email: string, password: string) => Promise<UserProfile>;
  loginParent: (noHp: string, password: string) => Promise<UserProfile>;
  loginDemo: (role: UserRole) => Promise<UserProfile>;
  bootstrapPreviewAdmin: (input: {
    nama: string;
    email: string;
    password: string;
    includeDemoRoles: boolean;
  }) => Promise<UserProfile>;
  changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  updateSettingsState: (next: PosyanduSettings) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<PosyanduSettings | null>(null);
  const [mode, setMode] = useState<AuthMode>('preview');
  const [needsInitialAdminSetup, setNeedsInitialAdminSetup] = useState(false);
  const [supabaseSchemaMissing, setSupabaseSchemaMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      setError(null);
      const data = await apiFetch<AuthMePayload>('/api/auth/me');
      setUser(data.user);
      setSettings(data.settings);
      setMode(data.mode);
      setNeedsInitialAdminSetup(data.needsInitialAdminSetup);
      setSupabaseSchemaMissing(Boolean(data.supabaseSchemaMissing));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat sesi aplikasi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const loginStaff = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginType: 'staff', email, password }),
    });
    setUser(res.user);
    return res.user;
  }, []);

  const loginParent = useCallback(async (no_hp: string, password: string) => {
    const res = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginType: 'orang_tua', no_hp, password }),
    });
    setUser(res.user);
    return res.user;
  }, []);

  const loginDemo = useCallback(async (role: UserRole) => {
    const res = await apiFetch<{ user: UserProfile }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setUser(res.user);
    setNeedsInitialAdminSetup(false);
    return res.user;
  }, []);

  const bootstrapPreviewAdmin = useCallback(
    async (input: {
      nama: string;
      email: string;
      password: string;
      includeDemoRoles: boolean;
    }) => {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setUser(res.user);
      setNeedsInitialAdminSetup(false);
      return res.user;
    },
    []
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string, confirmPassword: string) => {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setUser(res.user);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  const updateSettingsState = useCallback((next: PosyanduSettings) => {
    setSettings(next);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        mode,
        needsInitialAdminSetup,
        supabaseSchemaMissing,
        loading,
        error,
        refreshSession,
        loginStaff,
        loginParent,
        loginDemo,
        bootstrapPreviewAdmin,
        changePassword,
        logout,
        updateSettingsState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
