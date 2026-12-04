import { describe, it, expect } from 'vitest';
import { capitalizeWords, facebookProfileUrl, facebookSearchUrl, feedbackTone, plural, percent } from '@/lib/text';

describe('capitalizeWords (name formatting)', () => {
  it.each([
    ['jUAN dela cruz', 'Juan Dela Cruz'],
    ['  maria   santos  ', 'Maria Santos'],
    ["anne-marie o'neil", "Anne-Marie O'Neil"],
    ['ma. teresa jr.', 'Ma. Teresa Jr.'],
    ['ÑOÑO núñez', 'Ñoño Núñez'],
  ])('"%s" -> "%s"', (input, out) => expect(capitalizeWords(input)).toBe(out));

  it('keepCase keeps acronyms and lowercases joining words in titles', () => {
    expect(capitalizeWords('IT specialist', true)).toBe('IT Specialist');
    expect(capitalizeWords('Bachelor Of Science In Information Technology', true)).toBe('Bachelor of Science in Information Technology');
  });
});

describe('facebookProfileUrl', () => {
  it.each([
    ['facebook.com/juan.delacruz', 'https://www.facebook.com/juan.delacruz'],
    ['https://m.facebook.com/juan.delacruz/', 'https://www.facebook.com/juan.delacruz'],
    ['https://www.facebook.com/profile.php?id=10001234', 'https://www.facebook.com/profile.php?id=10001234'],
    ['fb.com/juan?ref=share', 'https://www.facebook.com/juan'],
  ])('%s -> %s', (input, out) => expect(facebookProfileUrl(input)).toBe(out));

  it.each(['Juan Dela Cruz', '', null, 'https://www.facebook.com/login', 'https://www.facebook.com/groups/omsu', 'https://example.com/juan', 'facebook.com/profile.php'])(
    'rejects %s', (input) => expect(facebookProfileUrl(input as any)).toBeNull());

  it('builds a people-search link for a name', () => {
    expect(facebookSearchUrl(' Juan Dela Cruz ')).toBe('https://www.facebook.com/search/people/?q=Juan%20Dela%20Cruz');
  });
});

describe('feedbackTone (feedback sorting)', () => {
  it.each([
    ['The system is very slow', 'Negative'],
    ['Mabagal ang internet sa lab', 'Negative'],
    ['There were problems with enrollment', 'Negative'],
    ['Great program, thank you!', 'Positive'],
    ['Salamat po, malaking tulong', 'Positive'],
    ['Add more cloud subjects', 'Neutral'],
    ['', 'Neutral'],
    ['I work with hardware', 'Neutral'],
    ['Good teachers but outdated laboratory', 'Negative'],
  ])('"%s" is %s', (text, tone) => expect(feedbackTone(text)).toBe(tone));
});

describe('plural and percent', () => {
  it('plural', () => {
    expect(plural(1, 'graduate', 'graduates')).toBe('graduate');
    expect(plural(0, 'graduate', 'graduates')).toBe('graduates');
    expect(plural(5, 'graduate', 'graduates')).toBe('graduates');
  });
  it.each([[7, 1912, '0.37'], [1, 4, '25'], [1, 3, '33.33'], [5, 0, '0'], [10, 10, '100']])('percent(%i, %i) = %s', (n, d, out) =>
    expect(percent(n, d)).toBe(out));
});
