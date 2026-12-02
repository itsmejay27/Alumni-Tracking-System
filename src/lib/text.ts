/**
 * Capitalizes the first letter of each word and lowercases the rest, for names typed in
 * any case: "jUAN dela cruz" -> "Juan Dela Cruz". Keeps "Ma." / "Jr." style dots and
 * hyphenated or apostrophe names ("Anne-Marie", "O'Neil").
 * keepCase only raises first letters, so "IT specialist" stays "IT Specialist".
 */
export function capitalizeWords(value: string, keepCase = false): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  const out = (keepCase ? clean : clean.toLowerCase()).replace(/(^|[\s\-'’.(])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
  // Titles keep small joining words lowercase: "Master in IT", "Bachelor of Science in ..."
  return keepCase ? out.replace(/ (In|Of|And|The|For|On|At|To|Major) /g, (m) => m.toLowerCase()) : out;
}

/**
 * The exact Facebook profile address from a pasted Facebook link, or null when the text is not a
 * Facebook link (a name can't be turned into a profile). Accepts facebook.com, m./web./mbasic.,
 * fb.com and fb.me links: usernames, profile.php?id=…, people/…/id and share/… links.
 */
export function facebookProfileUrl(value: string | null | undefined): string | null {
  const v = (value || '').trim();
  const link = v.match(/^(?:https?:\/\/)?(?:www\.|m\.|web\.|mbasic\.|touch\.)?(?:facebook\.com|fb\.com|fb\.me)\/(.+)$/i);
  if (!link) return null;
  const path = link[1].split(/[?#]/)[0].replace(/\/+$/, '');
  if (/^profile\.php$/i.test(path)) {
    const id = v.match(/[?&]id=(\d+)/);
    return id ? `https://www.facebook.com/profile.php?id=${id[1]}` : null;
  }
  if (!path || /^(login|search|groups|pages|watch|marketplace|photo\.php|events)(\/|$)/i.test(path)) return null;
  return /^[A-Za-z0-9.\-_/%]+$/.test(path) ? `https://www.facebook.com/${path}` : null;
}

/** A Facebook people search for a name (needs a Facebook login and may show several people). */
export const facebookSearchUrl = (name: string) => `https://www.facebook.com/search/people/?q=${encodeURIComponent(name.trim())}`;

export type FeedbackTone = 'Negative' | 'Positive' | 'Neutral';

// Simple word lists (English and Filipino) used to sort feedback for review. It is a guide for
// staff, not a judgment: anything with a negative word is shown under "Negative".
const NEGATIVE = [
  'bad', 'poor', 'worst', 'terrible', 'slow', 'difficult', 'hard', 'problem*', 'issue*', 'lack', 'lacking', 'outdated',
  'not good', 'no help', 'useless', 'disappoint*', 'complain*', 'unfair', 'rude', 'confusing', 'broken', 'error*', 'late', 'expensive',
  'pangit', 'hindi maganda', 'di maganda', 'mabagal', 'mahirap', 'kulang', 'sira', 'walang kwenta', 'nakakainis', 'bulok', 'magulo', 'luma',
];
const POSITIVE = [
  'good', 'great', 'excellent', 'helpful', 'thank*', 'love', 'nice', 'best', 'amazing', 'well done', 'satisfied', 'grateful', 'easy',
  'maganda', 'mahusay', 'salamat', 'magaling', 'masaya', 'ayos', 'malaking tulong', 'nakatulong',
];
// Whole words only ("hard" does not match "hardware"); a trailing * also matches longer words
const hasWord = (text: string, words: string[]) =>
  words.some((w) => {
    const stem = w.endsWith('*');
    const body = (stem ? w.slice(0, -1) : w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}])${body}${stem ? '' : '(?![\\p{L}])'}`, 'iu').test(text);
  });

/** Sorts a piece of feedback into Negative / Positive / Neutral for the staff review filter. */
export function feedbackTone(text: string | null | undefined): FeedbackTone {
  const t = (text || '').toLowerCase();
  if (!t.trim()) return 'Neutral';
  if (hasWord(t, NEGATIVE)) return 'Negative';
  if (hasWord(t, POSITIVE)) return 'Positive';
  return 'Neutral';
}

/** Picks the singular or plural text for a count: plural(1, 'graduate', 'graduates') -> 'graduate'. */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * A share as a percentage with up to 2 decimals, so small shares don't show as 0%:
 * percent(7, 1912) -> "0.37", percent(1, 4) -> "25", percent(1, 3) -> "33.33". 0 when d is 0.
 */
export const percent = (n: number, d: number) => (d ? String(Number(((n / d) * 100).toFixed(2))) : '0');
