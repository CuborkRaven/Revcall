import React, { useEffect, useState } from 'react';
import { Smartphone, ShieldAlert, Lock, Clock } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { AgentDeviceRecord, AppLanguage } from '../types/audit';

interface ActiveDevicesBarProps {
  devices: AgentDeviceRecord[];
  language: AppLanguage;
  showCompany?: boolean;
  needsMigration?: boolean;
}

const OFFLINE_TIMEOUT_MS = 20 * 60 * 1000;

type EffectiveSessionState = 'online' | 'stopped_by_password' | 'offline_alert';

function getEffectiveSessionState(
  device: AgentDeviceRecord,
  nowMs: number
): EffectiveSessionState {
  if (device.status === 'stopped_by_password') {
    return 'stopped_by_password';
  }
  const parsedMs = Date.parse(device.last_seen_at);
  const isStale =
    !Number.isNaN(parsedMs) && nowMs - parsedMs >= OFFLINE_TIMEOUT_MS;
  if (device.status === 'offline_alert' || isStale) {
    return 'offline_alert';
  }
  return 'online';
}

function formatLastSeen(
  iso: string,
  nowMs: number,
  t: (typeof TRANSLATIONS)[AppLanguage]['devices']
): { relative: string; clock: string } {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { relative: '—', clock: '' };
  }
  const diffMs = Math.max(0, nowMs - parsed.getTime());
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  let relative: string;
  if (diffMins < 1) {
    relative = t.justNow;
  } else if (diffMins < 60) {
    relative = t.minsAgo(diffMins);
  } else if (diffHours < 24) {
    relative = t.hoursAgo(diffHours);
  } else {
    relative = t.daysAgo(diffDays);
  }

  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  return { relative, clock: `${hh}:${mm}` };
}

export const ActiveDevicesBar: React.FC<ActiveDevicesBarProps> = ({
  devices,
  language,
  showCompany = false,
  needsMigration = false,
}) => {
  const t = TRANSLATIONS[language].devices;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const evaluated = devices.map((device) => ({
    device,
    effectiveState: getEffectiveSessionState(device, nowMs),
  }));

  const onlineCount = evaluated.filter(
    (item) => item.effectiveState === 'online'
  ).length;
  const stoppedCount = evaluated.filter(
    (item) => item.effectiveState === 'stopped_by_password'
  ).length;
  const offlineCount = evaluated.filter(
    (item) => item.effectiveState === 'offline_alert'
  ).length;

  return (
    <section
      aria-label={t.title}
      className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D5] px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#111111] sm:text-sm">
              {t.title}
            </h2>
            <p className="text-[11px] text-[#6B6860]">{t.subtitle}</p>
          </div>
        </div>

        {!needsMigration && devices.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1 text-[#15803D]">
              <span className="h-2 w-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
              <span>{t.onlineCount(onlineCount)}</span>
            </span>
            {stoppedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-2.5 py-1 text-[#C2410C]">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>{t.stoppedCount(stoppedCount)}</span>
              </span>
            )}
            {offlineCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-2.5 py-1 text-[#991B1B]">
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                <span>{t.alertCount(offlineCount)}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {needsMigration ? (
        <div className="px-4 py-4 text-xs text-[#6B6860] sm:px-5">
          {t.migrationHint}
        </div>
      ) : devices.length === 0 ? (
        <div className="px-4 py-4 text-xs text-[#6B6860] sm:px-5">
          {t.emptyText}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-3">
          {evaluated.map(({ device, effectiveState }) => {
            const { relative, clock } = formatLastSeen(
              device.last_seen_at,
              nowMs,
              t
            );
            const isOnline = effectiveState === 'online';
            const isStopped = effectiveState === 'stopped_by_password';

            const cardBorderClass = isOnline
              ? 'border-[#E2DCD0] bg-[#FAF7F2]/60'
              : isStopped
              ? 'border-[#FDBA74] bg-[#FFF7ED]'
              : 'border-[#FCA5A5] bg-[#FEF2F2]';

            const badgeClass = isOnline
              ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
              : isStopped
              ? 'border-[#FDBA74] bg-[#FFEDD5] text-[#C2410C]'
              : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]';

            const statusLabel = isOnline
              ? t.statusActive
              : isStopped
              ? t.statusStopped
              : t.statusOffline;

            const timePrefix = isOnline
              ? t.lastSeenLabel
              : isStopped
              ? t.disconnectedLabel
              : t.lastSignalLabel;

            return (
              <article
                key={device.device_id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${cardBorderClass}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-[#111111]">
                        {device.manager_name.trim() || t.unnamedManager}
                      </span>
                      {showCompany && device.company_name && (
                        <span className="rounded-lg border border-[#E2DCD0] bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B6860]">
                          {device.company_name}
                        </span>
                      )}
                    </div>
                    <p
                      title={device.device_id}
                      className="mt-0.5 truncate font-mono-tabular text-[11px] font-medium text-[#6B6860]"
                    >
                      {device.device_id}
                    </p>
                  </div>

                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E2DCD0] bg-[#FFFFFF] text-[#111111]">
                    <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div
                    className={`inline-flex w-fit max-w-full items-center gap-2 rounded-xl border px-2.5 py-1 text-[11px] font-semibold ${badgeClass}`}
                  >
                    {isOnline ? (
                      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#16A34A] opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-[#16A34A]" />
                      </span>
                    ) : isStopped ? (
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{statusLabel}</span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#6B6860] tabular-nums">
                    <Clock className="h-3 w-3 shrink-0 text-[#6B6860]" aria-hidden="true" />
                    <span>{timePrefix}:</span>
                    <span className="font-semibold text-[#111111]">{relative}</span>
                    {clock && <span className="text-[#6B6860]">({clock})</span>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
