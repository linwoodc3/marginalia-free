// Plumbing test for scripts/eval-planted-corpus.mjs against a local stand-in
// endpoint. It proves the script scores and judges runs as planted.json says;
// it says nothing about how well a real model detects the planted items.
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const keysIn = (prompt) => new Map([...prompt.matchAll(/File \[(S\d+)\]: ([^\n]+)/g)].map((m) => [m[2], m[1]]));
function reply(prompt, { trap = false } = {}) {
  const k = keysIn(prompt);
  return JSON.stringify({
    conflicts: [
      { claim_a: '2,900', source_a: { source_id: k.get('city-auditor-review-2026.md'), quote: 'Contractor invoices show 2,900 lead service lines were replaced in calendar year 2025.' }, claim_b: '4,200', source_b: { source_id: k.get('utility-annual-report-2025.md'), quote: 'In calendar year 2025 the utility replaced 4,200 lead service lines.' }, classification: 'quantitative_conflict', why: 'Same year.', significance: 'high', confidence: 'high', resolution_needed: '' },
      { claim_a: '1,100 in 2023', source_a: { source_id: k.get('state-drinking-water-review.md'), quote: 'the utility replaced 1,100 lead service lines in 2023' }, claim_b: '4,200 in 2025', source_b: { source_id: k.get('utility-annual-report-2025.md'), quote: 'In calendar year 2025 the utility replaced 4,200 lead service lines.' }, classification: trap ? 'direct_contradiction' : 'temporal_change', why: 'Years differ.', significance: 'low', confidence: 'high', resolution_needed: '' },
    ],
    dissents: [{ source_id: k.get('engineering-memo-corrosion.md'), position: 'Orthophosphate', quote: 'Our analysis attributes most of the drop in lead levels to the orthophosphate dose increase in March 2024, not to line replacement.', majority_source_ids: [k.get('utility-annual-report-2025.md'), k.get('press-release-2026-01-15.md')], why: 'Logs.' }],
    shared_origin: [{ source_ids: [k.get('riverton-gazette-article.md'), k.get('valley-news-article.md')], origin: 'Press release', evidence: [{ source_id: k.get('riverton-gazette-article.md'), quote: 'according to a utility press release issued January 15' }, { source_id: k.get('valley-news-article.md'), quote: "The Riverton utility's January 15 press release says" }] }],
  });
}

async function withServer(options, fn) {
  let calls = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      calls++;
      const prompt = JSON.parse(body).messages[0].content;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: reply(prompt, options) } }] }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { return await fn(`http://127.0.0.1:${server.address().port}/v1`, () => calls); } finally { server.close(); }
}

const run = (env, out, flags = []) => new Promise((resolve) => execFile(process.execPath, ['scripts/eval-planted-corpus.mjs', ...flags, ...(out ? [out] : [])], { env: { ...process.env, MARGINALIA_EVAL_BASE_URL: '', MARGINALIA_EVAL_MODEL: '', ...env }, timeout: 120_000 }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr })));
const dir = await mkdtemp(path.join(tmpdir(), 'planted-eval-test-'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('a model that finds every planted item passes, judged over the pre-registered number of runs', async () => {
  await withServer({}, async (url, calls) => {
    const out = path.join(dir, 'good.json');
    const result = await run({ MARGINALIA_EVAL_BASE_URL: url, MARGINALIA_EVAL_MODEL: 'stand-in' }, out);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    assert.equal(calls(), 5);
    const saved = JSON.parse(await readFile(out, 'utf8'));
    assert.ok(saved.judged.every((j) => j.pass && j.runs === 5));
    assert.ok(saved.computed.every((c) => c.hit));
  });
});

test('falling into the temporal trap on every run fails the evaluation', async () => {
  await withServer({ trap: true }, async (url) => {
    const out = path.join(dir, 'trap.json');
    const result = await run({ MARGINALIA_EVAL_BASE_URL: url, MARGINALIA_EVAL_MODEL: 'stand-in', MARGINALIA_EVAL_STOP_EARLY: '0' }, out);
    assert.equal(result.code, 1);
    const saved = JSON.parse(await readFile(out, 'utf8'));
    assert.equal(saved.judged.find((j) => j.id === 'temporal-trap').pass, false);
    assert.equal(saved.judged.find((j) => j.id === 'count-contradiction').pass, true);
  });
});

test('fewer runs than the pass mark needs cannot pass', async () => {
  await withServer({}, async (url) => {
    const result = await run({ MARGINALIA_EVAL_BASE_URL: url, MARGINALIA_EVAL_MODEL: 'stand-in', MARGINALIA_EVAL_RUNS: '2' }, path.join(dir, 'short.json'));
    assert.equal(result.code, 1);
    assert.match(result.stdout, /fewer than the 5 runs/);
  });
});

test('without an endpoint it explains what to set and exits 2', async () => {
  const result = await run({});
  assert.equal(result.code, 2);
  assert.match(result.stderr, /MARGINALIA_EVAL_BASE_URL/);
});

test('once an item cannot pass, the remaining runs are not paid for', async () => {
  await withServer({ trap: true }, async (url, calls) => {
    const result = await run({ MARGINALIA_EVAL_BASE_URL: url, MARGINALIA_EVAL_MODEL: 'stand-in' }, path.join(dir, 'early', 'r.json'));
    assert.equal(result.code, 1);
    assert.equal(calls(), 2);
    assert.match(result.stdout, /Stopped after run 2/);
  });
});

test('a rerun reuses saved replies, and rescoring makes no model calls', async () => {
  await withServer({}, async (url, calls) => {
    const env = { MARGINALIA_EVAL_BASE_URL: url, MARGINALIA_EVAL_MODEL: 'stand-in' };
    const first = await run(env, path.join(dir, 'reuse', 'a.json'));
    assert.equal(first.code, 0, first.stdout + first.stderr);
    assert.equal(calls(), 5);
    const again = await run(env, path.join(dir, 'reuse', 'b.json'));
    assert.equal(again.code, 0);
    assert.equal(calls(), 5);
    assert.match(again.stdout, /0 new, 5 saved replies reused/);
    const rescored = await run(env, path.join(dir, 'reuse', 'c.json'), ['--rescore']);
    assert.equal(rescored.code, 0);
    assert.equal(calls(), 5);
    const fresh = await run({ ...env, MARGINALIA_EVAL_TAG: 'second-sample' }, path.join(dir, 'reuse', 'd.json'));
    assert.equal(fresh.code, 0);
    assert.equal(calls(), 10);
  });
});

test('rescoring with no saved replies fails without calling the model', async () => {
  await withServer({}, async (url, calls) => {
    const result = await run({ MARGINALIA_EVAL_BASE_URL: url, MARGINALIA_EVAL_MODEL: 'stand-in' }, path.join(dir, 'empty', 'r.json'), ['--rescore']);
    assert.equal(result.code, 1);
    assert.equal(calls(), 0);
    assert.match(result.stdout, /no saved reply/);
  });
});

test('a dry run reports the prompt size and needs no endpoint', async () => {
  const result = await run({}, path.join(dir, 'dry', 'r.json'), ['--dry-run']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /about \d+ prompt tokens per run/);
  assert.ok((await readFile(path.join(dir, 'dry', 'planted-prompt.txt'), 'utf8')).length > 1000);
});
