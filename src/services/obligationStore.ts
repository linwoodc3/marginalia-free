import { toText } from './toText';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { loadSql } from '../agent/vaultDatabase';

import { t as i18nT } from '../i18n/t';
/**
 * The person's obligations, written by Marginalia itself when they press
 * Done, Move date, Hand off or Add to my list on a page. No agent runtime or
 * Python is involved. Same file and rules as the suite's
 * productivity/scripts/obligation_store.py, so agents (marginalia_query_database,
 * run_python) and the suite read what the person did: one table of current
 * records, one of events, a revision, and the open_obligations view.
 *
 * Safety: a write starts from the file's exact bytes and is committed only
 * if the file is unchanged when the new copy is ready (compare-and-swap); a
 * page row whose record changed since the page was made is refused, never
 * overwritten; every write is read back.
 */

export const OBLIGATIONS_FILE = 'Marginalia/Work state/obligations.sqlite';

const ACTIVE = new Set(['requested', 'committed']);
const TERMINAL = new Set(['completed', 'cancelled', 'superseded']);
const EDITABLE = new Set(['title', 'owner', 'counterparty', 'due', 'due_basis', 'completion_criterion', 'related_refs', 'lane', 'lane_reason']);
/** How the item reached the person (src/services/routing.ts); optional, so older records stay valid. */
const LANES = new Set(['to_you', 'team', 'copied']);
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, status TEXT NOT NULL, title TEXT NOT NULL, owner TEXT NOT NULL,
  counterparty TEXT NOT NULL, due TEXT, updated_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events(event_id TEXT PRIMARY KEY, record_id TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_record ON events(record_id, at);
CREATE VIEW IF NOT EXISTS open_obligations AS
  SELECT id, status, title, owner, counterparty, due, updated_at FROM records WHERE status IN ('requested', 'committed');`;

export type ObligationRecord = { id: string; status: string; title: string; owner: string; counterparty: string; due?: string | null; due_basis?: string; updated_at: string; created_at?: string; source_refs?: string[]; [k: string]: unknown };
export interface ObligationEvent { event_id: string; record_id: string; kind: string; at: string; source_refs: string[]; fields: Record<string, unknown> }
export interface ObligationState { schema_version: '1.0'; revision: number; records: Record<string, ObligationRecord>; events: Record<string, ObligationEvent> }

const empty = (): ObligationState => ({ schema_version: '1.0', revision: 0, records: {}, events: {} });
const need = (v: unknown, label: string) => { if (typeof v !== 'string' || !v.trim()) throw new Error(`${label} must be a nonempty string`); };
function instant(v: unknown): number {
  if (typeof v !== 'string' || !/(?:[zZ]|[+-]\d{2}:\d{2})$/.test(v)) throw new Error('timestamps need an explicit UTC offset');
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new Error(`invalid timestamp: ${v}`);
  return t;
}
/** Keys in sorted order, like Python's json.dumps(sort_keys=True), so both writers store the same text. */
const sortedJson = (v: unknown): string => JSON.stringify(v, (_k, value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, (value as Record<string, unknown>)[k]])) : value));

function validateRecord(r: ObligationRecord): void {
  for (const k of ['title', 'owner', 'counterparty'] as const) need(r[k], k);
  if (!ACTIVE.has(r.status) && !TERMINAL.has(r.status)) throw new Error('invalid obligation status');
  if (r.due != null) {
    if (typeof r.due !== 'string' || (r.due.length === 10 ? Number.isNaN(Date.parse(`${r.due}T00:00:00Z`)) : Number.isNaN(instant(r.due)))) throw new Error('due must be an ISO date or offset-aware timestamp');
    need(r.due_basis, 'due_basis');
  }
  const x = r as ObligationRecord & { lane?: unknown; lane_reason?: unknown };
  if (x.lane !== undefined && !LANES.has(toText(x.lane))) throw new Error('lane must be to_you, team or copied');
  if (x.lane_reason !== undefined) need(x.lane_reason, 'lane_reason');
}

/** obligation_store.py's apply_event, rule for rule. Returns the new state and whether anything changed. */
export function applyObligationEvent(state: ObligationState, event: ObligationEvent, expectedRevision: number): { state: ObligationState; applied: boolean } {
  for (const k of ['event_id', 'record_id', 'kind', 'at'] as const) need(event[k], k);
  instant(event.at);
  if (!Array.isArray(event.source_refs) || !event.source_refs.length) throw new Error('source_refs must be a nonempty list');
  const fields = event.fields ?? {};
  const prior = state.events[event.event_id];
  if (prior) {
    if (sortedJson(prior) !== sortedJson(event)) throw new Error('event ID reused for different content');
    return { state: structuredClone(state), applied: false };
  }
  if (state.revision !== expectedRevision) throw new Error(`revision conflict: expected ${expectedRevision}, found ${state.revision}`);
  const next = structuredClone(state);
  const old = next.records[event.record_id];
  if (old && instant(event.at) < instant(old.updated_at)) throw new Error('event predates current record; reconcile before applying');
  const keys = Object.keys(fields);
  let record: ObligationRecord;
  if (event.kind === 'create') {
    if (old) throw new Error('record ID already exists');
    if (keys.some((k) => !EDITABLE.has(k) && k !== 'status')) throw new Error('unsupported create fields');
    record = { id: event.record_id, ...(fields as object) } as ObligationRecord;
    if (!ACTIVE.has(record.status)) throw new Error('create status must be requested or committed');
    record.created_at = event.at;
  } else {
    if (!old) throw new Error('record not found');
    record = old;
    if (event.kind === 'accept' || event.kind === 'amend') {
      const allowed = event.kind === 'amend' ? EDITABLE : new Set(['due', 'due_basis']);
      if (keys.some((k) => !allowed.has(k))) throw new Error('unsupported update fields');
      if (event.kind === 'accept' && record.status !== 'requested') throw new Error('only a requested obligation can be accepted');
      if (event.kind === 'amend' && !ACTIVE.has(record.status)) throw new Error('reopen a terminal record before amending it');
      Object.assign(record, fields);
      if (event.kind === 'accept') record.status = 'committed';
    } else if (['complete', 'cancel', 'supersede', 'reopen'].includes(event.kind)) {
      if (keys.some((k) => k !== 'reason' && !(event.kind === 'supersede' && k === 'replacement_id'))) throw new Error('unsupported transition fields');
      need(fields.reason, 'reason');
      if (event.kind === 'reopen') {
        if (!TERMINAL.has(record.status)) throw new Error('only a terminal record can be reopened');
        record.status = 'committed';
        delete record.replacement_id;
      } else {
        if (!ACTIVE.has(record.status)) throw new Error('record already terminal');
        if (event.kind === 'complete' && record.status !== 'committed') throw new Error('a request is not an accepted obligation');
        if (event.kind === 'supersede') {
          const r = toText(fields.replacement_id ?? '');
          need(r, 'replacement_id');
          if (r === event.record_id || !ACTIVE.has(String(next.records[r]?.status))) throw new Error('replacement must refer to another active record');
          record.replacement_id = r;
        }
        record.status = ({ complete: 'completed', cancel: 'cancelled', supersede: 'superseded' } as Record<string, string>)[event.kind];
      }
    } else throw new Error(`unknown event kind: ${event.kind}`);
  }
  validateRecord(record);
  record.updated_at = event.at;
  record.source_refs = [...new Set([...(record.source_refs ?? []), ...event.source_refs])];
  next.records[event.record_id] = record;
  next.events[event.event_id] = structuredClone(event);
  next.revision += 1;
  return { state: next, applied: true };
}

type Db = import('sql.js').Database;
function readDb(db: Db): ObligationState {
  const rows = (sql: string) => { const r = db.exec(sql)[0]; return r ? r.values : []; };
  const meta = Object.fromEntries(rows('SELECT key, value FROM meta').map(([k, v]) => [String(k), String(v)]));
  if (meta.schema_version && meta.schema_version !== '1.0') throw new Error('unsupported obligations schema');
  return {
    schema_version: '1.0', revision: Number(meta.revision ?? 0),
    records: Object.fromEntries(rows('SELECT id, data FROM records').map(([i, d]) => [String(i), JSON.parse(String(d))])),
    events: Object.fromEntries(rows('SELECT event_id, data FROM events').map(([i, d]) => [String(i), JSON.parse(String(d))])),
  };
}
function writeDb(db: Db, s: ObligationState): void {
  db.run("INSERT OR REPLACE INTO meta VALUES ('schema_version', ?), ('revision', ?)", [s.schema_version, String(s.revision)]);
  db.run('DELETE FROM records');
  for (const r of Object.values(s.records)) db.run('INSERT INTO records VALUES (?,?,?,?,?,?,?,?)', [r.id, r.status, r.title, r.owner, r.counterparty, r.due ?? null, r.updated_at, sortedJson(r)]);
  db.run('DELETE FROM events');
  for (const [i, e] of Object.entries(s.events)) db.run('INSERT INTO events VALUES (?,?,?,?,?)', [i, e.record_id, e.kind, e.at, sortedJson(e)]);
}
export const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export async function bytesOf(file: string): Promise<Buffer | null> {
  try { return await fs.readFile(file); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
}

export async function loadObligations(file: string): Promise<ObligationState> {
  const bytes = await bytesOf(file);
  if (!bytes || !bytes.length) return empty();
  const SQL = await loadSql();
  const db = new SQL.Database(new Uint8Array(bytes));
  try {
    const tables = new Set((db.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values ?? []).map(([n]) => String(n)));
    return ['meta', 'records', 'events'].every((t) => tables.has(t)) ? readDb(db) : empty();
  } finally { db.close(); }
}

/** Applies one event against the file's current revision; commits only if the file did not change meanwhile. */
export async function saveObligationEvent(file: string, event: ObligationEvent): Promise<{ applied: boolean; revision: number; record: ObligationRecord }> {
  const SQL = await loadSql();
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await bytesOf(file);
    // Hash before sql.js sees the bytes: it may reuse the buffer it is given.
    const beforeHash = before ? digest(before) : '';
    const db = before && before.length ? new SQL.Database(new Uint8Array(before)) : new SQL.Database();
    let out: Uint8Array;
    let result: { state: ObligationState; applied: boolean };
    try {
      db.exec(SCHEMA);
      const current = readDb(db);
      result = applyObligationEvent(current, event, current.revision);
      if (!result.applied) return { applied: false, revision: current.revision, record: current.records[event.record_id] };
      db.run('BEGIN');
      writeDb(db, result.state);
      db.run('COMMIT');
      out = db.export();
    } finally { db.close(); }
    const now = await bytesOf(file);
    if ((now ? digest(now) : '') !== beforeHash) continue; // someone else wrote; start again from their version
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temp, out);
    await replaceFile(temp, file);
    const saved = await loadObligations(file);
    if (sortedJson(saved.records[event.record_id]) !== sortedJson(result.state.records[event.record_id])) throw new Error('read-back did not match; check the obligations file before trying again');
    return { applied: true, revision: saved.revision, record: saved.records[event.record_id] };
  }
  throw new Error('the obligations file kept changing while saving; try again');
}

/**
 * Windows briefly locks a file that antivirus is scanning or another app has open (EPERM, EBUSY, EACCES),
 * so replacing it can fail for a moment. Retry for about two seconds, then say plainly what to do.
 */
export async function replaceFile(temp: string, file: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try { await fs.rename(temp, file); return; } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? '';
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(code) || attempt >= 8) {
        await fs.rm(temp, { force: true }).catch(() => {});
        if (['EPERM', 'EBUSY', 'EACCES'].includes(code)) throw new Error('your list file is open in another program (or being scanned); close it and try again');
        throw e;
      }
      await new Promise((r) => setTimeout(r, 50 * 2 ** Math.min(attempt, 5)));
    }
  }
}

/** A local timestamp with its UTC offset, as the store requires. */
export function nowWithOffset(d = new Date()): string {
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const o = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${o < 0 ? '-' : '+'}${p(o / 60)}:${p(o % 60)}`;
}

