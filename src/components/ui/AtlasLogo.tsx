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
        className={`${SIZE_MAP[size]} flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-md ring-1 ring-sky-500/25`}
      >
        <img
          src="/atlas-logo.png"
          alt="ATLAS"
          className="h-full w-full scale-110 object-cover"
        />
      </div>
      {showText && (
        <div className="truncate">
          <span className="block bg-gradient-to-r from-[#0284C7] via-[#2596FF] to-[#56C2FF] bg-clip-text text-base font-extrabold tracking-widest text-transparent dark:from-[#7DD3FC] dark:to-[#2596FF]">
            ATLAS
          </span>
          {subtitle && (
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-sky-700/80 dark:text-sky-400/90">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
