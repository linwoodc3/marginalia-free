import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
const bundle = path.resolve('.conversationMemory.test.cjs');
await esbuild.build({ entryPoints: ['src/agent/conversationMemory.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { prepareConversationMemory, MEMORY_CHAR_BUDGET, SUMMARY_INPUT_CAP } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));
const record = (long = false) => ({ marginaliaSessionId: 'memory-proof', transcript: long
  ? Array.from({ length: 12 }, (_, i) => ({ id: String(i), role: i % 2 ? 'assistant' : 'user', text: `message-${i}:` + 'x'.repeat(3000) }))
  : [{ id: 'first', role: 'user', text: 'Keep originals; budget is $500.' }, { id: 'last', role: 'assistant', text: 'Next step: verify sources.' }] });

test('short histories restore every message without calling an LLM', async () => {
  const r = record();
  const result = await prepareConversationMemory(r, async () => { throw new Error('must not call'); });
  assert.match(result.context, /Keep originals; budget is \$500/);
  assert.match(result.context, /Next step: verify sources/);
  assert.equal(result.updated, false);
  assert.equal(result.warning, undefined);
});

test('a long history restores only its last three messages, capped, with a bounded summary and the history tool', async () => {
  const r = record(true), original = JSON.stringify(r.transcript), prompts = [];
  const summarize = async prompt => { prompts.push(prompt); return 'Goal: finish the review. Constraint: keep originals. Next: verify sources.'; };
  const result = await prepareConversationMemory(r, summarize);
  assert.ok(prompts.length > 1 && prompts.length <= SUMMARY_INPUT_CAP / 12000, `summarizing is bounded (${prompts.length} calls)`);
  assert.ok(prompts.every(p => p.length < 20000));
  assert.ok(result.context.length <= MEMORY_CHAR_BUDGET);
  assert.match(result.context, /Constraint: keep originals/);
  assert.match(result.context, /9 earlier messages are not shown/);
  assert.match(result.context, /marginalia_conversation_history/);
  for (const i of [9, 10, 11]) assert.match(result.context, new RegExp(`message-${i}:`));
  assert.doesNotMatch(result.context, /message-8:/, 'only the last three messages are restored');
  assert.match(result.context, /truncated: 3,011 characters in all/, 'each restored message is capped');
  assert.equal(JSON.stringify(r.transcript), original, 'summary must never replace original messages');
  const again = await prepareConversationMemory(r, async () => { throw new Error('cached summary must be reused'); });
  assert.equal(again.updated, false);
  assert.equal(again.warning, undefined);
  r.transcript[8].text = 'Corrected constraint';
  let called = false;
  await prepareConversationMemory(r, async () => { called = true; return 'Updated handoff'; });
  assert.ok(called, 'edited source must invalidate a cached handoff');
});

test('a very long history makes at most a few summary calls, however long it is', async () => {
  const r = { marginaliaSessionId: 'huge', transcript: Array.from({ length: 400 }, (_, i) => ({ id: String(i), role: i % 2 ? 'assistant' : 'user', text: 'y'.repeat(5000) })) };
  let calls = 0;
  const result = await prepareConversationMemory(r, async () => { calls++; return 'Summary.'; });
  assert.ok(calls <= 4, `${calls} calls for a 2 MB history`);
  assert.match(result.context, /summary of the most recent of them/);
  assert.ok(result.context.length <= MEMORY_CHAR_BUDGET);
});

test('failed, empty, and oversized handoffs are disclosed without destroying originals or exceeding budget', async () => {
  for (const summarize of [async () => { throw new Error('offline'); }, async () => '', async () => 'x'.repeat(6001)]) {
    const r = record(true), original = JSON.stringify(r.transcript);
    const result = await prepareConversationMemory(r, summarize);
    assert.ok(result.warning);
    assert.match(result.context, /Older messages are omitted/);
    assert.match(result.context, /message-11:/);
    assert.ok(result.context.length <= MEMORY_CHAR_BUDGET);
    assert.equal(r.memoryHandoff, undefined);
    assert.equal(JSON.stringify(r.transcript), original);
  }
});

test('an oversized individual message is excerpted with a pointer to the full text, never sent whole', async () => {
  const r = { marginaliaSessionId: 'large', transcript: [{ id: 'huge', role: 'user', text: 'x'.repeat(100000) }] };
  const result = await prepareConversationMemory(r, async () => { throw new Error('nothing older to summarize'); });
  assert.ok(result.context.length <= MEMORY_CHAR_BUDGET);
  assert.match(result.context, /truncated: 100,000 characters in all/);
  assert.match(result.context, /marginalia_conversation_history/);
  assert.equal(r.transcript[0].text.length, 100000);
});
