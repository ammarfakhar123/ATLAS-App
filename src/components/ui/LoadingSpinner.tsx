import React from 'react';
import { Loader2 } from 'lucide-react';
import { AtlasLogo } from './AtlasLogo';

export const LoadingSpinner: React.FC<{ label?: string; fullScreen?: boolean }> = ({
  label = 'Loading ATLAS...',
  fullScreen = false,
}) => {
  const inner = (
    <div className="flex flex-col items-center justify-center gap-4 py-12">
      <div className="relative">
        <AtlasLogo size="xl" />
        <div className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-r from-[#046A38] to-[#0FA958] text-white shadow">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        </div>
      </div>
      <p className="text-sm font-medium text-emerald-900/70 dark:text-atlas-muted">{label}</p>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6FBF8] dark:bg-atlas-bg">
        {inner}
      </div>
    );
  }
  return inner;
};
