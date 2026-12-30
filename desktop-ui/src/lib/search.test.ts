import { describe, expect, it } from 'vitest';
import { parseSearch, stringifySearch } from './search';

describe('search parameters', () => {
  it.each(['2024', 'true', 'null', '{"a":1}', '007', 'a&b=c', 'קפה', '100%'])(
    'keeps %s as the same text',
    (value) => {
      expect(parseSearch(stringifySearch({ value }))).toEqual({ value });
    },
  );

  it('leaves out empty values and repeats lists', () => {
    expect(stringifySearch({ a: '', b: undefined, c: null, d: ['x', 'y'], e: 0 })).toBe(
      '?d=x&d=y&e=0',
    );
  });
});
