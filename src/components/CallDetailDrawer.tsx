import React, { useEffect, useState } from 'react';
import {
  X,
  Send,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  MessageCircle,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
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
  onToggleFollowUp?: (record: AuditRecord, nextDone: boolean) => void | Promise<void>;
  togglingFollowUpId?: string | null;
}

function buildFallbackFollowUp(record: AuditRecord, language: AppLanguage): string {
  const name =
    record.clientName &&
    record.clientName !== 'Клиент' &&
    record.clientName !== 'Новое обращение'
      ? record.clientName.split('·')[0].trim()
      : '';
  const service = record.serviceRequested || '';
  if (language === 'en') {
    return `Hello${name ? `, ${name}` : ''}! Thank you for reaching out regarding ${service || 'your inquiry'}. We have open appointment slots today and tomorrow — would you like us to reserve a time for you?`;
  }
  if (language === 'hy') {
    return `Բարև Ձեզ${name ? `, ${name}` : ''}։ Շնորհակալություն դիմելու համար${service ? ` (${service})` : ''}։ Մենք ունենք ազատ ժամեր այսօր և վաղը՝ կցանկանա՞ք ամրագրել Ձեզ հարմար ժամ։`;
  }
  return `Здравствуйте${name ? `, ${name}` : ''}! Вы обращались по поводу ${service || 'наших услуг'}. Мы подобрали удобное окно для записи — подскажите, на какое время вам было бы комфортнее?`;
}

function buildWhatsAppHref(phone: string | undefined, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (digits.length >= 7) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://api.whatsapp.com/send?text=${encoded}`;
}

