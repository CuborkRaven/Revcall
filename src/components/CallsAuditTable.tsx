import React, { useMemo, useState } from 'react';
import { Search, ChevronRight, X } from 'lucide-react';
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
}

export const CallsAuditTable: React.FC<CallsAuditTableProps> = ({
  records,
  language,
  defaultCurrency,
  selectedId,
  onSelectRecord,
}) => {
  const t = TRANSLATIONS[language].table;
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const localizedRecords = useMemo(
    () => records.map((r) => localizeRecord(r, language)),
    [records, language]
  );

  const counts = useMemo(() => {
    return {
      all: localizedRecords.length,
      lost: localizedRecords.filter((r) => r.isTargetLead && r.isLostLead).length,
      low_score: localizedRecords.filter((r) => r.score < 6).length,
    };
  }, [localizedRecords]);

  const filteredRecords = useMemo(() => {
    const rawQuery = searchQuery.trim().toLowerCase();
    const queryTokens = rawQuery.split(/\s+/).filter(Boolean);
    const queryDigits = rawQuery.replace(/\D/g, '');

    return localizedRecords.filter((record) => {
      if (filter === 'lost' && !(record.isTargetLead && record.isLostLead)) {
        return false;
      }
      if (filter === 'low_score' && record.score >= 6) {
        return false;
      }
      if (!rawQuery) return true;

      const fullSearchText = [
        record.clientName,
        record.phone || '',
        record.companyName || '',
        record.serviceRequested,
        record.adminName,
        record.summary,
        record.leakReason,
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
    { key: 'lost', label: t.filterLost, count: counts.lost },
    { key: 'low_score', label: t.filterLow, count: counts.low_score },
  ];

  const isTrulyEmpty = records.length === 0;

  return (
    <section id="calls-table" aria-label={t.title}>
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-white/10 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">
              {t.title}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {t.subtitle}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2 pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/60 focus:outline-none sm:w-72"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Filter calls"
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1"
            >
              {filterButtons.map((btn) => {
                const active = filter === btn.key;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => setFilter(btn.key)}
                    className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'bg-indigo-500 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {btn.label} ({btn.count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {isTrulyEmpty ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-200">
              {t.emptyWorkspaceTitle}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {t.emptyWorkspaceSub}
            </p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-200">
              {t.emptyTitle}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {t.emptySub}
            </p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSearchQuery('');
              }}
              className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
            >
              {t.resetFilter}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.02] text-xs font-medium text-zinc-400">
                  <th scope="col" className="px-6 py-3.5 whitespace-nowrap">{t.colTime}</th>
                  <th scope="col" className="px-4 py-3.5">{t.colClient}</th>
                  <th scope="col" className="px-4 py-3.5 whitespace-nowrap">{t.colAdmin}</th>
                  <th scope="col" className="px-4 py-3.5 text-right whitespace-nowrap">{t.colScore}</th>
                  <th scope="col" className="px-4 py-3.5 whitespace-nowrap">{t.colStatus}</th>
                  <th scope="col" className="px-4 py-3.5 text-right whitespace-nowrap">{t.colLoss}</th>
                  <th scope="col" className="px-6 py-3.5">{t.colReason}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredRecords.map((record) => {
                  const isSelected = selectedId === record.id;
                  const scoreBadgeStyle =
                    record.score < 6
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                      : record.score < 8
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400';

                  const statusLabel = !record.isTargetLead
                    ? t.statusNonTarget
                    : record.isLostLead
                    ? t.statusLost
                    : t.statusBooked;

                  const statusColor = !record.isTargetLead
                    ? 'text-zinc-400'
                    : record.isLostLead
                    ? 'text-rose-400 font-medium'
                    : 'text-emerald-400 font-medium';

                  const recCurrency = record.currency || defaultCurrency;

                  return (
                    <tr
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
                      aria-label={record.clientName}
                      className={`group cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-indigo-500/10 ${
                        isSelected
                          ? 'bg-indigo-500/[0.09]'
                          : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="px-6 py-4 align-top whitespace-nowrap">
                        <div className="font-mono-tabular text-xs font-medium text-zinc-200">
                          {record.timestamp}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400 tabular-nums">
                          <span>{translateChannel(record.channel, language)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{record.durationOrLength}</span>
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div className="font-medium text-zinc-100">
                          {record.clientName}
                        </div>
                        <div className="mt-1 text-xs text-zinc-400">
                          {record.phone && record.phone !== record.clientName
                            ? `${record.phone} · ${record.serviceRequested}`
                            : record.serviceRequested}
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top whitespace-nowrap text-xs text-zinc-300">
                        {record.adminName}
                      </td>

                      <td className="px-4 py-4 align-top text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-mono-tabular text-xs font-semibold ${scoreBadgeStyle}`}
                        >
                          {record.score} / 10
                        </span>
                      </td>

                      <td className="px-4 py-4 align-top whitespace-nowrap text-xs">
                        <span className={statusColor}>{statusLabel}</span>
                      </td>

                      <td className="px-4 py-4 align-top text-right whitespace-nowrap">
                        <span
                          className={`font-mono-tabular text-xs font-medium ${
                            record.potentialRevenue > 0 ? 'text-rose-400' : 'text-zinc-500'
                          }`}
                        >
                          {formatCurrencyAmount(record.potentialRevenue, language, recCurrency)}
                        </span>
                      </td>

                      <td className="px-6 py-4 align-top max-w-xs">
                        <div className="flex items-start justify-between gap-3">
                          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-300">
                            {record.leakReason}
                          </p>
                          <ChevronRight
                            className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300"
                            aria-hidden="true"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
