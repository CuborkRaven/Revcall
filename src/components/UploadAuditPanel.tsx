import React, { useEffect, useState } from 'react';
import {
  Upload,
  FileAudio,
  MessageSquareText,
  Loader2,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  CURRENCY_SYMBOLS,
  TRANSLATIONS,
} from '../i18n/translations';
import type { AppLanguage, CurrencyCode } from '../types/audit';
import { SAMPLE_CHAT_SNIPPET } from '../constants/mockCalls';

export interface BatchQueueItem {
  id: string;
  file: File;
  status: 'queued' | 'processing' | 'done' | 'error';
  error?: string;
}

interface UploadAuditPanelProps {
  language: AppLanguage;
  defaultAvgCheck: number;
  defaultCurrency: CurrencyCode;
  onBatchAudioSubmit: (payload: {
    files: File[];
    avgCheck: number;
    currency: CurrencyCode;
    onItemProgress: (index: number, status: BatchQueueItem['status'], error?: string) => void;
  }) => Promise<void>;
  onTextSubmit: (payload: {
    transcriptText: string;
    avgCheck: number;
    currency: CurrencyCode;
  }) => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onOpenPromptModal: () => void;
  onOpenChecklistTab: () => void;
  activeChecklistCount: number;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const MAX_BATCH_FILES = 15;

export const UploadAuditPanel: React.FC<UploadAuditPanelProps> = ({
  language,
  defaultAvgCheck,
  defaultCurrency,
  onBatchAudioSubmit,
  onTextSubmit,
  isLoading,
  errorMessage,
  onClearError,
  onOpenPromptModal,
  onOpenChecklistTab,
  activeChecklistCount,
  fileInputRef,
}) => {
  const t = TRANSLATIONS[language].upload;

  const [inputMode, setInputMode] = useState<'audio' | 'text'>('audio');
  const [queueItems, setQueueItems] = useState<BatchQueueItem[]>([]);
  const [batchLimitWarning, setBatchLimitWarning] = useState<string | null>(null);
  const [transcriptText, setTranscriptText] = useState<string>('');
  const [avgCheck, setAvgCheck] = useState<number>(defaultAvgCheck);
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  useEffect(() => {
    setAvgCheck(defaultAvgCheck);
    setCurrency(defaultCurrency);
  }, [defaultAvgCheck, defaultCurrency]);

  const addFilesToQueue = (fileList: FileList | File[]) => {
    onClearError();
    setBatchLimitWarning(null);
    const incoming = Array.from(fileList).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i.test(f.name)
    );
    if (incoming.length === 0) return;

    setQueueItems((prev) => {
      const activePrev = prev.every((item) => item.status === 'done') ? [] : prev;
      const combined = [
        ...activePrev,
        ...incoming.map((file, idx) => ({
          id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
          file,
          status: 'queued' as const,
        })),
      ];
      if (combined.length > MAX_BATCH_FILES) {
        setBatchLimitWarning(t.limitWarn(MAX_BATCH_FILES));
        return combined.slice(0, MAX_BATCH_FILES);
      }
      return combined;
    });

    setInputMode('audio');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeQueueItem = (id: string) => {
    if (isLoading) return;
    setQueueItems((prev) => prev.filter((item) => item.id !== id));
    setBatchLimitWarning(null);
  };

  const clearQueue = () => {
    if (isLoading) return;
    setQueueItems([]);
    setBatchLimitWarning(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFilesToQueue(e.dataTransfer.files);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const effectiveCheck = Math.max(1, avgCheck || defaultAvgCheck || 15000);

    if (inputMode === 'audio') {
      if (queueItems.length === 0) return;
      const filesToRun = queueItems.map((q) => q.file);
      setQueueItems((prev) => prev.map((q) => ({ ...q, status: 'queued', error: undefined })));

      await onBatchAudioSubmit({
        files: filesToRun,
        avgCheck: effectiveCheck,
        currency,
        onItemProgress: (index, status, error) => {
          setQueueItems((prev) =>
            prev.map((item, idx) =>
              idx === index ? { ...item, status, error } : item
            )
          );
        },
      });
    } else {
      await onTextSubmit({
        transcriptText,
        avgCheck: effectiveCheck,
        currency,
      });
    }
  };

  const completedCount = queueItems.filter(
    (q) => q.status === 'done' || q.status === 'error'
  ).length;
  const totalCount = queueItems.length;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const canSubmit =
    !isLoading &&
    ((inputMode === 'audio' && queueItems.length > 0) ||
      (inputMode === 'text' && transcriptText.trim().length >= 15));

  const currencySymbol = CURRENCY_SYMBOLS[currency] || '₽';

  return (
    <section id="audit-upload" aria-label={t.title}>
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">
              {t.title}
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              {t.subtitle}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Input format"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'audio'}
              onClick={() => {
                setInputMode('audio');
                onClearError();
              }}
              className={`flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                inputMode === 'audio'
                  ? 'bg-indigo-500 text-white shadow-[0_0_16px_rgba(99,102,241,0.35)]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.tabAudio}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'text'}
              onClick={() => {
                setInputMode('text');
                onClearError();
              }}
              className={`flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                inputMode === 'text'
                  ? 'bg-indigo-500 text-white shadow-[0_0_16px_rgba(99,102,241,0.35)]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.tabText}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 flex flex-col">
            {inputMode === 'audio' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={handleDrop}
                className={`flex min-h-[232px] flex-1 flex-col justify-center rounded-2xl border border-dashed p-5 transition-colors ${
                  isDragging
                    ? 'border-indigo-400 bg-indigo-500/10'
                    : queueItems.length > 0
                    ? 'border-white/15 bg-white/[0.02]'
                    : 'border-white/15 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                  className="sr-only"
                  id="call-audio-input"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      addFilesToQueue(e.target.files);
                    }
                  }}
                />

                {queueItems.length > 0 ? (
                  <div className="w-full space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-200 tabular-nums">
                        {t.queueLabel(queueItems.length, MAX_BATCH_FILES)}
                      </span>
                      <div className="flex items-center gap-3">
                        {!isLoading && queueItems.length < MAX_BATCH_FILES && (
                          <label
                            htmlFor="call-audio-input"
                            className="cursor-pointer text-xs font-medium text-indigo-400 hover:text-indigo-300"
                          >
                            {t.addMore}
                          </label>
                        )}
                        {!isLoading && (
                          <button
                            type="button"
                            onClick={clearQueue}
                            className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          >
                            {t.clearQueue}
                          </button>
                        )}
                      </div>
                    </div>

                    {(isLoading || completedCount > 0) && (
                      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-zinc-300 font-medium">
                            {isLoading
                              ? t.processingQueue(completedCount, totalCount)
                              : t.processedQueue(completedCount, totalCount)}
                          </span>
                          <span className="font-mono-tabular font-semibold text-emerald-400">
                            {progressPercent}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800/90">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-300"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                      {queueItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium text-zinc-200">
                              {item.file.name}
                            </div>
                            {item.error && (
                              <div className="mt-0.5 truncate text-[11px] text-rose-400">
                                {item.error}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                            <span className="font-mono-tabular text-[11px] text-zinc-400">
                              {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                            </span>

                            {item.status === 'processing' && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                            )}
                            {item.status === 'done' && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            )}
                            {item.status === 'error' && (
                              <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                            )}
                            {item.status === 'queued' && (
                              <span className="text-[11px] text-zinc-400">{t.statusQueued}</span>
                            )}

                            {!isLoading && (
                              <button
                                type="button"
                                onClick={() => removeQueueItem(item.id)}
                                aria-label="Remove file"
                                className="rounded p-0.5 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-indigo-300 shadow-[0_0_24px_rgba(99,102,241,0.18)]">
                      <Upload className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-3.5 text-sm font-medium text-zinc-200">
                      {t.dropTitle}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      {t.dropSub}
                    </p>
                    <label
                      htmlFor="call-audio-input"
                      className="mt-4 inline-flex cursor-pointer items-center rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1]"
                    >
                      {t.chooseFiles}
                    </label>
                  </div>
                )}

                {batchLimitWarning && (
                  <p className="mt-3 text-xs text-amber-300">{batchLimitWarning}</p>
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col">
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="transcript-textarea"
                    className="text-xs font-medium text-zinc-300"
                  >
                    {t.textLabel}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setTranscriptText(SAMPLE_CHAT_SNIPPET);
                      onClearError();
                    }}
                    className="text-xs font-medium text-indigo-400 transition-colors hover:text-indigo-300 cursor-pointer"
                  >
                    {t.insertSample}
                  </button>
                </div>
                <textarea
                  id="transcript-textarea"
                  value={transcriptText}
                  onChange={(e) => {
                    setTranscriptText(e.target.value);
                    if (errorMessage) onClearError();
                  }}
                  rows={7}
                  placeholder={t.textPlaceholder}
                  className="min-h-[200px] w-full flex-1 resize-y rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between gap-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="avg-check-input"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    {t.avgCheckLabel} ({currencySymbol})
                  </label>
                  <span className="text-[11px] text-zinc-500">{t.currencyLabel}</span>
                </div>

                <div className="mt-2 flex items-stretch gap-2">
                  <div className="relative flex-1">
                    <input
                      id="avg-check-input"
                      type="number"
                      min={1}
                      step={500}
                      value={avgCheck}
                      onChange={(e) => setAvgCheck(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 pr-9 text-sm text-zinc-100 focus:border-indigo-500/70 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-zinc-400">
                      {currencySymbol}
                    </span>
                  </div>

                  <label htmlFor="avg-check-currency" className="sr-only">
                    {t.currencyLabel}
                  </label>
                  <select
                    id="avg-check-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-semibold text-zinc-100 focus:border-indigo-500/70 focus:outline-none cursor-pointer"
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code} className="bg-zinc-900 text-zinc-100">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                  {t.avgCheckHint}
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!canSubmit}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(99,102,241,0.35)] transition-all hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 disabled:shadow-none cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>
                      {inputMode === 'audio'
                        ? t.submitAudioLoading(completedCount, totalCount)
                        : t.submitTextLoading}
                    </span>
                  </>
                ) : (
                  <span>
                    {inputMode === 'audio' && queueItems.length > 1
                      ? t.submitBatch(queueItems.length)
                      : t.submitIdle}
                  </span>
                )}
              </button>

              <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                <button
                  type="button"
                  onClick={onOpenChecklistTab}
                  className="text-zinc-300 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white cursor-pointer tabular-nums"
                >
                  {t.checklistLink(activeChecklistCount)}
                </button>
                <button
                  type="button"
                  onClick={onOpenPromptModal}
                  className="text-zinc-400 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white cursor-pointer"
                >
                  {t.promptLink}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
};
