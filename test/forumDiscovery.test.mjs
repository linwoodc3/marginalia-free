import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Discovery on the forum: first answers (baselines), novelty checked by code,
// bounded rounds of investigation with a stopping rule, and only the person
// can allow more rounds.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-discovery-'));
const bundle = path.resolve('.forumDiscovery.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/workForum.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, logLevel: 'silent' });
const f = createRequire(import.meta.url)(bundle);
test.after(async () => { await rm(bundle, { force: true }); await rm(root, { recursive: true, force: true }); });

const as = (actor) => ({ origin: 'marginalia-agent', actor });
const JOB = 'Leads study';

async function setup(name) {
  const file = path.join(root, name, 'forum.sqlite');
  // Two helpers give their first answers before reading anything else.
  await f.forumPost(file, { topic: JOB, kind: 'baseline', title: 'First answer: leads rose', author: 'reader-a', body: 'Leads rose 12% in 2025 across all regions.', ...as('ses_A') });
  await f.forumPost(file, { topic: JOB, kind: 'baseline', title: 'First answer: steady growth', author: 'reader-b', body: 'Growth was steady; leads rose 12% in 2025.', ...as('ses_B') });
  return file;
}
const verify = async (file, claim, ref, quote) => {
  for (const [author, actor] of [['checker-1', 'ses_C1'], ['checker-2', 'ses_C2']]) await f.forumCheckSource(file, { post: claim, ref, author, verdict: 'supports', quote, ...as(actor) });
};

test('a baseline is a session\'s first answer; once it has posted other work it cannot add one', async () => {
  const file = await setup('baseline');
  await f.forumPost(file, { topic: JOB, kind: 'note', title: 'Reading the data', author: 'reader-a', body: 'Looking at regions.', ...as('ses_A') });
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'baseline', title: 'Late first answer', author: 'reader-a2', body: 'x', ...as('ses_A') }), /already posted in this job/);
  // Sub-topics belong to the same job.
  await assert.rejects(f.forumPost(file, { topic: `${JOB} / regions`, parent: JOB, kind: 'baseline', title: 'Late', author: 'x', body: 'y', ...as('ses_A') }), /already posted in this job/);
});

test('novelty is computed against first answers: repeated evidence is not new, unseen evidence is', async () => {
  const file = await setup('novelty');
  const known = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Leads rose 12%', author: 'analyst', body: 'Leads rose 12% in 2025.', refs: ['Data/leads.csv'], ...as('ses_D') })).post;
  await verify(file, known.id, 'Data/leads.csv', 'leads rose 12% in 2025');
  const fresh = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Riverbend fell', author: 'discoverer', body: 'Riverbend leads fell 30% while every other region rose.', refs: ['Data/leads.csv'], ...as('ses_E') })).post;
  await verify(file, fresh.id, 'Data/leads.csv', 'Riverbend: -30%');
  const lead = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Riverbend staff left', author: 'discoverer', body: 'Two Riverbend staff left in March.', refs: ['Notes/hr.md'], ...as('ses_E') })).post;
  await f.forumCheckSource(file, { post: lead.id, ref: 'Notes/hr.md', author: 'checker-1', verdict: 'supports', quote: 'two Riverbend reps resigned in March', ...as('ses_C1') });

  const status = Object.fromEntries((await f.forumSourceStatus(file, JOB)).claims.map((c) => [c.title, c.novelty.status]));
  assert.deepEqual(status, { 'Leads rose 12%': 'not_new', 'Riverbend fell': 'new', 'Riverbend staff left': 'new_unverified' });

  // A baseline posted later cannot take novelty away from an earlier finding.
  await f.forumPost(file, { topic: JOB, kind: 'baseline', title: 'Late first answer', author: 'reader-z', body: 'Riverbend: -30%', ...as('ses_Z') });
  const after = (await f.forumSourceStatus(file, JOB)).claims.find((c) => c.title === 'Riverbend fell');
  assert.equal(after.novelty.status, 'new');

  const research = await f.forumResearchStatus(file, JOB);
  assert.deepEqual(research.newFindings.map((x) => x.title), ['Riverbend fell']);
  assert.deepEqual(research.leads.map((x) => x.title), ['Riverbend staff left']);
  assert.equal(research.baselines.sessions, 3);
});

test('a claim made before any first answer has nothing to compare with', async () => {
  const file = path.join(root, 'nobaseline', 'forum.sqlite');
  const c = (await f.forumPost(file, { topic: 'Other', kind: 'finding', title: 'X', author: 'a', body: 'x', refs: ['r'], ...as('ses_A') })).post;
  await verify(file, c.id, 'r', 'x');
  assert.equal((await f.forumSourceStatus(file, 'Other')).claims[0].novelty.status, 'no_baseline');
});

