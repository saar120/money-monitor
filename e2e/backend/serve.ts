/** Child process: the real compiled backend, on a throwaway database, with external services faked. */
import { installFakeModel } from './fake-ai.ts';
import { replaceBankModules } from './fake-modules.ts';
import { blockNetwork } from './fake-network.ts';
import { shiftClock } from './clock.ts';
import type { BackendCommand, BackendMessage, BackendOptions } from './protocol.ts';

const options = JSON.parse(process.env.E2E_OPTIONS!) as BackendOptions;
shiftClock(options.clockOffsetMs);
blockNetwork();
replaceBankModules();
const model = installFakeModel();

// Electron registers the OS keychain here; without one the backend refuses to save secrets.
const { registerSafeStorage } = await import('../../dist/safe-storage.js');
registerSafeStorage({
  encrypt: (text) => Buffer.from(text, 'utf8').reverse(),
  decrypt: (data) => Buffer.from(data).reverse().toString('utf8'),
});

const { createServer } = await import('../../dist/server.js');
const server = await createServer({ dashboardDir: options.uiDir });
if (!options.skipSeed && (options.world === 'seeded' || options.world === 'large')) {
  const { seedWorld } = await import('./seed.ts');
  await seedWorld(server.app, { large: options.world === 'large' });
}
const port = await server.start({ port: options.port ?? 0, host: '127.0.0.1' });
send({ type: 'ready', port });

process.on('message', (message: BackendCommand) => {
  if (message === 'hold-ai') model.hold();
  if (message === 'hold-ai-after-tool') model.holdAfterTool();
  if (message === 'release-ai') model.release();
  if (message === 'release-ai-after-tool') model.releaseAfterTool();
  if (message === 'fail-categorization') model.failCategorization();
  if (message === 'stop') {
    model.release();
    model.releaseAfterTool();
    void server.shutdown().finally(() => process.exit(0));
    return;
  }
  send({ type: 'done' });
});
// The test runner owns this process; never outlive it.
process.on('disconnect', () => process.exit(0));

function send(message: BackendMessage) {
  process.send!(message);
}
