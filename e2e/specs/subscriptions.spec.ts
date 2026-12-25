import type { Backend } from '../support/backend.ts';
import { savedTransactions } from '../support/data.ts';
import { expect, known, LAST_MONTH, test, THIS_MONTH } from '../support/test.ts';

const { subscription, suggestedSubscription: suggestion } = known;
const NEXT_MONTH = '2026-10';
const DECISION = /\/api\/recurring-payments\/decision$/;

test.describe('the calendar', () => {
  test('shows what is due and what was charged, month by month', async ({ app, backend }) => {
    const { payments } = await savedPayments(backend);
    const inMonth = (month: string, status: string) =>
      payments
        .flatMap((payment) => payment.charges)
        .filter((charge) => charge.date.startsWith(month) && charge.status === status)
        .reduce((sum, charge) => sum + charge.amount, 0);

    await app.subscriptions.open();
    expect(await app.subscriptions.month()).toBe(THIS_MONTH);
    const due = { name: subscription.name, amount: subscription.amount };
    const day = String(subscription.day);
    expect(await app.subscriptions.charges()).toContainEqual({
      ...due,
      date: `${THIS_MONTH}-${day}`,
      charged: false,
    });
    expect(await app.subscriptions.monthTotal()).toBeCloseTo(inMonth(THIS_MONTH, 'expected'), 1);

    await app.subscriptions.nextMonth();
    await expect.poll(() => app.subscriptions.month()).toBe(NEXT_MONTH);
    await expect
      .poll(() => app.subscriptions.charges())
      .toContainEqual({ ...due, date: `${NEXT_MONTH}-${day}`, charged: false });
    await expect
      .poll(() => app.subscriptions.monthTotal())
      .toBeCloseTo(inMonth(NEXT_MONTH, 'expected'), 1);

    await app.subscriptions.previousMonth();
    await app.subscriptions.previousMonth();
    await expect.poll(() => app.subscriptions.month()).toBe(LAST_MONTH);
    await expect
      .poll(() => app.subscriptions.charges())
      .toContainEqual({ ...due, date: `${LAST_MONTH}-${day}`, charged: true });
    await expect
      .poll(() => app.subscriptions.monthTotal())
      .toBeCloseTo(inMonth(LAST_MONTH, 'charged'), 1);
  });

  test('narrows to one day and back', async ({ app }) => {
    await app.subscriptions.open();
    const all = await app.subscriptions.charges();
    expect(all.length).toBeGreaterThan(1);

    const day = `${THIS_MONTH}-${subscription.day}`;
    await app.subscriptions.selectDay(day);
    await expect
      .poll(() => app.subscriptions.charges())
      .toEqual([
        { name: subscription.name, amount: subscription.amount, date: day, charged: false },
      ]);
    await app.subscriptions.selectDay(day);
    await expect.poll(() => app.subscriptions.charges()).toEqual(all);
  });

  test('goes no further than there are charges', async ({ app, backend }) => {
    const { payments } = await savedPayments(backend);
    const first = payments
      .flatMap((payment) => payment.charges.map((charge) => charge.date.slice(0, 7)))
      .sort()[0]!;
    await app.subscriptions.open();
    expect(await app.subscriptions.canTurn()).toEqual({ back: true, forward: true });

    const [year, month] = first.split('-').map(Number) as [number, number];
    const steps = (2026 - year) * 12 + 9 - month;
    for (let step = 0; step < steps; step++) await app.subscriptions.previousMonth();
    await expect.poll(() => app.subscriptions.month()).toBe(first);
    expect(await app.subscriptions.canTurn()).toEqual({ back: false, forward: true });
  });
});

test('a payment opens with its cost and leads to its transactions', async ({ app, backend }) => {
  await app.subscriptions.open();
  await app.subscriptions.openCharge(subscription.name);

  const past = await savedTransactions(backend, subscription.name);
  await expect
    .poll(() => app.subscriptions.payment())
    .toEqual({
      name: subscription.name,
      usualAmount: subscription.amount,
      perYear: 598.8,
      charges: past.map((charge) => Math.abs(charge.chargedAmount)),
    });

  await app.subscriptions.openNewestTransaction();
  await expect
    .poll(() => app.activity.details())
    .toMatchObject({ description: subscription.name, amount: -subscription.amount });
});

