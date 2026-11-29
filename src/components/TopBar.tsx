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
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/85 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-6 py-3.5 lg:px-8">
        <div className="flex items-center gap-6 min-w-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onSelectScreen('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RevCallLogo language={language} />
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
            <button
              type="button"
              onClick={() => {
                onSelectScreen('landing');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer ${
                activeScreen === 'landing' ? 'text-zinc-100' : ''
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
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer ${
                isAuthenticated && activeScreen === 'dashboard' && activeTab === 'dashboard'
                  ? 'text-zinc-100'
                  : ''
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
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer"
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
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100"
                >
                  {t.pricing}
                </a>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelectTab('shift')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer ${
                    activeTab === 'shift' ? 'text-zinc-100' : ''
                  }`}
                >
                  {t.shift}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('checklist')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer ${
                    activeTab === 'checklist' ? 'text-zinc-100' : ''
                  }`}
                >
                  {t.checklist}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('settings')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer ${
                    activeTab === 'settings' ? 'text-zinc-100' : ''
                  }`}
                >
                  {t.settings}
                </button>
                {authSession?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => onSelectTab('companies')}
                    className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-100 cursor-pointer ${
                      activeTab === 'companies' ? 'text-emerald-300' : 'text-emerald-400/80'
                    }`}
                  >
                    {t.companies}
                  </button>
                )}
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {isAuthenticated && isShiftActive && (
            <button
              type="button"
              onClick={() => {
                onSelectScreen('dashboard');
                onSelectTab('shift');
              }}
              className="hidden lg:inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 cursor-pointer"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>{t.shiftActiveBadge}</span>
            </button>
          )}

          {/* Static-dimension GPU-transform RU / EN / HY Switcher (zero layout shift) */}
          <div
            role="group"
            aria-label="Language switcher"
            className="relative inline-flex h-9 w-32 shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-1 select-none"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(33.333%-3px)] rounded-full bg-indigo-500 shadow-[0_0_14px_rgba(99,102,241,0.45)] transition-transform duration-200 ease-out will-change-transform ${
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
              className={`relative z-10 h-full w-1/3 text-center text-xs font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'ru' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`relative z-10 h-full w-1/3 text-center text-xs font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'en' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('hy')}
              className={`relative z-10 h-full w-1/3 text-center text-xs font-semibold tracking-wide transition-colors duration-150 cursor-pointer ${
                language === 'hy' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              HY
            </button>
          </div>

          {!isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenLoginModal}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-colors hover:bg-indigo-400 cursor-pointer sm:text-sm"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.loginBtn}</span>
            </button>
          ) : (
            <>
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200">
                {authSession?.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Building2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                )}
                <span className="max-w-[140px] truncate">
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
                  className="whitespace-nowrap shrink-0 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-colors hover:bg-indigo-400 cursor-pointer sm:text-sm"
                >
                  {t.dashboard}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onNewAuditClick}
                  className="whitespace-nowrap shrink-0 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-colors hover:bg-indigo-400 cursor-pointer sm:text-sm"
                >
                  {t.newAudit}
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                title={t.logoutBtn}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 cursor-pointer"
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
