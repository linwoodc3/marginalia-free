import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// "Learn from how I work" (plan section 13): counts of fixed labels only,
// offers with their reason, recent use weighted, shifts detected.
const bundlePath = path.resolve('.workHabits.test.cjs');
const entryPath = path.resolve('.workHabits.entry.ts');
await writeFile(entryPath, "export * from './src/services/workHabits';\n");
await esbuild.build({
  entryPoints: [entryPath], bundle: true, platform: 'node', format: 'cjs', target: 'node20',
  loader: { '.ttf': 'base64', '.txt': 'text' }, outfile: bundlePath, logLevel: 'silent',
});
const require = createRequire(import.meta.url);
const H = require(bundlePath);
test.after(async () => { for (const f of [bundlePath, entryPath]) await rm(f, { force: true }); });

const NOW = new Date('2026-10-05T12:00:00');
const weeksAgo = (n) => new Date(NOW.getTime() - n * 7 * 86_400_000);
const ctx = { installedSkills: new Set(['productivity:manage-obligations']) };

/** Records `n` of an event `weeks` weeks ago. */
function add(state, event, n, weeks) {
  for (let i = 0; i < n; i += 1) H.recordHabit(state, event, weeksAgo(weeks));
}

test('only fixed-list labels are kept; invented types become "other"; unknown skills are dropped', () => {
  const s = H.emptyHabits();
  H.recordHabit(s, { kind: 'shown', type: 'acme-hr-cases', mode: 'auto' }, NOW);
  H.recordHabit(s, { kind: 'skill', skill: 'my-private-skill' }, NOW);
  H.recordHabit(s, { kind: 'task', task: 'something I typed' }, NOW);
  H.recordHabit(s, { kind: 'exported', type: 'actions', format: 'docx' }, NOW);
  assert.deepEqual(Object.keys(H.rawTotals(s)).sort(), ['exported:actions:docx', 'shown:other:auto']);
});

test('the state holds habits, never fields that rate or label the person', () => {
  const keys = Object.keys(H.emptyHabits()).sort();
  assert.deepEqual(keys, ['accepted', 'declined', 'enabled', 'introShown', 'notes', 'snoozed', 'v', 'weeks']);
  assert.ok(!keys.some((k) => /score|level|archetype|persona|literacy|attitude|rank/i.test(k)));
});

test('learning is on by default, and off means nothing is recorded or offered', () => {
  assert.equal(H.emptyHabits().enabled, true);
  assert.equal(H.normalizeHabits(undefined).enabled, true);
  const s = H.emptyHabits();
  s.enabled = false;
  add(s, { kind: 'shown', type: 'actions', mode: 'auto' }, 10, 0);
  assert.deepEqual(H.rawTotals(s), {});
  assert.equal(H.pendingOffer(s, ctx, NOW), null);
});

test('no offer below the threshold; an offer with its reason once the habit is clear', () => {
  const s = H.emptyHabits();
  add(s, { kind: 'shown', type: 'evidence-ledger', mode: 'auto' }, 4, 1);
  add(s, { kind: 'exported', type: 'evidence-ledger', format: 'docx' }, 4, 1);
  assert.equal(H.pendingOffer(s, ctx, NOW), null, 'four is not enough');
  add(s, { kind: 'shown', type: 'evidence-ledger', mode: 'auto' }, 2, 0);
  add(s, { kind: 'exported', type: 'evidence-ledger', format: 'docx' }, 1, 0);
  const offer = H.pendingOffer(s, ctx, NOW);
  assert.equal(offer.id, 'word:evidence-ledger');
  assert.equal(offer.why, 'You usually turn evidence ledgers into Word files.');
  assert.ok(!/\d/.test(offer.text + offer.why), 'offer copy has no counts or dates');
});

test('at most one offer a week, and "Stop suggesting this" is permanent', () => {
  const s = H.emptyHabits();
  add(s, { kind: 'shown', type: 'actions', mode: 'auto' }, 6, 0);
  add(s, { kind: 'exported', type: 'actions', format: 'docx' }, 6, 0);
  add(s, { kind: 'revised', type: 'actions', change: 'shorter' }, 6, 0);
  const first = H.pendingOffer(s, ctx, NOW);
  H.answerOffer(s, first.id, 'stop', NOW);
  assert.equal(H.pendingOffer(s, ctx, NOW), null, 'nothing else this week');
  const nextWeek = new Date(NOW.getTime() + 7 * 86_400_000);
  const second = H.pendingOffer(s, ctx, nextWeek);
  assert.ok(second && second.id !== first.id, 'the stopped offer never returns');
});

test('a declined offer returns only after use shifts since declining, not because the old pattern continues', () => {
  const s = H.emptyHabits();
  for (let w = 10; w >= 4; w -= 1) add(s, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w);
  for (let w = 10; w >= 4; w -= 1) add(s, { kind: 'exported', type: 'actions', format: 'docx' }, 2, w);
  const asOf = weeksAgo(4);
  const offer = H.pendingOffer(s, ctx, asOf);
  assert.equal(offer.id, 'word:actions');
  H.answerOffer(s, offer.id, 'not_now', asOf);
  // Same pattern continues: no re-offer.
  for (let w = 3; w >= 0; w -= 1) add(s, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w);
  for (let w = 3; w >= 0; w -= 1) add(s, { kind: 'exported', type: 'actions', format: 'docx' }, 2, w);
  assert.equal(H.pendingOffer(s, ctx, NOW)?.id === 'word:actions', false);
});

