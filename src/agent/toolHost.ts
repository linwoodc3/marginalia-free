import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { randomBytes, timingSafeEqual } from 'crypto';
import path from 'path';
import type { UtilityChild, UtilityProcessApi } from './electronUtility';

/**
 * Runs Marginalia's own stdio tool servers (marginalia-analysis-mcp.cjs and
 * the others in HOSTED_SCRIPTS) inside Obsidian, with no Node.js installed,
 * and hands agents a localhost URL for each one.
 *
 * Each registered server gets its own Electron utility process (Obsidian's own
 * Node) started through marginalia-tool-shim.cjs, which feeds the server's
 * stdin from messages, so the server code and its per-session environment are
 * exactly what OpenCode would have started with `node`. One HTTP gateway in
 * Obsidian's window carries MCP's Streamable HTTP requests to the right
 * process and returns each reply as JSON.
 *
 * - Bound to 127.0.0.1 only; each server has its own random token (Bearer).
 * - Requests with a browser Origin or a Host other than 127.0.0.1:<port> are
 *   refused, so a web page cannot reach the tools (DNS rebinding included).
 * - A server process starts on the first request and stops after
 *   IDLE_MS with nothing in flight; the next request starts it again and
 *   replays the client's initialize, so a long-lived agent never notices.
 */

export const HOSTED_SCRIPTS = new Set(['marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'team-mcp.cjs', 'codex-tools.cjs']);
const IDLE_MS = 15 * 60_000;
const MAX_BODY = 64 * 1024 * 1024;

export interface StdioServerSpec { command: string; args: string[]; env?: Record<string, string>; cwd?: string }
export interface HostedServer { url: string; headers: Record<string, string> }

interface Pending { resolve: (message: Record<string, unknown>) => void }
interface Entry {
  id: string;
  token: Buffer;
  spec: StdioServerSpec;
  child: UtilityChild | null;
  pending: Map<string, Pending>;
  stdout: string;
  stderr: string;
  init: string | null;
  initialized: string | null;
  lastUsed: number;
  replays: number;
  /** Lines held until the server's process says it is listening. */
  queue: string[] | null;
}

/** True when `spec` starts one of Marginalia's own tool server scripts with Node. */
export function isHostableSpec(spec: StdioServerSpec): boolean {
  const script = spec.args[0];
  if (!script || !HOSTED_SCRIPTS.has(path.basename(script))) return false;
  const runner = path.basename(spec.command).toLowerCase();
  return runner === 'node' || runner === 'node.exe' || spec.command === process.execPath;
}

/**
 * The line that says why a tool server stopped. A Node crash ends with a bare
 * "Node.js v24.x" line after the stack, so the last line alone hides the cause
 * (seen live on Windows). Prefers the error line plus the first place it
 * happened; otherwise the last meaningful line.
 */
export function crashReason(stderr: string): string | undefined {
  const lines = stderr.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim() && !/^Node\.js v\d/.test(line.trim()) && !/^\s*\^+\s*$/.test(line));
  const errorAt = lines.findIndex((line) => /^(\[[^\]]+\]\s*)?(Uncaught\s+)?([A-Z]\w*Error|Error)(\s*\[[A-Z_]+\])?:/.test(line.trim()));
  if (errorAt === -1) return lines.pop()?.trim();
  const where = lines.slice(errorAt + 1).find((line) => /^\s+at\s/.test(line));
  return `${lines[errorAt].trim()}${where ? ` (${where.trim()})` : ''}`.slice(0, 600);
}

export class ToolHost {
  private server: Server | null = null;
  private port = 0;
  private entries = new Map<string, Entry>();
  private reaper: ReturnType<typeof setInterval> | null = null;

  /** onCrash: told whenever a server process stops on its own, with why and the end of what it printed, so Marginalia's error report has it whichever engine was talking to it. */
  constructor(private readonly api: UtilityProcessApi, private readonly shimPath: string, private readonly onCrash?: (server: string, reason: string, stderrTail: string) => void) {}

  get ready(): boolean { return this.port > 0; }

