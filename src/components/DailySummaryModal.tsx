import React, { useEffect, useState } from 'react';
import { X, Send, Copy, Check, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { TRANSLATIONS, formatCurrencyAmount } from '../i18n/translations';
import type { AppLanguage, CurrencyCode, DailySummaryReport } from '../types/audit';

interface DailySummaryModalProps {
  isOpen: boolean;
  language: AppLanguage;
  defaultCurrency: CurrencyCode;
  companyName: string;
  summary: DailySummaryReport | null;
  isLoading: boolean;
  error: string | null;
  hasTelegramConfig: boolean;
  onSendToTelegram: (text: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const DailySummaryModal: React.FC<DailySummaryModalProps> = ({
  isOpen,
  language,
  defaultCurrency,
  companyName,
  summary,
  isLoading,
  error,
  hasTelegramConfig,
  onSendToTelegram,
  onClose,
}) => {
  const t = TRANSLATIONS[language].dailySummary;
  const [copied, setCopied] = useState(false);
  const [isSendingTg, setIsSendingTg] = useState(false);
  const [tgSendState, setTgSendState] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setTgSendState(null);
    setCopied(false);
  }, [isOpen, summary]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!summary?.telegramSummaryText) return;
    await navigator.clipboard.writeText(summary.telegramSummaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSend = async () => {
    if (!summary?.telegramSummaryText) return;
    setIsSendingTg(true);
    setTgSendState(null);
    const res = await onSendToTelegram(summary.telegramSummaryText);
    setIsSendingTg(false);
    if (res.ok) {
      setTgSendState({
        type: 'success',
        message: hasTelegramConfig
          ? language === 'en'
            ? 'Daily summary sent to owner Telegram and added to live preview.'
            : language === 'hy'
            ? 'Օրվա ամփոփումը ուղարկվել է սեփականատիրոջ Telegram և ավելացվել նախադիտման մեջ։'
            : 'Вечерняя сводка отправлена в Telegram владельцу и добавлена в предпросмотр.'
          : language === 'en'
          ? 'Added to Telegram bot preview (enter Bot Token & Chat ID in Settings for real delivery).'
          : language === 'hy'
          ? 'Ավելացվել է Telegram բոտի նախադիտման մեջ (իրական ուղարկման համար նշեք Token-ը և Chat ID-ն Կարգավորումներում)։'
          : 'Сводка добавлена в предпросмотр Telegram-бота (укажите Token и Chat ID в Настройках для реальной доставки).',
      });
    } else {
      setTgSendState({
        type: 'error',
        message: res.error || 'Telegram send failed.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-summary-title"
    >
      <div
        className="glass-panel-elevated flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h3 id="daily-summary-title" className="text-base font-semibold text-zinc-100">
              {t.title} — {companyName}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              {t.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
              <p className="mt-3 text-sm font-medium text-zinc-200">
                {t.loadingTitle}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {t.loadingSub}
              </p>
            </div>
          ) : error ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          ) : summary ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="text-[11px] text-zinc-400">{t.totalCalls}</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-semibold text-zinc-100">
                    {summary.totalCalls}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.08] p-3.5">
                  <div className="text-[11px] text-rose-300">{t.lostLeads}</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-semibold text-rose-400">
                    {summary.lostLeads}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.08] p-3.5">
                  <div className="text-[11px] text-rose-300">{t.lostRevenue}</div>
                  <div className="mt-1 font-mono-tabular text-xl font-semibold text-rose-400">
                    {formatCurrencyAmount(summary.totalLostRevenue, language, summary.currency || defaultCurrency)}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="text-[11px] text-zinc-400">{t.avgScore}</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-semibold text-zinc-100">
                    {summary.averageScore} / 10
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-zinc-400">{t.verdictTitle}</h4>
                <p className="mt-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-relaxed text-zinc-200">
                  {summary.ownerVerdict}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-400">
                    {t.topMistakesTitle}
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {summary.topMistakes.map((m, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs leading-relaxed text-zinc-200"
                      >
                        <span className="font-mono-tabular font-semibold text-rose-400">
                          0{i + 1}.
                        </span>
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-zinc-400">
                    {t.actionPlanTitle}
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {summary.actionPlan.map((step, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs leading-relaxed text-zinc-200"
                      >
                        <span className="font-mono-tabular font-semibold text-emerald-400">
                          0{i + 1}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-zinc-400">
                    {t.tgTextTitle}
                  </h4>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>{TRANSLATIONS[language].drawer.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{TRANSLATIONS[language].drawer.copy}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-2 whitespace-pre-wrap rounded-2xl border border-white/10 bg-white/[0.03] p-4 font-sans text-xs leading-relaxed text-zinc-200">
                  {summary.telegramSummaryText}
                </pre>
              </div>

              {tgSendState && (
                <div
                  className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                    tgSendState.type === 'success'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {tgSendState.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <span>{tgSendState.message}</span>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {summary && !isLoading && (
          <div className="flex items-center justify-end gap-3 border-t border-white/10 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              {t.close}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={isSendingTg}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all hover:bg-indigo-400 disabled:opacity-60 cursor-pointer"
            >
              {isSendingTg ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t.sendingBtn}</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.sendBtn}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
