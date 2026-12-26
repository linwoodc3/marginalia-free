import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Inspect: checks that matter in chat apps, a form from a tool's inputs, and a live session with a real local server.
const bundlePath = path.resolve('.connectorInspect.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/connectorLint'; export { openConnectorSession, listAll } from './src/services/connectorTools';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const m = require(bundlePath);
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-inspect-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(dir, { recursive: true, force: true }); });

const good = { name: 'search_notes', description: 'Searches your notes by keyword and returns matching titles.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to find' } }, required: ['query'] }, annotations: { readOnlyHint: true } };

test('a well-made tool passes; real problems are named with what to change', () => {
  assert.deepEqual(m.lintConnector('notes', [good]), []);
  const bad = [
    { name: 'do thing!', inputSchema: { type: 'object' } },
    { name: 'x', description: 'Does x.', inputSchema: { type: 'string' } },
    { name: 'x', description: 'Duplicate name for testing purposes here.', inputSchema: { type: 'object', properties: { a: { type: 'string' } }, required: ['a', 'b'] }, annotations: { readOnlyHint: true } },
    { name: 'no_schema', description: 'A tool that has no input schema at all.' },
    { name: 'a'.repeat(60), description: 'A tool whose name is long enough to overflow when prefixed.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
  ];
  const f = m.lintConnector('notes', bad);
  const has = (subject, pattern, level) => f.some((x) => x.subject === subject && pattern.test(x.message) && (!level || x.level === level));
  assert.ok(has('do thing!', /letters, digits/, 'problem'));
  assert.ok(has('do thing!', /No description/, 'problem'));
  assert.ok(has('x', /share this name/, 'problem'));
  assert.ok(has('x', /very short/, 'advice'));
  assert.ok(has('x', /must be \{"type": "object"\}/, 'problem'));
  assert.ok(has('x', /aren’t defined: b/, 'problem'));
  assert.ok(has('x', /without a description: a/, 'advice'));
  assert.ok(has('no_schema', /No input schema/, 'problem'));
  assert.ok(has('a'.repeat(60), /cut names off at 64/, 'advice'));
  assert.ok(has('do thing!', /readOnlyHint/, 'advice'));
});

test('connector-wide advice: many tools, heavy descriptions, no instructions', () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ ...good, name: `t${i}`, description: 'd'.repeat(900) }));
  const f = m.lintConnector('big', many);
  assert.ok(f.some((x) => !x.subject && /45 tools/.test(x.message)));
  assert.ok(f.some((x) => !x.subject && /tokens in every conversation/.test(x.message)));
  assert.ok(f.some((x) => !x.subject && /no instructions/.test(x.message)));
  assert.ok(!m.lintConnector('big', many, { instructions: 'Start with t0.' }).some((x) => /no instructions/.test(x.message)));
});

test('effects and visuals are read from annotations and metadata', () => {
  assert.equal(m.toolEffect(good), 'reads');
  assert.equal(m.toolEffect({ annotations: { readOnlyHint: false, destructiveHint: true } }), 'destructive');
  assert.equal(m.toolEffect({ annotations: { readOnlyHint: false } }), 'changes');
  assert.equal(m.toolEffect({}), 'unknown');
  assert.equal(m.toolVisualUri({ _meta: { ui: { resourceUri: 'ui://chart' } } }), 'ui://chart');
  assert.equal(m.toolVisualUri({ _meta: { 'openai/outputTemplate': 'ui://widget/x.html' } }), 'ui://widget/x.html');
  assert.equal(m.toolVisualUri({}), null);
});

