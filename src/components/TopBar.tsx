import React from 'react';
import { Building2, LogIn, LogOut, Shield } from 'lucide-react';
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
  const isAuthenticated = Boolean(authSession?.isAuthenticated);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-[#08090B]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectScreen('landing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/60"
        >
          <RevCallLogo language={language} />
        </a>

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
          <button
            type="button"
            onClick={() => {
              onSelectScreen('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white cursor-pointer ${
              activeScreen === 'landing'
                ? 'text-white border-b border-teal-400'
                : 'border-b border-transparent'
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
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white cursor-pointer ${
              isAuthenticated && activeScreen === 'dashboard' && activeTab === 'dashboard'
                ? 'text-white border-b border-teal-400'
                : 'border-b border-transparent'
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
                className="whitespace-nowrap shrink-0 py-1 border-b border-transparent transition-colors hover:text-white cursor-pointer"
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
                className="whitespace-nowrap shrink-0 py-1 border-b border-transparent transition-colors hover:text-white"
              >
                {t.pricing}
              </a>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onSelectTab('shift')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white cursor-pointer ${
                  activeTab === 'shift'
                    ? 'text-white border-b border-teal-400'
                    : 'border-b border-transparent'
                }`}
              >
                <span>{t.shift}</span>
                {isShiftActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-400" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('checklist')}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white cursor-pointer ${
                  activeTab === 'checklist'
                    ? 'text-white border-b border-teal-400'
                    : 'border-b border-transparent'
                }`}
              >
                {t.checklist}
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('settings')}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white cursor-pointer ${
                  activeTab === 'settings'
                    ? 'text-white border-b border-teal-400'
                    : 'border-b border-transparent'
                }`}
              >
                {t.settings}
              </button>
              {authSession?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('companies')}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white cursor-pointer ${
                    activeTab === 'companies'
                      ? 'text-teal-300 border-b border-teal-400'
                      : 'text-zinc-400 border-b border-transparent'
                  }`}
                >
                  {t.companies}
                </button>
              )}
            </>
          )}
        </nav>

        {/* Zone 3: Language switcher + Account + Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Language switcher"
            className="relative inline-flex h-8 w-[108px] shrink-0 items-center rounded-lg border border-zinc-800 bg-[#121418] p-0.5 select-none"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(33.333%-2px)] rounded-md bg-zinc-100 transition-transform duration-200 ease-out will-change-transform ${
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
                language === 'ru' ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`relative z-10 h-full w-1/3 text-center text-[11px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'en' ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('hy')}
              className={`relative z-10 h-full w-1/3 text-center text-[11px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'hy' ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              HY
            </button>
          </div>

          {!isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenLoginModal}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.loginBtn}</span>
            </button>
          ) : (
            <>
              <div className="hidden lg:inline-flex items-center gap-1.5 px-2 text-xs font-medium text-zinc-400">
                {authSession?.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-teal-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Building2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                )}
                <span className="max-w-[130px] truncate text-zinc-200">
                  {authSession?.role === 'admin' ? t.adminAllBadge : authSession?.companyName}
                </span>
              </div>

              {activeScreen === 'landing' ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectScreen('dashboard');
                    onSelectTab('dashboard');
                  }}
                  className="whitespace-nowrap shrink-0 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                >
                  {t.dashboard}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onNewAuditClick}
                  className="whitespace-nowrap shrink-0 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                >
                  {t.newAudit}
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                title={t.logoutBtn}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-zinc-800 bg-[#121418] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-teal-400/45 hover:text-white cursor-pointer"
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
