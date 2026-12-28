import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// With nothing installed Marginalia works on its built-in engine, and keeps
// recommending a full engine until one is ready (services/engineUpgrade.ts).
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-engine-upgrade-'));
const out = path.join(dir, 'engineUpgrade.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/engineUpgrade.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { bestReadyEngine, engineDownloadUrl, isReady, nudgeDue, signInCommand, FULL_ENGINES, NUDGE_SNOOZE_DAYS } = createRequire(import.meta.url)(out);
test.after(() => rm(dir, { recursive: true, force: true }));

const status = (kind, installed, signedIn = false) => ({ kind, installed, executablePath: installed ? `/bin/${kind}` : null, signedIn });

test('account CLIs are ready only when signed in; OpenCode when installed', () => {
  assert.equal(isReady(status('claude', true, false)), false);
  assert.equal(isReady(status('claude', true, true)), true);
  assert.equal(isReady(status('codex', false, true)), false);
  assert.equal(isReady(status('gemini', true, false)), false);
  assert.equal(isReady(status('gemini', true, true)), true);
  assert.equal(isReady(status('opencode', true)), true);
});

test('the person\'s own plan comes first, then OpenCode; nothing ready means stay built in', () => {
  assert.equal(bestReadyEngine([status('claude', false), status('codex', false), status('opencode', false)]), null);
  assert.equal(bestReadyEngine([status('claude', true, false), status('codex', false), status('opencode', true)]), 'opencode');
  assert.equal(bestReadyEngine([status('claude', true, false), status('codex', true, true), status('opencode', true)]), 'codex');
  assert.equal(bestReadyEngine([status('claude', true, true), status('codex', true, true), status('opencode', true)]), 'claude');
});

test('Remind me later waits a week', () => {
  const now = Date.UTC(2026, 11, 2);
  assert.equal(nudgeDue(undefined, now), true);
  assert.equal(nudgeDue(now + 1000, now), false);
  assert.equal(nudgeDue(now + NUDGE_SNOOZE_DAYS * 86_400_000, now + NUDGE_SNOOZE_DAYS * 86_400_000), true);
});

test('every engine links to its official page; sign-in uses the vendor\'s own command', () => {
  assert.deepEqual(FULL_ENGINES.map((e) => e.kind), ['claude', 'codex', 'gemini', 'opencode']);
  // Desktop-app pages: no terminal needed to install.
  assert.deepEqual(FULL_ENGINES.map((e) => e.url), ['https://claude.com/download', 'https://learn.chatgpt.com/codex/app', 'https://geminicli.com/docs/get-started/installation/', 'https://opencode.ai/docs/#desktop']);
  assert.equal(engineDownloadUrl('claude', 'linux'), 'https://code.claude.com/docs/en/overview');
  assert.equal(engineDownloadUrl('codex', 'linux'), 'https://github.com/openai/codex#quickstart');
  assert.equal(engineDownloadUrl('codex', 'win32'), 'https://github.com/openai/codex#quickstart');
  assert.equal(engineDownloadUrl('codex', 'darwin'), 'https://learn.chatgpt.com/codex/app');
  assert.deepEqual(FULL_ENGINES.find((e) => e.kind === 'claude').signInArgs, ['auth', 'login']);
  assert.deepEqual(FULL_ENGINES.find((e) => e.kind === 'codex').signInArgs, ['login']);
  assert.deepEqual(FULL_ENGINES.find((e) => e.kind === 'gemini').signInArgs, []);
  if (process.platform !== 'win32') assert.equal(signInCommand("/Users/a b/it's/claude", ['auth', 'login']), "'/Users/a b/it'\\''s/claude' auth login");
});
