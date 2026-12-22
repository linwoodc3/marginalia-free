import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { buildPayload, PAYLOAD_FILES, PAYLOAD_DIRS } from '../scripts/self-contained-payload.mjs';

// A store install gets only main.js, manifest.json and styles.css. Free and Pro
// builds pack everything else into main.js; the plugin unpacks it on first start.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-self-contained-'));
test.after(() => rm(root, { recursive: true, force: true }));

async function fakePluginFolder(dir, extra = {}) {
  for (const file of PAYLOAD_FILES) { await mkdir(path.dirname(path.join(dir, file)), { recursive: true }); await writeFile(path.join(dir, file), `contents of ${file}`); }
  for (const folder of PAYLOAD_DIRS) { await mkdir(path.join(dir, folder, 'nested'), { recursive: true }); await writeFile(path.join(dir, folder, 'nested', 'a.txt'), `${folder} a`); }
  await writeFile(path.join(dir, 'sql-wasm.wasm'), Buffer.from([0, 97, 115, 109, 1, 0, 0, 0, 255]));
  for (const [file, text] of Object.entries(extra)) { await mkdir(path.dirname(path.join(dir, file)), { recursive: true }); await writeFile(path.join(dir, file), text); }
}

async function unpackerWith(payload, name) {
  const out = path.join(root, `${name}.cjs`);
  await esbuild.build({
    entryPoints: [path.resolve('src/selfContained.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent',
    plugins: [{ name: 'payload', setup(b) {
      b.onResolve({ filter: /^marginalia-payload$/ }, (a) => ({ path: a.path, namespace: 'p' }));
      b.onLoad({ filter: /.*/, namespace: 'p' }, () => ({ contents: `export const PAYLOAD=${JSON.stringify(payload.data)};export const PAYLOAD_ID=${JSON.stringify(payload.id)};`, loader: 'js' }));
    } }],
  });
  return createRequire(import.meta.url)(out);
}

test('a three-file install unpacks every bundled file, byte for byte, once', async () => {
  const source = path.join(root, 'source');
  await fakePluginFolder(source);
  const payload = buildPayload(source);
  assert.ok(payload.data.length > 0 && payload.id.length === 32);
  const { unpackSelfContained, hasPayload } = await unpackerWith(payload, 'v1');
  assert.equal(hasPayload(), true);

  const installed = path.join(root, 'installed');
  await mkdir(installed);
  const first = await unpackSelfContained(installed);
  assert.equal(first.unpacked, true);
  assert.equal(first.files, payload.files);
  for (const file of [...PAYLOAD_FILES, ...PAYLOAD_DIRS.map((d) => `${d}/nested/a.txt`)]) {
    assert.deepEqual(await readFile(path.join(installed, file)), await readFile(path.join(source, file)), file);
  }

  // Later starts do nothing; a removed file is restored.
  assert.equal((await unpackSelfContained(installed)).unpacked, false);
  await rm(path.join(installed, 'doc-tools.cjs'));
  assert.equal((await unpackSelfContained(installed)).unpacked, true);
  await access(path.join(installed, 'doc-tools.cjs'));
});

test('an update replaces changed files and removes ones it no longer ships', async () => {
  const v1 = path.join(root, 'v1'); const v2 = path.join(root, 'v2');
  await fakePluginFolder(v1, { 'skills/old-skill/SKILL.md': 'old' });
  await fakePluginFolder(v2, { 'skills/new-skill/SKILL.md': 'new' });
  await writeFile(path.join(v2, 'doc-tools.cjs'), 'doc-tools version 2');
  const installed = path.join(root, 'updated');
  await mkdir(installed);
  await (await unpackerWith(buildPayload(v1), 'u1')).unpackSelfContained(installed);
  await access(path.join(installed, 'skills/old-skill/SKILL.md'));
  // The person's own file in the plugin folder is never touched.
  await writeFile(path.join(installed, 'data.json'), '{"mine":true}');
  await (await unpackerWith(buildPayload(v2), 'u2')).unpackSelfContained(installed);
  assert.equal(await readFile(path.join(installed, 'doc-tools.cjs'), 'utf8'), 'doc-tools version 2');
  await access(path.join(installed, 'skills/new-skill/SKILL.md'));
  await assert.rejects(stat(path.join(installed, 'skills/old-skill/SKILL.md')));
  assert.equal(await readFile(path.join(installed, 'data.json'), 'utf8'), '{"mine":true}');
});

test('a personal build carries no payload and does nothing', async () => {
  const { unpackSelfContained, hasPayload } = await unpackerWith({ data: '', id: '' }, 'empty');
  assert.equal(hasPayload(), false);
  const dir = path.join(root, 'personal');
  await mkdir(dir);
  assert.deepEqual(await unpackSelfContained(dir), { unpacked: false, files: 0 });
});
