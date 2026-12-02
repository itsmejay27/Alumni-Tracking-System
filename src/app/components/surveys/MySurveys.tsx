import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardList, Clock, Loader2, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { tr, useT } from '@/lib/preferences';
import { friendlyError } from '@/lib/errors';
import { plural } from '@/lib/text';
import { confirmDialog } from '../ConfirmDialog';
import { LoadingState, ErrorState } from '../DataState';
import { Answers, Survey, SurveyResponse, answerableQuestions, fetchMyResponses, fetchSurveys, isOpenNow, isVisible, missingAnswers, saveMyResponse } from '@/lib/surveys';
import { SurveyForm } from './SurveyForm';
import { useLiveReload } from '@/lib/live';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Surveys for the signed-in graduate, and their answers. */
export function useMySurveys() {
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [responses, setResponses] = useState<SurveyResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // quiet: a live refresh keeps what is on screen (no loading state), so an open form stays put
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [s, r] = await Promise.all([fetchSurveys(), fetchMyResponses()]);
      setSurveys(s);
      setResponses(r);
      setError('');
    } catch (err) {
      setError(friendlyError(err, 'Could not load the surveys.'));
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveReload(['surveys'], () => load(true));
  const byId = useMemo(() => new Map(responses.map((r) => [r.survey_id, r])), [responses]);
  /** Required surveys open now that the graduate has not submitted */
  const requiredPending = surveys.filter((s) => s.required && isOpenNow(s) && !byId.get(s.id)?.submitted_at);
  return { surveys, responses: byId, loading, error, reload: load, requiredPending };
}