  async start(): Promise<void> {
    if (this.server) return;
    const server = createServer((req, res) => { void this.handle(req, res); });
    // A tool call may run up to an hour (run_python); never cut a request off.
    server.requestTimeout = 0;
    server.headersTimeout = 60_000;
    server.keepAliveTimeout = 65_000;
    this.server = server;
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()); });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('The Marginalia tool host has no address.');
    this.port = address.port;
    this.reaper = setInterval(() => this.reapIdle(), 60_000);
  }

  stop(): void {
    if (this.reaper) clearInterval(this.reaper);
    this.reaper = null;
    for (const entry of this.entries.values()) this.stopChild(entry, 'Marginalia is shutting down.');
    this.entries.clear();
    this.server?.closeAllConnections?.();
    this.server?.close();
    this.server = null;
    this.port = 0;
  }

  /** A URL and headers for `spec`, or null when the host isn't running or `spec` isn't one of Marginalia's servers. */
  register(spec: StdioServerSpec): HostedServer | null {
    if (!this.ready || !isHostableSpec(spec)) return null;
    const id = randomBytes(12).toString('hex');
    const token = randomBytes(24).toString('hex');
    this.entries.set(id, { id, token: Buffer.from(token), spec, child: null, pending: new Map(), stdout: '', stderr: '', init: null, initialized: null, lastUsed: Date.now(), replays: 0, queue: null });
    return { url: `http://127.0.0.1:${this.port}/mcp/${id}`, headers: { Authorization: `Bearer ${token}` } };
  }

  /** Number of registered servers and how many have a running process (Settings and tests). */
  status(): { registered: number; running: number; port: number } {
    return { registered: this.entries.size, running: [...this.entries.values()].filter((e) => e.child).length, port: this.port };
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      if (req.headers.origin || req.headers.host !== `127.0.0.1:${this.port}`) return void res.writeHead(403).end();
      const match = /^\/mcp\/([0-9a-f]{24})$/.exec((req.url ?? '').split('?')[0]);
      const entry = match ? this.entries.get(match[1]) : undefined;
      if (!entry) return void res.writeHead(404).end();
      const auth = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''));
      const given = Buffer.from(auth?.[1] ?? '');
      if (given.length !== entry.token.length || !timingSafeEqual(given, entry.token)) return void res.writeHead(401).end();
      if (req.method === 'DELETE') { this.stopChild(entry, 'The agent closed this tool connection.'); return void res.writeHead(200).end(); }
      // No server-initiated stream: the tool servers only answer requests.
      if (req.method !== 'POST') return void res.writeHead(405, { Allow: 'POST, DELETE' }).end();
      const body = await readBody(req);
      let parsed: unknown;
      try { parsed = JSON.parse(body); } catch { return void json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
      const batch = Array.isArray(parsed);
      const messages = (batch ? parsed : [parsed]) as Record<string, unknown>[];
      const replies = await Promise.all(messages.map((message) => this.forward(entry, message)));
      const answered = replies.filter((r): r is Record<string, unknown> => r !== null);
      if (!answered.length) return void res.writeHead(202).end();
      json(res, 200, batch ? answered : answered[0]);
    } catch (error) {
      if (!res.headersSent) json(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: (error as Error).message } });
    }
  }

  /** Sends one JSON-RPC message to the server process; resolves with its reply, or null for a notification. */
  private forward(entry: Entry, message: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    entry.lastUsed = Date.now();
    const line = JSON.stringify(message);
    const isRequest = typeof message.method === 'string' && message.id !== undefined && message.id !== null;
    if (message.method === 'initialize') entry.init = line;
    if (message.method === 'notifications/initialized') entry.initialized = line;
    const fresh = !entry.child;
    this.ensureChild(entry);
    // A restarted server needs the handshake the client already did.
    if (fresh && entry.init && message.method !== 'initialize') {
      const replayId = `__marginalia_replay_${++entry.replays}`;
      const init = JSON.parse(entry.init) as Record<string, unknown>;
      entry.pending.set(JSON.stringify(replayId), { resolve: () => undefined });
      this.write(entry, `${JSON.stringify({ ...init, id: replayId })}\n`);
      if (entry.initialized) this.write(entry, `${entry.initialized}\n`);
    }
    if (!isRequest) {
      this.write(entry, `${line}\n`);
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      entry.pending.set(JSON.stringify(message.id), { resolve });
      this.write(entry, `${line}\n`);
    });
  }

  private write(entry: Entry, text: string): void {
    if (entry.queue) entry.queue.push(text);
    else entry.child?.postMessage({ stdin: text });
  }

  private ensureChild(entry: Entry): UtilityChild {
    if (entry.child) return entry.child;
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) if (typeof value === 'string') env[key] = value;
    Object.assign(env, entry.spec.env ?? {});
    // Obsidian's binary cannot act as Node; nothing in the hosted server may try to.
    delete env.ELECTRON_RUN_AS_NODE;
    env.MARGINALIA_TOOL_HOST = '1';
    // An installed Node, when there is one, for the few helpers that must start a separate process.
    if (path.isAbsolute(entry.spec.command) && entry.spec.command !== process.execPath) env.MARGINALIA_NODE_EXECUTABLE = entry.spec.command;
    const child = this.api.fork(this.shimPath, [entry.spec.args[0], ...entry.spec.args.slice(1)], {
      env, stdio: 'pipe', serviceName: `Marginalia tools (${path.basename(entry.spec.args[0], '.cjs')})`,
      ...(entry.spec.cwd ? { cwd: entry.spec.cwd } : {}),
    });
    entry.child = child;
    entry.stdout = '';
    entry.stderr = '';
    entry.queue = [];
    child.on('message', (message) => {
      if (entry.child !== child || (message as { ready?: boolean } | null)?.ready !== true || !entry.queue) return;
      const held = entry.queue;
      entry.queue = null;
      for (const text of held) child.postMessage({ stdin: text });
    });
    child.stdout?.on('data', (chunk: Buffer | string) => this.onStdout(entry, child, String(chunk)));
    child.stderr?.on('data', (chunk: Buffer | string) => { entry.stderr = (entry.stderr + String(chunk)).slice(-8000); });
    child.on('exit', (code) => {
      if (entry.child !== child) return;
      entry.child = null;
      entry.queue = null;
      const reason = crashReason(entry.stderr);
      const text = `The Marginalia tool server stopped (exit code ${code})${reason ? `: ${reason}` : ''}. Try the step again.`;
      try { this.onCrash?.(path.basename(entry.spec.args[0] ?? 'server', '.cjs'), text, entry.stderr.trim().split(/\r?\n/).slice(-15).join('\n')); } catch { /* reporting must never break the host */ }
      this.failPending(entry, text);
    });
    return child;
  }

  private onStdout(entry: Entry, child: UtilityChild, chunk: string): void {
    if (entry.child !== child) return;
    entry.stdout += chunk;
    for (let end = entry.stdout.indexOf('\n'); end !== -1; end = entry.stdout.indexOf('\n')) {
      const line = entry.stdout.slice(0, end).trim();
      entry.stdout = entry.stdout.slice(end + 1);
      if (!line.startsWith('{')) continue;
      let message: Record<string, unknown>;
      try { message = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
      if (message.id === undefined || message.id === null) continue;
      const key = JSON.stringify(message.id);
      const waiting = entry.pending.get(key);
      if (!waiting) continue;
      entry.pending.delete(key);
      entry.lastUsed = Date.now();
      waiting.resolve(message);
    }
  }

  private failPending(entry: Entry, text: string): void {
    for (const [key, waiting] of entry.pending) waiting.resolve({ jsonrpc: '2.0', id: JSON.parse(key), error: { code: -32000, message: text } });
    entry.pending.clear();
  }

  private stopChild(entry: Entry, reason: string): void {
    const child = entry.child;
    entry.child = null;
    entry.queue = null;
    this.failPending(entry, reason);
    if (!child) return;
    // Closing stdin lets the server clean up its sandbox; the kill is the fallback.
    try { child.postMessage({ end: true }); } catch { /* already gone */ }
    setTimeout(() => { try { child.kill(); } catch { /* already gone */ } }, 5_000);
  }

  private reapIdle(): void {
    const now = Date.now();
    for (const entry of this.entries.values()) {
      if (entry.child && entry.pending.size === 0 && now - entry.lastUsed > IDLE_MS) this.stopChild(entry, 'Stopped while idle.');
    }
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new Error('Request too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) }).end(text);
}

// ---------------------------------------------------------------------------
// The plugin's one host, and the per-runtime config rewrites that use it
// ---------------------------------------------------------------------------

let activeHost: ToolHost | null = null;

export function setActiveToolHost(host: ToolHost | null): void { activeHost = host; }
export function activeToolHost(): ToolHost | null { return activeHost; }

/** OpenCode: rewrites Marginalia's own `local` servers in a finished config to hosted `remote` ones. */
export function hostOpenCodeConfig(configJson: string, host: ToolHost | null = activeHost): string {
  if (!host?.ready) return configJson;
  const config = JSON.parse(configJson) as { mcp?: Record<string, Record<string, unknown>> };
  let changed = false;
  for (const [name, server] of Object.entries(config.mcp ?? {})) {
    if (server.type !== 'local' || !Array.isArray(server.command) || server.command.length < 2) continue;
    const [command, ...args] = server.command as string[];
    const hosted = host.register({ command, args, env: server.environment as Record<string, string> | undefined, cwd: workspaceOf(server.environment) });
    if (!hosted) continue;
    config.mcp![name] = { type: 'remote', url: hosted.url, headers: hosted.headers, oauth: false, enabled: server.enabled !== false, ...(server.timeout ? { timeout: server.timeout } : {}) };
    changed = true;
  }
  return changed ? JSON.stringify(config) : configJson;
}

/** Claude Code / Codex (Claude's mcpServers shape): hosted `http` servers in place of Marginalia's own `stdio` ones. */
export function hostClaudeServers(servers: Record<string, any>, host: ToolHost | null = activeHost): Record<string, any> {
  if (!host?.ready) return servers;
  for (const [name, raw] of Object.entries(servers)) {
    const server = raw as { type?: unknown; command?: unknown; args?: unknown; env?: Record<string, string>; timeout?: unknown } | null;
    if (server?.type !== 'stdio' || typeof server.command !== 'string' || !Array.isArray(server.args)) continue;
    const hosted = host.register({ command: server.command, args: (server.args as unknown[]).map(String), env: server.env, cwd: workspaceOf(server.env) });
    if (hosted) servers[name] = { type: 'http', url: hosted.url, headers: hosted.headers, ...(server.timeout ? { timeout: server.timeout } : {}) };
  }
  return servers;
}

function workspaceOf(env: unknown): string | undefined {
  const workspace = (env as Record<string, string> | undefined)?.MARGINALIA_ANALYSIS_WORKSPACE;
  return typeof workspace === 'string' && workspace ? workspace : undefined;
}
