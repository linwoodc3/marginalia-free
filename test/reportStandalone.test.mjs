import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Report pages must work on their own (moved, emailed, opened offline), so
// anything they point to beside them is embedded when the page is saved.
const bundlePath = path.resolve('.reportStandalone.test.cjs');
await esbuild.build({
  entryPoints: [path.resolve('src/agent/fileAnalysisTools.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  outfile: bundlePath,
});
const require = createRequire(import.meta.url);
const { inlineLocalFiles } = require(bundlePath);

const root = await mkdtemp(path.join(tmpdir(), 'marginalia-standalone-'));
test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(root, { recursive: true, force: true });
});

test('images and downloads beside a report are embedded; nothing outside its folder is', async () => {
  const dir = path.join(root, 'deck-images');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'page 1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await writeFile(path.join(dir, 'table.csv'), 'a,b\n1,2\n');
  await writeFile(path.join(root, 'secret.txt'), 'outside');
  const html = [
    '<img src="page%201.png" alt="Page 1">',
    '<a href="table.csv">Open the CSV</a>',
    '<a href="../secret.txt">escape</a>',
    '<a href="missing.csv">gone</a>',
    '<a href="https://example.com/x.csv">web</a>',
    '<a href="#top">top</a>',
  ].join('\n');
  const out = await inlineLocalFiles(html, dir);
  assert.match(out, /<img src="data:image\/png;base64,iVBORw==" alt="Page 1">/);
  assert.match(out, /<a href="data:text\/csv;base64,[^"]+" download="table.csv">Open the CSV<\/a>/);
  assert.match(out, /href="\.\.\/secret\.txt"/, 'files outside the report folder are never read in');
  assert.match(out, /href="missing\.csv"/, 'a missing file is left as it was');
  assert.match(out, /href="https:\/\/example\.com\/x\.csv"/);
  assert.match(out, /href="#top"/);
});
