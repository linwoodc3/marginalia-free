import initSqlJs, { type Database } from 'sql.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

/**
 * On-disk, enduring persistence for multi-task skill runs (summarize-
 * corpus's map step, investigate's rounds, debate's per-model answers) —
 * the two things ragamuffin never needed to solve because it runs as a
 * long-lived server, not a plugin that can be reloaded, crashed by Obsidian,
 * or cut off mid-run by a provider's rate limit:
 *
 * 1. RESUME: a run interrupted by a quota/rate-limit error, a crash, or the
 *    user closing Obsidian should not have to redo already-completed,
 *    already-paid-for model calls on its next attempt. `tasks` records each
 *    task's result as it completes; `startOrResumeRun` hands a resumed run
 *    back every task already done, keyed by a stable, deterministic run id
 *    (same skill + same target = same run, recognized automatically).
 * 2. CROSS-RUN ANALYTICS: `citation_checks` accumulates across every run,
 *    every skill, indefinitely — `mostCitedSources` answers "which source
 *    is cited across the most drafts," a question no single run's own
 *    in-memory state could ever answer, because it needs every run.
 *
 * sql.js (SQLite -> WebAssembly), not better-sqlite3 (confirmed broken in
 * Obsidian's renderer — no native addon resolves there) and not the
 * built-in `node:sqlite` (stable only from Node 24; Obsidian's Electron 39
 * bundles Node 22.20, where it's experimental-behind-a-flag a plugin has no
 * way to pass to the embedded runtime). sql.js is pure WASM, same approach
 * several real Obsidian community plugins already use for exactly this
 * reason (SQLite Explorer, SQL Viewer).
 *
 * sql.js is in-memory — nothing here is durable until `save()` writes the
 * exported bytes back to marginalia.sqlite. Every mutating function calls
 * it internally (not left to callers to remember), because the whole point
 * is surviving a crash between two calls, not just surviving a clean exit.
 */

export type RunStatus = 'running' | 'completed' | 'failed' | 'paused_quota' | 'cancelled';
export type TaskStatus = 'done' | 'failed';

export interface ResumedTask {
  status: TaskStatus;
  resultJson: string | null;
}

export interface StartRunResult {
  runId: string;
  /** True when a prior, not-yet-completed run with this exact skill+target already existed — callers should tell the user, never resume silently. */
  isResume: boolean;
  doneTasks: Map<string, ResumedTask>;
}

export interface CitedSourceRanking {
  sourcePath: string;
  /** Distinct drafts/questions this source was cited (and grounded) for — never a raw citation count, which would over-weight one draft that cites the same source many times. */
  draftCount: number;
}

export interface RunDatabase {
  startOrResumeRun(skill: string, target: string): StartRunResult;
  recordTask(runId: string, taskKey: string, status: TaskStatus, resultJson: string | null): void;
  markRunStatus(runId: string, status: RunStatus): void;
  recordCitationCheck(runId: string, draftPath: string, sourcePath: string, claim: string, quotedText: string, grounded: boolean, reason: string): void;
  mostCitedSources(limit: number): CitedSourceRanking[];
  close(): void;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY,
  skill TEXT NOT NULL,
  target TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  run_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  status TEXT NOT NULL,
  result_json TEXT,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (run_id, task_key)
);
CREATE TABLE IF NOT EXISTS citation_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  draft_path TEXT NOT NULL,
  source_path TEXT NOT NULL,
  claim TEXT,
  quoted_text TEXT,
  grounded INTEGER NOT NULL,
  reason TEXT,
  checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_citation_source ON citation_checks(source_path);
`;

/** Deterministic, not random — the entire point is that re-running the identical command on the identical target is recognized as the SAME run on the next invocation, so it can be resumed rather than silently starting over and re-spending already-completed work. */
function stableRunId(skill: string, target: string): string {
  let hash = 0x811c9dc5;
  for (const ch of `${skill}:${target}`) {
    hash ^= ch.codePointAt(0) || 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${skill}-${hash.toString(36)}`;
}

