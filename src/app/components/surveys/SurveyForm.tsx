import React from 'react';
import { useT } from '@/lib/preferences';
import { Answers, OTHER, SurveyDefinition, SurveyQuestion, isVisible, optionsOf } from '@/lib/surveys';

const box = 'w-full px-3.5 py-2.5 bg-input-background border border-border rounded-xl focus:outline-none focus:border-primary text-sm disabled:opacity-70';

/**
 * Shows a survey's questions and lets a graduate answer them. Used for answering, for the
 * staff preview, and (read only) to show a submitted answer.
 */
export function SurveyForm({
  definition,
  answers,
  onChange,
  missing = [],
  readOnly = false,
}: {
  definition: SurveyDefinition;
  answers: Answers;
  onChange: (next: Answers) => void;
  /** Ids of required questions still unanswered (highlighted) */
  missing?: string[];
  readOnly?: boolean;
}) {
  const t = useT();
  let n = 0;
  return (
    <div className="space-y-8">
      {definition.sections.map((section) => {
        const shown = section.questions.filter((q) => isVisible(q, answers));
        if (!shown.length) return null;
        return (
          <section key={section.id} className="space-y-4">
            {(section.title || section.description) && (
              <div>
                {section.title && <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{section.title}</h3>}
                {section.description && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{section.description}</p>}
              </div>
            )}
            {shown.map((q) => {
              if (q.type !== 'text') n++;
              return (
                <QuestionBlock
                  key={q.id}
                  q={q}
                  n={q.type === 'text' ? 0 : n}
                  answers={answers}
                  onChange={onChange}
                  missing={missing.includes(q.id)}
                  readOnly={readOnly}
                  t={t}
                />
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function QuestionBlock({
  q,
  n,
  answers,
  onChange,
  missing,
  readOnly,
  t,
}: {
  q: SurveyQuestion;
  n: number;
  answers: Answers;
  onChange: (next: Answers) => void;
  missing: boolean;
  readOnly: boolean;
  t: (s: string, v?: Record<string, string | number>) => string;
}) {
  const v = answers[q.id];
  const set = (value: unknown) => onChange({ ...answers, [q.id]: value });
  const setKey = (key: string, value: unknown) => onChange({ ...answers, [key]: value });
  const name = `q-${q.id}`;

  if (q.type === 'text') {
    return (
      <div className="rounded-xl bg-muted/40 p-3 text-sm whitespace-pre-wrap">
        {q.label && <p className="font-semibold">{q.label}</p>}
        {q.help && <p className="text-muted-foreground mt-1">{q.help}</p>}
      </div>
    );
  }

  const pills = (options: string[]) => (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={q.label}>
      {options.map((o) => (
        <label
          key={o}
          className={`px-3 py-1.5 rounded-lg border text-sm ${readOnly ? '' : 'cursor-pointer'} ${v === o ? 'border-primary bg-primary/10 font-semibold' : 'border-border'}`}
        >
          <input type="radio" name={name} className="sr-only" checked={v === o} disabled={readOnly} onChange={() => set(o)} />
          {o}
        </label>
      ))}
    </div>
  );

  return (
    <div className={`rounded-xl p-3 space-y-2 ${missing ? 'bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-500/10' : ''}`} data-question={q.id}>
      <p className="text-sm font-medium">
        {n > 0 && `${n}. `}
        {q.label}
        {q.required && <span className="text-red-600"> *</span>}
      </p>
      {q.help && <p className="text-xs text-muted-foreground -mt-1">{q.help}</p>}

      {q.type === 'short' && <input value={String(v ?? '')} onChange={(e) => set(e.target.value)} className={box} disabled={readOnly} aria-label={q.label} />}
      {q.type === 'paragraph' && (
        <textarea value={String(v ?? '')} onChange={(e) => set(e.target.value)} rows={4} className={`${box} resize-y`} disabled={readOnly} aria-label={q.label} />
      )}
      {q.type === 'number' && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            min={q.min}
            max={q.max}
            value={String(v ?? '')}
            onChange={(e) => set(e.target.value)}
            className={`${box} w-36`}
            disabled={readOnly}
            aria-label={q.label}
          />
          {q.suffix && <span className="text-sm text-muted-foreground">{q.suffix}</span>}
        </div>
      )}
      {q.type === 'date' && <input type="date" value={String(v ?? '')} onChange={(e) => set(e.target.value)} className={`${box} w-52`} disabled={readOnly} aria-label={q.label} />}
      {(q.type === 'yesno' || q.type === 'likert' || q.type === 'rating') && pills(optionsOf(q))}
      {q.type === 'dropdown' && (
        <select value={String(v ?? '')} onChange={(e) => set(e.target.value)} className={box} disabled={readOnly} aria-label={q.label}>
          <option value="">{t('Choose...')}</option>
          {(q.options || []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )}
      {q.type === 'single' && (
        <div className="space-y-1.5" role="radiogroup" aria-label={q.label}>
          {(q.options || []).map((o) => (
            <label key={o} className={`flex items-start gap-2 text-sm ${readOnly ? '' : 'cursor-pointer'}`}>
              <input type="radio" name={name} className="mt-1" checked={v === o} disabled={readOnly} onChange={() => set(o)} />
              <span>{o}</span>
            </label>
          ))}
          {q.allowOther && (
            <label className={`flex items-center gap-2 text-sm ${readOnly ? '' : 'cursor-pointer'}`}>
              <input type="radio" name={name} checked={v === '__other'} disabled={readOnly} onChange={() => set('__other')} />
              <span>{t('Other:')}</span>
              <input
                value={String(answers[OTHER(q.id)] ?? '')}
                onChange={(e) => onChange({ ...answers, [q.id]: '__other', [OTHER(q.id)]: e.target.value })}
                className={`${box} py-1.5`}
                disabled={readOnly}
                aria-label={t('Other (please specify)')}
              />
            </label>
          )}
        </div>
      )}
      {q.type === 'single' && q.specify && (
        <input
          value={String(answers[OTHER(q.id)] ?? '')}
          onChange={(e) => setKey(OTHER(q.id), e.target.value)}
          className={box}
          placeholder={q.specify}
          aria-label={q.specify}
          disabled={readOnly}
        />
      )}
      {q.type === 'multi' && (
        <div className="space-y-1.5">
          {(q.options || []).map((o) => {
            const list = Array.isArray(v) ? (v as string[]) : [];
            const on = list.includes(o);
            return (
              <label key={o} className={`flex items-start gap-2 text-sm ${readOnly ? '' : 'cursor-pointer'}`}>
                <input type="checkbox" className="mt-1" checked={on} disabled={readOnly} onChange={() => set(on ? list.filter((x) => x !== o) : [...list, o])} />
                <span>{o}</span>
              </label>
            );
          })}
          {q.allowOther && (
            <input
              value={String(answers[OTHER(q.id)] ?? '')}
              onChange={(e) => onChange({ ...answers, [OTHER(q.id)]: e.target.value, ...(Array.isArray(v) ? {} : { [q.id]: [] }) })}
              className={box}
              placeholder={t('Other (please specify)')}
              aria-label={t('Other (please specify)')}
              disabled={readOnly}
            />
          )}
        </div>
      )}
      {q.type === 'matrix' && (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-sm border-separate border-spacing-y-1">
            <thead>
              <tr>
                <th />
                {(q.options || []).map((o) => (
                  <th key={o} className="px-2 pb-1 text-xs font-medium text-muted-foreground text-center align-bottom min-w-[4.5rem]">
                    {o}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(q.rows || []).map((row) => {
                const m = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, string>;
                return (
                  <tr key={row} className="bg-muted/30">
                    <td className="px-2 py-2 rounded-l-lg min-w-[10rem]">{row}</td>
                    {(q.options || []).map((o, i, all) => (
                      <td key={o} className={`text-center ${i === all.length - 1 ? 'rounded-r-lg' : ''}`}>
                        <input
                          type="radio"
                          name={`${name}-${row}`}
                          checked={m[row] === o}
                          disabled={readOnly}
                          onChange={() => set({ ...m, [row]: o })}
                          aria-label={`${row}: ${o}`}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
