import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Loader2 } from 'lucide-react';
import { tr, useT } from '@/lib/preferences';
import { friendlyError } from '@/lib/errors';
import { percent, plural } from '@/lib/text';
import { OTHER, ResultRow, SCALE_TYPES, Survey, SurveyQuestion, answerableQuestions, fetchResults, optionsOf } from '@/lib/surveys';

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

/** Results of one survey: a summary for each question, filters, and a CSV download. */
export function SurveyResultsView({ survey: s, onBack }: { survey: Survey; onBack: () => void }) {
  const t = useT();
  const [rows, setRows] = useState<ResultRow[] | null>(null);
  const [error, setError] = useState('');
  const [program, setProgram] = useState('all');
  const [year, setYear] = useState('all');
  const [onlySubmitted, setOnlySubmitted] = useState(true);

  useEffect(() => {
    fetchResults(s.id)
      .then(setRows)
      .catch((err) => setError(friendlyError(err, 'Could not load the results.')));
  }, [s.id]);

  const programs = useMemo(() => [...new Set((rows || []).map((r) => r.course).filter(Boolean))].sort() as string[], [rows]);
  const years = useMemo(() => [...new Set((rows || []).map((r) => r.year).filter(Boolean))].sort() as number[], [rows]);
  const shown = (rows || []).filter(
    (r) => (!onlySubmitted || r.submitted_at) && (program === 'all' || r.course === program) && (year === 'all' || String(r.year) === year)
  );
  const questions = answerableQuestions(s.definition);

  const downloadCsv = () => {
    const head = [...(s.anonymous ? [] : ['Name']), 'Program', 'Year graduated', 'Submitted', ...questions.flatMap((q) => (q.type === 'matrix' ? (q.rows || []).map((r) => `${q.label} — ${r}`) : [q.label]))];
    const value = (q: SurveyQuestion, a: Record<string, unknown>): string[] => {
      const v = a[q.id];
      if (q.type === 'matrix') return (q.rows || []).map((r) => String(((v || {}) as Record<string, unknown>)[r] ?? ''));
      const other = String(a[OTHER(q.id)] ?? '').trim();
      let main = Array.isArray(v) ? v.join('; ') : v === '__other' ? 'Other' : String(v ?? '');
      if (other) main = main ? `${main}; ${other}` : other;
      return [main];
    };
    const body = shown.map((r) => [...(s.anonymous ? [] : [r.name || '']), r.course || '', r.year ?? '', fmtDate(r.submitted_at), ...questions.flatMap((q) => value(q, r.answers || {}))]);
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '﻿' + [head, ...body].map((row) => row.map(cell).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.title.replace(/[^\w-]+/g, '_').slice(0, 60)}_answers.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft size={15} /> {t('All surveys')}
      </button>
      <div className="bg-card rounded-2xl p-5 sm:p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">{t('Results')}</p>
            <h1 className="text-xl font-bold">{s.title}</h1>
            {s.anonymous && <p className="text-xs text-muted-foreground mt-1">{t('Anonymous survey: names are never shown.')}</p>}
          </div>
          <button onClick={downloadCsv} disabled={!shown.length} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold border border-border hover:bg-muted disabled:opacity-50">
            <Download size={15} /> {t('Download answers (CSV)')}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {programs.length > 1 && (
            <select value={program} onChange={(e) => setProgram(e.target.value)} className="filter-select" aria-label={t('Program')}>
              <option value="all">{t('All programs')}</option>
              {programs.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
          {years.length > 1 && (
            <select value={year} onChange={(e) => setYear(e.target.value)} className="filter-select" aria-label={t('Year graduated')}>
              <option value="all">{t('All years')}</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={onlySubmitted} onChange={(e) => setOnlySubmitted(e.target.checked)} /> {t('Submitted answers only')}
          </label>
          <span className="font-semibold">{t(plural(shown.length, '{n} response', '{n} responses'), { n: shown.length })}</span>
        </div>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {!rows && !error && (
        <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
          <Loader2 size={15} className="animate-spin" /> {t('Loading results...')}
        </p>
      )}
      {rows && !shown.length && <div className="bg-card rounded-2xl p-8 text-center text-sm text-muted-foreground shadow-sm">{t('No answers yet.')}</div>}
      {shown.length > 0 &&
        questions.map((q, i) => (
          <div key={q.id} className="bg-card rounded-2xl p-5 shadow-sm space-y-3">
            <p className="text-sm font-semibold">
              {i + 1}. {q.label}
            </p>
            <QuestionSummary q={q} rows={shown} anonymous={s.anonymous} />
          </div>
        ))}
    </div>
  );
}

function Bars({ items, total }: { items: { label: string; n: number }[]; total: number }) {
  const max = Math.max(1, ...items.map((x) => x.n));
  return (
    <div className="space-y-1.5">
      {items.map((x) => (
        <div key={x.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-center text-sm">
          <div className="min-w-0">
            <p className="truncate" title={x.label}>
              {x.label}
            </p>
            <div className="h-2 rounded-full bg-muted mt-0.5 overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${(x.n / max) * 100}%` }} />
            </div>
          </div>
          <span className="tabular-nums text-xs text-muted-foreground whitespace-nowrap">
            <b className="text-foreground">{x.n}</b> · {percent(x.n, total)}%
          </span>
        </div>
      ))}
    </div>
  );
}

function TextList({ items }: { items: { who: string | null; text: string }[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  if (!items.length) return <p className="text-xs text-muted-foreground">{t('No answers yet.')}</p>;
  const list = all ? items : items.slice(0, 8);
  return (
    <div className="space-y-1.5">
      {list.map((x, i) => (
        <p key={i} className="text-sm rounded-lg bg-muted/40 px-3 py-2 whitespace-pre-wrap">
          {x.text}
          {x.who && <span className="block text-xs text-muted-foreground mt-0.5">— {x.who}</span>}
        </p>
      ))}
      {items.length > 8 && (
        <button onClick={() => setAll((a) => !a)} className="text-xs text-primary hover:underline">
          {all ? t('Show fewer') : t('Show all {n}', { n: items.length })}
        </button>
      )}
    </div>
  );
}

function QuestionSummary({ q, rows, anonymous }: { q: SurveyQuestion; rows: ResultRow[]; anonymous: boolean }) {
  const t = useT();
  const answered = rows.filter((r) => {
    const v = (r.answers || {})[q.id];
    return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length && !String(r.answers[OTHER(q.id)] || '').trim());
  });
  const others = rows
    .map((r) => ({ who: anonymous ? null : r.name, text: String((r.answers || {})[OTHER(q.id)] ?? '').trim() }))
    .filter((x) => x.text);
  const note = <p className="text-xs text-muted-foreground">{tr(plural(answered.length, '{n} answer', '{n} answers'), { n: answered.length })}</p>;

  if (q.type === 'short' || q.type === 'paragraph' || q.type === 'date') {
    return (
      <>
        {note}
        <TextList items={answered.map((r) => ({ who: anonymous ? null : r.name, text: q.type === 'date' ? fmtDate(String(r.answers[q.id])) : String(r.answers[q.id]) }))} />
      </>
    );
  }
  if (q.type === 'number') {
    const nums = answered.map((r) => Number(r.answers[q.id])).filter((x) => !Number.isNaN(x));
    const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    return (
      <div className="grid grid-cols-3 gap-3 text-sm max-w-md">
        {[
          [t('Average'), nums.length ? avg.toFixed(1) : '–'],
          [t('Lowest'), nums.length ? Math.min(...nums) : '–'],
          [t('Highest'), nums.length ? Math.max(...nums) : '–'],
        ].map(([label, v]) => (
          <div key={String(label)} className="rounded-xl bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-bold tabular-nums">
              {v}
              {q.suffix && nums.length ? <span className="text-xs font-normal text-muted-foreground"> {q.suffix.split(' ')[0]}</span> : null}
            </p>
          </div>
        ))}
        <div className="col-span-3">{note}</div>
      </div>
    );
  }
  if (q.type === 'matrix') {
    const scale = q.options || [];
    return (
      <div className="space-y-2">
        {(q.rows || []).map((row) => {
          const vals = rows.map((r) => String(((r.answers || {})[q.id] as Record<string, unknown> | undefined)?.[row] ?? '')).filter((v) => scale.includes(v));
          const avg = vals.length ? vals.reduce((a, v) => a + scale.indexOf(v) + 1, 0) / vals.length : null;
          return (
            <div key={row} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center text-sm">
              <span className="min-w-0">{row}</span>
              <span className="tabular-nums text-xs text-muted-foreground whitespace-nowrap">
                {avg == null ? '–' : <b className="text-foreground text-sm">{avg.toFixed(2)}</b>} / {scale.length} · {vals.length}
              </span>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">{t('Average score per statement (1 = "{low}", {n} = "{high}") and number of answers.', { low: scale[0] || '', n: scale.length, high: scale[scale.length - 1] || '' })}</p>
      </div>
    );
  }
  // Choices
  const opts = optionsOf(q);
  const counts = opts.map((o) => ({
    label: o,
    n: answered.filter((r) => {
      const v = r.answers[q.id];
      return Array.isArray(v) ? v.includes(o) : v === o;
    }).length,
  }));
  const otherCount = answered.filter((r) => r.answers[q.id] === '__other').length + (q.type === 'multi' ? others.length : 0);
  if (q.allowOther && otherCount) counts.push({ label: tr('Other'), n: otherCount });
  const scaled = SCALE_TYPES.includes(q.type) && opts.length > 1;
  const scores = answered.map((r) => opts.indexOf(String(r.answers[q.id]))).filter((i) => i >= 0);
  return (
    <div className="space-y-3">
      {scaled && scores.length > 0 && (
        <p className="text-sm">
          {t('Average')}: <b className="tabular-nums">{(scores.reduce((a, i) => a + i + 1, 0) / scores.length).toFixed(2)}</b>{' '}
          <span className="text-xs text-muted-foreground">
            / {opts.length} (1 = “{opts[0]}”)
          </span>
        </p>
      )}
      <Bars items={counts} total={answered.length || 1} />
      {note}
      {others.length > 0 && (
        <div>
          <p className="text-xs font-semibold mb-1">{q.specify || t('Other answers')}</p>
          <TextList items={others} />
        </div>
      )}
    </div>
  );
}
