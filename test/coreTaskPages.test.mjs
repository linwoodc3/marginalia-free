import assert from 'node:assert/strict';
import test from 'node:test';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The core tasks every role does (before and after a meeting, reading what
// someone sent, the person's own list) must lead with one thing to do, put a
// verb on the person's own rows, keep drafts unsent, and write what the
// person does straight to their obligations file, with no agent runtime.
const dir = await mkdtemp(path.join(tmpdir(), 'core-task-pages-'));
const entry = path.join(dir, 'entry.ts');
await writeFile(entry, [
  `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`,
  `export { artifactTypes } from ${JSON.stringify(path.resolve('src/agent/viz/artifacts.ts'))};`,
  `export * from ${JSON.stringify(path.resolve('src/services/obligationStore.ts'))};`,
  `export { createObligationHost } from ${JSON.stringify(path.resolve('src/services/pageActionHost.ts'))};`,
  `export { setSqlWasmPath } from ${JSON.stringify(path.resolve('src/agent/vaultDatabase.ts'))};`,
].join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'a.cjs'), loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent', external: ['obsidian', 'electron'] });
await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(dir, 'sql-wasm.wasm'));
const A = createRequire(import.meta.url)(path.join(dir, 'a.cjs'));
A.setSqlWasmPath(path.join(dir, 'sql-wasm.wasm'));
test.after(() => rm(dir, { recursive: true, force: true }));

const today = '2026-10-05';
const page = (artifact, data) => {
  const out = A.buildVersion({ value: { artifact, basis: { read: ['Test fixture'] }, data: { today, ...data } } });
  assert.equal(out.ok, true, out.error);
  return out.version;
};

test('every suite page type has its own layout here, so a spec renders the same in either host', () => {
  const types = A.artifactTypes();
  for (const t of ['meeting-prep', 'meeting-close', 'reading-brief', 'brief', 'support-case', 'handoff', 'status', 'actions', 'decision-record', 'evidence-ledger']) assert(types.includes(t), t);
});

test('meeting prep leads with the decision, the missing pre-read and what you owe the room', () => {
  const v = page('meeting-prep', { meeting: 'Budget review', decision_needed: { ask: 'Approve Q4 headcount', owner: 'Dana' }, pre_reads: [{ label: 'Q4 plan', status: 'not_arrived' }],
    bring: ['Hiring numbers'], ask_them: ['What is the cap?'], open_items: [{ text: 'Send revised plan', due: '2026-10-04', record_id: 'ob-1', updated_at: '2026-10-01T09:00:00-04:00', source: 'Dana, Oct 1' }] });
  assert.match(v.built.spec.lead, /Go in to get a decision: Approve Q4 headcount\. Pre-read not arrived: Q4 plan\. You owe: Send revised plan \(overdue\)\./);
  assert.match(v.html, /data-kw="[^"]*&quot;r&quot;:&quot;ob-1&quot;/, 'the row carries its record for Done / Move date / Hand off');
  assert.match(v.html, /data-kw-draft/);
  assert.match(v.html, /Not sent\. You send it\./);
});

test('after the meeting: decisions, actions to add, a follow-up to send; kept as a record', () => {
  const v = page('meeting-close', { meeting: 'Budget review', decisions: [{ decision: 'Hold hiring', decided_by: 'Dana' }], actions: [{ text: 'Update plan', owner: 'You', due: '2026-10-09' }], follow_up: { to: 'dana@example.org', body: 'Thanks all.' } });
  assert.equal(v.built.spec.lead, '1 decision and 1 action. Add the actions to your list, then send the follow-up.');
  assert.equal(v.built.autoSave, true);
  assert.match(v.markdown, /Not sent\. You send it\./);
});

test('a reading brief leads with what the document asks of you', () => {
  const v = page('reading-brief', { document: { title: 'Policy draft v3', from: 'Legal' }, asks: [{ text: 'Confirm the retention period', due: today, where: 'p. 4' }], says: ['Retention drops to 3 years'], questions: ['Does this cover email?'], coverage: { not_read: 'Appendix B' } });
  assert.equal(v.built.spec.lead, 'It asks you to confirm the retention period (due today).');
  assert.match(v.html, /Appendix B\. Anything asked there is not on this page\./);
  assert.match(v.html, /1\. Does this cover email\?/);
});

test('only the person\'s own rows are live: asks to a manager get no buttons and no source warning', () => {
  const own = page('actions', { items: [{ text: 'Call Sam' }] }).html;
  assert.match(own, /data-kw=/);
  assert.match(own, /Source not recorded\. Check before acting\./);
  const up = page('upward-report', { level: 'individual_contributor', to: 'Dana', headline: 'On track for the Oct 20 launch.', asks: [{ text: 'Approve the vendor', by: '2026-10-08' }] }).html;
  const asks = up.slice(up.indexOf('What I need'), up.indexOf('What I need') + 2000);
  assert.doesNotMatch(asks, /data-kw=/);
});

