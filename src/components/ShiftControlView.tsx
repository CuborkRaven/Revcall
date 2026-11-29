import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Square,
  Clock,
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

  // Auth gate states (when shift is not active)
  const [authCompanyInput, setAuthCompanyInput] = useState<string>('');
  const [authPasswordInput, setAuthPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [shakeTrigger, setShakeTrigger] = useState<number>(0);

  // Active shift states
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
        /* Protected Shift Authorization Card */
        <section className="glass-panel rounded-2xl p-6 sm:p-8" aria-label={t.authTitle}>
          <div className="mx-auto max-w-lg">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/35 bg-indigo-500/15 text-indigo-300 shadow-[0_0_28px_rgba(99,102,241,0.25)]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight text-zinc-100">
                {t.authTitle}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                {t.authSubtitle}
              </p>
            </div>

            {shiftNotice && (
              <div
                role="status"
                className={`mt-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                  shiftNotice.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                }`}
              >
                {shiftNotice.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                )}
                <span>{shiftNotice.message}</span>
              </div>
            )}

            <form
              onSubmit={handleAuthSubmit}
              className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl"
            >
              <div>
                <label
                  htmlFor="shift-auth-company"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-300"
                >
                  <Building2 className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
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
                  className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label
                  htmlFor="shift-auth-password"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-300"
                >
                  <Lock className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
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
                    className="font-mono-tabular w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 pr-11 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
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
                  className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{authError}</span>
                </motion.div>
              )}

              <button
                type="submit"
                className="mt-2 inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(99,102,241,0.38)] transition-all hover:bg-indigo-400 cursor-pointer"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>{t.loginStartBtn}</span>
              </button>
            </form>
          </div>
        </section>
      ) : (
        /* Unlocked Active Shift Control Panel */
        <section className="glass-panel rounded-2xl p-6" aria-label={t.title}>
          <div className="flex flex-col gap-3 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-zinc-100">{t.title}</h2>
              <p className="mt-1 text-sm text-zinc-400">
                {t.activeCompanyLabel}:{' '}
                <span className="font-semibold text-zinc-100">
                  {activeShift.companyName || companyName}
                </span>
              </p>
            </div>
            <div className="shrink-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <span>{t.statusActive}</span>
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
            {/* Timer + Admin Control Card */}
            <div className="lg:col-span-6 flex flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="text-xs font-medium text-zinc-400">{t.timerLabel}</div>
                  <div className="mt-2 font-mono-tabular text-4xl font-bold tracking-tight text-emerald-400 sm:text-5xl">
                    {formatDurationHMS(elapsedSeconds)}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs text-zinc-400">{t.startedAtLabel}</div>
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
                  <UserCheck className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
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
                  className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
                />
              </div>

              <button
                type="button"
                onClick={handleEndClick}
                disabled={isEnding}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-rose-500 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(244,63,94,0.3)] transition-all hover:bg-rose-400 disabled:opacity-60 cursor-pointer"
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

            {/* Live Shift KPI Preview */}
            <div className="lg:col-span-6 flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {t.currentMetricsTitle}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 flex-1">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">{t.metricCalls}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-semibold text-zinc-100">
                    {liveShiftMetrics.totalCalls}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">{t.metricAvgScore}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-semibold text-indigo-300">
                    {liveShiftMetrics.avgScore > 0 ? `${liveShiftMetrics.avgScore} / 10` : '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.07] p-4 flex flex-col justify-between">
                  <div className="text-xs text-rose-300">{t.metricLostLeads}</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-semibold text-rose-400">
                    {liveShiftMetrics.lostLeads}
                  </div>
                </div>

                <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.07] p-4 flex flex-col justify-between">
                  <div className="text-xs text-rose-300">{t.metricLostRev}</div>
                  <div className="mt-2 font-mono-tabular text-2xl font-semibold text-rose-400">
                    {formatCurrencyAmount(liveShiftMetrics.lostRevenue, language, currency)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Shift History Table */}
      <section className="glass-panel rounded-2xl overflow-hidden" aria-label={t.historyTitle}>
        <div className="flex flex-col gap-3 border-b border-white/10 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">{t.historyTitle}</h3>
            <p className="mt-0.5 text-xs text-zinc-400">{t.historySubtitle}</p>
          </div>

          {shiftHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 self-start rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.clearHistory}</span>
            </button>
          )}
        </div>

        {shiftHistory.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-zinc-200">{t.historyEmptyTitle}</p>
            <p className="mt-1 text-xs text-zinc-400">{t.historyEmptySub}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.02] text-xs font-medium text-zinc-400">
                  <th className="px-6 py-3.5 whitespace-nowrap">{t.colCompany}</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">{t.colAdmin}</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">{t.colPeriod}</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">{t.colDuration}</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">{t.colCalls}</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">{t.colScore}</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">{t.colLost}</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">{t.colLoss}</th>
                  <th className="px-6 py-3.5 whitespace-nowrap">{t.colTelegram}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {shiftHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-4 font-semibold text-zinc-100 whitespace-nowrap">
                      {item.companyName || companyName}
                    </td>
                    <td className="px-4 py-4 font-medium text-zinc-300 whitespace-nowrap">
                      {item.adminName}
                    </td>
                    <td className="px-4 py-4 font-mono-tabular text-xs text-zinc-400 whitespace-nowrap">
                      {formatTimeRange(item.startedAt, item.endedAt, language)}
                    </td>
                    <td className="px-4 py-4 font-mono-tabular text-xs font-semibold text-emerald-400 whitespace-nowrap">
                      {formatDurationHMS(item.durationSeconds)}
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tabular text-xs text-zinc-200 whitespace-nowrap">
                      {item.totalCalls}
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tabular text-xs text-zinc-200 whitespace-nowrap">
                      {item.averageScore > 0 ? `${item.averageScore} / 10` : '—'}
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tabular text-xs text-rose-400 whitespace-nowrap">
                      {item.lostLeads}
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tabular text-xs font-semibold text-rose-400 whitespace-nowrap">
                      {formatCurrencyAmount(item.totalLostRevenue, language, item.currency)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-xs">
                      {item.telegramSent ? (
                        <span className="text-emerald-400">{t.tgSent}</span>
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
