import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import esbuild from 'esbuild';
const root = await mkdtemp(path.join(os.tmpdir(), 'claude-parity-'));
const bundle = path.join(root, 'parity.cjs');
await esbuild.build({ stdin: { contents: "export * from './src/agent/claudeParity'; export * from './src/agent/claudeGuard'; export * from './src/agent/claudeDelegation'; export * from './src/agent/taskRuntime'; export { SubscriptionEvents } from './src/agent/subscriptionRuntime'; export { requirePrimaryModel } from './src/skills/validate';", resolveDir: process.cwd() }, platform: 'node', bundle: true, format: 'cjs', outfile: bundle });
const api = createRequire(import.meta.url)(bundle);
test.after(() => rm(root, { recursive: true, force: true }));
const config = dir => ({ marginaliaSessionId: 'parity', provider: { id: 'claude', displayName: 'Claude Code', baseUrl: '', apiKey: '', models: ['default'] }, model: 'default', permissionProfile: 'askFirst', vaultPath: dir, sessionDir: path.join(dir, '.obsidian', 'sessions'), vaultOnlyTempFiles: true, keepOriginals: true });

test('Claude translates connector transport and uses the same tool policy for all access levels', () => {
  assert.deepEqual(api.claudeMcpServers({ local: { type: 'local', command: ['node', 'server.js'], environment: { TEST: 'yes' } }, remote: { type: 'remote', url: 'https://example.invalid/mcp', headers: { Authorization: 'token' } }, off: { enabled: false } }), { local: { type: 'stdio', command: 'node', args: ['server.js'], env: { TEST: 'yes' } }, remote: { type: 'http', url: 'https://example.invalid/mcp', headers: { Authorization: 'token' } } });
  for (const profile of ['readOnly', 'askFirst', 'vault', 'fullComputer']) {
    const rules = api.permissionConfigFor(profile, '/vault');
    assert.equal(api.permissionDecision(rules, api.claudeToolName('Write')), profile === 'readOnly' ? 'deny' : profile === 'askFirst' ? 'ask' : 'allow');
    assert.equal(api.permissionDecision(rules, api.claudeToolName('mcp__marginalia__run_python')), profile === 'readOnly' ? 'deny' : profile === 'askFirst' ? 'ask' : 'allow');
    assert.equal(api.permissionDecision(rules, 'bash', ['rm -rf /']), 'deny');
    assert.equal(api.permissionDecision(rules, 'bash', ['printf hello']), profile === 'readOnly' || profile === 'vault' ? 'deny' : profile === 'fullComputer' ? 'allow' : 'ask');
  }
});

test('shared preparation carries skills, guides, profiles and trusted forum identity into the analysis server', async () => {
  const vault = path.join(root, 'prepared'); await mkdir(vault);
  const prepared = api.prepareClaudeParity({ ...config(vault), analysisMcpServerPath: path.join(root, 'marginalia-analysis-mcp.cjs'), guides: [{ name: 'forum', when: 'research', text: 'Use the forum.' }] }, 'readOnly');
  try {
    assert.equal(prepared.servers.marginalia.env.MARGINALIA_ANALYSIS_READ_ONLY, '1');
    assert.equal(prepared.servers.marginalia.env.MARGINALIA_SESSION_TAGGED, '1');
    assert.equal(prepared.servers.marginalia.env.MARGINALIA_MODEL, 'claude/default');
    assert.match(await readFile(prepared.servers.marginalia.env.MARGINALIA_GUIDES_FILE, 'utf8'), /Use the forum/);
    assert.equal(api.permissionDecision(prepared.rules, 'marginalia_forum_post'), 'deny');
  } finally { prepared.close(); }
});

test('read-only research grants its forum tools through Claude and Codex guards', async () => {
  const vault = path.join(root, 'research-guard'); await mkdir(vault);
  const research = { ...config(vault), researchPolicy: { python: false, tools: [] }, externalMcpServers: { research: { type: 'local', command: ['node', 'research-server.cjs'] } } };
  const prepared = api.prepareClaudeParity(research, 'readOnly');
  const guard = await api.createClaudeGuard(research, 'readOnly', () => {}, { rules: prepared.rules, connectorReadTools: new Set() });
  try {
    assert.equal(api.permissionDecision(prepared.rules, 'research_inspect_source'), 'allow');
    assert.equal(api.permissionDecision(prepared.rules, 'research_submit_report'), 'allow');
    for (const name of ['inspect_source', 'submit_report']) {
      const result = await guard.check({ hook_event_name: 'PreToolUse', tool_name: `mcp__research__${name}`, tool_input: {}, tool_use_id: name });
      assert.equal(result.hookSpecificOutput.permissionDecision, 'allow');
    }
    const denied = await guard.check({ hook_event_name: 'PreToolUse', tool_name: 'mcp__research__unknown', tool_input: {}, tool_use_id: 'unknown' });
    assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
  } finally { await guard.close(); prepared.close(); }
});

test('the generated OpenCode shell guard rejects root deletion and document overwrites', async () => {
  const vault = path.join(root, 'shell'); await mkdir(vault); await writeFile(path.join(vault, 'original.csv'), 'keep');
  await new Promise(resolve => setTimeout(resolve, 1100));
  const guard = await api.claudeShellGuard(config(vault));
  await assert.rejects(guard('rm -rf /'), /root|drive|filesystem/i);
  await assert.rejects(guard('printf changed > original.csv'), /original|version|overwrite/i);
  await guard('printf changed > new.csv');
});

