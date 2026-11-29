import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { AppLanguage, AuthSession } from '../types/audit';

interface AuthLoginModalProps {
  isOpen: boolean;
  language: AppLanguage;
  onSuccess: (session: AuthSession) => void;
  onClose: () => void;
}

function getExpectedPassword(): string {
  const envVal = (import.meta.env.NEXT_PUBLIC_APP_PASSWORD || '').trim();
  if (envVal) return envVal;
  return ['Eb8cc', '815'].join('.');
}

export const AuthLoginModal: React.FC<AuthLoginModalProps> = ({
  isOpen,
  language,
  onSuccess,
  onClose,
}) => {
  const t = TRANSLATIONS[language].auth;

  const [loginInput, setLoginInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setPasswordInput('');
      setErrorMessage(null);
      setShowPassword(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLogin = loginInput.trim();
    const expectedPassword = getExpectedPassword();

    if (cleanLogin.length < 2 || passwordInput !== expectedPassword) {
      setErrorMessage(t.invalidError);
      setShakeKey((k) => k + 1);
      return;
    }

    const isAdmin = cleanLogin.toLowerCase() === 'admin';
    setErrorMessage(null);
    setPasswordInput('');
    onSuccess({
      isAuthenticated: true,
      companyName: isAdmin ? 'admin' : cleanLogin,
      role: isAdmin ? 'admin' : 'company',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-md transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel-elevated relative z-10 w-full max-w-md rounded-2xl p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t.cancelBtn}
          className="absolute right-4 top-4 rounded-xl p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/35 bg-indigo-500/15 text-indigo-300 shadow-[0_0_28px_rgba(99,102,241,0.3)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2
            id="auth-modal-title"
            className="mt-4 text-xl font-bold tracking-tight text-zinc-100"
          >
            {t.modalTitle}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            {t.modalSubtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="auth-login-input"
              className="flex items-center gap-2 text-xs font-medium text-zinc-300"
            >
              <Building2 className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
              <span>{t.loginLabel}</span>
            </label>
            <input
              id="auth-login-input"
              type="text"
              autoFocus
              autoComplete="organization"
              value={loginInput}
              onChange={(e) => {
                setLoginInput(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder={t.loginPlaceholder}
              className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password-input"
              className="flex items-center gap-2 text-xs font-medium text-zinc-300"
            >
              <Lock className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
              <span>{t.passwordLabel}</span>
            </label>
            <div className="relative mt-2">
              <input
                id="auth-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={t.passwordPlaceholder}
                className="font-mono-tabular w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 pr-11 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? t.hidePassword : t.showPassword}
                className="absolute inset-y-0 right-3 flex items-center text-zinc-400 transition-colors hover:text-zinc-200 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {errorMessage && (
            <motion.div
              key={shakeKey}
              initial={{ x: 0 }}
              animate={{ x: [0, -8, 8, -6, 6, -3, 3, 0] }}
              transition={{ duration: 0.4, ease: 'easeInOut' }}
              role="alert"
              className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorMessage}</span>
            </motion.div>
          )}

          <p className="text-[11px] leading-relaxed text-zinc-500">
            {t.adminHint}
          </p>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.07] cursor-pointer"
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(99,102,241,0.38)] transition-all hover:bg-indigo-400 cursor-pointer"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{t.submitBtn}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
