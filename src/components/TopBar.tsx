import React from 'react';
import { Building2, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { RevCallLogo } from './RevCallLogo';
import { TRANSLATIONS } from '../i18n/translations';
import type {
  AppLanguage,
  AppScreen,
  AuthSession,
  WorkspaceTab,
} from '../types/audit';

interface TopBarProps {
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  activeScreen: AppScreen;
  activeTab: WorkspaceTab;
  isShiftActive: boolean;
  authSession: AuthSession | null;
  onSelectScreen: (screen: AppScreen) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onNewAuditClick: () => void;
  onOpenLoginModal: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  language,
  onChangeLanguage,
  activeScreen,
  activeTab,
  isShiftActive,
  authSession,
  onSelectScreen,
  onSelectTab,
  onNewAuditClick,
  onOpenLoginModal,
  onLogout,
}) => {
  const t = TRANSLATIONS[language].nav;
  const td = TRANSLATIONS[language].dashboard;
  const isAuthenticated = Boolean(authSession?.isAuthenticated);
  const isSuperAdmin = authSession?.role === 'superadmin';

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2DCD0] bg-[#FFFFFF]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-6 py-3 lg:px-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectScreen(isAuthenticated ? 'dashboard' : 'landing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40"
        >
          <RevCallLogo language={language} />
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6B6860]">
          <button
            type="button"
            onClick={() => {
              onSelectScreen('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors hover:text-[#111111] cursor-pointer ${
              activeScreen === 'landing'
                ? 'border-[#111111] text-[#111111] font-semibold'
                : 'border-transparent'
            }`}
          >
            {t.landing}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isAuthenticated) {
                onOpenLoginModal();
                return;
              }
              onSelectScreen('dashboard');
              onSelectTab('dashboard');
            }}
            className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors hover:text-[#111111] cursor-pointer ${
              isAuthenticated && activeScreen === 'dashboard' && activeTab === 'dashboard'
                ? 'border-[#111111] text-[#111111] font-semibold'
                : 'border-transparent'
            }`}
          >
            {t.dashboard}
          </button>

          {activeScreen === 'landing' || !isAuthenticated ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    onOpenLoginModal();
                    return;
                  }
                  document
                    .getElementById('roi-calculator')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="whitespace-nowrap shrink-0 py-1.5 border-b-2 border-transparent transition-colors hover:text-[#111111] cursor-pointer"
              >
                {t.calculator}
              </button>
              <a
                href="#pricing"
                onClick={(e) => {
                  if (!isAuthenticated) {
                    e.preventDefault();
                    onOpenLoginModal();
                  }
                }}
                className="whitespace-nowrap shrink-0 py-1.5 border-b-2 border-transparent transition-colors hover:text-[#111111]"
              >
                {t.pricing}
              </a>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  onSelectScreen('dashboard');
                  onSelectTab('shift');
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors hover:text-[#111111] cursor-pointer ${
                  activeScreen === 'dashboard' && activeTab === 'shift'
                    ? 'border-[#111111] text-[#111111] font-semibold'
                    : 'border-transparent'
                }`}
              >
                <span>{t.shift}</span>
                {isShiftActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectScreen('dashboard');
                  onSelectTab('checklist');
                }}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors hover:text-[#111111] cursor-pointer ${
                  activeScreen === 'dashboard' && activeTab === 'checklist'
                    ? 'border-[#111111] text-[#111111] font-semibold'
                    : 'border-transparent'
                }`}
              >
                {t.checklist}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectScreen('dashboard');
                  onSelectTab('settings');
                }}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors hover:text-[#111111] cursor-pointer ${
                  activeScreen === 'dashboard' && activeTab === 'settings'
                    ? 'border-[#111111] text-[#111111] font-semibold'
                    : 'border-transparent'
                }`}
              >
                {t.settings}
              </button>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectScreen('dashboard');
                    onSelectTab('companies');
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors hover:text-[#111111] cursor-pointer ${
                    activeScreen === 'dashboard' && activeTab === 'companies'
                      ? 'border-[#111111] text-[#111111] font-semibold'
                      : 'border-transparent text-[#111111]/75'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.companies}</span>
                </button>
              )}
            </>
          )}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Language switcher"
            className="relative inline-flex h-8 w-[108px] shrink-0 items-center rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] p-0.5 select-none"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(33.333%-2px)] rounded-lg bg-[#111111] transition-transform duration-200 ease-out will-change-transform ${
                language === 'en'
                  ? 'translate-x-full'
                  : language === 'hy'
                  ? 'translate-x-[200%]'
                  : 'translate-x-0'
              }`}
            />
            <button
              type="button"
              onClick={() => onChangeLanguage('ru')}
              className={`relative z-10 h-full w-1/3 text-center text-[11px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'ru' ? 'text-white' : 'text-[#6B6860] hover:text-[#111111]'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`relative z-10 h-full w-1/3 text-center text-[11px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'en' ? 'text-white' : 'text-[#6B6860] hover:text-[#111111]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('hy')}
              className={`relative z-10 h-full w-1/3 text-center text-[11px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'hy' ? 'text-white' : 'text-[#6B6860] hover:text-[#111111]'
              }`}
            >
              HY
            </button>
          </div>

          {!isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenLoginModal}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.loginBtn}</span>
            </button>
          ) : (
            <>
              <div className="hidden lg:inline-flex items-center gap-2 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-1.5 text-xs">
                {isSuperAdmin ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#111111] shrink-0" aria-hidden="true" />
                ) : (
                  <Building2 className="h-3.5 w-3.5 text-[#6B6860] shrink-0" aria-hidden="true" />
                )}
                <span className="max-w-[130px] truncate font-semibold text-[#111111]">
                  {isSuperAdmin ? t.adminAllBadge : authSession?.companyName}
                </span>
                {!isSuperAdmin && typeof authSession?.callsLimit === 'number' && (
                  <span className="font-mono-tabular border-l border-[#E2DCD0] pl-2 text-[11px] text-[#6B6860]">
                    {td.quotaUsageLabel(Number(authSession.callsUsed || 0), authSession.callsLimit)}
                  </span>
                )}
              </div>

              {activeScreen === 'landing' ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectScreen('dashboard');
                    onSelectTab('dashboard');
                  }}
                  className="whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
                >
                  {t.dashboard}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onNewAuditClick}
                  className="whitespace-nowrap shrink-0 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] cursor-pointer"
                >
                  {t.newAudit}
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                title={t.logoutBtn}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#6B6860] transition-colors hover:border-[#111111]/40 hover:text-[#111111] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.logoutBtn}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
