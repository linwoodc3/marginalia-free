import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The writing side of moving notes: backup that is checked, staging, placing, undo.
const bundlePath = path.resolve('.noteMigrationRun.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/noteMigration'; export * from './src/services/noteMigrationRun';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const m = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

/** A vault in memory. `hooks` lets a test break one operation. */
function fakeVault(initial = {}, hooks = {}) {
  const files = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? new TextEncoder().encode(v) : v]));
  const trashed = [];
  const folders = new Set();
  const calls = [];
  const io = {
    calls, files, trashed, folders,
    exists: async (p) => files.has(p) || folders.has(p),
    mkdirp: async (f) => { if (f) folders.add(f); },
    write: async (p, t) => { if (files.has(p)) throw new Error(`overwrite ${p}`); files.set(p, new TextEncoder().encode(t)); calls.push(['write', p]); },
    writeBinary: async (p, b) => { if (files.has(p)) throw new Error(`overwrite ${p}`); hooks.beforeWrite?.(p, files); files.set(p, hooks.corrupt?.(p, b) ?? b); calls.push(['writeBinary', p]); },
    readBinary: async (p) => { if (!files.has(p)) throw new Error(`missing ${p}`); return files.get(p); },
    stat: async (p) => (files.has(p) ? { size: files.get(p).length } : null),
    rename: async (a, b) => { if (files.has(b)) throw new Error(`rename onto ${b}`); files.set(b, files.get(a)); files.delete(a); calls.push(['rename', a, b]); },
    remove: async (p) => { files.delete(p); },
    trash: async (p) => { trashed.push(p); files.delete(p); },
    listFiles: async (f) => [...files.keys()].filter((k) => k === f || k.startsWith(`${f}/`)),
    removeFolderIfEmpty: async (f) => { if ([...files.keys()].some((k) => k.startsWith(`${f}/`))) return false; folders.delete(f); return true; },
  };
  return io;
}
const text = (io, p) => new TextDecoder().decode(io.files.get(p));
const entry = (p, s) => { const b = new TextEncoder().encode(s); return { path: p, size: b.length, read: async () => b }; };
const opts = (over = {}) => ({ style: 'keep', root: '', groupFolders: {}, rules: [], excludedGroups: [], excludedIds: [], attachmentsFolder: 'Attachments', existingPaths: new Set(), existingBasenames: new Set(), existingFileNames: new Set(), sourceName: 'Test', today: '2026-12-27', addProperties: false, ...over });
const sf = (p, s) => ({ path: p, size: s.length, read: async () => new TextEncoder().encode(s) });
async function planOf(files, over) { return m.buildPlan(await m.readMarkdownExport(files, { sourceId: 'markdown-folder', sourceName: 'Test' }), opts(over)); }

test('the backup is written, read back and compared before anything else', async () => {
  const io = fakeVault();
  const r = await m.makeBackup(io, 'r1', [entry('a.md', 'alpha'), entry('b/c.md', 'beta')]);
  assert.equal(r.ok, true);
  assert.equal(r.entries, 2);
  assert.ok(io.files.has('.marginalia-backups/r1/original-files.zip'));
});

test('a backup that is stored damaged stops the run, and nothing else is written', async () => {
  const io = fakeVault({}, { corrupt: (p, b) => (p.endsWith('.zip') ? b.slice(0, b.length - 10) : b) });
  const r = await m.startImport(io, { id: 'r2', source: 'Test', original: [entry('a.md', 'alpha')], ownCopyConfirmed: false });
  assert.equal(r.ok, false);
  assert.ok(![...io.files.keys()].some((k) => k.startsWith('_Marginalia import') || k.endsWith('log.json')));
});

test('a file that changes size while it is being backed up stops the run', async () => {
  const bad = { path: 'a.md', size: 99, read: async () => new Uint8Array([1]) };
  const r = await m.makeBackup(fakeVault(), 'r3', [bad]);
  assert.equal(r.ok, false);
  assert.match(r.reason, /changed while/);
});

test('an export over 1 GB is refused unless the person confirms their own copy', async () => {
  const big = { path: 'big.bin', size: 2 * 1024 ** 3, read: async () => new Uint8Array() };
  const io = fakeVault();
  const no = await m.startImport(io, { id: 'r4', source: 'Test', original: [big], ownCopyConfirmed: false });
  assert.equal(no.ok, false);
  assert.match(no.reason, /1 GB/);
  const yes = await m.startImport(io, { id: 'r4', source: 'Test', original: [big], ownCopyConfirmed: true });
  assert.equal(yes.ok, true);
  assert.equal(yes.log.backup.kind, 'own-copy');
});

