import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { safeFetchJson } from '../lib/safeFetchJson';
import type { AppLanguage, CompanyTenantRecord } from '../types/audit';

interface CompaniesAdminViewProps {
  language: AppLanguage;
  authToken?: string;
  onCompaniesUpdated?: (companies: CompanyTenantRecord[]) => void;
}

interface CompanyFormState {
  company_name: string;
  password: string;
  api_key: string;
  telegram_bot_token: string;
  telegram_chat_id: string;
  whatsapp_api_url: string;
  whatsapp_token: string;
  whatsapp_phone: string;
  calls_limit: string;
  is_active: boolean;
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
  return `rvc_live_${hex}`;
}

function generateRandomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join('');
}

function createEmptyFormState(): CompanyFormState {
  return {
    company_name: '',
    password: generateRandomPassword(),
    api_key: generateRandomApiKey(),
    telegram_bot_token: '',
    telegram_chat_id: '',
    whatsapp_api_url: '',
    whatsapp_token: '',
    whatsapp_phone: '',
    calls_limit: '100',
    is_active: true,
  };
}

export const CompaniesAdminView: React.FC<CompaniesAdminViewProps> = ({
  language,
  authToken,
  onCompaniesUpdated,
}) => {
  const t = TRANSLATIONS[language].companies;

  const [companies, setCompanies] = useState<CompanyTenantRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyTenantRecord | null>(null);
  const [formState, setFormState] = useState<CompanyFormState>(() => createEmptyFormState());
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [revealedPasswordIds, setRevealedPasswordIds] = useState<Record<string, boolean>>({});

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
      onCompaniesUpdated?.(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load companies.');
    } finally {
      setIsLoading(false);
    }
  }, [authToken, onCompaniesUpdated]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      [c.company_name, c.api_key, c.telegram_chat_id || '', c.whatsapp_phone || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [companies, searchQuery]);

  const openCreateModal = () => {
    setEditingCompany(null);
    setFormState(createEmptyFormState());
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (company: CompanyTenantRecord) => {
    setEditingCompany(company);
    setFormState({
      company_name: company.company_name || '',
      password: company.password || '',
      api_key: company.api_key || generateRandomApiKey(),
      telegram_bot_token: company.telegram_bot_token || '',
      telegram_chat_id: company.telegram_chat_id || '',
      whatsapp_api_url: company.whatsapp_api_url || '',
      whatsapp_token: company.whatsapp_token || '',
      whatsapp_phone: company.whatsapp_phone || '',
      calls_limit: String(company.calls_limit ?? 100),
      is_active: Boolean(company.is_active),
    });
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || isSubmittingModal) return;
    setIsSubmittingModal(true);
    setErrorMsg(null);

    try {
      const cleanName = formState.company_name.trim();
      const cleanPass = formState.password.trim();
      const cleanApiKey = formState.api_key.trim() || generateRandomApiKey();
      const cleanLimit = Math.max(0, Number(formState.calls_limit) || 0);

      if (editingCompany) {
        const payload: Record<string, unknown> = {
          id: editingCompany.id,
          company_name: cleanName,
          api_key: cleanApiKey,
          telegram_bot_token: formState.telegram_bot_token.trim(),
          telegram_chat_id: formState.telegram_chat_id.trim(),
          whatsapp_api_url: formState.whatsapp_api_url.trim(),
          whatsapp_token: formState.whatsapp_token.trim(),
          whatsapp_phone: formState.whatsapp_phone.trim(),
          calls_limit: cleanLimit,
          is_active: formState.is_active,
        };
        if (cleanPass) {
          payload.password = cleanPass;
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
            String(c.id) === String(editingCompany.id) ? data.company! : c
          );
          setCompanies(nextList);
          onCompaniesUpdated?.(nextList);
        } else {
          await loadCompanies();
        }
      } else {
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
            company_name: cleanName,
            password: cleanPass,
            api_key: cleanApiKey,
            telegram_bot_token: formState.telegram_bot_token.trim(),
            telegram_chat_id: formState.telegram_chat_id.trim(),
            whatsapp_api_url: formState.whatsapp_api_url.trim(),
            whatsapp_token: formState.whatsapp_token.trim(),
            whatsapp_phone: formState.whatsapp_phone.trim(),
            calls_limit: Math.max(0, Number(formState.calls_limit) || 100),
            is_active: formState.is_active,
          }),
        });

        if (data.company) {
          const updatedList = [data.company, ...companies];
          setCompanies(updatedList);
          onCompaniesUpdated?.(updatedList);
        } else {
          await loadCompanies();
        }
      }

      setIsModalOpen(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save company.');
    } finally {
      setIsSubmittingModal(false);
    }
  };

  const handleToggleActive = async (company: CompanyTenantRecord) => {
    if (!authToken) return;
    const idKey = String(company.id);
    setBusyId(idKey);
    setErrorMsg(null);
    try {
      const { data } = await safeFetchJson<{
        success?: boolean;
        company?: CompanyTenantRecord;
      }>('/api/companies', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          id: company.id,
          is_active: !company.is_active,
        }),
      });
      if (data.company) {
        const nextList = companies.map((c) =>
          String(c.id) === idKey ? data.company! : c
        );
        setCompanies(nextList);
        onCompaniesUpdated?.(nextList);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetCounter = async (company: CompanyTenantRecord) => {
    if (!authToken) return;
    const idKey = String(company.id);
    setBusyId(idKey);
    setErrorMsg(null);
    try {
      const { data } = await safeFetchJson<{
        success?: boolean;
        company?: CompanyTenantRecord;
      }>('/api/companies', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          id: company.id,
          calls_used: 0,
        }),
      });
      if (data.company) {
        const nextList = companies.map((c) =>
          String(c.id) === idKey ? data.company! : c
        );
        setCompanies(nextList);
        onCompaniesUpdated?.(nextList);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset counter.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCompany = async (company: CompanyTenantRecord) => {
    if (!authToken) return;
    const idKey = String(company.id);
    setBusyId(idKey);
    setErrorMsg(null);
    try {
      await safeFetchJson<{ success?: boolean }>(
        `/api/companies?id=${encodeURIComponent(idKey)}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        }
      );
      const nextList = companies.filter((c) => String(c.id) !== idKey);
      setCompanies(nextList);
      onCompaniesUpdated?.(nextList);
      setConfirmDeleteId(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete company.');
    } finally {
      setBusyId(null);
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
      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 border-b border-[#E2DCD0] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#111111]">{t.title}</h2>
              <p className="mt-1 text-xs text-[#6B6860] max-w-2xl">
                {t.subtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadCompanies}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{t.refreshBtn}</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
            >
              <span>{t.addCompanyBtn}</span>
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6860]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] py-2 pl-9 pr-8 text-xs text-[#111111] placeholder:text-[#6B6860]/70 focus:border-[#111111] focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#6B6860] hover:text-[#111111] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="text-xs font-semibold text-[#6B6860] tabular-nums">
            {t.listTitle}: <span className="font-mono-tabular text-[#111111]">{filteredCompanies.length}</span>
          </div>
        </div>

        {errorMsg && !isModalOpen && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#B91C1C]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="mt-5">
          {isLoading ? (
            <div className="flex items-center justify-center rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] py-14 text-sm text-[#6B6860]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#111111]" />
              <span>Loading...</span>
            </div>
          ) : filteredCompanies.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E2DCD0] bg-[#FAF7F2] px-6 py-12 text-center">
              <Building2 className="mx-auto h-8 w-8 text-[#6B6860]" />
              <p className="mt-3 text-sm font-semibold text-[#111111]">{t.emptyTitle}</p>
              <p className="mt-1 text-xs text-[#6B6860] max-w-md mx-auto">{t.emptySub}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredCompanies.map((company) => {
                const idKey = String(company.id);
                const used = Number(company.calls_used) || 0;
                const limitNum = Math.max(0, Number(company.calls_limit) || 0);
                const pct = limitNum > 0 ? Math.min(100, Math.round((used / limitNum) * 100)) : 100;
                const barColor =
                  pct >= 100 ? 'bg-[#B91C1C]' : pct >= 80 ? 'bg-[#D97706]' : 'bg-[#111111]';

                const isTgConfigured = Boolean(company.telegram_chat_id?.trim());
                const isWaConfigured = Boolean(
                  company.whatsapp_api_url?.trim() && company.whatsapp_phone?.trim()
                );
                const isRevealed = Boolean(revealedPasswordIds[idKey]);
                const isBusy = busyId === idKey;
                const isConfirmDelete = confirmDeleteId === idKey;

                return (
                  <div
                    key={idKey}
                    className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-5 space-y-4 transition-colors hover:border-[#111111]/30"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-[#111111]">
                            {company.company_name}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(company)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                                company.is_active
                                  ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                                  : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  company.is_active ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
                                }`}
                              />
                              <span>{company.is_active ? t.statusActive : t.statusDisabled}</span>
                            </button>

                            <span
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                                isTgConfigured
                                  ? 'border-[#BBF7D0] bg-[#DCFCE7]/60 text-[#15803D]'
                                  : 'border-[#E2DCD0] bg-[#FAF7F2] text-[#6B6860]'
                              }`}
                            >
                              <Send className="h-3 w-3" />
                              <span>TG: {isTgConfigured ? t.tgConnected : t.tgNotConfigured}</span>
                            </span>

                            <span
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                                isWaConfigured
                                  ? 'border-[#BBF7D0] bg-[#DCFCE7]/60 text-[#15803D]'
                                  : 'border-[#E2DCD0] bg-[#FAF7F2] text-[#6B6860]'
                              }`}
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>WA: {isWaConfigured ? t.waConnected : t.waNotConfigured}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(company)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>{t.editBtn}</span>
                        </button>

                        {isConfirmDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteCompany(company)}
                              className="rounded-xl bg-[#B91C1C] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#991B1B] cursor-pointer"
                            >
                              {t.confirmDeleteBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-xl border border-[#E2DCD0] bg-white px-2 py-1.5 text-[11px] font-medium text-[#6B6860] hover:text-[#111111] cursor-pointer"
                            >
                              {t.cancelBtn}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(idKey)}
                            aria-label={t.deleteBtn}
                            title={t.deleteBtn}
                            className="rounded-xl border border-[#E2DCD0] bg-white p-1.5 text-[#6B6860] transition-colors hover:border-[#FECACA] hover:bg-[#FEE2E2] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#6B6860]">{t.colUsage}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-semibold text-[#111111]">
                            {t.usageText(used, limitNum)}
                          </span>
                          {used > 0 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResetCounter(company)}
                              title={t.resetUsedBtn}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2DCD0] bg-white px-2 py-0.5 text-[11px] font-medium text-[#6B6860] hover:border-[#111111] hover:text-[#111111] cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>{t.resetUsedBtn}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE3D5]">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B6860]">
                            <KeyRound className="h-3 w-3" />
                            <span>{t.colApiKey}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyApiKey(idKey, company.api_key)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline cursor-pointer"
                          >
                            {copiedKeyId === idKey ? (
                              <>
                                <Check className="h-3 w-3 text-[#15803D]" />
                                <span>{t.copiedKey}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>{t.copyKey}</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="font-mono-tabular mt-1 truncate text-xs font-medium text-[#111111]">
                          {company.api_key}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#6B6860]">
                            {t.passwordLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedPasswordIds((prev) => ({
                                ...prev,
                                [idKey]: !prev[idKey],
                              }))
                            }
                            className="text-[#6B6860] hover:text-[#111111] cursor-pointer"
                          >
                            {isRevealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <div className="font-mono-tabular mt-1 truncate text-xs font-medium text-[#111111]">
                          {company.password
                            ? isRevealed
                              ? company.password
                              : '••••••••'
                            : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/40 p-4 backdrop-blur-sm"
          onClick={() => setIsModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2DCD0] px-6 py-4">
              <h3 className="text-base font-bold text-[#111111]">
                {editingCompany ? t.modalEditTitle : t.modalCreateTitle}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl p-1.5 text-[#6B6860] hover:bg-[#FAF7F2] hover:text-[#111111] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="flex-1 space-y-5 overflow-y-auto p-6">
              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#111111]">
                    {t.companyNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={formState.company_name}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, company_name: e.target.value }))
                    }
                    placeholder={t.companyNamePlaceholder}
                    className="mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-[#111111]">
                      {t.passwordLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((s) => ({ ...s, password: generateRandomPassword() }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{t.generatePassBtn}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required={!editingCompany}
                    minLength={editingCompany ? undefined : 4}
                    value={formState.password}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, password: e.target.value }))
                    }
                    placeholder={editingCompany ? t.newPasswordPlaceholder : t.passwordPlaceholder}
                    className="font-mono-tabular mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-[#111111]">
                      {t.apiKeyLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((s) => ({ ...s, api_key: generateRandomApiKey() }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{t.generateKeyBtn}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={formState.api_key}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, api_key: e.target.value }))
                    }
                    placeholder={t.apiKeyPlaceholder}
                    className="font-mono-tabular mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs text-[#111111] focus:border-[#111111] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111111]">
                    {t.limitLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formState.calls_limit}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, calls_limit: e.target.value }))
                    }
                    className="font-mono-tabular mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111111]">
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.telegramBlockTitle}</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6860]">
                      {t.botTokenLabel}
                    </label>
                    <input
                      type="text"
                      value={formState.telegram_bot_token}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, telegram_bot_token: e.target.value }))
                      }
                      placeholder={t.botTokenPlaceholder}
                      className="font-mono-tabular mt-1 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6860]">
                      {t.chatIdLabel}
                    </label>
                    <input
                      type="text"
                      value={formState.telegram_chat_id}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, telegram_chat_id: e.target.value }))
                      }
                      placeholder={t.chatIdPlaceholder}
                      className="font-mono-tabular mt-1 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111111]">
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{t.whatsappBlockTitle}</span>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6860]">
                      {t.whatsappApiUrlLabel}
                    </label>
                    <input
                      type="url"
                      value={formState.whatsapp_api_url}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, whatsapp_api_url: e.target.value }))
                      }
                      placeholder={t.whatsappApiUrlPlaceholder}
                      className="font-mono-tabular mt-1 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B6860]">
                        {t.whatsappTokenLabel}
                      </label>
                      <input
                        type="text"
                        value={formState.whatsapp_token}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, whatsapp_token: e.target.value }))
                        }
                        placeholder={t.whatsappTokenPlaceholder}
                        className="font-mono-tabular mt-1 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B6860]">
                        {t.whatsappPhoneLabel}
                      </label>
                      <input
                        type="text"
                        value={formState.whatsapp_phone}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, whatsapp_phone: e.target.value }))
                        }
                        placeholder={t.whatsappPhonePlaceholder}
                        className="font-mono-tabular mt-1 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-[#111111] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formState.is_active}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, is_active: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[#E2DCD0] accent-[#111111]"
                />
                <span>{t.activeLabel}</span>
              </label>

              <div className="flex items-center justify-end gap-2.5 border-t border-[#E2DCD0] pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#6B6860] hover:border-[#111111] hover:text-[#111111] cursor-pointer"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingModal}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 cursor-pointer"
                >
                  {isSubmittingModal ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{t.creatingBtn}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>{editingCompany ? t.saveBtn : t.createBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