test('rounds: continue while a round finds new evidence, stop when one finds none, and never past the limit without the person', async () => {
  const file = await setup('rounds');
  const h = (await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'Riverbend behaves differently', author: 'discoverer', body: 'Prompted by "all regions" in the summary while the CSV has a Riverbend row.', ...as('ses_E') })).post;
  const next = async () => (await f.forumResearchStatus(file, JOB)).hypotheses[0];
  assert.equal((await next()).next, 'continue');

  const r1 = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Riverbend fell 30%', author: 'investigator', body: 'Riverbend fell 30%.', refs: ['Data/leads.csv'], replyTo: h.id, relation: 'tests', ...as('ses_F') })).post;
  await verify(file, r1.id, 'Data/leads.csv', 'Riverbend: -30%');
  assert.equal((await next()).next, 'judge', 'evidence waits for a judgment');
  await f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Round 1: supported so far', author: 'judge', body: 'The CSV shows it; check why.', replyTo: h.id, relation: 'supports', ...as('ses_J') });
  let s = await next();
  assert.deepEqual([s.next, s.rounds, s.verdict, s.newEvidenceByRound], ['continue', 1, 'supported', [1]]);

  // Round 2 only repeats what is known: the rule says stop.
  const r2 = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Same drop again', author: 'investigator', body: 'Riverbend fell 30%.', refs: ['Data/leads.csv'], replyTo: h.id, relation: 'tests', ...as('ses_F') })).post;
  await verify(file, r2.id, 'Data/leads.csv', 'Riverbend: -30%');
  await f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Round 2: nothing new', author: 'judge', body: 'No new evidence.', replyTo: h.id, ...as('ses_J') });
  s = await next();
  assert.deepEqual([s.next, s.newEvidenceByRound], ['stop', [1, 0]]);
  assert.match(s.why, /found no new evidence/);

  await f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Round 3', author: 'judge', body: 'Still open.', replyTo: h.id, ...as('ses_J') });
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Round 4', author: 'investigator', body: 'More.', refs: ['r'], replyTo: h.id, relation: 'tests', ...as('ses_F') }), /the limit.*only they can allow one/s);
  // Agents cannot grant themselves a round.
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'status', title: 'Another round allowed by the vault owner', author: 'Vault owner', body: 'x', replyTo: h.id, ...as('ses_F') }), /reserved/);
  const granted = await f.forumAllowRound(file, h.id);
  assert.deepEqual(granted, { rounds: 3, limit: 4 });
  await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Round 4', author: 'investigator', body: 'More.', refs: ['r'], replyTo: h.id, relation: 'tests', ...as('ses_F') });
  assert.deepEqual(await f.forumHypothesesAtLimit(file, [h.topic]), []);
});

test('a settled hypothesis takes no more investigation; a new line of inquiry branches instead', async () => {
  const file = await setup('settled');
  const h = (await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'H', author: 'discoverer', body: 'x', ...as('ses_E') })).post;
  await f.forumUpdate(file, { item: h.id, action: 'resolve', author: 'judge', note: 'Refuted: the CSV row was a typo.', ...as('ses_J') });
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'finding', title: 'More', author: 'i', body: 'y', refs: ['r'], replyTo: h.id, relation: 'tests', ...as('ses_F') }), /hypothesis this work sits under is resolved/);
  await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'H2', author: 'discoverer', body: 'From H.', replyTo: h.id, relation: 'branches', ...as('ses_E') });
});

test('the suite\'s agent_forum.py keeps the round limit and the baseline rule', async (t) => {
  const script = path.resolve('../knowledge-work-plugin-suite/knowledge-work/scripts/agent_forum.py');
  const python = process.platform === 'win32' ? 'py' : 'python3';
  const pyArgs = process.platform === 'win32' ? ['-3'] : [];
  if (spawnSync(python, [...pyArgs, script, '--help'], { encoding: 'utf8' }).status !== 0) return t.skip('agent_forum.py or Python not available');
  const file = await setup('python');
  const py = (...args) => spawnSync(python, [...pyArgs, script, '--file', file, ...args], { encoding: 'utf8' });
  const h = (await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'H', author: 'discoverer', body: 'x', ...as('ses_E') })).post;
  for (let i = 1; i <= 3; i++) await f.forumPost(file, { topic: JOB, kind: 'judgment', title: `Round ${i}`, author: 'judge', body: 'j', replyTo: h.id, ...as('ses_J') });
  const over = py('post', '--topic', JOB, '--kind', 'finding', '--title', 'Round 4', '--author', 'claude-code', '--body', 'b', '--refs', 'r', '--reply-to', h.id, '--relation', 'tests');
  assert.notEqual(over.status, 0);
  assert.match(over.stderr + over.stdout, /the limit/);
  assert.equal(py('post', '--topic', JOB, '--kind', 'note', '--title', 'n', '--author', 'late', '--body', 'b').status, 0);
  const late = py('post', '--topic', JOB, '--kind', 'baseline', '--title', 'b', '--author', 'late', '--body', 'b');
  assert.notEqual(late.status, 0);
  assert.match(late.stderr + late.stdout, /already posted in this job/);
  assert.equal(JSON.parse(py('verify').stdout).ok, true);
});

