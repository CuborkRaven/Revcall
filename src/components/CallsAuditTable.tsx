import React, { useMemo, useState } from 'react';
import {
  Search,
  ChevronRight,
  X,
  MessageCircle,
  Copy,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
} from 'lucide-react';
import {
  TRANSLATIONS,
  formatCurrencyAmount,
  localizeRecord,
  translateChannel,
} from '../i18n/translations';
import type {
  AppLanguage,
  AuditFilter,
  AuditRecord,
  CurrencyCode,
} from '../types/audit';

interface CallsAuditTableProps {
  records: AuditRecord[];
  language: AppLanguage;
  defaultCurrency: CurrencyCode;
  selectedId: string | null;
  onSelectRecord: (record: AuditRecord) => void;
  onToggleFollowUp?: (record: AuditRecord, nextDone: boolean) => void | Promise<void>;
  togglingFollowUpId?: string | null;
}

function buildFallbackFollowUp(record: AuditRecord, language: AppLanguage): string {
  const name = record.clientName && record.clientName !== 'Клиент' && record.clientName !== 'Новое обращение'
    ? record.clientName.split('·')[0].trim()
    : '';
  const service = record.serviceRequested || '';
  if (language === 'en') {
    return `Hello${name ? `, ${name}` : ''}! Thank you for reaching out regarding ${service || 'your inquiry'}. We have available appointment times today and tomorrow — would you like us to reserve a convenient slot for you?`;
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

export const CallsAuditTable: React.FC<CallsAuditTableProps> = ({
  records,
  language,
  defaultCurrency,
  selectedId,
  onSelectRecord,
  onToggleFollowUp,
  togglingFollowUpId,
}) => {
  const t = TRANSLATIONS[language].table;
  const td = TRANSLATIONS[language].drawer;
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const localizedRecords = useMemo(
    () => records.map((r) => localizeRecord(r, language)),
    [records, language]
  );

  const counts = useMemo(() => {
    return {
      all: localizedRecords.length,
      urgent: localizedRecords.filter(
        (r) => (r.isTargetLead && !r.isBooked) || r.score < 6
      ).length,
      booked: localizedRecords.filter((r) => r.isTargetLead && !r.isLostLead).length,
      mistakes: localizedRecords.filter((r) => r.mistakes.length > 0).length,
    };
  }, [localizedRecords]);

  const filteredRecords = useMemo(() => {
    const rawQuery = searchQuery.trim().toLowerCase();
    const queryTokens = rawQuery.split(/\s+/).filter(Boolean);
    const queryDigits = rawQuery.replace(/\D/g, '');

    return localizedRecords.filter((record) => {
      if (filter === 'urgent' && !((record.isTargetLead && !record.isBooked) || record.score < 6)) {
        return false;
      }
      if (filter === 'booked' && !(record.isTargetLead && !record.isLostLead)) {
        return false;
      }
      if (filter === 'mistakes' && record.mistakes.length === 0) {
        return false;
      }
      if (!rawQuery) return true;

      const fullSearchText = [
        record.clientName,
        record.contactName || '',
        record.phone || '',
        record.phoneNumber || '',
        record.managerName || '',
        record.companyName || '',
        record.serviceRequested,
        record.adminName,
        record.summary,
        record.leakReason,
        record.followUpMessage || '',
        record.rawTranscript || '',
        record.telegramDraft || '',
        ...record.mistakes,
        ...record.strengths,
        ...record.compactDialogue.map((turn) => turn.text),
      ]
        .join(' ')
        .toLowerCase();

      const matchesAllTokens = queryTokens.every((token) => {
        if (fullSearchText.includes(token)) return true;
        const tokenDigits = token.replace(/\D/g, '');
        if (tokenDigits.length >= 3) {
          const textDigits = fullSearchText.replace(/\D/g, '');
          return textDigits.includes(tokenDigits);
        }
        return false;
      });

      if (matchesAllTokens) return true;

      if (queryDigits.length >= 3) {
        const textDigits = fullSearchText.replace(/\D/g, '');
        if (textDigits.includes(queryDigits)) return true;
      }

      return false;
    });
  }, [localizedRecords, filter, searchQuery]);

  const filterButtons: { key: AuditFilter; label: string; count: number }[] = [
    { key: 'all', label: t.filterAll, count: counts.all },
    { key: 'urgent', label: t.filterUrgent, count: counts.urgent },
    { key: 'booked', label: t.filterBooked, count: counts.booked },
    { key: 'mistakes', label: t.filterMistakes, count: counts.mistakes },
  ];

  const handleCopyFollowUp = async (
    e: React.MouseEvent,
    recordId: string,
    text: string
  ) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(recordId);
      setTimeout(() => {
        setCopiedId((prev) => (prev === recordId ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const isTrulyEmpty = records.length === 0;

  return (
    <section id="calls-table" aria-label={t.title} className="space-y-4">
      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-5 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-[#E2DCD0] pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#111111]">
                {t.title}
              </h2>
              <p className="mt-0.5 text-xs text-[#6B6860]">
                {t.subtitle}
              </p>
            </div>

            <div className="relative sm:w-72">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6860]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] py-2 pl-9 pr-8 text-xs text-[#111111] placeholder:text-[#6B6860]/70 focus:border-[#111111] focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#6B6860] hover:text-[#111111] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter calls"
            className="flex flex-wrap items-center gap-2"
          >
            {filterButtons.map((btn) => {
              const active = filter === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => setFilter(btn.key)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'border-[#111111] bg-[#111111] text-white'
                      : 'border-[#E2DCD0] bg-[#FFFFFF] text-[#6B6860] hover:border-[#111111]/40 hover:text-[#111111]'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-white/75' : 'text-[#6B6860]'
                    }`}
                  >
                    {btn.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {isTrulyEmpty ? (
          <div className="px-4 py-14 text-center">
            <p className="text-sm font-semibold text-[#111111]">
              {t.emptyWorkspaceTitle}
            </p>
            <p className="mt-1 text-xs text-[#6B6860]">
              {t.emptyWorkspaceSub}
            </p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <p className="text-sm font-semibold text-[#111111]">
              {t.emptyTitle}
            </p>
            <p className="mt-1 text-xs text-[#6B6860]">
              {t.emptySub}
            </p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSearchQuery('');
              }}
              className="mt-4 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-4 py-2 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
            >
              {t.resetFilter}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredRecords.map((record) => {
              const isSelected = selectedId === record.id;
              const recCurrency = record.currency || defaultCurrency;
              const displayPhone = record.phoneNumber || record.phone;
              const displayClientName = record.contactName || record.clientName;
              const isFollowUpDone = Boolean(record.followUpDone);
              const isToggling = togglingFollowUpId === record.id;
              const followUpText =
                (record.followUpMessage || '').trim() ||
                (record.isLostLead || record.score < 7
                  ? buildFallbackFollowUp(record, language)
                  : '');

              const scoreBadgeStyle =
                record.score < 6
                  ? 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                  : record.score < 8
                  ? 'border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]'
                  : 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]';

              const statusLabel = !record.isTargetLead
                ? t.statusNonTarget
                : record.isLostLead
                ? t.statusLost
                : t.statusBooked;

              const statusBadgeStyle = !record.isTargetLead
                ? 'border-[#E2DCD0] bg-[#FAF7F2] text-[#6B6860]'
                : record.isLostLead
                ? 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                : 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]';

              return (
                <div
                  key={record.id}
                  onClick={() => onSelectRecord(record)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectRecord(record);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={displayClientName}
                  className={`group rounded-2xl border p-4 sm:p-5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 ${
                    isSelected
                      ? 'border-[#111111] bg-[#FAF7F2]'
                      : 'border-[#E2DCD0] bg-[#FFFFFF] hover:border-[#111111]/35'
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {record.isBusinessCall !== false && (
                          <span className="inline-flex items-center rounded-lg bg-[#111111] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                            {t.badgeBusinessCall}
                          </span>
                        )}
                        <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeStyle}`}>
                          {statusLabel}
                        </span>
                        {isFollowUpDone && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            <span>{t.followUpDoneBadge}</span>
                          </span>
                        )}
                        {record.managerName && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2DCD0] bg-[#FAF7F2] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                            <MapPin className="h-3 w-3 text-[#6B6860]" aria-hidden="true" />
                            <span>{record.managerName}</span>
                          </span>
                        )}
                        <span className="font-mono-tabular text-xs text-[#6B6860]">
                          {record.timestamp} · {translateChannel(record.channel, language)} · {record.durationOrLength}
                        </span>
                        {record.companyName && (
                          <span className="rounded-lg border border-[#E2DCD0] bg-[#FAF7F2] px-2 py-0.5 text-[11px] font-medium text-[#6B6860]">
                            {record.companyName}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="text-sm font-bold text-[#111111]">
                          {displayClientName}
                        </h3>
                        {displayPhone && displayPhone !== displayClientName && (
                          <span className="font-mono-tabular text-xs font-medium text-[#6B6860]">
                            {displayPhone}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#6B6860]">
                        {record.serviceRequested} · <span className="text-[#111111] font-medium">{record.managerName || record.adminName}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {record.potentialRevenue > 0 && (
                        <span className="font-mono-tabular text-sm font-bold text-[#B91C1C]">
                          -{formatCurrencyAmount(record.potentialRevenue, language, recCurrency)}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center rounded-xl border px-2.5 py-1 font-mono-tabular text-xs font-bold ${scoreBadgeStyle}`}
                      >
                        {record.score} / 10
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-[#6B6860] transition-transform group-hover:translate-x-0.5 group-hover:text-[#111111]"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[#111111]/85">
                    {record.leakReason}
                  </p>

                  {record.mistakes.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {record.mistakes.slice(0, 3).map((mistake, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg border border-[#E2DCD0] bg-[#FAF7F2] px-2.5 py-1 text-[11px] text-[#6B6860]"
                        >
                          {mistake}
                        </span>
                      ))}
                    </div>
                  )}

                  {(followUpText || (onToggleFollowUp && (record.isLostLead || record.isLostRevenue))) && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3.5 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] p-3.5"
                    >
                      <div className="flex flex-col gap-3">
                        {followUpText && (
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B6860]">
                              {t.followUpPreviewLabel}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#111111]">
                              {followUpText}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          {followUpText && (
                            <>
                              <a
                                href={buildWhatsAppHref(displayPhone, followUpText)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#262626]"
                              >
                                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{t.whatsappAction}</span>
                              </a>
                              <button
                                type="button"
                                onClick={(e) => handleCopyFollowUp(e, record.id, followUpText)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
                              >
                                {copiedId === record.id ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                                    <span>{td.copied}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{t.copyText}</span>
                                  </>
                                )}
                              </button>
                            </>
                          )}

                          {onToggleFollowUp && (record.isLostLead || record.isLostRevenue || isFollowUpDone) && (
                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFollowUp(record, !isFollowUpDone);
                              }}
                              aria-pressed={isFollowUpDone}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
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
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
