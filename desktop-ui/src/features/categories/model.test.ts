import { expect, it } from 'vitest';
import { identifier, validColor } from './model';
it('normalizes a new identifier and accepts only complete hex colours', () => {
  expect(identifier('  Cafe   Bar ')).toBe('cafe-bar');
  expect(validColor('#abcDEF')).toBe(true);
  expect(validColor('#abc')).toBe(false);
});
