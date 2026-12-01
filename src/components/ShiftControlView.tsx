import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Square,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Clock,
  Building2,
  Play,
} from 'lucide-react';
import {
  TRANSLATIONS,
  formatCurrencyAmount,
  formatDurationHMS,
} from '../i18n/translations';
import type {
  ActiveShiftState,
  AppLanguage,
  AuditRecord,
  CurrencyCode,
  ShiftHistoryRecord,
} from '../types/audit';

interface ShiftControlViewProps {
  language: AppLanguage;
  companyName: string;
  currency: CurrencyCode;
  activeShift: ActiveShiftState | null;
  shiftHistory: ShiftHistoryRecord[];
  records: AuditRecord[];
  onStartShift: (companyName: string, adminName: string) => void;
  onUpdateShiftAdmin: (adminName: string) => void;
  onEndShift: () => Promise<{ ok: boolean; telegramSent: boolean; telegramError?: string }>;
  onClearHistory: () => void;
}

function formatTimeRange(startedAt: number, endedAt: number, lang: AppLanguage): string {
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'hy' ? 'hy-AM' : 'en-US';
  const datePart = new Date(startedAt).toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
  });
  const startHm = new Date(startedAt).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const endHm = new Date(endedAt).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} · ${startHm} — ${endHm}`;
}

export const ShiftControlView: React.FC<ShiftControlViewProps> = ({
  language,
  companyName,
  currency,
  activeShift,
  shiftHistory,
  records,
  onStartShift,
  onUpdateShiftAdmin,
  onEndShift,
  onClearHistory,
}) => {
  const t = TRANSLATIONS[language].shift;

  const [authCompanyInput, setAuthCompanyInput] = useState<string>(companyName || '');
  const [adminInput, setAdminInput] = useState<string>(
    activeShift?.adminName ||
      (language === 'en' ? 'Anna' : language === 'hy' ? 'Աննա' : 'Анна')
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [shakeTrigger, setShakeTrigger] = useState<number>(0);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isEnding, setIsEnding] = useState<boolean>(false);
  const [shiftNotice, setShiftNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (companyName && !activeShift) {
      setAuthCompanyInput(companyName);
    }
  }, [companyName, activeShift]);

  useEffect(() => {
    if (activeShift?.adminName) {
      setAdminInput(activeShift.adminName);
    }
  }, [activeShift?.adminName]);

  useEffect(() => {
    if (!activeShift) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeShift]);

  const elapsedSeconds = activeShift
    ? Math.max(0, Math.floor((nowMs - activeShift.startedAt) / 1000))
    : 0;

  const liveShiftMetrics = useMemo(() => {
    if (!activeShift) {
      return { totalCalls: 0, avgScore: 0, lostLeads: 0, lostRevenue: 0 };
    }
    const shiftRecords = records.filter(
      (r) => (r.createdAt ?? activeShift.startedAt) >= activeShift.startedAt
    );
    const totalCalls = shiftRecords.length;
    const lostLeads = shiftRecords.filter((r) => r.isTargetLead && r.isLostLead).length;
    const lostRevenue = shiftRecords.reduce(
      (sum, r) => sum + (r.isTargetLead && r.isLostLead ? r.potentialRevenue : 0),
      0
    );
    const avgScore =
      totalCalls > 0
        ? Math.round(
            (shiftRecords.reduce((sum, r) => sum + r.score, 0) / totalCalls) * 10
          ) / 10
        : 0;

    return { totalCalls, avgScore, lostLeads, lostRevenue };
  }, [activeShift, records]);

  const handleStartSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShiftNotice(null);
    const cleanCompany = authCompanyInput.trim() || companyName.trim();
    if (cleanCompany.length < 2) {
      setAuthError(t.invalidCompanyError);
      setShakeTrigger((c) => c + 1);
      return;
    }
    const cleanAdmin = adminInput.trim();
    if (!cleanAdmin) {
      setAuthError(t.invalidPasswordError);
      setShakeTrigger((c) => c + 1);
      return;
    }

    setAuthError(null);
    onStartShift(cleanCompany, cleanAdmin);
  };

  const handleEndClick = async () => {
    if (!activeShift || isEnding) return;
    setIsEnding(true);
    setShiftNotice(null);
    const res = await onEndShift();
    setIsEnding(false);
    if (res.telegramError) {
      setShiftNotice({
        type: 'error',
        message: `${t.lastReportToast} (${res.telegramError})`,
      });
    } else {
      setShiftNotice({
        type: 'success',
        message: res.telegramSent ? t.lastReportSentToast : t.lastReportToast,
      });
    }
  };

  const startedAtFormatted = activeShift
    ? new Date(activeShift.startedAt).toLocaleTimeString(
        language === 'ru' ? 'ru-RU' : language === 'hy' ? 'hy-AM' : 'en-US',
        { hour: '2-digit', minute: '2-digit', second: '2-digit' }
      )
    : '—';

  return (
    <div className="space-y-6">
      {!activeShift ? (
        <section className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6 sm:p-8" aria-label={t.authTitle}>
          <div className="mx-auto max-w-lg">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight text-[#111111]">
                {t.authTitle}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#6B6860]">
                {t.authSubtitle}
              </p>
            </div>

            {shiftNotice && (
              <div
                role="status"
                className={`mt-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
                  shiftNotice.type === 'success'
                    ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                    : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {shiftNotice.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                )}
                <span>{shiftNotice.message}</span>
              </div>
            )}

            <form
              onSubmit={handleStartSubmit}
              className="mt-6 space-y-4 rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-6"
            >
              <div>
                <label
                  htmlFor="shift-auth-company"
                  className="flex items-center gap-2 text-xs font-semibold text-[#111111]"
                >
                  <Building2 className="h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
                  <span>{t.companyNameLabel}</span>
                </label>
                <input
                  id="shift-auth-company"
                  type="text"
                  value={authCompanyInput}
                  onChange={(e) => {
                    setAuthCompanyInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder={t.companyNamePlaceholder}
                  autoComplete="organization"
                  className="mt-2 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="shift-admin-start"
                  className="flex items-center gap-2 text-xs font-semibold text-[#111111]"
                >
                  <UserCheck className="h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
                  <span>{t.passwordLabel}</span>
                </label>
                <input
                  id="shift-admin-start"
                  type="text"
                  value={adminInput}
                  onChange={(e) => {
                    setAdminInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder={t.passwordPlaceholder}
                  className="mt-2 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:outline-none"
                />
              </div>

              {authError && (
                <motion.div
                  key={shakeTrigger}
                  initial={{ x: 0 }}
                  animate={{ x: [0, -8, 8, -6, 6, -3, 3, 0] }}
                  transition={{ duration: 0.4, ease: 'easeInOut' }}
                  role="alert"
                  className="flex items-center gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#B91C1C]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C]" aria-hidden="true" />
                  <span>{authError}</span>
                </motion.div>
              )}

              <button
                type="submit"
                className="mt-2 inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#111111] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>{t.loginStartBtn}</span>
              </button>
            </form>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6" aria-label={t.title}>
          <div className="flex flex-col gap-3 border-b border-[#E2DCD0] pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#111111]">{t.title}</h2>
              <p className="mt-1 text-sm text-[#6B6860]">
                {t.activeCompanyLabel}:{' '}
                <span className="font-bold text-[#111111]">
                  {activeShift.companyName || companyName}
                </span>
              </p>
            </div>
            <div className="shrink-0 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] px-3 py-1 text-xs font-semibold text-[#15803D]">
              {t.statusActive}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-6 rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#6B6860]">{t.timerLabel}</div>
                  <div className="mt-2 font-mono-tabular text-4xl font-bold tracking-tight text-[#111111] sm:text-5xl">
                    {formatDurationHMS(elapsedSeconds)}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs text-[#6B6860]">{t.startedAtLabel}</div>
                  <div className="mt-1 font-mono-tabular text-sm font-semibold text-[#111111]">
                    {startedAtFormatted}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="shift-admin-input"
                  className="flex items-center gap-2 text-xs font-semibold text-[#111111]"
                >
                  <UserCheck className="h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
                  <span>{t.adminLabel}</span>
                </label>
                <input
                  id="shift-admin-input"
                  type="text"
                  value={adminInput}
                  onChange={(e) => {
                    setAdminInput(e.target.value);
                    onUpdateShiftAdmin(e.target.value);
                  }}
                  placeholder={t.adminPlaceholder}
                  className="mt-2 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleEndClick}
                disabled={isEnding}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-6 py-3 text-sm font-semibold text-[#B91C1C] transition-colors hover:bg-[#FECACA]/70 disabled:opacity-60 cursor-pointer"
              >
                {isEnding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{t.endingBtn}</span>
                  </>
                ) : (
                  <>
                    <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>{t.endBtn}</span>
                  </>
                )}
              </button>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-between rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-6">
              <div className="text-xs font-bold tracking-wide text-[#6B6860]">
                {t.currentMetricsTitle}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 flex-1">
                <div className="rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] p-4 flex flex-col justify-between">
                  <div className="text-xs text-[#6B6860]">{t.metricCalls}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-bold text-[#111111]">
                    {liveShiftMetrics.totalCalls}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] p-4 flex flex-col justify-between">
                  <div className="text-xs text-[#6B6860]">{t.metricAvgScore}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-bold text-[#15803D]">
                    {liveShiftMetrics.avgScore > 0 ? `${liveShiftMetrics.avgScore} / 10` : '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-[#FECACA] bg-[#FFFFFF] p-4 flex flex-col justify-between">
                  <div className="text-xs text-[#6B6860]">{t.metricLostLeads}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-bold text-[#B91C1C]">
                    {liveShiftMetrics.lostLeads}
                  </div>
                </div>

                <div className="rounded-xl border border-[#FECACA] bg-[#FFFFFF] p-4 flex flex-col justify-between">
                  <div className="text-xs text-[#6B6860]">{t.metricLostRev}</div>
                  <div className="mt-2 font-mono-tabular text-2xl font-bold text-[#B91C1C]">
                    {formatCurrencyAmount(liveShiftMetrics.lostRevenue, language, currency)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] overflow-hidden" aria-label={t.historyTitle}>
        <div className="flex flex-col gap-3 border-b border-[#E2DCD0] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-[#111111]">{t.historyTitle}</h3>
            <p className="mt-0.5 text-xs text-[#6B6860]">{t.historySubtitle}</p>
          </div>

          {shiftHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#6B6860] transition-colors hover:border-[#FECACA] hover:bg-[#FEE2E2] hover:text-[#B91C1C] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.clearHistory}</span>
            </button>
          )}
        </div>

        {shiftHistory.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[#111111]">{t.historyEmptyTitle}</p>
            <p className="mt-1 text-xs text-[#6B6860]">{t.historyEmptySub}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2DCD0] bg-[#FAF7F2] text-xs font-semibold text-[#6B6860]">
                  <th className="px-6 py-3 whitespace-nowrap">{t.colCompany}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{t.colAdmin}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{t.colPeriod}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{t.colDuration}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colCalls}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colScore}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colLost}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colLoss}</th>
                  <th className="px-6 py-3 whitespace-nowrap">{t.colTelegram}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DCD0]">
                {shiftHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAF7F2]/60 transition-colors">
                    <td className="px-6 py-3.5 font-bold text-[#111111] whitespace-nowrap">
                      {item.companyName || companyName}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[#111111] whitespace-nowrap">
                      {item.adminName}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs text-[#6B6860] whitespace-nowrap">
                      {formatTimeRange(item.startedAt, item.endedAt, language)}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs font-bold text-[#111111] whitespace-nowrap">
                      {formatDurationHMS(item.durationSeconds)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-[#111111] whitespace-nowrap">
                      {item.totalCalls}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-[#111111] whitespace-nowrap">
                      {item.averageScore > 0 ? `${item.averageScore} / 10` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs font-semibold text-[#B91C1C] whitespace-nowrap">
                      {item.lostLeads}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs font-bold text-[#B91C1C] whitespace-nowrap">
                      {formatCurrencyAmount(item.totalLostRevenue, language, item.currency)}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs">
                      {item.telegramSent ? (
                        <span className="font-semibold text-[#15803D]">{t.tgSent}</span>
                      ) : item.telegramError ? (
                        <span className="font-semibold text-[#B91C1C]" title={item.telegramError}>
                          {t.tgError}
                        </span>
                      ) : (
                        <span className="text-[#6B6860]">{t.tgPreview}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