test('subscription provider is available for workflows without API keys and selects the Claude adapter', () => {
  const settings = { providers: [], agentRuntime: { selectedRuntime: 'claude', claudeModel: 'sonnet' }, debugLogging: false };
  const { provider, model } = api.requirePrimaryModel(settings);
  assert.equal(provider.runtime, 'claude'); assert.equal(provider.apiKey, ''); assert.equal(model, 'sonnet');
  assert.equal(api.taskRuntime(provider, settings).id, 'claude');
  assert.equal(api.workProviders({ providers: [], agentRuntime: {} }).length, 0);
});

test('configured specialist retains provider/model and inherits exact tool restrictions without further delegation', async () => {
  let captured; const agent = { id: 'writer', name: 'Writer', instructions: 'Write a short answer.', providerId: 'other', model: 'api-model', tools: ['read'], steps: 3, provider: { id: 'other', models: ['api-model'] } };
  let emit;
  const fake = { id: 'test', name: 'test', start: async (c, cb) => { captured = c; emit = cb; return { id: c.marginaliaSessionId }; }, send: async () => { emit({ type: 'textDelta', delta: 'specialist result' }); emit({ type: 'sessionEnded', reason: 'settled' }); }, dispose: async () => {}, cancel: async () => {} };
  const delegation = api.claudeDelegation({ ...config(root), agentTeam: { decision: 'automatic', agents: [agent] } }, api.permissionConfigFor('readOnly', root), () => {}, () => fake);
  try {
    const result = await delegation.invoke({ subagent_type: 'marginalia-research-writer', prompt: 'Bounded work' });
    assert.match(result, /other\/api-model/); assert.equal(captured.provider.id, 'other'); assert.equal(captured.model, 'api-model');
    assert.equal(captured.toolPermissions.task, 'deny'); assert.equal(captured.toolPermissions['*'], 'deny'); assert.equal(api.permissionDecision(captured.toolPermissions, 'read', ['/vault/note.md']), 'allow');
    await assert.rejects(delegation.invoke({ subagent_type: 'made-up', prompt: 'x' }), /configured/);
  } finally { await delegation.close(); }
});

test('a specialist whose send() returns before its work ends is awaited, not disposed early', async () => {
  const agent = { id: 'writer', name: 'Writer', instructions: 'Write.', providerId: 'other', model: 'api-model', tools: ['read'], steps: 3, provider: { id: 'other', models: ['api-model'] } };
  let emit, disposedEarly = false, ended = false;
  // Like OpenCode's server path: send() returns once the prompt is accepted; the turn ends later.
  const fake = { id: 'test', name: 'test', start: async (c, cb) => { emit = cb; return { id: c.marginaliaSessionId }; },
    send: async () => { setTimeout(() => { emit({ type: 'textDelta', delta: 'late result' }); ended = true; emit({ type: 'sessionEnded', reason: 'settled' }); }, 50); },
    dispose: async () => { if (!ended) disposedEarly = true; }, cancel: async () => {} };
  const delegation = api.claudeDelegation({ ...config(root), agentTeam: { decision: 'automatic', agents: [agent] } }, api.permissionConfigFor('readOnly', root), () => {}, () => fake);
  try {
    const result = await delegation.invoke({ subagent_type: 'marginalia-research-writer', prompt: 'Bounded work' });
    assert.match(result, /late result/);
    assert.equal(disposedEarly, false);
  } finally { await delegation.close(); }
});

test('stopping the conversation releases a specialist that is still working', async () => {
  const agent = { id: 'writer', name: 'Writer', instructions: 'Write.', providerId: 'other', model: 'api-model', tools: ['read'], steps: 3, provider: { id: 'other', models: ['api-model'] } };
  let sent;
  const accepted = new Promise(resolve => { sent = resolve; });
  // The turn never ends on its own; cancel() does not emit sessionEnded.
  const fake = { id: 'test', name: 'test', start: async (c) => ({ id: c.marginaliaSessionId }), send: async () => { sent(); }, dispose: async () => {}, cancel: async () => {} };
  const delegation = api.claudeDelegation({ ...config(root), agentTeam: { decision: 'automatic', agents: [agent] } }, api.permissionConfigFor('readOnly', root), () => {}, () => fake);
  const pending = delegation.invoke({ subagent_type: 'marginalia-research-writer', prompt: 'Bounded work' });
  await accepted;
  await delegation.close();
  await assert.rejects(pending, /stopped/);
});

test('native helper output stays under its task and MCP tool names normalize for chat and forum capture', () => {
  const events = []; const parser = new api.SubscriptionEvents('claude', event => events.push(event), () => {});
  parser.accept({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'parent', name: 'Agent', input: { subagent_type: 'general-purpose' } }] } });
  parser.accept({ type: 'stream_event', parent_tool_use_id: 'parent', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'helper draft' } } });
  parser.accept({ type: 'assistant', parent_tool_use_id: 'parent', message: { content: [{ type: 'text', text: 'helper draft' }] } });
  parser.accept({ type: 'assistant', message: { content: [{ type: 'text', text: 'coordinator answer' }, { type: 'tool_use', id: 'mcp', name: 'mcp__marginalia__forum_read', input: {} }] } });
  assert.deepEqual(events.filter(e => e.type === 'textDelta').map(e => e.delta), ['coordinator answer']);
  assert.equal(events[0].toolName, 'task'); assert(events.some(e => e.type === 'toolProgress' && e.toolCallId === 'parent'));
  assert(events.some(e => e.type === 'toolStarted' && e.toolName === 'marginalia_forum_read'));
});
