import assert from 'node:assert/strict';
import path from 'node:path';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';

const out = path.resolve('.jobStarters.test.cjs');
await esbuild.build({ entryPoints: ['src/services/jobStarters.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { JOB_STARTERS } = createRequire(import.meta.url)(out);
test.after(() => rm(out, { force: true }));

test('every job says what works now, what to add, and what is not connected', () => {
  assert.ok(JOB_STARTERS.length >= 5);
  assert.equal(new Set(JOB_STARTERS.map((j) => j.id)).size, JOB_STARTERS.length);
  for (const job of JOB_STARTERS) {
    assert.ok(job.builtIn.length && job.adds.length && job.notConnected.length, job.id);
    for (const add of job.adds) if (add.action) assert.ok(['add-pubmed', 'courtlistener-token'].includes(add.action), job.id);
  }
});

test('paid legal and law-enforcement databases are never presented as connected', () => {
  const lawyer = JOB_STARTERS.find((j) => j.id === 'lawyer');
  assert.match(lawyer.notConnected, /PACER, Westlaw and Lexis are not connected/);
  for (const job of JOB_STARTERS) for (const line of [...job.builtIn, ...job.adds.map((a) => a.text)]) assert.doesNotMatch(line, /PACER|Westlaw|Lexis/, `${job.id}: ${line}`);
  assert.match(JOB_STARTERS.find((j) => j.id === 'analyst').notConnected, /Law-enforcement databases are not connected/);
});
