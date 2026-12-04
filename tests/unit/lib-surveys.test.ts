import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('@/lib/supabase', async () => (await import('../mocks/supabase')).mockModule());
import {
  newQuestion, optionsOf, isVisible, missingAnswers, surveyProblems, peoTemplate, tracerTemplate, cloneDefinition, isOpenNow,
  answerableQuestions, TEMPLATES, type SurveyDefinition,
} from '@/lib/surveys';
import { unansweredQuestions, surveyComplete, surveyApplies, ALL_QUESTIONS, SURVEY_SECTIONS } from '@/lib/survey';

afterEach(() => vi.useRealTimers());

describe('survey builder questions', () => {
  it.each([
    ['single', 2], ['multi', 2], ['dropdown', 2], ['likert', 5], ['rating', 5], ['yesno', 2],
  ] as const)('new %s question starts with %i choices and is required', (type, n) => {
    const q = newQuestion(type);
    expect(q.options).toHaveLength(n);
    expect(q.required).toBe(true);
  });
  it('a text block is not required, a matrix gets statements', () => {
    expect(newQuestion('text').required).toBe(false);
    expect(newQuestion('matrix').rows).toHaveLength(2);
  });
  it('yes/no always answers Yes or No', () => {
    expect(optionsOf({ id: 'q', type: 'yesno', label: '', options: ['x'] } as any)).toEqual(['Yes', 'No']);
  });
});

describe('show-if logic and required answers', () => {
  const def: SurveyDefinition = {
    sections: [{ id: 's', title: 'S', questions: [
      { id: 'status', type: 'single', label: 'Status', options: ['Employed', 'Unemployed'], required: true },
      { id: 'company', type: 'short', label: 'Company', required: true, showIf: { questionId: 'status', equals: 'Employed' } },
      { id: 'reasons', type: 'multi', label: 'Why', options: ['A', 'B'], required: true, allowOther: true, showIf: { questionId: 'status', equals: 'Unemployed' } },
      { id: 'grid', type: 'matrix', label: 'Rate', options: ['1', '2'], rows: ['X', 'Y'], required: true },
      { id: 'note', type: 'paragraph', label: 'Note', required: false },
      { id: 'info', type: 'text', label: 'Read me', required: false },
    ] }],
  };

  it('hides questions until their condition is met', () => {
    expect(isVisible(def.sections[0].questions[1], {})).toBe(false);
    expect(isVisible(def.sections[0].questions[1], { status: 'Employed' })).toBe(true);
    expect(isVisible({ id: 'z', type: 'short', label: '', showIf: { questionId: 'm', equals: 'A' } } as any, { m: ['A', 'B'] })).toBe(true);
  });

  it('lists only shown, required, unanswered questions', () => {
    expect(missingAnswers(def, {}).map((q) => q.id)).toEqual(['status', 'grid']);
    expect(missingAnswers(def, { status: 'Employed' }).map((q) => q.id)).toEqual(['company', 'grid']);
    expect(missingAnswers(def, { status: 'Unemployed', reasons: [], reasonsOther: 'Studying', grid: { X: '1', Y: '2' } })).toEqual([]);
    expect(missingAnswers(def, { status: 'Unemployed', reasons: ['A'], grid: { X: '1' } }).map((q) => q.id)).toEqual(['grid']);
    expect(missingAnswers(def, { status: 'Employed', company: '   ', grid: { X: '1', Y: '1' } }).map((q) => q.id)).toEqual(['company']);
  });

  it('text blocks are never answerable', () => expect(answerableQuestions(def).map((q) => q.id)).not.toContain('info'));
});

describe('surveyProblems (checks before opening a survey)', () => {
  it('a good survey has no problems', () => expect(surveyProblems({ title: 'Tracer', definition: tracerTemplate() })).toEqual([]));
  it('lists every problem', () => {
    const p = surveyProblems({ title: ' ', definition: { sections: [{ id: 's', title: '', questions: [
      { id: 'a', type: 'single', label: '', options: ['Only one'], required: true },
      { id: 'b', type: 'matrix', label: 'M', options: ['1', '2'], rows: [' '], required: true },
      { id: 'c', type: 'rating', label: 'R', options: ['1'], required: true },
    ] }] } });
    expect(p).toEqual([
      'Give the survey a title.',
      'Question 1 has no text.',
      'Question 1 needs at least 2 choices.',
      'Question 2 needs at least 1 statement.',
      'Question 3 needs at least 2 points on its scale.',
    ]);
  });
  it('needs at least one question', () => {
    expect(surveyProblems({ title: 'T', definition: { sections: [{ id: 's', title: '', questions: [] }] } })).toContain('Add at least one question.');
  });
});

describe('templates', () => {
  it('there are 3 templates and each one builds', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['blank', 'tracer', 'peo']);
    TEMPLATES.forEach((t) => expect(t.make().sections.length).toBeGreaterThan(0));
  });
  it('the PEO template keeps every question id of the BSIT PEO survey', () => {
    const ids = peoTemplate().sections.flatMap((s) => s.questions.map((q) => q.id));
    expect(ids).toEqual(ALL_QUESTIONS.map((q) => q.id));
    expect(peoTemplate().sections).toHaveLength(SURVEY_SECTIONS.length);
  });
  it('copying a survey gives new ids and keeps show-if links working', () => {
    const def = tracerTemplate();
    const copy = cloneDefinition(def);
    const oldIds = new Set(def.sections.flatMap((s) => s.questions.map((q) => q.id)));
    const qs = copy.sections.flatMap((s) => s.questions);
    expect(qs.some((q) => oldIds.has(q.id))).toBe(false);
    const status = qs[0].id;
    expect(qs.filter((q) => q.showIf).every((q) => q.showIf!.questionId === status)).toBe(true);
  });
});

describe('isOpenNow', () => {
  it('checks status and opening/closing dates', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-02T00:00:00Z'));
    expect(isOpenNow({ status: 'open', opens_at: null, closes_at: null } as any)).toBe(true);
    expect(isOpenNow({ status: 'draft', opens_at: null, closes_at: null } as any)).toBe(false);
    expect(isOpenNow({ status: 'open', opens_at: '2026-12-10T00:00:00Z', closes_at: null } as any)).toBe(false);
    expect(isOpenNow({ status: 'open', opens_at: null, closes_at: '2026-12-01T00:00:00Z' } as any)).toBe(false);
  });
});

describe('BSIT PEO survey', () => {
  it('applies only to BSIT', () => {
    expect(surveyApplies('BSIT')).toBe(true);
    expect(surveyApplies('BEED')).toBe(false);
    expect(surveyComplete({ course: 'BEED' })).toBe(true);
    expect(surveyComplete({ course: 'BSIT' })).toBe(false);
    expect(surveyComplete({ course: 'BSIT', peoSurvey: { answers: {}, completedAt: '2026-01-01' } })).toBe(true);
  });
  it('optional text questions are never required; months accepts 0', () => {
    const all = Object.fromEntries(ALL_QUESTIONS.map((q) => [q.id, q.kind === 'multi' ? ['x'] : q.kind === 'months' ? '0' : 'Yes']));
    expect(unansweredQuestions(all)).toEqual([]);
    const { monthsToFirstJob, firstJobPosition, ...rest } = all;
    expect(unansweredQuestions(rest).map((q) => q.id)).toEqual(['monthsToFirstJob']);
    expect(unansweredQuestions({ ...all, strengths: [], strengthsOther: 'Grit' })).toEqual([]);
  });
});
