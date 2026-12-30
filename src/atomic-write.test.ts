import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRenameSync, actualRenameRef } = vi.hoisted(() => ({
  mockRenameSync: vi.fn(),
  actualRenameRef: {
    current: undefined as undefined | ((oldPath: string, newPath: string) => void),
  },
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  actualRenameRef.current = (oldPath, newPath) => actual.renameSync(oldPath, newPath);
  return {
    ...actual,
    renameSync: (...args: [string, string]) => mockRenameSync(...args),
  };
});

const { writeFileAtomicSync } = await import('./atomic-write.js');

function errnoError(code: string): NodeJS.ErrnoException {
  const error = new Error(`mock ${code}`) as NodeJS.ErrnoException;
  error.code = code;
  return error;
}

const temporaryDirectories: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'money-monitor-atomic-'));
  temporaryDirectories.push(dir);
  return dir;
}

beforeEach(() => {
  mockRenameSync.mockReset();
  mockRenameSync.mockImplementation((oldPath: string, newPath: string) => {
    actualRenameRef.current!(oldPath, newPath);
  });
});

afterEach(() => {
  for (const dir of temporaryDirectories.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('writeFileAtomicSync', () => {
  it('writes owner-only files and retries transient Windows rename locks', () => {
    const dir = makeTempDir();
    const target = join(dir, 'settings.json');
    let calls = 0;
    mockRenameSync.mockImplementation((oldPath: string, newPath: string) => {
      calls++;
      if (calls === 1) throw errnoError('EBUSY');
      if (calls === 2) throw errnoError('EPERM');
      if (calls === 3) throw errnoError('EACCES');
      actualRenameRef.current!(oldPath, newPath);
    });

    writeFileAtomicSync(target, '{"ok":true}\n', { platform: 'win32' });

    expect(calls).toBe(4);
    expect(readFileSync(target, 'utf8')).toBe('{"ok":true}\n');
    expect(readdirSync(dir)).toEqual(['settings.json']);
    if (process.platform !== 'win32') {
      expect(statSync(target).mode & 0o777).toBe(0o600);
    }
  });

  it('cleans up the temporary file and preserves existing content after Windows retries are exhausted', () => {
    const dir = makeTempDir();
    const target = join(dir, 'settings.json');
    writeFileAtomicSync(target, 'before');
    mockRenameSync.mockClear();
    mockRenameSync.mockImplementation(() => {
      throw errnoError('EPERM');
    });

    expect(() => writeFileAtomicSync(target, 'after', { platform: 'win32' })).toThrow('mock EPERM');

    expect(mockRenameSync).toHaveBeenCalledTimes(5);
    expect(readFileSync(target, 'utf8')).toBe('before');
    expect(readdirSync(dir)).toEqual(['settings.json']);
  });

  it('does not retry on POSIX or on non-retryable Windows errors, and cleans up the temp file', () => {
    const dir = makeTempDir();
    const target = join(dir, 'settings.json');

    mockRenameSync.mockImplementation(() => {
      throw errnoError('EBUSY');
    });
    expect(() => writeFileAtomicSync(target, 'posix', { platform: 'darwin' })).toThrow(
      'mock EBUSY',
    );
    expect(mockRenameSync).toHaveBeenCalledTimes(1);
    expect(readdirSync(dir)).toEqual([]);

    mockRenameSync.mockClear();
    mockRenameSync.mockImplementation(() => {
      throw errnoError('ENOENT');
    });
    expect(() => writeFileAtomicSync(target, 'win', { platform: 'win32' })).toThrow('mock ENOENT');
    expect(mockRenameSync).toHaveBeenCalledTimes(1);
    expect(readdirSync(dir)).toEqual([]);
  });
});
