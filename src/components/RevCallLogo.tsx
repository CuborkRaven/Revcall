import React from 'react';
import type { AppLanguage } from '../types/audit';

interface RevCallLogoProps {
  language: AppLanguage;
}

export const RevCallLogo: React.FC<RevCallLogoProps> = ({ language }) => {
  return (
    <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] shadow-[0_0_22px_rgba(99,102,241,0.32)]">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="revcall-wave-grad" x1="2" y1="16" x2="22" y2="5" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="55%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#10B981" />
            </linearGradient>
          </defs>
          {/* Sound wave bars morphing into upward growth arrow */}
          <path
            d="M3 14V10M6.5 16.5V7.5M10 14.5V9.5M13.5 15L19.5 7M19.5 7H15.2M19.5 7V11.3"
            stroke="url(#revcall-wave-grad)"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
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