test('a job can have only so many open hypotheses at once', async () => {
  const file = await setup('cap');
  const ids = [];
  for (let i = 1; i <= f.MAX_OPEN_HYPOTHESES; i++) ids.push((await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: `H${i}`, author: 'discoverer', body: 'x', ...as('ses_E') })).post.id);
  await assert.rejects(f.forumPost(file, { topic: `${JOB} / more`, parent: JOB, kind: 'hypothesis', title: 'One too many', author: 'discoverer', body: 'x', ...as('ses_E') }), /open hypotheses, the most at once/);
  await f.forumUpdate(file, { item: ids[0], action: 'resolve', author: 'judge', note: 'Abandoned: no data.', ...as('ses_J') });
  await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'Now there is room', author: 'discoverer', body: 'x', ...as('ses_E') });
});

test('a job resumed partway: work posted before the first answers counts as known, so restating it is not new', async () => {
  const file = path.join(root, 'resumed', 'forum.sqlite');
  // Earlier work, from before baselines existed (like a forum made before this update).
  const old = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Riverbend fell', author: 'early-agent', body: 'Riverbend fell 30%.', refs: ['Data/leads.csv'] })).post;
  await f.forumCheckSource(file, { post: old.id, ref: 'Data/leads.csv', author: 'early-checker', verdict: 'supports', quote: 'Riverbend: -30%' });
  // Then the job resumes with fresh first answers that never mention Riverbend.
  await f.forumPost(file, { topic: JOB, kind: 'baseline', title: 'First answer', author: 'reader-a', body: 'Leads rose 12% in 2025.', ...as('ses_A') });
  await f.forumPost(file, { topic: JOB, kind: 'baseline', title: 'First answer', author: 'reader-b', body: 'Steady growth.', ...as('ses_B') });
  const restated = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Riverbend drop again', author: 'investigator', body: 'Riverbend fell 30%.', refs: ['Data/leads.csv'], ...as('ses_F') })).post;
  await verify(file, restated.id, 'Data/leads.csv', 'Riverbend: -30%');
  const fresh = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Westgate flat', author: 'investigator', body: 'Westgate did not change.', refs: ['Data/leads.csv'], ...as('ses_F') })).post;
  await verify(file, fresh.id, 'Data/leads.csv', 'Westgate: 0%');
  const status = Object.fromEntries((await f.forumSourceStatus(file, JOB)).claims.map((c) => [c.post, c.novelty]));
  assert.equal(status[restated.id].status, 'not_new');
  assert.match(status[restated.id].why, /earlier work/);
  assert.equal(status[fresh.id].status, 'new');
  assert.equal(status[old.id].status, 'no_baseline', 'the earlier work itself had nothing to compare with');
  assert.deepEqual((await f.forumResearchStatus(file, JOB)).newFindings.map((x) => x.title), ['Westgate flat']);
});

test('work replying to work under a hypothesis counts toward its rounds and limit', async () => {
  const file = await setup('nested');
  const h = (await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'H', author: 'discoverer', body: 'x', ...as('ses_E') })).post;
  const r1 = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Riverbend fell', author: 'investigator', body: 'Riverbend fell 30%.', refs: ['Data/leads.csv'], replyTo: h.id, relation: 'tests', ...as('ses_F') })).post;
  // A revision of a round's finding replies to the finding, not the hypothesis: still part of the investigation.
  const narrowed = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Only in Riverbend', author: 'investigator-2', body: 'Only Riverbend fell.', refs: ['Data/leads.csv'], replyTo: r1.id, relation: 'narrows', ...as('ses_G') })).post;
  await verify(file, narrowed.id, 'Data/leads.csv', 'Riverbend: -30%');
  let s = (await f.forumResearchStatus(file, JOB)).hypotheses[0];
  assert.deepEqual([s.next, s.waitingForJudgment], ['judge', 2]);
  for (let i = 1; i <= 3; i++) await f.forumPost(file, { topic: JOB, kind: 'judgment', title: `Round ${i}`, author: 'judge', body: 'j', replyTo: h.id, ...as('ses_J') });
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'finding', title: 'Sneaking past the limit', author: 'investigator', body: 'More.', refs: ['r'], replyTo: narrowed.id, relation: 'narrows', ...as('ses_F') }), /has had 3 rounds/);
});

