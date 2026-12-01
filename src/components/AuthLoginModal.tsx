import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { safeFetchJson } from '../lib/safeFetchJson';
import type { AppLanguage, AuthSession } from '../types/audit';

interface AuthLoginModalProps {
  isOpen: boolean;
  language: AppLanguage;
  onSuccess: (session: AuthSession) => void;
  onClose: () => void;
}

interface LoginResponsePayload {
  success?: boolean;
  token?: string;
  error?: string;
  session?: {
    isAuthenticated: boolean;
    companyName: string;
    role: 'superadmin' | 'company';
    apiKey?: string;
    callsLimit?: number;
    callsUsed?: number;
    telegramChatId?: string;
  };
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
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setPasswordInput('');
      setErrorMessage(null);
      setShowPassword(false);
      setIsSubmitting(false);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLogin = loginInput.trim();
    if (cleanLogin.length < 2 || !passwordInput) {
      setErrorMessage(t.invalidError);
      setShakeKey((k) => k + 1);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const { data } = await safeFetchJson<LoginResponsePayload>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_name: cleanLogin,
          password: passwordInput,
        }),
      });

      if (!data.success || !data.session?.isAuthenticated) {
        setErrorMessage(data.error || t.invalidError);
        setShakeKey((k) => k + 1);
        return;
      }

      setPasswordInput('');
      onSuccess({
        isAuthenticated: true,
        companyName: data.session.companyName,
        role: data.session.role === 'superadmin' ? 'superadmin' : 'company',
        apiKey: data.session.apiKey,
        callsLimit: data.session.callsLimit,
        callsUsed: data.session.callsUsed,
        telegramChatId: data.session.telegramChatId,
        authToken: data.token,
      });
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error && err.message ? err.message : t.invalidError);
      setShakeKey((k) => k + 1);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#111111]/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF] p-7 sm:p-8"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t.cancelBtn}
          className="absolute right-5 top-5 rounded-xl p-2 text-[#6B6860] transition-colors hover:bg-[#FAF7F2] hover:text-[#111111] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-[#E2DCD0] bg-[#0A0E14]">
              <img
                src="/logo.png"
                alt="RevCall"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <span className="text-xl font-bold tracking-tight text-[#111111]">RevCall</span>
          </div>

          <h2
            id="auth-modal-title"
            className="mt-5 text-xl font-bold tracking-tight text-[#111111]"
          >
            {t.modalTitle}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6B6860]">
            {t.modalSubtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="auth-login-input"
              className="flex items-center gap-2 text-xs font-semibold text-[#111111]"
            >
              <Building2 className="h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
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
              className="mt-2 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-4 py-3 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password-input"
              className="flex items-center gap-2 text-xs font-semibold text-[#111111]"
            >
              <Lock className="h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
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
                className="font-mono-tabular w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-4 py-3 pr-11 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? t.hidePassword : t.showPassword}
                className="absolute inset-y-0 right-3.5 flex items-center text-[#6B6860] transition-colors hover:text-[#111111] cursor-pointer"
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
              className="flex items-center gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C]" aria-hidden="true" />
              <span>{errorMessage}</span>
            </motion.div>
          )}

          <p className="text-[11px] leading-relaxed text-[#6B6860]">
            {t.adminHint}
          </p>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-4 py-3 text-xs font-semibold text-[#6B6860] transition-colors hover:border-[#111111]/40 hover:text-[#111111] cursor-pointer"
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t.submittingBtn}</span>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>{t.submitBtn}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
