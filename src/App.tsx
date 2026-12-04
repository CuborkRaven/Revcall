import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  Check,
  Loader2,
  ListChecks,
  LayoutDashboard,
  Settings,
  Building2,
  Plus,
  ClipboardList,
  Trash2,
  Clock,
  RefreshCw,
  AlertCircle,
  Lock,
  LogIn,
  Shield,
  ShieldCheck,
  Filter,
  MapPin,
} from 'lucide-react';
import {
  fetchAgentDevicesFromSupabase,
  fetchCallsFromSupabase,
  insertCallToSupabase,
  mapCallRowToAuditRecord,
  supabase,
  type SupabaseCallRow,
} from './lib/supabase';
import { safeFetchJson } from './lib/safeFetchJson';
import { TopBar } from './components/TopBar';
import { LandingPage } from './components/LandingPage';
import { AuthLoginModal } from './components/AuthLoginModal';
import { KpiSummaryBar } from './components/KpiSummaryBar';
import { ActiveDevicesBar } from './components/ActiveDevicesBar';
import { LostRevenueChartWidget } from './components/LostRevenueChartWidget';
import { UploadAuditPanel, type BatchQueueItem } from './components/UploadAuditPanel';
import { CallsAuditTable } from './components/CallsAuditTable';
import { CallDetailDrawer } from './components/CallDetailDrawer';
import { SystemPromptModal } from './components/SystemPromptModal';
import { TelegramBotWidget } from './components/TelegramBotWidget';
import { ChecklistSettingsView } from './components/ChecklistSettingsView';
import { TelegramSettingsView } from './components/TelegramSettingsView';
import { ShiftControlView } from './components/ShiftControlView';
import { DailySummaryModal } from './components/DailySummaryModal';
import { CompanyProfileModal } from './components/CompanyProfileModal';
import { CompaniesAdminView } from './components/CompaniesAdminView';
import { exportAuditReportPdf } from './utils/exportPdf';
import {
  TRANSLATIONS,
  formatCurrencyAmount,
  formatDurationHMS,
  localizeCompanyName,
} from './i18n/translations';
import {
  DEFAULT_CHECKLIST_RULES,
  DEFAULT_SYSTEM_PROMPT,
  INITIAL_COMPANY_PROFILES,
} from './constants/mockCalls';
import type {
  AgentDeviceRecord,
  AppLanguage,
  AppScreen,
  AuditRecord,
  AuthSession,
  ChecklistRule,
  CompanyProfile,
  CompanyTenantRecord,
  CurrencyCode,
  DailySummaryReport,
  ReportLanguage,
  ShiftHistoryRecord,
  TelegramAlertMessage,
  TelegramConfig,
  WorkspaceTab,
} from './types/audit';

const WORKSPACE_STORAGE_KEY = 'revcall_saas_workspace_v3';
const LANGUAGE_STORAGE_KEY = 'revcall_language_v1';
const AUTH_SESSION_STORAGE_KEY = 'revcall_auth_session_v1';

interface PersistedWorkspaceState {
  profiles: CompanyProfile[];
  activeCompanyId: string;
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function loadSavedLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'ru' || saved === 'hy') return saved;
  } catch {
    // ignore
  }
  return 'ru';
}

function loadSavedAuthSession(): AuthSession | null {
  try {
    const raw =
      localStorage.getItem(AUTH_SESSION_STORAGE_KEY) ||
      sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      parsed &&
      parsed.isAuthenticated === true &&
      typeof parsed.companyName === 'string' &&
      parsed.companyName.trim().length >= 2
    ) {
      const cleanName = parsed.companyName.trim();
      const rawRole: string = typeof parsed.role === 'string' ? parsed.role : '';
      const role: AuthSession['role'] =
        rawRole === 'superadmin' ||
        rawRole === 'admin' ||
        cleanName.toLowerCase() === 'superadmin' ||
        cleanName.toLowerCase() === 'admin'
          ? 'superadmin'
          : 'company';
      return {
        isAuthenticated: true,
        companyName: role === 'superadmin' ? 'superadmin' : cleanName,
        role,
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : undefined,
        callsLimit: typeof parsed.callsLimit === 'number' ? parsed.callsLimit : undefined,
        callsUsed: typeof parsed.callsUsed === 'number' ? parsed.callsUsed : undefined,
        telegramChatId: typeof parsed.telegramChatId === 'string' ? parsed.telegramChatId : undefined,
        authToken: typeof parsed.authToken === 'string' ? parsed.authToken : undefined,
      };
    }
  } catch {
    // ignore invalid session payload
  }
  return null;
}

function extractPhoneNumber(text: string): string | null {
  const match = text.match(/(\+?\d[\d\s\-()]{6,}\d)/);
  return match ? match[1].trim() : null;
}

function normalizeCompanyProfile(raw: CompanyProfile): CompanyProfile {
  return {
    ...raw,
    currency: raw.currency || 'RUB',
    reportLanguage: raw.reportLanguage || 'auto',
    // Call records are loaded from Supabase rather than localStorage
    records: [],
    telegramAlerts: Array.isArray(raw.telegramAlerts) ? raw.telegramAlerts : [],
    checklistRules: Array.isArray(raw.checklistRules) ? raw.checklistRules : DEFAULT_CHECKLIST_RULES,
    systemPrompt: raw.systemPrompt || DEFAULT_SYSTEM_PROMPT,
    telegramConfig: raw.telegramConfig || { botToken: '', chatId: '' },
    activeShift: raw.activeShift ?? null,
    shiftHistory: Array.isArray(raw.shiftHistory) ? raw.shiftHistory : [],
  };
}

function loadWorkspaceState(): PersistedWorkspaceState {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedWorkspaceState;
      if (Array.isArray(parsed?.profiles) && parsed.profiles.length > 0) {
        const normalized = parsed.profiles.map(normalizeCompanyProfile);
        const hasActive = normalized.some((p) => p.id === parsed.activeCompanyId);
        return {
          profiles: normalized,
          activeCompanyId: hasActive ? parsed.activeCompanyId : normalized[0].id,
        };
      }
    }
  } catch {
    // fallback to clean initial state
  }
  return {
    profiles: INITIAL_COMPANY_PROFILES,
    activeCompanyId: INITIAL_COMPANY_PROFILES[0].id,
  };
}

