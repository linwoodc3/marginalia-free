import JSZip from 'jszip';
import { graphStats } from './noteMigrationGraph';
import { safeRelPath, safeSegment, type Plan, type SourceFile, type VaultPlan } from './noteMigration';

import type { MapFile } from './folderMap';
import { t as i18nT } from '../i18n/t';
/**
 * The part of moving notes that writes. It only runs a plan the person has seen, and it follows
 * five rules that the tests check:
 *  1. A backup is written and checked before anything else changes. If the check fails, nothing is written.
 *  2. A file that already exists is never overwritten.
 *  3. Imported notes land in a staging folder first and move into place only on a second go-ahead.
 *  4. Every step is logged as it happens, so a stopped run can still be undone.
 *  5. Undo only touches a file that is still as Marginalia left it; a file the person changed is left alone and listed.
 *
 * `VaultIO` is the vault as this file sees it, so tests can use a plain in-memory vault. In
 * Obsidian, `rename` is `fileManager.renameFile` (which updates links) and `trash` is the vault's
 * own trash (recoverable).
 */

export interface VaultIO {
  exists(path: string): Promise<boolean>;
  mkdirp(folder: string): Promise<void>;
  write(path: string, text: string): Promise<void>;
  writeBinary(path: string, bytes: Uint8Array): Promise<void>;
  readBinary(path: string): Promise<Uint8Array>;
  stat(path: string): Promise<{ size: number } | null>;
  rename(from: string, to: string): Promise<void>;
  trash(path: string): Promise<void>;
  /** Deletes for good. Only used for Marginalia's own log copies in the hidden backup folder, never for a note. */
  remove(path: string): Promise<void>;
  /** Every file (not folder) under a folder, recursively. */
  listFiles(folder: string): Promise<string[]>;
  /** Folders that are now empty can be removed; false if the folder has anything in it. */
  removeFolderIfEmpty(folder: string): Promise<boolean>;
}

export const BACKUP_ROOT = '.marginalia-backups';
export const STAGING_ROOT = '_Marginalia import';
/** Above this, an in-memory backup zip is unsafe; the person must confirm their own copy instead. */
export const MAX_AUTO_BACKUP_BYTES = 1024 ** 3;

export interface BackupEntry { path: string; size: number; read: () => Promise<Uint8Array> }
export interface BackupResult { ok: boolean; reason?: string; path?: string; entries: number; bytes: number; kind: 'zip' | 'own-copy' }

export interface LogCreated { path: string; size: number; staged?: string }
export interface LogMove { from: string; to: string; size?: number }
export type LogStatus = 'backed-up' | 'staged' | 'placed' | 'moved' | 'undone' | 'stopped';
export interface MigrationLog {
  version: 1;
  id: string;
  kind: 'import' | 'organize';
  source: string;
  startedAt: string;
  status: LogStatus;
  backup: BackupResult | null;
  /** Import: files written to staging, with the place each one is going. */
  created: LogCreated[];
  /** Organize, or import files already placed. */
  moves: LogMove[];
  notPlaced: Array<{ path: string; why: string }>;
  undone?: { trashed: number; restored: number; skipped: Array<{ path: string; why: string }> };
}

export function newMigrationId(source: string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-');
  return `${stamp}-${safeSegment(source, 'notes').replace(/\s+/g, '-').slice(0, 30)}`;
}

const logPath = (id: string) => `${BACKUP_ROOT}/${id}/log.json`;
async function saveLog(io: VaultIO, log: MigrationLog): Promise<void> {
  await io.mkdirp(`${BACKUP_ROOT}/${log.id}`);
  const path = logPath(log.id);
  // the log is the one file we do replace; write a new copy first so a crash leaves one of them whole
  const tmp = `${path}.new`;
  if (await io.exists(tmp)) await io.remove(tmp);
  await io.write(tmp, JSON.stringify(log, null, 2));
  if (await io.exists(path)) await io.remove(path);
  await io.rename(tmp, path);
}

