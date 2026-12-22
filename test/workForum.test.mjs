import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-forum-'));
const bundlePath = path.resolve('.workForum.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/workForum.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath });
const require = createRequire(import.meta.url);
const { forumPost, forumRead, forumUpdate, forumCheckSource, forumSourceStatus, forumVerify, forumLineage } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

test('a job topic holds sub-topics; reads include them and since returns only new posts', async () => {
  const file = path.join(testRoot, 'a', 'forum.sqlite');
  const job = await forumPost(file, { topic: 'Q3 budget memo', purpose: 'Memo for Sam by Oct 20', kind: 'note', title: 'Note for this test', author: 'orchestrator', body: 'Starting.' });
  assert.equal(job.createdTopic, true);
  const finding = await forumPost(file, { topic: 'Q3 budget memo / data', parent: 'q3 budget memo', kind: 'finding', title: 'Finding for this test', author: 'analyst', body: 'Travel is 12% over plan.', refs: ['Finance/q3.xlsx'] });
  await assert.rejects(forumPost(file, { topic: 'Orphan', parent: 'No such job', kind: 'note', title: 'Note for this test', author: 'x', body: 'y' }), /No parent topic/);
  await assert.rejects(forumPost(file, { topic: 'Q3 budget memo', kind: 'rumor', title: 'Rumor for this test', author: 'x', body: 'z' }), /kind must be/);
  await assert.rejects(forumPost(file, { topic: 'Q3 budget memo', kind: 'review', title: 'Review for this test', author: 'x', body: 'z' }), /needs replyTo/);

  const all = await forumRead(file, { topic: 'Q3 budget memo' });
  assert.deepEqual(all.posts.map((p) => p.kind), ['note', 'finding']);
  assert.deepEqual(all.subtopics.map((t) => t.title), ['Q3 budget memo / data']);
  assert.deepEqual(all.posts[1].refs, ['Finance/q3.xlsx']);
  await forumPost(file, { topic: 'Q3 budget memo', kind: 'comment', title: 'Comment for this test', author: 'writer', body: 'Using this in section 2.', replyTo: finding.post.id });
  const fresh = await forumRead(file, { topic: 'Q3 budget memo', since: all.posts[1].seq });
  assert.deepEqual(fresh.posts.map((p) => p.body), ['Using this in section 2.']);
  assert.deepEqual((await readdir(path.dirname(file))).sort(), ['forum.sqlite']);
});

test('results can be reviewed and challenged across topics; a challenge stays open until resolved', async () => {
  const file = path.join(testRoot, 'b', 'forum.sqlite');
  const result = await forumPost(file, { topic: 'Draft', kind: 'result', title: 'Result for this test', author: 'writer', body: 'Draft v1 saved.', refs: ['Memo v1.docx'] });
  await forumPost(file, { topic: 'Reviews', kind: 'review', title: 'Review for this test', author: 'reviewer', body: 'Section 2 holds.', replyTo: result.post.id });
  const challenge = await forumPost(file, { topic: 'Reviews', kind: 'challenge', title: 'Challenge for this test', author: 'skeptic', body: 'The 12% uses the old baseline.', refs: ['Finance/plan-v2.xlsx'], replyTo: result.post.id });
  assert.deepEqual(challenge.post.tracked, { state: 'open', owner: null, due: null });
  const response = await forumPost(file, { topic: 'Reviews', kind: 'response', title: 'Response for this test', author: 'writer', body: 'Conceded; recomputed at 9%.', replyTo: challenge.post.id });
  assert.equal((await forumRead(file, { openItems: true })).items[0].replies, 1);
  await assert.rejects(forumUpdate(file, { item: challenge.post.id, action: 'claim', author: 'x' }), /does not apply to a challenge/);
  await assert.rejects(forumUpdate(file, { item: challenge.post.id, action: 'resolve', author: 'skeptic' }), /needs a note/);
  await forumUpdate(file, { item: challenge.post.id, action: 'resolve', author: 'skeptic', note: `Settled by ${response.post.id}.` });
  assert.equal((await forumRead(file, { openItems: true })).items.length, 0);
  const thread = await forumRead(file, { thread: result.post.id });
  assert.deepEqual(thread.posts.map((p) => p.kind), ['result', 'review', 'challenge']);
});

test('tasks: one claim wins, only the owner finishes, every move is in the thread', async () => {
  const file = path.join(testRoot, 'c', 'forum.sqlite');
  const { post: task } = await forumPost(file, { topic: 'Inbox', kind: 'task', title: 'Task for this test', author: 'planner', body: 'Draft reply to Lee', due: '2026-10-14' });
  assert.deepEqual(task.tracked, { state: 'open', owner: null, due: '2026-10-14' });

  const claims = await Promise.allSettled(['writer-1', 'writer-2', 'writer-3'].map((author) => forumUpdate(file, { item: task.id, action: 'claim', author })));
  assert.equal(claims.filter((c) => c.status === 'fulfilled').length, 1);
  const winner = claims.find((c) => c.status === 'fulfilled').value.item.tracked.owner;
  assert.match(claims.find((c) => c.status === 'rejected').reason.message, /claimed \(held by/);

  const loser = winner === 'writer-1' ? 'writer-2' : 'writer-1';
  await assert.rejects(forumUpdate(file, { item: task.id, action: 'done', author: loser, note: 'x' }), /Only/);
  await assert.rejects(forumUpdate(file, { item: task.id, action: 'done', author: winner }), /needs a note/);
  await assert.rejects(forumUpdate(file, { item: task.id, action: 'resolve', author: winner, note: 'x' }), /does not apply to a task/);
  const done = await forumUpdate(file, { item: task.id, action: 'done', author: winner, note: 'Draft saved in Gmail drafts.' });
  assert.equal(done.item.tracked.state, 'done');
  assert.equal((await forumRead(file, { openItems: true })).items.length, 0);
  const thread = await forumRead(file, { thread: task.id });
  assert.deepEqual(thread.posts.map((p) => p.body), ['Draft reply to Lee', 'claim: open -> claimed', 'done: claimed -> done. Draft saved in Gmail drafts.']);
  await assert.rejects(forumUpdate(file, { item: thread.posts[1].id, action: 'claim', author: 'x' }), /No task, question or challenge/);
});

test('strict sourcing: a claim is verified only after two other agents quote every ref; vault quotes are matched', async () => {
  const vault = path.join(testRoot, 'vault');
  const file = path.join(vault, 'Marginalia', 'Agent forum.sqlite');
  const { mkdir, writeFile } = await import('node:fs/promises');
  await mkdir(path.join(vault, 'Notes'), { recursive: true });
  await writeFile(path.join(vault, 'Notes', '会议.md'), '﻿李经理说：“迁移提前两周完成。” Lee: “The migration finished two weeks early.”', 'utf8');
  const { post: claim } = await forumPost(file, { topic: 'Vignettes', kind: 'finding', title: 'Finding for this test', author: 'scout', body: 'Migration finished two weeks early.', refs: ['Notes/会议.md'] });
  await assert.rejects(forumCheckSource(file, { post: claim.id, ref: 'Notes/会议.md', author: 'scout', verdict: 'supports', quote: 'two weeks early' }, vault), /cannot check its own sources/);
  await assert.rejects(forumCheckSource(file, { post: claim.id, ref: 'Notes/会议.md', author: 'a', verdict: 'supports', quote: 'three weeks early' }, vault), /does not appear/);
  await assert.rejects(forumCheckSource(file, { post: claim.id, ref: 'Notes/会议.md', author: 'a', verdict: 'supports' }, vault), /exact words/);
  const one = await forumCheckSource(file, { post: claim.id, ref: 'Notes/会议.md', author: 'a', verdict: 'supports', quote: '"迁移提前两周完成。"' }, vault);
  assert.equal(one.check.quoteMatched, 1);
  assert.equal(one.claim.status, 'unverified');
  const two = await forumCheckSource(file, { post: claim.id, ref: 'Notes/会议.md', author: 'b', verdict: 'supports', quote: 'the MIGRATION finished  two weeks early' }, vault);
  assert.equal(two.claim.status, 'verified');
  const { post: ch } = await forumPost(file, { topic: 'Vignettes', kind: 'challenge', title: 'Challenge for this test', author: 'skeptic', body: 'Lee was not the owner.', replyTo: claim.id });
  assert.deepEqual((await forumSourceStatus(file, 'Vignettes')).summary, { challenged: 1 });
  await forumUpdate(file, { item: ch.id, action: 'resolve', author: 'adjudicator', note: 'Ownership confirmed in the same note.' });
  await forumCheckSource(file, { post: claim.id, ref: 'Notes/会议.md', author: 'c', verdict: 'not_found', note: 'Different migration.' }, vault);
  assert.deepEqual((await forumSourceStatus(file)).summary, { disputed: 1 });
});

test('the knowledge-work suite\'s agent_forum.py and this module share one file in both directions', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const script = path.resolve('../knowledge-work-plugin-suite/knowledge-work/scripts/agent_forum.py');
  const python = process.platform === 'win32' ? 'py' : 'python3';
  const pyArgs = process.platform === 'win32' ? ['-3'] : [];
  const probe = spawnSync(python, [...pyArgs, script, '--help'], { encoding: 'utf8' });
  if (probe.status !== 0) return t.skip('agent_forum.py or Python not available');
  const file = path.join(testRoot, 'shared', 'Agent forum.sqlite');
  const py = (...args) => {
    const r = spawnSync(python, [...pyArgs, script, '--file', file, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const fromPy = py('post', '--topic', 'Shared job', '--kind', 'finding', '--title', 'Finding: oil price rose', '--author', 'claude-code', '--model', 'anthropic/claude', '--body', 'Ölpreis — 油价 rose.', '--refs', 'mail:1');
  const { post: fromTs } = await forumPost(file, { topic: 'Shared job', kind: 'review', title: 'Review for this test', author: 'ts-reviewer', body: 'Holds.', replyTo: fromPy.post.id });
  await forumCheckSource(file, { post: fromPy.post.id, ref: 'mail:1', author: 'ts-reviewer', verdict: 'supports', quote: '油价上涨' });
  py('check-source', '--post', fromPy.post.id, '--ref', 'mail:1', '--author', 'claude-code-checker', '--verdict', 'supports', '--quote', 'oil price rose');
  const seen = await forumRead(file, { topic: 'Shared job' });
  assert.deepEqual(seen.posts.map((p) => p.body.slice(0, 12)), ['Ölpreis — 油价', 'Holds.', 'Source check', 'Source check']);
  assert.equal(py('read', '--thread', fromTs.replyTo).posts.length, 4);
  assert.equal(py('source-status').claims[0].status, 'verified');
  assert.equal((await forumSourceStatus(file)).claims[0].status, 'verified');
  // One chain across both writers: each side verifies the other's hashes.
  assert.equal(py('verify').verified, true);
  const verified = await forumVerify(file);
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.hashed, 4);
  assert.equal(seen.posts[0].origin, 'suite-python');
  assert.equal(seen.posts[0].model, 'anthropic/claude');
  assert.equal(seen.posts[0].title, 'Finding: oil price rose');
  // Research posts with relations, from both sides, still verify on both sides.
  const hyp = await forumPost(file, { topic: 'Shared job', kind: 'hypothesis', title: 'Hypothesis: demand, not supply', author: 'discoverer', body: 'Prices rose with demand.', replyTo: fromPy.post.id, relation: 'branches' });
  py('post', '--topic', 'Shared job', '--kind', 'judgment', '--title', 'Judgment: keep investigating', '--author', 'judge', '--body', 'Not enough evidence yet.', '--reply-to', hyp.post.id);
  py('post', '--topic', 'Shared job', '--kind', 'finding', '--title', 'Finding: demand rose 8%', '--author', 'investigator', '--body', 'Demand rose 8%.', '--refs', 'mail:2', '--reply-to', hyp.post.id, '--relation', 'supports');
  assert.equal(py('verify').verified, true);
  assert.equal((await forumVerify(file)).ok, true);
  const tree = await forumLineage(file, hyp.post.id);
  assert.deepEqual(tree.descendants.map((d) => [d.kind, d.relation]).sort(), [['finding', 'supports'], ['judgment', '']]);
  assert.deepEqual(py('lineage', '--post', hyp.post.id).descendants.map((d) => [d.kind, d.relation]).sort(), [['finding', 'supports'], ['judgment', '']]);
});

test('research posts: hypotheses stay open until resolved, revisions mark the original claim, lineage shows how a finding emerged', async () => {
  const file = path.join(testRoot, 'research', 'Agent forum.sqlite');
  const { post: claim } = await forumPost(file, { topic: 'Lead study', kind: 'finding', title: 'Finding: lead fell 57% after replacement', author: 'reader', body: 'Lead fell 57%.', refs: ['report.md'] });
  const { post: hyp } = await forumPost(file, { topic: 'Lead study', kind: 'hypothesis', title: 'Hypothesis: corrosion control drove the drop', author: 'discoverer', body: 'Unreplaced homes fell too.', replyTo: claim.id, relation: 'branches' });
  assert.equal(hyp.kind, 'hypothesis');
  assert.equal(hyp.relation, 'branches');
  assert.equal(hyp.tracked.state, 'open');
  const { post: evidence } = await forumPost(file, { topic: 'Lead study', kind: 'finding', title: 'Finding: unreplaced homes fell too', author: 'investigator', body: 'Similar declines.', refs: ['memo.md'], replyTo: hyp.id, relation: 'supports' });
  const { post: narrower } = await forumPost(file, { topic: 'Lead study', kind: 'finding', title: 'Finding: lead fell; cause disputed', author: 'reader', body: 'Lead fell; cause disputed.', refs: ['report.md'], replyTo: claim.id, relation: 'narrows' });
  await forumPost(file, { topic: 'Lead study', kind: 'judgment', title: 'Judgment: supported; stop', author: 'judge', body: 'Two sources; stop.', replyTo: hyp.id });
  await forumUpdate(file, { item: hyp.id, action: 'resolve', author: 'judge', note: 'Supported by the memo and the logs.' });
  const status = Object.fromEntries((await forumSourceStatus(file)).claims.map((c) => [c.post, c]));
  assert.equal(status[claim.id].status, 'narrowed');
  assert.equal(status[claim.id].revisedBy, narrower.id);
  assert.equal(status[evidence.id].status, 'unverified', 'evidence for a hypothesis is still a claim under strict sourcing');
  const line = await forumLineage(file, evidence.id);
  assert.deepEqual(line.ancestors.map((a) => [a.id, a.kind]), [[claim.id, 'finding'], [hyp.id, 'hypothesis']]);
  assert.deepEqual((await forumRead(file, { topic: 'Lead study', kind: 'hypothesis' })).posts.map((p) => p.id), [hyp.id]);
  await assert.rejects(forumPost(file, { topic: 'Lead study', kind: 'note', title: 'Note', author: 'x', body: 'y', replyTo: hyp.id, relation: 'withdraws' }), /Only a finding, result or answer/);
  await assert.rejects(forumPost(file, { topic: 'Lead study', kind: 'judgment', title: 'Judgment', author: 'x', body: 'y' }), /needs replyTo/);
  await assert.rejects(forumPost(file, { topic: 'Lead study', kind: 'finding', title: 'F', author: 'x', body: 'y', relation: 'supports' }), /needs replyTo/);
  assert.equal((await forumVerify(file)).ok, true);
});
