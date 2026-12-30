import { it, expect } from 'vitest';
import { invalidFields } from './validation';
it('accepts zero and both range boundaries but rejects empty, fractional-day and out-of-range drafts', () => {
  for (const [change, day] of [
    ['10', '1'],
    ['200', '28'],
  ] as const) {
    expect(invalidFields({ charge: '0', change, day })).toEqual({
      charge: false,
      change: false,
      day: false,
    });
  }
  for (const [charge, change, day] of [
    ['', '9', '1.5'],
    ['-1', '201', '29'],
  ] as const) {
    expect(invalidFields({ charge, change, day })).toEqual({
      charge: true,
      change: true,
      day: true,
    });
  }
});
