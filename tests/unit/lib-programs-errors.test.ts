import { describe, it, expect, vi } from 'vitest';
import { passwordStrength, programName, roleLabel, jobLevelLabel, PROGRAMS, ROLE_LABELS, EMPLOYMENT_STATUSES, EMPLOYER_TYPES, INDUSTRIES } from '@/lib/programs';
import { friendlyError, functionError } from '@/lib/errors';
import { withCaptcha, captchaEnabled } from '@/lib/captcha';

describe('programs and roles', () => {
  it('has the 5 OMSU programs with unique codes and colours', () => {
    expect(PROGRAMS.map((p) => p.code)).toEqual(['BSIT', 'BSBA-FM', 'BEED', 'BSBA-OM', 'BSOA']);
    expect(new Set(PROGRAMS.map((p) => p.color)).size).toBe(5);
  });
  it('programName and roleLabel', () => {
    expect(programName('BSIT')).toBe('BS in Information Technology');
    expect(programName('XYZ')).toBe('XYZ');
    expect(roleLabel('admin.bsit')).toBe('BSIT Program Chair');
    expect(roleLabel('admin')).toBe('Alumni Affairs');
    expect(roleLabel('alumni')).toBe('Alumni');
    expect(Object.keys(ROLE_LABELS)).toHaveLength(8);
  });
  it('jobLevelLabel adds the plain-language help', () => {
    expect(jobLevelLabel('Supervisory')).toMatch(/^Supervisory — You lead a small team/);
    expect(jobLevelLabel('Other')).toBe('Other');
  });
  it('choice lists', () => {
    expect(EMPLOYMENT_STATUSES).toContain('Self-Employed');
    expect(EMPLOYER_TYPES).toContain('Government');
    expect(INDUSTRIES[INDUSTRIES.length - 1]).toBe('Other');
  });
});

describe('passwordStrength', () => {
  it.each([
    ['abc', 'Weak'],
    ['password', 'Weak'],
    ['Password1', 'Medium'],
    ['Password12345', 'Strong'],
    ['Pass word!2', 'Strong'],
    ['', 'Weak'],
  ])('"%s" is %s', (pw, label) => expect(passwordStrength(pw).label).toBe(label));
});

describe('friendlyError (messages users see)', () => {
  it.each([
    [new Error('Failed to fetch'), /internet connection/],
    [{ message: 'JWT expired' }, /session has ended/],
    [{ message: 'new row violates row-level security policy', code: '42501' }, /not allowed to do this/],
    [{ message: 'duplicate key value', code: '23505' }, /already exists/],
    [{ message: 'null value in column', code: '23502' }, /required field is empty/],
    [{ message: 'Payload too large' }, /file is too large/],
    [{ message: 'Too many requests', code: '429' }, /Too many tries/],
    [{ message: 'invalid input syntax for type date' }, /not in the right format/],
    [{ message: 'weird thing' }, /Details: weird thing/],
  ])('%o', (err, re) => expect(friendlyError(err)).toMatch(re));

  it('puts what failed first', () => {
    expect(friendlyError(new Error('Failed to fetch'), 'Could not save your profile.')).toBe(
      'Could not save your profile. Please check your internet connection and try again.');
  });

  it('functionError reads the message sent by the server function', async () => {
    const err = { context: { json: async () => ({ error: 'Daily limit reached.' }) } };
    expect(await functionError(err, 'Could not explain the job.')).toBe('Could not explain the job. Daily limit reached.');
    expect(await functionError({ message: 'Failed to fetch', context: { json: async () => { throw new Error(); } } })).toMatch(/internet/);
  });
});

describe('bot check', () => {
  it('only adds a token when the bot check is turned on', () => {
    expect(withCaptcha({ a: 1 }, 'tok')).toEqual(captchaEnabled ? { a: 1, captchaToken: 'tok' } : { a: 1 });
    expect(withCaptcha({ a: 1 }, null)).toEqual({ a: 1 });
  });
});
