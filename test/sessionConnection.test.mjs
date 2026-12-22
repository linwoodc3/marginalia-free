import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { executableFixture } from './helpers/executableFixture.mjs';

const bundle = path.resolve('.sessionConnection.test.cjs');
await esbuild.build({ stdin: { contents: "export { ensureActiveSession } from './src/agent/sessionConnection'; export { OpenCodeRuntime } from './src/agent/openCodeRuntime';", resolveDir: path.resolve('.'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { ensureActiveSession, OpenCodeRuntime } = createRequire(import.meta.url)(bundle);
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-reconnect-'));
test.after(async () => { await rm(bundle, { force: true }); await rm(root, { recursive: true, force: true }); });

test('a disposed OpenCode registration reconnects the same saved conversation and runtime ID', async () => {
  const runtime = new OpenCodeRuntime(() => executableFixture('fake-opencode.mjs'));
  const config = { marginaliaSessionId: 'saved-conversation', resumeRuntimeSessionId: 'saved-opencode-id', provider: { id: 'test', displayName: 'Test', baseUrl: 'https://example.invalid', apiKey: 'unused', models: ['m'] }, model: 'm', permissionProfile: 'askFirst', vaultPath: root, sessionDir: root, systemPromptAppend: 'Saved history and constraints' };
  let reconnects = 0;
  const reconnect = async () => { reconnects++; await runtime.start(config, () => {}); return true; };
  assert.equal(runtime.hasSession(config.marginaliaSessionId), false);
  await assert.rejects(runtime.getState(config.marginaliaSessionId), /No active OpenCode session/);
  await ensureActiveSession(runtime, config.marginaliaSessionId, reconnect);
  assert.equal(reconnects, 1);
  assert.equal((await runtime.getState(config.marginaliaSessionId)).runtimeSessionId, 'saved-opencode-id');
  assert.equal((await runtime.getState(config.marginaliaSessionId)).permissionProfile, 'askFirst');
  await ensureActiveSession(runtime, config.marginaliaSessionId, reconnect);
  assert.equal(reconnects, 1, 'active sessions must not restart');
  await runtime.dispose(config.marginaliaSessionId);
  await ensureActiveSession(runtime, config.marginaliaSessionId, reconnect);
  assert.equal(reconnects, 2);
  await runtime.dispose(config.marginaliaSessionId);
});

test('sending waits until asynchronous reconnection completes', async () => {
  let active = false, resolve, sent = false;
  const pending = new Promise(r => { resolve = r; });
  const send = ensureActiveSession({ hasSession: () => active }, 'saved', async () => { await pending; active = true; return true; }).then(() => { sent = true; });
  await Promise.resolve();
  assert.equal(sent, false);
  resolve(); await send;
  assert.equal(sent, true);
});

test('failed reconnection is reported without sending and can be retried', async () => {
  let active = false, sent = false;
  const runtime = { hasSession: () => active };
  await assert.rejects(ensureActiveSession(runtime, 'saved', async () => { throw new Error('startup failed'); }).then(() => { sent = true; }), /startup failed/);
  assert.equal(sent, false);
  await ensureActiveSession(runtime, 'saved', async () => { active = true; return true; });
  assert.equal(active, true);
});

test('missing provider or incomplete registration does not silently start a new conversation', async () => {
  const runtime = { hasSession: () => false };
  await assert.rejects(ensureActiveSession(runtime, 'saved', async () => false), /Choose a provider and model/);
  await assert.rejects(ensureActiveSession(runtime, 'saved', async () => true), /No active OpenCode session: saved/);
});

test('runtimes without local registration inspection retain their existing behavior', async () => {
  await ensureActiveSession({}, 'pi-session', async () => { throw new Error('must not reconnect'); });
});