test('a round is judged by a session that neither raised the hypothesis nor worked in that round', async () => {
  const file = await setup('judges');
  const h = (await f.forumPost(file, { topic: JOB, kind: 'hypothesis', title: 'H', author: 'discoverer', body: 'x', ...as('ses_E') })).post;
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Mine is right', author: 'judge', body: 'j', replyTo: h.id, ...as('ses_E') }), /You raised this hypothesis/);
  const r1 = (await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'F', author: 'investigator', body: 'y', refs: ['r'], replyTo: h.id, relation: 'tests', ...as('ses_F') })).post;
  await assert.rejects(f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Round 1', author: 'judge', body: 'j', replyTo: h.id, ...as('ses_F') }), /You investigated in this round/);
  await f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Round 1', author: 'judge', body: 'j', replyTo: h.id, ...as('ses_J') });
  // The investigator may judge a later round it did not work in.
  await f.forumPost(file, { topic: JOB, kind: 'finding', title: 'F2', author: 'other', body: 'z', refs: ['r'], replyTo: r1.id, relation: 'narrows', ...as('ses_G') });
  await f.forumPost(file, { topic: JOB, kind: 'judgment', title: 'Round 2', author: 'investigator', body: 'j', replyTo: h.id, ...as('ses_F') });
  // Whoever raised it does not settle it; it can still abandon it.
  await assert.rejects(f.forumUpdate(file, { item: h.id, action: 'resolve', author: 'discoverer', note: 'Supported.', ...as('ses_E') }), /another agent session settles it/);
  await f.forumUpdate(file, { item: h.id, action: 'cancel', author: 'discoverer', note: 'Abandoned: no data.', ...as('ses_E') });
});

test('the suite\'s agent_forum.py keeps the nested round limit and the judge rules', async (t) => {
  const script = path.resolve('../knowledge-work-plugin-suite/knowledge-work/scripts/agent_forum.py');
  const python = process.platform === 'win32' ? 'py' : 'python3';
  const pyArgs = process.platform === 'win32' ? ['-3'] : [];
  if (spawnSync(python, [...pyArgs, script, '--help'], { encoding: 'utf8' }).status !== 0) return t.skip('agent_forum.py or Python not available');
  const file = await setup('python-judges');
  const py = (...args) => spawnSync(python, [...pyArgs, script, '--file', file, ...args], { encoding: 'utf8' });
  const ok = (...args) => { const r = py(...args); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const h = ok('post', '--topic', JOB, '--kind', 'hypothesis', '--title', 'H', '--author', 'py-discoverer', '--body', 'x').post;
  assert.match(py('post', '--topic', JOB, '--kind', 'judgment', '--title', 'J', '--author', 'py-discoverer', '--body', 'j', '--reply-to', h.id).stderr, /You raised this hypothesis/);
  const r1 = ok('post', '--topic', JOB, '--kind', 'finding', '--title', 'F', '--author', 'py-investigator', '--body', 'y', '--refs', 'r', '--reply-to', h.id, '--relation', 'tests').post;
  assert.match(py('post', '--topic', JOB, '--kind', 'judgment', '--title', 'J', '--author', 'py-investigator', '--body', 'j', '--reply-to', h.id).stderr, /You investigated in this round/);
  for (let i = 1; i <= 3; i++) ok('post', '--topic', JOB, '--kind', 'judgment', '--title', `R${i}`, '--author', 'py-judge', '--body', 'j', '--reply-to', h.id);
  assert.match(py('post', '--topic', JOB, '--kind', 'finding', '--title', 'Past the limit', '--author', 'py-investigator', '--body', 'y', '--refs', 'r', '--reply-to', r1.id, '--relation', 'narrows').stderr, /has had 3 rounds/);
  assert.match(py('update', '--item', h.id, '--action', 'resolve', '--author', 'py-discoverer', '--note', 'n').stderr, /another agent settles it/);
  assert.equal(JSON.parse(py('verify').stdout).ok, true);
});
