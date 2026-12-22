import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.runDatabase.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/agent/runDatabase.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['sql.js'],
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { openRunDatabase, isQuotaExhaustedError } = require(bundlePath);

const wasmPath = path.resolve('node_modules/sql.js/dist/sql-wasm.wasm');

test.after(async () => {
  await rm(bundlePath, { force: true });
});

async function withTempVault(fn) {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-rundb-test-'));
  try {
    await fn(vaultPath);
  } finally {
    await rm(vaultPath, { recursive: true, force: true });
  }
}

test('openRunDatabase: works when process.type is "renderer" (Electron renderer, where Obsidian plugins actually run) — this is the case `locateFile` alone would silently fail under', async () => {
  // sql.js only takes its Node fs.readFileSync loading path when
  // `process.versions.node && process.type !== 'renderer'`. Obsidian
  // plugins run in Electron's renderer process, where process.type IS
  // 'renderer' — so a plain `node --test` run (process.type undefined)
  // was passing this whole suite while silently testing a DIFFERENT code
  // path than production actually uses. Setting process.type here proves
  // the real one works, not just the one this test file happens to run
  // under by default.
  const originalType = process.type;
  process.type = 'renderer';
  try {
    await withTempVault(async (vaultPath) => {
      const db = await openRunDatabase(vaultPath, wasmPath);
      const result = db.startOrResumeRun('analyst-investigate', 'does this work under renderer process.type');
      assert.equal(result.isResume, false);
      db.recordTask(result.runId, 'round-1', 'done', JSON.stringify({ answer: 'x' }));
      db.close();
    });
  } finally {
    process.type = originalType;
  }
});

test('startOrResumeRun: a fresh run is not a resume', async () => {
  await withTempVault(async (vaultPath) => {
    const db = await openRunDatabase(vaultPath, wasmPath);
    const result = db.startOrResumeRun('summarize-corpus', 'sources/');
    assert.equal(result.isResume, false);
    assert.equal(result.doneTasks.size, 0);
    db.close();
  });
});

test('startOrResumeRun: the SAME skill+target is recognized as a resume, with already-done tasks returned', async () => {
  await withTempVault(async (vaultPath) => {
    const db1 = await openRunDatabase(vaultPath, wasmPath);
    const first = db1.startOrResumeRun('summarize-corpus', 'sources/');
    db1.recordTask(first.runId, 'sources/a.md', 'done', JSON.stringify({ relevant: true }));
    db1.recordTask(first.runId, 'sources/b.md', 'failed', null);
    db1.close();

    // Simulate a fresh process (crash + restart, or just a new skill invocation) re-opening the SAME on-disk db.
    const db2 = await openRunDatabase(vaultPath, wasmPath);
    const second = db2.startOrResumeRun('summarize-corpus', 'sources/');
    assert.equal(second.runId, first.runId, 'the exact same skill+target must resolve to the exact same run id');
    assert.equal(second.isResume, true);
    assert.equal(second.doneTasks.size, 2);
    assert.deepEqual(second.doneTasks.get('sources/a.md'), { status: 'done', resultJson: JSON.stringify({ relevant: true }) });
    assert.equal(second.doneTasks.get('sources/b.md').status, 'failed');
    db2.close();
  });
});

test('startOrResumeRun: a DIFFERENT target produces a different run id, no cross-contamination', async () => {
  await withTempVault(async (vaultPath) => {
    const db = await openRunDatabase(vaultPath, wasmPath);
    const a = db.startOrResumeRun('summarize-corpus', 'sources/');
    db.recordTask(a.runId, 'sources/a.md', 'done', null);
    const b = db.startOrResumeRun('summarize-corpus', 'other-folder/');
    assert.notEqual(a.runId, b.runId);
    assert.equal(b.doneTasks.size, 0, 'a different target must not see another run\'s completed tasks');
    db.close();
  });
});

test('startOrResumeRun: a COMPLETED run is not offered as a resume on the next identical invocation', async () => {
  await withTempVault(async (vaultPath) => {
    const db = await openRunDatabase(vaultPath, wasmPath);
    const first = db.startOrResumeRun('investigate', 'is X true?');
    db.markRunStatus(first.runId, 'completed');
    const second = db.startOrResumeRun('investigate', 'is X true?');
    assert.equal(second.isResume, false, 'a completed run should start fresh, not be treated as interrupted work to resume');
    db.close();
  });
});

test('recordTask: survives being written across two separate database handles (crash-safety via save-on-write)', async () => {
  await withTempVault(async (vaultPath) => {
    const db1 = await openRunDatabase(vaultPath, wasmPath);
    const run = db1.startOrResumeRun('summarize-corpus', 'big-folder/');
    db1.recordTask(run.runId, 'big-folder/doc1.md', 'done', JSON.stringify({ excerpt: 'real text' }));
    // No explicit close/flush call beyond what recordTask itself does internally — this is the actual crash scenario: the process ends right here.

    const db2 = await openRunDatabase(vaultPath, wasmPath);
    const resumed = db2.startOrResumeRun('summarize-corpus', 'big-folder/');
    assert.equal(resumed.doneTasks.get('big-folder/doc1.md')?.status, 'done');
    db2.close();
  });
});

test('mostCitedSources: ranks by DISTINCT draft count, not raw citation count', async () => {
  await withTempVault(async (vaultPath) => {
    const db = await openRunDatabase(vaultPath, wasmPath);
    const run = db.startOrResumeRun('reground-citations', 'draft-a.md');

    // source-popular.md cited in 3 different drafts (should rank first).
    db.recordCitationCheck(run.runId, 'draft-a.md', 'source-popular.md', 'claim 1', 'quote 1', true, 'ok');
    db.recordCitationCheck(run.runId, 'draft-b.md', 'source-popular.md', 'claim 2', 'quote 2', true, 'ok');
    db.recordCitationCheck(run.runId, 'draft-c.md', 'source-popular.md', 'claim 3', 'quote 3', true, 'ok');

    // source-repeated.md cited 5 times but only within ONE draft — must rank BELOW source-popular.md despite more raw rows.
    for (let i = 0; i < 5; i++) {
      db.recordCitationCheck(run.runId, 'draft-a.md', 'source-repeated.md', `claim ${i}`, `quote ${i}`, true, 'ok');
    }

    // An ungrounded citation must not count toward any ranking at all.
    db.recordCitationCheck(run.runId, 'draft-a.md', 'source-ungrounded.md', 'claim', 'quote', false, 'not found in source');

    const ranking = db.mostCitedSources(10);
    assert.deepEqual(ranking[0], { sourcePath: 'source-popular.md', draftCount: 3 });
    assert.deepEqual(ranking[1], { sourcePath: 'source-repeated.md', draftCount: 1 });
    assert.equal(ranking.find((r) => r.sourcePath === 'source-ungrounded.md'), undefined, 'an ungrounded citation must never appear in the ranking');
    db.close();
  });
});

test('isQuotaExhaustedError: recognizes common provider rate-limit/quota error shapes', () => {
  assert.equal(isQuotaExhaustedError('Error: 429 Too Many Requests'), true);
  assert.equal(isQuotaExhaustedError('RESOURCE_EXHAUSTED: quota exceeded for this project'), true);
  assert.equal(isQuotaExhaustedError('You have exceeded your current quota, please check your plan'), true);
  assert.equal(isQuotaExhaustedError('rate limit reached for requests'), true);
  assert.equal(isQuotaExhaustedError('Internal server error'), false);
  assert.equal(isQuotaExhaustedError('Model not found'), false);
});
