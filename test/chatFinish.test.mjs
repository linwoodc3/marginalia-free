import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// When a reply finishes, the chat reads it through the fence readers and then saves it. In the Free build the
// movie reader is an empty stand-in that returns [] instead of {stripped, paths}; reading `.stripped` from that
// threw, so every Free reply left the cursor blinking and was never saved. These tests run the reader the chat
// uses against that stand-in and against the real module, and check the chat does not bypass it.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-chat-'));
test.after(() => rm(root, { recursive: true, force: true }));

async function load(movieModule) {
  const outfile = path.join(root, `bundle-${Math.random().toString(36).slice(2)}.cjs`);
  const standIn = { name: 'stand-in', setup(build) {
    if (!movieModule) return;
    build.onResolve({ filter: /\/moviePreview$/ }, () => ({ path: 'stand-in', namespace: 'stand-in' }));
    build.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({ contents: movieModule, loader: 'js' }));
  } };
  await esbuild.build({ entryPoints: [path.resolve('src/services/movieFences.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, plugins: [standIn], logLevel: 'silent' });
  return createRequire(import.meta.url)(outfile);
}

const reply = 'The silt report is due Friday 6 March.\n\nSee the table below.';

test('the Free stand-in (returns an empty list) leaves the reply as it is and finds no movies', async () => {
  const { extractMovieFences } = await load('exports.extractMovieFences = () => []; exports.isMovieHtml = () => false;');
  assert.deepEqual(extractMovieFences(reply), { stripped: reply, paths: [] });
});

test('a reader that returns nothing, or the wrong shape, is also read as no movies', async () => {
  for (const body of ['() => undefined', '() => null', '() => ({})', '() => ({ stripped: 5, paths: "x" })']) {
    const { extractMovieFences } = await load(`exports.extractMovieFences = ${body}; exports.isMovieHtml = () => false;`);
    assert.deepEqual(extractMovieFences(reply), { stripped: reply, paths: [] }, body);
  }
});

test('whatever module is in this checkout (real or stand-in), a reply with no movie passes through', async () => {
  const { extractMovieFences } = await load();
  assert.deepEqual(extractMovieFences(reply), { stripped: reply, paths: [] });
});

test('the chat view reads movies only through the guarded reader', () => {
  const view = readFileSync('src/view.ts', 'utf8');
  assert.match(view, /import \{ extractMovieFences \} from '\.\/services\/movieFences'/);
  assert.doesNotMatch(view, /extractMovieFences[^;\n]*from '\.\/services\/moviePreview'/);
});
