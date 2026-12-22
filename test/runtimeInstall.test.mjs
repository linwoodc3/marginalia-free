import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'runtime-install-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const bundle = path.join(dir, 'ri.cjs');
await esbuild.build({ entryPoints: ['src/services/runtimeInstall.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', external: ['obsidian', 'electron'], define: { __MARGINALIA_EDITION__: '"personal"' }, logLevel: 'silent' });
const { installRuntime, installScript, INSTALLERS } = createRequire(import.meta.url)(bundle);

test('public edition cannot start a runtime installer', async () => {
  const publicBundle = path.join(dir, 'ri-free.cjs');
  await esbuild.build({ entryPoints: ['src/services/runtimeInstall.ts'], outfile: publicBundle, bundle: true, platform: 'node', format: 'cjs', external: ['obsidian', 'electron'], define: { __MARGINALIA_EDITION__: '"free"' }, logLevel: 'silent' });
  const publicRuntime = createRequire(import.meta.url)(publicBundle);
  await assert.rejects(publicRuntime.installRuntime('claude'), /official website/);
});

// Setup installs each runtime with its vendor's own official installer, never waiting for an answer
// (it runs with no window). Verified for real on macOS 2026-12-08 in a throwaway home:
// OpenCode 1.19.6, Codex 0.174.0, Claude Code 2.1.339, each found where Marginalia looks.
test('macOS/Linux: vendor installers, no prompts, no shell-file edits, a failed download fails', () => {
  const claude = installScript('claude', 'linux');
  const codex = installScript('codex', 'linux');
  const opencode = installScript('opencode', 'darwin');
  for (const s of [claude, codex, opencode]) assert.match(s, /^set -euo pipefail/);
  assert.match(claude, /curl -fsSL https:\/\/claude\.ai\/install\.sh \| bash/);
  assert.match(codex, /curl -fsSL https:\/\/chatgpt\.com\/codex\/install\.sh \| CODEX_NON_INTERACTIVE=1 sh/);
  assert.match(opencode, /curl -fsSL https:\/\/opencode\.ai\/install \| bash -s -- --no-modify-path/);
});

test('Windows: vendor PowerShell installers; OpenCode from npm with its sha512 checked', () => {
  const claude = installScript('claude', 'win32');
  const codex = installScript('codex', 'win32');
  const opencode = installScript('opencode', 'win32');
  for (const s of [claude, codex, opencode]) { assert.match(s, /\$ErrorActionPreference = 'Stop'/); assert.ok(s.includes('\r\n'), 'Windows line endings'); assert.ok(/^[\x00-\x7F]*$/.test(s), 'ASCII only, for PowerShell 5.1'); }
  assert.match(claude, /irm https:\/\/claude\.ai\/install\.ps1 \| iex/);
  assert.match(codex, /\$env:CODEX_NON_INTERACTIVE = '1'\r\nirm https:\/\/chatgpt\.com\/codex\/install\.ps1 \| iex/);
  assert.match(opencode, /\$package = 'opencode-windows-x64-baseline'/);
  assert.match(opencode, /registry\.npmjs\.org\/\$package\/latest/);
  assert.match(opencode, /PROCESSOR_ARCHITECTURE -eq 'ARM64'.*throw/);
  assert.match(opencode, /SHA512/);
  assert.match(opencode, /StartsWith\('sha512-'\)/);
  assert.match(opencode, /if \(\$actual -ne \$expected\) \{ throw/);
  assert.ok(opencode.indexOf('throw') < opencode.indexOf('tar -xzf'), 'checksum is checked before unpacking');
  assert.ok(opencode.indexOf('& $candidate --version') < opencode.indexOf('Move-Item -LiteralPath $target'), 'new executable is probed before replacing the old one');
  assert.match(opencode, /if \(Test-Path -LiteralPath \$backup\) \{ Move-Item -LiteralPath \$backup -Destination \$target \}/);
  assert.match(opencode, /finally \{ Remove-Item -Recurse -Force -LiteralPath \$work \}/);
  assert.match(opencode, /\.opencode\\bin/);
  assert.deepEqual(Object.keys(INSTALLERS), ['claude', 'codex', 'opencode']);
});

test('a failed POSIX download rejects and removes its temporary script', { skip: process.platform === 'win32' }, async () => {
  const fakeBin = path.join(dir, 'fake-bin');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(fakeBin);
  await writeFile(path.join(fakeBin, 'curl'), '#\u0021/bin/sh\nexit 22\n', { mode: 0o755 });
  await writeFile(path.join(fakeBin, 'bash'), '#\u0021/bin/sh\n/bin/cat >/dev/null\n', { mode: 0o755 });
  const before = new Set((await readdir(tmpdir())).filter((name) => name.startsWith('marginalia-install-')));
  const originalPath = process.env.PATH;
  process.env.PATH = `${fakeBin}${path.delimiter}${originalPath ?? ''}`;
  try {
    await assert.rejects(installRuntime('claude'), /did not install.*exit 22/s);
  } finally {
    process.env.PATH = originalPath;
  }
  const after = (await readdir(tmpdir())).filter((name) => name.startsWith('marginalia-install-') && !before.has(name));
  assert.deepEqual(after, []);
});