export default function App() {
  const [language, setLanguage] = useState<AppLanguage>(() => loadSavedLanguage());
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadSavedAuthSession());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [initialState] = useState<PersistedWorkspaceState>(() => loadWorkspaceState());
  const [activeScreen, setActiveScreen] = useState<AppScreen>('landing');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [profiles, setProfiles] = useState<CompanyProfile[]>(initialState.profiles);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(initialState.activeCompanyId);

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState<boolean>(false);
  const [isCompanyModalOpen, setIsCompanyModalOpen] = useState<boolean>(false);
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [pdfExportedOk, setPdfExportedOk] = useState<boolean>(false);

  const [isSummaryModalOpen, setIsSummaryModalOpen] = useState<boolean>(false);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState<boolean>(false);
  const [dailySummary, setDailySummary] = useState<DailySummaryReport | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [cloudRows, setCloudRows] = useState<SupabaseCallRow[]>([]);
  const [agentDevices, setAgentDevices] = useState<AgentDeviceRecord[]>([]);
  const [agentDevicesNeedsMigration, setAgentDevicesNeedsMigration] = useState<boolean>(false);
  const [isManualSyncing, setIsManualSyncing] = useState<boolean>(false);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);
  const [sessionRichRecords, setSessionRichRecords] = useState<Record<string, AuditRecord>>({});
  const [adminCompanyFilter, setAdminCompanyFilter] = useState<string>('all');
  const [managerFilter, setManagerFilter] = useState<string>('all');
  const [togglingFollowUpId, setTogglingFollowUpId] = useState<string | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [tenantCompanies, setTenantCompanies] = useState<CompanyTenantRecord[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAuthenticated = Boolean(authSession?.isAuthenticated);
  const authRole = authSession?.role;
  const authCompanyName = authSession?.companyName;
  const authToken = authSession?.authToken;

  const td = TRANSLATIONS[language].dashboard;
  const tf = TRANSLATIONS[language].footer;
  const ta = TRANSLATIONS[language].auth;

  const refreshAuthSessionQuota = useCallback(async () => {
    if (!isAuthenticated || !authToken) return;
    try {
      const { data } = await safeFetchJson<{
        success?: boolean;
        session?: Partial<AuthSession>;
      }>('/api/auth/login', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (data.success && data.session) {
        setAuthSession((prev) => {
          if (!prev) return prev;
          const nextName = data.session?.companyName || prev.companyName;
          const nextApiKey = data.session?.apiKey ?? prev.apiKey;
          const nextLimit = data.session?.callsLimit ?? prev.callsLimit;
          const nextUsed = data.session?.callsUsed ?? prev.callsUsed;
          const nextChat = data.session?.telegramChatId ?? prev.telegramChatId;
          if (
            nextName === prev.companyName &&
            nextApiKey === prev.apiKey &&
            nextLimit === prev.callsLimit &&
            nextUsed === prev.callsUsed &&
            nextChat === prev.telegramChatId
          ) {
            return prev;
          }
          const next: AuthSession = {
            ...prev,
            companyName: nextName,
            apiKey: nextApiKey,
            callsLimit: nextLimit,
            callsUsed: nextUsed,
            telegramChatId: nextChat,
          };
          try {
            localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    } catch {
      // ignore transient refresh failure
    }
  }, [isAuthenticated, authToken]);

  const syncCallsFromSupabase = useCallback(
    async (silent = false) => {
      if (!isAuthenticated || !authRole) return;
      if (!silent) {
        setIsManualSyncing(true);
      }
      const companyFilter = authRole === 'company' ? authCompanyName : undefined;
      const [callsRes, devicesRes] = await Promise.all([
        fetchCallsFromSupabase(companyFilter),
        fetchAgentDevicesFromSupabase(companyFilter),
      ]);
      if (callsRes.error) {
        setSupabaseError(callsRes.error);
      } else {
        setSupabaseError(null);
        setCloudRows(callsRes.rows);
      }
      if (!devicesRes.error) {
        setAgentDevices(devicesRes.devices);
        setAgentDevicesNeedsMigration(devicesRes.needsMigration);
      }
      if (!silent) {
        setIsManualSyncing(false);
      }
    },
    [isAuthenticated, authRole, authCompanyName]
  );

  const syncTenantCompanies = useCallback(async () => {
    if (!isAuthenticated || authRole !== 'superadmin' || !authToken) return;
    try {
      const { data } = await safeFetchJson<{
        success?: boolean;
        companies?: CompanyTenantRecord[];
      }>('/api/companies', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (Array.isArray(data.companies)) {
        setTenantCompanies(data.companies);
      }
    } catch {
      // ignore
    }
  }, [isAuthenticated, authRole, authToken]);

  const syncCallsRef = useRef(syncCallsFromSupabase);
  syncCallsRef.current = syncCallsFromSupabase;

  const refreshQuotaRef = useRef(refreshAuthSessionQuota);
  refreshQuotaRef.current = refreshAuthSessionQuota;

  useEffect(() => {
    if (!isAuthenticated) return;
    syncCallsFromSupabase(true);
    refreshAuthSessionQuota();
    if (authRole === 'superadmin') {
      syncTenantCompanies();
    }
  }, [
    isAuthenticated,
    authRole,
    syncCallsFromSupabase,
    refreshAuthSessionQuota,
    syncTenantCompanies,
  ]);

  useEffect(() => {
    if (!isAuthenticated || activeScreen !== 'dashboard') return;

    const runSilentRefresh = () => {
      syncCallsRef.current(true);
      refreshQuotaRef.current();
    };

    const interval = window.setInterval(runSilentRefresh, 20000);
    window.addEventListener('focus', runSilentRefresh);

    const realtimeChannel = supabase
      .channel('calls-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'calls' },
        () => {
          runSilentRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'agent_devices' },
        () => {
          runSilentRefresh();
        }
      )
      .subscribe();

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', runSilentRefresh);
      supabase.removeChannel(realtimeChannel);
    };
  }, [isAuthenticated, activeScreen, authRole, authCompanyName]);

  useEffect(() => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      document.documentElement.lang = language;
    } catch {
      // ignore
    }
  }, [language]);

  useEffect(() => {
    try {
      // Strip call records from localStorage; calls are persisted in Supabase
      const payload: PersistedWorkspaceState = {
        profiles: profiles.map((p) => ({ ...p, records: [] })),
        activeCompanyId,
      };
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [profiles, activeCompanyId]);

  const activeCompany = useMemo(
    () => profiles.find((p) => p.id === activeCompanyId) || profiles[0],
    [profiles, activeCompanyId]
  );

  const effectiveCompanyName = useMemo(() => {
    if (authSession?.isAuthenticated && authSession.role === 'company') {
      return authSession.companyName;
    }
    return activeCompany.name;
  }, [authSession, activeCompany.name]);

  const syncTelegramRuntimeConfig = useCallback(
    async (company: CompanyProfile) => {
      if (!isAuthenticated) return;
      try {
        await fetch('/api/telegram/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyName:
              authSession?.role === 'company' ? authSession.companyName : company.name,
            botToken: company.telegramConfig.botToken,
            chatId: company.telegramConfig.chatId,
            currency: company.currency,
            reportLanguage: company.reportLanguage || 'auto',
            language,
            avgCheck: company.avgCheck,
          }),
        });
      } catch {
        // ignore transient sync errors
      }
    },
    [isAuthenticated, authSession, language]
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    syncTelegramRuntimeConfig(activeCompany);
  }, [isAuthenticated, activeCompany, syncTelegramRuntimeConfig]);

  const adminCompanyFilterOptions = useMemo<string[]>(() => {
    const names = new Set<string>();
    for (const c of tenantCompanies) {
      const n = (c.company_name || '').trim();
      if (n) names.add(n);
    }
    for (const r of cloudRows) {
      const n = (r.company_name || '').trim();
      if (n) names.add(n);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [tenantCompanies, cloudRows]);

  const activeRecords = useMemo<AuditRecord[]>(() => {
    if (!isAuthenticated || !authSession) return [];

    if (authSession.role === 'superadmin') {
      const filteredRows =
        adminCompanyFilter === 'all'
          ? cloudRows
          : cloudRows.filter(
              (row) =>
                (row.company_name || '').trim().toLowerCase() ===
                adminCompanyFilter.trim().toLowerCase()
            );

      return filteredRows.map((row, idx) => {
        const mapped = mapCallRowToAuditRecord(row, idx);
        const rich = sessionRichRecords[mapped.id];
        return rich ? { ...mapped, ...rich, id: mapped.id } : mapped;
      });
    }

    const targetName = authSession.companyName.trim().toLowerCase();
    const matchedRows = cloudRows.filter(
      (row) => (row.company_name || '').trim().toLowerCase() === targetName
    );

    return matchedRows.map((row, idx) => {
      const mapped = mapCallRowToAuditRecord(row, idx);
      const rich = sessionRichRecords[mapped.id];
      return rich ? { ...mapped, ...rich, id: mapped.id } : mapped;
    });
  }, [isAuthenticated, authSession, cloudRows, sessionRichRecords, adminCompanyFilter]);

  const managerFilterOptions = useMemo<string[]>(() => {
    const names = new Set<string>();
    for (const r of activeRecords) {
      const mgr = (r.managerName || '').trim();
      if (mgr) names.add(mgr);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [activeRecords]);

  const managerFilteredRecords = useMemo<AuditRecord[]>(() => {
    if (managerFilter === 'all') return activeRecords;
    const target = managerFilter.trim().toLowerCase();
    return activeRecords.filter(
      (r) => (r.managerName || '').trim().toLowerCase() === target
    );
  }, [activeRecords, managerFilter]);

  const visibleAgentDevices = useMemo<AgentDeviceRecord[]>(() => {
    if (!isAuthenticated || !authSession) return [];
    if (authSession.role === 'superadmin') {
      if (adminCompanyFilter === 'all') return agentDevices;
      const target = adminCompanyFilter.trim().toLowerCase();
      return agentDevices.filter(
        (d) => d.company_name.trim().toLowerCase() === target
      );
    }
    const target = authSession.companyName.trim().toLowerCase();
    return agentDevices.filter(
      (d) => d.company_name.trim().toLowerCase() === target
    );
  }, [isAuthenticated, authSession, agentDevices, adminCompanyFilter]);

  const handleAuthSuccess = (session: AuthSession) => {
    try {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore storage errors
    }

    if (session.role === 'company') {
      const normalizedLogin = session.companyName.trim().toLowerCase();
      const existing = profiles.find(
        (p) => p.name.trim().toLowerCase() === normalizedLogin
      );
      if (existing) {
        setActiveCompanyId(existing.id);
      } else {
        const base = profiles[0] || INITIAL_COMPANY_PROFILES[0];
        const newProfile: CompanyProfile = {
          id: `company-${Date.now()}`,
          name: session.companyName,
          avgCheck: base.avgCheck,
          currency: base.currency,
          reportLanguage: base.reportLanguage || 'auto',
          records: [],
          telegramAlerts: [],
          checklistRules: DEFAULT_CHECKLIST_RULES,
          systemPrompt: DEFAULT_SYSTEM_PROMPT,
          telegramConfig: { ...base.telegramConfig },
          activeShift: null,
          shiftHistory: [],
        };
        setProfiles((prev) => [...prev, newProfile]);
        setActiveCompanyId(newProfile.id);
      }
    }

    setAdminCompanyFilter('all');
    setManagerFilter('all');
    setAuthSession(session);
    setIsAuthModalOpen(false);
    setActiveScreen('dashboard');
    setActiveTab('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setAuthSession(null);
    setCloudRows([]);
    setAgentDevices([]);
    setAgentDevicesNeedsMigration(false);
    setTenantCompanies([]);
    setAdminCompanyFilter('all');
    setManagerFilter('all');
    setFollowUpError(null);
    setSessionRichRecords({});
    setSelectedRecordId(null);
    setSupabaseError(null);
    setAuditError(null);
    setIsPromptModalOpen(false);
    setIsSummaryModalOpen(false);
    setIsCompanyModalOpen(false);
    setActiveScreen('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const localizedActiveCompanyName = useMemo(
    () => localizeCompanyName(activeCompany, language),
    [activeCompany, language]
  );

  const updateActiveCompany = (updater: (company: CompanyProfile) => CompanyProfile) => {
    setProfiles((prev) =>
      prev.map((company) => (company.id === activeCompany.id ? updater(company) : company))
    );
  };

  const selectedRecord = useMemo(
    () => activeRecords.find((r) => r.id === selectedRecordId) || null,
    [activeRecords, selectedRecordId]
  );

  const activeChecklistCount = useMemo(
    () => activeCompany.checklistRules.filter((r) => r.enabled).length,
    [activeCompany.checklistRules]
  );

  const isBotConfigured = Boolean(
    activeCompany.telegramConfig?.botToken.trim() &&
      activeCompany.telegramConfig?.chatId.trim()
  );

  const sendToTelegramBotApi = async (
    tgConfig: TelegramConfig,
    text: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const botToken = tgConfig.botToken.trim();
    const chatId = tgConfig.chatId.trim();
    if (!botToken || !chatId) {
      return { ok: false, error: 'Missing Telegram Bot Token or Chat ID.' };
    }
    try {
      await safeFetchJson('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken, chatId, text }),
      });
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Telegram network error.',
      };
    }
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleNewAuditClick = () => {
    if (!isAuthenticated) {
      setIsAuthModalOpen(true);
      return;
    }
    setActiveScreen('dashboard');
    setActiveTab('dashboard');
    setTimeout(() => scrollToSection('audit-upload'), 40);
  };

  const processSingleAudit = async (params: {
    audioFile: File | null;
    transcriptText: string;
    avgCheck: number;
    currency: CurrencyCode;
    companySnapshot: CompanyProfile;
  }): Promise<AuditRecord> => {
    const reportLang = params.companySnapshot.reportLanguage || 'auto';
    const resolvedCompanyName =
      authSession?.isAuthenticated && authSession.role === 'company'
        ? authSession.companyName
        : authSession?.role === 'superadmin' && adminCompanyFilter !== 'all'
        ? adminCompanyFilter
        : params.companySnapshot.name;
    const apiAccessKey = authSession?.apiKey?.trim() || '';
    const bearerAuthToken = authSession?.authToken?.trim() || apiAccessKey;

    const tgBotToken = params.companySnapshot.telegramConfig.botToken.trim();
    const tgChatId = params.companySnapshot.telegramConfig.chatId.trim();

    let data: {
      success?: boolean;
      ignored?: boolean;
      is_lost_revenue?: boolean;
      estimated_loss?: number;
      summary?: string;
      follow_up_message?: string;
      phone_number?: string;
      contact_name?: string;
      manager_name?: string;
      data?: SupabaseCallRow;
      telegramSent?: boolean;
      transcript?: string;
      companyQuota?: {
        company_name: string;
        calls_used: number;
        calls_limit: number;
      };
      audit?: {
        clientName?: string;
        phoneNumber?: string;
        contactName?: string;
        managerName?: string;
        channel?: string;
        durationOrLength?: string;
        serviceRequested?: string;
        adminName?: string;
        isTargetLead?: boolean;
        isBusinessCall?: boolean;
        isBooked?: boolean;
        isLostLead?: boolean;
        isLostRevenue?: boolean;
        potentialRevenue?: number;
        score?: number;
        summary?: string;
        leakReason?: string;
        mistakes?: string[];
        strengths?: string[];
        compactDialogue?: Array<{ speaker: 'Клиент' | 'Администратор'; text: string }>;
        followUpMessage?: string;
        followUpDone?: boolean;
        telegramDraft?: string;
      };
    };

    if (params.audioFile) {
      const formData = new FormData();
      formData.append('audio', params.audioFile);
      formData.append('company_name', resolvedCompanyName);
      if (apiAccessKey) {
        formData.append('api_key', apiAccessKey);
      }
      formData.append('avgCheck', String(params.avgCheck));
      formData.append('currency', params.currency);
      formData.append('language', language);
      formData.append('reportLanguage', reportLang);
      formData.append('customSystemPrompt', params.companySnapshot.systemPrompt);
      formData.append(
        'checklistRules',
        JSON.stringify(params.companySnapshot.checklistRules)
      );
      if (tgBotToken && tgChatId) {
        formData.append('telegram_bot_token', tgBotToken);
        formData.append('telegram_chat_id', tgChatId);
      }

      const res = await safeFetchJson<typeof data>('/api/upload-call', {
        method: 'POST',
        headers: bearerAuthToken
          ? { Authorization: `Bearer ${bearerAuthToken}` }
          : undefined,
        body: formData,
      });
      data = res.data;
    } else {
      const res = await safeFetchJson<typeof data>('/api/upload-call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bearerAuthToken ? { Authorization: `Bearer ${bearerAuthToken}` } : {}),
        },
        body: JSON.stringify({
          company_name: resolvedCompanyName,
          ...(apiAccessKey ? { api_key: apiAccessKey } : {}),
          transcriptText: params.transcriptText,
          avgCheck: params.avgCheck,
          currency: params.currency,
          language,
          reportLanguage: reportLang,
          customSystemPrompt: params.companySnapshot.systemPrompt,
          checklistRules: params.companySnapshot.checklistRules,
          telegram_bot_token: tgBotToken || undefined,
          telegram_chat_id: tgChatId || undefined,
        }),
      });
      data = res.data;
    }

    if (data.companyQuota && authSession?.role === 'company') {
      setAuthSession((prev) => {
        if (!prev) return prev;
        const next: AuthSession = {
          ...prev,
          callsUsed: data.companyQuota!.calls_used,
          callsLimit: data.companyQuota!.calls_limit,
        };
        try {
          localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    } else if (data.companyQuota && authSession?.role === 'superadmin') {
      syncTenantCompanies();
    }

    const audited = data.audit || {};
    const savedFromApi = data.data;
    const nowMs = Date.now();
    const nowTime = getCurrentTimeHHMM();
    const isTargetLead =
      audited.isTargetLead !== undefined ? Boolean(audited.isTargetLead) : true;
    const isBooked =
      audited.isBooked !== undefined
        ? Boolean(audited.isBooked)
        : savedFromApi?.is_booked !== undefined
        ? Boolean(savedFromApi.is_booked)
        : !Boolean(audited.isLostLead);
    const isLostLead = isTargetLead && !isBooked ? true : Boolean(audited.isLostLead);

    const extractedPhone =
      data.phone_number ||
      savedFromApi?.phone_number ||
      savedFromApi?.phone ||
      extractPhoneNumber(data.transcript || params.transcriptText || '') ||
      null;
    const resolvedContactName =
      data.contact_name ||
      savedFromApi?.contact_name ||
      audited.contactName ||
      audited.clientName ||
      '';
    const resolvedManagerName =
      data.manager_name ||
      savedFromApi?.manager_name ||
      audited.managerName ||
      audited.adminName ||
      '';

    const newRecord: AuditRecord = {
      id: `call-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowMs,
      timestamp: nowTime,
      dateLabel: 'Сегодня',
      channel: audited.channel === 'Звонок' ? 'Звонок' : 'Переписка',
      durationOrLength:
        audited.durationOrLength || (params.audioFile ? 'Аудио' : 'Диалог'),
      clientName:
        resolvedContactName ||
        (language === 'en'
          ? 'New Inquiry'
          : language === 'hy'
          ? 'Նոր դիմում'
          : 'Новое обращение'),
      phone: extractedPhone || undefined,
      phoneNumber: extractedPhone || undefined,
      contactName: resolvedContactName || undefined,
      managerName: resolvedManagerName || undefined,
      companyName: resolvedCompanyName,
      serviceRequested:
        audited.serviceRequested ||
        (language === 'en'
          ? 'Consultation'
          : language === 'hy'
          ? 'Խորհրդատվություն'
          : 'Консультация'),
      adminName:
        resolvedManagerName ||
        params.companySnapshot.activeShift?.adminName ||
        (language === 'en'
          ? 'Admin'
          : language === 'hy'
          ? 'Ադմինիստրատոր'
          : 'Администратор'),
      avgCheck: params.avgCheck,
      currency: params.currency,
      isBusinessCall:
        audited.isBusinessCall !== undefined
          ? Boolean(audited.isBusinessCall)
          : savedFromApi?.is_business_call !== undefined &&
            savedFromApi?.is_business_call !== null
          ? Boolean(savedFromApi.is_business_call)
          : true,
      isTargetLead,
      isBooked,
      isLostLead,
      isLostRevenue:
        data.is_lost_revenue !== undefined
          ? Boolean(data.is_lost_revenue)
          : audited.isLostRevenue !== undefined
          ? Boolean(audited.isLostRevenue)
          : isTargetLead && !isBooked,
      potentialRevenue:
        Number(data.estimated_loss ?? audited.potentialRevenue ?? savedFromApi?.lost_revenue) || 0,
      score: Number(audited.score ?? savedFromApi?.score) || 5,
      summary: data.summary || audited.summary || savedFromApi?.summary || '',
      leakReason: audited.leakReason || audited.summary || savedFromApi?.summary || '',
      mistakes: Array.isArray(audited.mistakes)
        ? audited.mistakes
        : Array.isArray(savedFromApi?.mistakes)
        ? savedFromApi.mistakes
        : [],
      strengths: Array.isArray(audited.strengths) ? audited.strengths : [],
      compactDialogue: Array.isArray(audited.compactDialogue)
        ? audited.compactDialogue
        : [],
      rawTranscript: data.transcript || params.transcriptText,
      followUpMessage:
        data.follow_up_message ||
        audited.followUpMessage ||
        (savedFromApi?.follow_up_message ? String(savedFromApi.follow_up_message) : undefined),
      followUpDone: Boolean(savedFromApi?.follow_up_done ?? audited.followUpDone),
      telegramDraft: audited.telegramDraft || undefined,
    };

    updateActiveCompany((company) => ({
      ...company,
      avgCheck: params.avgCheck,
      currency: params.currency,
    }));

    const telegramSent = Boolean(data.telegramSent ?? savedFromApi?.telegram_sent);

    if ((newRecord.isTargetLead && !newRecord.isBooked) || newRecord.score < 6) {
      const companyDisplayName = localizeCompanyName(params.companySnapshot, language);
      const formattedLoss = formatCurrencyAmount(newRecord.potentialRevenue, language, params.currency);
      const alertText =
        newRecord.telegramDraft ||
        `RevCall · ${companyDisplayName}\n${
          language === 'en'
            ? 'Alert: Lost Lead'
            : language === 'hy'
            ? 'Ահազանգ՝ կորցրած հաճախորդ'
            : 'Тревога: упущен клиент'
        }\n${newRecord.clientName} — ${newRecord.serviceRequested}\n${
          language === 'en' ? 'Score' : language === 'hy' ? 'Գնահատական' : 'Оценка'
        }: ${newRecord.score}/10 · -${formattedLoss}\n${newRecord.leakReason}`;

      const deliveryStatus: TelegramAlertMessage['deliveryStatus'] = telegramSent
        ? 'sent'
        : 'preview';

      const newAlert: TelegramAlertMessage = {
        id: `tg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        recordId: newRecord.id,
        timestamp: nowTime,
        title: `${
          !newRecord.isBooked
            ? language === 'en'
              ? 'Lost Client'
              : language === 'hy'
              ? 'Կորցրած հաճախորդ'
              : 'Упущен клиент'
            : language === 'en'
            ? 'Low Score'
            : language === 'hy'
            ? 'Ցածր գնահատական'
            : 'Низкая оценка'
        } · ${newRecord.clientName.split('·')[0].trim()}`,
        text: alertText,
        potentialRevenue: newRecord.potentialRevenue,
        currency: params.currency,
        score: newRecord.score,
        isNew: true,
        deliveryStatus,
      };

      updateActiveCompany((company) => ({
        ...company,
        telegramAlerts: [
          newAlert,
          ...company.telegramAlerts.map((item) => ({ ...item, isNew: false })),
        ],
      }));
    }

    let savedRow: SupabaseCallRow;
    if (savedFromApi) {
      setSupabaseError(null);
      savedRow = savedFromApi;
    } else {
      const supaResult = await insertCallToSupabase({
        company_name: resolvedCompanyName,
        phone: extractedPhone,
        score: Math.min(10, Math.max(1, Math.round(newRecord.score))),
        is_booked: newRecord.isBooked,
        lost_revenue: Math.round(newRecord.potentialRevenue),
        currency: params.currency,
        summary: newRecord.summary || newRecord.leakReason,
        mistakes: newRecord.mistakes,
        telegram_sent: telegramSent,
      });

      if (supaResult.error) {
        setSupabaseError(supaResult.error);
        return newRecord;
      }

      setSupabaseError(null);
      savedRow = supaResult.row || {
        created_at: new Date(nowMs).toISOString(),
        company_name: resolvedCompanyName,
        phone: extractedPhone,
        score: Math.min(10, Math.max(1, Math.round(newRecord.score))),
        is_booked: newRecord.isBooked,
        lost_revenue: Math.round(newRecord.potentialRevenue),
        currency: params.currency,
        summary: newRecord.summary || newRecord.leakReason,
        mistakes: newRecord.mistakes,
        telegram_sent: telegramSent,
      };
    }

    const mappedSaved = mapCallRowToAuditRecord(savedRow);
    const mergedRecord: AuditRecord = {
      ...newRecord,
      id: mappedSaved.id,
      telegramSent,
    };

    setSessionRichRecords((prev) => ({
      ...prev,
      [mappedSaved.id]: mergedRecord,
    }));
    setCloudRows((prev) => [savedRow, ...prev]);

    return mergedRecord;
  };

  const handleBatchAudioSubmit = async (payload: {
    files: File[];
    avgCheck: number;
    currency: CurrencyCode;
    onItemProgress: (index: number, status: BatchQueueItem['status'], error?: string) => void;
  }) => {
    setIsAuditing(true);
    setAuditError(null);
    const snapshot = activeCompany;
    let lastSuccessfulRecord: AuditRecord | null = null;
    let errorCount = 0;

    for (let i = 0; i < payload.files.length; i++) {
      payload.onItemProgress(i, 'processing');
      try {
        const rec = await processSingleAudit({
          audioFile: payload.files[i],
          transcriptText: '',
          avgCheck: payload.avgCheck,
          currency: payload.currency,
          companySnapshot: snapshot,
        });
        lastSuccessfulRecord = rec;
        payload.onItemProgress(i, 'done');
      } catch (err: unknown) {
        errorCount += 1;
        const msg = err instanceof Error ? err.message : 'File audit error';
        payload.onItemProgress(i, 'error', msg);
      }
    }

    if (payload.files.length === 1 && lastSuccessfulRecord) {
      setSelectedRecordId(lastSuccessfulRecord.id);
    } else if (errorCount > 0 && errorCount === payload.files.length) {
      setAuditError(
        language === 'en'
          ? 'Could not process the uploaded audio files.'
          : language === 'hy'
          ? 'Չհաջողվեց մշակել վերբեռնված աուդիո ֆայլերը։ Ստուգեք ձևաչափը և սերվերի կարգավորումները։'
          : 'Не удалось обработать загруженные файлы. Проверьте формат аудио и настройки сервера.'
      );
    }
    setIsAuditing(false);
  };

  const handleTextAuditSubmit = async (payload: {
    transcriptText: string;
    avgCheck: number;
    currency: CurrencyCode;
  }) => {
    setIsAuditing(true);
    setAuditError(null);
    try {
      const rec = await processSingleAudit({
        audioFile: null,
        transcriptText: payload.transcriptText,
        avgCheck: payload.avgCheck,
        currency: payload.currency,
        companySnapshot: activeCompany,
      });
      setSelectedRecordId(rec.id);
    } catch (err: unknown) {
      setAuditError(
        err instanceof Error ? err.message : 'Server error.'
      );
    } finally {
      setIsAuditing(false);
    }
  };

  const handleToggleFollowUp = async (record: AuditRecord, nextDone: boolean) => {
    setFollowUpError(null);
    if (!record.id.startsWith('supa-')) {
      setSessionRichRecords((prev) => ({
        ...prev,
        [record.id]: { ...record, followUpDone: nextDone },
      }));
      return;
    }

    if (!authSession?.authToken) {
      setFollowUpError('Требуется повторная авторизация для сохранения статуса возврата.');
      return;
    }

    setTogglingFollowUpId(record.id);
    try {
      await safeFetchJson<{ success?: boolean; follow_up_done?: boolean }>(
        '/api/calls/follow-up',
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.authToken}`,
          },
          body: JSON.stringify({
            id: record.id,
            follow_up_done: nextDone,
          }),
        }
      );

      setCloudRows((prev) =>
        prev.map((row) =>
          row.id !== undefined && row.id !== null && `supa-${row.id}` === record.id
            ? { ...row, follow_up_done: nextDone }
            : row
        )
      );
      setSessionRichRecords((prev) =>
        prev[record.id]
          ? { ...prev, [record.id]: { ...prev[record.id], followUpDone: nextDone } }
          : prev
      );
    } catch (err: unknown) {
      setFollowUpError(
        err instanceof Error ? err.message : 'Не удалось обновить статус возврата.'
      );
    } finally {
      setTogglingFollowUpId((curr) => (curr === record.id ? null : curr));
    }
  };

  const handleTelegramGenerated = (recordId: string, telegramText: string) => {
    const targetRecord = activeRecords.find((r) => r.id === recordId);
    if (targetRecord) {
      setSessionRichRecords((prev) => ({
        ...prev,
        [recordId]: { ...targetRecord, telegramDraft: telegramText },
      }));
    }
    updateActiveCompany((company) => {
      if (!targetRecord) {
        return company;
      }

      const existingIdx = company.telegramAlerts.findIndex((a) => a.recordId === recordId);
      const updatedAlert: TelegramAlertMessage = {
        id: existingIdx >= 0 ? company.telegramAlerts[existingIdx].id : `tg-${Date.now()}`,
        recordId,
        timestamp: targetRecord.timestamp,
        title: `${
          targetRecord.isLostLead
            ? language === 'en'
              ? 'Lost Client'
              : language === 'hy'
              ? 'Կորցրած հաճախորդ'
              : 'Упущен клиент'
            : language === 'en'
            ? 'Call Review'
            : language === 'hy'
            ? 'Դիմումի վերլուծություն'
            : 'Разбор обращения'
        } · ${targetRecord.clientName.split('·')[0].trim()}`,
        text: telegramText,
        potentialRevenue: targetRecord.potentialRevenue,
        currency: targetRecord.currency || company.currency,
        score: targetRecord.score,
        isNew: true,
        deliveryStatus: 'preview',
      };
      const rest = company.telegramAlerts
        .filter((a) => a.recordId !== recordId)
        .map((item) => ({ ...item, isNew: false }));

      return {
        ...company,
        telegramAlerts: [updatedAlert, ...rest],
      };
    });
  };

  const handleGenerateDailySummary = async () => {
    setIsSummaryModalOpen(true);
    setIsGeneratingSummary(true);
    setSummaryError(null);
    setDailySummary(null);

    try {
      const { data } = await safeFetchJson<{ summary: DailySummaryReport }>(
        '/api/daily-summary',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyName: localizedActiveCompanyName,
            currency: activeCompany.currency,
            language,
            reportLanguage: activeCompany.reportLanguage || 'auto',
            records: activeRecords,
          }),
        }
      );
      setDailySummary(data.summary);
    } catch (err: unknown) {
      setSummaryError(
        err instanceof Error ? err.message : 'Summary generation failed.'
      );
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const handleSendDailySummaryToTelegram = async (
    text: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const nowTime = getCurrentTimeHHMM();
    let deliveryStatus: TelegramAlertMessage['deliveryStatus'] = 'preview';

    if (isBotConfigured) {
      const res = await sendToTelegramBotApi(activeCompany.telegramConfig, text);
      if (!res.ok) return res;
      deliveryStatus = 'sent';
    }

    const summaryAlert: TelegramAlertMessage = {
      id: `tg-summary-${Date.now()}`,
      recordId: '',
      timestamp: nowTime,
      title: `${
        language === 'en'
          ? 'Daily Summary'
          : language === 'hy'
          ? 'Օրվա ամփոփում'
          : 'Итоги дня'
      } · ${localizedActiveCompanyName}`,
      text,
      potentialRevenue: dailySummary?.totalLostRevenue || 0,
      currency: dailySummary?.currency || activeCompany.currency,
      score: dailySummary?.averageScore || 0,
      isNew: true,
      deliveryStatus,
    };

    updateActiveCompany((company) => ({
      ...company,
      telegramAlerts: [
        summaryAlert,
        ...company.telegramAlerts.map((a) => ({ ...a, isNew: false })),
      ],
    }));

    return { ok: true };
  };

  const handleStartShift = (companyName: string, adminName: string) => {
    updateActiveCompany((company) => ({
      ...company,
      name: companyName,
      activeShift: {
        id: `shift-${Date.now()}`,
        companyName,
        startedAt: Date.now(),
        adminName,
      },
    }));
  };

  const handleUpdateShiftAdmin = (adminName: string) => {
    updateActiveCompany((company) => {
      if (!company.activeShift) return company;
      return {
        ...company,
        activeShift: {
          ...company.activeShift,
          adminName,
        },
      };
    });
  };

  const handleEndShift = async (): Promise<{
    ok: boolean;
    telegramSent: boolean;
    telegramError?: string;
  }> => {
    const currentShift = activeCompany.activeShift;
    if (!currentShift) {
      return { ok: false, telegramSent: false };
    }

    const endedAt = Date.now();
    const durationSeconds = Math.max(
      1,
      Math.floor((endedAt - currentShift.startedAt) / 1000)
    );

    const shiftRecords = activeRecords.filter(
      (r) => (r.createdAt ?? currentShift.startedAt) >= currentShift.startedAt
    );

    const totalCalls = shiftRecords.length;
    const targetLeads = shiftRecords.filter((r) => r.isTargetLead).length;
    const lostLeads = shiftRecords.filter((r) => r.isTargetLead && r.isLostLead).length;
    const totalLostRevenue = shiftRecords.reduce(
      (sum, r) => sum + (r.isTargetLead && r.isLostLead ? r.potentialRevenue : 0),
      0
    );
    const averageScore =
      totalCalls > 0
        ? Math.round(
            (shiftRecords.reduce((sum, r) => sum + r.score, 0) / totalCalls) * 10
          ) / 10
        : 0;

    const currency = activeCompany.currency;
    const formattedLoss = formatCurrencyAmount(totalLostRevenue, language, currency);
    const durationFormatted = formatDurationHMS(durationSeconds);

    const outLang: 'ru' | 'en' | 'hy' =
      activeCompany.reportLanguage === 'auto'
        ? language
        : activeCompany.reportLanguage;

    const shiftCompanyName = currentShift.companyName || localizedActiveCompanyName;
    const shiftReportText =
      outLang === 'en'
        ? `RevCall · Shift Completed (${shiftCompanyName})\nAdmin: ${currentShift.adminName}\nDuration: ${durationFormatted}\nInquiries: ${totalCalls} (Lost leads: ${lostLeads})\nAverage Score: ${averageScore > 0 ? `${averageScore}/10` : '—'}\nShift Lost Revenue: ${formattedLoss}`
        : outLang === 'hy'
        ? `RevCall · Հերթափոխն ավարտված է (${shiftCompanyName})\nԱդմինիստրատոր՝ ${currentShift.adminName}\nՏևողություն՝ ${durationFormatted}\nԴիմումներ՝ ${totalCalls} (Կորցրած լիդեր՝ ${lostLeads})\nՄիջին գնահատական՝ ${averageScore > 0 ? `${averageScore}/10` : '—'}\nԿորցրած հասույթ՝ ${formattedLoss}`
        : `RevCall · Смена завершена (${shiftCompanyName})\nАдминистратор: ${currentShift.adminName}\nДлительность: ${durationFormatted}\nОбращений за смену: ${totalCalls} (Упущено лидов: ${lostLeads})\nСредняя оценка: ${averageScore > 0 ? `${averageScore}/10` : '—'}\nПотери за смену: ${formattedLoss}`;

    let telegramSent = false;
    let telegramError: string | undefined;

    if (isBotConfigured) {
      const tgRes = await sendToTelegramBotApi(
        activeCompany.telegramConfig,
        shiftReportText
      );
      telegramSent = tgRes.ok;
      telegramError = tgRes.error;
    }

    const historyEntry: ShiftHistoryRecord = {
      id: currentShift.id,
      companyName: shiftCompanyName,
      adminName: currentShift.adminName,
      startedAt: currentShift.startedAt,
      endedAt,
      durationSeconds,
      totalCalls,
      targetLeads,
      lostLeads,
      averageScore,
      totalLostRevenue,
      currency,
      telegramSent,
      telegramError,
    };

    const shiftAlert: TelegramAlertMessage = {
      id: `tg-shift-${endedAt}`,
      recordId: '',
      timestamp: getCurrentTimeHHMM(),
      title: `${
        language === 'en'
          ? 'Shift Report'
          : language === 'hy'
          ? 'Հերթափոխի ամփոփում'
          : 'Итоги смены'
      } · ${currentShift.adminName}`,
      text: shiftReportText,
      potentialRevenue: totalLostRevenue,
      currency,
      score: averageScore,
      isNew: true,
      deliveryStatus: telegramSent ? 'sent' : telegramError ? 'error' : 'preview',
      deliveryError: telegramError,
    };

    updateActiveCompany((company) => ({
      ...company,
      activeShift: null,
      shiftHistory: [historyEntry, ...company.shiftHistory],
      telegramAlerts: [
        shiftAlert,
        ...company.telegramAlerts.map((a) => ({ ...a, isNew: false })),
      ],
    }));

    return { ok: true, telegramSent, telegramError };
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    setPdfExportedOk(false);
    try {
      await exportAuditReportPdf(
        activeRecords,
        activeCompany.checklistRules,
        language,
        activeCompany.currency
      );
      setPdfExportedOk(true);
      setTimeout(() => setPdfExportedOk(false), 3000);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleCreateCompanyProfile = (
    name: string,
    avgCheck: number,
    currency: CurrencyCode
  ) => {
    const newProfile: CompanyProfile = {
      id: `company-${Date.now()}`,
      name,
      avgCheck,
      currency,
      reportLanguage: activeCompany.reportLanguage || 'auto',
      records: [],
      telegramAlerts: [],
      checklistRules: DEFAULT_CHECKLIST_RULES,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      telegramConfig: { ...activeCompany.telegramConfig },
      activeShift: null,
      shiftHistory: [],
    };
    setProfiles((prev) => [...prev, newProfile]);
    setActiveCompanyId(newProfile.id);
    setSelectedRecordId(null);
    setActiveTab('dashboard');
  };

  const handleDeleteCurrentCompany = () => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== activeCompany.id);
    setProfiles(remaining);
    setActiveCompanyId(remaining[0].id);
    setSelectedRecordId(null);
  };

  const handleAddChecklistRule = (rule: Omit<ChecklistRule, 'id'>) => {
    updateActiveCompany((company) => ({
      ...company,
      checklistRules: [...company.checklistRules, { ...rule, id: `rule-${Date.now()}` }],
    }));
  };

  const handleToggleChecklistRule = (id: string) => {
    updateActiveCompany((company) => ({
      ...company,
      checklistRules: company.checklistRules.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      ),
    }));
  };

  const handleToggleChecklistCritical = (id: string) => {
    updateActiveCompany((company) => ({
      ...company,
      checklistRules: company.checklistRules.map((r) =>
        r.id === id ? { ...r, isCritical: !r.isCritical } : r
      ),
    }));
  };

  const handleUpdateChecklistRuleText = (
    id: string,
    title: string,
    description: string
  ) => {
    updateActiveCompany((company) => ({
      ...company,
      checklistRules: company.checklistRules.map((r) =>
        r.id === id ? { ...r, title, description } : r
      ),
    }));
  };

  const handleDeleteChecklistRule = (id: string) => {
    updateActiveCompany((company) => ({
      ...company,
      checklistRules: company.checklistRules.filter((r) => r.id !== id),
    }));
  };

  const handleResetChecklistDefaults = () => {
    updateActiveCompany((company) => ({
      ...company,
      checklistRules: DEFAULT_CHECKLIST_RULES,
    }));
  };

  return (
    <div id="top" className="min-h-screen flex flex-col">
      {/* Header stays strictly outside tab content trees to prevent toggle flicker */}
      <TopBar
        language={language}
        onChangeLanguage={setLanguage}
        activeScreen={isAuthenticated ? activeScreen : 'landing'}
        activeTab={activeTab}
        isShiftActive={isAuthenticated && Boolean(activeCompany.activeShift)}
        authSession={authSession}
        onSelectScreen={(screen) => {
          if (screen === 'dashboard' && !isAuthenticated) {
            setIsAuthModalOpen(true);
            return;
          }
          setActiveScreen(screen);
        }}
        onSelectTab={(tab) => {
          if (!isAuthenticated) {
            setIsAuthModalOpen(true);
            return;
          }
          setActiveTab(tab);
        }}
        onNewAuditClick={handleNewAuditClick}
        onOpenLoginModal={() => setIsAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-6 lg:px-8">
        {activeScreen === 'landing' ? (
          <LandingPage
            language={language}
            isAuthenticated={isAuthenticated}
            onRequireAuth={() => setIsAuthModalOpen(true)}
            onGoToDashboard={() => {
              if (!isAuthenticated) {
                setIsAuthModalOpen(true);
                return;
              }
              setActiveScreen('dashboard');
              setActiveTab('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : !isAuthenticated ? (
          /* Strict Auth Gate Lock Screen */
          <section className="mx-auto my-12 max-w-md rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF] p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-white">
              <img
                src="/logo.png?v=2"
                alt="RevCall"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-1 text-[11px] font-semibold text-[#6B6860]">
              <Lock className="h-3 w-3 text-[#111111]" aria-hidden="true" />
              <span>RevCall</span>
            </div>
            <h1 className="mt-3 text-xl font-bold tracking-tight text-[#111111]">
              {ta.lockedTitle}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#6B6860]">
              {ta.lockedSubtitle}
            </p>
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(true)}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{ta.submitBtn}</span>
            </button>
          </section>
        ) : (
          <div className="space-y-6">
            {/* Warm Minimalist Dashboard Header */}
            <div className="flex flex-col gap-4 border-b border-[#E2DCD0] pb-5">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[#111111] sm:text-3xl text-balance">
                    {td.title}
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-[#6B6860]">
                    {td.profileLabel}:{' '}
                    <span className="font-semibold text-[#111111]">
                      {authSession?.role === 'superadmin'
                        ? td.adminAllView
                        : effectiveCompanyName}
                    </span>
                    {' · '}
                    {td.baseCheck}{' '}
                    <span className="font-mono-tabular font-medium text-[#111111]">
                      {formatCurrencyAmount(activeCompany.avgCheck, language, activeCompany.currency)}
                    </span>
                  </p>
                </div>

                {/* Company Switcher / Filter (Super-Admin) or Quota Bar (Company) + Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {authSession?.role === 'superadmin' ? (
                    <>
                      <div className="flex items-center gap-1.5 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2">
                        <Filter className="h-3.5 w-3.5 text-[#111111] shrink-0" aria-hidden="true" />
                        <label htmlFor="admin-company-filter" className="text-[11px] font-medium text-[#6B6860]">
                          {td.filterCompanyLabel}
                        </label>
                        <select
                          id="admin-company-filter"
                          value={adminCompanyFilter}
                          onChange={(e) => {
                            setAdminCompanyFilter(e.target.value);
                            setManagerFilter('all');
                            setSelectedRecordId(null);
                          }}
                          className="bg-transparent pr-1 text-xs font-semibold text-[#111111] focus:outline-none cursor-pointer"
                        >
                          <option value="all" className="bg-white text-[#111111]">
                            {td.filterAllCompanies}
                          </option>
                          {adminCompanyFilterOptions.map((coName) => (
                            <option key={coName} value={coName} className="bg-white text-[#111111]">
                              {coName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-1.5">
                        <Shield className="h-3.5 w-3.5 text-[#111111] shrink-0" aria-hidden="true" />
                        <label htmlFor="company-profile-select" className="sr-only">
                          Company profile
                        </label>
                        <select
                          id="company-profile-select"
                          value={activeCompany.id}
                          onChange={(e) => {
                            setActiveCompanyId(e.target.value);
                            setSelectedRecordId(null);
                          }}
                          className="bg-transparent pr-2 text-xs font-medium text-[#111111] focus:outline-none cursor-pointer"
                        >
                          {profiles.map((p) => (
                            <option key={p.id} value={p.id} className="bg-white text-[#111111]">
                              {localizeCompanyName(p, language)} ({p.currency})
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => setIsCompanyModalOpen(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2DCD0] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-semibold text-[#111111] transition-colors hover:bg-[#EAE3D5]/70 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{td.newProfileBtn}</span>
                        </button>

                        {profiles.length > 1 && (
                          <button
                            type="button"
                            onClick={handleDeleteCurrentCompany}
                            title={td.deleteProfileTitle}
                            aria-label={td.deleteProfileTitle}
                            className="rounded-lg p-1 text-[#6B6860] transition-colors hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#111111]">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#111111] shrink-0" aria-hidden="true" />
                        <span className="font-semibold">{authSession?.companyName}</span>
                      </div>

                      {typeof authSession?.callsLimit === 'number' && (
                        <div className="flex items-center gap-2.5 border-l border-[#E2DCD0] pl-3">
                          {(() => {
                            const used = Number(authSession.callsUsed || 0);
                            const limit = Math.max(0, Number(authSession.callsLimit || 0));
                            const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
                            const barColor =
                              pct >= 100
                                ? 'bg-[#B91C1C]'
                                : pct >= 80
                                ? 'bg-[#B45309]'
                                : 'bg-[#111111]';
                            return (
                              <>
                                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#EAE3D5]">
                                  <div
                                    className={`h-full transition-all ${barColor}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span
                                  className={`font-mono-tabular text-[11px] font-medium ${
                                    pct >= 100 ? 'text-[#B91C1C] font-semibold' : 'text-[#6B6860]'
                                  }`}
                                >
                                  {td.quotaUsageLabel(used, limit)}
                                </span>
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleGenerateDailySummary}
                    disabled={activeRecords.length === 0}
                    className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-50 cursor-pointer"
                  >
                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{td.dailySummaryBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportPdf}
                    disabled={isExportingPdf || activeRecords.length === 0}
                    className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#FAF7F2] disabled:opacity-50 cursor-pointer"
                  >
                    {isExportingPdf ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>{td.exportingPdf}</span>
                      </>
                    ) : pdfExportedOk ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                        <span className="text-[#15803D]">{td.pdfDownloaded}</span>
                      </>
                    ) : (
                      <>
                        <FileDown className="h-3.5 w-3.5 text-[#111111]" aria-hidden="true" />
                        <span>{td.exportPdfBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Workspace navigation"
                  className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'dashboard'}
                    onClick={() => setActiveTab('dashboard')}
                    className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      activeTab === 'dashboard'
                        ? 'bg-[#111111] text-white font-semibold'
                        : 'text-[#6B6860] hover:text-[#111111]'
                    }`}
                  >
                    <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{td.tabDashboard}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'shift'}
                    onClick={() => setActiveTab('shift')}
                    className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      activeTab === 'shift'
                        ? 'bg-[#111111] text-white font-semibold'
                        : 'text-[#6B6860] hover:text-[#111111]'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{td.tabShift}</span>
                    {activeCompany.activeShift && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          activeTab === 'shift' ? 'bg-[#DCFCE7]' : 'bg-[#15803D]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'checklist'}
                    onClick={() => setActiveTab('checklist')}
                    className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                      activeTab === 'checklist'
                        ? 'bg-[#111111] text-white font-semibold'
                        : 'text-[#6B6860] hover:text-[#111111]'
                    }`}
                  >
                    <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{td.tabChecklist} ({activeChecklistCount})</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'settings'}
                    onClick={() => setActiveTab('settings')}
                    className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      activeTab === 'settings'
                        ? 'bg-[#111111] text-white font-semibold'
                        : 'text-[#6B6860] hover:text-[#111111]'
                    }`}
                  >
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{td.tabSettings}</span>
                  </button>

                  {authSession?.role === 'superadmin' && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'companies'}
                      onClick={() => setActiveTab('companies')}
                      className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        activeTab === 'companies'
                          ? 'bg-[#111111] text-white font-semibold'
                          : 'text-[#111111] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{td.tabCompanies}</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B6860]">
                  <span>{td.autosaveNote}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
                    <span>{td.liveStatus}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => syncCallsFromSupabase(false)}
                    disabled={isManualSyncing}
                    className="inline-flex min-w-[195px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-1.5 text-[11px] font-semibold text-[#111111] transition-colors hover:bg-[#FAF7F2] disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3 w-3 shrink-0 text-[#111111] ${isManualSyncing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{isManualSyncing ? td.syncingCalls : td.syncCallsBtn}</span>
                  </button>
                </div>
              </div>
            </div>

            {supabaseError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                <span>Supabase: {supabaseError}</span>
              </div>
            )}

            {followUpError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                <span>{followUpError}</span>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] px-4 py-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#111111]">
                    <MapPin className="h-4 w-4 text-[#6B6860]" aria-hidden="true" />
                    <span>{td.filterManagerLabel}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setManagerFilter('all');
                        setSelectedRecordId(null);
                      }}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        managerFilter === 'all'
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-[#E2DCD0] bg-[#FAF7F2] text-[#6B6860] hover:border-[#111111]/40 hover:text-[#111111]'
                      }`}
                    >
                      {td.filterAllManagers}
                    </button>

                    {managerFilterOptions.slice(0, 5).map((mgr) => {
                      const active = managerFilter.toLowerCase() === mgr.toLowerCase();
                      return (
                        <button
                          key={mgr}
                          type="button"
                          onClick={() => {
                            setManagerFilter(mgr);
                            setSelectedRecordId(null);
                          }}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#111111] bg-[#111111] text-white'
                              : 'border-[#E2DCD0] bg-[#FAF7F2] text-[#6B6860] hover:border-[#111111]/40 hover:text-[#111111]'
                          }`}
                        >
                          {mgr}
                        </button>
                      );
                    })}

                    {managerFilterOptions.length > 5 && (
                      <select
                        id="manager-branch-filter"
                        aria-label={td.filterManagerLabel}
                        value={managerFilter}
                        onChange={(e) => {
                          setManagerFilter(e.target.value);
                          setSelectedRecordId(null);
                        }}
                        className="rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#111111] focus:border-[#111111] focus:outline-none cursor-pointer"
                      >
                        <option value="all">{td.filterAllManagers}</option>
                        {managerFilterOptions.map((mgr) => (
                          <option key={mgr} value={mgr}>
                            {mgr}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <KpiSummaryBar
                  records={managerFilteredRecords}
                  language={language}
                  defaultCurrency={activeCompany.currency}
                />

                <ActiveDevicesBar
                  devices={visibleAgentDevices}
                  language={language}
                  showCompany={authSession?.role === 'superadmin'}
                  needsMigration={agentDevicesNeedsMigration}
                />

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
                  <div className="xl:col-span-8 space-y-6">
                    <UploadAuditPanel
                      language={language}
                      defaultAvgCheck={activeCompany.avgCheck}
                      defaultCurrency={activeCompany.currency}
                      onBatchAudioSubmit={handleBatchAudioSubmit}
                      onTextSubmit={handleTextAuditSubmit}
                      isLoading={isAuditing}
                      errorMessage={auditError}
                      onClearError={() => setAuditError(null)}
                      onOpenPromptModal={() => setIsPromptModalOpen(true)}
                      onOpenChecklistTab={() => setActiveTab('checklist')}
                      activeChecklistCount={activeChecklistCount}
                      fileInputRef={fileInputRef}
                    />

                    <LostRevenueChartWidget
                      records={managerFilteredRecords}
                      language={language}
                      defaultCurrency={activeCompany.currency}
                    />

                    <CallsAuditTable
                      records={managerFilteredRecords}
                      language={language}
                      defaultCurrency={activeCompany.currency}
                      selectedId={selectedRecordId}
                      onSelectRecord={(record) => setSelectedRecordId(record.id)}
                      onToggleFollowUp={handleToggleFollowUp}
                      togglingFollowUpId={togglingFollowUpId}
                    />
                  </div>

                  <div className="xl:col-span-4 xl:sticky xl:top-20">
                    <TelegramBotWidget
                      alerts={activeCompany.telegramAlerts}
                      language={language}
                      defaultCurrency={activeCompany.currency}
                      isBotConfigured={isBotConfigured}
                      onOpenRecord={(recordId) => setSelectedRecordId(recordId)}
                      onOpenSettings={() => setActiveTab('settings')}
                      onClearAlerts={() =>
                        updateActiveCompany((company) => ({
                          ...company,
                          telegramAlerts: [],
                        }))
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {activeTab === 'shift' && (
              <ShiftControlView
                language={language}
                companyName={localizedActiveCompanyName}
                currency={activeCompany.currency}
                activeShift={activeCompany.activeShift}
                shiftHistory={activeCompany.shiftHistory}
                records={activeRecords}
                onStartShift={handleStartShift}
                onUpdateShiftAdmin={handleUpdateShiftAdmin}
                onEndShift={handleEndShift}
                onClearHistory={() =>
                  updateActiveCompany((company) => ({
                    ...company,
                    shiftHistory: [],
                  }))
                }
              />
            )}

            {activeTab === 'checklist' && (
              <ChecklistSettingsView
                rules={activeCompany.checklistRules}
                language={language}
                onAddRule={handleAddChecklistRule}
                onToggleRule={handleToggleChecklistRule}
                onToggleCritical={handleToggleChecklistCritical}
                onUpdateRuleText={handleUpdateChecklistRuleText}
                onDeleteRule={handleDeleteChecklistRule}
                onResetDefaults={handleResetChecklistDefaults}
              />
            )}

            {activeTab === 'settings' && (
              <TelegramSettingsView
                companyName={effectiveCompanyName}
                language={language}
                reportLanguage={activeCompany.reportLanguage || 'auto'}
                companyApiKey={authSession?.apiKey}
                authToken={authSession?.authToken}
                onChangeReportLanguage={(nextReportLang: ReportLanguage) =>
                  updateActiveCompany((company) => ({
                    ...company,
                    reportLanguage: nextReportLang,
                  }))
                }
                config={activeCompany.telegramConfig}
                onSaveConfig={(nextConfig) => {
                  const updated = {
                    ...activeCompany,
                    telegramConfig: nextConfig,
                  };
                  updateActiveCompany((company) => ({
                    ...company,
                    telegramConfig: nextConfig,
                  }));
                  syncTelegramRuntimeConfig(updated);
                }}
              />
            )}

            {activeTab === 'companies' && authSession?.role === 'superadmin' && (
              <CompaniesAdminView
                language={language}
                authToken={authSession.authToken}
                onCompaniesUpdated={(updatedList) => setTenantCompanies(updatedList)}
              />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[#E2DCD0] py-6">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-6 text-xs text-[#6B6860] sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <span>{tf.tagline}</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  setIsAuthModalOpen(true);
                  return;
                }
                setActiveScreen(activeScreen === 'landing' ? 'dashboard' : 'landing');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-[#6B6860] transition-colors hover:text-[#111111] cursor-pointer"
            >
              {activeScreen === 'landing' ? tf.toDash : tf.toHome}
            </button>
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(true)}
                className="text-[#6B6860] transition-colors hover:text-[#111111] cursor-pointer"
              >
                {tf.promptLink}
              </button>
            )}
          </div>
        </div>
      </footer>

      <AuthLoginModal
        isOpen={isAuthModalOpen}
        language={language}
        onSuccess={handleAuthSuccess}
        onClose={() => setIsAuthModalOpen(false)}
      />

      {isAuthenticated && (
        <>
          <CallDetailDrawer
            record={selectedRecord}
            language={language}
            reportLanguage={activeCompany.reportLanguage || 'auto'}
            defaultCurrency={activeCompany.currency}
            onClose={() => setSelectedRecordId(null)}
            onTelegramGenerated={handleTelegramGenerated}
            onToggleFollowUp={handleToggleFollowUp}
            togglingFollowUpId={togglingFollowUpId}
          />

          <SystemPromptModal
            isOpen={isPromptModalOpen}
            language={language}
            systemPrompt={activeCompany.systemPrompt}
            onSave={(nextPrompt) =>
              updateActiveCompany((company) => ({
                ...company,
                systemPrompt: nextPrompt,
              }))
            }
            onClose={() => setIsPromptModalOpen(false)}
          />

          <DailySummaryModal
            isOpen={isSummaryModalOpen}
            language={language}
            defaultCurrency={activeCompany.currency}
            companyName={localizedActiveCompanyName}
            summary={dailySummary}
            isLoading={isGeneratingSummary}
            error={summaryError}
            hasTelegramConfig={isBotConfigured}
            onSendToTelegram={handleSendDailySummaryToTelegram}
            onClose={() => setIsSummaryModalOpen(false)}
          />

          <CompanyProfileModal
            isOpen={isCompanyModalOpen}
            language={language}
            onCreate={handleCreateCompanyProfile}
            onClose={() => setIsCompanyModalOpen(false)}
          />
        </>
      )}
    </div>
  );
}
