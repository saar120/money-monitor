import { expect, it } from 'vitest';
import { match } from './match';

it('ranks word starts before substrings in either language and keeps ties in order', () => {
  const rows = [
    { label: 'Redesign' },
    { label: 'New design' },
    { label: 'צבע כהה', words: ['Design', 'theme'] },
    { label: 'הכהה' },
  ];
  expect(match(rows, ' DES ')).toEqual([rows[1], rows[2], rows[0]]);
  expect(match(rows, 'כהה')).toEqual([rows[2], rows[3]]);
  expect(match(rows, 'theme')).toEqual([rows[2]]);
  expect(match(rows, 'missing')).toEqual([]);
  expect(match(rows, ' ')).toEqual(rows);
});