test('a form from the input schema turns entries into the right argument types', () => {
  const fields = m.schemaFields({ type: 'object', required: ['q', 'limit'], properties: {
    q: { type: 'string', description: 'Query' }, limit: { type: 'integer', default: 10 }, ratio: { type: 'number' },
    exact: { type: 'boolean' }, sort: { enum: ['new', 'old'] }, level: { enum: [1, 2, 3] }, tags: { type: 'array', items: { type: 'string' } },
    ids: { type: 'array', items: { type: 'integer' } }, filter: { type: 'object' }, maybe: { type: ['string', 'null'] },
  } });
  assert.deepEqual(fields.map((f) => [f.name, f.kind]), [['q', 'text'], ['limit', 'integer'], ['ratio', 'number'], ['exact', 'boolean'], ['sort', 'choice'], ['level', 'choice'], ['tags', 'list'], ['ids', 'list'], ['filter', 'json'], ['maybe', 'text']]);
  const ok = m.argumentsFromForm(fields, { q: 'mcp', limit: '5', ratio: '', exact: true, sort: 'old', level: '2', tags: 'a, b\nc', ids: '1\n2', filter: '{"x":1}', maybe: '' });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.args, { q: 'mcp', limit: 5, exact: true, sort: 'old', level: 2, tags: ['a', 'b', 'c'], ids: [1, 2], filter: { x: 1 } });
  const bad = m.argumentsFromForm(fields, { q: '', limit: '2.5', ids: 'x', filter: '{bad' });
  assert.deepEqual(bad.errors, ['q is required.', 'limit: enter a whole number.', 'ids: enter a number.', 'filter: enter valid JSON.']);
});

test('a live session lists tools in pages, resources and prompts, and runs a tool', async () => {
  const server = path.join(dir, 'server.js');
  await writeFile(server, `
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
let buf = '';
process.stdin.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line);
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {}, prompts: {} }, serverInfo: { name: 'demo', version: '1.2.3' }, instructions: 'Start with echo.' } });
  if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: m.params && m.params.cursor ? { tools: [{ name: 'add', inputSchema: { type: 'object' } }] } : { tools: [{ name: 'echo', inputSchema: { type: 'object' } }], nextCursor: 'p2' } });
  if (m.method === 'tools/call') send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'you said ' + m.params.arguments.text }], structuredContent: { echoed: m.params.arguments.text } } });
  if (m.method === 'resources/list') send({ jsonrpc: '2.0', id: m.id, result: { resources: [{ uri: 'ui://card', name: 'card', mimeType: 'text/html' }] } });
  if (m.method === 'resources/templates/list') send({ jsonrpc: '2.0', id: m.id, result: { resourceTemplates: [] } });
  if (m.method === 'resources/read') send({ jsonrpc: '2.0', id: m.id, result: { contents: [{ uri: m.params.uri, mimeType: 'text/html', text: '<b>hi</b>' }] } });
  if (m.method === 'prompts/list') send({ jsonrpc: '2.0', id: m.id, result: { prompts: [{ name: 'greet', arguments: [{ name: 'who', required: true }] }] } });
  if (m.method === 'prompts/get') send({ jsonrpc: '2.0', id: m.id, result: { messages: [{ role: 'user', content: { type: 'text', text: 'Hello ' + m.params.arguments.who } }] } });
  if (m.method === 'boom') send({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'Something broke' } });
}});`);
  const session = await m.openConnectorSession({ type: 'local', command: [process.execPath, server] }, 10000);
  try {
    assert.equal(session.info.serverInfo.version, '1.2.3');
    assert.equal(session.info.instructions, 'Start with echo.');
    assert.deepEqual((await m.listAll(session, 'tools/list', 'tools')).map((t) => t.name), ['echo', 'add']);
    const result = await session.request('tools/call', { name: 'echo', arguments: { text: 'hi' } });
    assert.equal(result.content[0].text, 'you said hi');
    assert.deepEqual(result.structuredContent, { echoed: 'hi' });
    assert.equal((await session.request('resources/read', { uri: 'ui://card' })).contents[0].text, '<b>hi</b>');
    assert.equal((await session.request('prompts/get', { name: 'greet', arguments: { who: 'Ana' } })).messages[0].content.text, 'Hello Ana');
    await assert.rejects(session.request('boom'), /Something broke/);
  } finally {
    await session.close();
  }
  await assert.rejects(session.request('tools/list'), /Closed|stopped/);
});
