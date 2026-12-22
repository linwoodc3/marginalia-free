import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { chmod, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'connection-check-'));
await esbuild.build({
  stdin: { contents: "export * from './src/agent/connectionCheck'; export * from './src/agent/runtimeDetector';", resolveDir: path.resolve('.'), loader: 'ts' },
  outfile: path.join(dir, 'check.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', external: ['obsidian', 'electron'],
});
const cc = createRequire(import.meta.url)(path.join(dir, 'check.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const provider = { id: 'prov', displayName: 'Provider', baseUrl: 'https://p.invalid/v1', apiKey: 'secret-key', models: ['m1'], apiType: 'openai-completions' };
const input = { provider, model: 'm1', vaultPath: dir, sessionDir: dir, analysisMcpServerPath: '/plugin/marginalia-analysis-mcp.cjs', vaultOnlyTempFiles: true, pluginVersion: '1.0.0' };

/** A runtime that plays back a scripted turn. */
function fakeRuntime(script = {}) {
  const calls = { started: [], sent: [], disposed: [] };
  let listener = null;
  return {
    calls,
    detect: async () => script.detect ?? { installed: true, executablePath: '/usr/local/bin/opencode', version: '1.18.31' },
    start: async (config, onEvent) => { if (script.startError) throw new Error(script.startError); calls.started.push(config); listener = onEvent; return { id: config.marginaliaSessionId }; },
    send: async (id, prompt) => {
      calls.sent.push(prompt);
      setTimeout(() => {
        for (const e of script.events ?? [{ type: 'textDelta', delta: 'ok' }, { type: 'sessionEnded', reason: 'settled' }]) listener(e);
      }, 5);
    },
    dispose: async (id) => { calls.disposed.push(id); },
    lastTurnTiming: () => ({ mode: 'fast', firstTextMs: 900, totalMs: 950, marks: [], ended: 'settled' }),
    sessionMode: () => script.mode ?? { mode: 'fast', fastModeError: null },
    toolServerStatus: async () => script.tools ?? { marginalia: { status: 'connected' } },
  };
}
const providerOk = async () => ({ ok: true, message: 'ok' });

test('a working setup is ready, tested in fast mode with tools connected, and the test session is stopped', async () => {
  const rt = fakeRuntime();
  const r = await cc.runConnectionCheck(rt, input, providerOk);
  assert.equal(r.ok, true);
  assert.equal(r.summary, 'Ready.');
  assert.equal(r.fastModeWorks, true);
  assert.deepEqual(r.steps.map((s) => [s.id, s.ok]), [['opencode', true], ['provider', true], ['through-opencode', true], ['tools', true]]);
  assert.match(r.steps[2].detail, /First words after 0\.9 s/);
  assert.equal(rt.calls.started[0].executionMode, 'persistentServer');
  assert.equal(rt.calls.started[0].permissionProfile, 'readOnly', 'the check can never change files');
  assert.deepEqual(rt.calls.sent, [cc.CHECK_PROMPT]);
  assert.equal(rt.calls.disposed.length, 1);
});

test('missing OpenCode is reported with what to do, and nothing runs through it', async () => {
  const rt = fakeRuntime({ detect: { installed: false, executablePath: null, version: null } });
  const r = await cc.runConnectionCheck(rt, input, providerOk);
  assert.equal(r.ok, false);
  assert.match(r.summary, /not found\. Install it/);
  assert.equal(rt.calls.started.length, 0);
});

test('a provider failure through OpenCode is explained in plain words', async () => {
  const rt = fakeRuntime({ events: [{ type: 'runtimeError', message: 'AI_APICallError: Unauthorized', statusCode: 401 }, { type: 'sessionEnded', reason: 'error' }] });
  const r = await cc.runConnectionCheck(rt, input, providerOk);
  assert.equal(r.ok, false);
  assert.match(r.steps.find((s) => s.id === 'through-opencode').detail, /rejected the API key/);
  assert.equal(rt.calls.disposed.length, 1, 'stopped even when it failed');
});

test('the direct test passing does not hide a failure through OpenCode, and silence times out', async () => {
  const rt = fakeRuntime({ events: [] });
  const r = await cc.runConnectionCheck(rt, input, providerOk, 50);
  assert.equal(r.steps[1].ok, true);
  assert.equal(r.ok, false);
  assert.match(r.steps[2].detail, /No answer within 0 seconds|No answer within/);
});

test('an empty reply, a fast-mode fallback and a disconnected tool server are each reported', async () => {
  const empty = await cc.runConnectionCheck(fakeRuntime({ events: [{ type: 'sessionEnded', reason: 'settled' }] }), input, providerOk);
  assert.match(empty.steps[2].detail, /without any text/);
  const fallback = await cc.runConnectionCheck(fakeRuntime({ mode: { mode: 'per-message', fastModeError: 'did not become ready' } }), input, providerOk);
  assert.equal(fallback.ok, true);
  assert.equal(fallback.fastModeWorks, false);
  assert.match(fallback.steps[2].detail, /Fast mode did not start \(did not become ready\)/);
  const tools = await cc.runConnectionCheck(fakeRuntime({ tools: { marginalia: { status: 'failed', error: 'spawn node ENOENT' } } }), input, providerOk);
  assert.equal(tools.ok, true, 'chat itself works');
  assert.match(tools.summary, /^Chat works\. .*failed: spawn node ENOENT/);
});

test('the fingerprint changes with the key, model or OpenCode, and never contains the key', () => {
  const base = { opencodePath: '/o', opencodeVersion: '1', provider, model: 'm1', pluginVersion: '1' };
  const fp = cc.connectionFingerprint(base);
  assert.notEqual(cc.connectionFingerprint({ ...base, provider: { ...provider, apiKey: 'other' } }), fp);
  assert.notEqual(cc.connectionFingerprint({ ...base, model: 'm2' }), fp);
  assert.notEqual(cc.connectionFingerprint({ ...base, opencodeVersion: '2' }), fp);
  assert.ok(!fp.includes('secret'));
});

test('automatic mode is fast unless the person chose otherwise or fast mode failed the check', () => {
  assert.equal(cc.effectiveExecutionMode({ openCodeExecutionMode: 'perTurn' }, null), 'persistentServer', 'old default, no choice made');
  assert.equal(cc.effectiveExecutionMode({ openCodeExecutionMode: 'perTurn' }, { ok: true, fastModeWorks: false }), 'perTurn');
  assert.equal(cc.effectiveExecutionMode({ openCodeExecutionMode: 'perTurn', openCodeExecutionModeChosen: true }, { ok: true, fastModeWorks: true }), 'perTurn');
  assert.equal(cc.effectiveExecutionMode({ openCodeExecutionMode: 'persistentServer' }, { ok: true, fastModeWorks: false }), 'persistentServer', 'an explicit fast choice stays');
});

test('OpenCode detection asks for the version once, and again when the binary changes or a fresh check is asked for', { skip: process.platform === 'win32' && 'uses a POSIX shebang script' }, async () => {
  const counter = path.join(dir, 'probes.txt');
  const bin = path.join(dir, 'opencode');
  await writeFile(counter, '');
  await writeFile(bin, `#\u0021/usr/bin/env node\nrequire('fs').appendFileSync(${JSON.stringify(counter)}, 'x');\nconsole.log('9.9.9');\n`);
  await chmod(bin, 0o755);
  const probes = async () => (await readFile(counter, 'utf8')).length;
  const first = await cc.detectOpenCode(bin);
  assert.equal(first.version, '9.9.9');
  await cc.detectOpenCode(bin);
  await cc.detectOpenCode(bin);
  assert.equal(await probes(), 1, 'remembered');
  await cc.detectOpenCode(bin, { fresh: true });
  assert.equal(await probes(), 2, 'fresh probes again');
  const later = new Date(Date.now() + 5000);
  await utimes(bin, later, later);
  await cc.detectOpenCode(bin);
  assert.equal(await probes(), 3, 'an updated binary is probed again');
  cc.forgetRuntimeDetection();
  await cc.detectOpenCode(bin);
  assert.equal(await probes(), 4, 'forgotten after a failed launch');
});

test('a direct check that only timed out passes when the model answered through OpenCode', async () => {
  const r = await cc.runConnectionCheck(fakeRuntime(), input, async () => ({ ok: false, message: 'signal timed out' }));
  assert.equal(r.ok, true);
  assert.equal(r.summary, 'Ready.');
  assert.match(r.steps[1].detail, /slow to answer the direct check but replied through OpenCode/);
});

test('a timed-out direct check still fails, in plain words, when OpenCode also failed', async () => {
  const rt = fakeRuntime({ events: [{ type: 'runtimeError', message: 'Provider returned 401: bad key', statusCode: 401 }, { type: 'sessionEnded', reason: 'error' }] });
  const r = await cc.runConnectionCheck(rt, input, async () => ({ ok: false, message: 'signal timed out' }));
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.summary, /signal timed out/);
  assert.match(r.summary, /took too long to answer the check/);
});