test('import: notes go to staging first, only the planned files are written, and nothing existing is touched', async () => {
  const plan = await planOf([sf('A/one.md', 'hello one'), sf('A/two.md', 'hello two'), sf('pics/x.png', 'PNG')]);
  const io = fakeVault({ 'Existing.md': 'mine' });
  const started = await m.startImport(io, { id: 'r5', source: 'Test', original: [entry('A/one.md', 'hello one')], ownCopyConfirmed: false });
  assert.equal(started.ok, true);
  const log = await m.stageImport(io, started.log, plan);
  assert.equal(log.status, 'staged');
  assert.equal(text(io, 'Existing.md'), 'mine');
  assert.ok(io.files.has('_Marginalia import/r5/A/one.md'));
  assert.ok(!io.files.has('A/one.md'), 'nothing is in its final place before the second go-ahead');
  const written = io.calls.filter((c) => c[0] === 'writeBinary' && !c[1].startsWith('.marginalia-backups')).map((c) => c[1]);
  assert.ok(written.every((p) => p.startsWith('_Marginalia import/')));
});

test('placing moves staged files into their folders and leaves no empty staging folders', async () => {
  const plan = await planOf([sf('A/one.md', 'hello one')]);
  const io = fakeVault();
  const { log } = await m.startImport(io, { id: 'r6', source: 'Test', original: [entry('x', 'x')], ownCopyConfirmed: false });
  await m.stageImport(io, log, plan);
  await m.placeImport(io, log);
  assert.equal(text(io, 'A/one.md'), 'hello one\n');
  assert.ok(![...io.files.keys()].some((k) => k.startsWith('_Marginalia import/')));
  assert.equal(log.status, 'placed');
});

test('placing never overwrites a file that appeared in the meantime', async () => {
  const plan = await planOf([sf('A/one.md', 'imported')]);
  const io = fakeVault();
  const { log } = await m.startImport(io, { id: 'r7', source: 'Test', original: [entry('x', 'x')], ownCopyConfirmed: false });
  await m.stageImport(io, log, plan);
  io.files.set('A/one.md', new TextEncoder().encode('written by the person meanwhile'));
  await m.placeImport(io, log);
  assert.equal(text(io, 'A/one.md'), 'written by the person meanwhile');
  assert.equal(log.notPlaced.length, 1);
  assert.ok(io.files.has('_Marginalia import/r7/A/one.md'), 'the imported copy stays in staging');
});

test('a stopped run keeps a log, and undo still works from it', async () => {
  const plan = await planOf([sf('a.md', '1'), sf('b.md', '2'), sf('c.md', '3')]);
  const io = fakeVault();
  const { log } = await m.startImport(io, { id: 'r8', source: 'Test', original: [entry('x', 'x')], ownCopyConfirmed: false });
  let n = 0;
  await m.stageImport(io, log, plan, { aborted: () => n++ >= 2 });
  assert.equal(log.status, 'stopped');
  const saved = await m.readLog(io, 'r8');
  assert.equal(saved.created.length, 2);
  await m.undoRun(io, saved);
  assert.ok(![...io.files.keys()].some((k) => k.startsWith('_Marginalia import/')));
});

test('undo of an import trashes what was added, keeps what the person edited, and lists it', async () => {
  const plan = await planOf([sf('a.md', 'one'), sf('b.md', 'two')]);
  const io = fakeVault({ 'Mine.md': 'mine' });
  const { log } = await m.startImport(io, { id: 'r9', source: 'Test', original: [entry('x', 'x')], ownCopyConfirmed: false });
  await m.stageImport(io, log, plan);
  await m.placeImport(io, log);
  io.files.set('b.md', new TextEncoder().encode('edited by the person, longer now'));
  const after = await m.undoRun(io, log);
  assert.deepEqual(io.trashed, ['a.md']);
  assert.ok(io.files.has('b.md'));
  assert.ok(io.files.has('Mine.md'));
  assert.equal(after.undone.skipped.length, 1);
  assert.match(after.undone.skipped[0].why, /changed it/);
  assert.equal(after.status, 'stopped');
});

test('organizing the vault: backup first, then moves, and undo puts every note back', async () => {
  const io = fakeVault({ 'Inbox/Launch project plan.md': 'plan', 'Inbox/Lunch.md': 'x', '1 Projects/Clash.md': 'a', 'Inbox/Clash.md': 'b' });
  const notes = [...io.files.keys()].map((p) => ({ path: p, basename: p.split('/').pop().replace(/\.md$/, ''), tags: [], size: 1 }));
  const plan = m.planVaultMoves(notes, { ...opts({ style: 'keep', rules: m.parseRules('launch -> 1 Projects\nclash -> 1 Projects').rules, existingPaths: new Set([...io.files.keys()].map((k) => k.toLowerCase())) }), skipFolders: [] });
  assert.equal(plan.moves.length, 1);
  const before = new Map(io.files);
  const r = await m.organizeVault(io, { id: 'o1', source: 'My vault', plan, ownCopyConfirmed: false });
  assert.equal(r.ok, true);
  const order = io.calls.map((c) => c[0] + ':' + (c[1] ?? ''));
  assert.ok(order.findIndex((c) => c.includes('original-files.zip')) < order.findIndex((c) => c.startsWith('rename:Inbox/Launch')), 'the backup comes before the move');
  assert.ok(io.files.has('1 Projects/Launch project plan.md'));
  await m.undoRun(io, r.log);
  assert.ok(io.files.has('Inbox/Launch project plan.md'));
  assert.ok(!io.files.has('1 Projects/Launch project plan.md'));
  assert.equal(text(io, 'Inbox/Clash.md'), text({ files: before }, 'Inbox/Clash.md'));
});

