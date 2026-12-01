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
    <div className="space-y-16 pb-20">
      {/* Hero Section */}
      <section className="pt-6 lg:pt-12">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="inline-flex w-fit items-center rounded-full border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-1 text-xs font-medium tracking-wide text-[#111111]">
              {t.badge}
            </div>

            <h1 className="mt-5 max-w-2xl text-3xl font-bold tracking-tight text-[#111111] sm:text-5xl lg:leading-[1.08] text-balance">
              {t.heroTitleStart}{' '}
              <span className="text-[#6B6860]">{t.heroTitleGradient}</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#6B6860] sm:text-lg">
              {t.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={handleProtectedAction}
                className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-xl bg-[#111111] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
              >
                <span>{t.btnLaunchDemo}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCalculateLossesClick}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-6 py-3 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#FAF7F2] cursor-pointer"
              >
                <Calculator className="h-4 w-4 text-[#111111]" aria-hidden="true" />
                <span>{t.btnCalcLosses}</span>
              </button>
            </div>

            <div className="mt-9 border-t border-[#E2DCD0] pt-5 text-xs text-[#6B6860]">
              {t.trustLine}
            </div>
          </div>

          {/* Interactive Live Telegram Preview Widget on Hero */}
          <div className="lg:col-span-5 flex">
            <div className="flex w-full flex-col justify-between rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
              <div>
                <div className="flex items-center justify-between gap-3 border-b border-[#E2DCD0] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#111111]">
                        {t.heroPreviewHeader}
                      </div>
                      <div className="text-xs text-[#6B6860]">
                        {t.heroPreviewSub}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setHeroPreviewMode((prev) => (prev === 'lost' ? 'saved' : 'lost'))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#111111] transition-colors hover:bg-[#EAE3D5]/60 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3 text-[#111111]" aria-hidden="true" />
                    <span>{t.heroPreviewSimulate}</span>
                  </button>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={heroPreviewMode}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-5 space-y-4"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6B6860]">{t.heroPreviewCallLabel}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          heroPreviewMode === 'lost'
                            ? 'border border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                            : 'border border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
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
                          ? 'border-[#FECACA] bg-[#FEE2E2]/45'
                          : 'border-[#BBF7D0] bg-[#DCFCE7]/50'
                      }`}
                    >
                      <div className="text-sm font-semibold text-[#111111]">
                        {t.heroPreviewClient}
                      </div>

                      {heroPreviewMode === 'lost' ? (
                        <>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono-tabular text-[#6B6860]">
                              {t.heroPreviewScore}
                            </span>
                            <span className="font-mono-tabular font-semibold text-[#B91C1C]">
                              {t.heroPreviewLoss}
                            </span>
                          </div>
                          <p className="mt-3 text-xs leading-relaxed text-[#111111]/85">
                            {t.heroPreviewReason}
                          </p>
                        </>
                      ) : (
                        <p className="mt-2.5 text-xs leading-relaxed text-[#15803D]">
                          {t.heroPreviewSavedText}
                        </p>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[#E2DCD0] pt-4 text-xs">
                <span className="font-mono-tabular text-[#6B6860]">
                  Telegram Bot API · 0.4s
                </span>
                <button
                  type="button"
                  onClick={handleProtectedAction}
                  className="font-semibold text-[#111111] underline decoration-[#E2DCD0] underline-offset-4 transition-colors hover:decoration-[#111111] cursor-pointer"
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
            className="rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF] p-6 transition-colors hover:border-[#CFC7B7]"
          >
            <div className="font-mono-tabular text-xs font-bold text-[#111111]">
              {step.num}.
            </div>
            <h3 className="mt-2.5 text-base font-semibold text-[#111111]">
              {step.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#6B6860]">
              {step.desc}
            </p>
          </div>
        ))}
      </section>

      {/* Interactive ROI Calculator */}
      <section id="roi-calculator" aria-label={t.calcTitle}>
        <div className="rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF] p-6 sm:p-8">
          <div className="flex flex-col gap-2 border-b border-[#E2DCD0] pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111111]">
                {t.calcTitle}
              </h2>
              <p className="mt-1 text-sm text-[#6B6860]">{t.calcSubtitle}</p>
            </div>
            <div className="text-xs font-medium text-[#6B6860] tabular-nums">
              {t.calcDaysNote}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-7">
              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-calls" className="font-medium text-[#111111]">
                    {t.calcCallsLabel}
                  </label>
                  <span className="font-mono-tabular text-base font-semibold text-[#111111]">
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
                  className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#EAE3D5] accent-[#111111]"
                />
                <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-[#6B6860]">
                  <span>5</span>
                  <span>75</span>
                  <span>150</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-check" className="font-medium text-[#111111]">
                    {t.calcCheckLabel}
                  </label>
                  <span className="font-mono-tabular text-base font-semibold text-[#111111]">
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
                  className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#EAE3D5] accent-[#111111]"
                />
                <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-[#6B6860]">
                  <span>2 000 ₽</span>
                  <span>50 000 ₽</span>
                  <span>100 000 ₽</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-loss" className="font-medium text-[#111111]">
                    {t.calcLossLabel}
                  </label>
                  <span className="font-mono-tabular text-base font-semibold text-[#B91C1C]">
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
                  className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#EAE3D5] accent-[#B91C1C]"
                />
                <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-[#6B6860]">
                  <span>5%</span>
                  <span>25%</span>
                  <span>60%</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-6 space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#6B6860]">
                  <ShieldAlert className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
                  <span>{t.calcMonthlyLossTitle}</span>
                </div>
                <div className="mt-2 font-mono-tabular text-3xl font-bold tracking-tight text-[#B91C1C] sm:text-4xl">
                  {formatRub(roi.monthlyLostRevenue, language)}
                </div>
                <div className="mt-1.5 text-xs text-[#6B6860] tabular-nums">
                  {t.calcMonthlyLostLeads(roi.lostLeadsPerMonth, roi.monthlyCalls)}
                </div>
              </div>

              <div className="border-t border-[#E2DCD0] pt-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#6B6860]">
                  <TrendingUp className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  <span>{t.calcRecoveryTitle}</span>
                </div>
                <div className="mt-1.5 font-mono-tabular text-2xl font-semibold text-[#15803D]">
                  + {formatRub(roi.recoverableRevenue, language)} {t.calcPerMonth}
                </div>
              </div>

              <button
                type="button"
                onClick={handleProtectedAction}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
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
          <h2 className="text-2xl font-bold tracking-tight text-[#111111] sm:text-3xl">
            {t.pricingTitle}
          </h2>
          <p className="mt-2 text-sm text-[#6B6860]">{t.pricingSubtitle}</p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3 items-stretch">
          {t.plans.map((plan) => (
            <div
              key={plan.name}
              className={`flex flex-col justify-between rounded-3xl border p-6 transition-colors ${
                plan.featured
                  ? 'border-[#111111] bg-[#FFFFFF]'
                  : 'border-[#E2DCD0] bg-[#FFFFFF]'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between">
                  <h3 className="text-lg font-bold text-[#111111]">{plan.name}</h3>
                  {plan.featured && (
                    <span className="rounded-full bg-[#111111] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      {t.pricingPopular}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#6B6860]">{plan.audience}</p>

                <div className="mt-5 flex items-baseline gap-2 border-b border-[#E2DCD0] pb-5">
                  <span className="font-mono-tabular text-4xl font-bold text-[#111111]">
                    {plan.price}
                  </span>
                  <span className="text-xs text-[#6B6860]">{plan.cadence}</span>
                </div>

                <ul className="mt-5 space-y-3 text-sm text-[#111111]/85">
                  {plan.limits.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <Check
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          plan.featured ? 'text-[#15803D]' : 'text-[#6B6860]'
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
                className={`mt-8 w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  plan.featured
                    ? 'bg-[#111111] text-white hover:bg-[#262626]'
                    : 'border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111] hover:bg-[#EAE3D5]/70'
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
