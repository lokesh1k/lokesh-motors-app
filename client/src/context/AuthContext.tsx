import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, ApiError } from '../lib/api';
import type { AuthUser, ShopSettings, StaffPermissions } from '../types';
import { useTheme } from './ThemeContext';

interface BrandingPreview {
  shopName: string;
  tagline: string;
  logoUrl: string | null;
  defaultTheme: 'light' | 'dark';
}

interface AuthContextValue {
  user: AuthUser | null;
  settings: ShopSettings | null;
  branding: BrandingPreview;
  needsSetup: boolean;
  requiresSetupKey: boolean;
  loading: boolean;
  isOnline: boolean;
  refreshAuth: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  setUserDirect: (user: AuthUser | null) => void;
  setSettingsDirect: (settings: ShopSettings) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  hasPermission: (key: keyof StaffPermissions) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { syncShopDefaultTheme } = useTheme();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [branding, setBranding] = useState<BrandingPreview>({
    shopName: 'LOKESH MOTORS',
    tagline: '',
    logoUrl: null,
    defaultTheme: 'light',
  });
  const [needsSetup, setNeedsSetup] = useState(false);
  const [requiresSetupKey, setRequiresSetupKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await apiRequest<{ settings: ShopSettings }>('/api/settings');
      setSettings(res.settings);
      syncShopDefaultTheme(res.settings.defaultTheme);
    } catch {
      // ignore if unauthenticated
    }
  }, [syncShopDefaultTheme]);

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const status = await apiRequest<{
        needsSetup: boolean;
        requiresSetupKey: boolean;
        branding: BrandingPreview;
      }>('/api/auth/status');

      setNeedsSetup(status.needsSetup);
      setRequiresSetupKey(status.requiresSetupKey);
      setBranding(status.branding);
      syncShopDefaultTheme(status.branding.defaultTheme);

      if (status.needsSetup) {
        setUser(null);
        setSettings(null);
        return;
      }

      try {
        const me = await apiRequest<{ user: AuthUser }>('/api/auth/me');
        setUser(me.user);
        const sRes = await apiRequest<{ settings: ShopSettings }>('/api/settings');
        setSettings(sRes.settings);
        syncShopDefaultTheme(sRes.settings.defaultTheme);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setUser(null);
          setSettings(null);
        }
      }
    } catch {
      // network offline or server down
    } finally {
      setLoading(false);
    }
  }, [syncShopDefaultTheme]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local state regardless
    }
    setUser(null);
    setSettings(null);
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout-all', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setSettings(null);
  }, []);

  const hasPermission = useCallback(
    (key: keyof StaffPermissions) => {
      if (!user) return false;
      if (user.role === 'ADMIN') return true;
      return Boolean(user.permissions[key]);
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        branding,
        needsSetup,
        requiresSetupKey,
        loading,
        isOnline,
        refreshAuth,
        refreshSettings,
        setUserDirect: setUser,
        setSettingsDirect: (s) => {
          setSettings(s);
          setBranding({
            shopName: s.shopName,
            tagline: s.tagline,
            logoUrl: s.logoUrl,
            defaultTheme: s.defaultTheme,
          });
          syncShopDefaultTheme(s.defaultTheme);
        },
        logout,
        logoutAll,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