test('organize does not move a note whose destination now exists, and undo does not move one back onto a new file', async () => {
  const io = fakeVault({ 'Inbox/Launch project plan.md': 'plan' });
  const plan = { moves: [{ from: 'Inbox/Launch project plan.md', to: '1 Projects/Launch project plan.md', reason: '', group: 'x' }], skipped: [], alreadyFit: 0, total: 1, groups: [] };
  io.files.set('1 Projects/Launch project plan.md', new TextEncoder().encode('someone else'));
  const r = await m.organizeVault(io, { id: 'o2', source: 'v', plan, ownCopyConfirmed: false });
  assert.equal(r.log.moves.length, 0);
  assert.equal(r.log.notPlaced.length, 1);
  assert.equal(text(io, '1 Projects/Launch project plan.md'), 'someone else');
  // undo with something now at the original place
  const log = { ...r.log, moves: [{ from: 'Inbox/Launch project plan.md', to: '1 Projects/Launch project plan.md' }] };
  const undone = await m.undoRun(io, log);
  assert.equal(undone.undone.skipped.length, 1);
});

test('the log survives a crash while it was being replaced', async () => {
  const io = fakeVault();
  const { log } = await m.startImport(io, { id: 'r10', source: 'Test', original: [entry('x', 'x')], ownCopyConfirmed: false });
  // simulate a crash between writing the new copy and renaming it over the old one
  io.files.set('.marginalia-backups/r10/log.json.new', new TextEncoder().encode(JSON.stringify({ ...log, status: 'staged' })));
  io.files.delete('.marginalia-backups/r10/log.json');
  assert.equal((await m.readLog(io, 'r10')).status, 'staged');
  assert.equal((await m.listLogs(io)).length, 1);
});

test('the report says what moved, what was left, and how to undo', async () => {
  const plan = await planOf([sf('A/one.md', 'hello')]);
  const io = fakeVault();
  const { log } = await m.startImport(io, { id: 'r11', source: 'Test', original: [entry('x', 'x')], ownCopyConfirmed: false });
  await m.stageImport(io, log, plan);
  await m.placeImport(io, log);
  const md = m.reportMarkdown({ log, sourceName: 'Test', plan, warnings: ['2 links were left as written.'], today: '2026-12-27' });
  assert.match(md, /1 of 1 files are in place/);
  assert.match(md, /2 links were left/);
  assert.match(md, /Undo a Marginalia move/);
  assert.match(md, /r11/);
});

// ---------- the count check ----------

test('count check: an import that arrived whole matches at every step', async () => {
  const io = fakeVault();
  const files = [sf('Notes/A.md', '# A\nsee [B](B.md) and ![p](pic.png)'), sf('Notes/B.md', '# B\nback to [A](A.md)'), sf('Notes/pic.png', 'PNG')];
  const read = await m.readMarkdownExport(files, { sourceId: 'markdown-folder', sourceName: 'Test' });
  const plan = m.buildPlan(read, opts());
  const started = await m.startImport(io, { id: 'c1', source: 'Test', original: files.map((f) => ({ path: f.path, size: f.size, read: f.read })), ownCopyConfirmed: false });
  let log = await m.stageImport(io, started.log, plan);
  log = await m.placeImport(io, log);
  const check = await m.verifyImport(io, log, plan, { items: read.items.length, attachments: read.attachments.length, sameNamePictures: m.countSameNamePictures(read) });
  assert.equal(check.ok, true, JSON.stringify(check));
  assert.ok(check.rows.every((r) => r.ok));
  assert.match(m.countCheckMarkdown(check).join('\n'), /Every count matches/);
});

