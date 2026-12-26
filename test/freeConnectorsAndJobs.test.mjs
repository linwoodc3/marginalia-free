import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { rm } from 'node:fs/promises';
import esbuild from 'esbuild';

// Decided 2026-12-25: reading through connectors, image generation and the first three scheduled jobs
// are Free; connectors that write to an account, more than three jobs, and the rest stay Pro.
const bundlePath = path.resolve('.freeConnectorsAndJobs.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/scheduledJobs'; export * from './src/license/license';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian', 'electron'],
});
const m = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const job = (id, enabled = true) => ({ id, name: id, prompt: 'x', frequency: 'daily', time: '08:00', enabled, createdAt: 0 });

test('connectors that read and image generation are no longer licensed features', () => {
  for (const f of ['connectors', 'image_generation']) assert.ok(!m.PRO_FEATURES.includes(f), `${f} is Free`);
  assert.ok(m.PRO_FEATURES.includes('connector_actions'));
  assert.ok(m.PRO_FEATURES.includes('scheduled_jobs'));
  assert.equal(m.FREE_SCHEDULED_JOBS, 3);
});

test('without Pro the first three enabled jobs run; the rest are kept, not deleted', () => {
  const jobs = [job('a'), job('b', false), job('c'), job('d'), job('e'), job('f')];
  assert.deepEqual(m.jobsAllowedToRun(jobs, false).map((j) => j.id), ['a', 'b', 'c', 'd']);
  assert.equal(m.jobsAllowedToRun(jobs, false).filter((j) => j.enabled).length, 3);
  assert.equal(m.jobsAllowedToRun(jobs, true).length, jobs.length, 'Pro runs every job');
  assert.equal(jobs.length, 6, 'the list itself is not changed');
});

test('saving more than three enabled jobs is refused without Pro, and allowed with it', () => {
  const four = [job('a'), job('b'), job('c'), job('d')];
  assert.equal(m.overFreeJobLimit(four, false), true);
  assert.equal(m.overFreeJobLimit(four, true), false);
  assert.equal(m.overFreeJobLimit([job('a'), job('b'), job('c'), job('d', false)], false), false, 'a job that is off does not count');
});
