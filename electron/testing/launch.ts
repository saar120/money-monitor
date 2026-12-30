import { _electron, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright quotes each argument on Windows. A trailing backslash escapes the closing quote.
export const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** The system variables Electron needs. Tokens, API keys and MM settings of the parent stay out. */
const SYSTEM_ENV =
  /^(path|pathext|home|user|username|logname|shell|lang|lc_\w+|tmpdir|temp|tmp|display|wayland_display|xauthority|xdg_\w+|dbus_\w+|systemroot|systemdrive|windir|comspec|appdata|localappdata|userprofile|programdata|programfiles.*)$/i;

/** A disposable data directory. The space and the Hebrew catch path bugs on Windows. */
export async function createDataDir(config: Record<string, string> = {}): Promise<string> {
  const parent = await realpath(await mkdtemp(join(tmpdir(), 'mm-shell-')));
  const dataDir = join(parent, 'Money Monitor נתונים');
  await mkdir(dataDir);
  await writeFile(
    join(dataDir, 'config.json'),
    // Setup is the one page that needs no accounts, exchange rates or other outside data.
    JSON.stringify({ ONBOARDING_COMPLETED: 'false', AUTO_UPDATE_ENABLED: 'false', ...config }),
  );
  // A packaged macOS build would otherwise stop at its "Move to Applications" question.
  await writeFile(join(dataDir, '.move-to-applications-declined'), '');
  return dataDir;
}

export async function removeDataDir(dataDir: string): Promise<void> {
  // Windows can hold files for a moment after the process ends.
  await rm(dirname(dataDir), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

export interface LaunchOptions {
  dataDir: string;
  /** Hidden by default on a developer's machine, visible in CI. */
  visible?: boolean;
}

/** The command line that isolates the shell. `MM_SHELL_EXECUTABLE` tests a packaged app instead. */
export function shellCommand({ dataDir, visible = !!process.env.CI }: LaunchOptions) {
  const executablePath = process.env.MM_SHELL_EXECUTABLE;
  const env: Record<string, string> = {
    MM_SHELL_HIDDEN: visible ? '0' : '1',
  };
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && SYSTEM_ENV.test(name)) env[name] = value;
  }
  return {
    executablePath,
    env,
    args: [
      ...(executablePath ? [] : [repoRoot]),
      `--user-data-dir=${dataDir}`, // replaces the real data directory and scopes the instance lock
      '--use-mock-keychain', // macOS: no Keychain prompt, no access to the real entry
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', // the page cannot reach the internet
    ],
  };
}

export interface Shell {
  app: ElectronApplication;
  page: Page;
  /** Quits like the user does and returns the exit code. */
  quit(): Promise<number | null>;
}

export async function launchShell(options: LaunchOptions): Promise<Shell> {
  const app = await _electron.launch({ ...shellCommand(options), timeout: 20_000 });
  const child = app.process();
  const quit = async () => {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      // Return the evaluation before quitting tears down Playwright's connection.
      await app.evaluate(({ app: electron }) => {
        setImmediate(() => electron.quit());
      });
      await exited;
    }
    return child.exitCode;
  };

  const userData = await app.evaluate(({ app: electron }) => electron.getPath('userData'));
  if (userData !== options.dataDir) {
    child.kill();
    throw new Error('The shell is not isolated: it uses another data directory');
  }
  const page = await app.firstWindow({ timeout: 15_000 });
  await page.waitForLoadState();
  return { app, page, quit };
}

/** Command lines of processes, helpers included, that still use this data directory. */
export function processesUsing(dataDir: string): string[] {
  const marker = basename(dirname(dataDir));
  const output =
    process.platform === 'win32'
      ? execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            'Get-CimInstance Win32_Process -Filter "Name != \'powershell.exe\'" | ForEach-Object CommandLine',
          ],
          { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
        )
      : execFileSync('ps', ['-axww', '-o', 'command='], {
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
        });
  return output.split(/\r?\n/).filter((line) => line.includes(marker));
}
