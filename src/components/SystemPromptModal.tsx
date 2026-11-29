import React, { useEffect, useState } from 'react';
import { X, RotateCcw } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { DEFAULT_SYSTEM_PROMPT } from '../constants/mockCalls';
import type { AppLanguage } from '../types/audit';

interface SystemPromptModalProps {
  isOpen: boolean;
  language: AppLanguage;
  systemPrompt: string;
  onSave: (nextPrompt: string) => void;
  onClose: () => void;
}

export const SystemPromptModal: React.FC<SystemPromptModalProps> = ({
  isOpen,
  language,
  systemPrompt,
  onSave,
  onClose,
}) => {
  const t = TRANSLATIONS[language].promptModal;
  const [draft, setDraft] = useState(systemPrompt);

  useEffect(() => {
    setDraft(systemPrompt);
  }, [systemPrompt, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-modal-title"
    >
      <div
        className="glass-panel-elevated flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h3 id="prompt-modal-title" className="text-base font-semibold text-zinc-100">
              {t.title}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              {t.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={14}
            className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-relaxed text-zinc-200 focus:border-indigo-500/60 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
          />
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-6 py-4">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_SYSTEM_PROMPT)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.reset}</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-100 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft.trim() || DEFAULT_SYSTEM_PROMPT);
                onClose();
              }}
              className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
