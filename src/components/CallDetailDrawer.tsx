import React, { useEffect, useState } from 'react';
import { X, Send, Copy, Check, Loader2, AlertCircle } from 'lucide-react';
import { safeFetchJson } from '../lib/safeFetchJson';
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
      const { data } = await safeFetchJson<{ telegramText: string }>(
        '/api/telegram-alert',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ record, language, reportLanguage }),
        }
      );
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
      ? 'text-zinc-200'
      : 'text-teal-400';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div
        className="glass-panel-elevated flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-zinc-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
              <span>{translateDateLabel(record.dateLabel, language)}, {record.timestamp}</span>
              <span aria-hidden="true">·</span>
              <span>{translateChannel(record.channel, language)} ({record.durationOrLength})</span>
            </div>
            <h3 id="drawer-title" className="mt-1.5 text-lg font-semibold text-white">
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
            className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="grid grid-cols-3 gap-3 border-b border-zinc-800 pb-6">
            <div>
              <div className="text-xs text-zinc-500">{t.adminScore}</div>
              <div className={`mt-1.5 font-mono-tabular text-2xl font-semibold ${scoreTone}`}>
                {record.score} / 10
              </div>
              <div className="mt-1 text-xs text-zinc-400">{record.adminName}</div>
            </div>

            <div>
              <div className="text-xs text-zinc-500">{t.leadStatus}</div>
              <div
                className={`mt-1.5 text-base font-semibold ${
                  !record.isTargetLead
                    ? 'text-zinc-300'
                    : record.isLostLead
                    ? 'text-rose-400'
                    : 'text-teal-400'
                }`}
              >
                {!record.isTargetLead
                  ? t.statusNonTarget
                  : record.isLostLead
                  ? t.statusLost
                  : t.statusBooked}
              </div>
              <div className="mt-1 text-xs text-zinc-500">
                {record.isTargetLead ? t.targetTag : t.nonTargetTag}
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-500">{t.lostRevenue}</div>
              <div
                className={`mt-1.5 font-mono-tabular text-2xl font-semibold ${
                  record.potentialRevenue > 0 ? 'text-rose-400' : 'text-zinc-200'
                }`}
              >
                {formatCurrencyAmount(record.potentialRevenue, language, recCurrency)}
              </div>
              <div className="mt-1 text-xs text-zinc-500 tabular-nums">
                {t.baseCheckTag}: {formatCurrencyAmount(record.avgCheck, language, recCurrency)}
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-zinc-400">
              {record.isLostLead ? t.leakTitle : t.outcomeTitle}
            </h4>
            <p
              className={`mt-2 rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                record.isLostLead
                  ? 'border-rose-500/30 bg-[#151113] text-rose-100'
                  : 'border-teal-400/30 bg-[#0F1415] text-zinc-100'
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
              <p className="mt-2 text-sm text-zinc-500">
                {t.noMistakes}
              </p>
            ) : (
              <ol className="mt-2.5 space-y-2">
                {record.mistakes.map((mistake, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-lg border border-zinc-800 bg-[#0B0D10] px-4 py-2.5 text-sm leading-relaxed text-zinc-200"
                  >
                    <span className="font-mono-tabular mt-0.5 text-xs font-semibold text-zinc-500">
                      0{idx + 1}.
                    </span>
                    <span>{mistake}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="border-t border-zinc-800 pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="text-sm font-semibold text-white">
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
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-400 cursor-pointer"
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
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{telegramError}</span>
              </div>
            )}

            {record.telegramDraft && (
              <div className="mt-3 rounded-xl border border-zinc-800 bg-[#0B0D10] p-4">
                <div className="mb-2 flex items-center justify-between border-b border-zinc-800 pb-2">
                  <span className="text-xs font-medium text-zinc-400">
                    {t.tgPreviewLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-[#15181C] px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:border-teal-400/50 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-teal-400" />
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

          <div className="border-t border-zinc-800 pt-5">
            <h4 className="text-xs font-semibold tracking-wide text-zinc-400">
              {t.dialogueTitle}
            </h4>
            <div className="mt-3 space-y-2.5">
              {record.compactDialogue.map((turn, idx) => {
                const isAdmin = turn.speaker === 'Администратор';
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border px-4 py-3 ${
                      isAdmin
                        ? 'border-teal-400/25 bg-[#0E1315]'
                        : 'border-zinc-800 bg-[#0B0D10]'
                    }`}
                  >
                    <div
                      className={`text-xs font-semibold ${
                        isAdmin ? 'text-teal-400' : 'text-zinc-400'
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
