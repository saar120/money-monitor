import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureRecurringPayments } from '../subscriptions/fixtures.ts';
import { fixtureHomeMonthTransactions, fixtureScenarios } from '../fixtures.ts';
import { buildPhoneDayFeed, computePhoneHomeModel } from './home-model.ts';

test('Home model computes Left in budgets for normal scenario and anchors Pace last point to hero', () => {
  const scenario = fixtureScenarios.normal;
  const recurring = fixtureRecurringPayments(scenario).payments;
  const model = computePhoneHomeModel({
    overview: scenario,
    today: scenario.currentDate,
    scope: null,
    transactions: scenario.transactions,
    recurring,
  });

  assert.equal(model.heroMode, 'left');
  assert.equal(model.heroValue, model.budgetsLeft);
  assert.equal(model.isOverBudget, false);
  assert.ok(model.perDay !== null && model.perDay > 0);
  assert.equal(model.paceSeries.at(-1)?.value, model.heroValue);
  assert.ok(model.pageLight?.first);
  assert.ok(model.dayMarks.some((mark) => mark.kind === 'spent'));
  assert.ok(model.dayMarks.some((mark) => mark.kind === 'upcoming'));
});

test('the tiles of a month add up to what was spent, whatever was refunded', () => {
  const homeOf = (overview: (typeof fixtureScenarios)['normal'], scope: string | null = null) =>
    computePhoneHomeModel({
      overview,
      today: overview.currentDate,
      scope,
      transactions: overview.transactions,
      recurring: [],
    });
  const tiles = ({ categories, refunded }: ReturnType<typeof homeOf>) =>
    Math.round((categories.reduce((sum, { value }) => sum + value, 0) + refunded) * 100) / 100;

  for (const scenario of Object.values(fixtureScenarios)) {
    const everyone = homeOf(scenario);
    assert.equal(tiles(everyone), scenario.spent, scenario.name);
    const one = homeOf(scenario, 'Saar');
    assert.equal(tiles(one), one.spent, `${scenario.name}, one owner`);
  }

  // A refund that leaves its category above zero: the Mac sends the category without it.
  const { normal } = fixtureScenarios;
  const refunded = homeOf({
    ...normal,
    categories: normal.categories.map((category) =>
      category.name === 'Shopping' ? { ...category, spent: category.spent - 30 } : category,
    ),
  });
  assert.equal(refunded.refunded, 30);
  assert.equal(tiles(refunded), normal.spent);
});

test('Home model switches to Spent mode for no-budget and past months, anchoring Pace last point', () => {
  const noBudget = fixtureScenarios['no-budget'];
  const noBudgetModel = computePhoneHomeModel({
    overview: noBudget,
    today: noBudget.currentDate,
    scope: null,
    transactions: noBudget.transactions,
    recurring: fixtureRecurringPayments(noBudget).payments,
  });

  assert.equal(noBudgetModel.heroMode, 'spent');
  assert.equal(noBudgetModel.heroValue, noBudget.spent);
  assert.equal(noBudgetModel.perDay, null);
  assert.equal(noBudgetModel.paceSeries.at(-1)?.value, noBudget.spent);

  // Historical month (August 2026) always shows Spent mode even when budgets exist.
  const augOverview = {
    ...fixtureScenarios.normal,
    monthKey: '2026-08',
    currentDate: '2026-08-31',
  };
  const augModel = computePhoneHomeModel({
    overview: augOverview,
    today: '2026-09-07',
    scope: null,
    transactions: fixtureHomeMonthTransactions(fixtureScenarios.normal, '2026-08'),
    recurring: fixtureRecurringPayments(fixtureScenarios.normal).payments,
  });
  assert.equal(augModel.monthKind, 'past');
  assert.equal(augModel.heroMode, 'spent');
  assert.equal(augModel.paceSeries.at(-1)?.value, augModel.spent);
  assert.equal(augModel.stillComing, 0);
});

test('Home model surfaces Over budgets and keeps late charges in Coming up list only (not on calendar)', () => {
  const scenario = fixtureScenarios['needs-attention'];
  const recurring = fixtureRecurringPayments(scenario).payments;
  const model = computePhoneHomeModel({
    overview: scenario,
    today: scenario.currentDate,
    scope: null,
    transactions: scenario.transactions,
    recurring,
  });

  assert.equal(model.heroMode, 'left');
  assert.equal(model.isOverBudget, true);
  assert.equal(model.perDay, null);
  assert.equal(model.paceSeries.at(-1)?.value, model.budgetsLeft);

  const lateItems = model.upcomingCharges.filter((item) => item.late);
  assert.ok(lateItems.length >= 1);
  // Late charges are listed first.
  assert.equal(model.upcomingCharges[0]?.late, true);
  // Late charges must NOT appear as upcoming marks on the calendar.
  for (const late of lateItems) {
    assert.ok(!model.dayMarks.some((mark) => mark.kind === 'upcoming' && mark.day === late.day));
  }
});

test('Home model omits PageLight when no-transactions and excludes non-ILS charges from shekel sums', () => {
  const empty = fixtureScenarios['no-transactions'];
  const emptyModel = computePhoneHomeModel({
    overview: empty,
    today: empty.currentDate,
    scope: null,
    transactions: empty.transactions,
    recurring: [],
  });
  assert.equal(emptyModel.pageLight, undefined);
  assert.equal(emptyModel.dayMarks.length, 0);

  // Mixed currency: day 7 has USD Wolt (-22.50 USD), Shufersal (-412.60 ILS), and Salary (+32500 ILS).
  const mixed = fixtureScenarios['mixed-currency'];
  const feed = buildPhoneDayFeed('2026-09', mixed.transactions, [], 7, 7, null);
  assert.ok(feed);
  // USD Wolt must NOT be added into the ILS day total.
  assert.equal(feed.totalIls, 32500 - 412.6);
});

test('the day list opens on the latest day with activity, but an empty day stays empty when picked', () => {
  const august = fixtureHomeMonthTransactions(fixtureScenarios.normal, '2026-08');
  assert.equal(buildPhoneDayFeed('2026-08', august, [], null, 31, null)?.day, 28);
  const picked = buildPhoneDayFeed('2026-08', august, [], 31, 31, null);
  assert.equal(picked?.day, 31);
  assert.deepEqual(picked?.transactions, []);
});

test('a single owner has a spending curve without household bills', () => {
  const overview = fixtureScenarios.normal;
  const model = computePhoneHomeModel({
    overview,
    today: overview.currentDate,
    scope: 'Saar',
    transactions: overview.transactions,
    recurring: fixtureRecurringPayments(overview).payments,
  });
  assert.ok(model.spent > 0);
  assert.equal(model.paceSeries.at(-1)?.value, model.spent);
  assert.deepEqual(model.upcomingCharges, []);
  assert.equal(model.stillComing, 0);
});
