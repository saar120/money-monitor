import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
} from '@playwright/test';
import { shiftClock } from '../backend/clock.ts';
import { known, NOW, TIMEZONE } from '../backend/world.ts';
import type { App } from '../drivers/app.ts';
import type { Destination } from '../drivers/contract/shell.ts';
import { addresses } from '../drivers/document.ts';
import { uis, type UiName } from '../drivers/index.ts';
import { checkTimed, type MeasureResult } from './budgets.ts';
import { launchpadFor, perfPages, type PerfPage } from './pages.ts';

const COLD_RUNS = 5;
const PAGE_RUNS = 5;
const INPUT_REPS = 7;
const EXTRA_ACTIVITY_PAGES = 3; // 4 pages total (~240 rows loaded)
const SLOW_CPU_RATE = 4;
const READY_TIMEOUT_MS = 15_000;

interface EventTimingState {
  entries: Array<{ name: string; duration: number; interactionId: number; startTime: number }>;
  fallbackMs: number | null;
  reset(): void;
}

declare global {
  // Shipped by Chromium, missing from TypeScript's DOM types.
  interface PerformanceEventTiming {
    readonly interactionId: number;
  }
  interface Window {
    __perfEvents?: EventTimingState;
    __perfClickAt?: number | null;
    /** When the last change to the page was painted and the main thread was free again. */
    __perfPaintedAt?: number;
  }
}

export async function measureBrowser(ui: UiName, origin: string): Promise<MeasureResult[]> {
  const browser = await chromium.launch();
  try {
    // One untimed load warms the Chromium binary, fonts, and SQLite OS page cache.
    await runColdStart(browser, ui, origin, 1);

    const coldNormal = await repeat(COLD_RUNS, () => runColdStart(browser, ui, origin, 1));
    const coldSlow = await repeat(COLD_RUNS, () =>
      runColdStart(browser, ui, origin, SLOW_CPU_RATE),
    );

    const pages = perfPages[ui];
    const pageNormal = await runPageChanges(browser, ui, origin, pages, 1);
    const pageSlow = await runPageChanges(browser, ui, origin, pages, SLOW_CPU_RATE);

    const inputNormal = await runInputLatency(browser, ui, origin, 1);
    const inputSlow = await runInputLatency(browser, ui, origin, SLOW_CPU_RATE);

    return [
      checkTimed('cold:normal', 'Cold start to usable', coldNormal, 'coldStartMs'),
      checkTimed('cold:slow', 'Cold start to usable (4x CPU)', coldSlow, 'coldStartSlowMs'),
      ...pages.flatMap(({ destination }) => [
        ...checkPage(destination, pageNormal, '', 'pageChangeMs'),
        ...checkPage(destination, pageSlow, ' (4x CPU)', 'pageChangeSlowMs'),
      ]),
      checkTimed('input:search', 'Input: type in search', inputNormal.search, 'inputMs'),
      checkTimed(
        'input:search-slow',
        'Input: type in search (4x CPU)',
        inputSlow.search,
        'inputSlowMs',
      ),
      checkTimed('input:open', 'Input: open transaction', inputNormal.open, 'inputMs'),
      checkTimed(
        'input:open-slow',
        'Input: open transaction (4x CPU)',
        inputSlow.open,
        'inputSlowMs',
      ),
      checkTimed('input:tick', 'Input: tick row', inputNormal.tick, 'inputMs'),
      checkTimed('input:tick-slow', 'Input: tick row (4x CPU)', inputSlow.tick, 'inputSlowMs'),
      checkTimed('input:category', 'Input: open row category', inputNormal.category, 'inputMs'),
      checkTimed(
        'input:category-slow',
        'Input: open row category (4x CPU)',
        inputSlow.category,
        'inputSlowMs',
      ),
    ];
  } finally {
    await browser.close();
  }
}

