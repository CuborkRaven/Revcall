import React from 'react';
import { Send, ArrowUpRight, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { TRANSLATIONS, formatCurrencyAmount, localizeAlert } from '../i18n/translations';
import type { AppLanguage, CurrencyCode, TelegramAlertMessage } from '../types/audit';

interface TelegramBotWidgetProps {
  alerts: TelegramAlertMessage[];
  language: AppLanguage;
  defaultCurrency: CurrencyCode;
  isBotConfigured: boolean;
  onOpenRecord: (recordId: string) => void;
  onOpenSettings: () => void;
  onClearAlerts: () => void;
}

export const TelegramBotWidget: React.FC<TelegramBotWidgetProps> = ({
  alerts,
  language,
  defaultCurrency,
  isBotConfigured,
  onOpenRecord,
  onOpenSettings,
  onClearAlerts,
}) => {
  const t = TRANSLATIONS[language].tgWidget;

  return (
    <aside
      aria-label={t.title}
      className="flex flex-col overflow-hidden rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#E2DCD0] bg-[#FAF7F2] px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2DCD0] bg-[#0A0E14]">
            <img
              src="/logo.png"
              alt="RevCall"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[#111111]">
              {t.title}
            </div>
            <div className={`truncate text-xs font-medium ${isBotConfigured ? 'text-[#15803D]' : 'text-[#6B6860]'}`}>
              {isBotConfigured ? t.subConnected : t.subPreview}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono-tabular text-xs font-semibold text-[#6B6860]">
            {alerts.length}
          </span>
          {alerts.length > 0 && (
            <button
              type="button"
              onClick={onClearAlerts}
              aria-label="Clear alerts"
              className="rounded-lg p-1.5 text-[#6B6860] transition-colors hover:bg-[#FFFFFF] hover:text-[#111111] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[660px]">
        {alerts.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-4 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#6B6860]">
              <Send className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-3 text-xs font-semibold text-[#111111]">
              {t.emptyTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#6B6860]">
              {t.emptySub}
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {alerts.map((rawAlert) => {
              const alert = localizeAlert(rawAlert, language);
              return (
                <motion.div
                  key={alert.id}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    alert.isNew
                      ? 'border-[#FECACA] bg-[#FEE2E2]/40'
                      : 'border-[#E2DCD0] bg-[#FAF7F2]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#E2DCD0] pb-2">
                    <span className="truncate text-xs font-bold text-[#B91C1C]">
                      {alert.title}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-[#6B6860]">
                      {alert.timestamp}
                    </span>
                  </div>

                  <pre className="mt-2.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#111111]">
                    {alert.text}
                  </pre>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DCD0] pt-2.5">
                    <div className="flex items-center gap-2 text-[11px] text-[#6B6860] tabular-nums">
                      {alert.score > 0 && (
                        <span>{t.scoreLabel}: {alert.score}/10</span>
                      )}
                      {alert.potentialRevenue > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B91C1C] font-semibold">
                            -{formatCurrencyAmount(alert.potentialRevenue, language, alert.currency || defaultCurrency)}
                          </span>
                        </>
                      )}
                      {alert.deliveryStatus === 'sent' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#15803D] font-medium">{t.sentBadge}</span>
                        </>
                      )}
                      {alert.deliveryStatus === 'error' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B91C1C]" title={alert.deliveryError}>
                            {t.errorBadge}
                          </span>
                        </>
                      )}
                    </div>

                    {alert.recordId && (
                      <button
                        type="button"
                        onClick={() => onOpenRecord(alert.recordId)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] hover:underline cursor-pointer"
                      >
                        <span>{t.openBreakdown}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[#E2DCD0] bg-[#FAF7F2] px-4 py-2.5 text-[11px] text-[#6B6860]">
        <span>{t.footerHint}</span>
        <button
          type="button"
          onClick={onOpenSettings}
          className="font-semibold text-[#111111] hover:underline cursor-pointer"
        >
          {isBotConfigured ? t.editToken : t.connectBot}
        </button>
      </div>
    </aside>
  );
};
