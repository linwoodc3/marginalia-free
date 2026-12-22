import initSqlJs, { type SqlJsStatic, type SqlValue } from 'sql.js';
import { createHash } from 'crypto';
import { existsSync, readFileSync, promises as fs } from 'fs';
import path from 'path';
import { nextAgentBackupPath } from './outsideDestination';

/**
 * SQLite files in the vault that agents read and write. SQLite is the
 * default home for structured, durable work state (obligations, logs,
 * tables an agent keeps adding to): one file, queryable with SQL from any
 * agent or tool, and safe to commit with a compare-and-swap.
 *
 * Reads use sql.js on an in-memory copy, so a query can never change the
 * file. Writes happen only inside run_python's sandbox on a scratch copy;
 * trusted code here commits that copy back only when the vault file is
 * still exactly what was copied in.
 */

export const DATABASE_EXTENSIONS = ['.sqlite', '.sqlite3', '.db'];
const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'latin1');
export const DEFAULT_QUERY_ROW_LIMIT = 200;
export const MAX_QUERY_ROW_LIMIT = 5000;

let sqlPromise: Promise<SqlJsStatic> | null = null;

let wasmOverride: string | null = null;

/** Inside Obsidian, __dirname is not the plugin folder; the plugin names the bundled sql-wasm.wasm here at load. */
export function setSqlWasmPath(file: string): void {
  wasmOverride = file;
}

function wasmPath(): string {
  if (wasmOverride && existsSync(wasmOverride)) return wasmOverride;
  // Bundled: the server sits next to sql-wasm.wasm in the plugin folder.
  const beside = path.join(__dirname, 'sql-wasm.wasm');
  if (existsSync(beside)) return beside;
  // Source-checkout tests use the package asset; Obsidian's require has no resolve method.
  const developmentAsset = path.join(__dirname, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  if (existsSync(developmentAsset)) return developmentAsset;
  throw new Error('Marginalia could not find sql-wasm.wasm. Resync the plugin runtime files and reload Marginalia.');
}

export function loadSql(): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    // wasmBinary, not locateFile: see runDatabase.ts for why.
    const bytes = readFileSync(wasmPath());
    const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    sqlPromise = initSqlJs({ wasmBinary });
  }
  return sqlPromise;
}

export function isDatabasePath(file: string): boolean {
  return DATABASE_EXTENSIONS.includes(path.extname(file).toLowerCase());
}

export function isSqliteBytes(bytes: Buffer): boolean {
  return bytes.length === 0 || (bytes.length >= SQLITE_MAGIC.length && bytes.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC));
}

export interface TableSummary {
  name: string;
  type: 'table' | 'view';
  columns: { name: string; type: string; primaryKey: boolean }[];
  rows: number | null;
}

export interface QueryResult {
  columns: string[];
  rows: SqlValue[][];
  rowCount: number;
  truncated: boolean;
}

/** Tables and views with their columns, or the result of one query. Never writes the file. */
export async function queryDatabase(
  file: string,
  query?: string,
  params: SqlValue[] = [],
  limit = DEFAULT_QUERY_ROW_LIMIT,
): Promise<{ tables: TableSummary[] } | QueryResult> {
  const bytes = await fs.readFile(file);
  if (!isSqliteBytes(bytes)) throw new Error(`${path.basename(file)} is not a SQLite database.`);
  const SQL = await loadSql();
  const db = new SQL.Database(bytes);
  try {
    if (!query || !query.trim()) return { tables: describeTables(db) };
    const cap = Math.min(Math.max(Math.trunc(limit) || DEFAULT_QUERY_ROW_LIMIT, 1), MAX_QUERY_ROW_LIMIT);
    const statement = db.prepare(query);
    try {
      if (params.length) statement.bind(params);
      const columns = statement.getColumnNames();
      const rows: SqlValue[][] = [];
      let truncated = false;
      while (statement.step()) {
        if (rows.length === cap) {
          truncated = true;
          break;
        }
        rows.push(statement.get());
      }
      return { columns, rows, rowCount: rows.length, truncated };
    } finally {
      statement.free();
    }
  } finally {
    db.close();
  }
}

function describeTables(db: import('sql.js').Database): TableSummary[] {
  const result = db.exec("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name");
  const tables: TableSummary[] = [];
  for (const [name, type] of result[0]?.values ?? []) {
    const quoted = `"${String(name).replace(/"/g, '""')}"`;
    const columns = (db.exec(`PRAGMA table_info(${quoted})`)[0]?.values ?? []).map((col) => ({
      name: String(col[1]),
      type: String(col[2] ?? ''),
      primaryKey: Number(col[5]) > 0,
    }));
    let rows: number | null = null;
    try {
      rows = Number(db.exec(`SELECT COUNT(*) FROM ${quoted}`)[0]?.values[0]?.[0] ?? 0);
    } catch {
      // A view over a missing table still lists; it just has no count.
    }
    tables.push({ name: String(name), type: type === 'view' ? 'view' : 'table', columns, rows });
  }
  return tables;
}