/** Each page has its own line, so a fast page never hides a slow one. */
function checkPage(
  destination: Destination,
  samples: PageSamples,
  speed: string,
  budget: 'pageChangeMs' | 'pageChangeSlowMs',
): MeasureResult[] {
  return (['first', 'return'] as const).map((visit) =>
    checkTimed(
      `page:${destination}:${visit}${speed ? ':slow' : ''}`,
      `Open ${destination}: ${visit} visit${speed}`,
      samples[visit].get(destination)!,
      budget,
    ),
  );
}

interface Session {
  context: BrowserContext;
  page: Page;
  cdp: CDPSession;
  app: App;
  close(): Promise<void>;
}

async function openSession(
  browser: Browser,
  ui: UiName,
  origin: string,
  options: { cpuRate: number; disableCache?: boolean; observeEvents?: boolean },
): Promise<Session> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: TIMEZONE,
    locale: 'en-US',
    // Reduced motion must stay off so real animations and transitions are measured.
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (options.disableCache) {
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  }
  if (options.cpuRate > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: options.cpuRate });
  }

  await page.addInitScript(shiftClock, Date.parse(NOW) - Date.now());
  await page.addInitScript(() => {
    if (localStorage.getItem('money-monitor-language') === null)
      localStorage.setItem('money-monitor-language', 'en');
    if (localStorage.getItem('money-monitor-theme') === null)
      localStorage.setItem('money-monitor-theme', 'light');
  });
  await page.addInitScript(trackLastPaint);
  if (options.observeEvents) {
    await page.addInitScript(installEventTimingObserver);
  }

  const app = uis[ui].create(page, origin);
  return {
    context,
    page,
    cdp,
    app,
    close: async () => {
      await context.close();
    },
  };
}

/**
 * Measures a fresh browser context with cache disabled from navigation start
 * (`performance.timeOrigin`) until Activity shows rows and the main thread is free.
 */
async function runColdStart(
  browser: Browser,
  ui: UiName,
  origin: string,
  cpuRate: number,
): Promise<number> {
  const session = await openSession(browser, ui, origin, { cpuRate, disableCache: true });
  try {
    await session.app.activity.open();
    await waitUntil(
      session.page,
      async () =>
        !(await session.app.shell.busy()) && (await session.app.activity.rows()).length > 0,
      'Activity rows on cold start',
    );
    return await lastPaint(session.page);
  } finally {
    await session.close();
  }
}

type PageSamples = Record<'first' | 'return', Map<Destination, number[]>>;

async function runPageChanges(
  browser: Browser,
  ui: UiName,
  origin: string,
  pages: readonly PerfPage[],
  cpuRate: number,
): Promise<PageSamples> {
  const launchpad = launchpadFor(pages);
  const emptySamples = () => new Map(pages.map(({ destination }) => [destination, [] as number[]]));
  const samples: PageSamples = { first: emptySamples(), return: emptySamples() };

  for (let run = 0; run < PAGE_RUNS; run++) {
    // Fresh context per run keeps HTTP/module cache empty for the first-visit pass.
    const session = await openSession(browser, ui, origin, { cpuRate, disableCache: true });
    try {
      await session.app.shell.visit(addresses[launchpad]);
      await waitUntil(
        session.page,
        async () => !(await session.app.shell.busy()),
        'Launchpad idle',
      );
      await waitUntilQuiet(session.page);

      for (const target of pages) {
        samples.first.get(target.destination)!.push(await measureNavigation(session, target));
      }

      if (pages.length === 1) {
        await session.app.shell.goTo(launchpad);
        await waitUntil(
          session.page,
          async () =>
            session.app.shell.location().pathname === addresses[launchpad] &&
            !(await session.app.shell.busy()),
          'Return to launchpad',
        );
        await waitPaintedAndIdle(session.page);
      }

      for (const target of pages) {
        samples.return.get(target.destination)!.push(await measureNavigation(session, target));
      }
    } finally {
      await session.close();
    }
  }

  return samples;
}

