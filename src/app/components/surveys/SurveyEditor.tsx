import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Eye, Loader2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { tr, useT } from '@/lib/preferences';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { PROGRAMS } from '@/lib/programs';
import { confirmDialog } from '../ConfirmDialog';
import {
  Answers,
  QUESTION_TYPES,
  QuestionType,
  Survey,
  SurveyDefinition,
  SurveyQuestion,
  SurveySection,
  newId,
  newQuestion,
  optionsOf,
  surveyProblems,
} from '@/lib/surveys';
import { SurveyForm } from './SurveyForm';

const field = 'w-full px-3 py-2 bg-input-background border border-border rounded-lg text-sm focus:outline-none focus:border-primary';
const small = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted disabled:opacity-40';
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

/** Edits a survey: its settings, sections and questions, with a live preview. */
export function SurveyEditor({
  survey,
  scope,
  responseCount,
  onClose,
}: {
  survey: Survey;
  /** A program chair's own program (fixed audience); null for Alumni Affairs */
  scope: string | null;
  responseCount: number;
  onClose: (saved: boolean) => void;
}) {
  const t = useT();
  const [s, setS] = useState<Survey>(survey);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewAnswers, setPreviewAnswers] = useState<Answers>({});
  const [dirty, setDirty] = useState(false);
  const [yearsText, setYearsText] = useState(survey.years.join(', '));

  const update = (patch: Partial<Survey>) => {
    setS((cur) => ({ ...cur, ...patch }));
    setDirty(true);
  };
  const setDef = (fn: (d: SurveyDefinition) => SurveyDefinition) => update({ definition: fn(s.definition) });
  const setSection = (si: number, patch: Partial<SurveySection>) =>
    setDef((d) => ({ sections: d.sections.map((x, i) => (i === si ? { ...x, ...patch } : x)) }));
  const setQuestion = (si: number, qi: number, patch: Partial<SurveyQuestion>) =>
    setSection(si, { questions: s.definition.sections[si].questions.map((q, i) => (i === qi ? { ...q, ...patch } : q)) });

  const allQuestions = useMemo(() => s.definition.sections.flatMap((x) => x.questions), [s.definition]);
  const problems = surveyProblems(s);

  const moveSection = (si: number, dir: -1 | 1) =>
    setDef((d) => {
      const list = [...d.sections];
      const [x] = list.splice(si, 1);
      list.splice(si + dir, 0, x);
      return { sections: list };
    });
  const moveQuestion = (si: number, qi: number, dir: -1 | 1) => {
    const qs = [...s.definition.sections[si].questions];
    const [x] = qs.splice(qi, 1);
    qs.splice(qi + dir, 0, x);
    setSection(si, { questions: qs });
  };
  const addQuestion = (si: number, type: QuestionType) => setSection(si, { questions: [...s.definition.sections[si].questions, newQuestion(type)] });
  const removeQuestion = async (si: number, qi: number) => {
    const q = s.definition.sections[si].questions[qi];
    if (responseCount && !(await confirmDialog({ title: t('Remove this question?'), message: t('Answers already given to it are kept, but it will no longer appear in the survey or the results.'), confirmLabel: t('Remove'), danger: true }))) return;
    setDef((d) => ({
      sections: d.sections.map((x, i) =>
        i === si
          ? { ...x, questions: x.questions.filter((_, j) => j !== qi) }
          : { ...x, questions: x.questions.map((o) => (o.showIf?.questionId === q.id ? { ...o, showIf: undefined } : o)) }
      ),
    }));
  };

  const save = async (statusOverride?: Survey['status']) => {
    const status = statusOverride || s.status;
    if (status === 'open' && problems.length) {
      toast.error(problems[0]);
      return false;
    }
    if (s.opens_at && s.closes_at && new Date(s.closes_at) <= new Date(s.opens_at)) {
      toast.error(tr('The closing date must be after the opening date.'));
      return false;
    }
    const years = yearsText
      .split(/[\s,]+/)
      .map((x) => Number(x))
      .filter((y) => y >= 1990 && y <= 2100);
    setBusy(true);
    const { error } = await supabase
      .from('surveys')
      .update({
        title: s.title.trim(),
        description: s.description.trim(),
        programs: scope ? [scope] : s.programs,
        years,
        status,
        opens_at: s.opens_at,
        closes_at: s.closes_at,
        required: s.required,
        anonymous: s.anonymous,
        editable: s.editable,
        definition: s.definition,
      })
      .eq('id', s.id);
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error, 'Could not save the survey.'));
      return false;
    }
    setS((cur) => ({ ...cur, status }));
    setDirty(false);
    toast.success(status === 'open' && statusOverride ? tr('Survey saved and opened to alumni.') : tr('Survey saved.'));
    return true;
  };

  const close = async () => {
    if (dirty && !(await confirmDialog({ title: t('Leave without saving?'), message: t('Your changes to this survey will be lost.'), confirmLabel: t('Leave'), danger: true }))) return;
    onClose(!dirty);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <button onClick={close} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
          <ArrowLeft size={15} /> {t('All surveys')}
        </button>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setPreview((p) => !p)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold border border-border bg-card hover:bg-muted">
            {preview ? <Pencil size={15} /> : <Eye size={15} />} {preview ? t('Back to editing') : t('Preview')}
          </button>
          <button onClick={() => save()} disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-primary-foreground disabled:opacity-60">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {t('Save')}
          </button>
          {s.status !== 'open' && (
            <button onClick={() => save('open')} disabled={busy} className="px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 text-white disabled:opacity-60">
              {t('Save and open to alumni')}
            </button>
          )}
        </div>
      </div>

      {responseCount > 0 && (
        <p className="rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-sm p-3">
          {t('{n} graduates have answered this survey. Fixing words is fine. If you add, remove or change questions, a new version is saved: earlier answers are kept, and new questions start empty for them.', { n: responseCount })}
        </p>
      )}

      {preview ? (
        <div className="bg-card rounded-2xl p-5 sm:p-7 shadow-sm space-y-5 max-w-3xl">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">{t('Preview: what alumni see')}</p>
            <h2 className="text-xl font-bold mt-1">{s.title || t('Untitled survey')}</h2>
            {s.description && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{s.description}</p>}
          </div>
          <SurveyForm definition={s.definition} answers={previewAnswers} onChange={setPreviewAnswers} />
        </div>
      ) : (
        <>
          {/* Settings */}
          <div className="bg-card rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <h2 className="font-semibold">{t('Survey settings')}</h2>
            <label className="block">
              <span className="text-xs font-semibold">{t('Title')}</span>
              <input value={s.title} onChange={(e) => update({ title: e.target.value })} className={`${field} mt-1`} maxLength={200} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold">{t('Introduction shown to alumni')}</span>
              <textarea value={s.description} onChange={(e) => update({ description: e.target.value })} rows={3} className={`${field} mt-1 resize-y`} maxLength={5000} />
            </label>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <span className="text-xs font-semibold">{t('Programs')}</span>
                {scope ? (
                  <p className="text-sm mt-1">{scope}</p>
                ) : (
                  <div className="flex flex-wrap gap-2 mt-1">
                    <label className="inline-flex items-center gap-1.5 text-sm">
                      <input type="checkbox" checked={s.programs.length === 0} onChange={() => update({ programs: [] })} /> {t('All programs')}
                    </label>
                    {PROGRAMS.map((p) => (
                      <label key={p.code} className="inline-flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          checked={s.programs.includes(p.code)}
                          onChange={(e) => update({ programs: e.target.checked ? [...s.programs, p.code] : s.programs.filter((x) => x !== p.code) })}
                        />
                        {p.code}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <label className="block">
                <span className="text-xs font-semibold">{t('Graduation years (empty = all years)')}</span>
                <input
                  value={yearsText}
                  onChange={(e) => {
                    setYearsText(e.target.value);
                    setDirty(true);
                  }}
                  placeholder={t('e.g. 2024, 2025')}
                  className={`${field} mt-1`}
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold">{t('Opens (optional)')}</span>
                <input type="datetime-local" value={toLocalInput(s.opens_at)} onChange={(e) => update({ opens_at: e.target.value ? new Date(e.target.value).toISOString() : null })} className={`${field} mt-1`} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold">{t('Closes (optional)')}</span>
                <input type="datetime-local" value={toLocalInput(s.closes_at)} onChange={(e) => update({ closes_at: e.target.value ? new Date(e.target.value).toISOString() : null })} className={`${field} mt-1`} />
              </label>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {(
                [
                  ['required', 'Required', 'Alumni are asked to answer it first; the feedback box opens after they submit it.'],
                  ['anonymous', 'Anonymous', 'Staff see the answers and totals, never the names.'],
                  ['editable', 'Can change answers after submitting', 'Alumni may edit their answers while the survey is open.'],
                ] as const
              ).map(([key, label, hint]) => (
                <label key={key} className="flex items-start gap-2 rounded-xl border border-border p-3 cursor-pointer">
                  <input type="checkbox" className="mt-1" checked={s[key]} onChange={(e) => update({ [key]: e.target.checked } as Partial<Survey>)} />
                  <span>
                    <span className="text-sm font-semibold block">{t(label)}</span>
                    <span className="text-xs text-muted-foreground">{t(hint)}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="block max-w-xs">
              <span className="text-xs font-semibold">{t('Status')}</span>
              <select value={s.status} onChange={(e) => update({ status: e.target.value as Survey['status'] })} className={`${field} mt-1`}>
                <option value="draft">{t('Draft (only staff see it)')}</option>
                <option value="open">{t('Open (alumni can answer)')}</option>
                <option value="closed">{t('Closed (no new answers)')}</option>
                <option value="archived">{t('Archived (hidden)')}</option>
              </select>
            </label>
          </div>

          {/* Sections and questions */}
          {s.definition.sections.map((sec, si) => (
            <div key={sec.id} className="bg-card rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start gap-2">
                <div className="flex-1 min-w-[14rem] space-y-2">
                  <input value={sec.title} onChange={(e) => setSection(si, { title: e.target.value })} placeholder={t('Section title')} className={`${field} font-semibold`} />
                  <input value={sec.description || ''} onChange={(e) => setSection(si, { description: e.target.value })} placeholder={t('Section description (optional)')} className={field} />
                </div>
                <div className="flex gap-1">
                  <button className={small} disabled={si === 0} onClick={() => moveSection(si, -1)} aria-label={t('Move section up')}>
                    <ArrowUp size={14} />
                  </button>
                  <button className={small} disabled={si === s.definition.sections.length - 1} onClick={() => moveSection(si, 1)} aria-label={t('Move section down')}>
                    <ArrowDown size={14} />
                  </button>
                  <button
                    className={small}
                    disabled={s.definition.sections.length === 1}
                    onClick={async () => {
                      if (sec.questions.length && !(await confirmDialog({ title: t('Remove this section?'), message: t('Its questions are removed too.'), confirmLabel: t('Remove'), danger: true }))) return;
                      setDef((d) => ({ sections: d.sections.filter((_, i) => i !== si) }));
                    }}
                    aria-label={t('Remove section')}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {sec.questions.map((q, qi) => (
                <QuestionEditor
                  key={q.id}
                  q={q}
                  number={allQuestions.indexOf(q) + 1}
                  earlier={allQuestions.slice(0, allQuestions.indexOf(q)).filter((x) => ['single', 'dropdown', 'multi', 'yesno', 'likert', 'rating'].includes(x.type))}
                  onChange={(patch) => setQuestion(si, qi, patch)}
                  onMove={(dir) => moveQuestion(si, qi, dir)}
                  canUp={qi > 0}
                  canDown={qi < sec.questions.length - 1}
                  onDuplicate={() => setSection(si, { questions: [...sec.questions.slice(0, qi + 1), { ...q, id: newId(), showIf: q.showIf }, ...sec.questions.slice(qi + 1)] })}
                  onRemove={() => removeQuestion(si, qi)}
                />
              ))}
              <AddQuestion onAdd={(type) => addQuestion(si, type)} />
            </div>
          ))}
          <button
            onClick={() => setDef((d) => ({ sections: [...d.sections, { id: newId('s'), title: `${tr('Section')} ${d.sections.length + 1}`, questions: [] }] }))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold border border-dashed border-border hover:bg-muted"
          >
            <Plus size={15} /> {t('Add a section')}
          </button>
          {problems.length > 0 && (
            <div className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
              <p className="font-semibold mb-1">{t('To open this survey to alumni:')}</p>
              <ul className="list-disc pl-5 space-y-0.5">
                {problems.slice(0, 6).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function AddQuestion({ onAdd }: { onAdd: (type: QuestionType) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-primary/10 text-primary hover:bg-primary/15">
        <Plus size={15} /> {t('Add a question')}
      </button>
    );
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs font-semibold mb-2">{t('Choose the type of question')}</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {QUESTION_TYPES.map((qt) => (
          <button
            key={qt.type}
            onClick={() => {
              onAdd(qt.type);
              setOpen(false);
            }}
            className="text-left rounded-lg border border-border p-2.5 hover:border-primary hover:bg-primary/5"
          >
            <span className="text-sm font-semibold block">{t(qt.label)}</span>
            <span className="text-xs text-muted-foreground">{t(qt.hint)}</span>
          </button>
        ))}
      </div>
      <button onClick={() => setOpen(false)} className="mt-2 text-xs text-muted-foreground hover:underline">
        {t('Cancel')}
      </button>
    </div>
  );
}

function QuestionEditor({
  q,
  number,
  earlier,
  onChange,
  onMove,
  canUp,
  canDown,
  onDuplicate,
  onRemove,
}: {
  q: SurveyQuestion;
  number: number;
  earlier: SurveyQuestion[];
  onChange: (patch: Partial<SurveyQuestion>) => void;
  onMove: (dir: -1 | 1) => void;
  canUp: boolean;
  canDown: boolean;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const hasOptions = ['single', 'dropdown', 'multi', 'likert', 'rating', 'matrix'].includes(q.type);
  const trigger = earlier.find((x) => x.id === q.showIf?.questionId);
  return (
    <div className="rounded-xl border border-border p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-muted-foreground w-6">{q.type === 'text' ? '' : `${number}.`}</span>
        <select
          value={q.type}
          onChange={(e) => {
            const fresh = newQuestion(e.target.value as QuestionType);
            onChange({ type: fresh.type, options: q.options?.length && fresh.options && !['likert', 'rating', 'yesno'].includes(fresh.type) ? q.options : fresh.options, rows: fresh.rows });
          }}
          className="px-2 py-1.5 bg-input-background border border-border rounded-lg text-xs"
          aria-label={t('Type of question')}
        >
          {QUESTION_TYPES.map((qt) => (
            <option key={qt.type} value={qt.type}>
              {t(qt.label)}
            </option>
          ))}
        </select>
        {q.type !== 'text' && (
          <label className="inline-flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={!!q.required} onChange={(e) => onChange({ required: e.target.checked })} /> {t('Required')}
          </label>
        )}
        <div className="ml-auto flex gap-1">
          <button className={small} disabled={!canUp} onClick={() => onMove(-1)} aria-label={t('Move up')}>
            <ArrowUp size={14} />
          </button>
          <button className={small} disabled={!canDown} onClick={() => onMove(1)} aria-label={t('Move down')}>
            <ArrowDown size={14} />
          </button>
          <button className={small} onClick={onDuplicate} aria-label={t('Duplicate')}>
            <Copy size={14} />
          </button>
          <button className={`${small} text-red-600`} onClick={onRemove} aria-label={t('Remove question')}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <textarea
        value={q.label}
        onChange={(e) => onChange({ label: e.target.value })}
        rows={2}
        placeholder={q.type === 'text' ? t('Heading or instructions') : t('Question')}
        className={`${field} resize-y font-medium`}
      />
      <input value={q.help || ''} onChange={(e) => onChange({ help: e.target.value })} placeholder={t('Help text under the question (optional)')} className={field} />

      {hasOptions && (
        <label className="block">
          <span className="text-xs font-semibold">{q.type === 'matrix' || q.type === 'likert' || q.type === 'rating' ? t('Scale (one per line, lowest first)') : t('Choices (one per line)')}</span>
          <textarea
            value={(q.options || []).join('\n')}
            onChange={(e) => onChange({ options: e.target.value.split('\n') })}
            onBlur={(e) => onChange({ options: lines(e.target.value) })}
            rows={Math.min(8, Math.max(3, (q.options || []).length + 1))}
            className={`${field} mt-1 resize-y`}
          />
        </label>
      )}
      {q.type === 'matrix' && (
        <label className="block">
          <span className="text-xs font-semibold">{t('Statements to rate (one per line)')}</span>
          <textarea
            value={(q.rows || []).join('\n')}
            onChange={(e) => onChange({ rows: e.target.value.split('\n') })}
            onBlur={(e) => onChange({ rows: lines(e.target.value) })}
            rows={Math.min(8, Math.max(3, (q.rows || []).length + 1))}
            className={`${field} mt-1 resize-y`}
          />
        </label>
      )}
      {(q.type === 'single' || q.type === 'multi') && (
        <label className="inline-flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={!!q.allowOther} onChange={(e) => onChange({ allowOther: e.target.checked })} /> {t('Add an "Other: ___" answer')}
        </label>
      )}
      {q.type === 'single' && (
        <input value={q.specify || ''} onChange={(e) => onChange({ specify: e.target.value || undefined })} placeholder={t('Extra text box under the choices, e.g. "If yes, please specify" (optional)')} className={field} />
      )}
      {q.type === 'number' && (
        <div className="grid grid-cols-3 gap-2">
          <input type="number" value={q.min ?? ''} onChange={(e) => onChange({ min: e.target.value === '' ? undefined : Number(e.target.value) })} placeholder={t('Lowest')} className={field} />
          <input type="number" value={q.max ?? ''} onChange={(e) => onChange({ max: e.target.value === '' ? undefined : Number(e.target.value) })} placeholder={t('Highest')} className={field} />
          <input value={q.suffix || ''} onChange={(e) => onChange({ suffix: e.target.value || undefined })} placeholder={t('Unit, e.g. months')} className={field} />
        </div>
      )}

      {/* Show if */}
      {earlier.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold">{t('Show this question')}</span>
          <select
            value={q.showIf?.questionId || ''}
            onChange={(e) => {
              const target = earlier.find((x) => x.id === e.target.value);
              onChange({ showIf: target ? { questionId: target.id, equals: optionsOf(target)[0] || '' } : undefined });
            }}
            className="px-2 py-1.5 bg-input-background border border-border rounded-lg max-w-[16rem]"
            aria-label={t('Show this question')}
          >
            <option value="">{t('always')}</option>
            {earlier.map((x) => (
              <option key={x.id} value={x.id}>
                {t('only if')} “{(x.label || t('Untitled question')).slice(0, 50)}”
              </option>
            ))}
          </select>
          {trigger && (
            <>
              <span>{t('is')}</span>
              <select
                value={q.showIf?.equals || ''}
                onChange={(e) => onChange({ showIf: { questionId: trigger.id, equals: e.target.value } })}
                className="px-2 py-1.5 bg-input-background border border-border rounded-lg max-w-[14rem]"
                aria-label={t('Answer that shows this question')}
              >
                {optionsOf(trigger).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      )}
    </div>
  );
}
