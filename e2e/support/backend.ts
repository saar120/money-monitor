import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TIMEZONE, type World } from '../backend/world.ts';
import type { BackendCommand, BackendMessage, BackendOptions } from '../backend/protocol.ts';

/** One disposable backend: its own process, port, database and settings. */
export interface Backend {
  origin: string;
  /** Reads saved state straight from the API, to prove what the app really stored. */
  get<T>(path: string): Promise<T>;
  /** Acts as another client, for example to create a conflicting edit. */
  send<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T>;
  /** Keeps Advisor replies waiting until `releaseAi`. */
  holdAi(): Promise<void>;
  releaseAi(): Promise<void>;
  /** Keeps the Advisor waiting after a tool finishes until `releaseAiAfterTool`. */
  holdAiAfterTool(): Promise<void>;
  releaseAiAfterTool(): Promise<void>;
  /** Makes batch categorization fail on the fake AI provider. */
  failCategorization(): Promise<void>;
  /** Kills and restarts the server on the same data directory and port. */
  restart(): Promise<void>;
  /** Everything the server printed, attached to failed tests. */
  log(): string;
  stop(): Promise<void>;
}

export async function startBackend(options: BackendOptions): Promise<Backend> {
  const dataDir = await mkdtemp(join(tmpdir(), 'money-monitor-e2e-'));
  await writeFile(join(dataDir, 'config.json'), JSON.stringify(settings(options.world)));

  let output = '';
  function spawnChild(childOptions: BackendOptions): ChildProcess {
    const proc = fork(fileURLToPath(new URL('../backend/serve.ts', import.meta.url)), [], {
      env: environment(dataDir, childOptions),
      execArgv: ['--disable-warning=ExperimentalWarning'],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    for (const stream of [proc.stdout!, proc.stderr!])
      stream.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
    return proc;
  }

  let child = spawnChild(options);
  const ready = await nextMessage(child, 'ready').catch(async (cause: unknown) => {
    await rm(dataDir, { recursive: true, force: true });
    throw new Error(`The E2E backend did not start:\n${output}`, { cause });
  });
  const port = ready.port;
  const origin = `http://127.0.0.1:${port}`;

  async function request<T>(method: string, path: string, body?: object): Promise<T> {
    const response = await fetch(`${origin}/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`${method} ${path} answered ${response.status}: ${await response.text()}`);
    return (await response.json()) as T;
  }
  async function control(command: Exclude<BackendCommand, 'stop'>) {
    child.send(command);
    await nextMessage(child, 'done');
  }

  return {
    origin,
    get: (path) => request('GET', path),
    send: request,
    holdAi: () => control('hold-ai'),
    releaseAi: () => control('release-ai'),
    holdAiAfterTool: () => control('hold-ai-after-tool'),
    releaseAiAfterTool: () => control('release-ai-after-tool'),
    failCategorization: () => control('fail-categorization'),
    async restart() {
      const exited = once(child, 'exit');
      if (child.exitCode === null) {
        child.kill('SIGKILL');
        await exited;
      }
      child = spawnChild({ ...options, port, skipSeed: true });
      await nextMessage(child, 'ready');
    },
    log: () => output,
    async stop() {
      const exited = once(child, 'exit');
      const force = setTimeout(() => child.kill('SIGKILL'), 5_000);
      if (child.connected) child.send('stop');
      if (child.exitCode === null) await exited;
      clearTimeout(force);
      await rm(dataDir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

async function nextMessage<T extends BackendMessage['type']>(child: ChildProcess, type: T) {
  const exited = once(child, 'exit').then(([code]) => {
    throw new Error(`The backend exited with code ${code}`);
  });
  exited.catch(() => {});
  for (;;) {
    const [message] = (await Promise.race([once(child, 'message'), exited])) as [BackendMessage];
    if (message.type === type) return message as Extract<BackendMessage, { type: T }>;
  }
}

function settings(world: World): Record<string, string> {
  return {
    ONBOARDING_COMPLETED: String(world !== 'firstRun'),
    // Scheduled syncs would add data behind a running spec.
    SCRAPE_CRON: '0 0 1 1 *',
    ...(world !== 'firstRun' ? { ANTHROPIC_API_KEY: 'e2e-model-key' } : {}),
  };
}

/** Starts from the bare minimum, so no key or token on this machine can reach the backend. */
function environment(dataDir: string, options: BackendOptions): NodeJS.ProcessEnv {
  const { PATH, SystemRoot, TEMP, TMP } = process.env;
  return {
    PATH,
    SystemRoot,
    TEMP,
    TMP,
    TZ: TIMEZONE,
    MONEY_MONITOR_DATA_DIR: dataDir,
    CREDENTIALS_MASTER_KEY: 'e2e-credentials-master-key-000000',
    MOBILE_PUBLIC_ID_KEY: 'e2e-public-id-key-0000000000000000',
    MOBILE_SERVER_ID: '306b4757-74c5-4157-aeb3-2b160a171a1b',
    E2E_OPTIONS: JSON.stringify(options),
  };
}
