import React from 'react';
import { TRANSLATIONS, formatCurrencyAmount } from '../i18n/translations';
import type { AppLanguage, AuditRecord, CurrencyCode } from '../types/audit';

interface KpiSummaryBarProps {
  records: AuditRecord[];
  language: AppLanguage;
  defaultCurrency: CurrencyCode;
}

export const KpiSummaryBar: React.FC<KpiSummaryBarProps> = ({
  records,
  language,
  defaultCurrency,
}) => {
  const t = TRANSLATIONS[language].kpi;

  const totalCalls = records.length;
  const targetLeads = records.filter((r) => r.isTargetLead).length;
  const lostClients = records.filter((r) => r.isTargetLead && r.isLostLead).length;
  const bookedCount = Math.max(0, targetLeads - lostClients);
  const lostRevenue = records.reduce(
    (sum, r) => sum + (r.isTargetLead && r.isLostLead ? r.potentialRevenue : 0),
    0
  );
  const recoverableRevenue = Math.round(lostRevenue * 0.45);
  const avgScore =
    totalCalls > 0
      ? Math.round((records.reduce((sum, r) => sum + r.score, 0) / totalCalls) * 10) / 10
      : 0;
  const scorePct = Math.min(100, Math.max(0, (avgScore / 10) * 100));
  const conversionPct = targetLeads > 0 ? Math.round((bookedCount / targetLeads) * 100) : 0;

  const displayCurrency =
    records.find((r) => r.isTargetLead && r.isLostLead && r.currency)?.currency ||
    defaultCurrency;

  return (
    <section id="kpi-overview" aria-label={t.lostRevenueTitle}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative overflow-hidden rounded-2xl border border-[#262626] bg-gradient-to-br from-[#111111] via-[#151517] to-[#1D1D20] p-5 text-white shadow-sm transition-colors hover:border-[#3F3F46]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/75">
              {t.lostRevenueTitle}
            </span>
            <span className="h-2 w-2 rounded-full bg-[#F87171]" aria-hidden="true" />
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-bold tracking-tight text-[#FCA5A5]">
            {formatCurrencyAmount(lostRevenue, language, displayCurrency)}
          </div>
          <div className="mt-2 text-xs text-white/65 tabular-nums">
            {t.lostRevenueSub(lostClients)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-5 transition-colors hover:border-[#111111]/25">
          <div className="text-xs font-semibold text-[#6B6860]">
            {t.recoverableTitle}
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-bold tracking-tight text-[#15803D]">
            {formatCurrencyAmount(recoverableRevenue, language, displayCurrency)}
          </div>
          <div className="mt-2 text-xs text-[#6B6860]">
            {t.recoverableSub}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-5 transition-colors hover:border-[#111111]/25">
          <div className="text-xs font-semibold text-[#6B6860]">
            {t.avgScoreTitle}
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 font-mono-tabular text-3xl font-bold tracking-tight text-[#111111]">
            <span>{avgScore > 0 ? avgScore.toFixed(1) : '—'}</span>
            <span className="text-base font-medium text-[#6B6860]">/ 10</span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EAE3D5]">
            <div
              className="h-full rounded-full bg-[#111111] transition-all duration-300"
              style={{ width: `${scorePct}%` }}
            />
          </div>
          <div className="mt-2 text-xs text-[#6B6860] tabular-nums">
            {t.avgScoreSub(totalCalls)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-5 transition-colors hover:border-[#111111]/25">
          <div className="text-xs font-semibold text-[#6B6860]">
            {t.conversionTitle}
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-bold tracking-tight text-[#111111]">
            {conversionPct}%
          </div>
          <div className="mt-2 text-xs text-[#6B6860] tabular-nums">
            {t.conversionSub(bookedCount, targetLeads)}
          </div>
        </div>
      </div>
    </section>
  );
};
