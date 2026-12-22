import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';
const outfile = path.resolve('.pluginCommands.test.cjs');
await esbuild.build({ entryPoints: ['src/services/pluginCommands.ts'], bundle: true, platform: 'node', format: 'cjs', outfile });
const { expandPluginPromptCommand } = createRequire(import.meta.url)(outfile);
test.after(() => rm(outfile, { force: true }));

test('namespaced plugin commands substitute quoted arguments as literal prompt text', () => {
  const commands = [{ name: 'review:check', description: '', body: 'All: $ARGUMENTS\nFirst: $1\nSecond: $ARGUMENTS[1]\nMissing: $3' }];
  const expanded = expandPluginPromptCommand('/review:check "a claim" "$& $(touch never)"', commands);
  assert.match(expanded, /First: a claim/);
  assert.ok(expanded.includes('Second: $& $(touch never)'));
  assert.ok(expanded.includes('Missing: \n'));
  assert.ok(expandPluginPromptCommand('/review:check "literal $2" other', commands).includes('First: literal $2'));
  assert.equal(expandPluginPromptCommand('/other:check value', commands), null);
  assert.equal(expandPluginPromptCommand('ordinary message', commands), null);
  assert.throws(() => expandPluginPromptCommand('/review:check "unclosed', commands), /Close the quote/);
});
