import { describe, it, expect, vi, afterEach } from 'vitest';
import { mdy, todayIso, serviceLength, formatMonths } from '@/lib/dates';
import { salaryInPesos, USD_TO_PHP } from '@/lib/money';

afterEach(() => vi.useRealTimers());

describe('dates', () => {
  it.each([['2026-10-28', '10/28/2026'], ['2026-03', '3/2026'], ['', ''], [null, ''], ['not a date', 'not a date']])(
    'mdy(%s) = %s', (input, out) => expect(mdy(input as any)).toBe(out));

  it('todayIso uses local date in YYYY-MM-DD', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 5, 10));
    expect(todayIso()).toBe('2026-01-05');
  });

  it.each([
    ['2024-01-15', '2025-04-15', '1 year 3 months'],
    ['2024-01', '2026-01', '2 years'],
    ['2025-05-20', '2025-06-10', 'Less than a month'],
    ['2025-01-01', '2025-02-01', '1 month'],
    ['2026-01-01', '2025-01-01', ''],
    ['', '2025-01-01', ''],
  ])('serviceLength(%s, %s) = "%s"', (a, b, out) => expect(serviceLength(a, b)).toBe(out));

  it('an empty end date counts up to today (current job)', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 2));
    expect(serviceLength('2025-12-02')).toBe('1 year');
  });

  it.each([[15, '1 year 3 months'], [0, 'Less than a month'], [24, '2 years'], [1, '1 month'], [-1, '']])('formatMonths(%i)', (n, out) =>
    expect(formatMonths(n)).toBe(out));
});

describe('salaryInPesos', () => {
  it('leaves peso salaries unchanged', () => {
    expect(salaryInPesos('₱25,000 - ₱30,000/month')).toBe('₱25,000 - ₱30,000/month');
    expect(salaryInPesos('')).toBe('');
  });
  it('converts dollars to pesos at the fixed rate', () => {
    expect(USD_TO_PHP).toBe(58);
    expect(salaryInPesos('$8 to $9/hour')).toBe('₱464 to ₱522/hour (approx.)');
    expect(salaryInPesos('USD 1,000/month')).toBe('₱58,000/month (approx.)');
    expect(salaryInPesos('$2k/month')).toBe('₱116,000/month (approx.)');
  });
});
