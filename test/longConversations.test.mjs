import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

// Long conversations: history a few messages at a time, and OpenCode told each model's
// context window so it condenses before overflowing (verified live against OpenCode 1.18.31).
const dir = await mkdtemp(path.join(tmpdir(), 'long-conv-'));
await esbuild.build({
  stdin: { contents: "export * from './src/agent/conversationHistory'; export * from './src/agent/contextWindow'; export { buildOpenCodeConfig } from './src/agent/openCodeBridge'; export { loadSql } from './src/agent/vaultDatabase';", resolveDir: path.resolve('.'), loader: 'ts' },
  outfile: path.join(dir, 'long.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', external: ['obsidian', 'electron'],
});
await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(dir, 'sql-wasm.wasm'));
const L = createRequire(import.meta.url)(path.join(dir, 'long.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const transcript = Array.from({ length: 23 }, (_, i) => ({ id: String(i), role: i % 2 ? 'assistant' : 'user', text: i === 4 ? `budget decision: ${'z'.repeat(50000)} END` : `message ${i} about ${i % 3 ? 'the memo' : 'the budget'}` }));
const record = { marginaliaSessionId: 'agent-1792', transcript };

test('history pages back from the newest, at most ten at a time', () => {
  const latest = L.conversationHistory(record, {});
  assert.deepEqual(latest.messages.map((m) => m.message), [18, 19, 20, 21, 22]);
  assert.match(latest.earlier, /before: 18/);
  const back = L.conversationHistory(record, { before: 18, count: 50 });
  assert.deepEqual(back.messages.map((m) => m.message), [8, 9, 10, 11, 12, 13, 14, 15, 16, 17], 'count is capped at ten');
  const start = L.conversationHistory(record, { before: 2 });
  assert.deepEqual(start.messages.map((m) => m.message), [0, 1]);
  assert.match(start.earlier, /start of the conversation/);
});

test('history searches by words and reads one long message in pages', () => {
  const found = L.conversationHistory(record, { query: 'budget decision' });
  assert.deepEqual(found.messages.map((m) => m.message), [4]);
  assert.ok(found.messages[0].text.length < 1600, 'search results are previews');
  assert.match(found.messages[0].more, /message: 4/);
  const page1 = L.conversationHistory(record, { message: 4 });
  assert.equal(page1.text.length, 20000);
  assert.match(page1.next, /offset: 20000/);
  const last = L.conversationHistory(record, { message: 4, offset: 40000 });
  assert.match(last.text, /END$/);
  assert.equal(last.next, undefined);
  assert.equal(L.conversationHistory(record, { message: 99 }).ok, false);
});

test('history is read from the saved conversations file, matched by the id the tool server receives', async () => {
  const SQL = await L.loadSql();
  const db = new SQL.Database();
  db.run('CREATE TABLE conversations (id TEXT PRIMARY KEY, record TEXT NOT NULL)');
  db.run('INSERT INTO conversations VALUES (?, ?)', ['agent-1792', JSON.stringify(record)]);
  db.run('INSERT INTO conversations VALUES (?, ?)', ['other', JSON.stringify({ marginaliaSessionId: 'other', transcript: [] })]);
  const file = path.join(dir, 'conversations.sqlite');
  await writeFile(file, Buffer.from(db.export()));
  db.close();
  assert.equal((await L.loadConversation(file, 'agent-1792')).transcript.length, 23);
  assert.equal(await L.loadConversation(file, 'missing'), null);
  assert.equal(await L.loadConversation(path.join(dir, 'none.sqlite'), 'agent-1792'), null);
});

test('context windows: the person\'s setting, then OpenCode\'s local catalog; providers\' field names are read', async () => {
  const catalog = path.join(dir, 'cache', 'opencode', 'models.json');
  await mkdir(path.dirname(catalog), { recursive: true });
  await writeFile(catalog, JSON.stringify({ someprovider: { models: { 'big-model': { limit: { context: 200000 } }, 'image-only': { limit: { context: 0 } } } } }));
  assert.equal(L.contextWindowFor({ contextWindows: { 'big-model': 32000 } }, 'big-model', catalog), 32000, 'a setting wins');
  assert.equal(L.contextWindowFor({}, 'big-model', catalog), 200000);
  assert.equal(L.contextWindowFor({}, 'vendor/big-model', catalog), 200000, 'a provider-prefixed id finds the bare model');
  assert.equal(L.contextWindowFor({}, 'image-only', catalog), undefined, 'zero is unknown, not a limit');
  assert.equal(L.contextWindowFor({}, 'unknown', path.join(dir, 'no-catalog.json')), undefined);
  for (const [entry, n] of [[{ context_length: 131072 }, 131072], [{ max_model_len: 32768 }, 32768], [{ inputTokenLimit: 1048576 }, 1048576], [{ top_provider: { context_length: 65536 } }, 65536], [{ context_window: '8192' }, 8192], [{ id: 'x' }, undefined], [{ context_length: 12 }, undefined]]) {
    assert.equal(L.contextFromModelEntry(entry), n, JSON.stringify(entry));
  }
  assert.deepEqual(L.openCodeLimit(128000), { context: 128000, output: 16000 });
  assert.deepEqual(L.openCodeLimit(8192), { context: 8192, output: 1228 });
});

test('a known window reaches OpenCode as the model limit; an unknown one sends no limit', () => {
  const provider = { id: 'p', displayName: 'P', baseUrl: 'https://p.invalid/v1', apiKey: 'x', models: ['known', 'unknown-model-zz'], contextWindows: { known: 64000 } };
  const config = JSON.parse(L.buildOpenCodeConfig(provider, 'known', 'vault', undefined, dir, false).configJson);
  assert.deepEqual(config.provider.p.models.known.limit, { context: 64000, output: 9600 });
  assert.equal(config.provider.p.models['unknown-model-zz'].limit, undefined);
});