export type PageAction = 'complete' | 'move' | 'reassign' | 'reopen' | 'track' | 'accept' | 'cancel' | 'done_new';
/** What a page row knows (viz.ts actionPayload). */
export interface PageRow { k: string; t: string; o?: string; d?: string; c?: string; x?: boolean; r?: string; s?: string }

/** A page row that has no record gets this id when added, so the same row finds its record next time. */
export const trackedId = (row: PageRow) => `trk-${row.k.replace(/^t-/, '')}`;

/**
 * The event for what the person did on a page row. `page` names the page,
 * which becomes the evidence (source_refs) for the change. Moves and
 * handoffs carry the reason in the record, so anyone reading it later knows
 * the person made the change and where.
 */
export function pageEvent(row: PageRow, action: PageAction, page: string, value?: string, at = nowWithOffset(), origin?: { ref: string; where: string }): ObligationEvent[] {
  const ref = origin?.ref ?? `page:${page}`;
  const where = origin?.where ?? `page '${page}'`;
  const id = (suffix: string) => `mpg-${createHash('sha256').update(`${row.k}\u0000${action}\u0000${value ?? ''}\u0000${at}\u0000${suffix}`).digest('hex').slice(0, 20)}`;
  const recordId = row.r ?? trackedId(row);
  const base = (kind: string, fields: Record<string, unknown>, suffix = ''): ObligationEvent => ({ event_id: id(suffix), record_id: recordId, kind, at, source_refs: [ref], fields });
  const create = () => base('create', {
    title: row.t.trim(), owner: (row.o || 'me').trim(), counterparty: (row.c || 'not recorded').trim(), status: 'committed',
    ...(row.d ? { due: row.d, due_basis: `date on ${where}, added by the person` } : {}),
  }, 'create');
  switch (action) {
    case 'track': return [create()];
    case 'done_new': return [create(), base('complete', { reason: `marked done by the person on ${where}` }, 'done')];
    case 'complete': return [base('complete', { reason: `marked done by the person on ${where}` })];
    case 'reopen': return [base('reopen', { reason: `reopened by the person on ${where}` })];
    case 'cancel': return [base('cancel', { reason: `removed by the person on ${where}` })];
    case 'accept': return [base('accept', {})];
    case 'move':
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('pick a date');
      return [base('amend', { due: value, due_basis: `moved by the person on ${where}` })];
    case 'reassign':
      if (!value?.trim()) throw new Error('say who takes it');
      return [base('amend', { owner: value.trim() })];
  }
}

