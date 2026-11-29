import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Calculator,
  ShieldAlert,
  TrendingUp,
  Send,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { TRANSLATIONS } from '../i18n/translations';
import type { AppLanguage } from '../types/audit';

interface LandingPageProps {
  language: AppLanguage;
  isAuthenticated: boolean;
  onGoToDashboard: () => void;
  onRequireAuth: () => void;
}

function formatRub(amount: number, lang: AppLanguage): string {
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'hy' ? 'hy-AM' : 'en-US';
  return `${new Intl.NumberFormat(locale).format(Math.round(amount))} ₽`;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  language,
  isAuthenticated,
  onGoToDashboard,
  onRequireAuth,
}) => {
  const handleProtectedAction = () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    onGoToDashboard();
  };

  const handleCalculateLossesClick = () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    document.getElementById('roi-calculator')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };
  const t = TRANSLATIONS[language].landing;

  const [callsPerDay, setCallsPerDay] = useState<number>(25);
  const [avgCheck, setAvgCheck] = useState<number>(18500);
  const [lossPercent, setLossPercent] = useState<number>(22);
  const [heroPreviewMode, setHeroPreviewMode] = useState<'lost' | 'saved'>('lost');

  const roi = useMemo(() => {
    const monthlyCalls = callsPerDay * 30;
    const lostLeadsPerMonth = Math.round(monthlyCalls * (lossPercent / 100));
    const monthlyLostRevenue = lostLeadsPerMonth * avgCheck;
    const recoverableRevenue = Math.round(monthlyLostRevenue * 0.45);
    return {
      monthlyCalls,
      lostLeadsPerMonth,
      monthlyLostRevenue,
      recoverableRevenue,
    };
  }, [callsPerDay, avgCheck, lossPercent]);

  return (
    <div className="space-y-24 pb-20">
      {/* Hero Section */}
      <section className="pt-10 lg:pt-14">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="text-xs font-semibold tracking-wide text-indigo-400">
              {t.badge}
            </div>

            <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight text-zinc-100 sm:text-5xl lg:leading-[1.12] text-balance">
              {t.heroTitleStart}{' '}
              <span className="bg-gradient-to-r from-indigo-400 via-indigo-200 to-emerald-400 bg-clip-text text-transparent">
                {t.heroTitleGradient}
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              {t.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleProtectedAction}
                className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-2xl bg-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_0_28px_rgba(99,102,241,0.4)] transition-all hover:bg-indigo-400 hover:-translate-y-0.5 cursor-pointer"
              >
                <span>{t.btnLaunchDemo}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCalculateLossesClick}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-zinc-200 backdrop-blur-xl transition-all hover:border-white/20 hover:bg-white/[0.06] cursor-pointer"
              >
                <Calculator className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                <span>{t.btnCalcLosses}</span>
              </button>
            </div>

            <div className="mt-9 border-t border-white/10 pt-6 text-xs text-zinc-400">
              {t.trustLine}
            </div>
          </div>

          {/* Interactive Live Telegram Preview Widget on Hero */}
          <div className="lg:col-span-5 flex">
            <div className="glass-panel glass-panel-hover flex w-full flex-col justify-between rounded-2xl p-6">
              <div>
                {/* Telegram Header */}
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300">
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-zinc-100">
                        {t.heroPreviewHeader}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {t.heroPreviewSub}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setHeroPreviewMode((prev) => (prev === 'lost' ? 'saved' : 'lost'))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>{t.heroPreviewSimulate}</span>
                  </button>
                </div>

                {/* Live Interactive Message Card */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={heroPreviewMode}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-5 space-y-4"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">{t.heroPreviewCallLabel}</span>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          heroPreviewMode === 'lost'
                            ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {heroPreviewMode === 'lost'
                          ? t.heroPreviewStateLost
                          : t.heroPreviewStateSaved}
                      </span>
                    </div>

                    <div
                      className={`rounded-2xl border p-4 ${
                        heroPreviewMode === 'lost'
                          ? 'border-rose-500/30 bg-rose-500/[0.06]'
                          : 'border-emerald-500/30 bg-emerald-500/[0.06]'
                      }`}
                    >
                      <div className="text-sm font-semibold text-zinc-100">
                        {t.heroPreviewClient}
                      </div>

                      {heroPreviewMode === 'lost' ? (
                        <>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono-tabular text-zinc-300">
                              {t.heroPreviewScore}
                            </span>
                            <span className="font-mono-tabular font-semibold text-rose-400">
                              {t.heroPreviewLoss}
                            </span>
                          </div>
                          <p className="mt-3 text-xs leading-relaxed text-zinc-300">
                            {t.heroPreviewReason}
                          </p>
                        </>
                      ) : (
                        <p className="mt-2.5 text-xs leading-relaxed text-emerald-200">
                          {t.heroPreviewSavedText}
                        </p>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-xs">
                <span className="text-zinc-400">
                  Telegram Bot API · 0.4s delivery
                </span>
                <button
                  type="button"
                  onClick={handleProtectedAction}
                  className="font-semibold text-indigo-400 transition-colors hover:text-indigo-300 cursor-pointer"
                >
                  {t.heroPreviewOpenDash}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mechanism Steps */}
      <section aria-label="Mechanism" className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {t.steps.map((step) => (
          <div
            key={step.num}
            className="glass-panel glass-panel-hover rounded-2xl p-6"
          >
            <div className="font-mono-tabular text-xs font-semibold text-indigo-400">
              {step.num}.
            </div>
            <h3 className="mt-2.5 text-base font-semibold text-zinc-100">
              {step.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              {step.desc}
            </p>
          </div>
        ))}
      </section>

      {/* Interactive ROI Calculator */}
      <section id="roi-calculator" aria-label={t.calcTitle}>
        <div className="glass-panel rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col gap-2 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-zinc-100">
                {t.calcTitle}
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                {t.calcSubtitle}
              </p>
            </div>
            <div className="text-xs text-zinc-400 tabular-nums">
              {t.calcDaysNote}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-7">
              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-calls" className="font-medium text-zinc-200">
                    {t.calcCallsLabel}
                  </label>
                  <span className="font-mono-tabular text-base font-semibold text-indigo-400">
                    {callsPerDay} {t.calcPerDay}
                  </span>
                </div>
                <input
                  id="calc-calls"
                  type="range"
                  min={5}
                  max={150}
                  step={1}
                  value={callsPerDay}
                  onChange={(e) => setCallsPerDay(Number(e.target.value))}
                  className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-indigo-500"
                />
                <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-zinc-500">
                  <span>5</span>
                  <span>75</span>
                  <span>150</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-check" className="font-medium text-zinc-200">
                    {t.calcCheckLabel}
                  </label>
                  <span className="font-mono-tabular text-base font-semibold text-indigo-400">
                    {formatRub(avgCheck, language)}
                  </span>
                </div>
                <input
                  id="calc-check"
                  type="range"
                  min={2000}
                  max={100000}
                  step={500}
                  value={avgCheck}
                  onChange={(e) => setAvgCheck(Number(e.target.value))}
                  className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-indigo-500"
                />
                <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-zinc-500">
                  <span>2 000 ₽</span>
                  <span>50 000 ₽</span>
                  <span>100 000 ₽</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-loss" className="font-medium text-zinc-200">
                    {t.calcLossLabel}
                  </label>
                  <span className="font-mono-tabular text-base font-semibold text-rose-400">
                    {lossPercent}%
                  </span>
                </div>
                <input
                  id="calc-loss"
                  type="range"
                  min={5}
                  max={60}
                  step={1}
                  value={lossPercent}
                  onChange={(e) => setLossPercent(Number(e.target.value))}
                  className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-rose-500"
                />
                <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-zinc-500">
                  <span>5%</span>
                  <span>25%</span>
                  <span>60%</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] p-6 backdrop-blur-xl space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-rose-300">
                  <ShieldAlert className="h-4 w-4 text-rose-400" aria-hidden="true" />
                  <span>{t.calcMonthlyLossTitle}</span>
                </div>
                <div className="mt-2 font-mono-tabular text-3xl font-bold tracking-tight text-rose-400 sm:text-4xl">
                  {formatRub(roi.monthlyLostRevenue, language)}
                </div>
                <div className="mt-1.5 text-xs text-zinc-400 tabular-nums">
                  {t.calcMonthlyLostLeads(roi.lostLeadsPerMonth, roi.monthlyCalls)}
                </div>
              </div>

              <div className="border-t border-white/10 pt-4">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                  <TrendingUp className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>{t.calcRecoveryTitle}</span>
                </div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-semibold text-emerald-400">
                  + {formatRub(roi.recoverableRevenue, language)} {t.calcPerMonth}
                </div>
              </div>

              <button
                type="button"
                onClick={handleProtectedAction}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-all hover:bg-indigo-400 cursor-pointer"
              >
                <span>{t.calcCta}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" aria-label={t.pricingTitle}>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-100 sm:text-3xl">
            {t.pricingTitle}
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            {t.pricingSubtitle}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3 items-stretch">
          {t.plans.map((plan) => (
            <div
              key={plan.name}
              className={`glass-panel-hover flex flex-col justify-between rounded-2xl p-6 ${
                plan.featured
                  ? 'border border-indigo-500/45 bg-indigo-500/[0.06] backdrop-blur-xl shadow-[0_0_40px_rgba(99,102,241,0.12)]'
                  : 'glass-panel'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between">
                  <h3 className="text-lg font-bold text-zinc-100">{plan.name}</h3>
                  {plan.featured && (
                    <span className="text-xs font-semibold text-indigo-400">
                      {t.pricingPopular}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-400">{plan.audience}</p>

                <div className="mt-5 flex items-baseline gap-2 border-b border-white/10 pb-5">
                  <span className="font-mono-tabular text-4xl font-bold text-zinc-100">
                    {plan.price}
                  </span>
                  <span className="text-xs text-zinc-400">{plan.cadence}</span>
                </div>

                <ul className="mt-5 space-y-3 text-sm text-zinc-300">
                  {plan.limits.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <Check
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          plan.featured ? 'text-indigo-400' : 'text-emerald-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-xs leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={handleProtectedAction}
                className={`mt-8 w-full rounded-xl px-4 py-3 text-sm font-semibold transition-all cursor-pointer ${
                  plan.featured
                    ? 'bg-indigo-500 text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] hover:bg-indigo-400'
                    : 'border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08]'
                }`}
              >
                {t.pricingCta}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
