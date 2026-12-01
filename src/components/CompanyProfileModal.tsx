import React, { useEffect, useState } from 'react';
import { X, Building2 } from 'lucide-react';
import { CURRENCY_OPTIONS, TRANSLATIONS } from '../i18n/translations';
import type { AppLanguage, CurrencyCode } from '../types/audit';

interface CompanyProfileModalProps {
  isOpen: boolean;
  language: AppLanguage;
  onCreate: (name: string, avgCheck: number, currency: CurrencyCode) => void;
  onClose: () => void;
}

export const CompanyProfileModal: React.FC<CompanyProfileModalProps> = ({
  isOpen,
  language,
  onCreate,
  onClose,
}) => {
  const t = TRANSLATIONS[language].companyModal;
  const [name, setName] = useState('');
  const [avgCheck, setAvgCheck] = useState(15000);
  const [currency, setCurrency] = useState<CurrencyCode>('RUB');

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setAvgCheck(15000);
    setCurrency('RUB');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    onCreate(clean, Math.max(1, avgCheck || 15000), currency);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/40 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="company-modal-title"
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[#E2DCD0] bg-[#FFFFFF]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2DCD0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-[#111111]" aria-hidden="true" />
            <h3 id="company-modal-title" className="text-base font-semibold text-[#111111]">
              {t.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-[#6B6860] hover:bg-[#FAF7F2] hover:text-[#111111] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label htmlFor="company-name" className="block text-xs font-medium text-[#111111]">
              {t.nameLabel}
            </label>
            <input
              id="company-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.namePlaceholder}
              className="mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#6B6860]/70 focus:border-[#111111] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="company-avg-check" className="block text-xs font-medium text-[#111111]">
                {t.checkLabel}
              </label>
              <input
                id="company-avg-check"
                type="number"
                min={1}
                step={500}
                value={avgCheck}
                onChange={(e) => setAvgCheck(Number(e.target.value))}
                className="font-mono-tabular mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="company-currency" className="block text-xs font-medium text-[#111111]">
                {t.currencyLabel}
              </label>
              <select
                id="company-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-2.5 py-2.5 text-xs font-semibold text-[#111111] focus:border-[#111111] focus:outline-none cursor-pointer"
              >
                {CURRENCY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code} className="bg-white text-[#111111]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-[#6B6860] hover:text-[#111111] cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-50 cursor-pointer"
            >
              {t.create}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
