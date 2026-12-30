import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  listAdvisorSessions,
  completePairing,
  fetchExploreMonth,
  fetchRecurringPaymentDetail,
  fetchRecurringPayments,
  fetchHomeData,
  fetchReviewOptions,
  fetchTransactionPage,
  fetchTransactions,
  updateTransaction,
  type PairingProgress,
} from './mobile-api.ts';
import { setActiveLanguage } from './locale-state.ts';
import { ownerLabel, t } from './translations.ts';

test('reads recurring payments from the paired Mac', async () => {
  const originalFetch = globalThis.fetch;
  const credential = {
    serverId: '11111111-1111-4111-8111-111111111111',
    baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
    token: 'T'.repeat(43),
  };
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        data: {
          asOfDate: '2026-09-26',
          classificationPending: true,
          payments: [
            {
              accountId: `account_${'b'.repeat(22)}`,
              merchantKey: 'netflix',
              name: 'Netflix',
              accountName: 'Card',
              currencyCode: 'ILS',
              usualAmount: 49.9,
              monthlyCost: 49.9,
              annualCost: 598.8,
              frequency: 'monthly',
              occurrences: 3,
              lastChargeDate: '2026-09-06',
              nextExpectedDate: '2026-10-06',
              confidence: 'likely',
              kind: 'subscription',
              source: 'automatic',
            },
          ],
          suggestions: [],
          excluded: [],
          totals: [{ currencyCode: 'ILS', monthlyCost: 49.9, annualCost: 598.8 }],
        },
        meta: { server: { id: credential.serverId } },
      }),
      { status: 200 },
    );
  try {
    const result = await fetchRecurringPayments(credential);
    assert.equal(result.payments[0]?.name, 'Netflix');
    assert.equal(result.totals[0]?.monthlyCost, 49.9);
    assert.equal(result.classificationPending, true);
    // This Mac predates the subscription calendar, so it sends no charge dates.
    assert.deepEqual(result.payments[0]?.charges, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reads a subscription charge history from the paired Mac', async () => {
  const originalFetch = globalThis.fetch;
  const credential = {
    serverId: '11111111-1111-4111-8111-111111111111',
    baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
    token: 'T'.repeat(43),
  };
  const merchantKey = 'a'.repeat(64);
  let requested = '';
  globalThis.fetch = async (input) => {
    requested = String(input);
    return new Response(
      JSON.stringify({
        data: {
          payment: {
            accountId: `account_${'b'.repeat(22)}`,
            merchantKey,
            name: 'Codex Subscription',
            accountName: 'Card',
            currencyCode: 'ILS',
            usualAmount: 100,
            monthlyCost: 100,
            annualCost: 1200,
            frequency: 'monthly',
            occurrences: 3,
            lastChargeDate: '2026-09-06',
            nextExpectedDate: '2026-10-06',
            confidence: 'likely',
            kind: 'subscription',
            source: 'manual',
          },
          previousAmount: 20,
          changedOnDate: '2026-09-06',
          transactions: [
            {
              id: `transaction_${'a'.repeat(22)}`,
              date: '2026-09-06',
              description: 'Codex Subscription',
              amount: 100,
              inPattern: true,
            },
          ],
        },
        meta: { server: { id: credential.serverId } },
      }),
      { status: 200 },
    );
  };
  try {
    const detail = await fetchRecurringPaymentDetail(credential, {
      accountId: `account_${'b'.repeat(22)}`,
      currencyCode: 'ILS',
      merchantKey,
    });
    assert.match(requested, /recurring-payments\/detail\?accountId=account_/);
    assert.equal(detail.payment.annualCost, 1200);
    assert.equal(detail.transactions[0].inPattern, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('maps the server canonical bootstrap fixture into the live Home model', async () => {
  const fixture = readFileSync(
    new URL('../../src/mobile/fixtures/bootstrap/bootstrap-complete.json', import.meta.url),
    'utf8',
  );
  const originalFetch = globalThis.fetch;
  const overview = {
    data: {
      financialDate: '2026-03-08',
      currencyCode: 'ILS',
      availableMonths: ['2026-03', '2026-02'],
      period: {
        month: '2026-03',
        label: 'March 2026',
        startDate: '2026-03-01',
        endDate: '2026-03-08',
        elapsedPercent: 26,
      },
      cashflow: {
        spending: { value: '4560.30', currencyCode: 'ILS' },
        income: { value: '12000.00', currencyCode: 'ILS' },
        previousSpending: { value: '5000.00', currencyCode: 'ILS' },
        paceDelta: { value: '-439.70', currencyCode: 'ILS' },
        spendingVsIncomePercent: 38,
      },
      daily: [
        {
          day: 8,
          current: { value: '4560.30', currencyCode: 'ILS' },
          previous: { value: '5000.00', currencyCode: 'ILS' },
        },
      ],
      categories: [
        {
          name: 'other',
          label: 'Other',
          color: '#52799A',
          current: { value: '-2480.10', currencyCode: 'ILS' },
          previous: { value: '30.57', currencyCode: 'ILS' },
          delta: { value: '-2510.67', currencyCode: 'ILS' },
        },
      ],
      merchants: [
        {
          name: 'Friend repayment',
          category: 'other',
          current: { value: '-2500.00', currencyCode: 'ILS' },
          previous: { value: '0.00', currencyCode: 'ILS' },
          delta: { value: '-2500.00', currencyCode: 'ILS' },
          transactionCount: 1,
        },
      ],
      budgets: [
        {
          name: 'Monthly',
          categoryNames: ['other', 'fees'],
          spent: { value: '4560.30', currencyCode: 'ILS' },
          limit: { value: '9000.00', currencyCode: 'ILS' },
          remaining: { value: '4439.70', currencyCode: 'ILS' },
          usedPercent: 50.7,
          elapsedPercent: 25.8,
          status: 'watch',
        },
      ],
      reviewCount: 2,
      sinceLastVisit: null,
      netWorth: {
        total: { value: '128430.27', currencyCode: 'ILS' },
        change: null,
        assets: null,
        liabilities: null,
        history: [],
      },
    },
    meta: { server: { id: '11111111-1111-4111-8111-111111111111' } },
  };
  globalThis.fetch = async (input) =>
    new Response(
      new URL(String(input)).pathname.endsWith('/overview') ? JSON.stringify(overview) : fixture,
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );

  try {
    const credential = {
      serverId: '11111111-1111-4111-8111-111111111111',
      baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
      token: 'T'.repeat(43),
    };
    const home = await fetchHomeData(credential);
    const explore = await fetchExploreMonth(credential, '2026-03');
    assert.equal(home.homeFinance, undefined, 'older Mac');
    const finance = {
      saved: 1500,
      yearSaved: 3000,
      capacity: null,
      free: 7439.7,
      received: 12000,
      netSpent: 3060.3,
      expected: 0,
      pending: 0,
      recurring: 0,
      categories: [],
      pair: null,
      upcoming: [],
      daily: [],
      forecast: [],
    };
    Object.assign(overview.data, { homeFinance: finance });
    assert.deepEqual((await fetchHomeData(credential)).homeFinance, finance);
    assert.equal(home.spent, 4560.3);
    assert.equal(home.monthKey, '2026-03');
    assert.deepEqual(home.availableMonths, ['2026-03', '2026-02']);
    assert.equal(home.available, 4439.7);
    assert.equal(home.netWorth, 128430.27);
    assert.equal(home.freshness[0]?.account, 'Everyday Checking · 4321');
    assert.deepEqual(home.accounts, [
      { id: 'account_checking_01', label: 'Everyday Checking · 4321' },
    ]);
    assert.equal(home.merchants[0]?.category, 'Other');
    assert.equal(explore.categories[0]?.name, 'Other');
    assert.equal(explore.merchants[0]?.category, 'Other');
    assert.deepEqual(explore.budgets[0]?.categoryNames, ['other', 'fees']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('completes the Mac approval flow and returns the device credential', async () => {
  const replies = [
    {
      status: 202,
      body: {
        data: {
          status: 'pending_approval',
          expiresAt: '2099-01-01T00:00:00.000Z',
          pollAfterSeconds: 0,
          claimantSecret: 'C'.repeat(43),
        },
      },
    },
    { status: 200, body: { data: { status: 'pending_approval' } } },
    { status: 200, body: { data: { status: 'approved' } } },
    {
      status: 201,
      body: {
        data: {
          status: 'claimed',
          credential: { token: 'T'.repeat(43) },
        },
      },
    },
  ];
  const paths: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    paths.push(new URL(String(input)).pathname);
    const reply = replies.shift();
    assert.ok(reply);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const progress: PairingProgress[] = [];
    const credential = await completePairing(
      {
        kind: 'money-monitor-pairing',
        version: 1,
        pairingId: 'pairing-session-01',
        nonce: 'N'.repeat(43),
        serverId: '11111111-1111-4111-8111-111111111111',
        baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
        protocolVersion: 1,
        expiresAt: '2099-01-01T00:00:00.000Z',
      },
      'Saar’s iPhone',
      (value) => progress.push(value),
    );

    assert.deepEqual(progress, ['requesting', 'awaiting-approval', 'exchanging']);
    assert.deepEqual(paths, [
      '/money-monitor/api/mobile/v1/pairing/start',
      '/money-monitor/api/mobile/v1/pairing/status',
      '/money-monitor/api/mobile/v1/pairing/status',
      '/money-monitor/api/mobile/v1/pairing/exchange',
    ]);
    assert.equal(credential.token, 'T'.repeat(43));
    assert.equal(credential.baseURL, 'https://money-monitor.tailnet.ts.net/money-monitor');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('maps the complete Activity filter set onto the transaction query', async () => {
  const paths: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    paths.push(String(input));
    return new Response(
      JSON.stringify({
        data: {
          financialDate: '2026-09-08',
          transactions: [],
          page: { hasMore: false },
        },
        meta: { server: { id: '11111111-1111-4111-8111-111111111111' } },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const credential = {
    serverId: '11111111-1111-4111-8111-111111111111',
    baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
    token: 'T'.repeat(43),
  };

  try {
    await fetchTransactions(credential, { filter: 'review' });
    await fetchTransactions(credential, {
      filter: 'all',
      startDate: '2026-09-01',
      endDate: '2026-09-08',
      accountId: 'account_public',
      status: 'posted',
      direction: 'debit',
      needsReview: false,
      includeExcluded: true,
      categories: ['Dining', 'Groceries'],
    });

    const review = new URL(paths[0]!);
    const activity = new URL(paths[1]!);
    assert.equal(review.searchParams.get('needsReview'), 'true');
    assert.equal(review.searchParams.has('startDate'), false);
    assert.equal(activity.searchParams.get('startDate'), '2026-09-01');
    assert.equal(activity.searchParams.get('endDate'), '2026-09-08');
    assert.equal(activity.searchParams.get('accountId'), 'account_public');
    assert.equal(activity.searchParams.get('status'), 'posted');
    assert.equal(activity.searchParams.get('direction'), 'debit');
    assert.equal(activity.searchParams.get('needsReview'), 'false');
    assert.equal(activity.searchParams.get('includeExcluded'), 'true');
    assert.deepEqual(activity.searchParams.getAll('categories'), ['Dining', 'Groceries']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('follows transaction cursors so the review queue cannot stop at the first page', async () => {
  const paths: string[] = [];
  const originalFetch = globalThis.fetch;
  const makeTx = (id: string, displayName: string) => ({
    id,
    occurredOn: '2026-09-08',
    displayName,
    amount: { value: '12.00', currencyCode: 'ILS' },
    direction: 'debit',
    status: 'posted',
    category: null,
    account: { id: 'account_1', displayName: 'Checking', identifierMask: '•••• 1234' },
    owner: { kind: 'shared', displayName: null },
    needsReview: true,
    excludedFromReports: false,
  });
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    paths.push(url.toString());
    const secondPage = url.searchParams.has('cursor');
    return new Response(
      JSON.stringify({
        data: {
          financialDate: '2026-09-08',
          transactions: secondPage
            ? [makeTx('transaction_2', 'Second Page Store')]
            : [makeTx('transaction_1', 'First Page Store')],
          page: secondPage
            ? { hasMore: false, nextCursor: null }
            : { hasMore: true, nextCursor: 'cursor_v1_next' },
        },
        meta: { server: { id: '11111111-1111-4111-8111-111111111111' } },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const result = await fetchTransactions(
      {
        serverId: '11111111-1111-4111-8111-111111111111',
        baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
        token: 'T'.repeat(43),
      },
      { filter: 'review' },
    );
    assert.equal(paths.length, 2);
    assert.equal(new URL(paths[1]!).searchParams.get('cursor'), 'cursor_v1_next');
    assert.deepEqual(
      result.transactions.map((t) => t.id),
      ['transaction_1', 'transaction_2'],
    );
    assert.equal(result.hasMore, false);
    assert.equal(result.nextCursor, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('loads one transaction page for paginated Activity', async () => {
  const paths: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    paths.push(String(input));
    return new Response(
      JSON.stringify({
        data: {
          financialDate: '2026-09-08',
          transactions: [],
          page: { hasMore: true, nextCursor: 'cursor_v1_next' },
        },
        meta: { server: { id: '11111111-1111-4111-8111-111111111111' } },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const page = await fetchTransactionPage(
      {
        serverId: '11111111-1111-4111-8111-111111111111',
        baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
        token: 'T'.repeat(43),
      },
      { filter: 'all', limit: 50 },
    );
    assert.equal(paths.length, 1);
    assert.equal(new URL(paths[0]!).searchParams.get('limit'), '50');
    assert.equal(page.hasMore, true);
    assert.equal(page.nextCursor, 'cursor_v1_next');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Hebrew transaction filters and review saves keep canonical API values', async () => {
  const credential = {
    serverId: '11111111-1111-4111-8111-111111111111',
    baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
    token: 'T'.repeat(43),
  };
  const transaction = {
    id: 'transaction_1',
    occurredOn: '2026-09-08',
    displayName: 'Store',
    amount: { value: '12.00', currencyCode: 'ILS' },
    direction: 'debit',
    status: 'posted',
    category: null,
    account: { id: 'account_1', displayName: 'Checking', identifierMask: '•••• 1234' },
    owner: { kind: 'shared', displayName: null },
    needsReview: false,
    excludedFromReports: false,
  };
  const updates: unknown[] = [];
  const requests: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === 'PATCH') {
      updates.push(JSON.parse(String(init.body)));
      return Response.json({
        data: { transaction },
        meta: { server: { id: credential.serverId } },
      });
    }
    requests.push(url);
    const data = url.endsWith('/review-options')
      ? { categories: ['Groceries'], owners: ['Shared', 'Unassigned', 'Saar'] }
      : { financialDate: '2026-09-08', transactions: [transaction], page: { hasMore: false } };
    return Response.json({ data, meta: { server: { id: credential.serverId } } });
  };

  setActiveLanguage('he');
  try {
    const page = await fetchTransactionPage(credential, { filter: 'all' });
    const options = await fetchReviewOptions(credential);
    assert.equal(page.transactions[0]?.owner, 'Shared');
    assert.equal(options.owners.includes(page.transactions[0]!.owner), true);
    assert.equal(ownerLabel(page.transactions[0]!.owner), t('shared'));
    assert.equal(ownerLabel(options.owners[1]!), t('unassigned'));
    assert.equal(page.transactions[0]?.category, 'Uncategorized');
    await fetchTransactionPage(credential, { category: page.transactions[0]!.category });
    assert.equal(new URL(requests.at(-1)!).searchParams.get('category'), 'Uncategorized');
    await updateTransaction(credential, transaction.id, { owner: options.owners[0] });
    assert.deepEqual(updates, [{ owner: 'Shared' }]);
  } finally {
    globalThis.fetch = originalFetch;
    setActiveLanguage('en');
  }
});

test('Hebrew Mac errors identify the failed action instead of claiming data could not load', async () => {
  const originalFetch = globalThis.fetch;
  const credential = {
    serverId: '11111111-1111-4111-8111-111111111111',
    baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
    token: 'T'.repeat(43),
  };
  globalThis.fetch = async () =>
    Response.json(
      { error: { code: 'validation_error', message: 'The request contains invalid data.' } },
      { status: 400 },
    );
  setActiveLanguage('he');
  try {
    await assert.rejects(
      updateTransaction(credential, 'transaction_1', { owner: 'Shared' }),
      (error: Error) => error.message === t('mobileErrorValidation'),
    );
  } finally {
    globalThis.fetch = originalFetch;
    setActiveLanguage('en');
  }
});

test('native requests work when AbortSignal has no throwIfAborted method', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'throwIfAborted');
  const previousFetch = globalThis.fetch;
  const credential = {
    serverId: '00000000-0000-4000-8000-000000000001',
    baseURL: 'https://example.invalid',
    token: 'synthetic',
  };
  Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', {
    configurable: true,
    value: undefined,
  });
  globalThis.fetch = async () =>
    Response.json({ data: { sessions: [] }, meta: { server: { id: credential.serverId } } });
  try {
    assert.deepEqual(await listAdvisorSessions(credential), []);
  } finally {
    globalThis.fetch = previousFetch;
    if (descriptor) Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', descriptor);
    else delete (AbortSignal.prototype as { throwIfAborted?: unknown }).throwIfAborted;
  }
});

test('a cancelled native request cannot accept a successful response', async () => {
  const { fetchHomeData } = await import('./mobile-api.ts');
  const { MobileRequestError } = await import('./request-error.ts');
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'throwIfAborted');
  const previousFetch = globalThis.fetch;
  const controller = new AbortController();
  Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', {
    configurable: true,
    value: undefined,
  });
  globalThis.fetch = async () => {
    controller.abort();
    return Response.json({});
  };
  try {
    await assert.rejects(
      fetchHomeData(
        { serverId: 'synthetic', baseURL: 'https://example.invalid', token: 'synthetic' },
        controller.signal,
      ),
      (error) => error instanceof MobileRequestError && error.kind === 'cancelled',
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (descriptor) Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', descriptor);
    else delete (AbortSignal.prototype as { throwIfAborted?: unknown }).throwIfAborted;
  }
});

test('native cancellation without a reason throws a recognizable AbortError', async () => {
  const { throwIfAborted } = await import('./abort.ts');
  assert.throws(() => throwIfAborted({ aborted: true } as AbortSignal), { name: 'AbortError' });
});

test('notes and bulk AI categorization round-trip through mobile transaction API helpers', async () => {
  const { categorizeTransactions } = await import('./mobile-api.ts');
  const credential = {
    serverId: '11111111-1111-4111-8111-111111111111',
    baseURL: 'https://money-monitor.tailnet.ts.net/money-monitor',
    token: 'T'.repeat(43),
  };
  const dto = {
    id: 'transaction_1',
    resourceVersion: 2,
    occurredOn: '2026-09-08',
    displayName: 'Bit transfer',
    amount: { value: '50.00', currencyCode: 'ILS' },
    direction: 'debit',
    status: 'posted',
    category: { id: 'category_1', label: 'Gifts' },
    account: { id: 'account_1', displayName: 'Checking', identifierMask: '•••• 1234' },
    owner: { kind: 'shared', displayName: null },
    needsReview: false,
    excludedFromReports: false,
    note: 'Birthday gift',
  };
  const requests: Array<{ url: string; method?: string; body?: unknown }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    requests.push({
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (String(input).endsWith('/categorize')) {
      return Response.json({
        data: { categorized: 1, transactions: [dto] },
        meta: { server: { id: credential.serverId } },
      });
    }
    return Response.json({
      data: { transaction: dto },
      meta: { server: { id: credential.serverId } },
    });
  };
  try {
    const saved = await updateTransaction(credential, 'transaction_1', {
      note: 'Birthday gift',
      commandId: '11111111-1111-4111-8111-111111111111',
      expectedVersion: 1,
    });
    assert.equal(saved.note, 'Birthday gift');

    const categorized = await categorizeTransactions(credential, ['transaction_1']);
    assert.equal(categorized.categorized, 1);
    assert.equal(categorized.transactions[0]?.category, 'Gifts');
    assert.equal(categorized.transactions[0]?.note, 'Birthday gift');
    assert.deepEqual(requests.at(-1)?.body, { transactionIds: ['transaction_1'] });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
