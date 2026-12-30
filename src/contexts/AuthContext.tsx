import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { PrayerSettings, Profile, UserPreferences } from '@/types/database';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  preferences: UserPreferences | null;
  prayerSettings: PrayerSettings | null;
  loading: boolean;
  isConfigured: boolean;
  refreshUserData: () => Promise<void>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signInWithEmail: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithEmail: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  sendPasswordReset: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const AUTH_CACHE_KEY = 'atlas-cached-auth-v1';

interface CachedAuth {
  user: User;
  profile: Profile | null;
  preferences: UserPreferences | null;
  prayerSettings: PrayerSettings | null;
}

function readCachedAuth(): CachedAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedAuth) : null;
  } catch {
    return null;
  }
}

function writeCachedAuth(data: CachedAuth | null) {
  try {
    if (!data) localStorage.removeItem(AUTH_CACHE_KEY);
    else localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cached = readCachedAuth();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(cached?.user ?? null);
  const [profile, setProfile] = useState<Profile | null>(cached?.profile ?? null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(cached?.preferences ?? null);
  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings | null>(cached?.prayerSettings ?? null);
  const [loading, setLoading] = useState(!cached?.user);
  const { setTheme } = useTheme();

  const fetchUserRecords = useCallback(async (uid: string, activeUser?: User | null) => {
    if (!isSupabaseConfigured) return;
    try {
      const [profileRes, prefRes, prayerRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        supabase.from('user_preferences').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('prayer_settings').select('*').eq('user_id', uid).maybeSingle(),
      ]);

      const nextProfile = (profileRes.data as Profile | null) ?? null;
      const nextPrefs = (prefRes.data as UserPreferences | null) ?? null;
      const nextPrayer = (prayerRes.data as PrayerSettings | null) ?? null;

      if (nextProfile) setProfile(nextProfile);
      if (nextPrefs) {
        setPreferences(nextPrefs);
        const localTheme = localStorage.getItem('atlas-theme');
        if (!localTheme && (nextPrefs.theme === 'dark' || nextPrefs.theme === 'light')) {
          setTheme(nextPrefs.theme);
        }
      }
      if (nextPrayer) setPrayerSettings(nextPrayer);

      const u = activeUser ?? readCachedAuth()?.user;
      if (u) {
        writeCachedAuth({
          user: u,
          profile: nextProfile ?? readCachedAuth()?.profile ?? null,
          preferences: nextPrefs ?? readCachedAuth()?.preferences ?? null,
          prayerSettings: nextPrayer ?? readCachedAuth()?.prayerSettings ?? null,
        });
      }
    } catch {
      // Keep cached data if offline
    }
  }, [setTheme]);

  const refreshUserData = useCallback(async () => {
    if (user?.id) {
      await fetchUserRecords(user.id, user);
    }
  }, [user, fetchUserRecords]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.startAutoRefresh();

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible' || navigator.onLine) {
        supabase.auth.startAutoRefresh();
      }
    };
    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    supabase.auth.getSession().then(async ({ data: { session: currentSession } }) => {
      if (!mounted) return;
      if (currentSession?.user) {
        setSession(currentSession);
        setUser(currentSession.user);
        writeCachedAuth({
          user: currentSession.user,
          profile: readCachedAuth()?.profile ?? null,
          preferences: readCachedAuth()?.preferences ?? null,
          prayerSettings: readCachedAuth()?.prayerSettings ?? null,
        });
        await fetchUserRecords(currentSession.user.id, currentSession.user);
      } else if (navigator.onLine && !readCachedAuth()?.user) {
        setSession(null);
        setUser(null);
      }
      if (mounted) setLoading(false);
    }).catch(() => {
      // Offline — keep cached user logged in
      if (mounted) setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!mounted) return;
      if (newSession?.user) {
        setSession(newSession);
        setUser(newSession.user);
        writeCachedAuth({
          user: newSession.user,
          profile: readCachedAuth()?.profile ?? null,
          preferences: readCachedAuth()?.preferences ?? null,
          prayerSettings: readCachedAuth()?.prayerSettings ?? null,
        });
        await fetchUserRecords(newSession.user.id, newSession.user);
      } else if (event === 'SIGNED_OUT') {
        writeCachedAuth(null);
        setSession(null);
        setUser(null);
        setProfile(null);
        setPreferences(null);
        setPrayerSettings(null);
      }
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      subscription.unsubscribe();
    };
  }, [fetchUserRecords]);

  const signInWithGoogle = async () => {
    if (!isSupabaseConfigured) {
      return { error: new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.') };
    }
    try {
      const url = import.meta.env.VITE_SUPABASE_URL as string;
      const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
      const settingsRes = await fetch(`${url}/auth/v1/settings`, {
        headers: { apikey: key },
      });
      if (settingsRes.ok) {
        const settings = await settingsRes.json();
        if (settings?.external?.google === false) {
          return {
            error: new Error(
              'Google Sign-In is not enabled yet in Supabase (Dashboard → Authentication → Providers → Google). Please use Email & Password below or enable Google in Supabase.'
            ),
          };
        }
      }
    } catch {
      // Proceed to OAuth if settings check cannot be reached
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/dashboard`,
      },
    });
    return { error: error ? new Error(error.message) : null };
  };

  const signInWithEmail = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { error: new Error('Supabase is not configured. Check your .env file.') };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? new Error(error.message) : null };
  };

  const signUpWithEmail = async (email: string, password: string, fullName: string) => {
    if (!isSupabaseConfigured) {
      return { error: new Error('Supabase is not configured. Check your .env file.') };
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    });
    return { error: error ? new Error(error.message) : null };
  };

  const sendPasswordReset = async (email: string) => {
    if (!isSupabaseConfigured) {
      return { error: new Error('Supabase is not configured.') };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error: error ? new Error(error.message) : null };
  };

  const updatePassword = async (newPassword: string) => {
    if (!isSupabaseConfigured) {
      return { error: new Error('Supabase is not configured.') };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? new Error(error.message) : null };
  };

  const signOut = async () => {
    writeCachedAuth(null);
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    setPreferences(null);
    setPrayerSettings(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        preferences,
        prayerSettings,
        loading,
        isConfigured: isSupabaseConfigured,
        refreshUserData,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
