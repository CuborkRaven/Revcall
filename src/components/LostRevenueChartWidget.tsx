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
      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 border-b border-[#E2DCD0] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]">
              <TrendingDown className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#111111]">{t.title}</h2>
              <p className="mt-0.5 text-xs text-[#6B6860]">{t.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 shrink-0">
            <div>
              <div className="text-[11px] font-medium text-[#6B6860]">{t.total30dLabel}</div>
              <div className="font-mono-tabular text-lg font-bold text-[#B91C1C]">
                {formatCurrencyAmount(total30dLoss, language, displayCurrency)}
              </div>
            </div>
            <div className="h-7 w-px bg-[#E2DCD0] hidden sm:block" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-medium text-[#6B6860]">{t.peakDayLabel}</div>
              <div className="font-mono-tabular text-sm font-semibold text-[#111111]">
                {formatCurrencyAmount(peakLoss, language, displayCurrency)}
              </div>
            </div>
            <div className="h-7 w-px bg-[#E2DCD0] hidden sm:block" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-medium text-[#6B6860]">{t.lostLeadsLabel}</div>
              <div className="font-mono-tabular text-sm font-semibold text-[#111111]">
                {totalLostLeads}
              </div>
            </div>
          </div>
        </div>

        <div className="relative mt-5 h-64 w-full">
          {!hasAnyData && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <div className="rounded-xl border border-[#E2DCD0] bg-[#FAF7F2]/95 px-4 py-2.5 text-center">
                <p className="text-xs font-semibold text-[#111111]">{t.emptyHint}</p>
              </div>
            </div>
          )}

          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 10, right: 14, left: 4, bottom: 4 }}
            >
              <CartesianGrid
                stroke="#EAE3D5"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: '#6B6860', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#E2DCD0' }}
                interval={4}
              />
              <YAxis
                tick={{ fill: '#6B6860', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={68}
                domain={[0, (dataMax: number) => (dataMax > 0 ? Math.ceil(dataMax * 1.15) : 10000)]}
                tickFormatter={(val: number) =>
                  val >= 1000 ? `${Math.round(val / 1000)}k` : String(val)
                }
              />
              <Tooltip
                cursor={{ stroke: 'rgba(17,17,17,0.2)', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0].payload as DayDataPoint;
                  return (
                    <div className="rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2.5">
                      <div className="text-[11px] font-medium text-[#6B6860]">
                        {point.fullDate}
                      </div>
                      <div className="mt-1 font-mono-tabular text-sm font-bold text-[#B91C1C]">
                        {formatCurrencyAmount(point.lostRevenue, language, displayCurrency)}
                      </div>
                      <div className="mt-1 text-[11px] text-[#6B6860] tabular-nums">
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
                stroke="#B91C1C"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#B91C1C', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                activeDot={{ r: 4.5, fill: '#111111', stroke: '#B91C1C', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
};
