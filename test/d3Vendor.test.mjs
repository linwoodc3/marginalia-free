import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { CANONICAL, COPIES } from '../scripts/sync-d3-vendor.mjs';

// One d3 for everything: the .js.txt the build embeds is canonical, every
// vendored .js copy matches it byte for byte, and any page handed to a
// person can be made a single self-contained file (no vendor/ folder, no CDN).
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-d3-'));
const bundle = path.join(dir, 'standalone.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/standaloneHtml.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const { makeStandaloneHtml } = createRequire(import.meta.url)(bundle);
const docTools = path.join(dir, 'doc-tools.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
test.after(() => rm(dir, { recursive: true, force: true }));

test('every vendored d3 copy is byte-identical to the canonical .js.txt (run scripts/sync-d3-vendor.mjs to fix)', async () => {
  const canonical = await readFile(path.resolve(CANONICAL));
  assert.match(canonical.subarray(0, 60).toString(), /d3js\.org v7\.9\.0/);
  for (const copy of COPIES) assert.ok((await readFile(path.resolve(copy))).equals(canonical), `${copy} differs from ${CANONICAL}`);
});

test('a page loading d3 from vendor/, the .js.txt or a CDN becomes one file with one inline d3', () => {
  const d3 = '/* d3 */ var d3 = {}; // </script> inside';
  for (const tag of ['<script src="vendor/d3.v7.min.js"></script>', '<script src="../assets/vendor/d3.v7.min.js.txt"></script>', '<script src="https://d3js.org/d3.v7.min.js"></script>', "<script src='https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js'></script>", '<script defer src="https://unpkg.com/d3@7"></script>']) {
    const r = makeStandaloneHtml(`<html><head>${tag}${tag}</head><body><svg></svg></body></html>`, d3);
    assert.equal(r.inlinedD3, 2, tag);
    assert.equal((r.html.match(/data-marginalia-d3/g) ?? []).length, 1, 'one copy, not two');
    assert.doesNotMatch(r.html, /src=/, tag);
    assert.match(r.html, /<\\\/script> inside/, 'a closing tag inside d3 cannot end the script early');
    assert.deepEqual(r.external, []);
  }
});

test('anything else still loading from outside is listed, not hidden', () => {
  const r = makeStandaloneHtml('<link rel="stylesheet" href="https://fonts.example/x.css"><script src="chart.js"></script><img src="data:image/png;base64,AA"><style>@import url("https://x.example/y.css");</style><a href="https://example.org">ok</a>', '');
  assert.deepEqual(r.external.sort(), ['chart.js', 'https://fonts.example/x.css', 'https://x.example/y.css']);
});

test('doc-tools html-standalone writes a new self-contained file and never overwrites the original', async () => {
  const page = path.join(dir, 'chart.html');
  const original = '<!doctype html><script src="vendor/d3.v7.min.js"></script><div id="c"></div><script>d3.select("#c").text("ok")</script>';
  await writeFile(page, original);
  const args = path.join(dir, 'args.json');
  await writeFile(args, JSON.stringify({ inputPath: page }));
  const result = JSON.parse(execFileSync('node', [docTools, 'html-standalone', args], { encoding: 'utf8' }).trim().split('\n').at(-1));
  assert.equal(result.outputPath, path.join(dir, 'chart (standalone).html'));
  assert.equal(result.inlinedD3, 1);
  assert.equal(result.standalone, true);
  assert.equal(await readFile(page, 'utf8'), original, 'the original is untouched');
  const out = await readFile(result.outputPath, 'utf8');
  assert.match(out, /d3js\.org v7\.9\.0/);
  assert.doesNotMatch(out, /src="vendor/);
});
