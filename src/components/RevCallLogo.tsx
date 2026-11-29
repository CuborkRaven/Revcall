import React from 'react';
import type { AppLanguage } from '../types/audit';

interface RevCallLogoProps {
  language: AppLanguage;
}

export const RevCallLogo: React.FC<RevCallLogoProps> = ({ language }) => {
  return (
    <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#091122] shadow-[0_0_22px_rgba(34,211,238,0.22)]">
        <img
          src="/logo.png"
          alt="RevCall"
          className="h-full w-full object-cover"
        />
      </div>

      <div className="flex flex-col leading-none">
        <span className="text-[17px] font-bold tracking-tight text-zinc-100">
          RevCall
        </span>
        <span className="mt-1 text-[10px] font-medium tracking-wide text-zinc-400">
          {language === 'ru'
            ? 'ИИ-аудит звонков и выручки'
            : language === 'hy'
            ? 'Զանգերի և հասույթի AI-աուդիտ'
            : 'AI Revenue & Call Audit'}
        </span>
      </div>
    </div>
  );
};
