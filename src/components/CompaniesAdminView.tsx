import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { safeFetchJson } from '../lib/safeFetchJson';
import type { AppLanguage, CompanyTenantRecord } from '../types/audit';

interface CompaniesAdminViewProps {
  language: AppLanguage;
  authToken?: string;
  onCompaniesUpdated?: (companies: CompanyTenantRecord[]) => void;
}

interface RowEditDraft {
  calls_limit: string;
  telegram_chat_id: string;
  api_key: string;
  is_active: boolean;
  password: string;
}

function generateRandomApiKey(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `rc_live_${hex}`;
}

export const CompaniesAdminView: React.FC<CompaniesAdminViewProps> = ({
  language,
  authToken,
  onCompaniesUpdated,
}) => {
  const t = TRANSLATIONS[language].companies;

  const [companies, setCompanies] = useState<CompanyTenantRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowEditDraft>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newApiKey, setNewApiKey] = useState(() => generateRandomApiKey());
  const [newChatId, setNewChatId] = useState('');
  const [newLimit, setNewLimit] = useState('300');
  const [newActive, setNewActive] = useState(true);
  const [isCreating, setIsCreating] = useState(false);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  const syncDraftsFromList = useCallback((list: CompanyTenantRecord[]) => {
    const nextDrafts: Record<string, RowEditDraft> = {};
    for (const item of list) {
      const key = String(item.id);
      nextDrafts[key] = {
        calls_limit: String(item.calls_limit ?? 0),
        telegram_chat_id: item.telegram_chat_id || '',
        api_key: item.api_key || '',
        is_active: Boolean(item.is_active),
        password: '',
      };
    }
    setDrafts(nextDrafts);
  }, []);

  const loadCompanies = useCallback(async () => {
    if (!authToken) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { data } = await safeFetchJson<{
        success?: boolean;
        companies?: CompanyTenantRecord[];
      }>('/api/companies', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const list = Array.isArray(data.companies) ? data.companies : [];
      setCompanies(list);
      syncDraftsFromList(list);
      onCompaniesUpdated?.(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load companies.');
    } finally {
      setIsLoading(false);
    }
  }, [authToken, onCompaniesUpdated, syncDraftsFromList]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setIsCreating(true);
    setErrorMsg(null);

    try {
      const { data } = await safeFetchJson<{
        success?: boolean;
        company?: CompanyTenantRecord;
      }>('/api/companies', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          company_name: newName.trim(),
          password: newPassword.trim(),
          api_key: newApiKey.trim() || generateRandomApiKey(),
          telegram_chat_id: newChatId.trim(),
          calls_limit: Math.max(0, Number(newLimit) || 100),
          is_active: newActive,
        }),
      });

      if (data.company) {
        const updatedList = [data.company, ...companies];
        setCompanies(updatedList);
        syncDraftsFromList(updatedList);
        onCompaniesUpdated?.(updatedList);
      } else {
        await loadCompanies();
      }

      setNewName('');
      setNewPassword('');
      setNewApiKey(generateRandomApiKey());
      setNewChatId('');
      setNewLimit('300');
      setNewActive(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create company.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveRow = async (
    company: CompanyTenantRecord,
    overrideUsed?: number
  ) => {
    if (!authToken) return;
    const idKey = String(company.id);
    const draft = drafts[idKey];
    if (!draft) return;

    setSavingId(idKey);
    setErrorMsg(null);

    try {
      const payload: Record<string, unknown> = {
        id: company.id,
        calls_limit: Math.max(0, Number(draft.calls_limit) || 0),
        telegram_chat_id: draft.telegram_chat_id.trim(),
        api_key: draft.api_key.trim(),
        is_active: draft.is_active,
      };
      if (overrideUsed !== undefined) {
        payload.calls_used = Math.max(0, overrideUsed);
      }
      if (draft.password.trim()) {
        payload.password = draft.password.trim();
      }

      const { data } = await safeFetchJson<{
        success?: boolean;
        company?: CompanyTenantRecord;
      }>('/api/companies', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (data.company) {
        const nextList = companies.map((c) =>
          String(c.id) === idKey ? data.company! : c
        );
        setCompanies(nextList);
        syncDraftsFromList(nextList);
        onCompaniesUpdated?.(nextList);
      }

      setSavedId(idKey);
      setTimeout(() => {
        setSavedId((prev) => (prev === idKey ? null : prev));
      }, 2200);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update company.');
    } finally {
      setSavingId(null);
    }
  };

  const handleCopyApiKey = async (idKey: string, apiKey: string) => {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopiedKeyId(idKey);
      setTimeout(() => {
        setCopiedKeyId((prev) => (prev === idKey ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <section aria-label={t.title} className="space-y-6">
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-zinc-100">{t.title}</h2>
              <p className="mt-1 text-xs sm:text-sm text-zinc-400 max-w-2xl">
                {t.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadCompanies}
            disabled={isLoading}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-indigo-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Create New Client Form */}
          <form
            onSubmit={handleCreateCompany}
            className="xl:col-span-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Plus className="h-4 w-4 text-indigo-400" />
              <span>{t.createTitle}</span>
            </h3>

            <div>
              <label htmlFor="new-co-name" className="block text-xs font-medium text-zinc-300">
                {t.companyNameLabel}
              </label>
              <input
                id="new-co-name"
                type="text"
                required
                minLength={2}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t.companyNamePlaceholder}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="new-co-pass" className="block text-xs font-medium text-zinc-300">
                {t.passwordLabel}
              </label>
              <input
                id="new-co-pass"
                type="text"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                className="font-mono-tabular mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="new-co-key" className="block text-xs font-medium text-zinc-300">
                  {t.apiKeyLabel}
                </label>
                <button
                  type="button"
                  onClick={() => setNewApiKey(generateRandomApiKey())}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{t.generateKeyBtn}</span>
                </button>
              </div>
              <input
                id="new-co-key"
                type="text"
                required
                value={newApiKey}
                onChange={(e) => setNewApiKey(e.target.value)}
                placeholder={t.apiKeyPlaceholder}
                className="font-mono-tabular mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-indigo-200 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="new-co-limit" className="block text-xs font-medium text-zinc-300">
                  {t.limitLabel}
                </label>
                <input
                  id="new-co-limit"
                  type="number"
                  min={0}
                  required
                  value={newLimit}
                  onChange={(e) => setNewLimit(e.target.value)}
                  className="font-mono-tabular mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-indigo-500/70 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-co-chat" className="block text-xs font-medium text-zinc-300">
                  {t.chatIdLabel}
                </label>
                <input
                  id="new-co-chat"
                  type="text"
                  value={newChatId}
                  onChange={(e) => setNewChatId(e.target.value)}
                  placeholder={t.chatIdPlaceholder}
                  className="font-mono-tabular mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={newActive}
                onChange={(e) => setNewActive(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 bg-white/5 text-indigo-500 focus:ring-indigo-500"
              />
              <span>{t.activeLabel}</span>
            </label>

            <button
              type="submit"
              disabled={isCreating}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all hover:bg-indigo-400 disabled:opacity-60 cursor-pointer"
            >
              {isCreating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.creatingBtn}</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>{t.createBtn}</span>
                </>
              )}
            </button>
          </form>

          {/* Existing Companies List */}
          <div className="xl:col-span-8 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-200">
                {t.listTitle} ({companies.length})
              </h3>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02] py-14 text-sm text-zinc-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
                <span>Loading...</span>
              </div>
            ) : companies.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-12 text-center">
                <Building2 className="mx-auto h-8 w-8 text-zinc-500" />
                <p className="mt-3 text-sm font-medium text-zinc-200">{t.emptyTitle}</p>
                <p className="mt-1 text-xs text-zinc-400 max-w-md mx-auto">{t.emptySub}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {companies.map((company) => {
                  const idKey = String(company.id);
                  const draft = drafts[idKey] || {
                    calls_limit: String(company.calls_limit ?? 0),
                    telegram_chat_id: company.telegram_chat_id || '',
                    api_key: company.api_key || '',
                    is_active: Boolean(company.is_active),
                    password: '',
                  };
                  const used = Number(company.calls_used) || 0;
                  const limitNum = Math.max(0, Number(draft.calls_limit) || 0);
                  const pct = limitNum > 0 ? Math.min(100, Math.round((used / limitNum) * 100)) : 100;
                  const barColor =
                    pct >= 100
                      ? 'bg-rose-500'
                      : pct >= 80
                      ? 'bg-amber-400'
                      : 'bg-emerald-400';

                  return (
                    <div
                      key={idKey}
                      className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="truncate text-sm font-semibold text-zinc-100">
                                {company.company_name}
                              </h4>
                              <button
                                type="button"
                                onClick={() =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [idKey]: { ...draft, is_active: !draft.is_active },
                                  }))
                                }
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                                  draft.is_active
                                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                    : 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {draft.is_active ? t.statusActive : t.statusDisabled}
                              </button>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-white/10">
                                <div
                                  className={`h-full transition-all ${barColor}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="font-mono-tabular text-[11px] text-zinc-400">
                                {t.usageText(used, limitNum)}
                              </span>
                              {used > 0 && (
                                <button
                                  type="button"
                                  title={t.resetUsedBtn}
                                  onClick={() => handleSaveRow(company, 0)}
                                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                                >
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  <span>0</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveRow(company)}
                            disabled={savingId === idKey}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition-all hover:bg-indigo-400 disabled:opacity-60 cursor-pointer"
                          >
                            {savingId === idKey ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>{t.savingRowBtn}</span>
                              </>
                            ) : savedId === idKey ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-300" />
                                <span>{t.savedRowBadge}</span>
                              </>
                            ) : (
                              <>
                                <Save className="h-3.5 w-3.5" />
                                <span>{t.saveRowBtn}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                            <KeyRound className="h-3 w-3 text-indigo-400" />
                            <span>{t.colApiKey}</span>
                          </label>
                          <div className="mt-1 flex items-center gap-1">
                            <input
                              type="text"
                              value={draft.api_key}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [idKey]: { ...draft, api_key: e.target.value },
                                }))
                              }
                              className="font-mono-tabular w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-indigo-200 focus:border-indigo-500/70 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleCopyApiKey(idKey, draft.api_key)}
                              title={t.copyKey}
                              className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
                            >
                              {copiedKeyId === idKey ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-zinc-400">
                            {t.limitLabel}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={draft.calls_limit}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [idKey]: { ...draft, calls_limit: e.target.value },
                              }))
                            }
                            className="font-mono-tabular mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-indigo-500/70 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                            <Send className="h-3 w-3 text-indigo-400" />
                            <span>{t.colTelegram}</span>
                          </label>
                          <input
                            type="text"
                            value={draft.telegram_chat_id}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [idKey]: { ...draft, telegram_chat_id: e.target.value },
                              }))
                            }
                            placeholder="Chat ID"
                            className="font-mono-tabular mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500/70 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-zinc-400">
                            {t.passwordLabel}
                          </label>
                          <input
                            type="text"
                            value={draft.password}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [idKey]: { ...draft, password: e.target.value },
                              }))
                            }
                            placeholder={t.newPasswordPlaceholder}
                            className="font-mono-tabular mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500/70 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
