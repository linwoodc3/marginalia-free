import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/build-standalone-python.mjs');

test('cross-platform Python build requires an explicit output path', () => {
  const foreign = process.platform === 'win32' ? 'darwin-x64' : 'win32-x64';
  const result = spawnSync(process.execPath, [script, '--platform', foreign], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /requires --out DIR/);
});