test('count check: a note removed after placing is caught', async () => {
  const io = fakeVault();
  const files = [sf('A.md', '# A\nsee [B](B.md)'), sf('B.md', '# B\nhi'), sf('C.md', '# C\nhi')];
  const read = await m.readMarkdownExport(files, { sourceId: 'markdown-folder', sourceName: 'Test' });
  const plan = m.buildPlan(read, opts());
  const started = await m.startImport(io, { id: 'c2', source: 'Test', original: files.map((f) => ({ path: f.path, size: f.size, read: f.read })), ownCopyConfirmed: false });
  let log = await m.stageImport(io, started.log, plan);
  log = await m.placeImport(io, log);
  io.files.delete(plan.notes.find((n) => n.title === 'B').path);
  const check = await m.verifyImport(io, log, plan, { items: 3, attachments: 0, sameNamePictures: 0 });
  assert.equal(check.ok, false);
  assert.equal(check.rows.find((r) => r.label.startsWith('Notes: plan')).found, 2);
  assert.ok(check.problems.some((p) => /Missing or changed/.test(p)));
});

test('count check: notes the planner silently dropped are caught against the export', async () => {
  const io = fakeVault();
  const files = [sf('A.md', '# A\nx')];
  const read = await m.readMarkdownExport(files, { sourceId: 'markdown-folder', sourceName: 'Test' });
  const plan = m.buildPlan(read, opts());
  const started = await m.startImport(io, { id: 'c3', source: 'Test', original: files.map((f) => ({ path: f.path, size: f.size, read: f.read })), ownCopyConfirmed: false });
  const log = await m.placeImport(io, await m.stageImport(io, started.log, plan));
  const check = await m.verifyImport(io, log, plan, { items: 2, attachments: 0, sameNamePictures: 0 });
  assert.equal(check.rows[0].ok, false);
  assert.equal(check.ok, false);
});

test('count check: moving notes in the vault keeps every note and every link', async () => {
  const io = fakeVault({ 'a.md': 'a', 'b.md': 'b' });
  const plan = { moves: [{ from: 'a.md', to: 'X/a.md', reason: 'r', group: 'X' }, { from: 'b.md', to: 'X/b.md', reason: 'r', group: 'X' }], alreadyFit: 0, skipped: [], groups: [], total: 2 };
  const r = await m.organizeVault(io, { id: 'c4', source: 'Vault', plan, ownCopyConfirmed: false });
  const good = await m.verifyOrganize(io, r.log, { planned: 2, notesBefore: 2, notesAfter: 2, unresolvedBefore: 1, unresolvedAfter: 1 });
  assert.equal(good.ok, true);
  const bad = await m.verifyOrganize(io, r.log, { planned: 2, notesBefore: 2, notesAfter: 1, unresolvedBefore: 1, unresolvedAfter: 4 });
  assert.equal(bad.ok, false);
  assert.equal(bad.rows.filter((x) => !x.ok).length, 2);
});

test('count check: a link in a placed note that points at nothing is counted', async () => {
  const io = fakeVault();
  const files = [sf('A.md', '# A\nhi'), sf('B.md', '# B\nhi')];
  const read = await m.readMarkdownExport(files, { sourceId: 'markdown-folder', sourceName: 'Test' });
  const plan = m.buildPlan(read, opts());
  const started = await m.startImport(io, { id: 'c5', source: 'Test', original: files.map((f) => ({ path: f.path, size: f.size, read: f.read })), ownCopyConfirmed: false });
  const log = await m.placeImport(io, await m.stageImport(io, started.log, plan));
  const a = plan.notes.find((n) => n.title === 'A');
  io.files.set(a.path, new TextEncoder().encode('see [[B]] and [[Ghost|ghost]] and ![[gone.png]]'));
  const check = await m.verifyImport(io, log, plan, { items: 2, attachments: 0, sameNamePictures: 0 });
  const row = check.rows.find((r) => r.label.startsWith('Links'));
  assert.equal(row.found, 2);
  assert.ok(check.problems.some((p) => /Ghost/.test(p)));
});

test('a Base and map run adds files without touching anything, never overwrites, and undo removes only the unedited ones', async () => {
  const io = fakeVault({ 'Work/a.md': 'note a', 'Work/Work map.md': 'mine' });
  const files = [
    { path: 'Work/Work map.md', content: '# new map\n', kind: 'map' },
    { path: 'Work/Work table.base', content: 'views: []\n', kind: 'base' },
  ];
  const log = await m.addMapRun(io, { id: 'map-1', source: 'Work', files });
  assert.equal(log.backup, null);
  assert.equal(text(io, 'Work/Work map.md'), 'mine', 'an existing file is never overwritten');
  assert.equal(text(io, 'Work/a.md'), 'note a');
  assert.equal(log.created.length, 2);
  assert.ok(io.files.has('Work/Work map 2.md'));
  // the person edits one of the added files; undo keeps it
  io.files.set('Work/Work table.base', new TextEncoder().encode('views: []\n# edited by me\n'));
  const undone = await m.undoRun(io, log);
  assert.equal(undone.undone.trashed, 1);
  assert.equal(undone.undone.skipped.length, 1);
  assert.equal(text(io, 'Work/Work map.md'), 'mine');
  assert.ok(!io.files.has('Work/Work map 2.md'));
});
