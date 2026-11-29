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
      className="glass-panel flex flex-col overflow-hidden rounded-xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-[#0D0F12] px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-teal-400/35 bg-[#0A0E14]">
            <img
              src="/logo.png"
              alt="RevCall"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">
              {t.title}
            </div>
            <div className="truncate text-xs text-teal-400">
              {isBotConfigured ? t.subConnected : t.subPreview}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono-tabular text-xs font-medium text-zinc-400">
            {alerts.length}
          </span>
          {alerts.length > 0 && (
            <button
              type="button"
              onClick={onClearAlerts}
              aria-label="Clear alerts"
              className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[660px]">
        {alerts.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-4 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-[#15181C] text-zinc-400">
              <Send className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-3 text-xs font-medium text-zinc-200">
              {t.emptyTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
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
                  className={`rounded-xl border p-3.5 transition-colors ${
                    alert.isNew
                      ? 'border-rose-500/40 bg-[#151114]'
                      : 'border-zinc-800 bg-[#0D0F12]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
                    <span className="truncate text-xs font-semibold text-rose-400">
                      {alert.title}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-zinc-500">
                      {alert.timestamp}
                    </span>
                  </div>

                  <pre className="mt-2.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-200">
                    {alert.text}
                  </pre>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5">
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums">
                      {alert.score > 0 && (
                        <span>{t.scoreLabel}: {alert.score}/10</span>
                      )}
                      {alert.potentialRevenue > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-rose-400 font-medium">
                            -{formatCurrencyAmount(alert.potentialRevenue, language, alert.currency || defaultCurrency)}
                          </span>
                        </>
                      )}
                      {alert.deliveryStatus === 'sent' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-teal-400">{t.sentBadge}</span>
                        </>
                      )}
                      {alert.deliveryStatus === 'error' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-400" title={alert.deliveryError}>
                            {t.errorBadge}
                          </span>
                        </>
                      )}
                    </div>

                    {alert.recordId && (
                      <button
                        type="button"
                        onClick={() => onOpenRecord(alert.recordId)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 transition-colors hover:text-teal-300 cursor-pointer"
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

      <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-[#0D0F12] px-4 py-2.5 text-[11px] text-zinc-500">
        <span>{t.footerHint}</span>
        <button
          type="button"
          onClick={onOpenSettings}
          className="text-teal-400 hover:text-teal-300 cursor-pointer"
        >
          {isBotConfigured ? t.editToken : t.connectBot}
        </button>
      </div>
    </aside>
  );
};