const noteFollowUpKey = (noteId: string, index: number) => `tn-${noteId}-${index}`;
/** The list item a team note's follow-up becomes; the note keeps it as `list_id`. */
export const noteFollowUpListId = (noteId: string, index: number) => trackedId({ k: noteFollowUpKey(noteId, index), t: '' });

/** Whether each list item is closed (done or removed), for the notes that point at them. */
export async function closedListItems(file: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const records = (await loadObligations(file)).records;
  return new Set(ids.filter((id) => TERMINAL.has(String(records[id]?.status))));
}

/**
 * Follow-ups the manager ticked on a saved team note join their list, once:
 * the record id comes from the note, so saving the card again adds nothing.
 * Returns one plain line per follow-up for the card.
 */
export async function trackNoteFollowUps(file: string, person: string, noteId: string, followUps: { text: string; due?: string }[]): Promise<string[]> {
  const existing = (await loadObligations(file)).records;
  const lines: string[] = [];
  for (const [i, f] of followUps.entries()) {
    const row: PageRow = { k: noteFollowUpKey(noteId, i), t: f.text, o: 'me', c: person, ...(f.due ? { d: f.due } : {}) };
    if (!existing[trackedId(row)]) for (const event of pageEvent(row, 'track', `team note for ${person}`)) await saveObligationEvent(file, event);
    lines.push(i18nT("Added to your list: {0}{1}", f.text, f.due ? i18nT(" (by {0})", f.due) : ''));
  }
  return lines;
}
