import React, { createContext, useContext, useEffect, useState } from 'react';

const LOCK_HASH_KEY = 'atlas-app-lock-hash';
const LOCK_ENABLED_KEY = 'atlas-app-lock-enabled';

async function hashSecret(secret: string): Promise<string> {
  const data = new TextEncoder().encode(`atlas-lock::${secret}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface AppLockContextValue {
  lockEnabled: boolean;
  isLocked: boolean;
  setAppLock: (pinOrPassword: string) => Promise<void>;
  disableAppLock: (currentPinOrPassword: string) => Promise<boolean>;
  unlock: (pinOrPassword: string) => Promise<boolean>;
  lockNow: () => void;
}

const AppLockContext = createContext<AppLockContextValue | undefined>(undefined);

export const AppLockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lockEnabled, setLockEnabled] = useState<boolean>(() => localStorage.getItem(LOCK_ENABLED_KEY) === 'true');
  const [isLocked, setIsLocked] = useState<boolean>(() => localStorage.getItem(LOCK_ENABLED_KEY) === 'true');

  // Re-lock automatically if app is hidden for > 2 minutes on mobile/desktop
  useEffect(() => {
    if (!lockEnabled) return;
    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt && Date.now() - hiddenAt > 120000) {
        setIsLocked(true);
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [lockEnabled]);

  const setAppLock = async (pinOrPassword: string) => {
    const hashed = await hashSecret(pinOrPassword.trim());
    localStorage.setItem(LOCK_HASH_KEY, hashed);
    localStorage.setItem(LOCK_ENABLED_KEY, 'true');
    setLockEnabled(true);
    setIsLocked(false);
  };

  const unlock = async (pinOrPassword: string): Promise<boolean> => {
    const stored = localStorage.getItem(LOCK_HASH_KEY);
    if (!stored) {
      setIsLocked(false);
      return true;
    }
    const hashed = await hashSecret(pinOrPassword.trim());
    if (hashed === stored) {
      setIsLocked(false);
      return true;
    }
    return false;
  };

  const disableAppLock = async (currentPinOrPassword: string): Promise<boolean> => {
    const ok = await unlock(currentPinOrPassword);
    if (!ok) return false;
    localStorage.removeItem(LOCK_HASH_KEY);
    localStorage.setItem(LOCK_ENABLED_KEY, 'false');
    setLockEnabled(false);
    setIsLocked(false);
    return true;
  };

  const lockNow = () => {
    if (lockEnabled) setIsLocked(true);
  };

  return (
    <AppLockContext.Provider value={{ lockEnabled, isLocked, setAppLock, disableAppLock, unlock, lockNow }}>
      {children}
    </AppLockContext.Provider>
  );
};

export function useAppLock() {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock must be used within AppLockProvider');
  return ctx;
}
