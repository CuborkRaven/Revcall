import { createClient } from '@supabase/supabase-js';
import type { AgentDeviceRecord, AuditRecord, CurrencyCode } from '../types/audit';

const DEFAULT_SUPABASE_URL = 'https://ylfqcpciypgfmtdodfck.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Lzhc7syuigeytnHSxOEB7A_aGZHXxyW';

function readEnv(key: string): string | undefined {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const viteVal = (import.meta.env as Record<string, string | undefined>)[key];
    if (viteVal) return viteVal;
  }
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
}

export function normalizeSupabaseBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
}

const resolvedSupabaseUrl = normalizeSupabaseBaseUrl(
  readEnv('NEXT_PUBLIC_SUPABASE_URL') ||
    readEnv('SUPABASE_URL') ||
    DEFAULT_SUPABASE_URL
);

const resolvedSupabaseAnonKey = (
  readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY') ||
  readEnv('SUPABASE_ANON_KEY') ||
  DEFAULT_SUPABASE_ANON_KEY
).trim();

export const supabase = createClient(resolvedSupabaseUrl, resolvedSupabaseAnonKey);

export interface SupabaseCallRow {
  id?: string | number;
  created_at?: string;
  company_name: string;
  phone: string | null;
  phone_number?: string | null;
  contact_name?: string | null;
  manager_name?: string | null;
  score: number;
  is_booked: boolean;
  lost_revenue: number;
  currency: string;
  summary: string;
  mistakes: string[] | string | null;
  telegram_sent: boolean;
  is_business_call?: boolean | null;
  is_lost_revenue?: boolean | null;
  follow_up_message?: string | null;
  follow_up_done?: boolean | null;
}

export function normalizeCurrencyCode(raw: unknown): CurrencyCode {
  const val = String(raw || '').toUpperCase();
  if (val === 'AMD' || val === 'RUB' || val === 'USD' || val === 'EUR') {
    return val;
  }
  return 'RUB';
}

