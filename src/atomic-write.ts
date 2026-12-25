import { randomUUID } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';

const WINDOWS_RETRYABLE_RENAME_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const WINDOWS_RENAME_RETRY_DELAYS_MS = [25, 50, 100, 200] as const;
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  Atomics.wait(SLEEP_BUFFER, 0, 0, ms);
}

function isWindowsRetryableRenameError(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  return typeof code === 'string' && WINDOWS_RETRYABLE_RENAME_ERRORS.has(code);
}

export interface AtomicWriteOptions {
  mode?: number;
  platform?: NodeJS.Platform;
}

/**
 * Write to a sibling temporary file and rename it into place.
 * On Windows, retries transient antivirus or indexer locks on the target path.
 */
export function writeFileAtomicSync(
  filePath: string,
  data: string | NodeJS.ArrayBufferView,
  options: AtomicWriteOptions = {},
): void {
  const mode = options.mode ?? 0o600;
  const platform = options.platform ?? process.platform;
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  let renamed = false;

  try {
    writeFileSync(temporary, data, { mode, flag: 'wx' });
    const maxRetries = platform === 'win32' ? WINDOWS_RENAME_RETRY_DELAYS_MS.length : 0;
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(temporary, filePath);
        renamed = true;
        return;
      } catch (error) {
        if (attempt >= maxRetries || !isWindowsRetryableRenameError(error)) {
          throw error;
        }
        sleepSync(WINDOWS_RENAME_RETRY_DELAYS_MS[attempt]);
      }
    }
  } finally {
    if (!renamed) {
      try {
        rmSync(temporary, { force: true });
      } catch {
        // Keep the original write or rename error.
      }
    }
  }
}
