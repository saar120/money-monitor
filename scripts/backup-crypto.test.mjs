import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { encryptBackup, decryptBackup } from './backup-crypto.mjs';

const scriptsDir = dirname(fileURLToPath(import.meta.url));

test('backup encryption round trips and rejects wrong passwords and tampering', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mm-backup-test-'));
  const file = (name) => join(dir, name);
  try {
    writeFileSync(file('source'), 'synthetic financial backup');
    await encryptBackup(file('source'), file('sealed'), 'synthetic independent passphrase');
    assert.equal(
      readFileSync(file('sealed')).includes(Buffer.from('synthetic financial backup')),
      false,
    );
    await decryptBackup(file('sealed'), file('restored'), 'synthetic independent passphrase');
    assert.equal(readFileSync(file('restored'), 'utf8'), 'synthetic financial backup');
    await assert.rejects(
      decryptBackup(file('sealed'), file('wrong'), 'another independent passphrase'),
    );
    const bytes = readFileSync(file('sealed'));
    bytes[bytes.length - 1] ^= 1;
    writeFileSync(file('tampered'), bytes);
    await assert.rejects(
      decryptBackup(file('tampered'), file('bad'), 'synthetic independent passphrase'),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('backup and restore scripts round trip a WAL SQLite database without the sqlite3 CLI', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mm-backup-roundtrip-'));
  const sourceRoot = join(dir, 'source');
  const backupDir = join(dir, 'backups');
  const restoreRoot = join(dir, 'restored');
  const passphrase = 'synthetic-backup-roundtrip-passphrase';
  let sourceDb;
  let restoredDb;
  try {
    mkdirSync(join(sourceRoot, 'data'), { recursive: true });
    mkdirSync(restoreRoot, { recursive: true });

    const sourceDbPath = join(sourceRoot, 'data', 'money-monitor.db');
    sourceDb = new Database(sourceDbPath);
    sourceDb.pragma('journal_mode = WAL');
    sourceDb.exec(
      "CREATE TABLE transactions (id INTEGER PRIMARY KEY, description TEXT, amount REAL); INSERT INTO transactions (description, amount) VALUES ('Synthetic Coffee', -18.5), ('Synthetic Salary', 12000);",
    );
    writeFileSync(join(sourceRoot, 'data', 'credentials.enc'), 'synthetic-encrypted-creds');
    writeFileSync(join(sourceRoot, '.env'), 'PORT=3000\n');

    // Run backup while the source WAL connection is open to prove online snapshots work.
    const backupRun = spawnSync(process.execPath, [join(scriptsDir, 'backup.mjs'), backupDir], {
      encoding: 'utf8',
      env: {
        ...process.env,
        MM_BACKUP_ROOT: sourceRoot,
        MM_BACKUP_PASSPHRASE: passphrase,
      },
    });
    assert.equal(backupRun.status, 0, backupRun.stderr);

    const archives = readdirSync(backupDir).filter((name) => name.endsWith('.tar.gz.enc'));
    assert.equal(archives.length, 1);

    const restoreRun = spawnSync(
      process.execPath,
      [join(scriptsDir, 'restore.mjs'), join(backupDir, archives[0])],
      {
        encoding: 'utf8',
        input: 'y\n',
        env: {
          ...process.env,
          MM_BACKUP_ROOT: restoreRoot,
          MM_BACKUP_PASSPHRASE: passphrase,
        },
      },
    );
    assert.equal(restoreRun.status, 0, restoreRun.stderr);

    restoredDb = new Database(join(restoreRoot, 'data', 'money-monitor.db'), { readonly: true });
    const rows = restoredDb
      .prepare('SELECT description, amount FROM transactions ORDER BY id')
      .all();
    assert.deepEqual(rows, [
      { description: 'Synthetic Coffee', amount: -18.5 },
      { description: 'Synthetic Salary', amount: 12000 },
    ]);
    assert.equal(
      readFileSync(join(restoreRoot, 'data', 'credentials.enc'), 'utf8'),
      'synthetic-encrypted-creds',
    );
    assert.equal(readFileSync(join(restoreRoot, '.env'), 'utf8'), 'PORT=3000\n');
  } finally {
    sourceDb?.close();
    restoredDb?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
