/**
 * Custom surveys. Staff build surveys from questions (like a simple Google Forms); alumni answer
 * the open surveys meant for their program and graduation year. Surveys live in the `surveys`
 * table and answers in `survey_responses` (one per graduate per survey).
 */
import { supabase } from './supabase';
import { tr } from './preferences';
import { LIKERT, SATISFACTION, SURVEY_SECTIONS } from './survey';

export type QuestionType =
  | 'short'
  | 'paragraph'
  | 'single'
  | 'dropdown'
  | 'multi'
  | 'likert'
  | 'rating'
  | 'matrix'
  | 'number'
  | 'date'
  | 'yesno'
  | 'text';

export interface SurveyQuestion {
  id: string;
  type: QuestionType;
  label: string;
  help?: string;
  required?: boolean;
  /** Choices (single, dropdown, multi) or the scale (likert, rating, matrix) */
  options?: string[];
  /** single / multi: adds "Other: ___" */
  allowOther?: boolean;
  /** single: an extra text box under the choices, e.g. "If yes, please specify" */
  specify?: string;
  /** matrix: the statements rated on the scale */
  rows?: string[];
  /** number */
  min?: number;
  max?: number;
  suffix?: string;
  /** Show this question only when another question has this answer */
  showIf?: { questionId: string; equals: string };
}

export interface SurveySection {
  id: string;
  title: string;
  description?: string;
  questions: SurveyQuestion[];
}

export interface SurveyDefinition {
  sections: SurveySection[];
}

export type SurveyStatus = 'draft' | 'open' | 'closed' | 'archived';

export interface Survey {
  id: string;
  title: string;
  description: string;
  /** Empty = every program */
  programs: string[];
  /** Graduation years; empty = every year */
  years: number[];
  status: SurveyStatus;
  opens_at: string | null;
  closes_at: string | null;
  required: boolean;
  anonymous: boolean;
  editable: boolean;
  definition: SurveyDefinition;
  version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Answers keyed by question id. multi: string[]; matrix: { [row]: choice }; "Other"/specify text: `${id}Other`. */
export type Answers = Record<string, unknown>;

export interface SurveyResponse {
  id: string;
  survey_id: string;
  answers: Answers;
  submitted_at: string | null;
  updated_at: string;
  version: number;
}

export const QUESTION_TYPES: { type: QuestionType; label: string; hint: string }[] = [
  { type: 'short', label: 'Short answer', hint: 'One line of text' },
  { type: 'paragraph', label: 'Paragraph', hint: 'Longer text' },
  { type: 'single', label: 'One choice', hint: 'Pick one (radio buttons)' },
  { type: 'dropdown', label: 'Dropdown', hint: 'Pick one from a list' },
  { type: 'multi', label: 'Checkboxes', hint: 'Pick all that apply' },
  { type: 'likert', label: 'Agree–disagree scale', hint: 'Strongly disagree … Strongly agree' },
  { type: 'rating', label: 'Rating', hint: 'e.g. 1 to 5 with labels' },
  { type: 'matrix', label: 'Grid', hint: 'Several statements on the same scale' },
  { type: 'number', label: 'Number', hint: 'e.g. months, salary' },
  { type: 'date', label: 'Date', hint: 'A calendar date' },
  { type: 'yesno', label: 'Yes / No', hint: 'Two buttons' },
  { type: 'text', label: 'Text or instructions', hint: 'No answer, just text' },
];

/** Types whose answers are picked from `options` (shown as one choice). */
export const CHOICE_TYPES: QuestionType[] = ['single', 'dropdown', 'likert', 'rating', 'yesno'];
/** Scales with an order, so an average score makes sense (1 = first option). */
export const SCALE_TYPES: QuestionType[] = ['likert', 'rating', 'matrix'];

export const OTHER = (id: string) => `${id}Other`;
export const newId = (prefix = 'q') => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

export const YES_NO = ['Yes', 'No'];
export const DEFAULT_LIKERT = [...LIKERT];
export const DEFAULT_RATING = ['1 - Very poor', '2 - Poor', '3 - Fair', '4 - Good', '5 - Excellent'];

/** A new question of a type, with sensible starting choices. */
export function newQuestion(type: QuestionType): SurveyQuestion {
  const q: SurveyQuestion = { id: newId(), type, label: '', required: type !== 'text' };
  if (type === 'single' || type === 'dropdown' || type === 'multi') q.options = ['Option 1', 'Option 2'];
  if (type === 'likert') q.options = [...DEFAULT_LIKERT];
  if (type === 'rating') q.options = [...DEFAULT_RATING];
  if (type === 'matrix') {
    q.options = [...DEFAULT_LIKERT];
    q.rows = ['Statement 1', 'Statement 2'];
  }
  if (type === 'yesno') q.options = [...YES_NO];
  return q;
}

/** The options a question is answered from (yes/no always Yes, No). */
export const optionsOf = (q: SurveyQuestion) => (q.type === 'yesno' ? YES_NO : q.options || []);

const isEmpty = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);

