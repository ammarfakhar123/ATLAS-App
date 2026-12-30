import React from 'react';

interface AtlasLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  subtitle?: string;
}

const SIZE_MAP = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-11 w-11 rounded-2xl',
  lg: 'h-14 w-14 rounded-2xl',
  xl: 'h-20 w-20 rounded-3xl',
};

export const AtlasLogo: React.FC<AtlasLogoProps> = ({
  size = 'md',
  showText = false,
  subtitle = 'Personal Assistant',
}) => {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`${SIZE_MAP[size]} flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-md ring-1 ring-emerald-500/25`}
      >
        <img
          src="/atlas-logo.png"
          alt="ATLAS"
          className="h-full w-full scale-125 object-cover"
        />
      </div>
      {showText && (
        <div className="truncate">
          <span className="block bg-gradient-to-r from-[#046A38] via-[#0FA958] to-[#52C42E] bg-clip-text text-base font-extrabold tracking-widest text-transparent dark:from-[#84E148] dark:to-[#0FA958]">
            ATLAS
          </span>
          {subtitle && (
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-700/80 dark:text-emerald-400/90">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
