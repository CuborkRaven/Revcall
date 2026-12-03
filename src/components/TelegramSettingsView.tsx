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
  BellRing,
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
  authToken?: string;
}

export const TelegramSettingsView: React.FC<TelegramSettingsViewProps> = ({
  companyName,
  language,
  reportLanguage,
  onChangeReportLanguage,
  config,
  onSaveConfig,
  companyApiKey,
  authToken,
}) => {
  const t = TRANSLATIONS[language].tgSettings;

  const [botToken, setBotToken] = useState(config.botToken);
  const [chatId, setChatId] = useState(config.chatId);
  const [showToken, setShowToken] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [copiedApiKey, setCopiedApiKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSendingDigest, setIsSendingDigest] = useState(false);
  const [digestResult, setDigestResult] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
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
      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
              <Languages className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <label
                htmlFor="report-language-select"
                className="block text-sm font-bold text-[#111111]"
              >
                {t.reportLanguageLabel}
              </label>
              <p className="mt-1 text-xs leading-relaxed text-[#6B6860] max-w-2xl">
                {t.reportLanguageHint}
              </p>
            </div>
          </div>

          <div className="shrink-0 sm:w-72">
            <select
              id="report-language-select"
              value={reportLanguage}
              onChange={(e) => onChangeReportLanguage(e.target.value as ReportLanguage)}
              className="w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm font-semibold text-[#111111] focus:border-[#111111] focus:outline-none cursor-pointer"
            >
              <option value="auto">{t.reportLanguageOptions.auto}</option>
              <option value="ru">{t.reportLanguageOptions.ru}</option>
              <option value="en">{t.reportLanguageOptions.en}</option>
              <option value="hy">{t.reportLanguageOptions.hy}</option>
            </select>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-3 border-b border-[#E2DCD0] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[#111111]">
              {t.title} — {companyName}
            </h2>
            <p className="mt-1 text-xs text-[#6B6860]">
              {t.subtitle}
            </p>
          </div>
          <div className="text-xs font-semibold shrink-0">
            {isConfigured ? (
              <span className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1 text-[#15803D]">
                {t.statusActive}
              </span>
            ) : (
              <span className="rounded-lg border border-[#E2DCD0] bg-[#FAF7F2] px-2.5 py-1 text-[#6B6860]">
                {t.statusInactive}
              </span>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form onSubmit={handleSave} className="lg:col-span-7 space-y-5">
            <div>
              <label
                htmlFor="tg-bot-token"
                className="block text-xs font-semibold text-[#111111]"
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
                  className="font-mono-tabular w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 pr-11 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label="Toggle token visibility"
                  className="absolute inset-y-0 right-3 flex items-center text-[#6B6860] hover:text-[#111111] cursor-pointer"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="tg-chat-id"
                className="block text-xs font-semibold text-[#111111]"
              >
                {t.chatIdLabel}
              </label>
              <input
                id="tg-chat-id"
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder={t.chatIdPlaceholder}
                className="font-mono-tabular mt-2 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:bg-white focus:outline-none"
              />
            </div>

            {testResult && (
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
                  testResult.type === 'success'
                    ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                    : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {testResult.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{savedNotice ? t.savedBtn : t.saveBtn}</span>
              </button>

              <button
                type="button"
                onClick={handleTestSend}
                disabled={isTesting}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-4 py-2.5 text-sm font-semibold text-[#111111] transition-colors hover:border-[#111111] disabled:opacity-60 cursor-pointer"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{t.testingBtn}</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>{t.testBtn}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#111111]">
              {t.guideTitle}
            </h3>
            <ol className="space-y-2.5 text-xs leading-relaxed text-[#6B6860]">
              {t.guideSteps.map((step, i) => (
                <li key={i}>
                  <span className="font-mono-tabular font-bold text-[#111111]">
                    0{i + 1}.
                  </span>{' '}
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 border-b border-[#E2DCD0] pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#111111]">
                {t.androidTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#6B6860] max-w-2xl">
                {t.androidSubtitle}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <label
            htmlFor="android-upload-endpoint"
            className="block text-xs font-semibold text-[#111111]"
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
              className="font-mono-tabular w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs sm:text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopyEndpoint}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
            >
              {copiedEndpoint ? (
                <>
                  <Check className="h-4 w-4 text-[#DCFCE7]" aria-hidden="true" />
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
                className="block text-xs font-semibold text-[#111111]"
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
                  className="font-mono-tabular w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#111111] focus:border-[#111111] focus:outline-none"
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
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-4 py-2.5 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
                >
                  {copiedApiKey ? (
                    <>
                      <Check className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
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

          <p className="text-xs text-[#6B6860] leading-relaxed">
            <span className="font-semibold text-[#111111]">{t.androidFieldsLabel}</span>{' '}
            {t.androidFieldsNote}
          </p>
        </div>
      </div>

      {authToken && (
        <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
                <BellRing className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#111111]">
                  {t.digestTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#6B6860] max-w-2xl">
                  {t.digestSubtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isSendingDigest}
              onClick={async () => {
                setIsSendingDigest(true);
                setDigestResult(null);
                try {
                  const { data } = await safeFetchJson<{
                    sentCompanies?: number;
                    totalUnworkedLeads?: number;
                    message?: string;
                  }>('/api/cron?task=daily-digest', {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${authToken}`,
                    },
                  });
                  setDigestResult({
                    type: 'success',
                    message:
                      data.message ||
                      (language === 'en'
                        ? `Digest processed: ${data.totalUnworkedLeads || 0} unworked leads, delivered to ${data.sentCompanies || 0} Telegram chat(s).`
                        : language === 'hy'
                        ? `Ամփոփումն ուղարկված է՝ ${data.totalUnworkedLeads || 0} չմշակված լիդ, ${data.sentCompanies || 0} Telegram չատ։`
                        : `Дайджест выполнен: найдено ${data.totalUnworkedLeads || 0} неотработанных обращений, отправлено в ${data.sentCompanies || 0} Telegram-чат(ов).`),
                  });
                } catch (err: unknown) {
                  setDigestResult({
                    type: 'error',
                    message:
                      err instanceof Error ? err.message : 'Failed to run daily digest.',
                  });
                } finally {
                  setIsSendingDigest(false);
                }
              }}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 cursor-pointer"
            >
              {isSendingDigest ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t.digestSendingBtn}</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{t.digestTriggerBtn}</span>
                </>
              )}
            </button>
          </div>

          {digestResult && (
            <div
              role="status"
              className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
                digestResult.type === 'success'
                  ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                  : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
              }`}
            >
              {digestResult.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
              )}
              <span>{digestResult.message}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
