import React, { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { useAppLock } from '@/contexts/AppLockContext';
import { AtlasLogo } from './AtlasLogo';

export const AppLockScreen: React.FC = () => {
  const { isLocked, unlock } = useAppLock();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');

  if (!isLocked) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const ok = await unlock(pin);
    if (!ok) {
      setErr('Wrong password / PIN. Please try again.');
      setPin('');
    } else {
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F6FBF8] px-6 dark:bg-atlas-bg">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div className="flex flex-col items-center">
          <AtlasLogo size="xl" />
          <h1 className="mt-4 text-2xl font-extrabold text-[#0B1F16] dark:text-white">ATLAS Locked</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Enter your App Lock password or PIN to continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="atlas-card space-y-4 p-6">
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-emerald-600" />
            <input
              type="password"
              autoFocus
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter App PIN / Password"
              className="atlas-input pl-10 text-center text-base tracking-widest"
            />
          </div>
          {err && <p className="text-xs font-semibold text-rose-500">{err}</p>}
          <button type="submit" className="atlas-btn-primary w-full py-3">
            <Unlock className="h-4 w-4" /> Unlock ATLAS
          </button>
        </form>
      </div>
    </div>
  );
};
