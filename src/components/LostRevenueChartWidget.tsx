import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { TrendingDown } from 'lucide-react';
import { TRANSLATIONS, formatCurrencyAmount } from '../i18n/translations';
import type { AppLanguage, AuditRecord, CurrencyCode } from '../types/audit';

interface LostRevenueChartWidgetProps {
  records: AuditRecord[];
  language: AppLanguage;
  defaultCurrency: CurrencyCode;
}

interface DayDataPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  lostRevenue: number;
  lostLeads: number;
  totalInquiries: number;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const LostRevenueChartWidget: React.FC<LostRevenueChartWidgetProps> = ({
  records,
  language,
  defaultCurrency,
}) => {
  const t = TRANSLATIONS[language].chart;

  const displayCurrency =
    records.find((r) => r.isTargetLead && r.isLostLead && r.currency)?.currency ||
    defaultCurrency;

  const { chartData, total30dLoss, peakLoss, totalLostLeads } = useMemo(() => {
    const dayMap = new Map<
      string,
      { lostRevenue: number; lostLeads: number; totalInquiries: number }
    >();

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const points: DayDataPoint[] = [];

    const dateLocale = language === 'ru' ? 'ru-RU' : language === 'hy' ? 'hy-AM' : 'en-US';

    for (let offset = 29; offset >= 0; offset--) {
      const d = new Date(todayStart);
      d.setDate(todayStart.getDate() - offset);
      const key = toLocalDateKey(d);
      const label = d.toLocaleDateString(dateLocale, {
        day: '2-digit',
        month: '2-digit',
      });
      const fullDate = d.toLocaleDateString(dateLocale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      dayMap.set(key, { lostRevenue: 0, lostLeads: 0, totalInquiries: 0 });
      points.push({
        dateKey: key,
        label,
        fullDate,
        lostRevenue: 0,
        lostLeads: 0,
        totalInquiries: 0,
      });
    }

    for (const rec of records) {
      const recDate = rec.createdAt ? new Date(rec.createdAt) : todayStart;
      const key = toLocalDateKey(recDate);
      const bucket = dayMap.get(key);
      if (!bucket) continue;
      bucket.totalInquiries += 1;
      if (rec.isTargetLead && rec.isLostLead) {
        bucket.lostLeads += 1;
        bucket.lostRevenue += Number(rec.potentialRevenue) || 0;
      }
    }

    let totalLoss = 0;
    let maxLoss = 0;
    let lostCount = 0;

    for (const pt of points) {
      const bucket = dayMap.get(pt.dateKey);
      if (bucket) {
        pt.lostRevenue = bucket.lostRevenue;
        pt.lostLeads = bucket.lostLeads;
        pt.totalInquiries = bucket.totalInquiries;
        totalLoss += bucket.lostRevenue;
        lostCount += bucket.lostLeads;
        if (bucket.lostRevenue > maxLoss) {
          maxLoss = bucket.lostRevenue;
        }
      }
    }

    return {
      chartData: points,
      total30dLoss: totalLoss,
      peakLoss: maxLoss,
      totalLostLeads: lostCount,
    };
  }, [records, language]);

  const hasAnyData = records.length > 0;

  return (
    <section id="lost-revenue-trend" aria-label={t.title}>
      <div className="glass-panel rounded-xl p-6">
        <div className="flex flex-col gap-4 border-b border-zinc-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-[#15181C] text-rose-400">
              <TrendingDown className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">{t.title}</h2>
              <p className="mt-0.5 text-xs text-zinc-400">{t.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 shrink-0">
            <div>
              <div className="text-[11px] text-zinc-500">{t.total30dLabel}</div>
              <div className="font-mono-tabular text-lg font-semibold text-rose-400">
                {formatCurrencyAmount(total30dLoss, language, displayCurrency)}
              </div>
            </div>
            <div className="h-7 w-px bg-zinc-800 hidden sm:block" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-zinc-500">{t.peakDayLabel}</div>
              <div className="font-mono-tabular text-sm font-medium text-zinc-200">
                {formatCurrencyAmount(peakLoss, language, displayCurrency)}
              </div>
            </div>
            <div className="h-7 w-px bg-zinc-800 hidden sm:block" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-zinc-500">{t.lostLeadsLabel}</div>
              <div className="font-mono-tabular text-sm font-medium text-zinc-200">
                {totalLostLeads}
              </div>
            </div>
          </div>
        </div>

        <div className="relative mt-5 h-64 w-full">
          {!hasAnyData && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <div className="rounded-lg border border-zinc-800 bg-[#0B0D10]/95 px-4 py-2.5 text-center">
                <p className="text-xs font-medium text-zinc-300">{t.emptyHint}</p>
              </div>
            </div>
          )}

          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 10, right: 14, left: 4, bottom: 4 }}
            >
              <CartesianGrid
                stroke="rgba(255,255,255,0.05)"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: '#71717A', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#27272A' }}
                interval={4}
              />
              <YAxis
                tick={{ fill: '#71717A', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={68}
                domain={[0, (dataMax: number) => (dataMax > 0 ? Math.ceil(dataMax * 1.15) : 10000)]}
                tickFormatter={(val: number) =>
                  val >= 1000 ? `${Math.round(val / 1000)}k` : String(val)
                }
              />
              <Tooltip
                cursor={{ stroke: 'rgba(45,212,191,0.35)', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0].payload as DayDataPoint;
                  return (
                    <div className="rounded-lg border border-zinc-700 bg-[#121418] px-3.5 py-2.5 shadow-xl">
                      <div className="text-[11px] font-medium text-zinc-400">
                        {point.fullDate}
                      </div>
                      <div className="mt-1 font-mono-tabular text-sm font-semibold text-rose-400">
                        {formatCurrencyAmount(point.lostRevenue, language, displayCurrency)}
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                        {t.tooltipLeads(point.lostLeads, point.totalInquiries)}
                      </div>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="lostRevenue"
                name={t.seriesName}
                stroke="#2DD4BF"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#2DD4BF', stroke: '#08090B', strokeWidth: 1.5 }}
                activeDot={{ r: 4.5, fill: '#FFFFFF', stroke: '#2DD4BF', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
};
