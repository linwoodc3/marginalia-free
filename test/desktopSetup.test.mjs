import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-desktop-'));
async function bundle(entry, name, options = {}) {
  const outfile = path.join(root, name + '.cjs');
  await esbuild.build({ entryPoints: [path.resolve(entry)], bundle: true, platform: 'node', format: 'cjs', outfile, ...options });
  return outfile;
}
const providerCode = await readFile(await bundle('src/services/providerClient.ts', 'provider', { external: ['obsidian'] }), 'utf8');
const providerModule = { exports: {} };
let hostRequest = async ({ url, throw: _throw, ...options }) => {
  const response = await globalThis.fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  return { status: response.status, headers: Object.fromEntries(response.headers), text: await response.text() };
};
new Function('require', 'module', 'exports', providerCode)((name) => name === 'obsidian' ? { requestUrl: (options) => hostRequest(options) } : require(name), providerModule, providerModule.exports);
const { ProviderClient } = providerModule.exports;
const { readAnalysisRuntimeManifest, analysisNodeExecutable } = require(await bundle('src/agent/analysisRuntimeDescriptor.ts', 'descriptor'));
const { buildOpenCodeConfig } = require(await bundle('src/agent/openCodeBridge.ts', 'bridge'));
const { windowsSandboxConfig } = require(await bundle('src/agent/windowsSandbox.ts', 'sandbox', { define: { 'process.platform': '"win32"' } }));
test.after(async () => rm(root, { recursive: true, force: true }));

test('runtime YAML preserves quoted # and Unicode paths and wires portable Node and Windows sandbox into MCP', async () => {
  const python = path.join(root, 'Python # Résumé');
  const helper = path.join(root, 'srt-win.exe');
  await writeFile(helper, 'fixture');
  await writeFile(path.join(root, 'analysis-runtime.yaml'), `python_executable: '${python.replaceAll("'", "''")}'\nnode_executable: '${process.execPath.replaceAll("'", "''")}'\nsrt_win_path: '${helper.replaceAll("'", "''")}'\nread_paths:\n - '${python.replaceAll("'", "''")}'\n`);
  assert.equal(readAnalysisRuntimeManifest(root).pythonExecutable, python);
  assert.equal(analysisNodeExecutable(root), process.execPath);
  const provider = { id: 'test', displayName: 'Test', baseUrl: 'https://example.invalid/v1', apiKey: 'x', models: ['model'] };
  const config = JSON.parse(buildOpenCodeConfig(provider, 'model', 'vaultEdit', undefined, root, false, path.join(root, 'marginalia-analysis-mcp.cjs')).configJson);
  assert.equal(config.mcp.marginalia.command[0], process.execPath);
  assert.equal(config.mcp.marginalia.environment.MARGINALIA_SRT_WIN_PATH, helper);
  const previous = process.env.MARGINALIA_SRT_WIN_PATH;
  try {
    process.env.MARGINALIA_SRT_WIN_PATH = helper;
    assert.deepEqual(windowsSandboxConfig(root), { windows: { srtWin: { path: helper } } });
    process.env.MARGINALIA_SRT_WIN_PATH = path.join(root, 'missing.exe');
    assert.throws(() => windowsSandboxConfig(root), /Windows analysis needs srt-win/);
  } finally {
    if (previous === undefined) delete process.env.MARGINALIA_SRT_WIN_PATH;
    else process.env.MARGINALIA_SRT_WIN_PATH = previous;
  }
});

test('setup tests use each configured provider protocol and reject empty replies', async () => {
  const original = globalThis.fetch;
  const provider = { id: 'test', displayName: 'Test', baseUrl: 'https://example.invalid/v1', apiKey: 'secret', models: ['model'] };
  const cases = [
    ['anthropic-messages', '/messages', 'x-api-key', { content: [{ type: 'text', text: 'ok' }] }],
    ['google-generative-ai', '/models/model:generateContent', 'x-goog-api-key', { candidates: [{ content: { parts: [{ text: 'ok' }] } }] }],
    ['openai-responses', '/responses', 'Authorization', { output: [{ content: [{ type: 'output_text', text: 'ok' }] }] }],
    ['openai-completions', '/chat/completions', 'Authorization', { choices: [{ message: { content: 'ok' } }] }],
  ];
  try {
    for (const [apiType, endpoint, header, response] of cases) {
      globalThis.fetch = async (url, options) => {
        assert.equal(url, provider.baseUrl + endpoint);
        assert.ok(new Headers(options.headers).get(header));
        assert.ok(options.signal);
        return new Response(JSON.stringify(response));
      };
      assert.deepEqual(await new ProviderClient().testConnection({ ...provider, apiType }, 'model'), { ok: true, message: 'ok' });
    }
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }));
    assert.equal((await new ProviderClient().testConnection(provider, 'model')).ok, false);
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers['x-goog-api-key'], 'secret');
      return new Response(JSON.stringify({ models: [
        { name: 'models/chat', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/embedding', supportedGenerationMethods: ['embedContent'] },
      ] }));
    };
    assert.deepEqual(await new ProviderClient().listModels({ ...provider, apiType: 'google-generative-ai' }), { ids: ['chat'], excludedCount: 1, contexts: {} });
  } finally { globalThis.fetch = original; }
});