async function measureNavigation(session: Session, target: PerfPage): Promise<number> {
  const { page, app } = session;
  await page.evaluate(() => {
    window.__perfClickAt = null;
    document.addEventListener(
      'click',
      (event) => {
        window.__perfClickAt = event.timeStamp;
      },
      { capture: true, once: true },
    );
  });

  await app.shell.goTo(target.destination);
  await waitUntil(
    page,
    async () =>
      app.shell.location().pathname === addresses[target.destination] &&
      !(await app.shell.busy()) &&
      (await target.ready(app)),
    `Navigation to ${target.destination}`,
  );
  const paintedAt = await lastPaint(page);
  const clickAt = await page.evaluate(() => window.__perfClickAt);
  if (typeof clickAt !== 'number') {
    throw new Error(`Did not observe navigation click for ${target.destination}`);
  }
  return Math.max(0, paintedAt - clickAt);
}

interface InputSamples {
  search: number[];
  open: number[];
  tick: number[];
  category: number[];
}

async function runInputLatency(
  browser: Browser,
  ui: UiName,
  origin: string,
  cpuRate: number,
): Promise<InputSamples> {
  const session = await openSession(browser, ui, origin, { cpuRate, observeEvents: true });
  try {
    const { page, app } = session;
    await app.activity.open();
    await waitUntil(
      page,
      async () => !(await app.shell.busy()) && (await app.activity.rows()).length > 0,
      'Initial Activity rows',
    );

    // Load several pages (~240 rows) so row-count scaling costs show up in every interaction.
    for (let extra = 0; extra < EXTRA_ACTIVITY_PAGES; extra++) {
      const before = (await app.activity.rows()).length;
      await app.activity.loadMore();
      await waitUntil(
        page,
        async () => (await app.activity.rows()).length > before,
        `Load more page ${extra + 2}`,
      );
    }
    await waitPaintedAndIdle(page);

    const tickTarget = known.coffee.description;
    const openTarget = known.books.description;
    const categoryCombobox = page
      .getByRole('combobox', { name: new RegExp(escapeRegex(tickTarget)) })
      .first();
    const openListbox = page.locator('[data-open] > [role="listbox"], [role="listbox"]').first();

    // 1. Ticking a row
    const tick: number[] = [];
    for (let rep = 0; rep < INPUT_REPS; rep++) {
      const before = await app.activity.selectedCount();
      tick.push(
        await measureEventInteraction(page, async () => {
          await app.activity.select(tickTarget);
          await waitUntil(
            page,
            async () => (await app.activity.selectedCount()) !== before,
            'Row selection toggle',
          );
        }),
      );
    }
    if ((await app.activity.selectedCount()) > 0) {
      await app.activity.select(tickTarget);
      await waitUntil(page, async () => (await app.activity.selectedCount()) === 0, 'Clear tick');
      await waitPaintedAndIdle(page);
    }

    // 2. Opening a transaction
    const open: number[] = [];
    for (let rep = 0; rep < INPUT_REPS; rep++) {
      open.push(
        await measureEventInteraction(page, async () => {
          await app.activity.openTransaction(openTarget);
        }),
      );
      await app.activity.closeDetails();
      await waitPaintedAndIdle(page);
    }

    // 3. Opening the category select of a row
    const category: number[] = [];
    for (let rep = 0; rep < INPUT_REPS; rep++) {
      category.push(
        await measureEventInteraction(page, async () => {
          await categoryCombobox.click();
          await openListbox.waitFor({ state: 'visible' });
        }),
      );
      await page.keyboard.press('Escape');
      await openListbox.waitFor({ state: 'hidden' });
      await waitPaintedAndIdle(page);
    }

    // 4. Typing in the search (run last so a debounced query cannot shrink the list for earlier steps)
    const searchBox = page.getByLabel(/^Search all activity/);
    await searchBox.click();
    await waitPaintedAndIdle(page);

    const search: number[] = [];
    const chars = ['m', 'a', 'r', 'k', 'e', 't', 's'];
    for (let rep = 0; rep < INPUT_REPS; rep++) {
      const ch = chars[rep % chars.length]!;
      search.push(
        await measureEventInteraction(page, async () => {
          await page.keyboard.press(ch);
        }),
      );
    }

    return { search, open, tick, category };
  } finally {
    await session.close();
  }
}

