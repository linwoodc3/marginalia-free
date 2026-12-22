import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-html-export-'));
const bundle = path.join(dir, 'export.cjs');
buildSync({ entryPoints: ['src/services/htmlExportCopy.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { writeOnce } = createRequire(import.meta.url)(bundle);
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('HTML export reuses matching content but preserves an externally edited file', async () => {
  const html = '<h1>Current</h1><footer>Today</footer>';
  const first = await writeOnce(dir, 'report', html);
  assert.equal(await writeOnce(dir, 'report', html.replace('Today', 'Tomorrow')), first);
  writeFileSync(first, '<h1>Changed elsewhere</h1>');
  const second = await writeOnce(dir, 'report', html);
  assert.notEqual(second, first);
  assert.equal(readFileSync(first, 'utf8'), '<h1>Changed elsewhere</h1>');
  assert.equal(readFileSync(second, 'utf8'), html);
  assert.equal(await writeOnce(dir, 'report', html), second);
});
