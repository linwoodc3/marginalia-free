import { toText } from './toText';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import { augmentedPath } from '../agent/runtimeDetector';
import { killGracefully } from '../agent/processUtil';

import { t } from '../i18n/t';
/**
 * A small MCP client for Settings: Check connectors (tool names) and Inspect
 * (everything a connector offers, and trying a tool by hand). Online servers
 * are called over HTTP with the same headers the agent uses; local ones are
 * started with the same command (already wrapped for Windows) and stopped
 * when the session closes. Sign-ins OpenCode holds (browser sign-in) are not
 * available here, so those servers can't be opened from Settings.
 */

const CLIENT_INFO = { name: 'marginalia-connector-inspector', version: '1.0.0' };
const PROTOCOL_VERSION = '2025-06-18';

/** `{env:NAME}` in a header or setting, as OpenCode writes it; null when the variable isn't set. */
export function resolveEnvRefs(value: string, env: NodeJS.ProcessEnv = process.env): string | null {
  let missing = false;
  const resolved = value.replace(/\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => {
    const found = env[name];
    if (found === undefined || found === '') missing = true;
    return found ?? '';
  });
  return missing ? null : resolved;
}

/** The JSON-RPC reply in an MCP HTTP response, which may be plain JSON or a server-sent event stream. */
export function parseMcpHttpReply(body: string, id: number): Record<string, unknown> | null {
  const candidates = body.trim().startsWith('{') ? [body] : body.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5));
  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.id === id) return parsed;
    } catch { /* not this line */ }
  }
  return null;
}

/** The connector's browser sign-in is held by OpenCode, so Settings can't open it. */
export class NeedsBrowserSignInError extends Error {
  constructor() {
    super(t('This connector signs in through your browser, and only the agent’s engine holds that sign-in. Use it in a conversation instead.'));
    this.name = 'NeedsBrowserSignInError';
  }
}

export interface InitializeResult {
  protocolVersion?: string;
  serverInfo?: { name?: string; title?: string; version?: string };
  capabilities?: Record<string, unknown>;
  instructions?: string;
}

/** One open connection to an MCP server. Always `close()` it. */
export interface McpSession {
  readonly info: InitializeResult;
  request<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<T>;
  close(): Promise<void>;
}

function rpcResult<T>(reply: Record<string, unknown> | null): T {
  const error = reply?.error as { message?: string; code?: number } | undefined;
  if (error) throw new Error(error.message ?? t("The connector refused the request ({0}).", error.code ?? 'error'));
  if (!reply || !('result' in reply)) throw new Error(t('The connector sent no answer.'));
  return reply.result as T;
}

function post(url: URL, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; text: string }> {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const id = (body as { id?: number }).id;
  return new Promise((resolve, reject) => {
    let settled = false;
    const req = send(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Content-Length': payload.length },
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') });
      };
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 20 * 1024 * 1024) { req.destroy(new Error(t('The connector sent more than 20 MB.'))); return; }
        chunks.push(chunk);
        // A streamed reply can stay open; stop once the answer has arrived.
        if (id !== undefined && parseMcpHttpReply(Buffer.concat(chunks).toString('utf8'), id)) { done(); res.destroy(); }
      });
      res.on('end', done);
      res.on('close', done);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(t('The connector did not answer in time.'))));
    req.on('error', (err) => { if (!settled) { settled = true; reject(err); } });
    req.end(payload);
  });
}

async function openRemote(config: Record<string, unknown>, timeoutMs: number): Promise<McpSession> {
  const url = new URL(String(config.url));
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries((config.headers ?? {}) as Record<string, unknown>)) {
    const resolved = resolveEnvRefs(String(value));
    if (resolved === null) throw new Error(t("It needs a setting that isn't available to Obsidian ({0}).", String(value)));
    headers[name] = resolved;
  }
  let nextId = 1;
  const call = async (method: string, params: Record<string, unknown> | undefined, ms: number, notify = false) => {
    const id = notify ? undefined : nextId++;
    const response = await post(url, headers, { jsonrpc: '2.0', ...(id !== undefined ? { id } : {}), method, ...(params ? { params } : {}) }, ms);
    return { response, reply: id === undefined ? null : parseMcpHttpReply(response.text, id) };
  };
  const { response, reply } = await call('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, timeoutMs);
  if ((response.status === 401 || response.status === 403) && !Object.keys(headers).length) throw new NeedsBrowserSignInError();
  if (response.status === 401 || response.status === 403) throw new Error(t("The connector refused the key or token (error {0}).", response.status));
  if (response.status < 200 || response.status >= 300) throw new Error(t("The connector answered with error {0}.", response.status));
  const info = rpcResult<InitializeResult>(reply);
  const session = response.headers['mcp-session-id'];
  if (typeof session === 'string') headers['Mcp-Session-Id'] = session;
  if (info.protocolVersion) headers['MCP-Protocol-Version'] = info.protocolVersion;
  await call('notifications/initialized', undefined, timeoutMs, true).catch(() => undefined);
  return {
    info,
    async request<T>(method: string, params?: Record<string, unknown>, ms = timeoutMs) {
      const { response: r, reply: answer } = await call(method, params ?? {}, ms);
      if (!answer && (r.status < 200 || r.status >= 300)) throw new Error(`The connector answered with error ${r.status}.`);
      return rpcResult<T>(answer);
    },
    async close() {
      // Ending the session is a courtesy; servers time sessions out anyway.
      if (headers['Mcp-Session-Id']) {
        const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
        await new Promise<void>((resolve) => {
          const req = send(url, { method: 'DELETE', headers }, (res) => { res.resume(); res.on('end', () => resolve()); });
          req.setTimeout(3000, () => req.destroy());
          req.on('error', () => resolve());
          req.on('close', () => resolve());
          req.end();
        });
      }
    },
  };
}

