// First-run setup for people who pay for no AI plan or run AI on their own computer:
// a free Gemini key or a local model connects in one step, with nothing to install.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const out = path.join(await mkdtemp(path.join(tmpdir(), 'marginalia-quick-')), 'quick.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/quickConnect.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const quick = createRequire(import.meta.url)(out);

test('the free Gemini model chosen first is a current flash model, not lite, image, audio or preview', () => {
  const ids = ['gemini-1.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-flash-image-preview', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro', 'gemini-3.1-flash-preview'];
  assert.equal(quick.preferredFreeGeminiModel(ids), 'gemini-2.5-flash');
  assert.equal(quick.preferredFreeGeminiModel(['gemini-3.1-flash-preview', 'gemini-2.5-pro']), 'gemini-3.1-flash-preview');
  assert.equal(quick.preferredFreeGeminiModel(['some-model']), 'some-model');
});

test('local servers are found with their chat models; ports with nothing listening are skipped', async () => {
  const replies = {
    'http://localhost:11434/api/tags': { models: [{ name: 'llama3.2:latest' }, { name: 'qwen3:8b' }] },
    'http://localhost:1234/v1/models': { data: [{ id: 'mistral-7b-instruct' }, { id: 'text-embedding-nomic' }] },
  };
  const fetchFn = async (url) => { if (!replies[url]) throw new Error('ECONNREFUSED'); return { ok: true, json: async () => replies[url] }; };
  const found = await quick.findLocalServers(fetchFn);
  assert.deepEqual(found, [
    { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', models: ['llama3.2:latest', 'qwen3:8b'] },
    { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', models: ['mistral-7b-instruct'] },
  ]);
});

test('quick connect saves one provider, picks a model that answers, and reuses it on a second run', async () => {
  const providers = [];
  const saved = [];
  const host = {
    providers,
    listModels: async () => ({ ids: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro'], contexts: { 'gemini-2.5-flash': 1048576 } }),
    testModel: async (_p, model) => ({ ok: model === 'gemini-2.5-flash', message: model === 'gemini-2.5-flash' ? 'ok' : 'quota' }),
    save: async (provider, model) => { saved.push([provider.id, model]); },
  };
  const first = await quick.quickConnect(host, { displayName: 'Google Gemini', baseUrl: quick.GEMINI_FREE.baseUrl, apiKey: ' key-1 ', apiType: 'google-generative-ai' });
  assert.equal(first.model, 'gemini-2.5-flash');
  assert.equal(providers.length, 1);
  assert.equal(providers[0].apiKey, 'key-1');
  const second = await quick.quickConnect(host, { displayName: 'Google Gemini', baseUrl: `${quick.GEMINI_FREE.baseUrl}/`, apiKey: 'key-2', apiType: 'google-generative-ai' });
  assert.equal(providers.length, 1, 'same address: updated, not duplicated');
  assert.equal(second.provider.apiKey, 'key-2');
  assert.equal(saved.length, 2);
  await assert.rejects(quick.quickConnect({ ...host, providers: [], testModel: async () => ({ ok: false, message: 'API key not valid' }) }, { displayName: 'G', baseUrl: 'https://x.example', apiKey: 'bad', apiType: 'google-generative-ai' }), /API key not valid/);
});

test('setup: "I don\'t pay for AI" connects a pasted free key; "AI runs on this computer" uses a found model', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); }
  catch { return t.skip('Playwright unavailable'); }
  const source = await readFile('src/services/setupQuestion.ts', 'utf8');
  const section = source.slice(source.indexOf('const CHOICES:')).replace('export function renderSetupQuestion', 'function renderSetupQuestion');
  const { code } = await esbuild.transform(`${section}\nreturn renderSetupQuestion;`, { loader: 'ts' });
  const { installHost } = createRequire(import.meta.url)('../scripts/qa/obsidian-host.cjs');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.evaluate(installHost);
    const result = await page.evaluate(async ({ sourceCode, gemini }) => {
      const names = { optFree: "I don't pay for AI", optLocal: 'AI runs on this computer', getFreeKey: 'Get a free key', pasteKey: 'Paste your key', connectNow: 'Connect', connectingNow: 'Connecting', readyModel: 'Ready: {runtime}', connectFailedNow: 'Failed: {runtime}', useEngine: 'Use {runtime}', localLooking: 'Looking', localNone: 'None found', getOllama: 'Get Ollama', checkAgain: 'Check again' };
      const tr = (_l, key, value) => (names[key] || key).replace('{runtime}', value || '');
      const render = new Function('process', 'FULL_ENGINES', 'engineDownloadUrl', 'isReady', 'accountName', 'browserSignIn', 'journeyCopy', 'installRuntime', 'isPersonalEdition', 'i18nT', 'GEMINI_FREE', 'OLLAMA_DOWNLOAD_URL', sourceCode)(
        { platform: 'win32' }, [], () => '', () => false, () => '', async () => false, tr, async () => {}, () => false, (text, ...values) => text.replace(/\{(\d+)\}/g, (_, i) => values[i] ?? ''), gemini, 'https://ollama.com/download');
      const click = (root, text) => [...root.querySelectorAll('button')].find((b) => b.textContent === text).click();
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const connects = []; const opened = []; let ready = 0;
      const hooks = { locale: 'en', statuses: async () => [], openUrl: (u) => opened.push(u), openSettings: () => {}, use: async () => {}, onReady: () => { ready++; }, pollMs: 20,
        connect: async (input) => { connects.push(input); return input.model || 'gemini-2.5-flash'; },
        findLocal: async () => [{ name: 'Ollama', baseUrl: 'http://localhost:11434/v1', models: ['llama3.2:latest'] }] };

      const a = document.createElement('div'); document.body.replaceChildren(a);
      const one = render(a, hooks);
      click(a, "I don't pay for AI");
      click(a, 'Get a free key');
      a.querySelector('input[type="password"]').value = 'free-key';
      click(a, 'Connect');
      await wait(30);
      const freeStatus = a.querySelector('.marginalia-setup-question-status').textContent;
      one.dispose();

      const b = document.createElement('div'); document.body.replaceChildren(b);
      const two = render(b, hooks);
      click(b, 'AI runs on this computer');
      await wait(30);
      click(b, 'Use llama3.2:latest · Ollama');
      await wait(30);
      const localStatus = b.querySelector('.marginalia-setup-question-status').textContent;
      two.dispose();
      return { connects, opened, freeStatus, localStatus, ready };
    }, { sourceCode: code, gemini: quick.GEMINI_FREE });
    assert.deepEqual(result.opened, ['https://aistudio.google.com/apikey']);
    assert.deepEqual(result.connects[0], { displayName: 'Google Gemini', baseUrl: quick.GEMINI_FREE.baseUrl, apiKey: 'free-key', apiType: 'google-generative-ai' });
    assert.equal(result.freeStatus, 'Ready: gemini-2.5-flash');
    assert.deepEqual(result.connects[1], { displayName: 'Ollama', baseUrl: 'http://localhost:11434/v1', apiKey: 'local', apiType: 'openai-completions', model: 'llama3.2:latest' });
    assert.equal(result.localStatus, 'Ready: llama3.2:latest');
    assert.equal(result.ready, 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