export const CallDetailDrawer: React.FC<CallDetailDrawerProps> = ({
  record: rawRecord,
  language,
  reportLanguage,
  defaultCurrency,
  onClose,
  onTelegramGenerated,
  onToggleFollowUp,
  togglingFollowUpId,
}) => {
  const t = TRANSLATIONS[language].drawer;
  const [isGenerating, setIsGenerating] = useState(false);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [copiedTg, setCopiedTg] = useState(false);
  const [copiedFollowUp, setCopiedFollowUp] = useState(false);

  const record = rawRecord ? localizeRecord(rawRecord, language) : null;

  useEffect(() => {
    setTelegramError(null);
    setCopiedTg(false);
    setCopiedFollowUp(false);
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
  const displayPhone = record.phoneNumber || record.phone;
  const displayClientName = record.contactName || record.clientName;
  const isFollowUpDone = Boolean(record.followUpDone);
  const isToggling = togglingFollowUpId === record.id;
  const followUpText =
    (record.followUpMessage || '').trim() ||
    buildFallbackFollowUp(record, language);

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

  const handleCopyTelegram = async () => {
    if (!record.telegramDraft) return;
    try {
      await navigator.clipboard.writeText(record.telegramDraft);
      setCopiedTg(true);
      setTimeout(() => setCopiedTg(false), 2000);
    } catch {
      setTelegramError('Clipboard copy failed.');
    }
  };

  const handleCopyFollowUp = async () => {
    try {
      await navigator.clipboard.writeText(followUpText);
      setCopiedFollowUp(true);
      setTimeout(() => setCopiedFollowUp(false), 2000);
    } catch {
      // ignore
    }
  };

  const scoreTone =
    record.score < 6
      ? 'text-[#B91C1C]'
      : record.score < 8
      ? 'text-[#111111]'
      : 'text-[#15803D]';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#111111]/40 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-[#E2DCD0] bg-[#FFFFFF]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2DCD0] px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6860] tabular-nums">
              {record.isBusinessCall !== false && (
                <span className="inline-flex items-center rounded-lg bg-[#111111] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  {t.badgeBusinessCall}
                </span>
              )}
              {record.managerName && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2DCD0] bg-[#FAF7F2] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                  <MapPin className="h-3 w-3 text-[#6B6860]" aria-hidden="true" />
                  <span>{record.managerName}</span>
                </span>
              )}
              <span className="font-mono-tabular">
                {translateDateLabel(record.dateLabel, language)}, {record.timestamp}
              </span>
              <span aria-hidden="true">·</span>
              <span>{translateChannel(record.channel, language)} ({record.durationOrLength})</span>
            </div>
            <h3 id="drawer-title" className="mt-2 text-lg font-bold text-[#111111]">
              {displayClientName}
              {displayPhone && displayPhone !== displayClientName ? (
                <span className="ml-2 font-mono-tabular text-sm font-medium text-[#6B6860]">
                  {displayPhone}
                </span>
              ) : null}
            </h3>
            <p className="mt-0.5 text-sm text-[#6B6860]">
              {record.serviceRequested}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-[#6B6860] transition-colors hover:bg-[#FAF7F2] hover:text-[#111111] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="grid grid-cols-3 gap-3 border-b border-[#E2DCD0] pb-6">
            <div>
              <div className="text-xs font-medium text-[#6B6860]">{t.adminScore}</div>
              <div className={`mt-1.5 font-mono-tabular text-2xl font-bold ${scoreTone}`}>
                {record.score} / 10
              </div>
              <div className="mt-1 text-xs text-[#6B6860]">{record.managerName || record.adminName}</div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#6B6860]">{t.leadStatus}</div>
              <div
                className={`mt-1.5 text-base font-bold ${
                  !record.isTargetLead
                    ? 'text-[#6B6860]'
                    : record.isLostLead
                    ? 'text-[#B91C1C]'
                    : 'text-[#15803D]'
                }`}
              >
                {!record.isTargetLead
                  ? t.statusNonTarget
                  : record.isLostLead
                  ? t.statusLost
                  : t.statusBooked}
              </div>
              <div className="mt-1 text-xs text-[#6B6860]">
                {record.isTargetLead ? t.targetTag : t.nonTargetTag}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#6B6860]">{t.lostRevenue}</div>
              <div
                className={`mt-1.5 font-mono-tabular text-2xl font-bold ${
                  record.potentialRevenue > 0 ? 'text-[#B91C1C]' : 'text-[#111111]'
                }`}
              >
                {formatCurrencyAmount(record.potentialRevenue, language, recCurrency)}
              </div>
              <div className="mt-1 text-xs text-[#6B6860] tabular-nums">
                {t.baseCheckTag}: {formatCurrencyAmount(record.avgCheck, language, recCurrency)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-4 sm:p-5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#6B6860]">
              {t.followUpTitle}
            </h4>
            <p className="mt-2 text-sm leading-relaxed text-[#111111]">
              {followUpText}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href={buildWhatsAppHref(displayPhone, followUpText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626]"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.openWhatsApp}</span>
              </a>
              <button
                type="button"
                onClick={handleCopyFollowUp}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
              >
                {copiedFollowUp ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                    <span>{t.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.copyText}</span>
                  </>
                )}
              </button>
              {onToggleFollowUp && (record.isLostLead || record.isLostRevenue || isFollowUpDone) && (
                <button
                  type="button"
                  disabled={isToggling}
                  onClick={() => onToggleFollowUp(record, !isFollowUpDone)}
                  aria-pressed={isFollowUpDone}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    isFollowUpDone
                      ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                      : 'border-[#E2DCD0] bg-[#FFFFFF] text-[#111111] hover:border-[#111111]'
                  }`}
                >
                  {isToggling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isFollowUpDone ? t.followUpDoneAction : t.markFollowUpDone}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold tracking-wide text-[#6B6860]">
              {record.isLostLead ? t.leakTitle : t.outcomeTitle}
            </h4>
            <p
              className={`mt-2 rounded-2xl border px-4 py-3 text-sm leading-relaxed ${
                record.isLostLead
                  ? 'border-[#FECACA] bg-[#FEE2E2]/60 text-[#B91C1C]'
                  : 'border-[#BBF7D0] bg-[#DCFCE7]/60 text-[#15803D]'
              }`}
            >
              {record.leakReason}
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold tracking-wide text-[#6B6860]">
              {t.mistakesTitle}
            </h4>
            {record.mistakes.length === 0 ? (
              <p className="mt-2 text-sm text-[#6B6860]">
                {t.noMistakes}
              </p>
            ) : (
              <ol className="mt-2.5 space-y-2">
                {record.mistakes.map((mistake, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-4 py-2.5 text-sm leading-relaxed text-[#111111]"
                  >
                    <span className="font-mono-tabular mt-0.5 text-xs font-semibold text-[#6B6860]">
                      0{idx + 1}.
                    </span>
                    <span>{mistake}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="border-t border-[#E2DCD0] pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="text-sm font-bold text-[#111111]">
                  {t.tgSectionTitle}
                </h4>
                <p className="mt-0.5 text-xs text-[#6B6860]">
                  {t.tgSectionSub}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateTelegram}
                disabled={isGenerating}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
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
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                <span>{telegramError}</span>
              </div>
            )}

            {record.telegramDraft && (
              <div className="mt-3 rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-4">
                <div className="mb-2 flex items-center justify-between border-b border-[#E2DCD0] pb-2">
                  <span className="text-xs font-semibold text-[#6B6860]">
                    {t.tgPreviewLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyTelegram}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DCD0] bg-[#FFFFFF] px-2.5 py-1 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
                  >
                    {copiedTg ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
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
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#111111]">
                  {record.telegramDraft}
                </pre>
              </div>
            )}
          </div>

          <div className="border-t border-[#E2DCD0] pt-5">
            <h4 className="text-xs font-bold tracking-wide text-[#6B6860]">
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
                        ? 'border-[#E2DCD0] bg-[#FAF7F2]'
                        : 'border-[#E2DCD0] bg-[#FFFFFF]'
                    }`}
                  >
                    <div
                      className={`text-xs font-bold ${
                        isAdmin ? 'text-[#111111]' : 'text-[#6B6860]'
                      }`}
                    >
                      {translateSpeaker(turn.speaker, language)}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-[#111111]">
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
