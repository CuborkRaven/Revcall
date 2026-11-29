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
  const lostRevenue = records.reduce(
    (sum, r) => sum + (r.isTargetLead && r.isLostLead ? r.potentialRevenue : 0),
    0
  );

  const displayCurrency =
    records.find((r) => r.isTargetLead && r.isLostLead && r.currency)?.currency ||
    defaultCurrency;

  const phoneCount = records.filter((r) => r.channel === 'Звонок').length;
  const chatCount = records.filter((r) => r.channel === 'Переписка').length;
  const bookedCount = Math.max(0, targetLeads - lostClients);
  const lossShare = targetLeads > 0 ? Math.round((lostClients / targetLeads) * 100) : 0;

  return (
    <section id="kpi-overview" aria-label={t.totalTitle}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="glass-panel glass-panel-hover rounded-xl p-5">
          <div className="text-xs font-medium text-zinc-400">
            {t.totalTitle}
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-semibold tracking-tight text-white">
            {totalCalls}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
            <span>{t.callsLabel}: {phoneCount}</span>
            <span aria-hidden="true">·</span>
            <span>{t.chatsLabel}: {chatCount}</span>
          </div>
        </div>

        <div className="glass-panel glass-panel-hover rounded-xl p-5 border-teal-400/25">
          <div className="text-xs font-medium text-zinc-400">
            {t.targetTitle}
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-semibold tracking-tight text-white">
            {targetLeads}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-teal-400 tabular-nums">
            <span>{t.bookedLabel}: {bookedCount}</span>
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-[#141012] p-5 transition-colors hover:border-rose-500/45">
          <div className="text-xs font-medium text-zinc-400">
            {t.lostTitle}
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-semibold tracking-tight text-rose-400">
            {lostClients}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-rose-300/80 tabular-nums">
            <span>{t.lostShareLabel}: {lossShare}%</span>
            <span aria-hidden="true">·</span>
            <span>{t.needsReview}</span>
          </div>
        </div>

        <div className="glass-panel glass-panel-hover rounded-xl p-5">
          <div className="text-xs font-medium text-zinc-400">
            {t.revenueTitle}
          </div>
          <div className="mt-2.5 font-mono-tabular text-3xl font-semibold tracking-tight text-white">
            {formatCurrencyAmount(lostRevenue, language, displayCurrency)}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
            <span>{t.revenueSub}</span>
          </div>
        </div>
      </div>
    </section>
  );
};
