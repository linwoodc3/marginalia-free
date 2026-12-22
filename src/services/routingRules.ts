import { promises as fs } from 'fs';
import path from 'path';
import { loadSql } from '../agent/vaultDatabase';
import { bytesOf, digest, replaceFile } from './obligationStore';
import { RULE_EFFECTS, RULE_KINDS, ruleKey, type RoutingRule } from './routing';

import { t } from '../i18n/t';
/**
 * The person's answers, kept as rules ("this list is not mine", "mute this
 * thread") so a page never asks the same thing twice. Stored in the same
 * file as the item ledger (Marginalia/Work state/obligations.sqlite), in a
 * table of its own that the ledger's writers leave alone. One rule per list,
 * sender, file or thread: a newer answer replaces the older one. Same table
 * and rules as the suite's productivity/scripts/routing_rules.py; no Python
 * is needed here.
 */

export const RULES_SCHEMA = `CREATE TABLE IF NOT EXISTS routing_rules(id TEXT PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL,
  effect TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(kind, value));`;

/** Checks a rule and returns it with its value in stored form; errors name the field. */
export function validateRule(rule: RoutingRule): RoutingRule {
  for (const key of ['id', 'value', 'created_at', 'source'] as const) {
    if (typeof rule[key] !== 'string' || !rule[key].trim()) throw new Error(`${key} must be a nonempty string`);
  }
  if (!(RULE_KINDS as readonly string[]).includes(rule.kind)) throw new Error(`kind must be one of ${RULE_KINDS.join(', ')}`);
  if (!(RULE_EFFECTS as readonly string[]).includes(rule.effect)) throw new Error(`effect must be one of ${RULE_EFFECTS.join(', ')}`);
  if (Number.isNaN(Date.parse(rule.created_at))) throw new Error('created_at must be a timestamp');
  const value = ruleKey(rule.kind, rule.value);
  if (!value) throw new Error('value has nothing to match on');
  return { ...rule, value };
}

const sorted = (r: RoutingRule) => JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b))));

export async function loadRoutingRules(file: string): Promise<RoutingRule[]> {
  const bytes = await bytesOf(file);
  if (!bytes || !bytes.length) return [];
  const SQL = await loadSql();
  const db = new SQL.Database(new Uint8Array(bytes));
  try {
    const has = db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='routing_rules'").length > 0;
    if (!has) return [];
    return (db.exec('SELECT data FROM routing_rules ORDER BY created_at, id')[0]?.values ?? []).map(([d]) => JSON.parse(String(d)) as RoutingRule);
  } finally { db.close(); }
}

/** Writes the file only if nobody else changed it meanwhile; reads it back. */
async function change(file: string, edit: (db: import('sql.js').Database) => void): Promise<void> {
  const SQL = await loadSql();
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await bytesOf(file);
    const beforeHash = before ? digest(before) : '';
    const db = before && before.length ? new SQL.Database(new Uint8Array(before)) : new SQL.Database();
    let out: Uint8Array;
    try {
      db.exec(RULES_SCHEMA);
      db.run('BEGIN');
      edit(db);
      db.run('COMMIT');
      out = db.export();
    } finally { db.close(); }
    const now = await bytesOf(file);
    if ((now ? digest(now) : '') !== beforeHash) continue;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temp, out);
    await replaceFile(temp, file);
    return;
  }
  throw new Error('the work state file kept changing while saving; try again');
}

/** Saves the person's answer; a newer answer for the same list, sender, file or thread replaces the older one. */
export async function saveRoutingRule(file: string, rule: RoutingRule): Promise<RoutingRule> {
  const r = validateRule(rule);
  await change(file, (db) => {
    db.run('DELETE FROM routing_rules WHERE id = ? OR (kind = ? AND value = ?)', [r.id, r.kind, r.value]);
    db.run('INSERT INTO routing_rules VALUES (?,?,?,?,?,?)', [r.id, r.kind, r.value, r.effect, r.created_at, sorted(r)]);
  });
  const saved = (await loadRoutingRules(file)).find((x) => x.id === r.id);
  if (!saved || sorted(saved) !== sorted(r)) throw new Error('read-back did not match; check the work state file before trying again');
  return saved;
}

/**
 * The person's page choices that must hold next time: an opportunity answered
 * "Not this time" (final for that item) and today's one thing. Same file, own
 * table; agents read it (marginalia_query_database) when they build the next page.
 */
export const CHOICES_SCHEMA = 'CREATE TABLE IF NOT EXISTS page_choices(kind TEXT NOT NULL, value TEXT NOT NULL, on_date TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(kind, value, on_date));';
export interface PageChoice { kind: 'declined' | 'one_thing'; value: string; on_date: string; at: string }
export async function savePageChoice(file: string, c: PageChoice): Promise<void> {
  if (c.kind !== 'declined' && c.kind !== 'one_thing') throw new Error('kind must be declined or one_thing');
  if (!c.value.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(c.on_date)) throw new Error('a choice needs a value and a date');
  await change(file, (db) => {
    db.exec(CHOICES_SCHEMA);
    // One thing per day: a new pick replaces the old one.
    if (c.kind === 'one_thing') db.run("DELETE FROM page_choices WHERE kind = 'one_thing' AND on_date = ?", [c.on_date]);
    db.run('INSERT OR REPLACE INTO page_choices VALUES (?,?,?,?)', [c.kind, c.value, c.on_date, c.at]);
  });
}
export async function loadPageChoices(file: string): Promise<PageChoice[]> {
  const bytes = await bytesOf(file);
  if (!bytes || !bytes.length) return [];
  const SQL = await loadSql();
  const db = new SQL.Database(new Uint8Array(bytes));
  try {
    if (!db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='page_choices'").length) return [];
    return (db.exec('SELECT kind, value, on_date, at FROM page_choices ORDER BY on_date, at')[0]?.values ?? []).map(([kind, value, on_date, at]) => ({ kind: String(kind) as PageChoice['kind'], value: String(value), on_date: String(on_date), at: String(at) }));
  } finally { db.close(); }
}

export async function removeRoutingRule(file: string, id: string): Promise<boolean> {
  const had = (await loadRoutingRules(file)).some((r) => r.id === id);
  if (had) await change(file, (db) => { db.run('DELETE FROM routing_rules WHERE id = ?', [id]); });
  return had;
}
