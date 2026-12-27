import React from 'react';

interface AtlasLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  subtitle?: string;
}

const SIZE_MAP = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
};

export const AtlasLogo: React.FC<AtlasLogoProps> = ({
  size = 'md',
  showText = false,
  subtitle = 'Personal AI OS',
}) => {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`${SIZE_MAP[size]} flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1 shadow-sm ring-1 ring-emerald-500/25`}
      >
        <img
          src="/atlas-logo.png"
          alt="ATLAS Logo"
          className="h-full w-full object-contain"
        />
      </div>
      {showText && (
        <div className="truncate">
          <span className="block bg-gradient-to-r from-[#046A38] via-[#0FA958] to-[#52C42E] bg-clip-text text-base font-extrabold tracking-widest text-transparent dark:from-[#84E148] dark:to-[#0FA958]">
            ATLAS
          </span>
          {subtitle && (
            <span className="block text-[10px] font-semibold uppercase tracking-widest text-emerald-700/80 dark:text-emerald-400/90">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