async function fingerprint(file: string): Promise<string | null> {
  try {
    return createHash('sha256').update(await fs.readFile(file)).digest('hex');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export interface StagedDatabase {
  /** Vault file the agent asked to write. */
  vaultFile: string;
  /** Scratch copy the script sees by basename. */
  scratchFile: string;
  /** sha256 of the vault file when copied in; null when it did not exist yet. */
  before: string | null;
}

export type DatabaseCommitStatus = 'unchanged' | 'created' | 'committed' | 'conflict' | 'invalid';

export interface DatabaseCommit {
  path: string;
  status: DatabaseCommitStatus;
  detail?: string;
  backupPath?: string;
}

/** Copies each database into scratch under its basename. A missing file starts empty, so the script can create it. */
export async function stageDatabases(vaultFiles: string[], scratchDir: string, takenBasenames: Set<string>): Promise<StagedDatabase[]> {
  const staged: StagedDatabase[] = [];
  for (const vaultFile of vaultFiles) {
    if (!isDatabasePath(vaultFile)) throw new Error(`Databases must end in ${DATABASE_EXTENSIONS.join(', ')}: ${vaultFile}`);
    const basename = path.basename(vaultFile);
    if (takenBasenames.has(basename)) throw new Error(`Input files must have unique basenames for sandbox copy-in: ${basename}`);
    takenBasenames.add(basename);
    const scratchFile = path.join(scratchDir, basename);
    const before = await fingerprint(vaultFile);
    if (before !== null) {
      const stat = await fs.lstat(vaultFile);
      if (!stat.isFile()) throw new Error(`Databases must be regular files: ${vaultFile}`);
      const bytes = await fs.readFile(vaultFile);
      if (!isSqliteBytes(bytes)) throw new Error(`${basename} is not a SQLite database.`);
      await fs.writeFile(scratchFile, bytes);
    }
    staged.push({ vaultFile, scratchFile, before });
  }
  return staged;
}

/**
 * Writes each changed scratch database back to the vault, atomically, but
 * only if the vault file still matches what was copied in. A conflict
 * leaves the vault file untouched; the caller reruns against the new state.
 */
export async function commitDatabases(staged: StagedDatabase[], workspaceRoot: string, refuseWrite?: (target: string) => string | null): Promise<DatabaseCommit[]> {
  const commits: DatabaseCommit[] = [];
  for (const item of staged) {
    const rel = path.relative(workspaceRoot, item.vaultFile).split(path.sep).join('/');
    const after = await fingerprint(item.scratchFile);
    if (after === item.before || after === null) {
      commits.push({ path: rel, status: 'unchanged' });
      continue;
    }
    const wal = `${item.scratchFile}-wal`;
    if (existsSync(wal) && (await fs.stat(wal)).size > 0) {
      commits.push({ path: rel, status: 'invalid', detail: 'The script left uncheckpointed WAL changes. Close every connection (or use journal_mode=DELETE) before the script ends.' });
      continue;
    }
    const bytes = await fs.readFile(item.scratchFile);
    if (!isSqliteBytes(bytes) || bytes.length === 0) {
      commits.push({ path: rel, status: 'invalid', detail: 'The script replaced the database with something that is not SQLite.' });
      continue;
    }
    const live = await fingerprint(item.vaultFile);
    if (live !== item.before) {
      commits.push({ path: rel, status: 'conflict', detail: 'The database changed in the vault while the script ran. Nothing was written; read it again and retry.' });
      continue;
    }
    let backupPath: string | undefined;
    if (item.before !== null) {
      const backup = nextAgentBackupPath(workspaceRoot, item.vaultFile);
      const refusal = refuseWrite?.(backup);
      if (refusal) {
        commits.push({ path: rel, status: 'invalid', detail: `Could not save a backup: ${refusal}` });
        continue;
      }
      await fs.mkdir(path.dirname(backup), { recursive: true });
      await fs.copyFile(item.vaultFile, backup);
      backupPath = path.relative(workspaceRoot, backup).split(path.sep).join('/');
      if (await fingerprint(item.vaultFile) !== item.before) {
        commits.push({ path: rel, status: 'conflict', detail: 'The database changed while Marginalia saved its backup. Nothing was written; read it again and retry.', backupPath });
        continue;
      }
    }
    await fs.mkdir(path.dirname(item.vaultFile), { recursive: true });
    const temp = path.join(path.dirname(item.vaultFile), `.${path.basename(item.vaultFile)}.${process.pid}.${Date.now()}.tmp`);
    try {
      await fs.writeFile(temp, bytes);
      const handle = await fs.open(temp, 'r+');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temp, item.vaultFile);
    } finally {
      await fs.rm(temp, { force: true });
    }
    commits.push({ path: rel, status: item.before === null ? 'created' : 'committed', ...(backupPath ? { backupPath } : {}) });
  }
  return commits;
}
