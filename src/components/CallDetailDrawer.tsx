import React, { useEffect, useState } from 'react';
import { X, Send, Copy, Check, Loader2, AlertCircle } from 'lucide-react';
import {
  TRANSLATIONS,
  formatCurrencyAmount,
  localizeRecord,
  translateChannel,
  translateDateLabel,
  translateSpeaker,
} from '../i18n/translations';
import type {
  AppLanguage,
  AuditRecord,
  CurrencyCode,
  ReportLanguage,
} from '../types/audit';

interface CallDetailDrawerProps {
  record: AuditRecord | null;
  language: AppLanguage;
  reportLanguage: ReportLanguage;
  defaultCurrency: CurrencyCode;
  onClose: () => void;
  onTelegramGenerated: (recordId: string, telegramText: string) => void;
}

export const CallDetailDrawer: React.FC<CallDetailDrawerProps> = ({
  record: rawRecord,
  language,
  reportLanguage,
  defaultCurrency,
  onClose,
  onTelegramGenerated,
}) => {
  const t = TRANSLATIONS[language].drawer;
  const [isGenerating, setIsGenerating] = useState(false);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const record = rawRecord ? localizeRecord(rawRecord, language) : null;

  useEffect(() => {
    setTelegramError(null);
    setCopied(false);
  }, [record?.id]);

  useEffect(() => {
    if (!record) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  const recCurrency = record.currency || defaultCurrency;

  const handleGenerateTelegram = async () => {
    setIsGenerating(true);
    setTelegramError(null);
    try {
      const response = await fetch('/api/telegram-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ record, language, reportLanguage }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Error generating alert');
      }
      onTelegramGenerated(record.id, data.telegramText);
    } catch (err: unknown) {
      setTelegramError(
        err instanceof Error ? err.message : 'Telegram alert error'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!record.telegramDraft) return;
    try {
      await navigator.clipboard.writeText(record.telegramDraft);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setTelegramError('Clipboard copy failed.');
    }
  };

  const scoreTone =
    record.score < 6
      ? 'text-rose-400'
      : record.score < 8
      ? 'text-amber-300'
      : 'text-emerald-400';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div
        className="glass-panel-elevated flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
              <span>{translateDateLabel(record.dateLabel, language)}, {record.timestamp}</span>
              <span aria-hidden="true">·</span>
              <span>{translateChannel(record.channel, language)} ({record.durationOrLength})</span>
            </div>
            <h3 id="drawer-title" className="mt-1.5 text-lg font-semibold text-zinc-100">
              {record.clientName}
            </h3>
            <p className="mt-0.5 text-sm text-zinc-400">
              {record.serviceRequested}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="grid grid-cols-3 gap-3 border-b border-white/10 pb-6">
            <div>
              <div className="text-xs text-zinc-400">{t.adminScore}</div>
              <div className={`mt-1.5 font-mono-tabular text-2xl font-semibold ${scoreTone}`}>
                {record.score} / 10
              </div>
              <div className="mt-1 text-xs text-zinc-400">{record.adminName}</div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">{t.leadStatus}</div>
              <div
                className={`mt-1.5 text-base font-semibold ${
                  !record.isTargetLead
                    ? 'text-zinc-300'
                    : record.isLostLead
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }`}
              >
                {!record.isTargetLead
                  ? t.statusNonTarget
                  : record.isLostLead
                  ? t.statusLost
                  : t.statusBooked}
              </div>
              <div className="mt-1 text-xs text-zinc-400">
                {record.isTargetLead ? t.targetTag : t.nonTargetTag}
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">{t.lostRevenue}</div>
              <div
                className={`mt-1.5 font-mono-tabular text-2xl font-semibold ${
                  record.potentialRevenue > 0 ? 'text-rose-400' : 'text-zinc-200'
                }`}
              >
                {formatCurrencyAmount(record.potentialRevenue, language, recCurrency)}
              </div>
              <div className="mt-1 text-xs text-zinc-400 tabular-nums">
                {t.baseCheckTag}: {formatCurrencyAmount(record.avgCheck, language, recCurrency)}
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-zinc-400">
              {record.isLostLead ? t.leakTitle : t.outcomeTitle}
            </h4>
            <p
              className={`mt-2 rounded-2xl border px-4 py-3 text-sm leading-relaxed ${
                record.isLostLead
                  ? 'border-rose-500/25 bg-rose-500/[0.08] text-rose-100'
                  : 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-100'
              }`}
            >
              {record.leakReason}
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-zinc-400">
              {t.mistakesTitle}
            </h4>
            {record.mistakes.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">
                {t.noMistakes}
              </p>
            ) : (
              <ol className="mt-2.5 space-y-2">
                {record.mistakes.map((mistake, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm leading-relaxed text-zinc-200"
                  >
                    <span className="font-mono-tabular mt-0.5 text-xs font-semibold text-zinc-400">
                      0{idx + 1}.
                    </span>
                    <span>{mistake}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="border-t border-white/10 pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="text-sm font-semibold text-zinc-100">
                  {t.tgSectionTitle}
                </h4>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {t.tgSectionSub}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateTelegram}
                disabled={isGenerating}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-400 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>{t.tgGenerating}</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.tgGenerateBtn}</span>
                  </>
                )}
              </button>
            </div>

            {telegramError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{telegramError}</span>
              </div>
            )}

            {record.telegramDraft && (
              <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-xs font-medium text-zinc-400">
                    {t.tgPreviewLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{t.copy}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-200">
                  {record.telegramDraft}
                </pre>
              </div>
            )}
          </div>

          <div className="border-t border-white/10 pt-5">
            <h4 className="text-xs font-semibold tracking-wide text-zinc-400">
              {t.dialogueTitle}
            </h4>
            <div className="mt-3 space-y-2.5">
              {record.compactDialogue.map((turn, idx) => {
                const isAdmin = turn.speaker === 'Администратор';
                return (
                  <div
                    key={idx}
                    className={`rounded-2xl border px-4 py-3 ${
                      isAdmin
                        ? 'border-indigo-500/25 bg-indigo-500/[0.07]'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div
                      className={`text-xs font-semibold ${
                        isAdmin ? 'text-indigo-300' : 'text-zinc-300'
                      }`}
                    >
                      {translateSpeaker(turn.speaker, language)}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-200">
                      {turn.text}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
