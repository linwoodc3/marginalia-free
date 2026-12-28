import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import path from 'path';
import { createCodexBridge } from './codexBridge';
import { SubscriptionRuntime, detectSubscriptionRuntime, subscriptionEnvironment } from './subscriptionRuntime';
import { utf8LineSplitter, killGracefully } from './processUtil';
import { KEEP_ORIGINALS_ENV } from './keepOriginals';
import { ORGANIZE_ROOT_ENV } from './organizeFiles';
import type { AgentRuntime, AgentSession, AgentSessionConfig, AgentEventListener, PermissionProfile, PermissionReply, RuntimeStatus } from './types';

type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const string = (value: unknown): string => typeof value === 'string' ? value : '';

/** Gemini's ACP client is line-delimited JSON-RPC over the CLI's stdin/stdout. */
export class AcpProcess {
  private nextId = 1;
  private pending = new Map<number, { resolve: (value: Json) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private stderr = '';
  private stopped = false;
  readonly child: ChildProcessWithoutNullStreams;
  constructor(executable: string, args: string[], cwd: string, env: NodeJS.ProcessEnv,
    private update: (params: Json) => void, private permission: (id: number, params: Json) => void) {
    this.child = spawn(executable, args, { cwd, env, windowsHide: true, stdio: 'pipe' });
    const lines = utf8LineSplitter(line => {
      let message: Json;
      try { message = object(JSON.parse(line)); } catch { this.fail(new Error('Gemini CLI sent an invalid ACP message.')); return; }
      const id = typeof message.id === 'number' ? message.id : undefined;
      if (id !== undefined && !message.method) {
        const entry = this.pending.get(id);
        if (!entry) return;
        clearTimeout(entry.timer); this.pending.delete(id);
        if (message.error) entry.reject(new Error(string(object(message.error).message) || 'Gemini CLI rejected the request.'));
        else entry.resolve(object(message.result));
      } else if (message.method === 'session/update') this.update(object(message.params));
      else if (message.method === 'session/request_permission' && id !== undefined) this.permission(id, object(message.params));
      else if (id !== undefined) this.reply(id, undefined, { code: -32601, message: 'Unsupported client method.' });
    });
    this.child.stdout.on('data', (data: Buffer) => lines.push(data));
    this.child.stderr.on('data', (data: Buffer) => { this.stderr = (this.stderr + data.toString()).slice(-5000); });
    this.child.once('error', error => this.fail(error));
    this.child.once('close', code => { lines.end(); this.fail(new Error(this.stderr.trim().split(/\r?\n/).slice(-3).join(' ') || `Gemini CLI stopped (exit ${code}).`)); });
  }
  private fail(error: Error): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const entry of this.pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.pending.clear();
  }
  request(method: string, params: Json, timeout = 45_000): Promise<Json> {
    if (this.stopped) return Promise.reject(new Error('Gemini CLI is no longer running.'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Gemini CLI did not answer ${method}.`)); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  notify(method: string, params: Json): void {
    if (!this.stopped) this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }
  reply(id: number, result?: Json, error?: Json): void {
    if (!this.stopped) this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, ...(error ? { error } : { result: result ?? {} }) }) + '\n');
  }
  async close(): Promise<void> { this.fail(new Error('Gemini CLI was closed.')); await killGracefully(this.child); }
}

interface Live {
  session: AgentSession;
  emit: AgentEventListener;
  busy: boolean;
  cancelled: boolean;
  process?: AcpProcess;
  bridge?: Awaited<ReturnType<typeof createCodexBridge>>;
  approvals: Map<string, Set<string>>;
  observedTools: string[];
  replaying: boolean;
}

/** Fail closed: only the servers whose calls pass through Marginalia's bridge can run. */
export function geminiAcpPolicy(serverNames: string[]): string {
  return ['[[rule]]', 'toolName = "*"', 'decision = "deny"', 'priority = 998', 'denyMessage = "Use Marginalia guarded tools for files, commands and connectors."',
    ...serverNames.flatMap(name => ['', '[[rule]]', 'toolName = "*"', `mcpName = ${JSON.stringify(name)}`, 'decision = "allow"', 'priority = 999'])].join('\n') + '\n';
}

/** A separate adapter because Gemini CLI speaks ACP rather than Claude or Codex wire formats. */
export class GeminiRuntime implements AgentRuntime {
  readonly id = 'gemini';
  readonly name = 'Gemini CLI';
  private sessions = new Map<string, Live>();
  constructor(private options: () => { path: string; model: string }) {}
  detect(): Promise<RuntimeStatus> { return detectSubscriptionRuntime('gemini', this.options().path); }
  hasSession(id: string): boolean { return this.sessions.has(id); }
  async getState(id: string): Promise<unknown> { return this.get(id).session; }
  private get(id: string): Live { const live = this.sessions.get(id); if (!live) throw new Error(`No Gemini CLI conversation: ${id}`); return live; }
  async start(config: AgentSessionConfig, emit: AgentEventListener): Promise<AgentSession> {
    if (this.sessions.has(config.marginaliaSessionId)) await this.dispose(config.marginaliaSessionId);
    const found = await this.detect();
    if (!found.installed) throw new Error(found.error || 'Gemini CLI was not found.');
    const session: AgentSession = { id: config.marginaliaSessionId, runtimeId: this.id, config, runtimeSessionId: config.resumeRuntimeSessionId || null };
    this.sessions.set(session.id, { session, emit, busy: false, cancelled: false, approvals: new Map(), observedTools: [], replaying: false });
    return session;
  }
  async setModel(id: string, model: { provider: string; modelId: string }): Promise<void> {
    const live = this.get(id);
    if (live.busy) throw new Error('Wait for the current reply to finish.');
    live.session.config.model = model.modelId;
  }
  async send(id: string, prompt: string, attachments: string[] = [], override?: PermissionProfile): Promise<void> {
    const live = this.get(id);
    if (live.busy) throw new Error('A reply is already running.');
    live.busy = true; live.cancelled = false;
    live.observedTools = [];
    const config = live.session.config;
    const profile = override || config.permissionProfile;
    let workDir: string | undefined;
    let ending: 'settled' | 'aborted' | 'error' = 'settled';
    try {
      const found = await this.detect();
      if (!found.installed || !found.executablePath) throw new Error(found.error || 'Gemini CLI was not found.');
      const env: NodeJS.ProcessEnv = { ...subscriptionEnvironment('gemini'),
        MARGINALIA_ANALYSIS_WORKSPACE: config.vaultPath,
        ...(profile === 'readOnly' ? { MARGINALIA_ANALYSIS_READ_ONLY: '1' } : {}),
        ...(config.keepOriginals !== false ? { [KEEP_ORIGINALS_ENV]: '1' } : {}),
        ...(config.organizeFiles !== false ? { [ORGANIZE_ROOT_ENV]: config.vaultPath } : {}) };
      // The bridge checks every MCP call with Marginalia's existing file, command and connector guards.
      const bridge = await createCodexBridge(config, profile, live.emit, live.approvals, provider => {
        if (provider.runtime === 'gemini') return new GeminiRuntime(this.options);
        if (provider.runtime === 'claude' || provider.runtime === 'codex') return new SubscriptionRuntime(provider.runtime, () => ({ path: '', model: 'default', effort: '' }));
        return undefined;
      }, env, { modelLabel: 'gemini', helperRuntime: 'gemini', observeTool: name => live.observedTools.push(name) });
      live.bridge = bridge;
      workDir = await mkdtemp(path.join(config.sessionDir, 'gemini-acp-'));
      const servers = Object.entries(bridge.configs).map(([name, raw]) => {
        const item = object(raw);
        if (typeof item.url === 'string') return { type: 'http', name, url: item.url, headers: Object.entries(object(item.http_headers)).map(([key, value]) => ({ name: key, value: String(value) })) };
        return { name, command: string(item.command), args: Array.isArray(item.args) ? item.args : [], env: Object.entries(object(item.env)).map(([key, value]) => ({ name: key, value: String(value) })) };
      });
      // Admin-tier policy applies only to this child process. Native tools could bypass Marginalia's
      // protected paths, so only the guarded bridge servers may execute tools.
      const policyFile = path.join(workDir, 'marginalia-policy.toml');
      const policy = geminiAcpPolicy(Object.keys(bridge.configs));
      await writeFile(policyFile, policy, { mode: 0o600 });
      const args = ['--acp', '--admin-policy', policyFile, '--allowed-mcp-server-names', ...Object.keys(bridge.configs)];
      if (config.model && config.model !== 'default') args.push('--model', config.model);
      const process = new AcpProcess(found.executablePath, args, config.vaultPath, env,
        params => this.acceptUpdate(live, params), (requestId, params) => this.acceptPermission(live, requestId, params));
      live.process = process;
      const hello = await process.request('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'marginalia', version: '1.0.0' } });
      if (hello.protocolVersion !== 1) throw new Error('Gemini CLI does not support the ACP version Marginalia uses.');
      if (!object(object(hello.agentCapabilities).mcpCapabilities).http && servers.some(s => 'type' in s && s.type === 'http')) throw new Error('This Gemini CLI cannot connect to Marginalia tools over HTTP. Update Gemini CLI.');
      const setup = { cwd: config.vaultPath, mcpServers: servers };
      const resumed = live.session.runtimeSessionId && object(hello.agentCapabilities).loadSession === true;
      live.replaying = Boolean(resumed);
      const opened = await process.request(resumed ? 'session/load' : 'session/new', resumed ? { ...setup, sessionId: live.session.runtimeSessionId } : setup, 90_000);
      live.replaying = false;
      const runtimeSessionId = string(opened.sessionId) || (resumed ? live.session.runtimeSessionId! : '');
      if (!runtimeSessionId) throw new Error('Gemini CLI did not provide a session ID.');
      if (runtimeSessionId !== live.session.runtimeSessionId) { live.session.runtimeSessionId = runtimeSessionId; live.emit({ type: 'sessionStarted', runtimeSessionId }); }
      const instructions = resumed ? `Current access level: ${profile}. Use only Marginalia guarded MCP tools.\n\n` : `${bridge.instructions}\n\nRuntime: Gemini CLI. Use only Marginalia guarded MCP tools for files, commands and connectors. Report actions only after they complete.\n\n`;
      const content: Json[] = [{ type: 'text', text: `${instructions}User request:\n${prompt}` }];
      for (const file of attachments) {
        const mime = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' } as Record<string, string>)[path.extname(file).toLowerCase()];
        if (mime) content.push({ type: 'image', mimeType: mime, data: (await readFile(file)).toString('base64') });
        else content.push({ type: 'text', text: `Attached file (use marginalia_read_file): ${file}` });
      }
      const reply = await process.request('session/prompt', { sessionId: runtimeSessionId, prompt: content }, 60 * 60_000);
      if (reply.stopReason === 'cancelled' || live.cancelled) ending = 'aborted';
    } catch (error) {
      ending = live.cancelled ? 'aborted' : 'error';
      if (!live.cancelled) live.emit({ type: 'runtimeError', message: (error as Error).message });
    } finally {
      live.replaying = false;
      await live.process?.close().catch(() => undefined); live.process = undefined;
      await live.bridge?.close().catch(() => undefined); live.bridge = undefined;
      if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
      live.busy = false;
      live.emit({ type: 'sessionEnded', reason: ending });
    }
  }
  private acceptUpdate(live: Live, params: Json): void {
    if (live.replaying) return;
    const update = object(params.update);
    const kind = string(update.sessionUpdate);
    const content = object(update.content);
    const text = string(content.text);
    if (kind === 'agent_message_chunk' && text) live.emit({ type: 'textDelta', delta: text });
    else if (kind === 'agent_thought_chunk' && text) live.emit({ type: 'thinkingDelta', delta: text });
    else if (kind === 'tool_call' || kind === 'tool_call_update') {
      const toolCallId = string(update.toolCallId);
      const toolName = string(update.title) || string(update.kind) || 'tool';
      if (!toolCallId) return;
      if (kind === 'tool_call') live.emit({ type: 'toolStarted', toolCallId, toolName, args: update.rawInput ?? update.locations ?? {} });
      const status = string(update.status);
      if (status === 'completed' || status === 'failed') {
        const blocks = Array.isArray(update.content) ? update.content.map(item => string(object(object(item).content).text)).filter(Boolean) : [];
        const resultText = blocks.join('\n');
        const completedName = live.observedTools.shift() || toolName;
        live.emit(status === 'completed' ? { type: 'toolCompleted', toolCallId, toolName: completedName, resultText } : { type: 'toolFailed', toolCallId, toolName: completedName, errorText: resultText || `${completedName} failed.` });
      }
    }
  }
  private acceptPermission(live: Live, id: number, _params: Json): void {
    // Native permissions never authorize a path around the guarded host bridge.
    live.process?.reply(id, { outcome: { outcome: 'cancelled' } });
  }
  async respondPermission(id: string, requestId: string, reply: PermissionReply): Promise<void> {
    const live = this.get(id);
    live.bridge?.respond(requestId, reply);
  }
  async cancel(id: string): Promise<void> { const live = this.sessions.get(id); if (!live) return; live.cancelled = true; if (live.process && live.session.runtimeSessionId) live.process.notify('session/cancel', { sessionId: live.session.runtimeSessionId }); }
  async dispose(id: string): Promise<void> { const live = this.sessions.get(id); if (!live) return; await this.cancel(id); await live.process?.close(); await live.bridge?.close(); this.sessions.delete(id); }
}
