import { describe, expect, it } from 'vitest';
import { formatMoneyDraft, formatMoneyValue, parseMoneyDraft } from './money-input';

describe('formatMoneyDraft', () => {
  it('groups thousands while keeping the caret on the inserted digit', () => {
    // Typing `4` at the end of `123` -> `1,234` with caret at end (5).
    expect(formatMoneyDraft('1234', 4)).toEqual({ text: '1,234', caret: 5, value: 1234 });

    // Inserting `5` between `1` and `2` in `1,234` -> `15,234`, caret right after `5` (index 2).
    expect(formatMoneyDraft('15,234', 2)).toEqual({ text: '15,234', caret: 2, value: 15234 });

    // Inserting `9` between `1` and `2` in `123,456` (`1923,456`, caret 2) -> `1,923,456`, caret after `9` (index 3).
    expect(formatMoneyDraft('1923,456', 2)).toEqual({
      text: '1,923,456',
      caret: 3,
      value: 1923456,
    });
  });

  it('allows only one decimal point and clamps decimal places', () => {
    expect(formatMoneyDraft('12.3.4', 5)).toEqual({ text: '12.34', caret: 4, value: 12.34 });
    expect(formatMoneyDraft('12.3456', 7)).toEqual({ text: '12.34', caret: 5, value: 12.34 });
    expect(formatMoneyDraft('.', 1)).toEqual({ text: '0.', caret: 2, value: 0 });
  });

  it('strips currency symbols, spaces, and redundant leading zeros', () => {
    expect(formatMoneyDraft('₪ 12,345.67', 11)).toEqual({
      text: '12,345.67',
      caret: 9,
      value: 12345.67,
    });
    expect(formatMoneyDraft('005', 3)).toEqual({ text: '5', caret: 1, value: 5 });
    expect(formatMoneyDraft('0.5', 3)).toEqual({ text: '0.5', caret: 3, value: 0.5 });
  });

  it('supports optional negative values only when enabled', () => {
    expect(formatMoneyDraft('-1234', 5)).toEqual({ text: '1,234', caret: 5, value: 1234 });
    expect(formatMoneyDraft('-1234', 5, { allowNegative: true })).toEqual({
      text: '-1,234',
      caret: 6,
      value: -1234,
    });
  });

  it('handles empty input and round-trip formatting', () => {
    expect(formatMoneyDraft('', 0)).toEqual({ text: '', caret: 0, value: null });
    expect(parseMoneyDraft('-')).toBeNull();
    expect(formatMoneyValue(1234567.89)).toBe('1,234,567.89');
    expect(formatMoneyValue(0.01)).toBe('0.01');
    expect(formatMoneyValue(1200)).toBe('1,200');
    expect(formatMoneyValue(null)).toBe('');
  });
});