// ---------------------------------------------------------------- the store
const ev = (kind, fields, n, at = `2026-10-05T09:0${n}:00-04:00`) => ({ event_id: `e${n}`, record_id: 'draft', kind, at, source_refs: ['test'], fields });
const create = ev('create', { title: 'Send draft', owner: 'me', counterparty: 'Sam', status: 'committed', due: '2026-10-09', due_basis: 'agreed' }, 1);

test('store rules match obligation_store.py: requests are not completed, terminal records are not amended', () => {
  let s = A.applyObligationEvent({ schema_version: '1.0', revision: 0, records: {}, events: {} }, { ...create, fields: { ...create.fields, status: 'requested' } }, 0).state;
  assert.throws(() => A.applyObligationEvent(s, ev('complete', { reason: 'x' }, 2), 1), /a request is not an accepted obligation/);
  s = A.applyObligationEvent(s, ev('accept', {}, 2), 1).state;
  s = A.applyObligationEvent(s, ev('complete', { reason: 'x' }, 3), 2).state;
  assert.throws(() => A.applyObligationEvent(s, ev('amend', { owner: 'Sam' }, 4), 3), /reopen a terminal record/);
  const again = A.applyObligationEvent(s, ev('complete', { reason: 'x' }, 3), 3);
  assert.equal(again.applied, false, 'the same event twice changes nothing');
  assert.throws(() => A.applyObligationEvent(s, ev('reopen', { reason: 'x' }, 9), 2), /revision conflict/);
});

test('the person\'s clicks reach the file, show as the person\'s, and undo', async () => {
  const file = path.join(dir, 'vault1', 'Marginalia/Work state/obligations.sqlite');
  await A.saveObligationEvent(file, create);
  const host = A.createObligationHost({ file, page: 'Follow-ups', copy: async () => {}, openMail: () => {} });
  const row = { k: 'draft', t: 'Send draft', o: 'me', d: '2026-10-09', r: 'draft' };
  let live = (await host.lookup([row])).get('draft');
  const moved = await host.act(row, 'move', '2026-10-21', live);
  assert.equal(moved.note, 'Moved to Oct 21 in your list.');
  let state = await A.loadObligations(file);
  assert.equal(state.records.draft.due, '2026-10-21');
  assert.match(state.records.draft.due_basis, /moved by the person on page 'Follow-ups'/);
  const undone = await moved.undo();
  assert.equal(undone.record.due, '2026-10-09');
  // A row added to the list finds its record next time the page opens.
  const fresh = { k: 't-abc', t: 'Book room', o: 'Sam', c: 'Ops' };
  await host.act(fresh, 'track', undefined, undefined);
  assert.equal((await host.lookup([fresh])).get('trk-abc').owner, 'Sam');
});

test('a record that changed since the page showed it is never overwritten', async () => {
  const file = path.join(dir, 'vault2', 'obligations.sqlite');
  await A.saveObligationEvent(file, create);
  const host = A.createObligationHost({ file, page: 'P', copy: async () => {}, openMail: () => {} });
  const row = { k: 'draft', t: 'Send draft', r: 'draft' };
  const seen = (await host.lookup([row])).get('draft');
  await A.saveObligationEvent(file, ev('amend', { due: '2026-10-30', due_basis: 'Sam asked' }, 5, A.nowWithOffset()));
  await assert.rejects(host.act(row, 'complete', undefined, seen), (err) => /Changed in your list since this page showed it: now due Oct 30/.test(err.message) && err.record.due === '2026-10-30');
  assert.equal((await A.loadObligations(file)).records.draft.status, 'committed');
});

test('the file Marginalia writes is the file the suite reads, both ways', async (t) => {
  const store = path.resolve('../knowledge-work-plugin-suite/productivity/scripts/obligation_store.py');
  if (!existsSync(store)) return t.skip('suite source not beside this checkout');
  const file = path.join(dir, 'vault3', 'obligations.sqlite');
  await A.saveObligationEvent(file, create);
  const listed = JSON.parse(execFileSync('python3', [store, file, '--list-open'], { encoding: 'utf8' }));
  assert.equal(listed.records[0].id, 'draft');
  const next = path.join(dir, 'e.json');
  await writeFile(next, JSON.stringify(ev('amend', { owner: 'Sam' }, 6, '2026-10-05T10:00:00-04:00')));
  execFileSync('python3', [store, file, next, '--expected-revision', '1'], { encoding: 'utf8' });
  const back = await A.loadObligations(file);
  assert.equal(back.records.draft.owner, 'Sam');
  assert.equal(back.revision, 2);
});
