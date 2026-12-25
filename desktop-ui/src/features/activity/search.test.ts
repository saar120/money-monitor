import { describe, expect, it } from 'vitest';
import { activitySearch, countFilters, toFilters } from './search';

const parse = (query: Record<string, string>) => activitySearch.parse(query);

describe('Activity address', () => {
  it('shows one month', () => {
    expect(toFilters(parse({ month: '2026-02' }))).toMatchObject({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
      sortBy: 'date',
      sortOrder: 'desc',
    });
  });

  it('looks through all dates while searching, and through a range when one is set', () => {
    const month = '2026-02';
    expect(toFilters(parse({ month, search: 'coffee' }))).toMatchObject({
      search: 'coffee',
      startDate: undefined,
      endDate: undefined,
    });
    expect(toFilters(parse({ month, search: 'coffee', startDate: '2026-01-10' }))).toMatchObject({
      startDate: '2026-01-10',
      endDate: undefined,
    });
  });

  it('turns filters into the terms of the server', () => {
    const search = parse({
      owner: 'member:2',
      direction: 'expense',
      inclusion: 'included',
      review: 'needed',
      account: '7',
    });
    expect(toFilters(search)).toMatchObject({
      ownerType: 'member',
      ownerMemberId: 2,
      minAmount: undefined,
      maxAmount: -0.01,
      ignored: false,
      needsReview: true,
      accountId: 7,
    });
    expect(countFilters(search)).toBe(5);
  });

  it('ignores what it does not understand', () =>
    expect(
      parse({ month: '2026-13', owner: 'member:x', status: 'lost', transactionId: '-1' }),
    ).toEqual(parse({})));
});