/** "Surveys" page for alumni: open surveys meant for them, and the ones they answered. */
export function MySurveys({ openSurveyId, onOpenChange }: { openSurveyId?: string | null; onOpenChange?: (id: string | null) => void }) {
  const t = useT();
  const { surveys, responses, loading, error, reload } = useMySurveys();
  const [localOpen, setLocalOpen] = useState<string | null>(null);
  const openId = openSurveyId !== undefined ? openSurveyId : localOpen;
  const setOpen = (id: string | null) => (onOpenChange ? onOpenChange(id) : setLocalOpen(id));

  if (loading) return <LoadingState label={t('Loading surveys...')} />;
  if (error) return <ErrorState message={error} />;

  const open = surveys.find((s) => s.id === openId);
  if (open) {
    return (
      <SurveyRunner
        survey={open}
        response={responses.get(open.id)}
        onBack={() => {
          setOpen(null);
          reload();
        }}
      />
    );
  }

  const current = surveys.filter((s) => isOpenNow(s));
  const past = surveys.filter((s) => !isOpenNow(s) && responses.has(s.id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('Surveys')}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t('Short surveys from your program and the Alumni Affairs Office. Your answers help improve OMSU programs.')}</p>
      </div>
      {current.length === 0 && (
        <div className="bg-card rounded-2xl p-8 text-center text-sm text-muted-foreground shadow-sm">
          <ClipboardList className="mx-auto mb-2 text-muted-foreground" />
          {t('There are no open surveys for you right now.')}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {current.map((s) => (
          <SurveyCard key={s.id} survey={s} response={responses.get(s.id)} onOpen={() => setOpen(s.id)} />
        ))}
      </div>
      {past.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{t('Closed surveys you answered')}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {past.map((s) => (
              <SurveyCard key={s.id} survey={s} response={responses.get(s.id)} onOpen={() => setOpen(s.id)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SurveyCard({ survey: s, response, onOpen }: { survey: Survey; response?: SurveyResponse; onOpen: () => void }) {
  const t = useT();
  const total = answerableQuestions(s.definition).length;
  const status = response?.submitted_at
    ? { text: t('Submitted {date}', { date: fmtDate(response.submitted_at) }), cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' }
    : response
      ? { text: t('In progress'), cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' }
      : { text: t('Not answered'), cls: 'bg-muted text-muted-foreground' };
  const action = !isOpenNow(s) ? t('View my answers') : response?.submitted_at ? (s.editable ? t('View or change answers') : t('View my answers')) : response ? t('Continue') : t('Start survey');
  return (
    <div className="bg-card rounded-2xl p-5 shadow-sm flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${status.cls}`}>{status.text}</span>
        {s.required && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">{t('Required')}</span>}
        {s.anonymous && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground">{t('Anonymous')}</span>}
      </div>
      <div>
        <h3 className="font-semibold leading-snug">{s.title}</h3>
        {s.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{s.description}</p>}
      </div>
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Clock size={13} /> {t(plural(total, '{n} question', '{n} questions'), { n: total })}
        {s.closes_at && isOpenNow(s) && ` · ${t('Open until {date}', { date: fmtDate(s.closes_at) })}`}
      </p>
      <button onClick={onOpen} className="mt-auto self-start px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-primary-foreground">
        {action}
      </button>
    </div>
  );
}

/** Answering one survey: save for later, or submit when every required question is answered. */
export function SurveyRunner({ survey: s, response, onBack }: { survey: Survey; response?: SurveyResponse; onBack: () => void }) {
  const t = useT();
  const [answers, setAnswers] = useState<Answers>(response?.answers || {});
  const [busy, setBusy] = useState<'save' | 'submit' | null>(null);
  const [showMissing, setShowMissing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const canEdit = isOpenNow(s) && (!response?.submitted_at || s.editable);
  const missing = missingAnswers(s.definition, answers);
  const shown = answerableQuestions(s.definition).filter((q) => isVisible(q, answers));
  const done = shown.length - missingAnswers({ sections: [{ id: 'all', title: '', questions: shown.map((q) => ({ ...q, required: true })) }] }, answers).length;

  const change = (next: Answers) => {
    setAnswers(next);
    setDirty(true);
  };
  const back = async () => {
    if (dirty && canEdit && !(await confirmDialog({ title: t('Leave without saving?'), message: t('Your new answers will be lost. Press Save for later to keep them.'), confirmLabel: t('Leave'), danger: true }))) return;
    onBack();
  };
  const save = async (submit: boolean) => {
    if (submit && missing.length) {
      setShowMissing(true);
      toast.error(tr(plural(missing.length, 'Please answer {n} more required question.', 'Please answer {n} more required questions.'), { n: missing.length }));
      document.querySelector(`[data-question="${missing[0].id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setBusy(submit ? 'submit' : 'save');
    try {
      await saveMyResponse(s.id, answers, submit);
      setDirty(false);
      toast.success(submit ? tr('Thank you! Your answers were submitted.') : tr('Saved. You can finish later.'));
      if (submit) onBack();
    } catch (err) {
      toast.error(friendlyError(err, 'Could not save your answers.'));
    }
    setBusy(null);
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <button onClick={back} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft size={15} /> {t('All surveys')}
      </button>
      <div className="bg-card rounded-2xl p-5 sm:p-7 shadow-sm space-y-3">
        <h1 className="text-xl font-bold">{s.title}</h1>
        {s.description && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{s.description}</p>}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-2 rounded-full bg-border overflow-hidden" aria-hidden>
            <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${shown.length ? Math.round((done / shown.length) * 100) : 0}%` }} />
          </div>
          <span className="text-xs font-semibold tabular-nums">
            {done} / {shown.length} {t('answered')}
          </span>
        </div>
        {response?.submitted_at && (
          <p className="text-xs text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 size={14} />
            {canEdit ? t('Submitted {date}. You can still change your answers and submit again.', { date: fmtDate(response.submitted_at) }) : t('Submitted {date}.', { date: fmtDate(response.submitted_at) })}
          </p>
        )}
        {!isOpenNow(s) && <p className="text-xs text-muted-foreground">{t('This survey is closed. Your answers are shown read only.')}</p>}
        {s.anonymous && <p className="text-xs text-muted-foreground">{t('This survey is anonymous: staff see the answers without your name.')}</p>}
      </div>
      <div className="bg-card rounded-2xl p-5 sm:p-7 shadow-sm">
        <SurveyForm definition={s.definition} answers={answers} onChange={change} missing={showMissing ? missing.map((q) => q.id) : []} readOnly={!canEdit} />
      </div>
      {canEdit && (
        <div className="flex flex-wrap justify-end gap-2 sticky bottom-3">
          <button
            onClick={() => save(false)}
            disabled={!!busy}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-border bg-card hover:bg-muted disabled:opacity-60"
          >
            {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {t('Save for later')}
          </button>
          <button
            onClick={() => save(true)}
            disabled={!!busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-primary text-primary-foreground disabled:opacity-60"
          >
            {busy === 'submit' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {response?.submitted_at ? t('Submit again') : t('Submit')}
          </button>
        </div>
      )}
    </div>
  );
}
