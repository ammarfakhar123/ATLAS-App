import React, { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, Smartphone } from 'lucide-react';
import { Modal } from './Modal';
import { AtlasLogo } from './AtlasLogo';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const InstallAppButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [iosModalOpen, setIosModalOpen] = useState(false);

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

  useEffect(() => {
    const isCapacitorNative = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    );
    const standalone =
      isCapacitorNative ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (isStandalone) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else {
      setIosModalOpen(true);
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#046A38] to-[#0FA958] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110"
        title="Install ATLAS on iPhone or Android"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      <Modal
        open={iosModalOpen}
        onClose={() => setIosModalOpen(false)}
        title="Install ATLAS on iPhone & Android"
        subtitle="Add ATLAS to your home screen with your green ATLAS icon and full-screen app experience."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-500/10 p-3.5">
            <AtlasLogo size="md" showText />
          </div>

          <div className="space-y-3 text-sm">
            <div className="rounded-xl border border-emerald-950/10 p-3.5 dark:border-emerald-800/60">
              <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                <Smartphone className="h-4 w-4" /> iPhone (Safari)
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs text-slate-600 dark:text-slate-300">
                <li>
                  Open ATLAS in <strong>Safari</strong> and tap the <Share className="inline h-3.5 w-3.5" /> <strong>Share</strong> button at the bottom.
                </li>
                <li>
                  Scroll down and tap <PlusSquare className="inline h-3.5 w-3.5" /> <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> — ATLAS will appear on your iPhone home screen with your logo.
                </li>
              </ol>
            </div>

            <div className="rounded-xl border border-emerald-950/10 p-3.5 dark:border-emerald-800/60">
              <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                <Smartphone className="h-4 w-4" /> Android (Chrome)
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs text-slate-600 dark:text-slate-300">
                <li>
                  Open ATLAS in <strong>Chrome</strong> (on your live HTTPS Vercel URL).
                </li>
                <li>
                  Tap the <strong>⋮ menu</strong> → <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
              </ol>
            </div>
          </div>

          {!isIOS && (
            <p className="text-[11px] text-slate-500">
              Tip: One-tap install prompt automatically activates once deployed on HTTPS (Vercel).
            </p>
          )}
        </div>
      </Modal>
    </>
  );
};
