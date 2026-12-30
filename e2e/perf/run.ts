import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOW } from '../backend/world.ts';
import { uiDir } from '../drivers/index.ts';
import { startBackend } from '../support/backend.ts';
import { measureBrowser } from './browser.ts';
import { round1, type MeasureResult, type PerfReport } from './budgets.ts';
import { measureBundle } from './bundle.ts';
import { measureDesktopStart } from './shell.ts';

interface CliOptions {
  shell: boolean;
}

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

async function main(): Promise<void> {
  const { shell } = parseArgs(process.argv.slice(2));
  const loadBefore = loadavg().map(round1) as [number, number, number];
  const measures: MeasureResult[] = [...measureBundle(uiDir)];

  const backend = await startBackend({
    world: 'large',
    uiDir,
    clockOffsetMs: Date.parse(NOW) - Date.now(),
  });
  try {
    measures.push(...(await measureBrowser(backend.origin)));
  } finally {
    await backend.stop();
  }

  if (shell) {
    measures.push(await measureDesktopStart());
  }

  const loadAfter = loadavg().map(round1) as [number, number, number];
  const report: PerfReport = {
    recordedAt: new Date().toISOString(),
    loadAvg: loadAfter,
    passed: measures.every((measure) => measure.ok),
    measures,
  };

  const outDir = join(repoRoot, '.e2e/perf');
  await mkdir(outDir, { recursive: true });
  const outPath = join(outDir, 'react.json');
  await writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`);

  printReport(report, loadBefore, outPath);
  if (!report.passed) process.exitCode = 1;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let shell = false;
  for (const arg of argv) {
    if (arg === '--shell') shell = true;
    else throw new Error(`Unknown argument "${arg}". Usage: npm run perf -- [--shell]`);
  }
  return { shell };
}

function printReport(
  report: PerfReport,
  loadBefore: [number, number, number],
  outPath: string,
): void {
  const formatValue = (value: number, unit: 'kB' | 'ms') =>
    unit === 'kB' ? `${value.toFixed(1)} kB` : `${Math.round(value)} ms`;

  const rows = report.measures.map((measure) => ({
    measure: measure.label,
    result: formatValue(measure.result, measure.unit),
    worst: measure.worst === undefined ? '-' : formatValue(measure.worst, measure.unit),
    budget: formatValue(measure.budget, measure.unit),
    status: measure.ok ? 'ok' : 'OVER',
  }));

  const headers = {
    measure: 'Measure',
    result: 'Result',
    worst: 'Worst',
    budget: 'Budget',
    status: 'Status',
  };
  const width = {
    measure: Math.max(headers.measure.length, ...rows.map((row) => row.measure.length)),
    result: Math.max(headers.result.length, ...rows.map((row) => row.result.length)),
    worst: Math.max(headers.worst.length, ...rows.map((row) => row.worst.length)),
    budget: Math.max(headers.budget.length, ...rows.map((row) => row.budget.length)),
    status: Math.max(headers.status.length, ...rows.map((row) => row.status.length)),
  };

  const line = (row: typeof headers) =>
    [
      row.measure.padEnd(width.measure),
      row.result.padStart(width.result),
      row.worst.padStart(width.worst),
      row.budget.padStart(width.budget),
      row.status.padEnd(width.status),
    ].join('  ');

  const divider = [
    '-'.repeat(width.measure),
    '-'.repeat(width.result),
    '-'.repeat(width.worst),
    '-'.repeat(width.budget),
    '-'.repeat(width.status),
  ].join('  ');

  console.log(
    `\nSpeed | loadavg start: ${loadBefore.join(', ')} | end: ${report.loadAvg.join(', ')}\n`,
  );
  console.log(line(headers));
  console.log(divider);
  for (const row of rows) console.log(line(row));
  console.log(`\nSaved JSON to ${outPath}`);
}

await main();