test('a sustained shift is detected; a one-week spike is not', () => {
  const metric = { num: (k) => k === 'exported:actions:docx', den: (k) => k.startsWith('shown:actions:') };
  const steady = H.emptyHabits();
  for (let w = 12; w >= 3; w -= 1) { add(steady, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w); add(steady, { kind: 'exported', type: 'actions', format: 'docx' }, 3, w); }
  for (let w = 2; w >= 0; w -= 1) add(steady, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w);
  const shift = H.detectShift(steady, metric, NOW);
  assert.ok(shift && shift.before === 1 && shift.recent === 0, 'Word exports stopped for three weeks');

  const spike = H.emptyHabits();
  for (let w = 12; w >= 3; w -= 1) { add(spike, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w); add(spike, { kind: 'exported', type: 'actions', format: 'docx' }, 3, w); }
  add(spike, { kind: 'shown', type: 'actions', mode: 'auto' }, 9, 0);
  assert.equal(H.detectShift(spike, metric, NOW), null, 'one busy week is not a shift');
  assert.equal(H.detectShift(H.emptyHabits(), metric, NOW), null, 'no history, no shift');
});

test('an accepted change is never undone silently; a shift away from it brings an offer to undo', () => {
  const s = H.emptyHabits();
  for (let w = 12; w >= 3; w -= 1) { add(s, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w); add(s, { kind: 'exported', type: 'actions', format: 'docx' }, 3, w); }
  H.answerOffer(s, 'word:actions', 'yes', weeksAgo(6));
  assert.ok(H.prefers(s, 'word:actions'));
  for (let w = 2; w >= 0; w -= 1) add(s, { kind: 'shown', type: 'actions', mode: 'auto' }, 3, w);
  const offer = H.pendingOffer(s, ctx, NOW);
  assert.equal(offer.id, 'undo:word:actions');
  assert.ok(H.prefers(s, 'word:actions'), 'still on until the user says yes');
  H.answerOffer(s, offer.id, 'yes', NOW);
  assert.ok(!H.prefers(s, 'word:actions'));
});

test('stopping an undo removes the preference from both settings and future guidance', () => {
  const s = H.emptyHabits();
  H.answerOffer(s, 'short:actions', 'yes', NOW);
  assert.match(H.preferenceGuidance(s), /Keep action list previews short/);
  H.answerOffer(s, 'undo:short:actions', 'stop', weeksAgo(-1));
  assert.equal(H.prefers(s, 'short:actions'), false);
  assert.equal(H.preferences(s).length, 0);
  assert.equal(H.preferenceGuidance(s), '');
});

test('skill suggestions need a frequent task, an installed skill, and no use of it', () => {
  const s = H.emptyHabits();
  add(s, { kind: 'task', task: 'track_actions' }, 5, 1);
  assert.equal(H.pendingOffer(s, ctx, NOW).id, 'skill:productivity:manage-obligations');
  const used = H.emptyHabits();
  add(used, { kind: 'task', task: 'track_actions' }, 5, 1);
  add(used, { kind: 'skill', skill: 'productivity:manage-obligations' }, 1, 1);
  assert.equal(H.pendingOffer(used, ctx, NOW), null);
  const notInstalled = H.emptyHabits();
  add(notInstalled, { kind: 'task', task: 'translate' }, 9, 1);
  assert.equal(H.pendingOffer(notInstalled, ctx, NOW), null);
});

test('"Forget this" removes one item; the user\'s own notes reach the agent; nothing else does', () => {
  const s = H.emptyHabits();
  s.notes.push('I send everything to my boss as Word', 'Keep explanations short');
  H.answerOffer(s, 'short:actions', 'yes', NOW);
  assert.equal(H.preferences(s).length, 3);
  H.forgetPreference(s, 'note:0', false, NOW);
  assert.deepEqual(H.preferences(s).map((p) => p.text), ['Action lists start short.', 'Keep explanations short']);
  const guidance = H.preferenceGuidance(s);
  assert.match(guidance, /Keep action list previews short/);
  assert.match(guidance, /Keep explanations short/);
  assert.ok(!/shown|exported|task:/.test(guidance), 'no counts go to the agent by default');
  H.forgetPreference(s, 'short:actions', true, NOW);
  assert.equal(H.pendingOffer(s, ctx, new Date(NOW.getTime() + 70 * 86_400_000)), null);
});

test('the summary for the model has only labels and computed shares, and says when use is too thin', () => {
  const s = H.emptyHabits();
  add(s, { kind: 'task', task: 'analyze_data' }, 2, 0);
  const summary = H.habitsSummary(s, ctx, NOW);
  assert.match(summary.note, /Not enough use yet/);
  assert.deepEqual(Object.keys(summary.tasks), ['analyze_data']);
  assert.equal(H.describeHabits(s, NOW).length, 0, 'thin use says nothing');
});