test('Anthropic settings connect through the host when browser fetch is blocked', async () => {
  const previous = hostRequest;
  const originalFetch = globalThis.fetch;
  const provider = { id: 'anthropic', displayName: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'fixture-key', apiType: 'anthropic-messages', models: ['claude-opus-5-5'] };
  try {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    hostRequest = async (options) => {
      assert.equal(options.headers['x-api-key'], 'fixture-key');
      assert.equal(options.headers['anthropic-version'], '2023-06-01');
      assert.equal(options.throw, false);
      if (options.method === 'GET') return { status: 200, headers: {}, text: JSON.stringify({ data: [{ id: 'claude-opus-5-5' }] }) };
      assert.equal(JSON.parse(options.body).model, 'claude-opus-5-5');
      return { status: 200, headers: {}, text: JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }) };
    };
    const client = new ProviderClient();
    assert.deepEqual(await client.listModels(provider), { ids: ['claude-opus-5-5'], excludedCount: 0, contexts: {} });
    assert.deepEqual(await client.testConnection(provider, 'claude-opus-5-5'), { ok: true, message: 'ok' });
    hostRequest = async () => ({ status: 401, headers: {}, text: 'Invalid API key' });
    assert.match((await client.testConnection(provider, 'claude-opus-5-5')).message, /401.*Invalid API key/);
    const controller = new AbortController();
    hostRequest = () => new Promise(() => {});
    const pending = client.chat({ provider, model: provider.models[0], messages: [], signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
  } finally { hostRequest = previous; globalThis.fetch = originalFetch; }
});

test('provider console diagnostics distinguish HTTP and network failures without exposing credentials or bodies', async () => {
  const original = { fetch: globalThis.fetch, info: console.info, warn: console.warn };
  const logs = [];
  console.info = (...args) => logs.push(args);
  console.warn = (...args) => logs.push(args);
  const provider = { id: 'diagnostics', displayName: 'Test', baseUrl: 'https://user:password@example.invalid/v1?secret=hidden', apiKey: 'private-key-value', models: ['model'] };
  try {
    globalThis.fetch = async () => new Response('private response body', { status: 401 });
    await assert.rejects(new ProviderClient().listModels(provider), /401/);
    assert.ok(logs.some((entry) => entry[0] === '[Marginalia:network] response failed' && entry[1].status === 401));
    globalThis.fetch = async () => { throw new TypeError('private-key-value hidden password'); };
    await assert.rejects(new ProviderClient().listModels(provider), TypeError);
    assert.ok(logs.some((entry) => entry[0] === '[Marginalia:network] request failed' && entry[1].error === 'TypeError'));
    const serialized = JSON.stringify(logs);
    for (const secret of ['private-key-value', 'private response body', 'password', 'hidden', 'secret=']) assert.ok(!serialized.includes(secret), secret);
    assert.ok(serialized.includes('https://example.invalid/v1'));
  } finally { globalThis.fetch = original.fetch; console.info = original.info; console.warn = original.warn; }
});

