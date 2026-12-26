import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// generate_image: one picture from a prompt, saved in the vault, with the
// key kept out of everything the agent sees.
const dir = await mkdtemp(path.join(os.tmpdir(), 'image-gen-'));
await esbuild.build({ entryPoints: ['src/agent/imageGeneration.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'image.cjs') });
const I = createRequire(import.meta.url)(path.join(dir, 'image.cjs'));
await esbuild.build({ entryPoints: ['src/agent/openCodeBridge.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'bridge.cjs'), external: ['obsidian'], loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.md': 'text', '.json': 'json' } });
const B = createRequire(import.meta.url)(path.join(dir, 'bridge.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const config = { baseUrl: 'https://images.example/v1/', apiKey: 'sk-secret-key', model: 'gpt-image-1', size: '1024x1024' };
const ctx = (vault, extra = {}) => ({
  workspaceRoot: vault, readOnly: false, config,
  resolveWorkspacePath: (p) => { const t = path.resolve(vault, p); if (!t.startsWith(vault)) throw new Error('Outside the vault.'); return t; },
  ...extra,
});
const fakeFetch = (calls, reply) => async (url, init) => { calls.push({ url, init }); return reply(url, init); };
const ok = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body), arrayBuffer: async () => PNG });

test('saves the picture in the vault and returns a show line, never the key', async () => {
  const vault = await mkdtemp(path.join(dir, 'vault-'));
  const calls = [];
  const r = await I.generateImageTool({ prompt: 'A lighthouse at dawn, watercolor' }, ctx(vault, { fetchImpl: fakeFetch(calls, () => ok({ data: [{ b64_json: PNG.toString('base64'), revised_prompt: 'a lighthouse' }] })) }));
  assert.equal(r.isError, false);
  assert.equal(calls[0].url, 'https://images.example/v1/images/generations');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-secret-key');
  assert.deepEqual(JSON.parse(calls[0].init.body), { model: 'gpt-image-1', prompt: 'A lighthouse at dawn, watercolor', n: 1, size: '1024x1024' });
  const saved = r.payload.images[0].path;
  assert.match(saved, /^Marginalia\/Images\/a-lighthouse-at-dawn-watercolor-\d+\.png$/);
  assert.deepEqual(await readFile(path.join(vault, saved)), PNG);
  assert.equal(r.payload.show, `![[${saved}]]`);
  assert.doesNotMatch(JSON.stringify(r.payload), /sk-secret-key/);
});

test('downloads URL results, numbers variations and never overwrites', async () => {
  const vault = await mkdtemp(path.join(dir, 'vault-'));
  const reply = (url) => url.endsWith('/images/generations') ? ok({ data: [{ url: 'https://cdn.example/a.png' }, { url: 'https://cdn.example/b.png' }] }) : ok({});
  const one = await I.generateImageTool({ prompt: 'icons', count: 2, name: 'set', folder: 'Art' }, ctx(vault, { fetchImpl: fakeFetch([], reply) }));
  const two = await I.generateImageTool({ prompt: 'icons', count: 2, name: 'set', folder: 'Art' }, ctx(vault, { fetchImpl: fakeFetch([], reply) }));
  assert.deepEqual(one.payload.savedFiles, ['Art/set-1.png', 'Art/set-2.png']);
  assert.deepEqual(two.payload.savedFiles, ['Art/set-1-2.png', 'Art/set-2-2.png']);
  assert.equal((await readdir(path.join(vault, 'Art'))).length, 4);
});

test('refuses plainly: not set up, read only, outside the vault, service errors, not a picture', async () => {
  const vault = await mkdtemp(path.join(dir, 'vault-'));
  const none = await I.generateImageTool({ prompt: 'x' }, ctx(vault, { config: null }));
  assert.match(none.payload.error, /not set up/);
  const ro = await I.generateImageTool({ prompt: 'x' }, ctx(vault, { readOnly: true }));
  assert.match(ro.payload.error, /cannot do/);
  const outside = await I.generateImageTool({ prompt: 'x', folder: '../elsewhere' }, ctx(vault));
  assert.match(outside.payload.error, /Outside the vault/);
  const refused = await I.generateImageTool({ prompt: 'x' }, ctx(vault, { fetchImpl: async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'Your prompt was rejected' } }) }) }));
  assert.match(refused.payload.error, /HTTP 400\): Your prompt was rejected/);
  const notImage = await I.generateImageTool({ prompt: 'x' }, ctx(vault, { fetchImpl: async () => ok({ data: [{ b64_json: Buffer.from('hello').toString('base64') }] }) }));
  assert.match(notImage.payload.error, /not a picture/);
  const blocked = await I.generateImageTool({ prompt: 'x' }, ctx(vault, { refuseWrite: () => 'Protected.', fetchImpl: async () => ok({ data: [{ b64_json: PNG.toString('base64') }] }) }));
  assert.equal(blocked.payload.error, 'Protected.');
});

test('the config file is read only when complete; the env names a path, not the key', async () => {
  const file = path.join(dir, 'image-provider.json');
  await writeFile(file, JSON.stringify(config));
  assert.deepEqual(I.readImageConfig({ [I.IMAGE_CONFIG_ENV]: file }), config);
  await writeFile(file, JSON.stringify({ baseUrl: 'x' }));
  assert.equal(I.readImageConfig({ [I.IMAGE_CONFIG_ENV]: file }), null);
  assert.equal(I.readImageConfig({}), null);
});

test('access levels: denied in Read Only, asks in Ask First, allowed otherwise', () => {
  const decide = (profile) => B.permissionConfigFor(profile, '/v').marginalia_generate_image;
  assert.equal(decide('readOnly'), 'deny');
  assert.equal(decide('askFirst'), 'ask');
  assert.equal(decide('vault'), 'allow');
  assert.equal(decide('fullComputer'), 'allow');
});
