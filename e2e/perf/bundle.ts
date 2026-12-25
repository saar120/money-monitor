import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { checkFixed, type MeasureResult } from './budgets.ts';

const BYTES_PER_KB = 1024;

// Matches static ES import/export specifiers for local JS chunks, including minified output.
const STATIC_IMPORT_RE =
  /(?:^|[;}\n])(?:import|export)\s*(?:(?:\*\s*as\s+[\w$]+|\{[^}]*\}|[\w$]+)(?:\s*,\s*(?:\*\s*as\s+[\w$]+|\{[^}]*\}))?\s*from\s*)?["'](\.\/[^"']+\.js)["']/g;

const DYNAMIC_IMPORT_RE = /\bimport\(\s*["'`](\.\/[^"'`]+\.js)["'`]/g;

// Chart libraries are intentionally lazy-loaded and excluded from the non-chart page chunk ceiling.
const CHART_LIBRARY_RE =
  /\b(echarts|zrender|registerCoordinateSystem|chart\.js|recharts|uplot|lightweight-charts|apexcharts|highcharts)\b/i;

/** Reads gzipped bundle sizes directly from a built UI directory. */
export function measureBundle(uiDir: string): MeasureResult[] {
  const root = resolve(uiDir);
  const indexPath = join(root, 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error(`Missing production build at ${indexPath}`);
  }

  const html = readFileSync(indexPath, 'utf8');
  const assetsDir = join(root, 'assets');
  const assetFiles = existsSync(assetsDir) ? readdirSync(assetsDir) : [];

  const gzipCache = new Map<string, number>();
  const codeCache = new Map<string, string>();

  const readCode = (filePath: string): string => {
    const cached = codeCache.get(filePath);
    if (cached !== undefined) return cached;
    const text = readFileSync(filePath, 'utf8');
    codeCache.set(filePath, text);
    return text;
  };

  const gzipBytes = (filePath: string): number => {
    const cached = gzipCache.get(filePath);
    if (cached !== undefined) return cached;
    const size = gzipSync(readFileSync(filePath)).length;
    gzipCache.set(filePath, size);
    return size;
  };

  // 1. First JavaScript: entry scripts in index.html plus their recursive static JS imports.
  const entryScripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
    .map((match) => match[1]!)
    .filter((src) => !/^https?:\/\//.test(src));

  const entryJs = new Set<string>();
  const walkStatic = (filePath: string, target: Set<string>, stopAt?: Set<string>) => {
    if (target.has(filePath) || stopAt?.has(filePath) || !existsSync(filePath)) return;
    target.add(filePath);
    for (const spec of staticImports(readCode(filePath))) {
      walkStatic(resolve(dirname(filePath), spec), target, stopAt);
    }
  };

  for (const src of entryScripts) {
    walkStatic(resolve(root, src.replace(/^\//, '')), entryJs);
  }
  const firstJsBytes = sumSizes(entryJs, gzipBytes);

  // 2. What opening pages adds, without charts. Code that two or more pages use is downloaded once
  // for all of them, so it has its own limit and does not count against the page that uses most of it.
  const jsAssets = assetFiles.filter((file) => file.endsWith('.js')).map((f) => join(assetsDir, f));
  const isChart = (filePath: string) =>
    /chart/i.test(basename(filePath)) ||
    // A page that only names the file of a chart library is not one.
    CHART_LIBRARY_RE.test(readCode(filePath).replace(/["'`][^"'`]*\.js["'`]/g, ''));
  const excluded = new Set([...entryJs, ...jsAssets.filter(isChart)]);

  const pages = new Map<string, Set<string>>();
  for (const filePath of entryJs) {
    for (const spec of dynamicImports(readCode(filePath))) {
      const page = resolve(dirname(filePath), spec);
      if (excluded.has(page)) continue;
      const closure = new Set<string>();
      walkStatic(page, closure, excluded);
      pages.set(page, closure);
    }
  }
  const uses = new Map<string, number>();
  for (const closure of pages.values())
    for (const file of closure) uses.set(file, (uses.get(file) ?? 0) + 1);

  const sharedJs = new Set([...uses].filter(([, count]) => count > 1).map(([file]) => file));
  const [largestPage, largestPageBytes] = [...pages]
    .map(([page, closure]): [string, number] => [
      basename(page),
      sumSizes(new Set([...closure].filter((file) => !sharedJs.has(file))), gzipBytes),
    ])
    .reduce((largest, page) => (page[1] > largest[1] ? page : largest), ['none', 0]);

  // 3. CSS: all stylesheets in the build (covers both Tailwind's single file and Vue's per-page CSS).
  const cssFiles = new Set<string>();
  for (const match of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) {
    const href = match[1]!;
    if (!/^https?:\/\//.test(href)) cssFiles.add(resolve(root, href.replace(/^\//, '')));
  }
  for (const file of assetFiles) {
    if (file.endsWith('.css')) cssFiles.add(join(assetsDir, file));
  }
  const cssBytes = sumSizes(cssFiles, gzipBytes);

  return [
    checkFixed(
      'bundle:first-js',
      'Bundle: first JS (gzip)',
      firstJsBytes / BYTES_PER_KB,
      'firstJsKb',
      `${entryJs.size} file(s)`,
    ),
    checkFixed(
      'bundle:shared',
      'Bundle: shared by pages (gzip)',
      sumSizes(sharedJs, gzipBytes) / BYTES_PER_KB,
      'sharedJsKb',
      `${sharedJs.size} file(s)`,
    ),
    checkFixed(
      'bundle:largest-page',
      'Bundle: largest page alone (gzip)',
      largestPageBytes / BYTES_PER_KB,
      'largestPageKb',
      largestPage,
    ),
    checkFixed(
      'bundle:css',
      'Bundle: CSS (gzip)',
      cssBytes / BYTES_PER_KB,
      'cssKb',
      `${cssFiles.size} file(s)`,
    ),
  ];
}

function dynamicImports(code: string): string[] {
  return [...code.matchAll(DYNAMIC_IMPORT_RE)].map((match) => match[1]!);
}

function staticImports(code: string): string[] {
  const imports = new Set<string>();
  for (const match of code.matchAll(STATIC_IMPORT_RE)) {
    imports.add(match[1]!);
  }
  return [...imports];
}

function sumSizes(files: ReadonlySet<string>, sizeOf: (file: string) => number): number {
  let total = 0;
  for (const file of files) {
    if (existsSync(file)) total += sizeOf(file);
  }
  return total;
}
