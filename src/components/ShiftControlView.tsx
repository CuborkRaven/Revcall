import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Square,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Lock,
  Building2,
  Eye,
  EyeOff,
  LogIn,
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

const SHIFT_ACCESS_PASSWORD = 'Eb8cc.815';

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

  const [authCompanyInput, setAuthCompanyInput] = useState<string>('');
  const [authPasswordInput, setAuthPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [shakeTrigger, setShakeTrigger] = useState<number>(0);

  const [adminInput, setAdminInput] = useState<string>(
    activeShift?.adminName ||
      (language === 'en' ? 'Anna' : language === 'hy' ? 'Աննա' : 'Анна')
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isEnding, setIsEnding] = useState<boolean>(false);
  const [shiftNotice, setShiftNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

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

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShiftNotice(null);
    const cleanCompany = authCompanyInput.trim();
    if (cleanCompany.length < 2) {
      setAuthError(t.invalidCompanyError);
      setShakeTrigger((c) => c + 1);
      return;
    }
    if (authPasswordInput !== SHIFT_ACCESS_PASSWORD) {
      setAuthError(t.invalidPasswordError);
      setShakeTrigger((c) => c + 1);
      return;
    }

    setAuthError(null);
    setAuthPasswordInput('');
    const defaultAdmin =
      adminInput.trim() ||
      (language === 'en' ? 'Anna' : language === 'hy' ? 'Աննա' : 'Анна');
    onStartShift(cleanCompany, defaultAdmin);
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
        <section className="glass-panel rounded-xl p-6 sm:p-8" aria-label={t.authTitle}>
          <div className="mx-auto max-w-lg">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-400/35 bg-[#12161A] text-teal-400">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight text-white">
                {t.authTitle}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                {t.authSubtitle}
              </p>
            </div>

            {shiftNotice && (
              <div
                role="status"
                className={`mt-5 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-xs ${
                  shiftNotice.type === 'success'
                    ? 'border-teal-400/35 bg-teal-400/10 text-teal-200'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                }`}
              >
                {shiftNotice.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                )}
                <span>{shiftNotice.message}</span>
              </div>
            )}

            <form
              onSubmit={handleAuthSubmit}
              className="mt-6 space-y-4 rounded-xl border border-zinc-800 bg-[#0B0D10] p-6"
            >
              <div>
                <label
                  htmlFor="shift-auth-company"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-300"
                >
                  <Building2 className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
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
                  className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#121418] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-teal-400/65 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="shift-auth-password"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-300"
                >
                  <Lock className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                  <span>{t.passwordLabel}</span>
                </label>
                <div className="relative mt-2">
                  <input
                    id="shift-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={authPasswordInput}
                    onChange={(e) => {
                      setAuthPasswordInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder={t.passwordPlaceholder}
                    autoComplete="current-password"
                    className="font-mono-tabular w-full rounded-lg border border-zinc-800 bg-[#121418] px-3.5 py-2.5 pr-11 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-teal-400/65 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t.hidePassword : t.showPassword}
                    className="absolute inset-y-0 right-3 flex items-center text-zinc-400 transition-colors hover:text-zinc-200 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {authError && (
                <motion.div
                  key={shakeTrigger}
                  initial={{ x: 0 }}
                  animate={{ x: [0, -8, 8, -6, 6, -3, 3, 0] }}
                  transition={{ duration: 0.4, ease: 'easeInOut' }}
                  role="alert"
                  className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{authError}</span>
                </motion.div>
              )}

              <button
                type="submit"
                className="mt-2 inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-white px-6 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>{t.loginStartBtn}</span>
              </button>
            </form>
          </div>
        </section>
      ) : (
        <section className="glass-panel rounded-xl p-6" aria-label={t.title}>
          <div className="flex flex-col gap-3 border-b border-zinc-800 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">{t.title}</h2>
              <p className="mt-1 text-sm text-zinc-400">
                {t.activeCompanyLabel}:{' '}
                <span className="font-semibold text-white">
                  {activeShift.companyName || companyName}
                </span>
              </p>
            </div>
            <div className="shrink-0 text-xs font-semibold text-teal-400">
              {t.statusActive}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-6 rounded-xl border border-zinc-800 bg-[#0B0D10] p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="text-xs font-medium text-zinc-400">{t.timerLabel}</div>
                  <div className="mt-2 font-mono-tabular text-4xl font-bold tracking-tight text-teal-400 sm:text-5xl">
                    {formatDurationHMS(elapsedSeconds)}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs text-zinc-500">{t.startedAtLabel}</div>
                  <div className="mt-1 font-mono-tabular text-sm font-medium text-zinc-200">
                    {startedAtFormatted}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="shift-admin-input"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-300"
                >
                  <UserCheck className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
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
                  className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#121418] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-teal-400/65 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleEndClick}
                disabled={isEnding}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-6 py-3 text-sm font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 disabled:opacity-60 cursor-pointer"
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

            <div className="lg:col-span-6 flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#0B0D10] p-6">
              <div className="text-xs font-semibold tracking-wide text-zinc-400">
                {t.currentMetricsTitle}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 flex-1">
                <div className="rounded-lg border border-zinc-800 bg-[#121418] p-4 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">{t.metricCalls}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-semibold text-white">
                    {liveShiftMetrics.totalCalls}
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-[#121418] p-4 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">{t.metricAvgScore}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-semibold text-teal-400">
                    {liveShiftMetrics.avgScore > 0 ? `${liveShiftMetrics.avgScore} / 10` : '—'}
                  </div>
                </div>

                <div className="rounded-lg border border-rose-500/30 bg-[#151113] p-4 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">{t.metricLostLeads}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-semibold text-rose-400">
                    {liveShiftMetrics.lostLeads}
                  </div>
                </div>

                <div className="rounded-lg border border-rose-500/30 bg-[#151113] p-4 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">{t.metricLostRev}</div>
                  <div className="mt-2 font-mono-tabular text-2xl font-semibold text-rose-400">
                    {formatCurrencyAmount(liveShiftMetrics.lostRevenue, language, currency)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="glass-panel rounded-xl overflow-hidden" aria-label={t.historyTitle}>
        <div className="flex flex-col gap-3 border-b border-zinc-800 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">{t.historyTitle}</h3>
            <p className="mt-0.5 text-xs text-zinc-400">{t.historySubtitle}</p>
          </div>

          {shiftHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-zinc-800 bg-[#15181C] px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.clearHistory}</span>
            </button>
          )}
        </div>

        {shiftHistory.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-zinc-200">{t.historyEmptyTitle}</p>
            <p className="mt-1 text-xs text-zinc-500">{t.historyEmptySub}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#0D0F12] text-xs font-medium text-zinc-500">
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
              <tbody className="divide-y divide-zinc-800/70">
                {shiftHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-3.5 font-semibold text-white whitespace-nowrap">
                      {item.companyName || companyName}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-zinc-300 whitespace-nowrap">
                      {item.adminName}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs text-zinc-400 whitespace-nowrap">
                      {formatTimeRange(item.startedAt, item.endedAt, language)}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs font-semibold text-teal-400 whitespace-nowrap">
                      {formatDurationHMS(item.durationSeconds)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-zinc-200 whitespace-nowrap">
                      {item.totalCalls}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-zinc-200 whitespace-nowrap">
                      {item.averageScore > 0 ? `${item.averageScore} / 10` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-rose-400 whitespace-nowrap">
                      {item.lostLeads}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-xs font-semibold text-rose-400 whitespace-nowrap">
                      {formatCurrencyAmount(item.totalLostRevenue, language, item.currency)}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs">
                      {item.telegramSent ? (
                        <span className="text-teal-400">{t.tgSent}</span>
                      ) : item.telegramError ? (
                        <span className="text-amber-400" title={item.telegramError}>
                          {t.tgError}
                        </span>
                      ) : (
                        <span className="text-zinc-500">{t.tgPreview}</span>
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
