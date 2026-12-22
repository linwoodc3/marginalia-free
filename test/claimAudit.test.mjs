import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// The answer check, on a real run (fixtures/discovery-run: Gemini on the
// planted corpus, 2026-10-18). Its final answer called an unverified cause
// fact; the forum had it as "narrow" (the source supports only part of it).
const dir = await mkdtemp(path.join(tmpdir(), 'claim-audit-'));
await esbuild.build({ stdin: { contents: "export * from './src/agent/workForum'; export * from './src/agent/claimAudit';", resolveDir: path.resolve('.'), loader: 'ts' }, outfile: path.join(dir, 'a.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(dir, 'sql-wasm.wasm'));
const a = createRequire(import.meta.url)(path.join(dir, 'a.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

// The run's forum is kept as SQL text (forum.sql, from sqlite3 .dump) so the
// fixture passes the move preparation; the test rebuilds the database file.
const forum = path.join(dir, 'forum.sqlite');
{
  const SQL = await createRequire(import.meta.url)('sql.js')({ locateFile: () => path.join(dir, 'sql-wasm.wasm') });
  const db = new SQL.Database();
  db.exec(await readFile(path.resolve('test/fixtures/discovery-run/forum.sql'), 'utf8'));
  await writeFile(forum, db.export());
  db.close();
}
const answer = await readFile(path.resolve('test/fixtures/discovery-run/final-answer.md'), 'utf8');
const claims = await a.forumConversationClaims(forum, 'discovery-eval');
const CAUSE = 'p-d6b27cfd56'; // narrow: "Uncompleted excavations and partial replacements began early in Riverbend"
const SPIKE = 'p-964e53632c'; // verified and new: "Data confirms anomalous spike in Riverbend"

test('the real run\'s claims load for its conversation', () => {
  assert.equal(claims.length, 8);
  assert.equal(claims.find((c) => c.post === CAUSE).status, 'narrow');
  assert.equal(claims.find((c) => c.post === SPIKE).status, 'verified');
});

test('a cited claim stated as fact beyond its forum status is flagged; verified or hedged ones are not', () => {
  // The run's overclaiming sentence, with the citation the guidance now asks for.
  const cited = answer.replace('The agents concluded that crews moved ahead of schedule', `The agents concluded [${CAUSE}] that crews moved ahead of schedule`)
    .replace('The helper agents identified a striking anomaly', `The helper agents identified a striking anomaly [${SPIKE}]`);
  assert.notEqual(cited, answer, 'the fixture still has the sentences this test cites');
  const standing = a.auditAnswer(cited, claims);
  assert.deepEqual(standing.flags.map((f) => [f.post, f.status]), [[CAUSE, 'narrow']]);
  assert.match(standing.flags[0].sentence, /moved ahead of schedule/);
  assert.equal(a.plainStatus('narrow'), 'the source supports only part of it');

  const hedged = `Crews may have started early in Riverbend, but this is not verified [${CAUSE}].`;
  assert.deepEqual(a.auditAnswer(hedged, claims).flags, []);
  // "lead" the metal is not a hedge.
  assert.equal(a.auditAnswer(`Lead levels rose because crews started early [${CAUSE}].`, claims).flags.length, 1);
});

test('the forum\'s standing shows the unverified cause even when the answer cites nothing', () => {
  const standing = a.auditAnswer(answer, claims);
  assert.deepEqual(standing.flags, [], 'no citations, no per-sentence flags');
  assert.ok(standing.leads.some((l) => l.post === CAUSE && l.status === 'narrow'));
  assert.ok(standing.verified.some((v) => v.post === SPIKE && v.isNew));
  assert.equal(standing.verified.length, 3);
});

test('citations of posts outside this conversation\'s work are reported, not trusted', () => {
  assert.deepEqual(a.auditAnswer('As shown [p-0000000000].', claims).unknownCitations, ['p-0000000000']);
});

test('calling a known finding new is flagged; calling a truly new one new is not', () => {
  const known = claims.find((c) => c.status === 'verified' && c.novelty.status !== 'new');
  const fresh = claims.find((c) => c.post === SPIKE);
  if (known) {
    const s = a.auditAnswer(`The agents discovered something nobody had seen [${known.post}].`, claims);
    assert.deepEqual(s.flags.map((f) => f.problem), ['not_new']);
  }
  assert.deepEqual(a.auditAnswer(`The agents discovered that Riverbend rose [${fresh.post}].`, claims).flags, []);
});

test('citing a hypothesis or judgment from the same work is not reported as unknown', async () => {
  const work = await a.forumConversationWork(forum, 'discovery-eval');
  const hypothesis = 'p-06fba3ae20';
  assert.ok(work.postIds.has(hypothesis));
  assert.deepEqual(a.auditAnswer(`The hypothesis [${hypothesis}] held.`, work.claims, work.postIds).unknownCitations, []);
  assert.deepEqual(a.auditAnswer('See [p-0000000000].', work.claims, work.postIds).unknownCitations, ['p-0000000000']);
});

test('revised claims are described in plain words', () => {
  assert.equal(a.plainStatus('superseded'), 'it was replaced by a later claim');
  assert.equal(a.plainStatus('withdrawn'), 'it was withdrawn');
});
