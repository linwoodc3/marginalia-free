import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'wait-status-'));
await esbuild.build({
  stdin: { contents: "export * from './src/services/modelWaitStatus';", resolveDir: path.resolve('.'), loader: 'ts' },
  outfile: path.join(dir, 'wait.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent',
});
const w = createRequire(import.meta.url)(path.join(dir, 'wait.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const psAnswer = (names) => async () => ({ ok: true, json: async () => ({ models: names.map((name) => ({ name, model: name })) }) });

test('time reads as seconds, then minutes and seconds', () => {
  assert.equal(w.formatElapsed(9), '9s');
  assert.equal(w.formatElapsed(59.6), '1m 00s');
  assert.equal(w.formatElapsed(125), '2m 05s');
  assert.equal(w.formatElapsed(-3), '0s');
});

test('Ollama says whether the model is in memory; anything else is unknown', async () => {
  assert.equal(await w.modelInMemory('http://localhost:11434/v1', 'qwen3.5:4b', psAnswer(['qwen3.5:4b'])), 'yes');
  assert.equal(await w.modelInMemory('http://localhost:11434/v1', 'qwen3.5:4b', psAnswer(['gpt-oss:20b'])), 'no');
  assert.equal(await w.modelInMemory('http://localhost:11434/v1', 'm', async () => ({ ok: false, json: async () => ({}) })), 'unknown');
  assert.equal(await w.modelInMemory('http://localhost:1234/v1', 'm', async () => ({ ok: true, json: async () => ({ data: [] }) })), 'unknown');
  assert.equal(await w.modelInMemory('http://localhost:11434/v1', 'm', async () => { throw new Error('refused'); }), 'unknown');
  assert.equal(await w.modelInMemory('not a url', 'm', psAnswer([])), 'unknown');
});

test('the ticker reports waiting, then loading or reading once Ollama answers, and stops', async () => {
  const seen = [];
  let t = 0;
  const ticker = w.startWaitTicker({ model: 'm', baseURL: 'http://localhost:11434/v1', local: true, intervalMs: 5, probeEveryMs: 0, fetchImpl: psAnswer(['m']), now: () => (t += 1000), emit: (s) => seen.push(s) });
  await new Promise((r) => setTimeout(r, 60));
  ticker.stop();
  const count = seen.length;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(seen.length, count, 'nothing after stop');
  assert.equal(seen[0].phase, 'waiting');
  assert.ok(seen.some((s) => s.phase === 'reading'), JSON.stringify(seen.map((s) => s.phase)));
  assert.ok(seen.every((s) => s.model === 'm' && s.elapsedSeconds >= 1));
});

test('a remote model only ever waits, and Ollama is never asked', async () => {
  const seen = [];
  let asked = false;
  const ticker = w.startWaitTicker({ model: 'm', baseURL: 'https://api.example.com/v1', local: false, intervalMs: 5, fetchImpl: async () => { asked = true; return { ok: true, json: async () => ({}) }; }, emit: (s) => seen.push(s) });
  await new Promise((r) => setTimeout(r, 40));
  ticker.stop();
  assert.ok(seen.length > 0 && seen.every((s) => s.phase === 'waiting'));
  assert.equal(asked, false);
});