function parseMistakes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function formatTimeHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDateLabel(date: Date): string {
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) return 'Сегодня';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}`;
}

export function mapCallRowToAuditRecord(
  row: SupabaseCallRow,
  indexFallback = 0
): AuditRecord {
  const createdDate = row.created_at ? new Date(row.created_at) : new Date();
  const validDate = Number.isNaN(createdDate.getTime()) ? new Date() : createdDate;
  const createdAt = validDate.getTime();
  const isBooked = Boolean(row.is_booked);
  const mistakes = parseMistakes(row.mistakes);
  const score = Math.min(10, Math.max(0, Number(row.score) || 0));
  const lostRevenue = Math.max(0, Number(row.lost_revenue) || 0);
  const currency = normalizeCurrencyCode(row.currency);
  const phoneNumber = String(row.phone_number || row.phone || '').trim();
  const contactName = row.contact_name ? String(row.contact_name).trim() : '';
  const managerName = row.manager_name ? String(row.manager_name).trim() : '';
  const summary = String(row.summary || '').trim();
  const companyName = String(row.company_name || '').trim();

  const leakReason = !isBooked
    ? mistakes[0] || summary || 'Клиент упущен без записи'
    : summary || 'Клиент успешно записан';

  const isBusinessCall =
    row.is_business_call === undefined || row.is_business_call === null
      ? true
      : Boolean(row.is_business_call);
  const isLostRevenue =
    row.is_lost_revenue !== undefined && row.is_lost_revenue !== null
      ? Boolean(row.is_lost_revenue)
      : !isBooked && lostRevenue > 0;
  const followUpMessage = row.follow_up_message
    ? String(row.follow_up_message).trim()
    : undefined;
  const followUpDone = Boolean(row.follow_up_done);

  return {
    id:
      row.id !== undefined && row.id !== null
        ? `supa-${row.id}`
        : `supa-${createdAt}-${indexFallback}`,
    createdAt,
    timestamp: formatTimeHHMM(validDate),
    dateLabel: formatDateLabel(validDate),
    channel: 'Звонок',
    durationOrLength: phoneNumber ? 'Android / Аудио' : 'Аудио',
    clientName:
      contactName ||
      phoneNumber ||
      (companyName ? `${companyName} · Входящий` : 'Входящий звонок'),
    phone: phoneNumber || undefined,
    phoneNumber: phoneNumber || undefined,
    contactName: contactName || undefined,
    managerName: managerName || undefined,
    companyName: companyName || undefined,
    serviceRequested: companyName || 'Входящее обращение',
    adminName: managerName || 'Администратор',
    avgCheck: lostRevenue > 0 ? lostRevenue : 0,
    currency,
    isBusinessCall,
    isTargetLead: true,
    isBooked,
    isLostLead: !isBooked,
    isLostRevenue,
    potentialRevenue: isBooked ? 0 : lostRevenue,
    score,
    summary,
    leakReason,
    mistakes,
    strengths: [],
    compactDialogue: [],
    followUpMessage,
    followUpDone,
    telegramSent: Boolean(row.telegram_sent),
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function fetchCallsFromSupabase(companyNameFilter?: string): Promise<{
  rows: SupabaseCallRow[];
  error: string | null;
}> {
  const cleanCompany = (companyNameFilter || '').trim();
  const buildOrderedQuery = () => {
    let query = supabase.from('calls').select('*');
    if (cleanCompany) {
      query = query.ilike('company_name', escapeLikePattern(cleanCompany));
    }
    return query.order('created_at', { ascending: false }).limit(500);
  };

  const ordered = await buildOrderedQuery();

  if (!ordered.error) {
    return {
      rows: (ordered.data as SupabaseCallRow[]) || [],
      error: null,
    };
  }

  // Fallback if the table was created without a created_at column
  if (
    ordered.error.message?.toLowerCase().includes('created_at') ||
    ordered.error.code === '42703'
  ) {
    let plainQuery = supabase.from('calls').select('*');
    if (cleanCompany) {
      plainQuery = plainQuery.ilike('company_name', escapeLikePattern(cleanCompany));
    }
    const plain = await plainQuery.limit(500);
    if (!plain.error) {
      const rows = ((plain.data as SupabaseCallRow[]) || []).slice().reverse();
      return { rows, error: null };
    }
    return { rows: [], error: plain.error.message };
  }

  return { rows: [], error: ordered.error.message };
}

export async function insertCallToSupabase(
  row: Omit<SupabaseCallRow, 'id' | 'created_at'>
): Promise<{ row: SupabaseCallRow | null; error: string | null }> {
  const { data, error } = await supabase
    .from('calls')
    .insert([row])
    .select('*')
    .single();

  if (error) {
    // Retry without .select().single() in case RLS allows insert without returning representation
    const insertOnly = await supabase.from('calls').insert([row]);
    if (!insertOnly.error) {
      return { row: row as SupabaseCallRow, error: null };
    }
    return { row: null, error: error.message };
  }

  return { row: (data as SupabaseCallRow) || (row as SupabaseCallRow), error: null };
}

function isMissingAgentDevicesTable(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('agent_devices') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

export async function fetchAgentDevicesFromSupabase(companyNameFilter?: string): Promise<{
  devices: AgentDeviceRecord[];
  needsMigration: boolean;
  error: string | null;
}> {
  const cleanCompany = (companyNameFilter || '').trim();
  let query = supabase.from('agent_devices').select('*');
  if (cleanCompany) {
    query = query.ilike('company_name', escapeLikePattern(cleanCompany));
  }
  const res = await query.order('last_seen_at', { ascending: false }).limit(200);

  if (res.error) {
    if (isMissingAgentDevicesTable(res.error)) {
      return { devices: [], needsMigration: true, error: null };
    }
    return { devices: [], needsMigration: false, error: res.error.message };
  }

  const normalized = ((res.data as AgentDeviceRecord[]) || []).map((row) => ({
    device_id: String(row.device_id || ''),
    company_name: String(row.company_name || ''),
    manager_name: String(row.manager_name || ''),
    status:
      row.status === 'stopped_by_password' || row.status === 'offline_alert'
        ? row.status
        : ('active' as const),
    last_seen_at: String(row.last_seen_at || new Date().toISOString()),
    alert_sent: Boolean(row.alert_sent),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  return { devices: normalized, needsMigration: false, error: null };
}

