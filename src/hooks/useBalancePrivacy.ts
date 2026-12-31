import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'atlas-hide-balances';
const EVENT_NAME = 'atlas-balance-privacy-change';

/**
 * EasyPaisa-style balance privacy toggle synced across Business, Finance & Savings pages.
 */
export function useBalancePrivacy() {
  const [hideBalance, setHideBalance] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const sync = () => {
      try {
        setHideBalance(localStorage.getItem(STORAGE_KEY) === 'true');
      } catch {
        // ignore
      }
    };
    window.addEventListener(EVENT_NAME, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT_NAME, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggleHideBalance = useCallback(() => {
    setHideBalance((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      window.dispatchEvent(new Event(EVENT_NAME));
      return next;
    });
  }, []);

  const mask = useCallback(
    (formattedValue: string) => (hideBalance ? '••••••' : formattedValue),
    [hideBalance]
  );

  return { hideBalance, toggleHideBalance, mask };
}
