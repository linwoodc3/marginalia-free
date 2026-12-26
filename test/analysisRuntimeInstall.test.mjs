import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { FREE_SOURCE, PAID_SKIP } from './helpers/edition.mjs';

// Pro and Team are three files, so they carry the Python installer inside main.js and run it from Settings.
// Free carries none of it. These tests run the packed installer for real (a dry run: nothing is downloaded)
// and check that Free stays clear of it.
const base = path.resolve('skills/marginalia-obsidian-sync');
const payload = {};
if (existsSync(path.join(base, 'scripts/runtimes.mjs'))) {
  payload['scripts/runtimes.mjs'] = readFileSync(path.join(base, 'scripts/runtimes.mjs'), 'utf8');
  for (const name of readdirSync(path.join(base, 'runtimes'))) payload[`runtimes/${name}`] = readFileSync(path.join(base, 'runtimes', name), 'utf8');
}
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-rt-'));
test.after(() => rm(dir, { recursive: true, force: true }));

async function load(define) {
  const outfile = path.join(dir, `bundle-${Math.random().toString(36).slice(2)}.cjs`);
  const stubs = { name: 'obsidian-free', setup(b) { b.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = {};', loader: 'js' })); } };
  await esbuild.build({ entryPoints: [path.resolve('src/services/analysisRuntimeInstall.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, define, plugins: [stubs], logLevel: 'silent' });
  return createRequire(import.meta.url)(outfile);
}

test('the packed installer runs from a temporary folder, as a dry run, and cleans up', { skip: PAID_SKIP }, async () => {
  assert.ok(payload['scripts/runtimes.mjs'] && Object.keys(payload).some((k) => k.endsWith('python-linux-64.lock.txt')), 'installer sources are missing');
  const m = await load({ __MARGINALIA_RUNTIME_INSTALLER__: JSON.stringify(JSON.stringify(payload)) });
  assert.equal(m.analysisRuntimeInstallerIncluded(), true);
  const plugin = path.join(dir, 'plugin');
  await mkdir(plugin, { recursive: true });
  const lines = [];
  await m.installAnalysisRuntime(plugin, (line) => lines.push(line), { python: true }, ['--dry-run']);
  assert.ok(lines.length > 0, 'the installer printed nothing');
  assert.ok(lines.some((l) => /python|micromamba|dry/i.test(l)), lines.join('\n'));
  assert.deepEqual(readdirSync(tmpdir()).filter((n) => n.startsWith('marginalia-runtime-')), [], 'the temporary folder was left behind');
});

test('a build without the installer says so and runs nothing (the Free build)', { skip: PAID_SKIP }, async () => {
  const m = await load({ __MARGINALIA_RUNTIME_INSTALLER__: '""' });
  assert.equal(m.analysisRuntimeInstallerIncluded(), false);
  await assert.rejects(() => m.installAnalysisRuntime(path.join(dir, 'p2'), () => {}), /does not include the Python installer/);
});

test('Free is built without the installer, and the button needs the Pro or Team license', { skip: PAID_SKIP }, async () => {
  const config = readFileSync('esbuild.config.mjs', 'utf8');
  assert.match(config, /if \(edition === 'free'\) return '';/);
  assert.match(readFileSync('scripts/paid-modules.mjs', 'utf8'), /'services\/analysisRuntimeInstall\.ts': \{\}/);
  assert.match(readFileSync('src/settings.ts', 'utf8'), /hasProFeature\('python_full'\) && analysisRuntimeInstallerIncluded\(\)/);
});

test('the Free source carries no installer script and no package lists', { skip: !FREE_SOURCE }, () => {
  assert.equal(existsSync(path.join(base, 'scripts/runtimes.mjs')), false);
  assert.equal(existsSync(path.join(base, 'runtimes')), false);
});