export async function readLog(io: VaultIO, id: string): Promise<MigrationLog | null> {
  for (const p of [logPath(id), `${logPath(id)}.new`]) {
    if (!(await io.exists(p))) continue;
    try { return JSON.parse(new TextDecoder().decode(await io.readBinary(p))) as MigrationLog; } catch { /* try the other copy */ }
  }
  return null;
}

/** The runs on record, newest first. */
export async function listLogs(io: VaultIO): Promise<MigrationLog[]> {
  const files = await io.listFiles(BACKUP_ROOT).catch(() => [] as string[]);
  const ids = [...new Set(files.map((f) => /^\.marginalia-backups\/([^/]+)\/log\.json(\.new)?$/.exec(f)?.[1]).filter((x): x is string => !!x))];
  const logs = (await Promise.all(ids.map((id) => readLog(io, id)))).filter((l): l is MigrationLog => !!l);
  return logs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

// ---------- backup ----------

/**
 * Zips every file given, writes the zip into the hidden backup folder, reads it back, and
 * compares the count and every size. `ok` is false (and nothing else should run) unless all match.
 */
export async function makeBackup(io: VaultIO, id: string, entries: BackupEntry[], onProgress?: (done: number, total: number) => void): Promise<BackupResult> {
  const bytes = entries.reduce((n, e) => n + e.size, 0);
  if (bytes > MAX_AUTO_BACKUP_BYTES) return { ok: false, reason: 'too-big', entries: entries.length, bytes, kind: 'zip' };
  const zip = new JSZip();
  const seen = new Set<string>();
  let i = 0;
  for (const e of entries) {
    let name = safeRelPath(e.path) || `file-${i}`;
    for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${safeRelPath(e.path)} (${n})`;
    seen.add(name.toLowerCase());
    let data: Uint8Array;
    try { data = await e.read(); } catch { return { ok: false, reason: i18nT("Could not read {0} to back it up.", e.path), entries: entries.length, bytes, kind: 'zip' }; }
    if (data.length !== e.size) return { ok: false, reason: `${e.path} changed while it was being copied. Try again.`, entries: entries.length, bytes, kind: 'zip' };
    zip.file(name, data, { binary: true, createFolders: false });
    onProgress?.(++i, entries.length);
  }
  const out = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 3 } });
  const path = `${BACKUP_ROOT}/${id}/original-files.zip`;
  await io.mkdirp(`${BACKUP_ROOT}/${id}`);
  if (await io.exists(path)) return { ok: false, reason: i18nT('A backup with this name already exists.'), entries: entries.length, bytes, kind: 'zip' };
  await io.writeBinary(path, out);
  // read it back from where it was stored, not from memory
  try {
    const stored = await io.readBinary(path);
    if (stored.length !== out.length) return { ok: false, reason: i18nT('The backup file was not written in full.'), entries: entries.length, bytes, kind: 'zip' };
    const back = await JSZip.loadAsync(stored);
    const files = Object.values(back.files).filter((f) => !f.dir);
    if (files.length !== entries.length) return { ok: false, reason: i18nT("The backup has {0} of {1} files.", files.length, entries.length), entries: entries.length, bytes, kind: 'zip' };
    let total = 0;
    for (const f of files) total += (await f.async('uint8array')).length;
    if (total !== bytes) return { ok: false, reason: i18nT('The backup sizes do not match the originals.'), entries: entries.length, bytes, kind: 'zip' };
  } catch {
    return { ok: false, reason: i18nT('The backup could not be opened again to check it.'), entries: entries.length, bytes, kind: 'zip' };
  }
  return { ok: true, path, entries: entries.length, bytes, kind: 'zip' };
}

export function ownCopyBackup(entries: number, bytes: number): BackupResult { return { ok: true, entries, bytes, kind: 'own-copy' }; }

// ---------- import: back up, stage, place, undo ----------

export interface RunHooks { onProgress?: (done: number, total: number, what: string) => void; aborted?: () => boolean }

async function freeName(io: VaultIO, path: string): Promise<string> {
  if (!(await io.exists(path))) return path;
  const dot = path.lastIndexOf('.');
  const slash = path.lastIndexOf('/');
  const stem = dot > slash ? path.slice(0, dot) : path;
  const ext = dot > slash ? path.slice(dot) : '';
  for (let n = 2; n < 1000; n++) { const p = `${stem} ${n}${ext}`; if (!(await io.exists(p))) return p; }
  throw new Error(i18nT('No free name'));
}

function parentOf(path: string): string { const i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }

/**
 * Step 1 of an import: the backup of the original export, checked. Writes the log. Returns the
 * log (status 'backed-up') or the reason it stopped. Nothing but the backup has been written.
 */
export async function startImport(io: VaultIO, args: { id: string; source: string; original: BackupEntry[]; ownCopyConfirmed: boolean }, hooks: RunHooks = {}): Promise<{ ok: true; log: MigrationLog } | { ok: false; reason: string }> {
  let backup = await makeBackup(io, args.id, args.original, (d, t) => hooks.onProgress?.(d, t, 'backup'));
  if (!backup.ok && backup.reason === 'too-big' && args.ownCopyConfirmed) backup = ownCopyBackup(backup.entries, backup.bytes);
  if (!backup.ok) return { ok: false, reason: backup.reason === 'too-big' ? i18nT('This export is larger than 1 GB, which is too big to copy into the vault safely. Make your own copy of it, then tick the box that says you did.') : (backup.reason ?? i18nT('The backup did not pass its check.')) };
  const log: MigrationLog = { version: 1, id: args.id, kind: 'import', source: args.source, startedAt: new Date().toISOString(), status: 'backed-up', backup, created: [], moves: [], notPlaced: [] };
  await saveLog(io, log);
  return { ok: true, log };
}

/** Step 2: write every planned note and file into the staging folder. Existing files are never overwritten. */
export async function stageImport(io: VaultIO, log: MigrationLog, plan: Plan, hooks: RunHooks = {}): Promise<MigrationLog> {
  const stage = `${STAGING_ROOT}/${log.id}`;
  const jobs: Array<{ final: string; bytes: () => Promise<Uint8Array> }> = [
    ...[...plan.notes, ...plan.extras].map((n) => ({ final: n.path, bytes: async () => new TextEncoder().encode(n.content) })),
    ...plan.attachments.map((a) => ({ final: a.path, bytes: a.read })),
  ];
  let done = 0;
  for (const job of jobs) {
    if (hooks.aborted?.()) { log.status = 'stopped'; await saveLog(io, log); return log; }
    const target = await freeName(io, `${stage}/${safeRelPath(job.final)}`);
    await io.mkdirp(parentOf(target));
    const data = await job.bytes();
    await io.writeBinary(target, data);
    const st = await io.stat(target);
    if (!st || st.size !== data.length) {
      log.notPlaced.push({ path: job.final, why: i18nT('It did not write in full.') });
    } else log.created.push({ path: target, size: st.size, staged: job.final });
    hooks.onProgress?.(++done, jobs.length, job.final);
    if (done % 25 === 0) await saveLog(io, log);
  }
  log.status = 'staged';
  await saveLog(io, log);
  return log;
}

/** Step 3, after the person has looked: move everything from staging to its place. */
export async function placeImport(io: VaultIO, log: MigrationLog, hooks: RunHooks = {}): Promise<MigrationLog> {
  const todo = log.created.filter((c) => c.staged && !log.moves.some((m) => m.from === c.path));
  let done = 0;
  for (const item of todo) {
    if (hooks.aborted?.()) { log.status = 'stopped'; await saveLog(io, log); return log; }
    const from = item.path;
    if (!(await io.exists(from))) { log.notPlaced.push({ path: item.staged!, why: i18nT('It was removed from the staging folder before it was placed.') }); continue; }
    const st = await io.stat(from);
    if (st && st.size !== item.size) { log.notPlaced.push({ path: item.staged!, why: i18nT('It was changed in the staging folder, so it was left there.') }); continue; }
    const to = item.staged!;
    if (await io.exists(to)) { log.notPlaced.push({ path: to, why: i18nT('A file with this name appeared in the vault after the plan was made. Yours was kept; the imported one is still in the staging folder.') }); continue; }
    await io.mkdirp(parentOf(to));
    await io.rename(from, to);
    log.moves.push({ from, to, size: item.size });
    hooks.onProgress?.(++done, todo.length, to);
    if (done % 25 === 0) await saveLog(io, log);
  }
  log.status = 'placed';
  await saveLog(io, log);
  await cleanEmptyFolders(io, `${STAGING_ROOT}/${log.id}`, log);
  return log;
}

async function cleanEmptyFolders(io: VaultIO, root: string, log: MigrationLog): Promise<void> {
  const folders = new Set<string>();
  for (const c of log.created) { let p = parentOf(c.path); while (p && p.startsWith(root) ) { folders.add(p); p = parentOf(p); } }
  folders.add(root);
  for (const f of [...folders].sort((a, b) => b.length - a.length)) await io.removeFolderIfEmpty(f).catch(() => false);
}

// ---------- organize notes already in the vault ----------

export async function organizeVault(io: VaultIO, args: { id: string; source: string; plan: VaultPlan; ownCopyConfirmed: boolean }, hooks: RunHooks = {}): Promise<{ ok: true; log: MigrationLog } | { ok: false; reason: string }> {
  const entries: BackupEntry[] = [];
  for (const m of args.plan.moves) {
    const st = await io.stat(m.from);
    if (!st) continue;
    entries.push({ path: m.from, size: st.size, read: () => io.readBinary(m.from) });
  }
  let backup = await makeBackup(io, args.id, entries, (d, t) => hooks.onProgress?.(d, t, 'backup'));
  if (!backup.ok && backup.reason === 'too-big' && args.ownCopyConfirmed) backup = ownCopyBackup(backup.entries, backup.bytes);
  if (!backup.ok) return { ok: false, reason: backup.reason === 'too-big' ? i18nT('The notes to move add up to more than 1 GB, too big to back up inside the vault. Make your own copy, then tick the box that says you did.') : (backup.reason ?? i18nT('The backup did not pass its check.')) };
  const log: MigrationLog = { version: 1, id: args.id, kind: 'organize', source: args.source, startedAt: new Date().toISOString(), status: 'backed-up', backup, created: [], moves: [], notPlaced: [] };
  await saveLog(io, log);
  let done = 0;
  for (const m of args.plan.moves) {
    if (hooks.aborted?.()) { log.status = 'stopped'; await saveLog(io, log); return { ok: true, log }; }
    const st = await io.stat(m.from);
    if (!st) { log.notPlaced.push({ path: m.from, why: i18nT('It is no longer there.') }); continue; }
    if (await io.exists(m.to)) { log.notPlaced.push({ path: m.from, why: i18nT('A note with this name is already in the destination. It was left where it is.') }); continue; }
    await io.mkdirp(parentOf(m.to));
    await io.rename(m.from, m.to);
    log.moves.push({ from: m.from, to: m.to, size: st.size });
    hooks.onProgress?.(++done, args.plan.moves.length, m.to);
    if (done % 25 === 0) await saveLog(io, log);
  }
  log.status = 'moved';
  await saveLog(io, log);
  return { ok: true, log };
}


// ---------- Base and map files ----------

/**
 * Writes Base and map files next to existing notes. Never overwrites: a name that is taken gets a number.
 * Each file is logged, so "Undo a Marginalia move" removes it again (only if it was not edited).
 */
export async function writeMapFiles(io: VaultIO, log: MigrationLog, files: MapFile[]): Promise<number> {
  let written = 0;
  for (const f of files) {
    const target = await freeName(io, f.path);
    await io.mkdirp(parentOf(target));
    const bytes = new TextEncoder().encode(f.content);
    await io.writeBinary(target, bytes);
    const st = await io.stat(target);
    if (st && st.size === bytes.length) { log.created.push({ path: target, size: st.size }); written++; }
  }
  await saveLog(io, log);
  return written;
}

/** A run that only adds Base and map files. No original is touched, so there is nothing to back up. */
export async function addMapRun(io: VaultIO, args: { id: string; source: string; files: MapFile[] }): Promise<MigrationLog> {
  const log: MigrationLog = { version: 1, id: args.id, kind: 'organize', source: args.source, startedAt: new Date().toISOString(), status: 'moved', backup: null, created: [], moves: [], notPlaced: [] };
  await saveLog(io, log);
  await writeMapFiles(io, log, args.files);
  return log;
}

// ---------- undo ----------

/**
 * Puts things back. Organize: each note goes back to where it was, if that place is free and the
 * note is still there. Import: each note and file Marginalia wrote goes to the vault trash, but only
 * if it is still the size Marginalia left it; a note you edited is kept and listed.
 */
export async function undoRun(io: VaultIO, log: MigrationLog, hooks: RunHooks = {}): Promise<MigrationLog> {
  const skipped: Array<{ path: string; why: string }> = [];
  let trashed = 0, restored = 0;
  if (log.kind === 'organize') {
    for (const m of [...log.moves].reverse()) {
      if (hooks.aborted?.()) break;
      if (!(await io.exists(m.to))) { skipped.push({ path: m.to, why: i18nT('It is no longer there.') }); continue; }
      if (await io.exists(m.from)) { skipped.push({ path: m.to, why: i18nT('Something else is now at the original place, so this note was not moved back.') }); continue; }
      await io.mkdirp(parentOf(m.from));
      await io.rename(m.to, m.from);
      restored++;
    }
    // Base and map files this run added: removed unless they were edited since.
    for (const c of log.created) {
      if (!(await io.exists(c.path))) continue;
      const st = await io.stat(c.path);
      if (st && st.size !== c.size) { skipped.push({ path: c.path, why: i18nT('You changed it after it was added, so it was kept.') }); continue; }
      await io.trash(c.path);
      trashed++;
    }
  } else {
    const placed = new Map(log.moves.map((m) => [m.from, m]));
    for (const c of log.created) {
      if (hooks.aborted?.()) break;
      const now = placed.get(c.path)?.to ?? c.path;
      if (!(await io.exists(now))) continue;
      const st = await io.stat(now);
      if (st && st.size !== c.size) { skipped.push({ path: now, why: i18nT('You changed it after it was imported, so it was kept.') }); continue; }
      await io.trash(now);
      trashed++;
    }
    await cleanEmptyFolders(io, `${STAGING_ROOT}/${log.id}`, log);
  }
  log.status = skipped.length ? 'stopped' : 'undone';
  log.undone = { trashed, restored, skipped };
  await saveLog(io, log);
  return log;
}

// ---------- the report ----------

export function reportMarkdown(args: { log: MigrationLog; sourceName: string; plan?: Plan; vaultPlan?: VaultPlan; warnings: string[]; today: string; check?: CountCheck }): string {
  const { log, plan, vaultPlan } = args;
  const lines: string[] = ['---', `date: ${args.today}`, `source: "${args.sourceName.replace(/"/g, "'")}"`, `run: ${log.id}`, '---', '', `# Moving notes: ${args.sourceName}, ${args.today}`, ''];
  if (log.kind === 'import' && plan) {
    lines.push(`**${log.moves.length} of ${plan.notes.length + plan.extras.length + plan.attachments.length} files are in place.** ${plan.notes.length} notes, ${plan.extras.length} index or table files and ${plan.attachments.length} attachments were planned.`, '');
    const g = graphStats(plan.notes);
    lines.push('## How connected they are', '', `${g.connected} of ${g.notes} notes link to another imported note or are linked to (${g.links} links). ${g.orphans.length} have no links yet and show as loose dots in Graph view.`, '', g.orphans.length ? i18nT('Index notes, tags and your own links will connect them over time.') : '', '', i18nT('Use the table file (a `.base` file) to sort and filter the imported notes by date, tag or folder. It opens in Obsidian\'s Bases, which must be turned on under Core plugins.'), '');
  } else if (vaultPlan) {
    lines.push(`**${log.moves.length} notes moved.** ${vaultPlan.alreadyFit} already fit the layout.`, '');
  }
  if (args.check) lines.push(...countCheckMarkdown(args.check));
  lines.push('## Backup', '', log.backup?.kind === 'own-copy' ? i18nT('You confirmed you made your own copy.') : i18nT("A checked copy of {0} files is in the hidden folder `{1}`.", log.backup?.entries ?? 0, log.backup?.path ?? ''), '');
  if (args.warnings.length) lines.push('## What did not carry over, or needs a look', '', ...args.warnings.map((w) => `- ${w}`), '');
  if (log.notPlaced.length) lines.push('## Left where they were', '', ...log.notPlaced.map((n) => `- ${n.path}: ${n.why}`), '');
  if (plan && plan.groups.length) lines.push('## Where things went', '', ...plan.groups.map((g) => `- **${g.group}** (${g.count}): ${g.folder || 'top level'}`), '');
  lines.push('## Undo', '', i18nT("Run the command \"Undo a Marginalia move\" and choose `{0}`. Imported notes go to your vault's trash. Notes you changed afterward are kept.", log.id));
  return lines.join('\n') + '\n';
}

