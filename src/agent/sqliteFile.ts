import type { Database } from 'sql.js';
import { closeSync, openSync, statSync, unlinkSync, promises as fs } from 'fs';
import path from 'path';
import { loadSql } from './vaultDatabase';

/**
 * One SQLite file in the vault shared by several writers (each conversation
 * runs its own MCP server process), in the protocol the knowledge-work
 * suite's Python and Node helpers also follow: take `<file>.lock`, reload
 * the file, apply the change, write a copy and rename it into place. Reads
 * load the current file without a lock (a rename is all-or-nothing).
 */

const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;

/** The file in memory with its schema applied; a missing file is a new, empty database. */
export async function loadSqliteFile(file: string, schema: string, setup = ''): Promise<Database> {
  const SQL = await loadSql();
  let bytes: Buffer | null = null;
  try {
    bytes = await fs.readFile(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  if (setup) db.exec(setup);
  db.exec(schema);
  return db;
}

async function acquireLock(lock: string, busy: string): Promise<void> {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(lock, 'wx'));
      return;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      try {
        // A writer that crashed leaves its lock; past this age it is not working any more.
        if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) unlinkSync(lock);
      } catch {
        // Released between the two calls.
      }
      if (Date.now() > deadline) throw new Error(busy);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

export interface WriteOptions {
  /** Statements run before the schema (e.g. PRAGMA foreign_keys). */
  setup?: string;
  /** Message when another writer holds the lock too long. */
  busy: string;
  /** Rebuild the file so deleted rows leave nothing behind (for data a person can ask to forget). */
  vacuum?: boolean;
}

export async function writeSqliteFile<T>(file: string, schema: string, change: (db: Database) => T, options: WriteOptions): Promise<T> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const lock = `${file}.lock`;
  await acquireLock(lock, options.busy);
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    const db = await loadSqliteFile(file, schema, options.setup);
    try {
      db.exec('BEGIN');
      let result: T;
      try {
        result = change(db);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      if (options.vacuum) db.exec('VACUUM');
      await fs.writeFile(temp, Buffer.from(db.export()));
      const handle = await fs.open(temp, 'r+');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temp, file);
      return result;
    } finally {
      db.close();
    }
  } finally {
    await fs.rm(temp, { force: true });
    await fs.rm(lock, { force: true });
  }
}
