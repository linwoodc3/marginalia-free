import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/services/pathIdentity.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const source = result.outputFiles[0].text;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { isPathInside } = await import(moduleUrl);

test('Windows path membership ignores drive and folder casing', () => {
  assert.equal(isPathInside('C:\\Users\\Linwood\\Vault', 'c:\\users\\linwood\\vault\\Docs\\Brief.docx', 'win32'), true);
});

test('Windows path membership rejects sibling prefix and traversal', () => {
  assert.equal(isPathInside('C:\\Vault', 'C:\\Vault-old\\Brief.docx', 'win32'), false);
  assert.equal(isPathInside('C:\\Vault', 'C:\\Vault\\..\\Outside\\Brief.docx', 'win32'), false);
});

test('POSIX path membership remains case-sensitive', () => {
  assert.equal(isPathInside('/Users/me/Vault', '/Users/me/Vault/Brief.docx', 'darwin'), true);
  assert.equal(isPathInside('/Users/me/Vault', '/Users/me/vault/Brief.docx', 'darwin'), false);
});