export function sourceFileFromBytes(path: string, bytes: Uint8Array, mtime?: number): SourceFile {
  return { path, size: bytes.length, mtime, read: async () => bytes };
}

// ---------- the count check ----------

export interface CheckRow { label: string; expected: number; found: number; ok: boolean; note?: string }
export interface CountCheck { ok: boolean; rows: CheckRow[]; problems: string[] }

const row = (label: string, expected: number, found: number, note?: string): CheckRow => ({ label, expected, found, ok: expected === found, note });

/** Names a [[link]] can point to: the title, the file name with its extension, and without any folder. */
function linkKeys(target: string): string[] {
  const name = target.split('#')[0].split('|')[0].trim().replace(/\\/g, '/').split('/').pop() ?? '';
  const lower = name.toLowerCase();
  return lower ? [lower, lower.replace(/\.md$/, '')] : [];
}
const WIKILINK = /!?\[\[([^\]\n]+)\]\]/g;

/**
 * After an import is placed: counts what the export held, what was planned, and what is now in the
 * vault, and reads the placed notes back to see whether the [[links]] the importer wrote point at
 * something that exists. `knownNames` are other file names already in the vault (lower case) that a link may use.
 */
export async function verifyImport(io: VaultIO, log: MigrationLog, plan: Plan, read: { items: number; attachments: number; sameNamePictures: number }, knownNames: Set<string> = new Set()): Promise<CountCheck> {
  const rows: CheckRow[] = [];
  const problems: string[] = [];
  const moved = new Map(log.moves.map((m) => [m.to, m]));
  // 1. nothing was lost between the export and the plan
  rows.push(row(i18nT('Notes: export, then plan'), read.items, plan.notes.length + plan.excluded, plan.excluded ? i18nT('{0} you left out are counted.', plan.excluded) : undefined));
  rows.push(row(i18nT('Attachments: export, then plan'), read.attachments, plan.attachments.length + read.sameNamePictures, read.sameNamePictures ? i18nT('{0} copies of the same picture are kept once.', read.sameNamePictures) : undefined));
  // 2. nothing was lost between the plan and the vault
  const present = async (path: string) => { const st = await io.stat(path); const m = moved.get(path); return !!st && (!m || m.size === undefined || m.size === st.size); };
  let notesFound = 0, attsFound = 0, extrasFound = 0;
  for (const n of plan.notes) if (await present(n.path)) notesFound++; else problems.push(i18nT('Missing or changed: {0}', n.path));
  for (const a of plan.attachments) if (await present(a.path)) attsFound++; else problems.push(i18nT('Missing or changed: {0}', a.path));
  for (const e of plan.extras) if (await present(e.path)) extrasFound++; else problems.push(i18nT('Missing or changed: {0}', e.path));
  rows.push(row(i18nT('Notes: plan, then vault'), plan.notes.length, notesFound));
  rows.push(row(i18nT('Attachments: plan, then vault'), plan.attachments.length, attsFound));
  if (plan.extras.length) rows.push(row(i18nT('Index and table files: plan, then vault'), plan.extras.length, extrasFound));
  // 3. links written by the importer still point at something
  const targets = new Set<string>(knownNames);
  for (const n of [...plan.notes, ...plan.extras]) for (const k of linkKeys(n.fileName)) targets.add(k);
  for (const a of plan.attachments) for (const k of linkKeys(a.name)) targets.add(k);
  let links = 0, broken = 0;
  for (const n of plan.notes) {
    if (!(await io.stat(n.path))) continue;
    const text = new TextDecoder().decode(await io.readBinary(n.path));
    for (const m of text.matchAll(WIKILINK)) {
      links++;
      if (!linkKeys(m[1]).some((k) => targets.has(k))) { broken++; if (problems.length < 50) problems.push(i18nT('A link to "{0}" in "{1}" points at nothing.', m[1], n.title)); }
    }
  }
  rows.push({ label: i18nT('Links that point at nothing'), expected: 0, found: broken, ok: broken === 0, note: i18nT('{0} links were checked. Links to files that were not in the export are expected here and listed in the warnings.', links) });
  if (log.notPlaced.length) problems.push(i18nT('{0} files were not placed. The report lists them.', log.notPlaced.length));
  return { ok: rows.every((r) => r.ok) && !log.notPlaced.length, rows, problems };
}

