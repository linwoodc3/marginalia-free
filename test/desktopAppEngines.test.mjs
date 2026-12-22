import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// A person who installs only a vendor's desktop app (no terminal) still gets an
// engine Marginalia can use (src/agent/desktopAppEngines.ts). Layouts below are
// the ones read from the real macOS apps on 2026-12-02.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-desktop-apps-'));
const out = path.join(root, 'desktopAppEngines.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/desktopAppEngines.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { desktopAppCandidates, desktopAppForEngine } = createRequire(import.meta.url)(out);
test.after(() => rm(root, { recursive: true, force: true }));

async function touch(file) { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, 'stub\n'); await chmod(file, 0o755); }

test('Claude desktop app: the newest Claude Code in its data folder', async () => {
  const home = path.join(root, 'home-claude');
  const support = path.join(home, 'Library', 'Application Support', 'Claude', 'claude-code');
  const older = path.join(support, '2.1.9', 'aaa', 'claude.app', 'Contents', 'MacOS', 'claude');
  const newer = path.join(support, '2.1.330', 'e206fbf8b125', 'claude.app', 'Contents', 'MacOS', 'claude');
  await touch(older); await touch(newer);
  assert.deepEqual(desktopAppCandidates('claude', home, 'darwin', {}), [newer, older]);
  assert.equal(desktopAppCandidates('claude', path.join(root, 'nobody'), 'darwin', {}).length, 0);
});

test('OpenCode Desktop: its staged opencode-cli once the app ships it', async () => {
  const home = path.join(root, 'home-opencode');
  const staged = path.join(home, 'Library', 'Application Support', 'OpenCode', 'cli', '1.20.0', 'opencode-cli');
  await touch(staged);
  assert.ok(desktopAppCandidates('opencode', home, 'darwin', {}).includes(staged));
  const winStaged = path.join(home, 'Roaming', 'OpenCode', 'cli', '1.20.0', 'opencode-cli.exe');
  await touch(winStaged);
  assert.ok(desktopAppCandidates('opencode', home, 'win32', { APPDATA: path.join(home, 'Roaming'), LOCALAPPDATA: path.join(home, 'Local') }).includes(winStaged));
});

test('Codex: a found engine inside ChatGPT.app means sign in by opening that app', () => {
  const codex = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
  assert.equal(desktopAppForEngine(codex, 'darwin'), '/Applications/ChatGPT.app');
  assert.equal(desktopAppForEngine('/usr/local/bin/codex', 'darwin'), null);
  assert.equal(desktopAppForEngine(codex, 'win32'), null);
});

test('Codex from OpenAI\'s standalone installer is found without the ~/.local/bin link, newest release after current', async () => {
  const home = path.join(root, 'standalone-home');
  const releases = path.join(home, '.codex', 'packages', 'standalone', 'releases');
  for (const v of ['0.150.0-x86_64-apple-darwin', '0.155.1-x86_64-apple-darwin']) { await mkdir(path.join(releases, v, 'bin'), { recursive: true }); await writeFile(path.join(releases, v, 'bin', 'codex'), ''); }
  await mkdir(path.join(home, '.codex', 'packages', 'standalone', 'current', 'bin'), { recursive: true });
  await writeFile(path.join(home, '.codex', 'packages', 'standalone', 'current', 'bin', 'codex'), '');
  const found = desktopAppCandidates('codex', home, 'darwin', {});
  assert.deepEqual(found.slice(0, 3), [path.join(home, '.codex', 'packages', 'standalone', 'current', 'bin', 'codex'), path.join(releases, '0.155.1-x86_64-apple-darwin', 'bin', 'codex'), path.join(releases, '0.150.0-x86_64-apple-darwin', 'bin', 'codex')]);
  const custom = path.join(root, 'custom-codex-home', 'packages', 'standalone', 'current', 'bin');
  await mkdir(custom, { recursive: true }); await writeFile(path.join(custom, 'codex'), '');
  assert.ok(desktopAppCandidates('codex', home, 'darwin', { CODEX_HOME: path.join(root, 'custom-codex-home') }).includes(path.join(custom, 'codex')));
});

test('ChatGPT or Codex app opened from Downloads on macOS is found', async () => {
  const home = path.join(root, 'downloads-home');
  const inApp = path.join(home, 'Downloads', 'Codex.app', 'Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS');
  await mkdir(inApp, { recursive: true }); await writeFile(path.join(inApp, 'codex'), '');
  assert.ok(desktopAppCandidates('codex', home, 'darwin', {}).includes(path.join(inApp, 'codex')));
});
