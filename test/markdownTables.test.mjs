import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.markdownTables.test.cjs');
await esbuild.build({
  entryPoints: [path.resolve('src/services/markdownTables.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: bundlePath,
});
const require = createRequire(import.meta.url);
const { extractMarkdownTables } = require(bundlePath);
test.after(async () => rm(bundlePath, { force: true }));

test('extracts multiple valid Markdown tables and preserves escaped pipes', () => {
  const markdown = [
    'Summary text.',
    '| Name | Value |',
    '| --- | ---: |',
    '| Alpha | 12 |',
    '| A \\| B | 13 |',
    '',
    '| Region | Change |',
    '|:---|:---:|',
    '| East | +4% |',
  ].join('\n');
  assert.deepEqual(extractMarkdownTables(markdown), [
    [['Name', 'Value'], ['Alpha', '12'], ['A | B', '13']],
    [['Region', 'Change'], ['East', '+4%']],
  ]);
});

test('does not treat prose with pipes or malformed rows as a table', () => {
  assert.deepEqual(extractMarkdownTables('Use A | B here.\nThis | is prose.'), []);
  assert.deepEqual(extractMarkdownTables('| A | B |\n| -- | --- |\n| 1 | 2 |'), []);
});
