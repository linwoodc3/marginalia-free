import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fontFiles, personalOnlyAsset } from '../scripts/font-editions.mjs';

// Free and Pro releases never carry the personal fonts or the personal suite.
test('every personal font is personal-only; no free or Pro font is', () => {
  for (const file of fontFiles('personal')) assert.ok(personalOnlyAsset(file), file);
  for (const edition of ['free', 'pro']) for (const file of fontFiles(edition)) assert.equal(personalOnlyAsset(file), false, file);
});

test('every font file in assets that is not an open font is personal-only', async () => {
  const files = (await readdir('assets/fonts', { recursive: true })).map((f) => `assets/fonts/${f.split(path.sep).join('/')}`).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f));
  const open = /^assets\/fonts\/(open|robotoslab)\//;
  assert.deepEqual(files.filter((f) => !open.test(f) && !personalOnlyAsset(f)), [], 'a new font needs a license decision: put it in open/ or mark it personal-only');
});

test('the release packager follows the edition it packages', async () => {
  const source = await readFile('scripts/package-handoff.mjs', 'utf8');
  assert.match(source, /bundleKnowledgeWork\(\{ edition \}\)/, 'never the default (personal) suite');
  assert.match(source, /personalOnlyAsset\(relative\)/);
  assert.match(source, /schema: 1, edition,/);
});

test('a per-OS plugin ZIP refuses Python or video renderer pieces built for another OS', async () => {
  const { releasePlatformProblems } = await import('../scripts/release-platform.mjs');
  const linux = ['@esbuild/linux-x64', '@remotion/compositor-linux-x64-gnu', '@remotion/compositor-linux-x64-musl', '@rspack/binding-linux-x64-gnu', '@remotion/bundler'];
  assert.deepEqual(releasePlatformProblems('linux-x64', { pythonPlatform: 'linux-x64', nativePackages: linux }), []);
  // The Dec 15 win32 ZIP: Mac Python and Mac renderer under a Windows name.
  const mac = ['@esbuild/darwin-x64', '@remotion/compositor-darwin-x64', '@rspack/binding-darwin-x64'];
  assert.equal(releasePlatformProblems('win32-x64', { pythonPlatform: 'darwin-x64', nativePackages: mac }).length, 3);
  assert.equal(releasePlatformProblems('win32-x64', { pythonPlatform: null, nativePackages: ['@remotion/compositor-win32-x64-msvc'] }).length, 1);
  const source = await readFile('scripts/package-handoff.mjs', 'utf8');
  assert.match(source, /releasePlatformProblems\(target,/, 'the packager must run the platform check');
});

// main.js holds no edition word (src/license/gate.ts folds it away so a Free build cannot be edited
// into Pro), so the packager must not look for one: it checks the build record and main.js's hash.
test('the packager checks the build record, not an edition word inside main.js', async () => {
  const packager = await readFile('scripts/package-handoff.mjs', 'utf8');
  const build = await readFile('esbuild.config.mjs', 'utf8');
  assert.doesNotMatch(packager, /built\.includes\(`="\$\{edition\}"`\)/, 'main.js has no edition word to find');
  assert.match(packager, /record\.edition !== edition \|\| record\.mainSha256 !== mainHash/);
  assert.match(build, /writeFileSync\(path\.join\(__dirname, BUILD_RECORD\), JSON\.stringify\(\{ edition, mainSha256/);
  const gitignore = await readFile('.gitignore', 'utf8');
  assert.match(gitignore, /^\/\.marginalia-build\.json$/m);
});
