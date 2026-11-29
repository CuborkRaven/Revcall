import React, { useEffect, useState } from 'react';
import {
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Save,
  Languages,
  Smartphone,
  Copy,
  Check,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { safeFetchJson } from '../lib/safeFetchJson';
import type { AppLanguage, ReportLanguage, TelegramConfig } from '../types/audit';

interface TelegramSettingsViewProps {
  companyName: string;
  language: AppLanguage;
  reportLanguage: ReportLanguage;
  onChangeReportLanguage: (lang: ReportLanguage) => void;
  config: TelegramConfig;
  onSaveConfig: (nextConfig: TelegramConfig) => void;
  companyApiKey?: string;
}

export const TelegramSettingsView: React.FC<TelegramSettingsViewProps> = ({
  companyName,
  language,
  reportLanguage,
  onChangeReportLanguage,
  config,
  onSaveConfig,
  companyApiKey,
}) => {
  const t = TRANSLATIONS[language].tgSettings;

  const [botToken, setBotToken] = useState(config.botToken);
  const [chatId, setChatId] = useState(config.chatId);
  const [showToken, setShowToken] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [copiedApiKey, setCopiedApiKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const uploadEndpointUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/upload-call`
      : '/api/upload-call';

  const handleCopyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(uploadEndpointUrl);
      setCopiedEndpoint(true);
      setTimeout(() => setCopiedEndpoint(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    setBotToken(config.botToken);
    setChatId(config.chatId);
    setTestResult(null);
  }, [config.botToken, config.chatId, companyName]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveConfig({
      botToken: botToken.trim(),
      chatId: chatId.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleTestSend = async () => {
    const cleanToken = botToken.trim();
    const cleanChatId = chatId.trim();
    if (!cleanToken || !cleanChatId) {
      setTestResult({
        type: 'error',
        message:
          language === 'en'
            ? 'Please enter both Telegram Bot Token and Owner Chat ID.'
            : language === 'hy'
            ? 'Ստուգումից առաջ լրացրեք Telegram Bot Token-ը և սեփականատիրոջ Chat ID-ն։'
            : 'Заполните Telegram Bot Token и Chat ID владельца перед проверкой.',
      });
      return;
    }

    onSaveConfig({ botToken: cleanToken, chatId: cleanChatId });
    setIsTesting(true);
    setTestResult(null);

    const testMessage =
      language === 'en'
        ? `RevCall · Test Notification\nProfile: ${companyName}\nTelegram Bot API integration is active. Lost lead alerts, shift reports, and daily summaries will be delivered here.`
        : language === 'hy'
        ? `RevCall · Փորձնական ծանուցում\nՊրոֆիլ՝ ${companyName}\nTelegram Bot API ինտեգրումը հաջողությամբ կարգավորված է։ Կորցրած հաճախորդների ահազանգերը, հերթափոխի հաշվետվությունները և օրվա ամփոփումները կուղարկվեն այս չատ։`
        : `RevCall · Тестовое уведомление\nПрофиль: ${companyName}\nИнтеграция с Telegram Bot API успешно настроена. Тревоги по упущенным клиентам, итоги смен и вечерние сводки будут приходить в этот чат.`;

    try {
      await safeFetchJson('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: cleanToken,
          chatId: cleanChatId,
          text: testMessage,
        }),
      });

      setTestResult({
        type: 'success',
        message: t.testSuccess,
      });
    } catch (err: unknown) {
      setTestResult({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to send message via Telegram Bot API.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const isConfigured = Boolean(config.botToken.trim() && config.chatId.trim());

  return (
    <section aria-label={t.title} className="space-y-6">
      {/* AI Output Report Language Card */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
              <Languages className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <label
                htmlFor="report-language-select"
                className="block text-sm font-semibold text-zinc-100"
              >
                {t.reportLanguageLabel}
              </label>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400 max-w-2xl">
                {t.reportLanguageHint}
              </p>
            </div>
          </div>

          <div className="shrink-0 sm:w-72">
            <select
              id="report-language-select"
              value={reportLanguage}
              onChange={(e) => onChangeReportLanguage(e.target.value as ReportLanguage)}
              className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm font-medium text-zinc-100 focus:border-indigo-500/70 focus:outline-none cursor-pointer"
            >
              <option value="auto" className="bg-zinc-900 text-zinc-100">
                {t.reportLanguageOptions.auto}
              </option>
              <option value="ru" className="bg-zinc-900 text-zinc-100">
                {t.reportLanguageOptions.ru}
              </option>
              <option value="en" className="bg-zinc-900 text-zinc-100">
                {t.reportLanguageOptions.en}
              </option>
              <option value="hy" className="bg-zinc-900 text-zinc-100">
                {t.reportLanguageOptions.hy}
              </option>
            </select>
          </div>
        </div>
      </div>

      {/* Telegram Bot API Card */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-3 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">
              {t.title} — {companyName}
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              {t.subtitle}
            </p>
          </div>
          <div className="text-xs font-medium shrink-0">
            {isConfigured ? (
              <span className="text-emerald-400">{t.statusActive}</span>
            ) : (
              <span className="text-zinc-400">{t.statusInactive}</span>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form onSubmit={handleSave} className="lg:col-span-7 space-y-5">
            <div>
              <label
                htmlFor="tg-bot-token"
                className="block text-xs font-medium text-zinc-300"
              >
                {t.tokenLabel}
              </label>
              <div className="relative mt-2">
                <input
                  id="tg-bot-token"
                  type={showToken ? 'text' : 'password'}
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder="1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="font-mono-tabular w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 pr-11 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500/70 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label="Toggle token visibility"
                  className="absolute inset-y-0 right-3 flex items-center text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="tg-chat-id"
                className="block text-xs font-medium text-zinc-300"
              >
                {t.chatIdLabel}
              </label>
              <input
                id="tg-chat-id"
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder={t.chatIdPlaceholder}
                className="font-mono-tabular mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500/70 focus:outline-none"
              />
            </div>

            {testResult && (
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                  testResult.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                }`}
              >
                {testResult.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all hover:bg-indigo-400 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{savedNotice ? t.savedBtn : t.saveBtn}</span>
              </button>

              <button
                type="button"
                onClick={handleTestSend}
                disabled={isTesting}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] disabled:opacity-60 cursor-pointer"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{t.testingBtn}</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <span>{t.testBtn}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-100">
              {t.guideTitle}
            </h3>
            <ol className="space-y-2.5 text-xs leading-relaxed text-zinc-300">
              {t.guideSteps.map((step, i) => (
                <li key={i}>
                  <span className="font-mono-tabular font-semibold text-indigo-400">
                    0{i + 1}.
                  </span>{' '}
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Android Agent API Endpoint Card */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-100">
                {t.androidTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400 max-w-2xl">
                {t.androidSubtitle}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <label
            htmlFor="android-upload-endpoint"
            className="block text-xs font-medium text-zinc-300"
          >
            {t.androidUrlLabel}
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <input
              id="android-upload-endpoint"
              type="text"
              readOnly
              value={uploadEndpointUrl}
              onClick={(e) => (e.target as HTMLInputElement).select()}
              className="font-mono-tabular w-full rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2.5 text-xs sm:text-sm text-indigo-200 focus:border-indigo-500/70 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopyEndpoint}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all hover:bg-indigo-400 cursor-pointer"
            >
              {copiedEndpoint ? (
                <>
                  <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  <span>{t.copiedUrlBtn}</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>{t.copyUrlBtn}</span>
                </>
              )}
            </button>
          </div>
          {companyApiKey && (
            <div className="pt-2 space-y-2">
              <label
                htmlFor="android-company-api-key"
                className="block text-xs font-medium text-zinc-300"
              >
                API Key ({companyName})
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <input
                  id="android-company-api-key"
                  type="text"
                  readOnly
                  value={companyApiKey}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="font-mono-tabular w-full rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2.5 text-xs sm:text-sm text-emerald-300 focus:border-indigo-500/70 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(companyApiKey);
                      setCopiedApiKey(true);
                      setTimeout(() => setCopiedApiKey(false), 2500);
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/[0.1] cursor-pointer"
                >
                  {copiedApiKey ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                      <span>{TRANSLATIONS[language].drawer.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>{TRANSLATIONS[language].drawer.copy}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <p className="text-xs text-zinc-400 leading-relaxed">
            <span className="font-medium text-zinc-300">{t.androidFieldsLabel}</span>{' '}
            {t.androidFieldsNote}
          </p>
        </div>
      </div>
    </section>
  );
};
