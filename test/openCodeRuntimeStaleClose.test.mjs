import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, access, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { executableFixture } from './helpers/executableFixture.mjs';

// Stop/Send now must invalidate the cancelled turn before shutdown events
// arrive. A real fixture process emits text on SIGTERM and exits later;
// neither its output nor its close may settle the session. A subsequent
// turn must still deliver its own output and complete exactly once.
const bundlePath = path.resolve('.openCodeRuntime.staleclose.test.cjs');

await esbuild.build({
  // The output policy rides along so expectations use the same text every runtime appends.
  stdin: {
    contents: "export * from './src/agent/openCodeRuntime'; export { TASK_OUTPUT_POLICY, HONESTY_POLICY } from './src/services/outputPolicy';",
    resolveDir: path.resolve('.'),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { OpenCodeRuntime, TASK_OUTPUT_POLICY, HONESTY_POLICY } = require(bundlePath);

const fixturePath = executableFixture('fake-opencode.mjs');
const fixtureDir = await mkdtemp(path.join(tmpdir(), 'marginalia-fake-opencode-'));
// executableFixture gives a [.]cmd launcher on Windows, which OpenCode starts through cmd.
const fakeOpencode = fixturePath;


test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(fixtureDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function baseConfig(vaultPath, sessionDir) {
  return {
    marginaliaSessionId: 'stale-close-test',
    provider: { id: 'test-provider', displayName: 'Test', baseUrl: 'https://example.invalid', apiKey: 'x', models: ['m'] },
    model: 'm',
    permissionProfile: 'fullComputer',
    vaultPath,
    sessionDir,
    vaultOnlyTempFiles: false,
  };
}

test('a stale close event from a cancelled turn does not corrupt the turn started after it', async () => {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-stale-close-vault-'));
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'marginalia-stale-close-session-'));
  const runtime = new OpenCodeRuntime(() => fakeOpencode);
  try {
    const events = [];
    await runtime.start(baseConfig(vaultPath, sessionDir), (e) => events.push(e));

    // Wait for a ready signal so cancellation always reaches the installed
    // SIGTERM handler. Emit stale text during shutdown, not before cancel.
    process.env.FAKE_OPENCODE_EXIT_DELAY_MS = '400';
    delete process.env.FAKE_OPENCODE_LINE;
    process.env.FAKE_OPENCODE_CANCEL_LINE = JSON.stringify({ type: 'text', part: { text: 'turn one output, should never be delivered' } });
    const readyFile = path.join(sessionDir, 'ready');
    process.env.FAKE_OPENCODE_READY_FILE = readyFile;
    await runtime.send('stale-close-test', 'first message');

    // Give turn 1's child a moment to actually be running, then cancel it
    // — this is the exact "Send now"/Stop sequence: cancel(), then
    // immediately start the next turn without waiting for the old
    // process's close event.
    const readyDeadline = Date.now() + 5000;
    for (;;) {
      try { await access(readyFile); break; } catch {
        assert.ok(Date.now() < readyDeadline, 'first process must become ready before cancellation');
        await new Promise((r) => setTimeout(r, 20));
      }
    }
    await runtime.cancel('stale-close-test');
    assert.equal(events.filter((e) => e.type === 'sessionEnded').length, 0, 'cancelled process must not settle the session during shutdown');

    delete process.env.FAKE_OPENCODE_READY_FILE;
    delete process.env.FAKE_OPENCODE_CANCEL_LINE;
    process.env.FAKE_OPENCODE_EXIT_DELAY_MS = '0';
    process.env.FAKE_OPENCODE_LINE = JSON.stringify({ type: 'text', part: { text: 'turn two output' } });
    await runtime.send('stale-close-test', 'second message');

    // Wait for turn two's own real completion — not a fixed timeout, which
    // flaked under a loaded machine (other test files' processes competing
    // for scheduling skewed the wall-clock margins). Deadline generous
    // enough that turn one's delayed close (400ms) has every chance to
    // arrive too and do damage if the guard didn't work.
    const deadline = Date.now() + 5000;
    while (!events.some((e) => e.type === 'sessionEnded') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }
    // Allow any remaining shutdown events to drain before checking that
    // only the second turn completed.
    await new Promise((r) => setTimeout(r, 600));

    const textDeltas = events.filter((e) => e.type === 'textDelta').map((e) => e.delta);
    assert.deepEqual(textDeltas, ['turn two output'], 'only turn two\'s text should ever reach onEvent');

    const sessionEndedCount = events.filter((e) => e.type === 'sessionEnded').length;
    assert.equal(sessionEndedCount, 1, 'the cancelled turn must not emit its own sessionEnded once a newer turn has started');

    const state = await runtime.getState('stale-close-test');
    assert.equal(state.isStreaming, false, 'after turn two really finishes, no turn should still be marked as running');
  } finally {
    await runtime.disposeAll().catch(() => {});
    await rm(vaultPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(sessionDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    delete process.env.FAKE_OPENCODE_EXIT_DELAY_MS;
    delete process.env.FAKE_OPENCODE_LINE;
    delete process.env.FAKE_OPENCODE_READY_FILE;
    delete process.env.FAKE_OPENCODE_CANCEL_LINE;
  }
});

async function fastModeTurn(profile, env) {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-fast-vault-'));
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'marginalia-fast-session-'));
  const runtime = new OpenCodeRuntime(() => fakeOpencode, () => false, () => 'persistentServer');
  const id = `fast-${profile}`;
  const events = [];
  Object.assign(process.env, { FAKE_FORBID_RUN: '1', FAKE_SERVER_TEXT: 'served output' }, env);
  try {
    await runtime.start({ ...baseConfig(vaultPath, sessionDir), permissionProfile: profile, marginaliaSessionId: id }, (e) => events.push(e));
    const warmed = await runtime.getState(id);
    assert.equal(warmed.persistentServerReady, true, 'server should be ready before the first prompt is sent');
    await runtime.send(id, 'first message');
    const deadline = Date.now() + 5000;
    while (!events.some((e) => e.type === 'sessionEnded') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    return { events, timing: runtime.lastTurnTiming(id), mode: runtime.sessionMode(id) };
  } finally {
    // Always stop the server, even when an assertion above failed, so the test run can exit.
    await runtime.dispose(id).catch(() => {});
    for (const key of ['FAKE_FORBID_RUN', 'FAKE_SERVER_TEXT', ...Object.keys(env)]) delete process.env[key];
    await rm(vaultPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(sessionDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

test('fast mode answers through the server API, without starting a client process per message', async () => {
  const { events, timing, mode } = await fastModeTurn('fullComputer', {});
  assert.deepEqual(events.filter((e) => e.type === 'textDelta').map((e) => e.delta), ['served output']);
  assert.equal(events.some((e) => e.type === 'runtimeError'), false, JSON.stringify(events));
  assert.deepEqual(mode, { mode: 'fast', fastModeError: null });
  assert.equal(timing.mode, 'fast');
  assert.ok(timing.firstTextMs !== null && timing.totalMs >= timing.firstTextMs);
  assert.ok(timing.marks.some((m) => m.label === 'server ready'));
});

test('fast mode answers permission requests the way opencode run did: Full Computer approves, Read Only refuses', async () => {
  for (const [profile, expected] of [['fullComputer', 'once'], ['readOnly', 'reject']]) {
    const replies = path.join(await mkdtemp(path.join(tmpdir(), 'marginalia-replies-')), 'reply.txt');
    const { events } = await fastModeTurn(profile, { FAKE_PERMISSION: '1', FAKE_REPLIES_FILE: replies });
    assert.equal(await readFile(replies, 'utf8'), expected, profile);
    assert.equal(events.some((e) => e.type === 'permissionRequested'), false, 'no approval card: the reply was automatic');
    assert.ok(events.some((e) => e.type === 'sessionEnded'));
  }
});

test('Ask First pauses a connected change for access approval', async () => {
  for (const profile of ['askFirst']) {
    const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-connected-vault-'));
    const sessionDir = await mkdtemp(path.join(tmpdir(), 'marginalia-connected-session-'));
    const replies = path.join(sessionDir, 'reply.txt');
    const runtime = new OpenCodeRuntime(() => fakeOpencode, () => false, () => 'persistentServer');
    const events = [];
    Object.assign(process.env, { FAKE_FORBID_RUN: '1', FAKE_SERVER_TEXT: 'done', FAKE_PERMISSION: 'connector', FAKE_REPLIES_FILE: replies });
    const id = `connected-${profile}`;
    try {
      await runtime.start({ ...baseConfig(vaultPath, sessionDir), permissionProfile: profile, marginaliaSessionId: id, externalMcpServers: { mail: { type: 'remote', url: 'http://127.0.0.1:1/mcp' } } }, e => events.push(e));
      const sending = runtime.send(id, 'send a message');
      const waitFor = async permission => {
        const deadline = Date.now() + 5000;
        while (!events.some(e => e.type === 'permissionRequested' && e.permission === permission) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
        const card = events.find(e => e.type === 'permissionRequested' && e.permission === permission);
        assert.ok(card, `${profile} should ask for ${permission}`);
        return card;
      };
      const access = await waitFor('mail_send_message');
      await runtime.respondPermission(id, access.requestId, 'once');
      await sending;
      assert.equal(await readFile(replies, 'utf8'), 'once');
    } finally {
      await runtime.disposeAll().catch(() => {});
      for (const key of ['FAKE_FORBID_RUN', 'FAKE_SERVER_TEXT', 'FAKE_PERMISSION', 'FAKE_REPLIES_FILE']) delete process.env[key];
      await rm(vaultPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      await rm(sessionDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }
});

test('a helper agent\'s request reaches the chat\'s approval card, saying which helper asked', async () => {
  const { events } = await fastModeTurn('vault', { FAKE_PERMISSION: 'subagent' });
  const asked = events.filter((e) => e.type === 'permissionRequested');
  assert.equal(asked.length, 1, JSON.stringify(events));
  assert.deepEqual([asked[0].requestId, asked[0].permission, asked[0].subagent], ['perm-2', 'webfetch', 'Check the sources']);
});

test('one condensing in a turn is shown once and the turn finishes', async () => {
  const { events } = await fastModeTurn('vault', { FAKE_COMPACTIONS: '1' });
  assert.deepEqual(events.filter((e) => e.type === 'contextCompacted'), [{ type: 'contextCompacted', overflow: false }]);
  assert.deepEqual(events.filter((e) => e.type === 'textDelta').map((e) => e.delta), ['served output']);
  assert.equal(events.at(-1).type, 'sessionEnded');
  assert.equal(events.at(-1).reason, 'settled');
});

test('condensing again in the same turn stops it with a plain reason instead of looping on the provider', async () => {
  const { events } = await fastModeTurn('vault', { FAKE_COMPACTIONS: '3' });
  assert.equal(events.filter((e) => e.type === 'contextCompacted').length, 1);
  const error = events.find((e) => e.type === 'runtimeError');
  assert.match(error.message, /context window is too small for Marginalia's instructions and tools/);
  assert.equal(events.filter((e) => e.type === 'sessionEnded').length, 1);
  assert.equal(events.find((e) => e.type === 'sessionEnded').reason, 'error');
});

test('a very long message is sent as an attached file with a short note, never inline', async () => {
  const promptFile = path.join(await mkdtemp(path.join(tmpdir(), 'marginalia-prompt-')), 'prompt.json');
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-long-vault-'));
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'marginalia-long-session-'));
  const runtime = new OpenCodeRuntime(() => fakeOpencode, () => false, () => 'persistentServer');
  Object.assign(process.env, { FAKE_FORBID_RUN: '1', FAKE_SERVER_TEXT: 'ok', FAKE_PROMPT_FILE: promptFile });
  const events = [];
  try {
    await runtime.start({ ...baseConfig(vaultPath, sessionDir), permissionProfile: 'vault', marginaliaSessionId: 'long-message' }, (e) => events.push(e));
    const long = 'pasted line\n'.repeat(10000);
    await runtime.send('long-message', long);
    const deadline = Date.now() + 5000;
    while (!events.some((e) => e.type === 'sessionEnded') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    const body = JSON.parse(await readFile(promptFile, 'utf8'));
    const textPart = body.parts.find((p) => p.type === 'text');
    const filePart = body.parts.find((p) => p.type === 'file');
    assert.ok(textPart.text.length < 400, 'only a short note goes inline');
    assert.match(textPart.text, /120,000 characters.*message\.txt.*in parts/s);
    assert.match(filePart.url, /message\.txt$/);
  } finally {
    await runtime.dispose('long-message').catch(() => {});
    for (const key of ['FAKE_FORBID_RUN', 'FAKE_SERVER_TEXT', 'FAKE_PROMPT_FILE']) delete process.env[key];
    await rm(vaultPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(sessionDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

// Models like Gemini narrate before each tool call ("I will run a script
// to…"). OpenCode marks those steps finish: "tool-calls"; only the step that
// ends the turn is the answer. Narration belongs in Activity, not the reply.
test('narration from tool-calling steps goes to Activity; only the final step reaches the reply', async () => {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-narration-vault-'));
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'marginalia-narration-session-'));
  const runtime = new OpenCodeRuntime(() => fakeOpencode);
  try {
    const events = [];
    process.env.FAKE_OPENCODE_LINE = [
      { type: 'step_start', part: {} },
      { type: 'text', part: { text: 'I will read the workbook.' } },
      { type: 'tool_use', part: { callID: 'c1', tool: 'bash', state: { status: 'completed', input: {}, output: 'ok' } } },
      { type: 'step_finish', part: { reason: 'tool-calls' } },
      { type: 'step_start', part: {} },
      { type: 'text', part: { text: 'I will count the launches.' } },
      { type: 'step_finish', part: { reason: 'tool-calls' } },
      { type: 'step_start', part: {} },
      { type: 'text', part: { text: 'The workbook has 3 sheets.' } },
      { type: 'step_finish', part: { reason: 'stop' } },
    ].map((e) => JSON.stringify(e)).join('\n');
    await runtime.start({ ...baseConfig(vaultPath, sessionDir), marginaliaSessionId: 'narration-test' }, (e) => events.push(e));
    await runtime.send('narration-test', 'Describe this data');
    const deadline = Date.now() + 5000;
    while (!events.some((e) => e.type === 'sessionEnded') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.deepEqual(events.filter((e) => e.type === 'textDelta').map((e) => e.delta), ['The workbook has 3 sheets.']);
    assert.deepEqual(events.filter((e) => e.type === 'thinkingDelta').map((e) => e.delta), [
      'I will read the workbook.\n\n',
      'I will count the launches.\n\n',
    ]);
  } finally {
    await runtime.disposeAll().catch(() => {});
    await rm(vaultPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await rm(sessionDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    delete process.env.FAKE_OPENCODE_LINE;
  }
});

test('read-only conversations share one OpenCode server; each message carries its own instructions', async () => {
  const work = await mkdtemp(path.join(tmpdir(), 'marginalia-shared-'));
  const vaultPath = path.join(work, 'vault');
  const pluginDir = path.join(work, 'plugin');
  await mkdir(vaultPath, { recursive: true });
  await mkdir(path.join(work, 'prompts'), { recursive: true });
  const runtime = new OpenCodeRuntime(() => fakeOpencode, () => false, () => 'persistentServer');
  Object.assign(process.env, { FAKE_FORBID_RUN: '1', FAKE_SERVER_TEXT: 'ok', FAKE_SERVE_LOG: path.join(work, 'serve.log'), FAKE_CONFIG_FILE: path.join(work, 'config.json'), FAKE_PROMPT_DIR: path.join(work, 'prompts') });
  const events = { A: [], B: [], C: [] };
  const config = (id, profile, system, provider) => ({ ...baseConfig(vaultPath, path.join(work, 'sessions')), marginaliaSessionId: id, permissionProfile: profile, systemPromptAppend: system, analysisMcpServerPath: path.join(pluginDir, 'marginalia-analysis-mcp.cjs'), ...(provider ? { provider } : {}) });
  const turn = async (id) => {
    const key = id.slice(-1);
    const before = events[key].filter((e) => e.type === 'sessionEnded').length;
    await runtime.send(id, `hello from ${id}`);
    const deadline = Date.now() + 5000;
    while (events[key].filter((e) => e.type === 'sessionEnded').length === before && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  };
  try {
    await runtime.start(config('conv-A', 'readOnly', 'INSTRUCTIONS FOR A'), (e) => events.A.push(e));
    await runtime.start(config('conv-B', 'readOnly', 'INSTRUCTIONS FOR B'), (e) => events.B.push(e));
    await turn('conv-A');
    await turn('conv-B');
    assert.equal((await readFile(path.join(work, 'serve.log'), 'utf8')).trim().split('\n').length, 1, 'one server for both conversations');
    const promptA = JSON.parse(await readFile(path.join(work, 'prompts', 'fake-session.json'), 'utf8'));
    const promptB = JSON.parse(await readFile(path.join(work, 'prompts', 'fake-session-2.json'), 'utf8'));
    assert.deepEqual([promptA.agent, promptA.system], ['marginalia-readOnly', `INSTRUCTIONS FOR A\n\n${TASK_OUTPUT_POLICY}\n\n${HONESTY_POLICY}`]);
    assert.deepEqual([promptB.agent, promptB.system], ['marginalia-readOnly', `INSTRUCTIONS FOR B\n\n${TASK_OUTPUT_POLICY}\n\n${HONESTY_POLICY}`]);
    const serverConfig = JSON.parse(await readFile(path.join(work, 'config.json'), 'utf8'));
    assert.deepEqual(Object.keys(serverConfig.agent).filter((k) => k.startsWith('marginalia-')).sort(), [
      'marginalia-askFirst', 'marginalia-askFirst-helper', 'marginalia-fullComputer', 'marginalia-fullComputer-helper',
      'marginalia-readOnly', 'marginalia-readOnly-helper', 'marginalia-vault', 'marginalia-vault-helper',
    ]);
    // A subagent gets its own agent's rules, not its parent's: each level delegates only to a helper with the same rules.
    for (const level of ['readOnly', 'askFirst', 'vault', 'fullComputer']) {
      const primary = serverConfig.agent[`marginalia-${level}`];
      const helper = serverConfig.agent[`marginalia-${level}-helper`];
      assert.equal(helper.mode, 'subagent');
      assert.deepEqual(primary.permission.task, { '*': 'deny', [`marginalia-${level}-helper`]: 'allow' });
      const { task, ...rest } = primary.permission;
      assert.deepEqual(helper.permission, rest, `${level} helper has the chat's permissions`);
    }
    assert.equal(serverConfig.agent['marginalia-vault-helper'].permission.marginalia_forum_post, 'allow');
    assert.equal(serverConfig.agent['marginalia-askFirst-helper'].permission.edit, 'ask');
    assert.equal(serverConfig.agent['marginalia-readOnly-helper'].permission.marginalia_forum_post, 'deny');
    assert.equal(serverConfig.instructions, undefined, 'instructions travel with each message, not with the server');
    const env = serverConfig.mcp.marginalia.environment;
    assert.equal(env.MARGINALIA_CONVERSATION_ID, undefined);
    assert.equal(env.MARGINALIA_ANALYSIS_READ_ONLY, '1', 'an untagged call can change nothing');
    assert.ok(serverConfig.plugin.some((p) => p.endsWith('session-tag.mjs')));
    const map = JSON.parse(await readFile(env.MARGINALIA_SESSIONS_FILE, 'utf8'));
    assert.deepEqual([map['fake-session'].conversation, map['fake-session'].profile], ['conv-A', 'readOnly']);
    assert.deepEqual([map['fake-session-2'].conversation, map['fake-session-2'].profile], ['conv-B', 'readOnly']);
    assert.deepEqual(map['fake-session-2'].grants, [], 'Read Only gets no approved outside folders');
    assert.equal(map['fake-session'].model, 'test-provider/m');
    await runtime.dispose('conv-A');
    const after = JSON.parse(await readFile(env.MARGINALIA_SESSIONS_FILE, 'utf8'));
    assert.deepEqual(Object.keys(after), ['fake-session-2'], 'closing a conversation removes only its sessions');
    await runtime.start(config('conv-C', 'vault', 'C', { id: 'other-provider', displayName: 'Other', baseUrl: 'https://other.invalid', apiKey: 'y', models: ['m'] }), (e) => events.C.push(e));
    assert.equal((await readFile(path.join(work, 'serve.log'), 'utf8')).trim().split('\n').length, 2, 'a different provider gets its own server');
  } finally {
    runtime.stopAllNow();
    await runtime.disposeAll().catch(() => {});
    for (const key of ['FAKE_FORBID_RUN', 'FAKE_SERVER_TEXT', 'FAKE_SERVE_LOG', 'FAKE_CONFIG_FILE', 'FAKE_PROMPT_DIR']) delete process.env[key];
    await rm(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
