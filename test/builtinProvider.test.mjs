import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-builtin-provider-'));
const bundle = path.join(dir, 'runtime.cjs');
await esbuild.build({ entryPoints: ['src/agent/builtinRuntime.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, external: ['obsidian'], loader: { '.py': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
const { callModel, toolSpecs } = createRequire(import.meta.url)(bundle);
test.after(async () => rm(dir, { recursive: true, force: true }));

test('built-in engine offers the guarded host shell and the document tools, like every other engine', () => {
  const specs = toolSpecs(new Map([
    ['marginalia_host', [{ name: 'Bash' }, { name: 'Read' }]],
    ['marginalia_analysis', [{ name: 'make_document' }]],
  ]));
  assert.deepEqual(specs.map(spec => spec.name), ['Bash', 'Read', 'marginalia_analysis_make_document']);
});

async function fakeProvider(apiType, lines, check) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    check?.(req, JSON.parse(Buffer.concat(chunks).toString()));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const data of lines) res.write(`data: ${JSON.stringify(data)}\n\n`);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const provider = { id: 'test', displayName: 'Test', apiType, apiKey: 'test-key', baseUrl: `http://127.0.0.1:${server.address().port}`, models: ['model'] };
  try { return await callModel(provider, 'model', 'System', [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }], [], () => {}, () => {}); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('built-in Anthropic streaming accepts a complete reply and rejects a cut-off reply', async () => {
  const delta = { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello' } };
  const reply = await fakeProvider('anthropic-messages', [delta, { type: 'message_stop' }], (req, body) => {
    assert.equal(req.url, '/messages');
    assert.equal(body.messages[0].role, 'user');
  });
  assert.equal(reply.text, 'Hello');
  await assert.rejects(fakeProvider('anthropic-messages', [delta]), /stopped before finishing/);
});

test('built-in compatible streaming rejects truncated tool arguments and replies', async () => {
  const call = { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'Read', arguments: '{"file_path":' } }] } }] };
  const end = { choices: [{ delta: {}, finish_reason: 'tool_calls' }] };
  await assert.rejects(fakeProvider('openai-completions', [call, end]), /incomplete tool request/);
  await assert.rejects(fakeProvider('openai-completions', [{ choices: [{ delta: { content: 'Partial' } }] }]), /stopped before finishing/);
});

test('built-in engine refuses to send an API key to an unencrypted remote endpoint', async () => {
  await assert.rejects(callModel({ id: 'remote', apiType: 'openai-completions', apiKey: 'private', baseUrl: 'http://example.com/v1', models: ['model'] }, 'model', 'System', [], [], () => {}, () => {}), /Use HTTPS/);
});
