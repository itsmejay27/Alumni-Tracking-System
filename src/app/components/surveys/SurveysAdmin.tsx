import React, { useCallback, useEffect, useState } from 'react';
import { Archive, ArchiveRestore, BarChart3, Copy, Lock, Pencil, Plus, Trash2, Unlock, X } from 'lucide-react';
import { toast } from 'sonner';
import { tr, useT } from '@/lib/preferences';
import { friendlyError } from '@/lib/errors';
import { plural } from '@/lib/text';
import { supabase } from '@/lib/supabase';
import { courseScopeForRole } from '@/lib/alumni';
import { confirmDialog } from '../ConfirmDialog';
import { LoadingState, ErrorState } from '../DataState';
import { Survey, SurveyDefinition, TEMPLATES, cloneDefinition, fetchResponseCounts, fetchSurveys, isOpenNow, surveyProblems } from '@/lib/surveys';
import { SurveyEditor } from './SurveyEditor';
import { Pagination, usePaged } from '../Pagination';
import { SurveyResultsView } from './SurveyResultsView';
import { useLiveReload } from '@/lib/live';

const STATUS_STYLE: Record<Survey['status'], string> = {
  draft: 'bg-muted text-muted-foreground',
  open: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  closed: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  archived: 'bg-slate-200 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300',
};
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Staff page: create, edit, open/close surveys and see their results. */
export function SurveysAdmin({ userRole }: { userRole: string }) {
  const t = useT();
  const scope = courseScopeForRole(userRole);
  const isAffairs = userRole === 'admin';
  const [surveys, setSurveys] = useState<Survey[] | null>(null);
  const [counts, setCounts] = useState<Record<string, { submitted: number; started: number }>>({});
  const [error, setError] = useState('');
  const [view, setView] = useState<{ mode: 'list' } | { mode: 'edit' | 'results'; id: string }>({ mode: 'list' });
  const [creating, setCreating] = useState(false);
  // List filters and pages (9 surveys per page)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | Survey['status']>('active');
  const list = (surveys || []).filter(
    (s) =>
      (statusFilter === 'active' ? s.status !== 'archived' : s.status === statusFilter) &&
      (!search.trim() || s.title.toLowerCase().includes(search.trim().toLowerCase()))
  );
  const paged = usePaged(list, 9);

  const load = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([fetchSurveys(), fetchResponseCounts()]);
      setSurveys(s);
      setCounts(c);
      setError('');
    } catch (err) {
      setError(friendlyError(err, 'Could not load the surveys.'));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveReload(['surveys', 'survey_responses'], load);

  const canManage = (s: Survey) => isAffairs || (!!scope && s.programs.length === 1 && s.programs[0] === scope);

  const create = async (title: string, definition: SurveyDefinition, from?: Survey) => {
    const { data, error: err } = await supabase
      .from('surveys')
      .insert({
        title: title.slice(0, 200),
        description: from?.description || '',
        programs: scope ? [scope] : from?.programs || [],
        years: from?.years || [],
        required: from?.required || false,
        anonymous: from?.anonymous || false,
        editable: from?.editable ?? true,
        definition,
        status: 'draft',
      })
      .select('*')
      .single();
    if (err || !data) {
      toast.error(friendlyError(err, 'Could not create the survey.'));
      return;
    }
    setCreating(false);
    await load();
    setView({ mode: 'edit', id: (data as Survey).id });
  };

  const setStatus = async (s: Survey, status: Survey['status']) => {
    if (status === 'open') {
      const problems = surveyProblems(s);
      if (problems.length) return toast.error(problems[0]);
    }
    const { error: err } = await supabase.from('surveys').update({ status }).eq('id', s.id);
    if (err) return toast.error(friendlyError(err, 'Could not save the survey.'));
    toast.success(
      status === 'open'
        ? tr('Survey opened to alumni.')
        : status === 'archived'
          ? tr('Survey archived. Its answers are kept.')
          : s.status === 'archived'
            ? tr('Survey unarchived. It is closed; press Open when you want alumni to answer it.')
            : tr('Survey closed. No new answers are accepted.')
    );
    load();
  };

  /** Archive hides a survey and keeps its answers; unarchive brings it back as Closed (not open to alumni). */
  const archive = async (s: Survey) => {
    if (!(await confirmDialog({ title: t('Archive this survey?'), message: t('It is hidden from the list and closed to alumni. Its answers are kept, and you can unarchive it any time.'), confirmLabel: t('Archive') }))) return;
    setStatus(s, 'archived');
  };
  const unarchive = (s: Survey) => setStatus(s, 'closed');

  /** Only surveys nobody answered can be deleted. */
  const remove = async (s: Survey) => {
    if (counts[s.id]?.started) return;
    if (!(await confirmDialog({ title: t('Delete this survey?'), message: t('It has no answers yet. This cannot be undone.'), confirmLabel: t('Delete'), danger: true }))) return;
    const { error: err } = await supabase.from('surveys').delete().eq('id', s.id);
    if (err) return toast.error(friendlyError(err, 'Could not delete the survey.'));
    toast.success(tr('Survey deleted.'));
    load();
  };

  if (error) return <ErrorState message={error} />;
  if (!surveys) return <LoadingState label={t('Loading surveys...')} />;

  const current = view.mode !== 'list' ? surveys.find((s) => s.id === view.id) : undefined;
  if (view.mode === 'edit' && current)
    return (
      <SurveyEditor
        key={current.id + current.updated_at}
        survey={current}
        scope={scope}
        responseCount={counts[current.id]?.started || 0}
        onClose={() => {
          setView({ mode: 'list' });
          load();
        }}
      />
    );
  if (view.mode === 'results' && current) return <SurveyResultsView survey={current} onBack={() => setView({ mode: 'list' })} />;

  const countOf = (st: Survey['status']) => surveys.filter((s) => s.status === st).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('Surveys')}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {scope ? t('Create surveys for {program} graduates and see their answers.', { program: scope }) : t('Create surveys for any program and see the answers.')}
          </p>
        </div>
        <button onClick={() => setCreating(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-primary text-primary-foreground">
          <Plus size={16} /> {t('New survey')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Search surveys...')}
          className="flex-1 min-w-[12rem] max-w-md px-3 py-2 rounded-lg bg-input-background border border-border text-sm"
          aria-label={t('Search surveys...')}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="filter-select" aria-label={t('Status')}>
          <option value="active">{t('All (not archived)')}</option>
          <option value="open">{t('Open')} ({countOf('open')})</option>
          <option value="draft">{t('Draft')} ({countOf('draft')})</option>
          <option value="closed">{t('Closed')} ({countOf('closed')})</option>
          <option value="archived">{t('Archived')} ({countOf('archived')})</option>
        </select>
      </div>

      {list.length === 0 && (
        <div className="bg-card rounded-2xl p-8 text-center text-sm text-muted-foreground shadow-sm">
          {surveys.length === 0 ? t('No surveys yet. Press New survey to make one.') : t('No surveys match this search or filter.')}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {paged.pageItems.map((s) => {
          const c = counts[s.id] || { submitted: 0, started: 0 };
          const manage = canManage(s);
          const live = isOpenNow(s);
          return (
            <div key={s.id} className="bg-card rounded-2xl p-5 shadow-sm flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[s.status]}`}>
                  {t(s.status === 'open' && !live ? 'Scheduled' : s.status[0].toUpperCase() + s.status.slice(1))}
                </span>
                {s.required && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">{t('Required')}</span>}
                {s.anonymous && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground">{t('Anonymous')}</span>}
                {s.version > 1 && <span className="text-xs text-muted-foreground">v{s.version}</span>}
              </div>
              <div>
                <h3 className="font-semibold leading-snug">{s.title}</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {s.programs.length ? s.programs.join(', ') : t('All programs')}
                  {s.years.length ? ` · ${t('Class of')} ${s.years.join(', ')}` : ''}
                  {s.closes_at ? ` · ${t('Closes {date}', { date: fmtDate(s.closes_at) })}` : ''}
                </p>
              </div>
              <p className="text-sm">
                <b className="tabular-nums">{c.submitted}</b> {t(plural(c.submitted, 'submitted', 'submitted'))}
                {c.started > c.submitted && <span className="text-muted-foreground"> · {t('{n} in progress', { n: c.started - c.submitted })}</span>}
                {scope && s.programs.length !== 1 && <span className="text-xs text-muted-foreground"> ({t('your program only')})</span>}
              </p>
              <div className="flex flex-wrap gap-2 mt-auto">
                <button onClick={() => setView({ mode: 'results', id: s.id })} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground">
                  <BarChart3 size={14} /> {t('Results')}
                </button>
                {manage && (
                  <button onClick={() => setView({ mode: 'edit', id: s.id })} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted">
                    <Pencil size={14} /> {t('Edit')}
                  </button>
                )}
                <button onClick={() => create(`${tr('Copy of')} ${s.title}`, cloneDefinition(s.definition), s)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted">
                  <Copy size={14} /> {t('Copy')}
                </button>
                {manage && s.status !== 'open' && s.status !== 'archived' && (
                  <button onClick={() => setStatus(s, 'open')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted">
                    <Unlock size={14} /> {t('Open')}
                  </button>
                )}
                {manage && s.status === 'open' && (
                  <button onClick={() => setStatus(s, 'closed')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted">
                    <Lock size={14} /> {t('Close')}
                  </button>
                )}
                {manage && s.status !== 'archived' && (
                  <button onClick={() => archive(s)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted">
                    <Archive size={14} /> {t('Archive')}
                  </button>
                )}
                {manage && s.status === 'archived' && (
                  <button onClick={() => unarchive(s)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-muted">
                    <ArchiveRestore size={14} /> {t('Unarchive')}
                  </button>
                )}
                {/* Delete only when nobody has answered (answers are never thrown away) */}
                {manage && !c.started && (
                  <button onClick={() => remove(s)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-500/10">
                    <Trash2 size={14} /> {t('Delete')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {list.length > 0 && <Pagination {...paged} label="surveys" />}

      {creating && <NewSurvey surveys={surveys} onCancel={() => setCreating(false)} onCreate={create} />}
    </div>
  );
}

function NewSurvey({ surveys, onCancel, onCreate }: { surveys: Survey[]; onCancel: () => void; onCreate: (title: string, def: SurveyDefinition, from?: Survey) => void }) {
  const t = useT();
  const [copyId, setCopyId] = useState('');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t('New survey')}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onCancel} />
      <div className="relative w-full max-w-lg bg-card rounded-2xl shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-semibold text-lg">{t('New survey')}</h3>
          <button onClick={onCancel} className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted" aria-label={t('Close')}>
            <X size={18} />
          </button>
        </div>
        <p className="text-sm text-muted-foreground">{t('Start from a template, or copy a survey (yours or another program’s) and change it.')}</p>
        <div className="space-y-2">
          {TEMPLATES.map((tp) => (
            <button key={tp.id} onClick={() => onCreate(tp.id === 'blank' ? tr('Untitled survey') : tr(tp.title), tp.make())} className="w-full text-left rounded-xl border border-border p-3 hover:border-primary hover:bg-primary/5">
              <span className="font-semibold text-sm block">{t(tp.title)}</span>
              <span className="text-xs text-muted-foreground">{t(tp.description)}</span>
            </button>
          ))}
        </div>
        {surveys.length > 0 && (
          <div className="rounded-xl border border-border p-3 space-y-2">
            <p className="text-sm font-semibold">{t('Copy an existing survey')}</p>
            <select value={copyId} onChange={(e) => setCopyId(e.target.value)} className="w-full filter-select" aria-label={t('Copy an existing survey')}>
              <option value="">{t('Choose a survey...')}</option>
              {surveys.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.programs.length ? s.programs.join(', ') : t('All programs')})
                </option>
              ))}
            </select>
            <button
              disabled={!copyId}
              onClick={() => {
                const from = surveys.find((s) => s.id === copyId);
                if (from) onCreate(`${tr('Copy of')} ${from.title}`, cloneDefinition(from.definition), from);
              }}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-primary-foreground disabled:opacity-50"
            >
              {t('Copy and edit')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
