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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/40 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-summary-title"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2DCD0] px-6 py-4">
          <div>
            <h3 id="daily-summary-title" className="text-base font-semibold text-[#111111]">
              {t.title} — {companyName}
            </h3>
            <p className="mt-0.5 text-xs text-[#6B6860]">{t.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-[#6B6860] transition-colors hover:bg-[#FAF7F2] hover:text-[#111111] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#111111]" />
              <p className="mt-3 text-sm font-medium text-[#111111]">
                {t.loadingTitle}
              </p>
              <p className="mt-1 text-xs text-[#6B6860]">{t.loadingSub}</p>
            </div>
          ) : error ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-4 text-sm text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
              <span>{error}</span>
            </div>
          ) : summary ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-3.5">
                  <div className="text-[11px] font-medium text-[#6B6860]">
                    {t.totalCalls}
                  </div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#111111]">
                    {summary.totalCalls}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#FECACA] bg-[#FEE2E2]/55 p-3.5">
                  <div className="text-[11px] font-medium text-[#B91C1C]">
                    {t.lostLeads}
                  </div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#B91C1C]">
                    {summary.lostLeads}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#FECACA] bg-[#FEE2E2]/55 p-3.5">
                  <div className="text-[11px] font-medium text-[#B91C1C]">
                    {t.lostRevenue}
                  </div>
                  <div className="mt-1 font-mono-tabular text-xl font-bold text-[#B91C1C]">
                    {formatCurrencyAmount(
                      summary.totalLostRevenue,
                      language,
                      summary.currency || defaultCurrency
                    )}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#BBF7D0] bg-[#DCFCE7]/55 p-3.5">
                  <div className="text-[11px] font-medium text-[#15803D]">
                    {t.avgScore}
                  </div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#15803D]">
                    {summary.averageScore} / 10
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#6B6860]">
                  {t.verdictTitle}
                </h4>
                <p className="mt-2 rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-4 text-sm leading-relaxed text-[#111111]">
                  {summary.ownerVerdict}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#6B6860]">
                    {t.topMistakesTitle}
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {summary.topMistakes.map((m, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#111111]"
                      >
                        <span className="font-mono-tabular font-semibold text-[#B91C1C]">
                          0{i + 1}.
                        </span>
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-[#6B6860]">
                    {t.actionPlanTitle}
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {summary.actionPlan.map((step, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#111111]"
                      >
                        <span className="font-mono-tabular font-semibold text-[#15803D]">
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
                  <h4 className="text-xs font-semibold text-[#6B6860]">
                    {t.tgTextTitle}
                  </h4>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B6860] hover:text-[#111111] cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        <span className="text-[#15803D]">
                          {TRANSLATIONS[language].drawer.copied}
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{TRANSLATIONS[language].drawer.copy}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-2 whitespace-pre-wrap rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-4 font-sans text-xs leading-relaxed text-[#111111]">
                  {summary.telegramSummaryText}
                </pre>
              </div>

              {tgSendState && (
                <div
                  className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                    tgSendState.type === 'success'
                      ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                      : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                  }`}
                >
                  {tgSendState.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                  )}
                  <span>{tgSendState.message}</span>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {summary && !isLoading && (
          <div className="flex items-center justify-end gap-3 border-t border-[#E2DCD0] px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-[#6B6860] hover:text-[#111111] cursor-pointer"
            >
              {t.close}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={isSendingTg}
              className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 cursor-pointer"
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
