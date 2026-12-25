// Runs every check at the same time and prints the output of the ones that fail.
// `npm run check` runs all of them; `npm run check -- lint test` only those named.
import { spawn } from 'node:child_process';

const checks = {
  lint: 'npm run -s lint',
  docs: 'npm run -s check:docs',
  typecheck: 'npm run -s typecheck',
  schema: 'npm run -s mobile:bootstrap-schema:check',
  test: 'npm run -s test',
  electron: 'npm run -s test:electron',
  backup: 'node --test scripts/backup-crypto.test.mjs',
};

const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(checks);
const unknown = names.filter((name) => !(name in checks));
if (unknown.length) {
  console.error(
    `Unknown check: ${unknown.join(', ')}. Choose from ${Object.keys(checks).join(', ')}.`,
  );
  process.exit(1);
}

const results = await Promise.all(names.map((name) => run(name, checks[name])));
for (const { name, output } of results.filter((result) => !result.ok))
  console.log(`\n--- ${name} ---\n${output.trimEnd()}`);
process.exit(results.every((result) => result.ok) ? 0 : 1);

function run(name, command) {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding('utf8').on('data', (chunk) => (output += chunk));
    child.on('close', (code) => {
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} (${seconds} s)`);
      resolve({ name, ok: code === 0, output });
    });
  });
}