/** Whether a question is shown, given the answers so far ("Show if" logic). */
export function isVisible(q: SurveyQuestion, answers: Answers): boolean {
  if (!q.showIf?.questionId) return true;
  const v = answers[q.showIf.questionId];
  return Array.isArray(v) ? v.includes(q.showIf.equals) : String(v ?? '') === q.showIf.equals;
}

/** Required questions that are shown and still have no answer. */
export function missingAnswers(def: SurveyDefinition, answers: Answers): SurveyQuestion[] {
  return def.sections
    .flatMap((s) => s.questions)
    .filter((q) => q.required && q.type !== 'text' && isVisible(q, answers))
    .filter((q) => {
      const v = answers[q.id];
      if (q.type === 'multi') return isEmpty(v) && isEmpty(answers[OTHER(q.id)]);
      if (q.type === 'matrix') {
        const m = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
        return (q.rows || []).some((r) => isEmpty(m[r]));
      }
      return isEmpty(v);
    });
}

export const answerableQuestions = (def: SurveyDefinition) => def.sections.flatMap((s) => s.questions).filter((q) => q.type !== 'text');

/** Problems that stop a survey from being opened to alumni. */
export function surveyProblems(s: Pick<Survey, 'title' | 'definition'>): string[] {
  const out: string[] = [];
  if (!s.title.trim()) out.push(tr('Give the survey a title.'));
  const qs = s.definition.sections.flatMap((x) => x.questions);
  if (!qs.some((q) => q.type !== 'text')) out.push(tr('Add at least one question.'));
  qs.forEach((q, i) => {
    const n = i + 1;
    if (!q.label.trim()) out.push(tr('Question {n} has no text.', { n }));
    if ((q.type === 'single' || q.type === 'dropdown' || q.type === 'multi') && (q.options || []).filter((o) => o.trim()).length < 2)
      out.push(tr('Question {n} needs at least 2 choices.', { n }));
    if ((q.type === 'likert' || q.type === 'rating' || q.type === 'matrix') && (q.options || []).filter((o) => o.trim()).length < 2)
      out.push(tr('Question {n} needs at least 2 points on its scale.', { n }));
    if (q.type === 'matrix' && !(q.rows || []).some((r) => r.trim())) out.push(tr('Question {n} needs at least 1 statement.', { n }));
  });
  return out;
}

// ---------- Templates ----------

/** The BSIT PEO survey (Ma'am Faye's questionnaire) in the survey-builder format. Question ids are
 *  kept, so answers given before the builder existed still match. */
export function peoTemplate(): SurveyDefinition {
  return {
    sections: SURVEY_SECTIONS.map((sec, i) => ({
      id: `s${i + 1}`,
      title: sec.title,
      questions: sec.questions.map((q): SurveyQuestion => {
        switch (q.kind) {
          case 'text':
            return { id: q.id, type: 'short', label: q.label, help: q.placeholder, required: !q.optional };
          case 'months':
            return { id: q.id, type: 'number', label: q.label, min: 0, max: 600, suffix: 'months (0 if hired right after graduation)', required: true };
          case 'yesno':
            return { id: q.id, type: 'yesno', label: q.label, required: true };
          case 'likert':
            return { id: q.id, type: 'likert', label: q.label, options: [...LIKERT], required: true };
          case 'scale':
            return { id: q.id, type: 'rating', label: q.label, options: [...SATISFACTION], required: true };
          case 'single':
            return { id: q.id, type: 'single', label: q.label, options: q.options, specify: q.specify, required: true };
          case 'multi':
            return { id: q.id, type: 'multi', label: q.label, options: q.options, allowOther: true, required: true };
        }
      }),
    })),
  };
}

