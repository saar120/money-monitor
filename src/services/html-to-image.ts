import puppeteer, { type Browser } from 'puppeteer-core';
import { ensureChromium } from '../scraper/chromium.js';
import { config } from '../config.js';

let browser: Browser | null = null;
let launching: Promise<Browser> | null = null;
let generation = 0;
let closed = false;
let serverPort: number | null = null;

/** Set the actual bound server port (called from server.ts after listen). */
export function setServerPort(port: number): void {
  serverPort = port;
  closed = false;
}

async function getBrowser(): Promise<Browser> {
  if (closed) throw new Error('Image renderer is stopping');
  if (browser?.connected) return browser;
  if (launching) return launching;
  const attempt = generation;
  const work = (async () => {
    const executablePath = await ensureChromium();
    if (closed || generation !== attempt) throw new Error('Image renderer retired');
    const created = await puppeteer.launch({
      executablePath,
      headless: true,
      args: ['--disable-gpu', '--disable-dev-shm-usage'],
    });
    if (closed || generation !== attempt) {
      await created.close();
      throw new Error('Image renderer retired');
    }
    browser = created;
    return created;
  })();
  launching = work;
  void work
    .finally(() => {
      if (launching === work) launching = null;
    })
    .catch(() => {});
  return work;
}

/**
 * Render a self-contained HTML string to a PNG buffer.
 * Screenshots the `#content` element for a tight crop.
 */
export async function renderHtmlToImage(html: string): Promise<Buffer> {
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      void request.abort();
    });
    await page.setViewport({ width: 800, height: 600 });
    await page.setContent(html, { waitUntil: 'load' });
    const element = await page.$('#content');
    if (!element) {
      throw new Error('No #content element found in HTML template');
    }
    const screenshot = await element.screenshot({ type: 'png' });
    return Buffer.from(screenshot);
  } finally {
    await page.close();
  }
}

/**
 * Navigate to the running dashboard and screenshot a specific element.
 * Uses the same server port and API token from config.
 *
 * @param route - Dashboard route path (e.g. "/" or "/net-worth")
 * @param selector - CSS selector for the element to screenshot
 * @param viewportWidth - Viewport width (default 1280 to match desktop layout)
 */
export async function screenshotDashboard(
  route: string,
  selector: string,
  opts: { viewportWidth?: number; startDate?: string; endDate?: string } = {},
): Promise<Buffer> {
  const viewportWidth = opts.viewportWidth ?? 1280;
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: viewportWidth, height: 900, deviceScaleFactor: 2 });

    // Set auth token in localStorage before navigating
    const port = serverPort ?? config.PORT;
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`[screenshotDashboard] Navigating to ${baseUrl}${route} selector=${selector}`);
    await page.emulateMediaFeatures([
      { name: 'prefers-color-scheme', value: 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ]);
    await page.evaluateOnNewDocument((token?: string) => {
      if (token) localStorage.setItem('money_monitor_api_token', token);
      localStorage.setItem('money-monitor-theme', 'light');
      sessionStorage.setItem('chart-capture', 'true');
    }, config.API_TOKEN);
    const url = new URL(`${baseUrl}${route}`);
    if (opts.endDate) url.searchParams.set('month', opts.endDate.slice(0, 7));

    // Use domcontentloaded instead of networkidle0 because the dashboard keeps
    // an SSE connection open (/api/scrape/events) which prevents network idle.
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 15000 });

    const target = await page.waitForSelector(selector, { visible: true, timeout: 10000 });
    if (!target) throw new Error(`Element not found: ${selector}`);
    if (
      selector === '#chart-cashflow' ||
      selector === '#chart-monthly-trend' ||
      selector === '#chart-networth-trend'
    ) {
      await page.waitForSelector(
        selector === '#chart-cashflow' ? `${selector} canvas, ${selector} p` : `${selector} canvas`,
        { visible: true, timeout: 10000 },
      );
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });
    const screenshot = await target.screenshot({ type: 'png' });
    return Buffer.from(screenshot);
  } finally {
    await page.close();
  }
}

/** Close the image-renderer browser (call during server shutdown). */
export async function closeImageBrowser(): Promise<void> {
  closed = true;
  generation++;
  const owned = browser;
  browser = null;
  const pending = launching;
  launching = null;
  await owned?.close().catch(() => {});
  await pending?.catch(() => {});
}
