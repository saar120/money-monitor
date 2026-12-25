// Run with npm run dashboard:dev. Uses a disposable database and simulated desktop services.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// A modal dialog intentionally disables the body; it must stay usable itself.
const menuClosed = () =>
  !document.querySelector('[role="listbox"]') &&
  !document.querySelector('[role="combobox"][aria-expanded="true"]') &&
  getComputedStyle(document.querySelector('[role="dialog"]') ?? document.body).pointerEvents !==
    'none';

async function selectOption(page, trigger, value) {
  await page.click(trigger);
  await page.waitForSelector('[role="listbox"]', { visible: true });
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'option');
  await page.waitForFunction(() => {
    const rect = document.querySelector('[role="listbox"]').getBoundingClientRect();
    return (
      rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth
    );
  });
  await page.click(`[role="option"][data-value="${value}"]`);
  await page.waitForFunction(menuClosed);
}

import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.env.MM_DESKTOP_SMOKE_SERVER === '1') {
  // No external financial providers, bank syncs, AI, Telegram, or Tailscale are contacted.
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.startsWith('https://www.boi.org.il/'))
      return Response.json({
        exchangeRates: [
          { key: 'USD', currentExchangeRate: 3.6 },
          { key: 'EUR', currentExchangeRate: 3.9 },
        ],
      });
    if (target.startsWith('https://api.coingecko.com/'))
      return Response.json({ bitcoin: { ils: 220000 } });
    throw new Error(`External requests are disabled in desktop smoke QA: ${target}`);
  };
  const connection = await import(`${root}src/db/connection.ts`);
  connection.swapToDemo();
  const { seedDemoData } = await import(`${root}src/db/demo-seed.ts`);
  seedDemoData(connection.db, connection.sqlite);
  const { createServer } = await import(`${root}src/server.ts`);
  const { app } = await createServer();
  const { saveConfigFile } = await import(`${root}src/config.ts`);
  saveConfigFile({ ONBOARDING_COMPLETED: 'true' });
  const create = async (url, payload, method = 'POST') => {
    const result = await app.inject({ method, url: `/api${url}`, payload });
    assert(result.statusCode < 300, result.body);
    return result.json();
  };
  const crypto = await create('/assets', {
    name: 'Sample digital assets',
    type: 'crypto',
    currency: 'ILS',
    liquidity: 'liquid',
  });
  await create(`/assets/${crypto.id}/holdings`, {
    name: 'Sample Bitcoin',
    type: 'crypto',
    currency: 'BTC',
    quantity: 0.15,
    costBasis: 18000,
    lastPrice: 220000,
  });
  const pension = await create('/assets', {
    name: 'Sample pension',
    type: 'pension',
    currency: 'ILS',
    liquidity: 'locked',
  });
  await create(`/assets/${pension.id}/value`, { currentValue: 125500, contribution: 500 }, 'PUT');
  await create('/accounts', {
    companyId: 'oneZero',
    displayName: 'Sample One Zero',
    memberId: 1,
    credentials: { email: 'sample@example.invalid', password: 'synthetic-only' },
  });
  const excluded = await create('/categories', { name: 'qa_excluded', label: 'QA excluded' });
  await create(`/categories/${excluded.category.id}`, { ignoredFromStats: true }, 'PATCH');
  connection.sqlite
    .prepare(
      "UPDATE transactions SET needs_review = 1, review_reason = ?, ignored = 0, inclusion_source = 'legacy' WHERE id IN (SELECT id FROM transactions ORDER BY date DESC LIMIT 3)",
    )
    .run('Synthetic review regression');
  await app.listen({ host: '127.0.0.1', port: 0 });
  process.send({ port: app.server.address().port });
} else {
  const dir = await mkdtemp(join(tmpdir(), 'money-monitor-screen-smoke-'));
  // Node has no OS secure storage, so config bootstrap must not need to persist secrets.
  await writeFile(join(dir, 'config.json'), JSON.stringify({ ONBOARDING_COMPLETED: 'true' }));
  const child = fork(fileURLToPath(import.meta.url), [], {
    execArgv: ['--import', 'tsx'],
    env: {
      ...process.env,
      MM_DESKTOP_SMOKE_SERVER: '1',
      MONEY_MONITOR_DATA_DIR: dir,
      CREDENTIALS_MASTER_KEY: 'synthetic-desktop-qa-key',
      MOBILE_PUBLIC_ID_KEY: 'synthetic-desktop-qa-public-id-key',
      MOBILE_SERVER_ID: '306b4757-74c5-4157-aeb3-2b160a171a1b',
      API_TOKEN: '',
      TELEGRAM_BOT_TOKEN: '',
      ANTHROPIC_API_KEY: '',
      ANTHROPIC_OAUTH_TOKEN: '',
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: '',
      OPENROUTER_API_KEY: '',
      TYPESAFE_API_KEY: '',
      MOBILE_ACCESS_ENABLED: 'false',
    },
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  let browser;
  const errors = [];
  const coverage = [];
  try {
    const [ready] = await Promise.race([
      once(child, 'message'),
      once(child, 'exit').then(([code]) => {
        throw new Error(`Fixture server exited: ${code}`);
      }),
    ]);
    const api = `http://127.0.0.1:${ready.port}`;
    const base = process.env.MM_DASHBOARD_URL ?? 'http://localhost:5173';
    browser = await puppeteer.launch({
      executablePath:
        process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
    });
    for (const [theme, language] of [
      ['light', 'en'],
      ['dark', 'he'],
    ]) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1280, height: 800 });
      page.on('pageerror', (error) =>
        errors.push(`${page.url()}: ${error.stack ?? error.message}`),
      );
      await page.evaluateOnNewDocument(
        (themeChoice, lang) => {
          localStorage.setItem('money-monitor-theme', themeChoice);
          localStorage.setItem('money-monitor-language', lang);
          let updateListener;
          let state = {
            enabled: true,
            transport: {
              status: 'running',
              diagnostic: 'ready',
              publicUrl: 'https://sample.invalid',
            },
            pairingAvailable: true,
            pendingRequests: [
              {
                pairingId: 'sample-request',
                status: 'pending_approval',
                deviceName: 'Sample iPhone',
                createdAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 300000).toISOString(),
              },
            ],
            devices: [
              {
                id: 'sample-phone',
                name: 'Sample paired iPhone',
                capabilities: ['read'],
                protocolVersion: 1,
                tokenVersion: 1,
                createdAt: new Date().toISOString(),
                lastUsedAt: null,
                revokedAt: null,
              },
            ],
          };
          window.electronAPI = {
            platform: lang === 'en' ? 'darwin' : 'win32',
            getAuthToken: () => '',
            getAppVersion: () => '0.6.0-qa',
            onOpenSettings: () => () => {},
            getAutoUpdateEnabled: async () => true,
            getUpdateState: async () => ({ status: 'idle', operationId: 0, revision: 0 }),
            setAutoUpdateEnabled: async () => ({ success: true }),
            onUpdateStatus: (callback) => {
              updateListener = callback;
              return () => {};
            },
            checkForUpdates: async () => {
              const state = { status: 'up-to-date', operationId: 1, revision: 1 };
              updateListener?.(state);
              return state;
            },
            getMobileAccessState: async () => state,
            setMobileAccessEnabled: async (enabled) => {
              state = { ...state, enabled };
              return state;
            },
            retryMobileAccess: async () => state,
            createMobilePairing: async () => ({
              status: 'created',
              encodedPayload: 'synthetic-pairing-code',
              expiresAt: new Date(Date.now() + 300000).toISOString(),
            }),
            approveMobilePairing: async () => {
              state = { ...state, pendingRequests: [] };
              return { status: 'approved' };
            },
            rejectMobilePairing: async () => {
              state = { ...state, pendingRequests: [] };
              return { status: 'rejected' };
            },
            revokeMobileDevice: async () => state,
          };
        },
        theme,
        language,
      );
      let fixtureEvent = '';
      const advisorSessions = new Map();
      let advisorSessionCounter = 0;
      let advisorSends = 0;
      let advisorFailure = false;
      let unavailable = '';
      const subscriptionCommands = [];
      let pendingWrite;
      let failReview = false;
      const reviewCommands = [];
      await page.setRequestInterception(true);
      page.on('request', async (request) => {
        const url = new URL(request.url());
        if (!url.pathname.startsWith('/api/')) return request.continue();
        if (url.pathname === '/api/recurring-payments/decision') {
          const command = JSON.parse(request.postData());
          subscriptionCommands.push(command);
          return request.respond({
            status: subscriptionCommands.length === 1 ? 503 : 200,
            contentType: 'application/json',
            body: JSON.stringify(
              subscriptionCommands.length === 1
                ? { error: 'Unavailable' }
                : { receipt: { commandId: command.commandId, resourceVersion: 2 }, result: null },
            ),
          });
        }
        if (
          pendingWrite &&
          request.method() !== 'GET' &&
          /^\/api\/(?:(accounts|categories|budgets)\/\d+|alerts\/settings\/reset)$/.test(
            url.pathname,
          )
        )
          await pendingWrite.promise;
        if (unavailable && url.pathname.startsWith(unavailable)) {
          return request.respond({
            status: 503,
            contentType: 'application/json',
            body: '{"error":"Unavailable"}',
          });
        }
        if (
          ['POST', 'PATCH'].includes(request.method()) &&
          /\/api\/transactions\/\d+\/(commands|review)$/.test(url.pathname)
        ) {
          reviewCommands.push({ path: url.pathname, command: JSON.parse(request.postData()) });
          if (failReview) {
            failReview = false;
            const accepted = await fetch(api + url.pathname, {
              method: request.method(),
              headers: { 'Content-Type': 'application/json' },
              body: request.postData(),
            });
            const body = await accepted.text();
            return request.respond({
              status: accepted.ok ? 503 : accepted.status,
              contentType: 'application/json',
              body: accepted.ok ? '{"error":"Synthetic response loss after commit"}' : body,
            });
          }
        }
        if (url.pathname === '/api/scrape/events')
          return request.respond({
            status: 200,
            contentType: 'text/event-stream',
            body: fixtureEvent
              ? `data: ${JSON.stringify({ type: fixtureEvent, accountId: 1, sessionId: 1, challengeId: '11111111-1111-4111-8111-111111111112', message: 'Synthetic sign-in prompt' })}\n\n`
              : ': synthetic QA\n\n',
          });
        if (
          url.pathname === '/api/scrape/otp' ||
          url.pathname.startsWith('/api/scrape/manual-confirm/')
        )
          return request.respond({
            status: 200,
            contentType: 'application/json',
            body: '{"success":true}',
          });
        if (url.pathname.startsWith('/api/ai/sessions')) {
          const id = url.pathname.split('/')[4];
          let data;
          if (url.pathname.includes('/replies/')) {
            const replyId = url.pathname.split('/')[6];
            const reply = advisorSessions.get(id)?.replies.find((item) => item.id === replyId);
            return request.respond({
              status: reply ? 200 : 404,
              contentType: 'application/json',
              body: JSON.stringify(reply ? { reply } : { error: 'not_found' }),
            });
          }
          if (request.method() === 'POST') {
            const meta = {
              id:
                JSON.parse(request.postData() || '{}').id ??
                `synthetic-${advisorSessionCounter + 1}`,
              title: 'New conversation',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            advisorSessionCounter++;
            advisorSessions.set(meta.id, { meta, messages: [], replies: [] });
            data = { session: meta };
          } else if (request.method() === 'DELETE') {
            advisorSessions.delete(id);
            data = { deleted: true };
          } else
            data = id
              ? { session: advisorSessions.get(id) }
              : { sessions: [...advisorSessions.values()].map((item) => item.meta) };
          return request.respond({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(data),
          });
        }
        if (url.pathname === '/api/ai/chat') {
          advisorSends++;
          const { sessionId, message, submissionId } = JSON.parse(request.postData());
          await new Promise((resolve) => setTimeout(resolve, 250));
          if (advisorFailure)
            return request.respond({
              status: 503,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'Synthetic provider unavailable' }),
            });
          const content =
            '## Spending review\n\nYour largest category is groceries.\n\n| Category | Amount |\n| --- | ---: |\n| Groceries | 320 |';
          const chart = {
            kind: 'bar',
            title: 'Sample spending',
            currencyCode: 'ILS',
            points: [
              { label: 'Groceries', value: 320 },
              { label: 'Dining', value: 180 },
            ],
          };
          const session = advisorSessions.get(sessionId);
          session.meta.title = 'Spending review';
          session.messages.push(
            { id: `${submissionId}:user`, role: 'user', content: message },
            { id: `${submissionId}:assistant`, role: 'assistant', content, chart },
          );
          session.replies.push({
            id: submissionId,
            sessionId,
            state: 'completed',
            text: content,
            chart,
          });
          const events = [
            { type: 'accepted', replyId: submissionId },
            { type: 'status', text: 'Reviewing sample data' },
            { type: 'text_delta', text: content },
            { type: 'chart', chart },
            { type: 'result', text: content },
          ];
          return request.respond({
            status: 200,
            contentType: 'text/event-stream',
            body: events
              .map(({ type, ...data }) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)
              .join(''),
          });
        }
        try {
          const response = await fetch(api + url.pathname + url.search, {
            method: request.method(),
            headers: { 'Content-Type': 'application/json' },
            ...(request.postData() ? { body: request.postData() } : {}),
            signal: AbortSignal.timeout(15000),
          });
          return request.respond({
            status: response.status,
            contentType: response.headers.get('content-type') ?? 'application/json',
            body: await response.text(),
          });
        } catch (error) {
          errors.push(`${url.pathname}: ${error.message}`);
          if (!request.isInterceptResolutionHandled()) await request.abort();
        }
      });
      const visit = async (route) => {
        await page.goto(base + route, { waitUntil: 'networkidle2' });
        assert(await page.$('h1'), `${route} has a page title`);
        assert.equal(await page.$eval('html', (el) => el.dataset.theme), theme);
        assert(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `${route} does not overflow the window`,
        );
        assert.equal(
          await page.$$eval('a[href*="/advanced"]', (links) => links.length),
          0,
          'No duplicate advanced destinations',
        );
        const sizes = await page.$$eval(
          '.ui-button, .category-add-button, .category-inspector-actions button, .proto-save, .proto-filter-button',
          (controls) =>
            controls
              .filter((el) => el.getClientRects().length)
              .map((el) => ({
                label: el.textContent.trim() || el.getAttribute('aria-label'),
                height: el.getBoundingClientRect().height,
              })),
        );
        assert.deepEqual(
          sizes.filter((item) => Math.abs(item.height - 36) > 1),
          [],
          `${route}: action heights are consistent`,
        );
        const unnamed = await page.$$eval('button', (controls) =>
          controls
            .filter(
              (el) =>
                el.getClientRects().length &&
                !el.textContent.trim() &&
                !el.getAttribute('aria-label') &&
                !el.getAttribute('aria-labelledby') &&
                !el.getAttribute('title') &&
                !['switch', 'combobox'].includes(el.getAttribute('role')),
            )
            .map((el) => el.outerHTML.slice(0, 250)),
        );
        assert.deepEqual(unnamed, [], `${route}: icon buttons have accessible names`);
        const fields = await page.$$eval('.ui-field', (controls) =>
          controls
            .filter((el) => el.getClientRects().length)
            .map((el) => ({
              label: el.getAttribute('aria-label') || el.id,
              height: el.getBoundingClientRect().height,
            })),
        );
        assert.deepEqual(
          fields.filter((item) => Math.abs(item.height - 36) > 1),
          [],
          `${route}: form heights are consistent`,
        );
        coverage.push(`${theme}/${language} ${route}`);
      };
      const clickText = async (text, selector = 'button') => {
        const controls = await page.$$(selector);
        for (const control of controls) {
          if ((await control.evaluate((el) => el.textContent.trim())) === text) {
            await control.click();
            return;
          }
        }
        throw new Error(`Control missing: ${text}`);
      };
      const inspectMenus = async (scope) => {
        const controls = await page.$$(scope + ' button[role="combobox"]');
        for (const control of controls) {
          const visible = await control.evaluate(
            (el) => !!el.getClientRects().length && !el.disabled,
          );
          if (!visible) continue;
          await control.click();
          await page.waitForSelector('[role="listbox"]', { visible: true });
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('role') === 'option',
          );
          const trigger = await control.boundingBox();
          const menu = await page.$eval('[role="listbox"]', (el) => {
            const r = el.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom };
          });
          assert(
            menu.top >= trigger.y + trigger.height + 3 || menu.bottom <= trigger.y - 3,
            'Dropdown opens outside its trigger, with a visible gap',
          );
          assert(
            await control.evaluate((el) => !el.matches(':focus-visible')),
            'Pointer opens do not show keyboard focus rings',
          );
          const within = await page.$eval('[role="listbox"]', (el) => {
            const rect = el.getBoundingClientRect();
            return (
              rect.left >= -1 &&
              rect.right <= innerWidth + 1 &&
              rect.top >= -1 &&
              rect.bottom <= innerHeight + 1
            );
          });
          assert(within, 'Dropdown remains within the viewport');
          await page.keyboard.press('Escape');
          await page.waitForFunction(menuClosed);
        }
      };
      const checkDialog = async () => {
        await page.waitForSelector('[role="dialog"]');
        assert.equal(
          await page.$$eval('[role="dialog"]', (dialogs) => dialogs.length),
          1,
          'Only one dialog opens per action',
        );
        const unnamed = await page.$$eval(
          '[role="dialog"] input:not([type="hidden"]):not([type="checkbox"]), [role="dialog"] textarea, [role="dialog"] [role="combobox"]',
          (fields) =>
            fields
              .filter(
                (field) =>
                  !field.disabled &&
                  !field.getAttribute('aria-label') &&
                  !field.getAttribute('aria-labelledby') &&
                  !field.labels?.length,
              )
              .map((field) => field.outerHTML),
        );
        assert.deepEqual(unnamed, [], 'Dialog fields have accessible labels');
        await inspectMenus('[role="dialog"]');
        await page.keyboard.press('Escape');
        await page.waitForFunction(
          () =>
            !document.querySelector('[role="dialog"]') &&
            getComputedStyle(document.body).pointerEvents !== 'none',
        );
      };
      const month = new Date()
        .toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })
        .slice(0, 7);
      const assets = await (await fetch(api + '/api/assets')).json();
      const routes = [
        '/',
        '/transactions',
        '/insights',
        '/explore',
        '/explore/category/groceries',
        '/explore/merchant/AM%3APM',
        '/explore/monthly-comparison',
        '/cash-flow',
        '/recurring-payments',
        '/budgets',
        '/net-worth',
        ...assets.map((asset) => `/net-worth/assets/${asset.id}`),
        '/accounts',
        '/categories',
        '/alerts',
        '/scraping',
        '/chat',
        '/settings',
      ];
      for (const route of routes) {
        await visit(`${route}?month=${month}`);
        for (const width of [1024, 1440]) {
          await page.setViewport({ width, height: 800 });
          await page.evaluate(
            () =>
              new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          assert(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            `${route}: fits ${width}px`,
          );
        }
        await page.setViewport({ width: 1280, height: 800 });
        if (route === '/') {
          assert(
            (await page.$eval('.primary-nav kbd', (el) => el.textContent.trim())).startsWith(
              language === 'en' ? '⌘' : 'Ctrl+',
            ),
          );
          await page.waitForSelector('.home-chart canvas');
          const geometry = () =>
            ['.home-chart', '.home-summary', '.home-bottom-grid'].map((selector) => {
              const rect = document.querySelector(selector).getBoundingClientRect();
              return [rect.top, rect.height];
            });
          const before = await page.evaluate(geometry);
          const chart = await (await page.$('.home-chart canvas')).boundingBox();
          await page.mouse.move(chart.x + chart.width / 2, chart.y + chart.height / 2);
          await page.waitForFunction(
            () =>
              !document.querySelector('.home-chart-readout strong').classList.contains('invisible'),
          );
          assert.deepEqual(
            await page.evaluate(geometry),
            before,
            'Home stays fixed while hovering the chart',
          );
          await page.mouse.move(1, 1);
          await page.waitForFunction(() =>
            document.querySelector('.home-chart-readout strong').classList.contains('invisible'),
          );
          assert.deepEqual(
            await page.evaluate(geometry),
            before,
            'Home stays fixed when leaving the chart',
          );
          await inspectMenus('.toolbar-controls');
        }
        if (['/accounts', '/categories', '/insights'].includes(route))
          await inspectMenus('.content-inner');
        if (route === '/accounts' || route === '/categories') {
          const editorActionsVisible = () => {
            const rect = document
              .querySelector('.category-inspector-actions')
              .getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= innerHeight;
          };
          assert(await page.evaluate(editorActionsVisible), `${route} editor actions stay in view`);
          await page.$eval('.content-scroll', (el) => {
            el.scrollTop = 250;
          });
          assert(
            await page.evaluate(editorActionsVisible),
            `${route} editor actions remain visible while the list scrolls`,
          );
          await page.$eval('.category-inspector-body', (el) => {
            el.scrollTop = el.scrollHeight;
          });
          assert(
            await page.evaluate(editorActionsVisible),
            `${route} form scroll does not hide actions`,
          );
        }
      }
      await page.click('[data-settings-tab="connections"]');
      await page.waitForSelector('#settings-ai input', { visible: true });
      const unnamedSettings = await page.$$eval(
        '.settings-page input:not([type="hidden"]):not([type="color"]), .settings-page [role="switch"], .settings-page [role="combobox"]',
        (fields) =>
          fields
            .filter(
              (field) =>
                !field.getAttribute('aria-label') &&
                !field.getAttribute('aria-labelledby') &&
                !field.labels?.length,
            )
            .map((field) => field.outerHTML),
      );
      assert.deepEqual(unnamedSettings, [], 'Settings fields are named');
      await inspectMenus('#settings-ai');
      await page.click('[data-settings-tab="advanced"]');
      assert(
        await page.$eval(
          '[data-household-section="rules"]',
          (el) => el.getClientRects().length > 0,
        ),
        'Ownership rules are available in Advanced',
      );
      await page.waitForSelector('#settings-sync input', { visible: true });
      assert(
        await page.$eval('#settings-ai', (el) => getComputedStyle(el).display === 'none'),
        'AI connection fields stay out of Advanced',
      );
      await page.click('[data-settings-tab="general"]');
      assert(
        await page.$eval(
          '[data-household-section="rules"]',
          (el) => el.getClientRects().length === 0,
        ),
        'Ownership rules stay out of General',
      );
      await inspectMenus('#settings-general');
      await page.click('.management-nav a[href="/categories"]');
      await page.waitForFunction(() => location.pathname === '/categories');
      assert.equal(
        await page.$eval('.management-nav a[href="/categories"]', (el) =>
          el.getAttribute('aria-current'),
        ),
        'page',
      );
      await clickText(language === 'he' ? 'סיווג מחדש' : 'Recategorize');
      await checkDialog();
      const colorInput = '.color-custom input';
      await page.click('.color-palette button:nth-child(3)');
      assert(
        await page.$eval(
          '.color-palette button:nth-child(3)',
          (el) => el.getAttribute('aria-pressed') === 'true',
        ),
      );
      await page.$eval(colorInput, (el) => {
        el.value = '#bad';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert(
        await page.$eval('.category-save', (el) => el.disabled),
        'Invalid colors cannot be saved',
      );
      await page.$eval(colorInput, (el) => {
        el.value = '#3478ab';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const colorSaved = page.waitForResponse(
        (response) =>
          response.url().includes('/api/categories/') && response.request().method() === 'PATCH',
      );
      await page.click('.category-save');
      const savedCategory = await (await colorSaved).json();
      assert.equal(savedCategory.category.color, '#3478ab', 'Custom category color persists');
      const colorRows = await page.$$('.category-list-row');
      await colorRows[1].click();
      await colorRows[0].click();
      assert.equal(
        await page.$eval(colorInput, (el) => el.value),
        '#3478ab',
        'Saved color survives inspector changes',
      );

      await visit('/insights');
      await page.waitForSelector('.review-inspector');
      const reviewName = await page.$eval('.review-inspector h4', (el) => el.textContent.trim());
      const reviewId = await page.$eval('.review-inspector', (el) => el.dataset.transactionId);
      const baseline = (await (await fetch(api + '/api/transactions/' + reviewId)).json())
        .transaction;
      assert(baseline, 'The selected review card has a canonical transaction');
      const categories = await (await fetch(api + '/api/categories')).json();
      const category = categories.categories.find((row) => row.name === 'qa_excluded').name;
      await selectOption(page, '#review-category', category);
      await selectOption(page, '.review-two-fields [role=combobox]', 'shared');
      assert.equal(
        await page.$eval(
          '.review-check [role=switch]',
          (el) => el.getAttribute('aria-checked') === 'true',
        ),
        !baseline.ignored,
        'Legacy inclusion preview remains protected when selecting an excluded category',
      );
      reviewCommands.length = 0;
      failReview = true;
      await page.click('.review-confirm');
      await page.waitForSelector('.ledger-notice');
      assert.equal(
        await page.$eval('.review-inspector h4', (el) => el.textContent.trim()),
        reviewName,
      );
      const rejected = await (await fetch(api + '/api/transactions/' + baseline.id)).json();
      assert.equal(
        rejected.transaction.resourceVersion,
        baseline.resourceVersion + 1,
        'A lost response follows one accepted financial command',
      );
      const acceptedResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/transactions/${baseline.id}/review`) &&
          response.status() === 200,
      );
      await page.$eval('.ledger-notice button', (button) => {
        button.click();
        button.click();
      });
      await acceptedResponse;
      await page.waitForFunction(
        (id) => document.querySelector('.review-inspector')?.dataset.transactionId !== id,
        {},
        String(baseline.id),
      );
      assert.equal(reviewCommands.length, 2);
      assert.deepEqual(
        reviewCommands[1],
        reviewCommands[0],
        'Review retries the exact same command',
      );
      const reviewed = (await (await fetch(api + '/api/transactions/' + baseline.id)).json())
        .transaction;
      assert.equal(reviewed.resourceVersion, baseline.resourceVersion + 1);
      assert.equal(reviewed.category, category);
      assert.equal(reviewed.expenseOwnerType, 'shared');
      assert.equal(
        reviewed.ignored,
        baseline.ignored,
        'Saved inclusion matches the untouched preview',
      );
      assert.equal(reviewed.needsReview, false);
      assert.equal(reviewed.date, baseline.date);

      await visit('/recurring-payments');
      const exclude = '.subscriptions-page .list-row > .ui-button';
      await page.click(exclude);
      await page.waitForSelector('.subscriptions-page [role="alert"] button');
      const refresh = page.waitForResponse((r) => r.url().endsWith('/api/recurring-payments'));
      await page.click('.subscriptions-page [role="alert"] button');
      assert((await refresh).ok());
      await page.waitForSelector(exclude + ':enabled');
      assert.equal(subscriptionCommands.length, 2);
      assert.deepEqual(
        subscriptionCommands[0],
        subscriptionCommands[1],
        'Retry preserves the original decision and command ID',
      );

      await visit('/budgets');
      await page.click('.budget-ledger-row button[aria-label]');
      const amount = '#budgets-page-field-2';
      const saveBudget = '[role="dialog"] .ui-button.bg-primary';
      await page.waitForSelector(amount);
      const setAmount = (value) =>
        page.$eval(
          amount,
          (el, value) => {
            el.value = value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          },
          value,
        );
      await setAmount('-1');
      assert(await page.$eval(saveBudget, (el) => el.disabled), 'Reject negative budget amounts');
      await setAmount('2200');
      const threshold = '[role="dialog"] input[max="100"]';
      const toggleAlerts = '[role="dialog"] [role="switch"]';
      if (await page.$eval(threshold, (el) => el.disabled)) await page.click(toggleAlerts);
      await page.$eval(threshold, (el) => {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert(await page.$eval(saveBudget, (el) => el.disabled));
      await page.click(toggleAlerts);
      assert(
        await page.$eval(saveBudget, (el) => !el.disabled),
        'Disabled alerts do not block saving',
      );
      unavailable = '/api/budgets/';
      await page.click(saveBudget);
      await page.waitForSelector('[role="dialog"] [role="alert"]');
      assert.equal(
        await page.$eval(amount, (el) => el.value),
        '2200',
        'Failed save keeps the draft in the dialog',
      );
      unavailable = '';
      pendingWrite = Promise.withResolvers();
      await page.click(saveBudget);
      await page.waitForSelector('[role="dialog"] [inert]');
      await page.keyboard.press('Escape');
      assert(await page.$('[role="dialog"] [inert]'), 'Pending budget stays open');
      pendingWrite.resolve();
      pendingWrite = null;
      await page.waitForSelector('[role="dialog"]', { hidden: true });

      unavailable = '/api/alerts/settings';
      await visit('/alerts');
      await page.waitForSelector('.alerts-page [role="alert"] button');
      assert.equal(
        await page.$('#toolbar-actions .ui-button'),
        null,
        'Cannot write defaults after an alert settings load failure',
      );
      await page.click('.alerts-page [role="alert"] button');
      await page.waitForSelector('.alerts-page [role="alert"] button');
      unavailable = '';
      await page.click('.alerts-page [role="alert"] button');
      await page.waitForSelector('.alerts-page input');
      const alertActions = '#toolbar-actions .ui-button';
      const actionLabels = () =>
        page.$$eval(alertActions, (buttons) => buttons.map((button) => button.textContent.trim()));
      const labels = await actionLabels();
      pendingWrite = Promise.withResolvers();
      await page.click(alertActions);
      await page.waitForSelector(alertActions + ':disabled');
      assert.deepEqual(await actionLabels(), labels, 'Reset does not show a pending save');
      pendingWrite.resolve();
      pendingWrite = null;
      await page.waitForSelector(alertActions + ':enabled');

      unavailable = '/api/settings';
      await page.click('.app-sidebar a[href="/settings"]');
      await page.waitForSelector('.settings-page [role="alert"] button');
      assert.equal(
        await page.$('.settings-index'),
        null,
        'A failed settings load does not imply standalone mode',
      );
      unavailable = '';
      await page.click('.settings-page [role="alert"] button');
      await page.waitForSelector('.settings-index');

      await visit('/chat');
      assert.equal(await page.$eval('.advisor-send', (el) => el.disabled), true);
      await page.type('.advisor-input', 'Review spending');
      await page.keyboard.down('Shift');
      await page.keyboard.press('Enter');
      await page.keyboard.up('Shift');
      assert.equal(advisorSends, 0, 'Shift+Enter adds a line without sending');
      unavailable = '/api/ai/sessions';
      await page.keyboard.press('Enter');
      await page.waitForSelector('.advisor-send-error button');
      assert.equal(
        await page.$eval('.advisor-input', (el) => el.value),
        'Review spending',
        'Failed session creation restores the first question',
      );
      assert.equal(advisorSends, 0);
      unavailable = '';
      await page.click('.advisor-send-error button');
      await page.waitForSelector('.advisor-waiting');
      assert(
        await page.$eval('.history-actions button', (el) => el.disabled),
        'History cannot switch conversations during a reply',
      );
      await page.waitForSelector('.advisor-chart');
      assert.equal(advisorSends, 1);
      assert.equal(await page.$$eval('.advisor-message', (els) => els.length), 2);
      await page.waitForFunction(
        () => document.querySelector('.history-title')?.textContent === 'Spending review',
      );
      await visit('/chat');
      await page.type('.advisor-input', 'Welcome draft');
      await page.click('.history-select');
      await page.waitForSelector('.advisor-chart');
      await page.type('.advisor-input', 'Draft follow-up');
      await page.click('.history-actions button');
      await page.waitForSelector('.advisor-welcome');
      assert.equal(
        await page.$eval('.advisor-input', (input) => input.value),
        '',
        'New chats have an empty composer',
      );
      await page.$$eval('.history-select', (els) =>
        els.find((el) => el.textContent.includes('Spending review')).click(),
      );
      await page.waitForSelector('.advisor-chart');
      assert(
        await page.$('.advisor-message-answer table'),
        'Saved replies retain formatted tables and charts',
      );
      assert.equal(
        await page.$eval('.advisor-input', (input) => input.value),
        'Draft follow-up',
        'Returning to a conversation restores its draft',
      );
      await page.hover('.history-row-active');
      await page.click('.history-row-active .history-delete');
      await page.waitForSelector('[role="alertdialog"]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('[role="alertdialog"]', { hidden: true });
      assert(await page.$('.advisor-chart'), 'Cancelling deletion keeps the active conversation');
      await page.hover('.history-row-active');
      await page.click('.history-row-active .history-delete');
      await page.waitForSelector('[role="alertdialog"]');
      await page.click('[role="alertdialog"] button.bg-destructive');
      await page.waitForSelector('[role="alertdialog"]', { hidden: true });
      await page.waitForSelector('.advisor-welcome');
      assert.equal(await page.$eval('.advisor-input', (el) => el.value), 'Welcome draft');
      await page.$eval('.advisor-input', (el) => el.select());
      await page.keyboard.press('Backspace');
      const createdBefore = advisorSessionCounter;
      await page.type('.advisor-input', 'Start again');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.advisor-chart');
      assert.equal(
        advisorSessionCounter,
        createdBefore + 1,
        'Sending after deleting the active conversation creates a fresh session',
      );
      const questionsBefore = await page.$$eval('.advisor-message-user', (els) => els.length);
      advisorFailure = true;
      await page.type('.advisor-input', 'Try another request');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.advisor-send-error');
      assert.equal(
        await page.$eval('.advisor-input', (el) => el.disabled),
        false,
        'Composer recovers after a provider error',
      );
      assert.equal(
        await page.$eval('.advisor-input', (el) => el.value),
        'Try another request',
        'A failed question stays ready to retry',
      );
      assert(
        await page.$eval('.advisor-input', (el) => el === document.activeElement),
        'Focus returns to the composer after a reply',
      );
      assert.equal(
        await page.$$eval('.advisor-message-user', (els) => els.length),
        questionsBefore,
        'A failed question moves back to the composer instead of staying in the thread',
      );
      assert(
        !(await page.$eval('.advisor-workspace', (el) => el.innerText)).includes(
          'Synthetic provider unavailable',
        ),
        'Provider errors are not shown raw',
      );
      advisorFailure = false;
      await page.click('.advisor-send-error button');
      await page.waitForFunction(() => !document.querySelector('.advisor-send-error'));
      await page.waitForFunction(() => !document.querySelector('.advisor-input').disabled);
      assert.equal(
        await page.$eval('.advisor-conversation-title', (el) => el.textContent.trim()),
        'Spending review',
        'The header takes the conversation title after a reply',
      );

      await visit('/accounts');
      pendingWrite = Promise.withResolvers();
      await page.click('.category-save');
      await page.waitForSelector('.category-inspector-body[inert]');
      await page.click('.category-inspector-head button');
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().includes('/api/accounts/'),
      );
      pendingWrite.resolve();
      pendingWrite = null;
      assert((await saved).ok());
      await page.waitForFunction(() => !document.querySelector('.account-list-row:disabled'));
      assert.equal(
        await page.$('.category-inspector'),
        null,
        'Save completion respects a closed inspector',
      );
      await page.click('.account-list-row');
      await clickText(language === 'he' ? 'עדכון פרטי כניסה' : 'Update sign-in details');
      await checkDialog();
      await page.setViewport({ width: 1024, height: 800 });
      for (const route of ['/accounts', '/categories']) {
        await visit(route);
        await page.click('.category-list-row');
        const field = '.category-inspector-body input[type=text]';
        await page.waitForSelector(field);
        await page.type(field, ' QA');
        const draft = await page.$eval(field, (el) => el.value);
        pendingWrite = Promise.withResolvers();
        unavailable = '/api' + route + '/';
        await page.click('.category-save');
        await page.waitForSelector('.category-inspector-body[inert]');
        await page.focus('.category-inspector-head button');
        await page.keyboard.down('Shift');
        await page.keyboard.press('Tab');
        await page.keyboard.up('Shift');
        assert(
          await page.evaluate(() =>
            document.activeElement.matches('.category-inspector-head button'),
          ),
          'Tab skips inert fields',
        );
        await page.keyboard.press('Escape');
        await page.waitForSelector('.category-inspector', { hidden: true });
        pendingWrite.resolve();
        pendingWrite = null;
        await page.waitForSelector('.ledger-notice button');
        unavailable = '';
        await page.click('.ledger-notice button');
        await page.waitForSelector(field);
        assert.equal(await page.$eval(field, (el) => el.value), draft, 'Resume the failed edit');
        await page.keyboard.press('Escape');
      }
      await page.setViewport({ width: 1280, height: 800 });
      for (const legacy of ['transactions', 'accounts', 'categories', 'insights']) {
        await visit(`/${legacy}/advanced?month=${month}`);
        assert.equal(
          new URL(page.url()).pathname,
          `/${legacy}`,
          'Old bookmarks redirect to the canonical screen',
        );
      }
      const linked = (await (await fetch(api + '/api/transactions?limit=1&offset=70')).json())
        .transactions[0];
      assert(linked, 'Fixture provides a transaction beyond the first page');
      await visit(`/transactions/advanced?transactionId=${linked.id}`);
      assert.equal(
        await page.$eval('.proto-inspector h3 bdi', (el) => el.textContent.trim()),
        linked.description,
        'Legacy transaction links open the requested details',
      );
      // The seeded salary may not have posted yet this month; last month's always has.
      const [year, monthNumber] = month.split('-').map(Number);
      const lastMonth = new Date(Date.UTC(year, monthNumber - 2, 1)).toISOString().slice(0, 7);
      await visit(`/transactions?month=${lastMonth}`);
      const filterTiming = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const start = performance.now();
            document.querySelector('.proto-filter-button').click();
            requestAnimationFrame(() => {
              const panel = document.querySelector('.proto-filter-popover');
              resolve({
                elapsed: performance.now() - start,
                visible: !!panel && getComputedStyle(panel).opacity === '1',
                delayed: panel?.getAnimations({ subtree: true }).length ?? 0,
              });
            });
          }),
      );
      assert(
        filterTiming.visible && !filterTiming.delayed,
        'Filter controls are visible on the first frame without staggered animations',
      );
      assert(filterTiming.elapsed < 150, `Filters open promptly (${filterTiming.elapsed}ms)`);
      console.log(`Filters ready in ${Math.round(filterTiming.elapsed)}ms (${theme}/${language})`);
      await inspectMenus('.proto-filter-popover');
      assert.equal(
        await page.$$eval('.proto-filter-popover [role=combobox]', (fields) => fields.length),
        7,
        'All transaction filters are available',
      );
      assert(
        await page.$('.proto-filter-popover input[type="date"]'),
        'Date range filter is available',
      );
      const direction = '.proto-filter-popover label:nth-of-type(6) [role=combobox]';
      const incomeResponse = page.waitForResponse(
        (response) =>
          response.url().includes('/api/transactions?') &&
          new URL(response.url()).searchParams.get('minAmount') === '0.01',
      );
      await selectOption(page, direction, 'income');
      assert(await page.$('.proto-filter-popover'), 'Selecting a nested option keeps filters open');
      assert.equal((await incomeResponse).status(), 200);
      await page.waitForFunction(
        () =>
          document.querySelectorAll('.proto-amount').length > 0 &&
          [...document.querySelectorAll('.proto-amount')].every((el) =>
            el.classList.contains('positive'),
          ),
      );
      await page.click('.proto-clear');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.proto-filter-popover'));
      assert(
        await page.$eval('.proto-filter-button', (el) => el === document.activeElement),
        'Closing filters returns focus to its trigger',
      );

      // Exercise the approved review workflow against the real disposable API.
      const pending = await (
        await fetch(api + '/api/transactions?needsReview=true&limit=1')
      ).json();
      let reviewTarget = pending.transactions[0];
      assert(reviewTarget, 'Fixture provides a pending review');
      const initialCount = (
        await (await fetch(api + '/api/transactions/needs-review/count')).json()
      ).count;
      await visit(`/insights?transactionId=${reviewTarget.id}`);
      await page.waitForSelector('.review-inspector');
      assert(
        (await page.$eval('.review-inspector h4', (el) => el.textContent)).includes(
          reviewTarget.description,
        ),
        'Home/deep links open the requested review',
      );
      await selectOption(page, '#review-category', 'groceries');
      const concurrentDate = `${lastMonth}-${language === 'he' ? '04' : '03'}`;
      const concurrentEdit = await fetch(api + `/api/transactions/${reviewTarget.id}/commands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commandId: randomUUID(),
          expectedVersion: reviewTarget.resourceVersion,
          patch: { effectiveDate: concurrentDate },
        }),
      });
      assert.equal(concurrentEdit.status, 200);
      reviewTarget = (await concurrentEdit.json()).transaction;
      const conflictResponse = page.waitForResponse((response) =>
        response.url().endsWith(`/transactions/${reviewTarget.id}/review`),
      );
      await page.click('.review-confirm');
      assert.equal((await conflictResponse).status(), 409, 'Stale review is rejected');
      const stillConflict = page.waitForResponse((response) =>
        response.url().endsWith(`/transactions/${reviewTarget.id}/review`),
      );
      await page.click('.review-confirm');
      assert.equal(
        (await stillConflict).status(),
        409,
        'Confirm without reconciliation still rejects the stale draft',
      );
      assert.equal(
        (await (await fetch(api + `/api/transactions/${reviewTarget.id}`)).json()).transaction
          .effectiveDate,
        concurrentDate,
        'A repeated confirmation cannot overwrite the concurrent date',
      );
      await page.waitForSelector('.ledger-notice[role=alert] button:not([disabled])');
      const reloadedQueue = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname === '/api/transactions' && url.searchParams.get('needsReview') === 'true'
        );
      });
      await page.click('.ledger-notice[role=alert] button');
      await reloadedQueue;
      await page.waitForFunction(
        () => document.querySelector('.review-page').getAttribute('aria-busy') === 'false',
      );
      assert.equal(
        await page.$eval('.review-two-fields input[type=date]', (el) => el.value),
        concurrentDate,
        'Conflict recovery loads the newer Effective Date instead of rebasing stale drafts',
      );
      await selectOption(page, '#review-category', 'groceries');
      await selectOption(page, '.review-two-fields [role=combobox]', 'shared');
      const inclusionBefore = await page.$eval(
        '.review-check [role=switch]',
        (el) => el.getAttribute('aria-checked') === 'true',
      );
      await page.click('.review-check [role=switch]');
      const committedResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/transactions/${reviewTarget.id}/review`) &&
          response.request().method() === 'PATCH',
      );
      await page.click('.review-confirm');
      assert.equal((await committedResponse).status(), 200, 'Complete review commits successfully');
      await page.waitForFunction(
        () => document.querySelector('.review-page').getAttribute('aria-busy') === 'false',
      );
      const committed = (await (await fetch(api + `/api/transactions/${reviewTarget.id}`)).json())
        .transaction;
      assert.equal(committed.needsReview, false);
      assert.equal(committed.category, 'groceries');
      assert.equal(committed.expenseOwnerType, 'shared');
      assert.equal(committed.ignored, inclusionBefore);
      assert.equal(
        committed.effectiveDate,
        concurrentDate,
        'Confirmation preserves the newer date',
      );
      assert.equal(committed.date, reviewTarget.date, 'Review never changes Bank Date');
      assert.equal(
        (await (await fetch(api + '/api/transactions/needs-review/count')).json()).count,
        initialCount - 1,
      );
      const undoResponse = page.waitForResponse((response) =>
        response.url().endsWith(`/transactions/${reviewTarget.id}/review/undo`),
      );
      await page.click('.workspace-feedback button');
      assert.equal((await undoResponse).status(), 200, 'Undo restores the committed review');
      await page.waitForFunction(
        () => document.querySelector('.review-page').getAttribute('aria-busy') === 'false',
      );
      const restored = (await (await fetch(api + `/api/transactions/${reviewTarget.id}`)).json())
        .transaction;
      for (const field of [
        'category',
        'effectiveDate',
        'needsReview',
        'reviewReason',
        'ignored',
        'expenseOwnerType',
        'expenseOwnerMemberId',
        'ownerSource',
      ])
        assert.equal(restored[field], reviewTarget[field], `Undo restores ${field}`);
      assert.equal(
        (await (await fetch(api + '/api/transactions/needs-review/count')).json()).count,
        initialCount,
      );
      await page.click('.review-inspector-footer .ui-button:not(.review-confirm)');
      assert.equal(
        await page.$$eval(`#review-row-${reviewTarget.id}`, (els) => els.length),
        0,
        'Skip removes the item only from this session queue',
      );
      assert.equal(
        (await (await fetch(api + `/api/transactions/${reviewTarget.id}`)).json()).transaction
          .needsReview,
        true,
        'Skip never resolves a transaction',
      );
      assert.equal(
        (await (await fetch(api + '/api/transactions/needs-review/count')).json()).count,
        initialCount,
      );

      const scopedSample = (
        await (
          await fetch(
            api +
              `/api/transactions?startDate=${lastMonth}-01&endDate=${lastMonth}-31&ignored=false&status=completed&maxAmount=-0.01&limit=1`,
          )
        ).json()
      ).transactions[0];
      assert(scopedSample, 'Fixture provides reported spending for an owner');
      const ownerForDrill =
        scopedSample.expenseOwnerType === 'member'
          ? `member:${scopedSample.expenseOwnerMemberId}`
          : scopedSample.expenseOwnerType;
      await visit(`/?month=${lastMonth}`);
      await page.waitForSelector('.category-ledger-row');
      await selectOption(page, '.toolbar-controls .ledger-select', ownerForDrill);
      await page.waitForFunction(
        () => document.querySelector('.home-page').getAttribute('aria-busy') === 'false',
      );
      await page.click('.category-ledger-row');
      await page.waitForSelector('.proto-table');
      const drill = new URL(page.url());
      assert.equal(drill.pathname, '/transactions');
      assert.equal(drill.searchParams.get('month'), lastMonth);
      assert.equal(drill.searchParams.get('owner'), ownerForDrill);
      assert.equal(drill.searchParams.get('inclusion'), 'included');
      assert.equal(
        drill.searchParams.get('startDate'),
        `${lastMonth}-01`,
        'Summary drill-down retains its financial date range',
      );
      await page.waitForSelector('.proto-category [role=combobox]');
      const inline = await page.$('.proto-category [role=combobox]');
      assert(inline, 'Ledger categories are directly editable');
      const rowId = await inline.evaluate((el) => el.closest('tr').id.replace('proto-row-', ''));
      const allCategories = (await (await fetch(api + '/api/categories')).json()).categories;
      const nextCategory = allCategories.find(
        (category) =>
          category.name !== drill.searchParams.get('category') && category.name !== 'uncategorized',
      ).name;
      const inlineResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/transactions/${rowId}/commands`) &&
          response.request().method() === 'POST',
      );
      await selectOption(
        page,
        `.proto-table #proto-row-${rowId} .proto-category [role=combobox]`,
        nextCategory,
      );
      assert.equal(
        (await inlineResponse).status(),
        200,
        'Inline category changes use the real mutation API',
      );
      await page.waitForFunction((id) => !document.getElementById(`proto-row-${id}`), {}, rowId);
      assert.equal(
        (await (await fetch(api + `/api/transactions/${rowId}`)).json()).transaction.category,
        nextCategory,
      );
      const inclusionTarget = (
        await (
          await fetch(
            api +
              `/api/transactions?startDate=${lastMonth}-01&endDate=${lastMonth}-31&ignored=false&maxAmount=-0.01&limit=1`,
          )
        ).json()
      ).transactions[0];
      await visit(`/transactions?month=${lastMonth}&transactionId=${inclusionTarget.id}`);
      await page.waitForSelector('.proto-include [role=switch]');
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.activity-total-currency strong')].every(
          (el) => el.textContent.trim() !== '—',
        ),
      );
      const totalsBefore = await page.$$eval('.activity-total-currency strong', (els) =>
        els.map((el) => el.textContent.trim()).join('|'),
      );
      assert.equal(
        await page.$eval('.proto-include [role=switch]', (el) => el.getAttribute('aria-checked')),
        'true',
      );
      const totalsReload = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/transactions' &&
          response.request().method() === 'GET',
      );
      await page.click('.proto-include [role=switch]');
      await totalsReload;
      await page.waitForFunction(
        (previous) => {
          const values = [...document.querySelectorAll('.activity-total-currency strong')].map(
            (el) => el.textContent.trim(),
          );
          return values.every((value) => value !== '—') && values.join('|') !== previous;
        },
        {},
        totalsBefore,
      );
      assert.equal(
        (await (await fetch(api + `/api/transactions/${inclusionTarget.id}`)).json()).transaction
          .ignored,
        true,
        'Accepted inclusion refreshes the displayed totals',
      );
      console.log(
        `PASS ${theme}/${language}: scoped Home drill-down, inline edit, atomic Review, Undo and session Skip`,
      );

      await visit(`/explore/category/groceries?month=${month}`);
      const historyLabels = await page.$$eval('.category-history button', (buttons) =>
        buttons.map((button) => button.textContent.trim()),
      );
      const next = new Date(`${month}-01T12:00:00`);
      next.setMonth(next.getMonth() + 1);
      const futureLabel = next.toLocaleDateString(language === 'he' ? 'he-IL' : 'en', {
        month: 'short',
      });
      assert(
        !historyLabels.at(-1).endsWith(futureLabel),
        'Category history ends with the selected month',
      );
      await visit('/net-worth');
      await page.$$eval(
        'button',
        (buttons, name) => buttons.find((button) => button.textContent.includes(name)).click(),
        assets[0].name,
      );
      await page.waitForFunction(
        (id) => location.pathname === `/net-worth/assets/${id}`,
        {},
        assets[0].id,
      );
      await visit('/net-worth');
      await clickText(language === 'he' ? 'הוספה' : 'Add');
      await page.waitForSelector('[role="menu"]');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await checkDialog();
      await visit('/budgets');
      await clickText(language === 'he' ? 'תקציב חדש' : 'New budget');
      await checkDialog();
      for (const asset of assets) {
        await visit(`/net-worth/assets/${asset.id}`);
        const text =
          asset.type === 'real_estate'
            ? language === 'he'
              ? 'עדכון שווי'
              : 'Update value'
            : asset.type === 'pension'
              ? language === 'he'
                ? 'עדכון שווי'
                : 'Update value'
              : asset.type === 'crypto'
                ? 'Add Coin'
                : language === 'he'
                  ? 'הוספת החזקה'
                  : 'Add holding';
        await clickText(text);
        await checkDialog();
      }
      await visit('/accounts');
      await page.$$eval('.account-list-row', (rows) =>
        rows.find((row) => row.textContent.includes('Sample One Zero')).click(),
      );
      await page.click('.account-import-link');
      await checkDialog();
      await page.click('.category-inspector-actions .ui-button');
      await page.waitForSelector('[role="alertdialog"]');
      await clickText(language === 'he' ? 'ביטול' : 'Cancel', '[role="alertdialog"] button');
      assert(
        await page.$('.account-inspector-balance'),
        'Cancel deletion preserves the selected account',
      );
      // Narrow windows turn the inspector into a modal drawer with contained focus.
      await page.setViewport({ width: 1024, height: 800 });
      await visit('/accounts');
      await page.evaluate(() => document.querySelector('.category-inspector-head button')?.click());
      await page.focus('.account-list-row');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.category-inspector[aria-modal="true"]');
      assert(
        await page.$eval('.app-sidebar', (el) => el.inert),
        'Drawer removes the background from focus and the accessibility tree',
      );
      for (let i = 0; i < 6; i++) {
        await page.keyboard.down('Shift');
        await page.keyboard.press('Tab');
        await page.keyboard.up('Shift');
        assert(
          await page.evaluate(() => !!document.activeElement?.closest('.category-inspector')),
          'Shift+Tab stays inside the drawer',
        );
      }
      await page.keyboard.press('Escape');
      await page.waitForFunction(
        () =>
          !document.querySelector('.category-inspector') &&
          document.activeElement?.matches('.account-list-row') &&
          !document.querySelector('.app-sidebar').inert,
      );
      await page.setViewport({ width: 1280, height: 800 });
      // Keyboard users can type a month directly; the dormant editor stays out of the tab order.
      await visit('/');
      await page.focus('.month-stepper-current');
      await page.keyboard.type('3');
      await page.keyboard.press('Tab');
      await page.keyboard.type('2024');
      await page.keyboard.press('Enter');
      await page.waitForFunction(
        () =>
          document.querySelector('.month-stepper input').value === '2024-03' &&
          !document.querySelector('.home-amount-loading') &&
          document.activeElement?.matches('.month-stepper-current') &&
          document.querySelector('.month-stepper input').getAttribute('aria-hidden') === 'true',
      );
      await visit('/accounts?add=1');
      await checkDialog();
      for (const route of ['/accounts', '/scraping']) {
        for (const event of ['otp-required', 'manual-action-required']) {
          fixtureEvent = event;
          await visit(route);
          if (route === '/accounts') {
            const isOtp = event === 'otp-required';
            const submit = '[role="dialog"] .ui-button.bg-primary';
            await page.waitForSelector(submit);
            if (isOtp) await page.type('[autocomplete="one-time-code"]', '123456');
            unavailable = isOtp ? '/api/scrape/otp' : '/api/scrape/manual-confirm/';
            await page.click(submit);
            await page.waitForSelector('[role="dialog"] [role="alert"]');
            unavailable = '';
            await page.click(submit);
            await page.waitForSelector('[role="dialog"]', { hidden: true });
            if (isOtp) {
              fixtureEvent = 'manual-action-required';
              await page.waitForSelector(submit, { timeout: 8500 });
              assert.equal(
                await page.$('[role="dialog"] [role="alert"]'),
                null,
                'A new challenge starts without the previous error',
              );
              fixtureEvent = '';
              await page.keyboard.press('Escape');
              await page.waitForSelector('[role="dialog"]', { hidden: true });
            }
          } else await checkDialog();
        }
      }
      fixtureEvent = '';
      for (const [width, height] of [
        [1280, 720],
        [800, 520],
        [390, 844],
      ]) {
        await page.setViewport({ width, height });
        await visit('/setup');
        const footerVisible = await page.$eval('.setup-footer', (el) => {
          const rect = el.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        });
        assert(footerVisible, `Setup actions fit ${width}×${height}`);
        if (width === 1280) {
          assert(
            await page.$eval('.setup-step', (el) => el.scrollHeight <= el.clientHeight + 1),
            'Desktop setup fits without an inner scroll',
          );
        }
        await clickText(language === 'he' ? 'המשך' : 'Continue');
        await page.waitForFunction(() => document.querySelector('.setup-step h2'));
        assert.equal(
          await page.$$eval('.setup-page input', (fields) => fields.length),
          0,
          'Onboarding does not ask for technical credentials',
        );
      }
      await page.setViewport({ width: 1280, height: 800 });
      await visit('/setup');
      await clickText(language === 'he' ? 'המשך' : 'Continue');
      await clickText(language === 'he' ? 'הוספת חשבון ראשון' : 'Add your first account');
      await page.waitForFunction(() => location.pathname === '/accounts');
      await page.waitForSelector('[role="dialog"]', { visible: true });
      await selectOption(page, '#account-manager-field-2', 'leumi');
      assert.equal(
        await page.$eval('#account-manager-field-3', (el) => el.value),
        language === 'he' ? 'בנק לאומי' : 'Bank Leumi',
        'Bank selection suggests an account name',
      );
      const saveLabel = language === 'he' ? 'שמירה' : 'Save';
      assert(
        await page.$$eval(
          '[role="dialog"] button',
          (buttons, label) =>
            buttons.find((button) => button.textContent.trim() === label)?.disabled,
          saveLabel,
        ),
        'Account cannot be saved without sign-in details',
      );
      await page.type(
        `[role="dialog"] input[aria-label="${language === 'he' ? 'שם משתמש' : 'Username'}"]`,
        'synthetic-user',
      );
      await page.type('[role="dialog"] input[type="password"]', 'synthetic-password');
      await clickText(saveLabel, '[role="dialog"] button');
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
      await page.waitForSelector('.account-sync-button');
      assert(
        (await page.$eval('.category-inspector-body', (el) => el.textContent)).includes(
          language === 'he' ? 'החשבון נוסף.' : 'Your account is added.',
        ),
        'New account explains the next step',
      );
      await visit('/setup');
      await clickText(language === 'he' ? 'המשך' : 'Continue');
      await clickText(language === 'he' ? 'אחבר חשבון בהמשך' : 'I’ll do this later');
      await page.waitForFunction(() => location.pathname === '/');
      coverage.push(`${theme}/${language} editors, keyboard menu, settings labels, setup steps`);
      console.log(
        `PASS ${theme}/${language}: ${routes.length + 1} screens, editor labels, keyboard menu, settings and setup`,
      );
      await page.close();
    }
    assert.deepEqual(errors, [], 'No browser or fixture errors');
    await writeFile(join(dir, 'coverage.json'), JSON.stringify(coverage, null, 2));
    console.log('All desktop screen smoke checks passed');
  } finally {
    await browser?.close();
    child.kill();
    await once(child, 'exit').catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
}
