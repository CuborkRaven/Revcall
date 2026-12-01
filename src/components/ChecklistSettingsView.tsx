import React, { useState } from 'react';
import { Plus, Trash2, RotateCcw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { TRANSLATIONS, localizeRule } from '../i18n/translations';
import type { AppLanguage, ChecklistRule } from '../types/audit';

interface ChecklistSettingsViewProps {
  rules: ChecklistRule[];
  language: AppLanguage;
  onAddRule: (rule: Omit<ChecklistRule, 'id'>) => void;
  onToggleRule: (id: string) => void;
  onToggleCritical: (id: string) => void;
  onUpdateRuleText: (id: string, title: string, description: string) => void;
  onDeleteRule: (id: string) => void;
  onResetDefaults: () => void;
}

const PRESET_TEMPLATES: Record<
  AppLanguage,
  Array<{ title: string; description: string; isCritical: boolean }>
> = {
  ru: [
    {
      title: 'Обязательно предлагать бесплатную диагностику',
      description: 'Переводить клиента с вопросом «сколько стоит» на бесплатный первичный осмотр.',
      isCritical: true,
    },
    {
      title: 'Называть своё имя в приветствии',
      description: 'Приветствовать клиента, называть сервис и своё имя для формирования доверия.',
      isCritical: false,
    },
    {
      title: 'Предлагать два времени на выбор («вилка» слотов)',
      description: 'Фиксировать запись выбором: «удобнее завтра в 11:00 или послезавтра в 16:00?».',
      isCritical: true,
    },
    {
      title: 'Озвучивать гарантию и квалификацию мастеров',
      description: 'Аргументировать цену за счёт гарантии на работы, запчасти или материалы.',
      isCritical: false,
    },
  ],
  en: [
    {
      title: 'Always offer a complimentary diagnostic or inspection',
      description: 'Convert price-shopping callers by inviting them to a free initial check.',
      isCritical: true,
    },
    {
      title: 'Introduce yourself by name in the greeting',
      description: 'Greet warmly, state the company name and your own name in the first 5 seconds.',
      isCritical: false,
    },
    {
      title: 'Offer two specific appointment slots to choose from',
      description: 'Lock bookings with choice framing: e.g. "tomorrow at 11:00 AM or Thursday at 4:00 PM?".',
      isCritical: true,
    },
    {
      title: 'Highlight service warranty and specialist expertise',
      description: 'Justify price with explicit warranty coverage and certified technician credentials.',
      isCritical: false,
    },
  ],
  hy: [
    {
      title: 'Անպայման առաջարկել անվճար ախտորոշում կամ ստուգում',
      description: '«Ինչքա՞ն արժե» հարցնող հաճախորդին ուղղորդել անվճար նախնական ստուգման։',
      isCritical: true,
    },
    {
      title: 'Նշել սեփական անունը ողջույնի ժամանակ',
      description: 'Ողջունել հաճախորդին, նշել ընկերության և սեփական անունը վստահություն ձևավորելու համար։',
      isCritical: false,
    },
    {
      title: 'Առաջարկել ընտրության երկու հստակ ժամ',
      description: 'Ֆիքսել գրանցումը ընտրությամբ՝ «հարմար է վաղը ժամը 11:00-ին, թե՞ մյուս օրը ժամը 16:00-ին»։',
      isCritical: true,
    },
    {
      title: 'Նշել երաշխիքի և մասնագետների որակավորման մասին',
      description: 'Հիմնավորել գինը աշխատանքների, պահեստամասերի կամ նյութերի երաշխիքով։',
      isCritical: false,
    },
  ],
};

export const ChecklistSettingsView: React.FC<ChecklistSettingsViewProps> = ({
  rules,
  language,
  onAddRule,
  onToggleRule,
  onToggleCritical,
  onUpdateRuleText,
  onDeleteRule,
  onResetDefaults,
}) => {
  const t = TRANSLATIONS[language].checklist;

  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newIsCritical, setNewIsCritical] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const activeCount = rules.filter((r) => r.enabled).length;
  const criticalCount = rules.filter((r) => r.enabled && r.isCritical).length;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) return;
    onAddRule({
      title: cleanTitle,
      description: newDescription.trim(),
      enabled: true,
      isCritical: newIsCritical,
    });
    setNewTitle('');
    setNewDescription('');
  };

  const startEdit = (rule: ChecklistRule) => {
    setEditingId(rule.id);
    setEditTitle(rule.title);
    setEditDescription(rule.description);
  };

  const saveEdit = (id: string) => {
    if (editTitle.trim()) {
      onUpdateRuleText(id, editTitle.trim(), editDescription.trim());
    }
    setEditingId(null);
  };

  return (
    <section aria-label={t.title} className="space-y-6">
      <div className="rounded-2xl border border-[#E2DCD0] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 border-b border-[#E2DCD0] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[#111111]">
              {t.title}
            </h2>
            <p className="mt-1 text-xs text-[#6B6860]">
              {t.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-xs text-[#6B6860] tabular-nums">
              {t.activeLabel}: <span className="font-mono-tabular font-bold text-[#111111]">{activeCount}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              {t.criticalLabel}: <span className="font-mono-tabular font-bold text-[#B91C1C]">{criticalCount}</span>
            </div>
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.resetBtn}</span>
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleCreate}
              className="rounded-2xl border border-[#E2DCD0] bg-[#FAF7F2] p-5 space-y-4"
            >
              <h3 className="text-sm font-bold text-[#111111]">
                {t.addFormTitle}
              </h3>

              <div>
                <label
                  htmlFor="new-rule-title"
                  className="block text-xs font-semibold text-[#111111]"
                >
                  {t.ruleTitleLabel}
                </label>
                <input
                  id="new-rule-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={t.ruleTitlePlaceholder}
                  className="mt-1.5 w-full rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-rule-desc"
                  className="block text-xs font-semibold text-[#111111]"
                >
                  {t.ruleDescLabel}
                </label>
                <textarea
                  id="new-rule-desc"
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder={t.ruleDescPlaceholder}
                  className="mt-1.5 w-full resize-none rounded-xl border border-[#E2DCD0] bg-[#FFFFFF] p-3 text-xs leading-relaxed text-[#111111] placeholder:text-[#6B6860]/60 focus:border-[#111111] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#111111] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newIsCritical}
                  onChange={(e) => setNewIsCritical(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E2DCD0] accent-[#111111]"
                />
                <span>{t.criticalCheckbox}</span>
              </label>

              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#262626] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t.addBtn}</span>
              </button>
            </form>

            <div>
              <div className="text-xs font-semibold text-[#6B6860]">
                {t.presetsLabel}
              </div>
              <div className="mt-2.5 space-y-2">
                {PRESET_TEMPLATES[language].map((tpl, i) => {
                  const alreadyExists = rules.some(
                    (r) => localizeRule(r, language).title.toLowerCase() === tpl.title.toLowerCase()
                  );
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={alreadyExists}
                      onClick={() =>
                        onAddRule({
                          title: tpl.title,
                          description: tpl.description,
                          enabled: true,
                          isCritical: tpl.isCritical,
                        })
                      }
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3.5 py-2.5 text-left text-xs text-[#111111] transition-colors hover:border-[#111111] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                    >
                      <span className="truncate font-medium">{tpl.title}</span>
                      <span className="shrink-0 font-semibold text-[#111111]">
                        {alreadyExists ? t.addedLabel : t.addLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {rules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E2DCD0] bg-[#FAF7F2] p-10 text-center">
                <p className="text-sm font-semibold text-[#111111]">
                  {t.emptyTitle}
                </p>
                <p className="mt-1 text-xs text-[#6B6860]">
                  {t.emptySub}
                </p>
              </div>
            ) : (
              rules.map((rawRule, index) => {
                const rule = localizeRule(rawRule, language);
                const isEditing = editingId === rule.id;
                return (
                  <div
                    key={rule.id}
                    className={`rounded-2xl border p-4 transition-colors ${
                      rule.enabled
                        ? 'border-[#E2DCD0] bg-[#FFFFFF]'
                        : 'border-[#E2DCD0]/60 bg-[#FAF7F2] opacity-60'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full resize-none rounded-xl border border-[#E2DCD0] bg-[#FAF7F2] p-3 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-xl px-3 py-1.5 text-xs font-medium text-[#6B6860] hover:text-[#111111] cursor-pointer"
                          >
                            {t.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEdit(rule.id)}
                            className="rounded-xl bg-[#111111] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#262626] cursor-pointer"
                          >
                            {t.save}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => onToggleRule(rule.id)}
                            aria-label="Toggle rule"
                            className={`mt-0.5 shrink-0 transition-colors cursor-pointer ${
                              rule.enabled ? 'text-[#15803D]' : 'text-[#6B6860]/50'
                            }`}
                          >
                            <CheckCircle2 className="h-5 w-5" />
                          </button>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#111111]">
                              <span className="font-mono-tabular text-xs text-[#6B6860]">
                                {String(index + 1).padStart(2, '0')}.
                              </span>
                              <span>{rule.title}</span>
                            </div>
                            {rule.description && (
                              <p className="mt-1 text-xs leading-relaxed text-[#6B6860]">
                                {rule.description}
                              </p>
                            )}
                            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                              <button
                                type="button"
                                onClick={() => onToggleCritical(rule.id)}
                                className={`inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                  rule.isCritical
                                    ? 'text-[#B91C1C] font-semibold'
                                    : 'text-[#6B6860] hover:text-[#111111]'
                                }`}
                              >
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {rule.isCritical ? t.criticalBadge : t.normalBadge}
                                </span>
                              </button>
                              <span className="text-[#E2DCD0]" aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => startEdit(rule)}
                                className="font-medium text-[#6B6860] transition-colors hover:text-[#111111] cursor-pointer"
                              >
                                {t.edit}
                              </button>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteRule(rule.id)}
                          aria-label="Delete rule"
                          className="shrink-0 rounded-xl p-1.5 text-[#6B6860] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