test.describe('deciding what is a subscription', () => {
  test('accepts a suggestion and adds it to the estimate and the calendar', async ({ app }) => {
    await app.subscriptions.open();
    const before = (await app.subscriptions.estimate())!;
    expect(await app.subscriptions.suggested()).toContain(suggestion.name);

    await app.subscriptions.accept(suggestion.name);
    await expect.poll(() => app.subscriptions.accepted()).toContain(suggestion.name);
    expect(await app.subscriptions.suggested()).not.toContain(suggestion.name);
    const after = {
      monthly: expect.closeTo(before.monthly + suggestion.amount, 1),
      yearly: expect.closeTo(before.yearly + 12 * suggestion.amount, 1),
    };
    expect(await app.subscriptions.estimate()).toEqual(after);
    expect(await app.subscriptions.charges()).toContainEqual({
      name: suggestion.name,
      amount: suggestion.amount,
      date: `${THIS_MONTH}-03`,
      charged: true,
    });

    await app.shell.reload();
    await expect.poll(() => app.subscriptions.accepted()).toContain(suggestion.name);
    expect(await app.subscriptions.estimate()).toEqual(after);
  });

  test('rejects a suggestion, and takes that back', async ({ app, backend }) => {
    await app.subscriptions.open();
    const before = await app.subscriptions.estimate();
    await app.subscriptions.reject(suggestion.name);
    await expect.poll(() => app.subscriptions.rejected()).toEqual([suggestion.name]);
    expect(await app.subscriptions.suggested()).not.toContain(suggestion.name);
    expect(await app.subscriptions.estimate()).toEqual(before);

    await app.shell.reload();
    await expect.poll(() => app.subscriptions.rejected()).toEqual([suggestion.name]);
    expect((await savedPayment(backend, suggestion.name)).source).toBe('excluded');

    await app.subscriptions.undoReject(suggestion.name);
    await expect.poll(() => app.subscriptions.suggested()).toContain(suggestion.name);
    expect(await app.subscriptions.rejected()).toEqual([]);
  });

  test('removes an accepted one from the estimate', async ({ app }) => {
    await app.subscriptions.open();
    const before = (await app.subscriptions.estimate())!;
    await app.subscriptions.reject(subscription.name);

    await expect.poll(() => app.subscriptions.accepted()).not.toContain(subscription.name);
    expect((await app.subscriptions.estimate())!.monthly).toBeCloseTo(
      before.monthly - subscription.amount,
      1,
    );
    expect((await app.subscriptions.charges()).map((charge) => charge.name)).not.toContain(
      subscription.name,
    );
  });

  test('decides once when the reply is lost', async ({ app, backend, network }) => {
    await app.subscriptions.open();
    const { resourceVersion } = await savedPayment(backend, suggestion.name);
    await network.loseNextResponse('PUT', DECISION);
    await app.subscriptions.accept(suggestion.name);

    await expect.poll(() => app.subscriptions.decisionError()).not.toBeNull();
    // Nothing else can be decided before it is known what happened to this one.
    const [other] = await app.subscriptions.suggested();
    await app.subscriptions.reject(other!);
    expect(await app.subscriptions.suggested()).toContain(other);
    await app.subscriptions.retryDecision();

    await expect.poll(() => app.subscriptions.accepted()).toContain(suggestion.name);
    expect(await app.subscriptions.decisionError()).toBeNull();
    expect(await savedPayment(backend, suggestion.name)).toMatchObject({
      source: 'manual',
      resourceVersion: resourceVersion + 1,
    });
    expect((await savedPayments(backend)).excluded).toEqual([]);
  });

  test('does not overrule a decision made on another device', async ({ app, backend, guard }) => {
    guard.expectFailure(DECISION, 409);
    await app.subscriptions.open();
    const { accountId, currencyCode, merchantKey, resourceVersion } = await savedPayment(
      backend,
      suggestion.name,
    );
    await backend.send('PUT', '/recurring-payments/decision', {
      commandId: crypto.randomUUID(),
      expectedVersion: resourceVersion,
      accountId,
      currencyCode,
      merchantKey,
      decision: 'exclude',
    });

    await app.subscriptions.accept(suggestion.name);
    await expect.poll(() => app.subscriptions.rejected()).toEqual([suggestion.name]);
    expect(await app.subscriptions.decisionError()).not.toBeNull();
    expect((await savedPayment(backend, suggestion.name)).source).toBe('excluded');
  });
});

test('comes back after it could not load', async ({ app, network }) => {
  await network.failNextRequest('GET', /\/api\/recurring-payments$/, 500);
  await app.subscriptions.open();
  expect(await app.subscriptions.failedToLoad()).toBe(true);

  await app.subscriptions.retryLoading();
  await expect.poll(() => app.subscriptions.accepted()).toContain(subscription.name);
  expect(await app.subscriptions.failedToLoad()).toBe(false);
});

interface SavedPayment {
  name: string;
  accountId: number;
  currencyCode: string;
  merchantKey: string;
  resourceVersion: number;
  source: 'automatic' | 'manual' | 'suggestion' | 'excluded';
  charges: { date: string; amount: number; status: 'charged' | 'expected' }[];
}

function savedPayments(backend: Backend) {
  return backend.get<Record<'payments' | 'suggestions' | 'excluded', SavedPayment[]>>(
    '/recurring-payments',
  );
}

async function savedPayment(backend: Backend, name: string) {
  const { payments, suggestions, excluded } = await savedPayments(backend);
  return [...payments, ...suggestions, ...excluded].find((payment) => payment.name === name)!;
}
