import assert from 'node:assert/strict';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// The end-of-day roll-up is where tomorrow gets prepared, so its rows act:
// tomorrow's steps hold time on the next working day, what the person waits
// on offers Remind, and a calendar appears only when the page is sent one.
// The person's list can also change from chat, when they ask in so many words.
const dir = await mkdtemp(path.join(tmpdir(), 'eod-actions-'));
await writeFile(path.join(dir, 'entry.ts'), [
  `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`,
  `export { updateMyList } from ${JSON.stringify(path.resolve('src/services/listFromChat.ts'))};`,
  `export { loadObligations } from ${JSON.stringify(path.resolve('src/services/obligationStore.ts'))};`,
  `export { holdTimeSlot } from ${JSON.stringify(path.resolve('src/services/holdTime.ts'))};`,
].join('\n'));
await esbuild.build({ entryPoints: [path.join(dir, 'entry.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'e.cjs'), loader: { '.ttf': 'base64', '.txt': 'text', '.wasm': 'binary' }, logLevel: 'silent', external: ['obsidian', 'electron'] });
await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(dir, 'sql-wasm.wasm'));
const E = createRequire(import.meta.url)(path.join(dir, 'e.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const eod = (data) => E.buildVersion({ value: { artifact: 'end-of-day-rollup', basis: { read: ['Mailbox Oct 26-29'] }, data: { level: 'individual contributor', today: '2026-10-29', date: '2026-10-29', ...data } } }).version;
const rows = (html) => [...html.matchAll(/data-kw="([^"]+)"/g)].map((m) => JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')));

test('tomorrow and waiting rows act; plain headlines stay plain', () => {
  const v = eod({
    say_first: ['Tomorrow: GA validation plan first', { text: 'Ask Dana for the Keel decision date', counterparty: 'Dana Whitfield', source: 'Escalation email, Oct 27' }],
    tomorrow: [{ text: 'GA validation plan (two Keel cases)', source: 'Plan email, Oct 28' }],
    waiting_on: [{ text: '90-day retention change, ATLAS-477', who: 'Omar Haddad', email: 'omar@example.org', since: '2026-10-28', source: 'Ticket email' }],
    done_today: ['Course finished'],
  });
  assert.equal(v.problem, undefined);
  const r = rows(v.html);
  const plan = r.find((x) => x.t.startsWith('GA validation plan'));
  assert.equal(plan.p, '2026-10-30', 'Hold time goes on the next working day');
  assert.equal(plan.d, '', 'a plan is not made a deadline');
  const omar = r.find((x) => x.t.startsWith('90-day retention'));
  assert.equal(omar.w, true);
  assert.equal(omar.o, 'Omar Haddad');
  assert.equal(omar.e, 'omar@example.org');
  assert.equal(omar.t, '90-day retention change, ATLAS-477', 'how long it waited goes in its own column');
  assert.match(v.html, /<th title="Working days">Waiting<\/th>/);
  assert.match(v.html, /class="mv-age-n">1 day</);
  const today = rows(eod({ waiting_on: [{ text: 'QA of the query', who: 'Carlos', since: '2026-10-29' }] }).html)[0];
  assert.equal(today.w, undefined, 'a handoff made today is not chased yet');
  assert.ok(r.some((x) => x.t === 'Ask Dana for the Keel decision date'), 'a step after the headline acts');
  assert.ok(!r.some((x) => x.t === 'Course finished'), 'done today is a record, not a step');
  assert.doesNotMatch(v.html, /Tomorrow on the calendar/, 'no calendar unless one is sent');
  const plain = eod({ say_first: ['Headline', 'Second headline'] });
  assert.equal(rows(plain.html).length, 0, 'string headlines stay a plain list');
});

test('a Friday roll-up plans Monday, and a sent calendar is drawn', () => {
  const v = eod({ today: '2026-10-30', date: '2026-10-30', tomorrow: ['Draft the DPIA reply'],
    calendar: [{ date: '2026-11-02', start: '09:00', end: '10:00', label: 'Stand-up', kind: 'meeting' }, { date: '2026-11-02', start: '09:30', end: '10:30', label: 'Review', kind: 'meeting', flag: true }] });
  assert.equal(rows(v.html)[0].p, '2026-11-02');
  assert.match(v.html, /Tomorrow on the calendar/);
});

test('Hold time puts a planned block first thing on its day', () => {
  const now = new Date(2026, 9, 29, 16, 30);
  assert.deepEqual(E.holdTimeSlot(undefined, now, '2026-10-30'), { date: '2026-10-30', start: '09:00', end: '10:00' });
  assert.deepEqual(E.holdTimeSlot(undefined, now, '2026-10-29'), E.holdTimeSlot(undefined, now), 'a plan for today falls back to the usual next slot');
});

test('chat changes the list only with the person\'s words, refuses stale records, and returns its undo', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'eod-list-'));
  const file = path.join(root, 'obligations.sqlite');
  try {
    await assert.rejects(E.updateMyList(file, { action: 'add', request: '', text: 'x' }), /own words/);
    const added = await E.updateMyList(file, { action: 'add', request: 'add checking with Omar to my list', text: 'Check ATLAS-477 with Omar', counterparty: 'Omar Haddad', due: '2026-11-02' });
    assert.match(added.changed, /^Added to your list: Check ATLAS-477 with Omar \(due Nov 2\)/);
    assert.deepEqual(added.undo, { action: 'remove', record_id: added.record.id });
    await assert.rejects(E.updateMyList(file, { action: 'add', request: 'again', text: 'Check ATLAS-477 with Omar' }), /already in your list/);

    const id = added.record.id;
    await assert.rejects(E.updateMyList(file, { action: 'complete', request: 'mark it done', record_id: id, updated_at: 'stale' }), /changed in your list since you read it/);
    const moved = await E.updateMyList(file, { action: 'move', request: 'move it to Nov 4', record_id: id, updated_at: added.record.updated_at, due: '2026-11-04' });
    assert.equal(moved.changed, 'Moved Check ATLAS-477 with Omar from Nov 2 to Nov 4.');
    assert.deepEqual(moved.undo, { action: 'move', record_id: id, due: '2026-11-02' });
    const done = await E.updateMyList(file, { action: 'complete', request: 'mark the Omar check done', record_id: id });
    assert.equal(done.record.status, 'completed');
    const back = await E.updateMyList(file, { ...done.undo, request: 'undo that' });
    assert.equal(back.record.status, 'committed');

    const state = await E.loadObligations(file);
    const refs = Object.values(state.events).filter((e) => e.record_id === id).flatMap((e) => e.source_refs);
    assert.ok(refs.includes('chat:mark the Omar check done'), 'the person\'s words are the evidence');
    await assert.rejects(E.updateMyList(file, { action: 'complete', request: 'done', record_id: 'nope' }), /no such item/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
