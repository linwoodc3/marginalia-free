import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.permissionProfiles.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/agent/permissionProfiles.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { planForProfile } = require(bundlePath);

test.after(() => {
  rmSync(bundlePath, { force: true });
});

/**
 * The "Vault" permission profile generates a standalone Pi extension file
 * (permissionProfiles.ts's generateVaultGuardExtension) that gates every
 * read/write/edit call through an `insideVault(absolutePath)` check. This
 * pulls the REAL generated `insideVault` function out of that file (rather
 * than re-implementing the logic here) and runs it under a controlled
 * `path` module and `process.platform` stub, so the test breaks if the
 * shipped source ever regresses — not just a copy of the logic drifting
 * out of sync with it.
 */
function extractInsideVault(vaultPath) {
  // vaultOnlyTemp=false so the extension file is written straight to the
  // OS temp dir — vaultPath here is only ever embedded as a string
  // literal (VAULT_ROOT), never used for a real filesystem operation, so
  // a Windows-style path works fine even when this test runs on macOS/Linux.
  const plan = planForProfile('vault', vaultPath, false);
  const extensionPath = plan.extensionFilePaths.find((p) => p.endsWith('vault-guard.mjs'));
  const source = readFileSync(extensionPath, 'utf8');
  rmSync(path.dirname(extensionPath), { recursive: true, force: true });

  const match = source.match(/const VAULT_ROOT[\s\S]*?\nfunction insideVault\(absolutePath\) \{[\s\S]*?\n\}\n/);
  assert.ok(match, 'expected to find VAULT_ROOT + insideVault() in the generated vault-guard extension');

  const factory = new Function('path', 'process', `${match[0]}\nreturn insideVault;`);
  return factory;
}

test('generated vault guard treats the vault as case-insensitive on Windows', () => {
  const winPath = path.win32;
  const insideVaultFactory = extractInsideVault('C:\\Users\\Jane\\Vault');
  const insideVault = insideVaultFactory(winPath, { platform: 'win32' });

  // Same path, different case than what Obsidian reported as the vault
  // base — this is the exact case a mapped/network drive or a
  // differently-cased resolved path can produce on Windows.
  assert.equal(insideVault('c:\\users\\jane\\vault\\notes\\file.md'), true);
  assert.equal(insideVault('C:\\USERS\\JANE\\VAULT\\Notes\\File.md'), true);
  assert.equal(insideVault('C:\\Users\\Jane\\Vault'), true);
  // A sibling folder that merely shares a prefix must still be rejected.
  assert.equal(insideVault('C:\\Users\\Jane\\VaultBackup\\notes.md'), false);
  assert.equal(insideVault('C:\\Users\\Jane\\Other\\notes.md'), false);
});

test('generated vault guard stays case-sensitive on macOS/Linux', () => {
  const posixPath = path.posix;
  const insideVaultFactory = extractInsideVault('/Users/jane/Vault');
  const insideVault = insideVaultFactory(posixPath, { platform: 'darwin' });

  assert.equal(insideVault('/Users/jane/Vault/notes/file.md'), true);
  // Differently-cased sibling path is a genuinely different path on a
  // case-sensitive filesystem and must not be treated as inside the vault.
  assert.equal(insideVault('/Users/jane/VAULT/notes/file.md'), false);
  assert.equal(insideVault('/Users/jane/VaultBackup/notes.md'), false);
});
