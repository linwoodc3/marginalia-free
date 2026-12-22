import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import esbuild from 'esbuild';
const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-composer-'));
await esbuild.build({ entryPoints: ['src/services/composerText.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'composer.cjs') });
const { insertComposerBlock, composerEnterSends } = createRequire(import.meta.url)(path.join(dir, 'composer.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('code retains indentation, Unicode, quotes and nested fences', () => {
  const source = '  const x = "界";\n\t// ``` inside copied code\n  ';
  const result = insertComposerBlock(source, 0, source.length, 'code');
  assert.equal(result.text, '````\n' + source + '\n````');
});
test('inserts quotes around only selected material and preserves surrounding request', () => {
  const source = 'Review this:quoted\nsecond line please';
  const result = insertComposerBlock(source, 12, 30, 'quote');
  assert.equal(result.text, 'Review this:\n\n> quoted\n> second line\n\n please');
});
test('previous chat is labeled reference, and empty insertion selects a replaceable placeholder', () => {
  const result = insertComposerBlock('', 0, 0, 'conversation');
  assert.match(result.text, /^Previous conversation \(reference\):\n```text\n/);
  assert.equal(result.text.slice(result.start, result.end), 'Paste the previous conversation here');
});
test('large code pastes remain complete without spreading large match arrays', () => {
  const text = '  x=`value`;\n'.repeat(100_000);
  const result = insertComposerBlock(text, 0, text.length, 'code');
  assert.equal(result.text.slice(4, -4), text);
});
test('multiline and large messages use Enter for a newline; Command/Ctrl+Enter sends', () => {
  assert(composerEnterSends('short message', false, false));
  for (const text of ['quote\ncontinued', 'x'.repeat(100_000)]) {
    assert.equal(composerEnterSends(text, false, false), false);
    assert.equal(composerEnterSends(text, false, true), true);
  }
  assert.equal(composerEnterSends('short message', true, false), false);
});
