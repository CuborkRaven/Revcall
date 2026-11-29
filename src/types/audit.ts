export type AppLanguage = 'ru' | 'en' | 'hy';

export type ReportLanguage = 'auto' | 'ru' | 'en' | 'hy';

export type CurrencyCode = 'AMD' | 'RUB' | 'USD' | 'EUR';

export type AuditFilter = 'all' | 'lost' | 'low_score';

export type AppScreen = 'landing' | 'dashboard';

export type WorkspaceTab = 'dashboard' | 'shift' | 'checklist' | 'settings';

export interface AuthSession {
  isAuthenticated: boolean;
  companyName: string;
  role: 'admin' | 'company';
}

export interface DialogueTurn {
  speaker: 'Клиент' | 'Администратор';
  text: string;
}

export interface ChecklistRule {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
  isCritical: boolean;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export interface TelegramAlertMessage {
  id: string;
  recordId: string;
  timestamp: string;
  title: string;
  text: string;
  potentialRevenue: number;
  currency?: CurrencyCode;
  score: number;
  isNew?: boolean;
  deliveryStatus?: 'preview' | 'sent' | 'error';
  deliveryError?: string;
}

export interface AuditRecord {
  id: string;
  createdAt?: number;
  timestamp: string;
  dateLabel: string;
  channel: 'Звонок' | 'Переписка';
  durationOrLength: string;
  clientName: string;
  phone?: string;
  companyName?: string;
  serviceRequested: string;
  adminName: string;
  avgCheck: number;
  currency?: CurrencyCode;
  isTargetLead: boolean;
  isBooked: boolean;
  isLostLead: boolean;
  potentialRevenue: number;
  score: number;
  summary: string;
  leakReason: string;
  mistakes: string[];
  strengths: string[];
  compactDialogue: DialogueTurn[];
  rawTranscript?: string;
  telegramDraft?: string;
  telegramSent?: boolean;
}

export interface ActiveShiftState {
  id: string;
  companyName: string;
  startedAt: number;
  adminName: string;
}

export interface ShiftHistoryRecord {
  id: string;
  companyName?: string;
  adminName: string;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  totalCalls: number;
  targetLeads: number;
  lostLeads: number;
  averageScore: number;
  totalLostRevenue: number;
  currency: CurrencyCode;
  telegramSent: boolean;
  telegramError?: string;
}

export interface CompanyProfile {
  id: string;
  name: string;
  avgCheck: number;
  currency: CurrencyCode;
  reportLanguage: ReportLanguage;
  records: AuditRecord[];
  telegramAlerts: TelegramAlertMessage[];
  checklistRules: ChecklistRule[];
  systemPrompt: string;
  telegramConfig: TelegramConfig;
  activeShift: ActiveShiftState | null;
  shiftHistory: ShiftHistoryRecord[];
}

export interface DailySummaryReport {
  totalCalls: number;
  targetLeads: number;
  lostLeads: number;
  totalLostRevenue: number;
  averageScore: number;
  currency?: CurrencyCode;
  topMistakes: string[];
  ownerVerdict: string;
  actionPlan: string[];
  telegramSummaryText: string;
}
