import React from 'react';
import type { AppLanguage } from '../types/audit';

interface RevCallLogoProps {
  language?: AppLanguage;
}

export const RevCallLogo: React.FC<RevCallLogoProps> = () => {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2DCD0] bg-[#0A0E14]">
        <img
          src="/logo.png"
          alt="RevCall"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      </div>
      <span className="text-[17px] font-bold tracking-tight text-[#111111]">
        RevCall
      </span>
    </div>
  );
};
