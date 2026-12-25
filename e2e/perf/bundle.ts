import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { checkFixed, type MeasureResult } from './budgets.ts';

const BYTES_PER_KB = 1024;

// Matches static ES import/export specifiers for local JS chunks, including minified output.
const STATIC_IMPORT_RE =
  /(?:^|[;}\n])(?:import|export)\s*(?:(?:\*\s*as\s+[\w$]+|\{[^}]*\}|[\w$]+)(?:\s*,\s*(?:\*\s*as\s+[\w$]+|\{[^}]*\}))?\s*from\s*)?["'](\.\/[^"']+\.js)["']/g;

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

  // 2. Largest page chunk without charts: largest transitive non-entry, non-chart JS closure.
  const jsAssets = assetFiles.filter((file) => file.endsWith('.js')).map((f) => join(assetsDir, f));
  const chartChunks = new Set<string>();
  for (const filePath of jsAssets) {
    if (/chart/i.test(basename(filePath)) || CHART_LIBRARY_RE.test(readCode(filePath))) {
      chartChunks.add(filePath);
    }
  }

  const excluded = new Set([...entryJs, ...chartChunks]);
  let largestPageBytes = 0;
  let largestPageName = 'none';

  for (const filePath of jsAssets) {
    if (excluded.has(filePath)) continue;
    const closure = new Set<string>();
    walkStatic(filePath, closure, excluded);
    const bytes = sumSizes(closure, gzipBytes);
    if (bytes > largestPageBytes) {
      largestPageBytes = bytes;
      largestPageName = basename(filePath);
    }
  }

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
      'bundle:largest-page',
      'Bundle: largest page, no charts (gzip)',
      largestPageBytes / BYTES_PER_KB,
      'largestPageKb',
      largestPageName,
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
