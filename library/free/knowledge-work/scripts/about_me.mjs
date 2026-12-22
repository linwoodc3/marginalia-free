/**
 * What the agent has learned about the person (learn-me), as a small SQLite
 * file. Node only: uses the built-in node:sqlite (Node 22.13 or later), no
 * packages and no Python. about_me.py does the same with Python; both read
 * and write the same file, and so does Marginalia (`Marginalia/About me.sqlite`).
 *
 * Usage (all output is JSON, UTF-8):
 *   about_me.mjs read [--category C]
 *   about_me.mjs save --key K --category C --value V --status inferred|confirmed --source S
 *   about_me.mjs forget --key K
 *   about_me.mjs clear
 *
 * --file (or KW_ABOUT_ME_FILE) picks the file; default <state dir>/about-me.sqlite,
 * where the state dir is KW_STATE_DIR, else ~/.knowledge-work/state.
 *
 * Writes follow the forum's protocol (lock file, work on a copy, atomic
 * replace), so several agents and hosts can share the file. Forgetting
 * deletes the row and compacts the file: nothing forgotten stays behind.
 * Exit codes: 0 ok, 2 bad arguments, 3 no SQLite in this Node (use
 * about_me.py, or the About me.md fallback in the learn-me skill).
 */
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, renameSync, rmSync, statSync, unlinkSync, fsyncSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CATEGORIES = ['core_work', 'role', 'team', 'schedule', 'deliverable', 'misses', 'need'];
export const STATUSES = ['inferred', 'confirmed'];
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS facts(key TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK(category IN (${CATEGORIES.map((c) => `'${c}'`).join(',')})),
  value TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('inferred','confirmed')),
  source TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);`;
const MAX_VALUE = 500;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;

export function defaultFile() {
  if (process.env.KW_ABOUT_ME_FILE) return process.env.KW_ABOUT_ME_FILE;
  const state = process.env.KW_STATE_DIR || path.join(os.homedir(), '.knowledge-work', 'state');
  return path.join(state, 'about-me.sqlite');
}

async function sqlite() {
  try {
    const emit = process.emitWarning;
    process.emitWarning = () => {}; // node:sqlite announces itself as experimental on some versions
    try { return await import('node:sqlite'); } finally { process.emitWarning = emit; }
  } catch {
    const err = new Error('This Node has no built-in SQLite (needs Node 22.13 or later). Use about_me.py, or keep About me.md as the learn-me skill describes.');
    err.exitCode = 3;
    throw err;
  }
}

function clean(value, label, max = MAX_VALUE) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(`${label} is required`), { exitCode: 2 });
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > max) throw Object.assign(new Error(`${label} is longer than ${max} characters`), { exitCode: 2 });
  return text;
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function lock(file) {
  const lockFile = `${file}.lock`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try { closeSync(openSync(lockFile, 'wx')); return lockFile; } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      try { if (Date.now() - statSync(lockFile).mtimeMs > LOCK_STALE_MS) unlinkSync(lockFile); } catch { /* released */ }
      if (Date.now() > deadline) throw new Error('The about-me file is busy. Try again in a moment.');
      sleep(50);
    }
  }
}

async function open(file, readOnly) {
  const { DatabaseSync } = await sqlite();
  if (readOnly && !existsSync(file)) return null;
  const db = new DatabaseSync(file, readOnly ? { readOnly: true } : {});
  if (!readOnly) db.exec(SCHEMA);
  return db;
}

/** Lock, change a copy, compact it, and swap it in; readers never see a half-written file. */
async function write(file, change) {
  mkdirSync(path.dirname(file), { recursive: true });
  const lockFile = lock(file);
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    if (existsSync(file)) copyFileSync(file, temp);
    const db = await open(temp, false);
    let result;
    try {
      db.exec('BEGIN');
      try { result = change(db); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
      db.exec('VACUUM');
    } finally { db.close(); }
    const fd = openSync(temp, 'r+');
    try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temp, file);
    return result;
  } finally {
    rmSync(temp, { force: true });
    rmSync(`${temp}-journal`, { force: true });
    rmSync(lockFile, { force: true });
  }
}

export async function read(file, category) {
  const db = await open(file, true);
  if (!db) return { facts: [], file, exists: false };
  try {
    const sql = `SELECT key, category, value, status, source, created, updated FROM facts${category ? ' WHERE category = ?' : ''} ORDER BY category, key`;
    const facts = category ? db.prepare(sql).all(category) : db.prepare(sql).all();
    return { facts: facts.map((r) => ({ ...r })), file, exists: true };
  } finally { db.close(); }
}

export async function save(file, input) {
  const key = clean(input.key, 'key', 120);
  const category = clean(input.category, 'category');
  if (!CATEGORIES.includes(category)) throw Object.assign(new Error(`category must be one of ${CATEGORIES.join(', ')}`), { exitCode: 2 });
  const status = clean(input.status, 'status');
  if (!STATUSES.includes(status)) throw Object.assign(new Error('status must be inferred or confirmed'), { exitCode: 2 });
  const value = clean(input.value, 'value');
  const source = clean(input.source, 'source', 300);
  const now = new Date().toISOString();
  return write(file, (db) => {
    // A direct report is recorded only once the person confirms it (work-profile-model.md, Relationships).
    if (category === 'team' && status !== 'confirmed') return { saved: false, reason: 'team members are saved only when the person confirms them', key };
    const old = db.prepare('SELECT status FROM facts WHERE key = ?').get(key);
    // What the person confirmed is not overwritten by a later guess.
    if (old && old.status === 'confirmed' && status === 'inferred') return { saved: false, reason: 'already confirmed by the person; an inferred value does not replace it', key };
    db.prepare(`INSERT INTO facts(key, category, value, status, source, created, updated) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET category=excluded.category, value=excluded.value, status=excluded.status, source=excluded.source, updated=excluded.updated`)
      .run(key, category, value, status, source, now, now);
    return { saved: true, key, category, value, status, source };
  });
}

export async function forget(file, key) {
  const k = clean(key, 'key', 120);
  if (!existsSync(file)) return { forgotten: false, key: k };
  return write(file, (db) => ({ forgotten: db.prepare('DELETE FROM facts WHERE key = ?').run(k).changes > 0, key: k }));
}

export async function clear(file) {
  if (!existsSync(file)) return { cleared: 0 };
  return write(file, (db) => ({ cleared: Number(db.prepare('DELETE FROM facts').run().changes) }));
}

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { out[a.slice(2)] = argv[i + 1]; i++; } else out._.push(a);
  }
  return out;
}

async function main() {
  const a = args(process.argv.slice(2));
  const file = path.resolve(a.file || defaultFile());
  const action = a._[0];
  try {
    let result;
    if (action === 'read') result = await read(file, a.category);
    else if (action === 'save') result = await save(file, a);
    else if (action === 'forget') result = await forget(file, a.key);
    else if (action === 'clear') result = await clear(file);
    else throw Object.assign(new Error('usage: about_me.mjs read|save|forget|clear [--file F] ...'), { exitCode: 2 });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(err.exitCode ?? 1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