/** A short CHED-style graduate tracer study to start from. */
export function tracerTemplate(): SurveyDefinition {
  const status = newId();
  const s = (title: string, questions: SurveyQuestion[], description?: string): SurveySection => ({ id: newId('s'), title, description, questions });
  return {
    sections: [
      s('Employment', [
        { id: status, type: 'single', label: 'What is your present employment status?', options: ['Employed', 'Self-employed', 'Unemployed', 'Never employed'], required: true },
        { id: newId(), type: 'number', label: 'How long did it take you to land your first job after graduation?', min: 0, max: 600, suffix: 'months', required: true, showIf: { questionId: status, equals: 'Employed' } },
        { id: newId(), type: 'yesno', label: 'Is your current job related to your course?', required: true, showIf: { questionId: status, equals: 'Employed' } },
        { id: newId(), type: 'single', label: 'Type of employer', options: ['Government', 'Private', 'NGO/INGO', 'Self-employed / own business'], required: true, showIf: { questionId: status, equals: 'Employed' } },
        {
          id: newId(),
          type: 'multi',
          label: 'Reasons for not being employed (select all that apply)',
          options: ['Further study', 'Family concern', 'Health-related', 'Lack of work experience', 'No job opportunity', 'Did not look for a job'],
          allowOther: true,
          required: true,
          showIf: { questionId: status, equals: 'Unemployed' },
        },
      ]),
      s('Your program', [
        {
          id: newId(),
          type: 'matrix',
          label: 'How useful were these in your work?',
          options: ['Not useful', 'Slightly useful', 'Useful', 'Very useful'],
          rows: ['Communication skills', 'Human relations skills', 'Information technology skills', 'Problem-solving skills', 'Critical thinking skills'],
          required: true,
        },
        { id: newId(), type: 'rating', label: 'Overall, how satisfied are you with your program?', options: [...SATISFACTION], required: true },
        { id: newId(), type: 'paragraph', label: 'Suggestions to improve the program', required: false },
      ]),
    ],
  };
}

export const TEMPLATES: { id: string; title: string; description: string; make: () => SurveyDefinition }[] = [
  { id: 'blank', title: 'Blank survey', description: 'Start from nothing', make: () => ({ sections: [{ id: newId('s'), title: 'Section 1', questions: [] }] }) },
  { id: 'tracer', title: 'Graduate tracer basics', description: 'Employment, first job, job related to course, program usefulness', make: tracerTemplate },
  { id: 'peo', title: 'BSIT PEO survey', description: "Program Educational Objectives questionnaire (BSIT Program Chair)", make: peoTemplate },
];

/** Gives every question and section a new id (used when copying a survey). Show-if links follow. */
export function cloneDefinition(def: SurveyDefinition): SurveyDefinition {
  const map = new Map<string, string>();
  def.sections.forEach((s) => s.questions.forEach((q) => map.set(q.id, newId())));
  return {
    sections: def.sections.map((s) => ({
      ...s,
      id: newId('s'),
      questions: s.questions.map((q) => ({
        ...q,
        id: map.get(q.id)!,
        showIf: q.showIf ? { ...q.showIf, questionId: map.get(q.showIf.questionId) || q.showIf.questionId } : undefined,
      })),
    })),
  };
}

// ---------- Data ----------

/** Whether a survey is open right now (status and dates). */
export const isOpenNow = (s: Pick<Survey, 'status' | 'opens_at' | 'closes_at'>) =>
  s.status === 'open' && (!s.opens_at || new Date(s.opens_at) <= new Date()) && (!s.closes_at || new Date(s.closes_at) > new Date());

/** Surveys the signed-in user may see (staff: their surveys; alumni: open ones for them and ones they answered). */
export async function fetchSurveys(): Promise<Survey[]> {
  const { data, error } = await supabase.from('surveys').select('*').order('updated_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Survey[];
}

export async function fetchMyResponses(): Promise<SurveyResponse[]> {
  const { data, error } = await supabase.from('survey_responses').select('id, survey_id, answers, submitted_at, updated_at, version');
  if (error) throw error;
  return (data || []) as SurveyResponse[];
}

/** Saves the graduate's answers; with submit, marks the survey as answered. */
export async function saveMyResponse(surveyId: string, answers: Answers, submit: boolean) {
  const row: Record<string, unknown> = { survey_id: surveyId, answers, updated_at: new Date().toISOString() };
  if (submit) row.submitted_at = new Date().toISOString();
  const { error } = await supabase.from('survey_responses').upsert(row, { onConflict: 'survey_id,user_id' });
  if (error) throw error;
}

export interface ResultRow {
  response_id: string;
  name: string | null;
  course: string | null;
  year: number | null;
  answers: Answers;
  submitted_at: string | null;
  updated_at: string;
  version: number;
}

export async function fetchResults(surveyId: string): Promise<ResultRow[]> {
  const { data, error } = await supabase.rpc('survey_results', { p_survey: surveyId });
  if (error) throw error;
  return (data || []) as ResultRow[];
}

export async function fetchResponseCounts(): Promise<Record<string, { submitted: number; started: number }>> {
  const { data, error } = await supabase.rpc('survey_response_counts');
  if (error) throw error;
  const out: Record<string, { submitted: number; started: number }> = {};
  (data || []).forEach((r: { survey_id: string; submitted: number; started: number }) => (out[r.survey_id] = { submitted: r.submitted, started: r.started }));
  return out;
}