async function openLocal(config: Record<string, unknown>, timeoutMs: number): Promise<McpSession> {
  const command = (config.command as unknown[]).map(String);
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries((config.environment ?? {}) as Record<string, unknown>)) {
    environment[name] = resolveEnvRefs(String(value)) ?? '';
  }
  const child: ChildProcessWithoutNullStreams = spawn(command[0], command.slice(1), {
    env: { ...process.env, PATH: augmentedPath(), Path: augmentedPath(), ...environment },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let buffer = '';
  let stderr = '';
  let exitError: Error | null = null;
  let nextId = 1;
  const pending = new Map<number, { resolve: (reply: Record<string, unknown>) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const failAll = (err: Error) => {
    exitError ??= err;
    for (const [id, p] of pending) { clearTimeout(p.timer); p.reject(err); pending.delete(id); }
  };
  const detail = () => (stderr.trim() ? ` ${stderr.trim().slice(-300)}` : '');
  child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-4000); });
  child.on('error', (err) => failAll(new Error(t("Could not start it: {0}", err.message))));
  child.on('exit', (code) => failAll(new Error(t("It stopped{0}.{1}", code !== null ? t(" with code {0}", code) : '', detail()))));
  child.stdin.on('error', () => undefined);
  child.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let message: Record<string, unknown>;
      try { message = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
      const waiting = typeof message.id === 'number' && !('method' in message) ? pending.get(message.id) : undefined;
      if (waiting) {
        clearTimeout(waiting.timer);
        pending.delete(message.id as number);
        waiting.resolve(message);
      } else if (typeof message.method === 'string' && message.id !== undefined) {
        // The server asked us something (sampling, roots…). Say no, so it doesn't wait forever.
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: t('Not supported by this inspector.') } })}\n`);
      }
    }
  });
  const send = (method: string, params: Record<string, unknown> | undefined, ms: number): Promise<Record<string, unknown>> => {
    if (exitError) return Promise.reject(exitError);
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(t("It did not answer within {0} seconds.{1}", Math.round(ms / 1000), detail()))); }, ms);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })}\n`);
    });
  };
  const close = async () => { failAll(new Error('Closed.')); if (child.exitCode === null) await killGracefully(child, 1000); };
  try {
    const info = rpcResult<InitializeResult>(await send('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, timeoutMs));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    return {
      info,
      async request<T>(method: string, params?: Record<string, unknown>, ms = timeoutMs) {
        return rpcResult<T>(await send(method, params ?? {}, ms));
      },
      close,
    };
  } catch (err) {
    await close();
    throw err;
  }
}

/** Opens a session to a connector, from its OpenCode config. */
export async function openConnectorSession(config: Record<string, unknown>, timeoutMs = 30_000): Promise<McpSession> {
  if (config.type === 'remote' && typeof config.url === 'string') return openRemote(config, timeoutMs);
  if (config.type === 'local' && Array.isArray(config.command) && config.command.length > 0) return openLocal(config, timeoutMs);
  throw new Error(t('This connector has no address or command.'));
}

/** Every page of a list method (`tools/list`, `resources/list`…). Stops at 50 pages. */
export async function listAll<T>(session: McpSession, method: string, key: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page += 1) {
    const result = await session.request<Record<string, unknown>>(method, cursor ? { cursor } : {});
    const list = result[key];
    if (Array.isArray(list)) items.push(...(list as T[]));
    cursor = typeof result.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
    if (!cursor) break;
  }
  return items;
}

/** Tool names, or null when the server signs in through the browser and only OpenCode holds that sign-in. */
export async function listConnectorTools(config: Record<string, unknown>, timeoutMs = 30_000): Promise<string[] | null> {
  let session: McpSession;
  try {
    session = await openConnectorSession(config, timeoutMs);
  } catch (err) {
    if (err instanceof NeedsBrowserSignInError) return null;
    throw err;
  }
  try {
    const tools = await listAll<{ name?: unknown }>(session, 'tools/list', 'tools');
    return tools.map((tool) => toText(tool.name ?? '')).filter(Boolean).sort();
  } finally {
    await session.close();
  }
}
