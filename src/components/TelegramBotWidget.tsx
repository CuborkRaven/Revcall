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
      className="glass-panel flex flex-col overflow-hidden rounded-2xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-xs font-bold text-white shadow-[0_0_16px_rgba(99,102,241,0.4)]">
            RC
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-100">
              {t.title}
            </div>
            <div className="truncate text-xs text-indigo-300">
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
              className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-zinc-200 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[660px]">
        {alerts.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-4 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-zinc-400">
              <Send className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-3 text-xs font-medium text-zinc-300">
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
                  initial={{ opacity: 0, y: -10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className={`rounded-2xl rounded-tl-sm border p-3.5 transition-colors ${
                    alert.isNew
                      ? 'border-rose-500/40 bg-rose-500/[0.08]'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                    <span className="truncate text-xs font-semibold text-rose-400">
                      {alert.title}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-zinc-400">
                      {alert.timestamp}
                    </span>
                  </div>

                  <pre className="mt-2.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-200">
                    {alert.text}
                  </pre>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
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
                          <span className="text-emerald-400">{t.sentBadge}</span>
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
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 transition-colors hover:text-indigo-300 cursor-pointer"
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

      <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-white/[0.02] px-4 py-2.5 text-[11px] text-zinc-400">
        <span>{t.footerHint}</span>
        <button
          type="button"
          onClick={onOpenSettings}
          className="text-indigo-400 hover:text-indigo-300 cursor-pointer"
        >
          {isBotConfigured ? t.editToken : t.connectBot}
        </button>
      </div>
    </aside>
  );
};