test('Save as binds the browser picker to its window and falls back to the native dialog', async () => {
  const outfile = await bundle('src/services/editorSaveAs.ts', 'save', { external: ['obsidian', 'electron'] });
  const code = await readFile(outfile, 'utf8');
  const notices = [];
  const remote = { dialog: {} };
  const opened = [];
  const shell = { openPath: async (filePath) => { opened.push(filePath); return ''; } };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => name === 'electron' ? { remote, shell } : name === 'obsidian' ? { Notice: class { constructor(message) { notices.push(message); } } } : require(name), module, module.exports);
  const exports = module.exports;
  const original = globalThis.window;
  const bytes = new Uint8Array([1, 2, 3]);
  try {
    let written;
    globalThis.window = { async showSaveFilePicker() {
      assert.equal(this, globalThis.window);
      return { name: 'copy.docx', createWritable: async () => ({ write: async (value) => { written = value; }, close: async () => {} }) };
    } };
    assert.equal(await exports.saveEditorBytesAs(bytes, 'copy.docx', 'Word', 'application/test', '.docx'), 'copy.docx');
    assert.deepEqual(written, bytes);
    globalThis.window = {};
    const destination = path.join(root, 'Copy & Résumé.docx');
    remote.dialog.showSaveDialog = async () => ({ canceled: false, filePath: destination });
    assert.equal(await exports.saveEditorBytesAs(bytes, 'copy.docx', 'Word', 'application/test', '.docx'), path.basename(destination));
    assert.deepEqual(new Uint8Array(await readFile(destination)), bytes);
    assert.deepEqual(opened, [destination]);
    shell.openPath = async () => 'No associated app';
    assert.equal(await exports.saveEditorBytesAs(bytes, 'copy.docx', 'Word', 'application/test', '.docx'), path.basename(destination));
    assert.match(notices.pop(), /Saved.*default app could not open/);

    remote.dialog.showSaveDialog = async () => ({ canceled: true });
    assert.equal(await exports.saveEditorBytesAs(bytes, 'copy.docx', 'Word', 'application/test', '.docx'), null);
    assert.equal(notices.length, 0);
    delete remote.dialog.showSaveDialog;
    let aborted = false;
    globalThis.window = { showSaveFilePicker: async () => ({ name: 'broken.docx', createWritable: async () => ({ write: async () => { throw new Error('disk full'); }, abort: async () => { aborted = true; } }) }) };
    await assert.rejects(exports.saveEditorBytesAs(bytes, 'copy.docx', 'Word', 'application/test', '.docx'), /disk full/);
    assert.equal(aborted, true);
    globalThis.window = { showSaveFilePicker: async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); } };
    assert.equal(await exports.saveEditorBytesAs(bytes, 'copy.docx', 'Word', 'application/test', '.docx'), null);
  } finally { if (original === undefined) delete globalThis.window; else globalThis.window = original; }
});


test('OpenAI discovers chat models through host transport and tests Responses', async () => {
  const previous = hostRequest;
  const originalFetch = globalThis.fetch;
  const { PROVIDER_PRESETS } = require(await bundle('src/providerPresets.ts', 'openai-presets'));
  const provider = { ...PROVIDER_PRESETS.find(p => p.displayName === 'OpenAI'), id: 'openai', apiKey: 'fixture-key', models: [] };
  assert.equal(provider.apiType, 'openai-responses');
  const models = ['babbage-002', 'text-embedding-3-small', 'gpt-image-1', 'gpt-realtime', 'gpt-audio', 'gpt-4o-mini-transcribe', 'tts-1', 'whisper-1', 'gpt-4.1', 'o3', 'future-chat-model'];
  try {
    globalThis.fetch = async () => { throw new TypeError('Browser transport blocked'); };
    hostRequest = async options => {
      assert.equal(options.headers.authorization, 'Bearer fixture-key');
      if (options.method === 'GET') {
        assert.equal(options.url, 'https://api.openai.com/v1/models');
        return { status: 200, headers: {}, text: JSON.stringify({ data: models.map(id => ({ id })) }) };
      }
      assert.equal(options.url, 'https://api.openai.com/v1/responses');
      assert.equal(JSON.parse(options.body).model, 'gpt-4.1');
      return { status: 200, headers: {}, text: JSON.stringify({ output: [{ content: [{ type: 'output_text', text: 'ok' }] }] }) };
    };
    const client = new ProviderClient();
    assert.deepEqual(await client.listModels(provider), { ids: ['gpt-4.1', 'o3', 'future-chat-model'], excludedCount: 8, contexts: {} });
    assert.deepEqual(await client.testConnection(provider, 'gpt-4.1'), { ok: true, message: 'ok' });
    const legacy = { ...provider, apiType: 'openai-completions', models: ['gpt-4.1'] };
    assert.deepEqual(await client.testConnection(legacy, 'gpt-4.1'), { ok: true, message: 'ok' });
    const config = JSON.parse(buildOpenCodeConfig(legacy, 'gpt-4.1', 'readOnly', undefined, root, false).configJson);
    assert.equal(config.provider.openai.npm, '@ai-sdk/openai');
    assert.equal(config.provider.openai.options.baseURL, 'https://api.openai.com/v1');

    hostRequest = async () => ({ status: 401, headers: {}, text: 'Incorrect API key' });
    await assert.rejects(client.listModels(provider), /401.*Incorrect API key/);
  } finally { hostRequest = previous; globalThis.fetch = originalFetch; }
});
