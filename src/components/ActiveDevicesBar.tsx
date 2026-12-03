import React from 'react';
import { Smartphone, ShieldAlert, Lock, Wifi } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { AgentDeviceRecord, AppLanguage } from '../types/audit';

interface ActiveDevicesBarProps {
  devices: AgentDeviceRecord[];
  language: AppLanguage;
  showCompany?: boolean;
  needsMigration?: boolean;
}

function formatLastSeen(
  iso: string,
  t: (typeof TRANSLATIONS)[AppLanguage]['devices']
): { relative: string; clock: string } {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { relative: '—', clock: '' };
  }
  const diffMs = Math.max(0, Date.now() - parsed.getTime());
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

  const onlineCount = devices.filter((d) => d.status === 'active').length;
  const alertCount = devices.filter((d) => d.status !== 'active').length;

  return (
    <section
      aria-label={t.title}
      className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D5] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] text-[#111111]">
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
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[#15803D]">
              <span className="h-2 w-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
              <span>{t.onlineCount(onlineCount)}</span>
            </span>
            {alertCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#B91C1C]">
                <span className="h-2 w-2 rounded-full bg-[#DC2626]" aria-hidden="true" />
                <span>{t.alertCount(alertCount)}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {needsMigration ? (
        <div className="px-4 py-3.5 text-xs text-[#6B6860] sm:px-5">
          {t.migrationHint}
        </div>
      ) : devices.length === 0 ? (
        <div className="px-4 py-3.5 text-xs text-[#6B6860] sm:px-5">
          {t.emptyText}
        </div>
      ) : (
        <div className="divide-y divide-[#EAE3D5]">
          {devices.map((device) => {
            const { relative, clock } = formatLastSeen(device.last_seen_at, t);
            const isOnline = device.status === 'active';
            const isStopped = device.status === 'stopped_by_password';

            const statusColorClass = isOnline
              ? 'text-[#15803D]'
              : isStopped
              ? 'text-[#B45309]'
              : 'text-[#B91C1C]';

            const dotColorClass = isOnline
              ? 'bg-[#16A34A]'
              : isStopped
              ? 'bg-[#D97706]'
              : 'bg-[#DC2626]';

            const statusLabel = isOnline
              ? t.statusActive
              : isStopped
              ? t.statusStopped
              : t.statusOffline;

            const StatusIcon = isOnline ? Wifi : isStopped ? Lock : ShieldAlert;

            return (
              <div
                key={device.device_id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 hover:bg-[#FAF7F2]/60 transition-colors"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${dotColorClass}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="truncate text-xs font-semibold text-[#111111] sm:text-sm">
                        {device.manager_name.trim() || t.unnamedManager}
                      </span>
                      {showCompany && device.company_name && (
                        <span className="text-[11px] font-medium text-[#6B6860]">
                          · {device.company_name}
                        </span>
                      )}
                      <span
                        title={device.device_id}
                        className="font-mono-tabular text-[11px] text-[#6B6860]"
                      >
                        #{device.device_id.length > 14 ? `${device.device_id.slice(0, 12)}…` : device.device_id}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-5">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusColorClass}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{statusLabel}</span>
                  </span>

                  <div className="font-mono-tabular text-[11px] text-[#6B6860] tabular-nums whitespace-nowrap">
                    {t.lastSeenLabel}:{' '}
                    <span className="font-medium text-[#111111]">{relative}</span>
                    {clock ? ` · ${clock}` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