export async function openRunDatabase(vaultPath: string, wasmPath: string): Promise<RunDatabase> {
  // `locateFile` alone is NOT safe here: sql.js only takes the Node
  // `fs.readFileSync` path for whatever locateFile returns when
  // `process.versions.node && process.type !== 'renderer'` — and Obsidian
  // plugins run in Electron's RENDERER process, where process.type IS
  // 'renderer'. That condition is false, so sql.js falls through to its
  // browser/fetch loading path instead — fetching a raw filesystem path
  // (not a URL) would fail in production even though it works fine under
  // plain `node --test` (a real Node process, not Electron, so the
  // condition IS true there — which is exactly why this module's own test
  // suite didn't catch it). Reading the bytes ourselves and passing
  // `wasmBinary` bypasses that environment check entirely — confirmed
  // against sql.js's own source: `k.wasmBinary && (Fa = k.wasmBinary)` is
  // unconditional, not gated on any environment detection.
  // sql.js's type declares wasmBinary as a real standalone ArrayBuffer,
  // not Node's Buffer (a Uint8Array view that can share a larger
  // underlying pool allocation) — slice out exactly this file's bytes
  // rather than handing over a view that could carry unrelated memory
  // alongside it.
  const fileBytes = readFileSync(wasmPath);
  const wasmBinary = fileBytes.buffer.slice(fileBytes.byteOffset, fileBytes.byteOffset + fileBytes.byteLength);
  const SQL = await initSqlJs({ wasmBinary });
  const dbDir = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia');
  const dbPath = path.join(dbDir, 'marginalia.sqlite');
  // A plugin's own data dir normally exists by the time this runs (data.json
  // already lives there), but a brand-new install or a wiped plugin folder
  // must not silently lose every write — writeFileSync does NOT create
  // missing parent directories, and without this, save() below fails on
  // every single call, every write looks like it worked (the error is
  // caught), and nothing is ever actually persisted. Caught exactly that
  // bug live in this module's own test suite before it shipped.
  mkdirSync(dbDir, { recursive: true });
  const existing = existsSync(dbPath) ? readFileSync(dbPath) : undefined;
  const db: Database = new SQL.Database(existing);
  db.exec(SCHEMA);

  function save(): void {
    try {
      writeFileSync(dbPath, Buffer.from(db.export()));
    } catch (err) {
      // Best-effort in the sense that a transient failure must not crash
      // the run it's checkpointing — but silent would make a PERSISTENT
      // failure (e.g. a read-only filesystem) invisible, which is worse
      // than useless for a feature whose entire point is surviving a
      // crash. Logged, not swallowed.
      console.warn(`Marginalia: could not save the run database to ${dbPath} — resume/quota-recovery for this run will not work. ${(err as Error).message}`);
    }
  }

  function startOrResumeRun(skill: string, target: string): StartRunResult {
    const runId = stableRunId(skill, target);
    const now = new Date().toISOString();
    const existingRun = db.exec('SELECT status FROM runs WHERE run_id = ?', [runId]);
    const hasRow = existingRun.length > 0 && existingRun[0].values.length > 0;
    const isResume = hasRow && existingRun[0].values[0][0] !== 'completed';

    if (!hasRow) {
      db.run('INSERT INTO runs (run_id, skill, target, status, started_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [runId, skill, target, 'running', now, now]);
    } else {
      db.run('UPDATE runs SET status = ?, updated_at = ? WHERE run_id = ?', ['running', now, runId]);
    }

    const doneTasks = new Map<string, ResumedTask>();
    const taskRows = db.exec('SELECT task_key, status, result_json FROM tasks WHERE run_id = ?', [runId]);
    if (taskRows.length > 0) {
      for (const row of taskRows[0].values) {
        doneTasks.set(String(row[0]), { status: row[1] as TaskStatus, resultJson: row[2] === null ? null : String(row[2]) });
      }
    }
    save();
    return { runId, isResume, doneTasks };
  }

  function recordTask(runId: string, taskKey: string, status: TaskStatus, resultJson: string | null): void {
    db.run(
      'INSERT INTO tasks (run_id, task_key, status, result_json, completed_at) VALUES (?, ?, ?, ?, ?) ' +
        'ON CONFLICT(run_id, task_key) DO UPDATE SET status = excluded.status, result_json = excluded.result_json, completed_at = excluded.completed_at',
      [runId, taskKey, status, resultJson, new Date().toISOString()],
    );
    save();
  }

  function markRunStatus(runId: string, status: RunStatus): void {
    db.run('UPDATE runs SET status = ?, updated_at = ? WHERE run_id = ?', [status, new Date().toISOString(), runId]);
    save();
  }

  function recordCitationCheck(runId: string, draftPath: string, sourcePath: string, claim: string, quotedText: string, grounded: boolean, reason: string): void {
    db.run(
      'INSERT INTO citation_checks (run_id, draft_path, source_path, claim, quoted_text, grounded, reason, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [runId, draftPath, sourcePath, claim, quotedText, grounded ? 1 : 0, reason, new Date().toISOString()],
    );
    save();
  }

  function mostCitedSources(limit: number): CitedSourceRanking[] {
    const result = db.exec(
      'SELECT source_path, COUNT(DISTINCT draft_path) as draft_count FROM citation_checks WHERE grounded = 1 GROUP BY source_path ORDER BY draft_count DESC LIMIT ?',
      [limit],
    );
    if (result.length === 0) return [];
    return result[0].values.map((row) => ({ sourcePath: String(row[0]), draftCount: Number(row[1]) }));
  }

  return {
    startOrResumeRun,
    recordTask,
    markRunStatus,
    recordCitationCheck,
    mostCitedSources,
    close: () => db.close(),
  };
}

/**
 * Pattern-matched, not provider-specific — covers the common shapes a 429/
 * rate-limit/quota error surfaces as across OpenAI-compatible, Anthropic,
 * and Google APIs ("rate limit", "quota", "RESOURCE_EXHAUSTED", a bare
 * "429"), since OpenCode's own error text is whatever the underlying
 * provider SDK raised, not a normalized shape this code controls.
 */
export function isQuotaExhaustedError(message: string): boolean {
  return /\b(429|rate.?limit|quota|resource_exhausted|too many requests)\b/i.test(message);
}
