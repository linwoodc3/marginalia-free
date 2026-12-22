// 2026-12-18: the Free main.js carried `var x="free"`; editing that one word to "personal" unlocked
// every Pro and Team feature. Free and Pro builds must settle the edition at build time, and their
// tool servers must check the signed key instead of trusting a feature list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-bypass-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

async function bundle(edition, contents) {
  const outfile = path.join(dir, `${edition}-${Math.random().toString(36).slice(2)}.cjs`);
  await esbuild.build({ stdin: { contents, resolveDir: path.resolve('.'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile, minify: true, logLevel: 'error',
    define: { __MARGINALIA_EDITION__: JSON.stringify(edition) }, external: ['obsidian'] });
  return outfile;
}

test('a Free or Pro build has no edition word that turns on every feature', async () => {
  for (const edition of ['free', 'pro']) {
    const out = await bundle(edition, "export { isPersonalEdition, hasProFeature } from './src/license/gate';");
    const code = readFileSync(out, 'utf8');
    assert.doesNotMatch(code, /personal/, `${edition} build still names the personal edition`);
    assert.doesNotMatch(code, new RegExp(`"${edition}"`), `${edition} build still keeps its edition in a variable`);
    const gate = createRequire(import.meta.url)(out);
    assert.equal(gate.isPersonalEdition(), false);
    assert.equal(gate.hasProFeature('scheduled_jobs'), false, 'no key, no feature');
  }
  const personal = createRequire(import.meta.url)(await bundle('personal', "export { isPersonalEdition } from './src/license/gate';"));
  assert.equal(personal.isPersonalEdition(), true);
});

test('tool servers check the signed key: an edited feature list unlocks nothing', async () => {
  const out = await bundle('free', "export { featureFromSignedKey, featureFromEnv } from './src/license/license'; export { LICENSE_PUBLIC_KEYS } from './src/license/publicKeys';");
  const L = createRequire(import.meta.url)(out);
  const forged = { MARGINALIA_LICENSE_FEATURES: '*', MARGINALIA_LICENSE_KEY: '' };
  assert.equal(L.featureFromEnv('image_generation', forged), true, 'the plain list is what a patch could fake');
  assert.equal(L.featureFromSignedKey('image_generation', L.LICENSE_PUBLIC_KEYS, forged), false);
  assert.equal(L.featureFromSignedKey('image_generation', L.LICENSE_PUBLIC_KEYS, { MARGINALIA_LICENSE_KEY: 'MARGINALIA-1.e30.AAAA' }), false, 'an unsigned key is refused');
  const server = readFileSync('src/agent/analysisMcpServer.ts', 'utf8');
  assert.match(server, /RELEASE_BUILD \? featureFromSignedKey\(feature, LICENSE_PUBLIC_KEYS\) : featureFromEnv\(feature\)/);
  assert.doesNotMatch(server.replace(/function licensed[\s\S]*?\n\}/, ''), /featureFromEnv\(/, 'every tool-server gate goes through licensed()');
});

test('a real signed key still turns its features on in a tool server', async () => {
  const keys = path.resolve('../marginalia-releases/test-keys-2026-12-17');
  let pro = '';
  try { pro = readFileSync(path.join(keys, 'pro-key.txt'), 'utf8').trim(); } catch { /* no test key on this machine */ }
  if (!pro) return;
  const L = createRequire(import.meta.url)(await bundle('pro', "export { featureFromSignedKey } from './src/license/license'; export { LICENSE_PUBLIC_KEYS } from './src/license/publicKeys';"));
  assert.equal(L.featureFromSignedKey('image_generation', L.LICENSE_PUBLIC_KEYS, { MARGINALIA_LICENSE_KEY: pro }), true);
  assert.equal(L.featureFromSignedKey('year_notes', L.LICENSE_PUBLIC_KEYS, { MARGINALIA_LICENSE_KEY: pro }), false, 'a Pro key does not open Team features');
});
