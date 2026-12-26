import type { ActivityCriteria } from './MoneyData';
import { currentLocale } from './locale-state.ts';
import { categoryLabel, ownerLabel, t } from './translations.ts';

export function monthlyActivity(
  through: string,
  flow?: string,
  categories?: string,
): ActivityCriteria {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(through)) return { inclusion: 'all' };
  const date = new Date(through);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== through)
    return { inclusion: 'all' };
  return {
    startDate: through.slice(0, 8) + '01',
    endDate: through,
    inclusion: 'included',
    direction: flow === 'credit' || flow === 'debit' ? flow : undefined,
    // A JSON list, since category names may hold commas.
    ...(categories ? { categories: JSON.parse(categories) as string[] } : {}),
  };
}

function dateLabel(day: string) {
  return new Intl.DateTimeFormat(currentLocale(), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day));
}

export function activeFilters(value: ActivityCriteria) {
  const filters: { key: string; label: string; clear: ActivityCriteria }[] = [];
  if (value.startDate || value.endDate) {
    const start = value.startDate ? dateLabel(value.startDate) : t('first');
    const end = value.endDate ? dateLabel(value.endDate) : t('today3');
    filters.push({
      key: 'dates',
      label: start + ' – ' + end,
      clear: { startDate: undefined, endDate: undefined },
    });
  }
  if (value.direction)
    filters.push({
      key: 'direction',
      label: t(value.direction === 'credit' ? 'credits' : 'expenses'),
      clear: { direction: undefined },
    });
  if (value.status)
    filters.push({ key: 'status', label: t(value.status), clear: { status: undefined } });
  if (value.inclusion && value.inclusion !== 'all')
    filters.push({ key: 'inclusion', label: t(value.inclusion), clear: { inclusion: 'all' } });
  if (value.needsReview)
    filters.push({ key: 'review', label: t('needsReview'), clear: { needsReview: undefined } });
  if (value.category)
    filters.push({
      key: 'category',
      label: categoryLabel(value.category),
      clear: { category: undefined },
    });
  if (value.owner)
    filters.push({ key: 'owner', label: ownerLabel(value.owner), clear: { owner: undefined } });
  if (value.account)
    filters.push({
      key: 'account',
      label: value.account,
      clear: { account: undefined, accountId: undefined },
    });
  return filters;
}