/** After notes already in the vault were moved: every move landed, no note was lost, and no link broke. */
export async function verifyOrganize(io: VaultIO, log: MigrationLog, args: { planned: number; notesBefore: number; notesAfter: number; unresolvedBefore?: number; unresolvedAfter?: number }): Promise<CountCheck> {
  const rows: CheckRow[] = [];
  const problems: string[] = [];
  let landed = 0;
  for (const m of log.moves) {
    const there = await io.exists(m.to);
    const gone = !(await io.exists(m.from));
    if (there && gone) landed++; else problems.push(i18nT('Not where expected: {0}', m.to));
  }
  rows.push(row(i18nT('Notes: planned, then moved'), args.planned, log.moves.length, log.notPlaced.length ? i18nT('{0} were left where they were.', log.notPlaced.length) : undefined));
  rows.push(row(i18nT('Moved notes found in their new folder'), log.moves.length, landed));
  rows.push(row(i18nT('Notes in the vault: before, then after'), args.notesBefore, args.notesAfter));
  if (args.unresolvedBefore !== undefined && args.unresolvedAfter !== undefined) {
    rows.push({ label: i18nT('Links that point at nothing: before, then after'), expected: args.unresolvedBefore, found: args.unresolvedAfter, ok: args.unresolvedAfter <= args.unresolvedBefore, note: i18nT('Obsidian can take a moment to re-read links. If this shows more after, check again in a minute.') });
  }
  return { ok: rows.every((r) => r.ok), rows, problems };
}

export function countCheckMarkdown(check: CountCheck): string[] {
  const lines = ['## Count check', '', check.ok ? i18nT('Every count matches.') : i18nT('Some counts do not match. Look at the rows marked below.'), '', '| Check | Expected | Found | |', '| --- | ---: | ---: | --- |'];
  for (const r of check.rows) lines.push(`| ${r.label.replace(/\|/g, '/')} | ${r.expected} | ${r.found} | ${r.ok ? 'matches' : 'differs'}${r.note ? `. ${r.note.replace(/\|/g, '/')}` : ''} |`);
  if (check.problems.length) lines.push('', ...check.problems.slice(0, 50).map((p) => `- ${p}`), ...(check.problems.length > 50 ? [i18nT('…and {0} more.', check.problems.length - 50)] : []));
  lines.push('');
  return lines;
}
