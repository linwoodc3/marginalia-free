import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.vaultTemp.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/agent/vaultTemp.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { scratchMkdtemp, openCodeVaultEnvOverrides } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
});

// A network/mapped drive commonly lets the vault itself be read but
// rejects writes into a subfolder (different ACLs, a read-only mount).
// Simulated here by chmod-ing the plugin's tmp root to 0o444 right after
// it's created, then confirming scratchMkdtemp falls back to the OS temp
// dir instead of throwing and taking the calling feature down with it.
test('scratchMkdtemp falls back to the OS temp dir when the vault-local tmp dir is unwritable', { skip: process.platform === 'win32' }, async () => {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-vaulttemp-vault-'));
  const osTmpRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-vaulttemp-ostmp-'));
  try {
    const tmpRoot = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia', 'tmp');
    await mkdir(tmpRoot, { recursive: true });
    await chmod(tmpRoot, 0o444);

    let dir;
    try {
      dir = scratchMkdtemp(vaultPath, true, 'marginalia-test-', osTmpRoot);
    } finally {
      await chmod(tmpRoot, 0o755);
    }

    const resolvedDir = path.resolve(dir);
    const resolvedOsTmpRoot = path.resolve(osTmpRoot);
    assert.ok(
      resolvedDir === resolvedOsTmpRoot || resolvedDir.startsWith(resolvedOsTmpRoot + path.sep),
      `expected fallback dir under ${resolvedOsTmpRoot}, got ${resolvedDir}`,
    );
    await rm(dir, { recursive: true, force: true });
  } finally {
    await rm(vaultPath, { recursive: true, force: true });
    await rm(osTmpRoot, { recursive: true, force: true });
  }
});

test('openCodeVaultEnvOverrides falls back to {} when the vault-local storage dir is unwritable', { skip: process.platform === 'win32' }, async () => {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-vaulttemp-vault-'));
  try {
    const tmpRoot = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia', 'tmp');
    await mkdir(tmpRoot, { recursive: true });
    await chmod(tmpRoot, 0o444);

    let overrides;
    try {
      overrides = openCodeVaultEnvOverrides(vaultPath, true);
    } finally {
      await chmod(tmpRoot, 0o755);
    }

    assert.deepEqual(overrides, {});
  } finally {
    await rm(vaultPath, { recursive: true, force: true });
  }
});
