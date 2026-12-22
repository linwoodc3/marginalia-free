import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.attachments.test.cjs');
await esbuild.build({
  entryPoints: [path.resolve('src/agent/attachments.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  alias: { electron: path.resolve('test/fixtures/electron-stub.cjs') },
  outfile: bundlePath,
});
const require = createRequire(import.meta.url);
const { resolveFileAttachment, isInsideVault } = require(bundlePath);

const root = await mkdtemp(path.join(tmpdir(), 'marginalia-attach-'));
const vault = path.join(root, 'vault');
const outside = path.join(root, 'outside');
const staging = path.join(vault, '.obsidian', 'plugins', 'marginalia', 'agent-sessions', 'attachments');
await mkdir(vault, { recursive: true });
await mkdir(outside, { recursive: true });

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(root, { recursive: true, force: true });
});

function fileAt(testPath, name) {
  return { name, type: '', testPath, arrayBuffer: async () => new ArrayBuffer(0) };
}

test('a file from outside the vault is copied into the staging dir, and the original is untouched', async () => {
  const original = path.join(outside, 'launch logs.xlsx');
  await writeFile(original, 'workbook-bytes');
  const attachment = await resolveFileAttachment(fileAt(original, 'launch logs.xlsx'), staging, vault);
  assert.equal(attachment.sourcePath, original);
  assert.equal(attachment.temporary, true, 'the copy is cleaned up with the conversation');
  assert.ok(await isInsideVault(attachment.absolutePath, vault), 'the analysis tools can read the copy');
  assert.equal(path.dirname(attachment.absolutePath), staging);
  assert.equal(await readFile(attachment.absolutePath, 'utf8'), 'workbook-bytes');
  assert.equal(await readFile(original, 'utf8'), 'workbook-bytes');
});

test('a file already inside the vault is used in place, never copied or marked temporary', async () => {
  const inVault = path.join(vault, 'notes.xlsx');
  await writeFile(inVault, 'x');
  const attachment = await resolveFileAttachment(fileAt(inVault, 'notes.xlsx'), staging, vault);
  assert.equal(attachment.absolutePath, inVault);
  assert.equal(attachment.temporary, false);
  assert.equal(attachment.sourcePath, undefined);
});

test('a vault reached through a symlink still counts as inside', async () => {
  const linkedVault = path.join(root, 'vault-link');
  await symlink(vault, linkedVault);
  assert.equal(await isInsideVault(path.join(vault, 'a.csv'), linkedVault), true);
  assert.equal(await isInsideVault(path.join(outside, 'a.csv'), linkedVault), false);
  assert.equal(await isInsideVault(path.join(root, 'vault-other', 'a.csv'), vault), false, 'a sibling with a shared prefix is outside');
});

test('a private file cannot be attached, including through a link', async () => {
  const privateDir = path.join(outside, 'private');
  await mkdir(privateDir, { recursive: true });
  const secret = path.join(privateDir, 'notes.txt');
  const alias = path.join(outside, 'notes-link.txt');
  await writeFile(secret, 'secret');
  await symlink(secret, alias);
  await assert.rejects(resolveFileAttachment(fileAt(secret, 'notes.txt'), staging, vault, [privateDir]), /private/i);
  await assert.rejects(resolveFileAttachment(fileAt(alias, 'notes-link.txt'), staging, vault, [privateDir]), /private/i);
});

test('Vault only refuses an outside attachment before making a copy', async () => {
  const original = path.join(outside, 'vault-only.txt');
  await writeFile(original, 'outside');
  await assert.rejects(resolveFileAttachment(fileAt(original, 'vault-only.txt'), staging, vault, [], 'deny'), /outside the vault/);
  assert.equal(await readFile(original, 'utf8'), 'outside');
});