/**
 * Installs a PerformanceObserver for Event Timing (`type: 'event'`, `durationThreshold: 16`)
 * plus a sub-16 ms next-paint fallback for interactions faster than Chromium's 16 ms floor.
 */
function installEventTimingObserver(): void {
  const state: EventTimingState = {
    entries: [],
    fallbackMs: null,
    reset() {
      state.entries.length = 0;
      state.fallbackMs = null;
    },
  };
  window.__perfEvents = state;

  const observer = new PerformanceObserver((list) => {
    for (const raw of list.getEntries()) {
      const entry = raw as PerformanceEventTiming;
      state.entries.push({
        name: entry.name,
        duration: entry.duration,
        interactionId: entry.interactionId,
        startTime: entry.startTime,
      });
    }
  });
  observer.observe({
    type: 'event',
    buffered: false,
    durationThreshold: 16,
  } as PerformanceObserverInit);

  const track = (event: Event) => {
    const start = event.timeStamp;
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        const elapsed = performance.now() - start;
        if (state.fallbackMs === null || elapsed > state.fallbackMs) state.fallbackMs = elapsed;
      };
      channel.port2.postMessage(null);
    });
  };
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown', 'input']) {
    document.addEventListener(type, track, { capture: true });
  }
}

async function measureEventInteraction(page: Page, action: () => Promise<void>): Promise<number> {
  await page.evaluate(() => window.__perfEvents?.reset());
  await action();
  // Two animation frames + macrotask ensure Chromium has presented the frame and flushed Event Timing.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const channel = new MessageChannel();
            channel.port1.onmessage = () => resolve();
            channel.port2.postMessage(null);
          });
        });
      }),
  );

  return await page.evaluate(() => {
    const state = window.__perfEvents;
    if (!state) throw new Error('Event Timing observer was not installed');
    const interactions = state.entries.filter((entry) => entry.interactionId > 0);
    const relevant =
      interactions.length > 0
        ? interactions
        : state.entries.filter((entry) =>
            ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'input'].includes(entry.name),
          );
    if (relevant.length > 0) {
      return Math.max(...relevant.map((entry) => entry.duration));
    }
    // No Event Timing entry reached the 16 ms threshold; clamp fallback to that sub-frame ceiling.
    return Math.min(16, Math.max(0, state.fallbackMs ?? 0));
  });
}

/**
 * Waits for the browser to commit the next rendered frame and drain the main thread's task queue,
 * then returns `performance.now()` (elapsed ms since navigation start).
 */
export async function waitPaintedAndIdle(page: Page): Promise<number> {
  return await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        requestAnimationFrame(() => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve(performance.now());
          channel.port2.postMessage(null);
        });
      }),
  );
}

/**
 * The page itself notes when its last change was painted. Checking readiness through a driver
 * takes many round trips, slower still on a throttled CPU, and must not count as page time.
 */
function trackLastPaint(): void {
  new MutationObserver(() => {
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => (window.__perfPaintedAt = performance.now());
      channel.port2.postMessage(null);
    });
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
}

async function lastPaint(page: Page): Promise<number> {
  await waitPaintedAndIdle(page);
  const paintedAt = await page.evaluate(() => window.__perfPaintedAt);
  if (paintedAt === undefined) throw new Error('The page never painted');
  return paintedAt;
}

/**
 * Waits until nothing new has loaded for half a second: someone reads the first page before they
 * click, and the app may use that time. Live connections stay open, so `networkidle` never comes.
 */
async function waitUntilQuiet(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let timer = setTimeout(resolve, 500);
        new PerformanceObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(resolve, 500);
        }).observe({ type: 'resource' });
      }),
  );
}

/** Polls `check` on animation-frame boundaries (no sleeps) until it returns true or times out. */
async function waitUntil(page: Page, check: () => Promise<boolean>, label: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await check()) return;
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function repeat(times: number, fn: () => Promise<number>): Promise<number[]> {
  const samples: number[] = [];
  for (let i = 0; i < times; i++) {
    samples.push(await fn());
  }
  return samples;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
