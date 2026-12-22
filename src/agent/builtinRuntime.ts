import type { ClientRequest, IncomingMessage } from 'http';
import { explainNetworkError, isCertificateError, modelUrlProblem, openRequest, readNetworkConfig, trustSystemCertificatesNow } from './network';
import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { randomBytes } from 'crypto';
import { createCodexBridge } from './codexBridge';
import { augmentedPath } from './runtimeDetector';
import { KEEP_ORIGINALS_ENV } from './keepOriginals';
import { ORGANIZE_ROOT_ENV } from './organizeFiles';
import type { AgentEventListener, AgentRuntime, AgentSession, AgentSessionConfig, PermissionProfile, PermissionReply, RuntimeStatus } from './types';
import type { ProviderConfig } from '../types';

/**
 * Marginalia's built-in engine: nothing to download. It talks to the
 * person's model provider directly (Anthropic Messages, or any
 * OpenAI-compatible chat endpoint: OpenAI, Google Gemini, an organization's
 * gateway, a local model server) and runs Marginalia's own tools through the
 * same guarded bridge the Codex engine uses (codexBridge.ts): file reads and
 * edits, approval cards, keep-originals, protected files, connectors, and
 * the tool server on Obsidian's own Node (toolHost.ts).
 *
 * One bridge per turn, like Codex, so a one-turn access change (Plan First)
 * applies. The conversation is kept in memory and saved under sessionDir so a
 * conversation reopened later continues.
 */

type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; mime: string; data: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; text: string; isError: boolean };
interface Message { role: 'user' | 'assistant'; content: Block[] }
interface ToolSpec { name: string; server: string; tool: string; description: string; schema: Record<string, unknown>; display: string }
interface ModelTurn { text: string; calls: { id: string; name: string; input: Record<string, unknown> }[] }
interface AnthropicEvent {
  type?: string;
  index?: number;
  content_block?: { type?: string; id: string; name: string };
  delta?: { type?: string; text?: string; partial_json?: string };
  error?: { message?: string };
}
interface OpenAiEvent {
  error?: { message?: string };
  choices?: { finish_reason?: string | null; delta?: {
    content?: string;
    tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
  } }[];
}

interface Live {
  session: AgentSession;
  emit: AgentEventListener;
  history: Message[];
  busy: boolean;
  cancelled: boolean;
  abort: (() => void) | null;
  bridge: Awaited<ReturnType<typeof createCodexBridge>> | null;
  approvals: Map<string, Set<string>>;
  file: string;
}

const MAX_STEPS = 60;
const MAX_TOOL_TEXT = 60_000;
/** Older tool results are shortened once the conversation passes this many characters. */
const HISTORY_BUDGET = 600_000;
const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

const BUILTIN_GUIDANCE = `
Runtime: Marginalia built in (no separate program). Your tools: Read, Write, Edit, List, WebFetch and TodoWrite for files and planning, and Bash for commands in this computer's shell (cmd on Windows, sh on macOS and Linux). Each goes through Marginalia's approval cards, shell guard and keep-originals rules, and the marginalia_* tools: marginalia_read_file reads Word, PDF, Excel, PowerPoint, LibreOffice and email files; marginalia_make_document creates Word, Excel, PowerPoint and PDF files; marginalia_load_skill loads a skill by name. Shell commands require an external engine. In Ask First, attempt the guarded call so the person sees an approval card; never claim access is impossible. Only claim actions that actually completed.`;

export class BuiltinRuntime implements AgentRuntime {
  readonly id = 'builtin';
  readonly name = 'Marginalia (built in)';
  private sessions = new Map<string, Live>();

  async detect(): Promise<RuntimeStatus> {
    return { installed: true, executablePath: null, version: 'built in' };
  }

  hasSession(id: string): boolean { return this.sessions.has(id); }

  async start(config: AgentSessionConfig, onEvent: AgentEventListener): Promise<AgentSession> {
    if (config.provider.runtime) throw new Error('The built-in engine uses an AI service you connect in Settings, not a Claude or ChatGPT app sign-in.');
    const runtimeSessionId = config.resumeRuntimeSessionId || `builtin-${randomBytes(9).toString('hex')}`;
    const file = path.join(config.sessionDir, 'builtin', `${runtimeSessionId.replace(/[^A-Za-z0-9_-]/g, '')}.json`);
    let history: Message[] = [];
    if (config.resumeRuntimeSessionId) {
      try { history = JSON.parse(await readFile(file, 'utf8')) as Message[]; } catch { history = []; }
    }
    const session: AgentSession = { id: config.marginaliaSessionId, runtimeId: this.id, config, runtimeSessionId };
    this.sessions.set(session.id, { session, emit: onEvent, history, busy: false, cancelled: false, abort: null, bridge: null, approvals: new Map(), file });
    onEvent({ type: 'sessionStarted', runtimeSessionId });
    return session;
  }

  async setModel(id: string, model: { provider: string; modelId: string }): Promise<void> {
    const live = this.get(id);
    if (live.busy) throw new Error('Wait for the current reply to finish.');
    if (model.provider && model.provider !== live.session.config.provider.id) throw new Error('Start a new chat to switch to a different AI service.');
    live.session.config.model = model.modelId;
  }

  async respondPermission(id: string, requestId: string, reply: PermissionReply): Promise<void> {
    this.get(id).bridge?.respond(requestId, reply);
  }

  async cancel(id: string): Promise<void> {
    const live = this.sessions.get(id);
    if (!live) return;
    live.cancelled = true;
    live.abort?.();
    await live.bridge?.close().catch(() => undefined);
  }

  async dispose(id: string): Promise<void> {
    await this.cancel(id);
    this.sessions.delete(id);
  }

  stopAllNow(): void { for (const live of this.sessions.values()) { live.cancelled = true; live.abort?.(); } }

  async send(id: string, prompt: string, attachments: string[] = [], permissionOverride?: PermissionProfile): Promise<void> {
    const live = this.get(id);
    if (live.busy) throw new Error('A reply is already running.');
    live.busy = true; live.cancelled = false;
    const config = live.session.config;
    const profile = permissionOverride ?? config.permissionProfile;
    let failure: string | null = null;
    let statusCode: number | undefined;
    try {
      live.history.push({ role: 'user', content: await userContent(prompt, attachments) });
      const environment: NodeJS.ProcessEnv = {
        ...process.env, PATH: augmentedPath(),
        ...(config.keepOriginals !== false ? { [KEEP_ORIGINALS_ENV]: '1' } : {}),
        ...(config.organizeFiles !== false ? { [ORGANIZE_ROOT_ENV]: config.vaultPath } : {}),
        MARGINALIA_ANALYSIS_WORKSPACE: config.vaultPath,
        ...(profile === 'readOnly' ? { MARGINALIA_ANALYSIS_READ_ONLY: '1' } : {}),
      };
      live.bridge = await createCodexBridge({ ...config, permissionProfile: profile }, profile, live.emit, live.approvals, () => undefined, environment, { modelLabel: 'marginalia', allowDelegation: false });
      if (live.cancelled) return;
      const tools = toolSpecs(live.bridge.catalogs());
      const system = `${live.bridge.instructions}\n${BUILTIN_GUIDANCE}`;
      for (let step = 0; step < MAX_STEPS && !live.cancelled; step++) {
        compactHistory(live);
        const turn = await callModel(config.provider, config.model, system, live.history, tools, (delta) => live.emit({ type: 'textDelta', delta }), (abort) => { live.abort = abort; });
        live.abort = null;
        if (live.cancelled) break;
        live.history.push({ role: 'assistant', content: [...(turn.text ? [{ type: 'text' as const, text: turn.text }] : []), ...turn.calls.map((c) => ({ type: 'tool_use' as const, id: c.id, name: c.name, input: c.input }))] });
        if (!turn.calls.length) break;
        const results: Block[] = [];
        for (const call of turn.calls) {
          if (live.cancelled) break;
          results.push(await this.runTool(live, tools, call));
        }
        live.history.push({ role: 'user', content: results });
        if (step === MAX_STEPS - 1) failure = `Stopped after ${MAX_STEPS} steps. Ask me to continue if there is more to do.`;
      }
    } catch (error) {
      if (!live.cancelled) {
        failure = (error as Error).message;
        statusCode = (error as { statusCode?: number }).statusCode;
      }
    } finally {
      live.abort = null;
      const bridge = live.bridge;
      live.bridge = null;
      await bridge?.close().catch(() => undefined);
      await this.save(live).catch(() => undefined);
      live.busy = false;
      if (failure && !live.cancelled) live.emit({ type: 'runtimeError', message: failure, ...(statusCode ? { statusCode, isRetryable: statusCode === 429 || statusCode >= 500 } : {}) });
      live.emit({ type: 'sessionEnded', reason: live.cancelled ? 'aborted' : failure ? 'error' : 'settled' });
    }
  }

  private async runTool(live: Live, tools: ToolSpec[], call: { id: string; name: string; input: Record<string, unknown> }): Promise<Block> {
    const spec = tools.find((t) => t.name === call.name);
    live.emit({ type: 'toolStarted', toolCallId: call.id, toolName: spec?.display ?? call.name, args: call.input });
    if (!spec || !live.bridge) {
      const text = `There is no tool named ${call.name}.`;
      live.emit({ type: 'toolFailed', toolCallId: call.id, toolName: call.name, errorText: text });
      return { type: 'tool_result', id: call.id, text, isError: true };
    }
    try {
      const result = await live.bridge.invoke({ server: spec.server, method: 'tools/call', params: { name: spec.tool, arguments: call.input } }) as { isError?: boolean; content?: { type: string; text?: string }[] };
      const text = (result?.content ?? []).map((part) => part.type === 'text' ? part.text ?? '' : `[${part.type} returned]`).join('\n').slice(0, MAX_TOOL_TEXT) || '(no output)';
      if (result?.isError) live.emit({ type: 'toolFailed', toolCallId: call.id, toolName: spec.display, errorText: text });
      else {
        live.emit({ type: 'toolCompleted', toolCallId: call.id, toolName: spec.display, resultText: text });
        if ((spec.tool === 'Write' || spec.tool === 'Edit') && typeof call.input.file_path === 'string') live.emit({ type: 'fileChanged', path: call.input.file_path, kind: spec.tool === 'Write' ? 'write' : 'edit' });
      }
      return { type: 'tool_result', id: call.id, text, isError: Boolean(result?.isError) };
    } catch (error) {
      const text = (error as Error).message;
      live.emit({ type: 'toolFailed', toolCallId: call.id, toolName: spec.display, errorText: text });
      return { type: 'tool_result', id: call.id, text, isError: true };
    }
  }

  private async save(live: Live): Promise<void> {
    await mkdir(path.dirname(live.file), { recursive: true });
    await writeFile(live.file, JSON.stringify(live.history), { mode: 0o600 });
  }

  private get(id: string): Live {
    const live = this.sessions.get(id);
    if (!live) throw new Error('This conversation is not running in the built-in engine.');
    return live;
  }
}

async function userContent(prompt: string, attachments: string[]): Promise<Block[]> {
  const content: Block[] = [{ type: 'text', text: prompt }];
  for (const file of attachments) {
    const mime = IMAGE_TYPES[path.extname(file).toLowerCase()];
    if (mime) content.push({ type: 'image', mime, data: (await readFile(file)).toString('base64') });
    else content.push({ type: 'text', text: `Attached file (read it with marginalia_read_file): ${file}` });
  }
  return content;
}

/** Tool names models accept: letters, digits, _ and -, at most 64 characters, all different. */
export function toolSpecs(catalogs: Map<string, { name: string; description?: string; inputSchema?: unknown }[]>): ToolSpec[] {
  const specs: ToolSpec[] = [];
  const used = new Set<string>();
  for (const [server, tools] of catalogs) {
    for (const tool of tools) {
      const base = server === 'marginalia_host' ? tool.name : `${server}_${tool.name}`;
      let name = base.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
      for (let n = 2; used.has(name); n++) name = `${base.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60)}_${n}`;
      used.add(name);
      const schema = (tool.inputSchema && typeof tool.inputSchema === 'object' ? tool.inputSchema : { type: 'object', properties: {} }) as Record<string, unknown>;
      specs.push({ name, server, tool: tool.name, description: (tool.description ?? '').slice(0, 4000), schema: { ...schema, type: 'object' }, display: server === 'marginalia_host' ? tool.name : `${server}_${tool.name}` });
    }
  }
  return specs;
}

/** Keeps a long conversation within the model's reach: older tool results are shortened first. */
function compactHistory(live: Live): void {
  const size = () => JSON.stringify(live.history).length;
  if (size() <= HISTORY_BUDGET) return;
  for (const message of live.history.slice(0, -4)) {
    for (const block of message.content) if (block.type === 'tool_result' && block.text.length > 500) block.text = `${block.text.slice(0, 400)}\n[Earlier result shortened to save space.]`;
    if (size() <= HISTORY_BUDGET) break;
  }
  live.emit({ type: 'contextCompacted', overflow: false });
}

// ---------------------------------------------------------------------------
// Provider calls (streaming, over Node's http/https: no browser CORS limits)
// ---------------------------------------------------------------------------

export function chatEndpoint(provider: ProviderConfig): { url: string; protocol: 'anthropic' | 'openai' } {
  const base = provider.baseUrl.trim().replace(/\/+$/, '');
  if (provider.apiType === 'anthropic-messages') return { url: `${base}/messages`, protocol: 'anthropic' };
  // Gemini's OpenAI-compatible endpoint sits under /openai on the same base.
  if (provider.apiType === 'google-generative-ai') return { url: `${base.replace(/\/openai$/, '')}/openai/chat/completions`, protocol: 'openai' };
  return { url: `${base}/chat/completions`, protocol: 'openai' };
}

export async function callModel(provider: ProviderConfig, model: string, system: string, history: Message[], tools: ToolSpec[], onText: (delta: string) => void, setAbort: (abort: () => void) => void): Promise<ModelTurn> {
  const { url, protocol } = chatEndpoint(provider);
  if (protocol === 'anthropic') {
    const body = { model, max_tokens: 16000, stream: true, system, messages: history.map(toAnthropic), tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })) };
    const headers = { 'x-api-key': provider.apiKey, 'anthropic-version': '2023-06-01' };
    const turn: ModelTurn = { text: '', calls: [] };
    const partial = new Map<number, { id: string; name: string; json: string }>();
    let completed = false;
    await streamPost<AnthropicEvent>(url, headers, body, setAbort, (event) => {
      if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use' && event.index !== undefined) partial.set(event.index, { id: event.content_block.id, name: event.content_block.name, json: '' });
      else if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta' && typeof event.delta.text === 'string') { turn.text += event.delta.text; onText(event.delta.text); }
      else if (event.type === 'content_block_delta' && event.delta?.type === 'input_json_delta' && event.index !== undefined) { const p = partial.get(event.index); if (p) p.json += event.delta.partial_json ?? ''; }
      else if (event.type === 'message_stop') completed = true;
      else if (event.type === 'error') throw providerError(String(event.error?.message ?? 'The AI service reported an error.'));
    });
    if (!completed) throw providerError('The AI service stopped before finishing its reply. Try again.');
    for (const p of partial.values()) turn.calls.push({ id: p.id, name: p.name, input: parseArgs(p.json) });
    return turn;
  }
  const body = {
    model, stream: true,
    messages: [{ role: 'system', content: system }, ...history.flatMap(toOpenAi)],
    ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}),
  };
  const turn: ModelTurn = { text: '', calls: [] };
  const partial = new Map<number, { id: string; name: string; json: string }>();
  let completed = false;
  const streamDone = await streamPost<OpenAiEvent>(url, provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}, body, setAbort, (event) => {
    if (event.error) throw providerError(String(event.error.message ?? 'The AI service reported an error.'));
    if (event.choices?.[0]?.finish_reason) completed = true;
    const delta = event.choices?.[0]?.delta;
    if (!delta) return;
    if (typeof delta.content === 'string' && delta.content) { turn.text += delta.content; onText(delta.content); }
    for (const call of delta.tool_calls ?? []) {
      const index = call.index ?? 0;
      const p = partial.get(index) ?? { id: call.id ?? `call_${randomBytes(6).toString('hex')}`, name: '', json: '' };
      if (call.id) p.id = call.id;
      if (call.function?.name) p.name += call.function.name;
      if (call.function?.arguments) p.json += call.function.arguments;
      partial.set(index, p);
    }
  });
  if (!completed && !streamDone) throw providerError('The AI service stopped before finishing its reply. Try again.');
  for (const p of partial.values()) turn.calls.push({ id: p.id, name: p.name, input: parseArgs(p.json) });
  return turn;
}

function parseArgs(json: string): Record<string, unknown> {
  if (!json.trim()) return {};
  let value: unknown;
  try { value = JSON.parse(json); } catch { throw new Error('The AI service sent an incomplete tool request. Try again.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The AI service sent invalid tool arguments. Try again.');
  return value as Record<string, unknown>;
}

function toAnthropic(message: Message): Record<string, unknown> {
  return { role: message.role, content: message.content.map((b) => {
    if (b.type === 'text') return { type: 'text', text: b.text };
    if (b.type === 'image') return { type: 'image', source: { type: 'base64', media_type: b.mime, data: b.data } };
    if (b.type === 'tool_use') return { type: 'tool_use', id: b.id, name: b.name, input: b.input };
    return { type: 'tool_result', tool_use_id: b.id, content: b.text, ...(b.isError ? { is_error: true } : {}) };
  }) };
}

function toOpenAi(message: Message): Record<string, unknown>[] {
  if (message.role === 'assistant') {
    const text = message.content.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('');
    const calls = message.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
    return [{ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })) } : {}) }];
  }
  const results = message.content.filter((b): b is Extract<Block, { type: 'tool_result' }> => b.type === 'tool_result');
  if (results.length) return results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.text }));
  const parts = message.content.map((b) => b.type === 'image' ? { type: 'image_url', image_url: { url: `data:${b.mime};base64,${b.data}` } } : { type: 'text', text: b.type === 'text' ? b.text : '' });
  return [{ role: 'user', content: parts.every((p) => p.type === 'text') ? parts.map((p) => (p as { text: string }).text).join('\n') : parts }];
}

function providerError(message: string, statusCode?: number): Error & { statusCode?: number } {
  return Object.assign(new Error(message), statusCode ? { statusCode } : {});
}

/** POSTs JSON and hands each server-sent event's data (parsed JSON) to onEvent until the stream ends. */
function streamPost<T extends object>(address: string, headers: Record<string, string>, body: unknown, setAbort: (abort: () => void) => void, onEvent: (event: T) => void): Promise<boolean> {
  const url = new URL(address);
  // HTTPS; HTTP for this computer, or the organization's network once allowed (network.ts).
  const network = readNetworkConfig();
  const problem = modelUrlProblem(url, network);
  if (problem) throw new Error(problem);
  const payload = Buffer.from(JSON.stringify(body));
  const requestHeaders = { ...headers, 'Content-Type': 'application/json', Accept: 'text/event-stream', 'Content-Length': payload.length };
  return new Promise((resolve, reject) => {
    let settled = false;
    let streamDone = false;
    let stopped = false;
    let req: ClientRequest | undefined;
    const done = (error?: Error) => { if (settled) return; settled = true; if (error) reject(error); else resolve(streamDone); };
    setAbort(() => { stopped = true; req?.destroy(new Error('Stopped.')); done(new Error('Stopped.')); });
    const onResponse = (res: IncomingMessage) => {
      res.setEncoding('utf8');
      if ((res.statusCode ?? 500) >= 300) {
        let text = '';
        res.on('data', (c: string) => { if (text.length < 4000) text += c; });
        res.on('end', () => {
          let detail = text.trim();
          try {
            const parsed: unknown = JSON.parse(text);
            if (isRecord(parsed)) {
              const error = parsed.error;
              const message = isRecord(error) ? error.message : parsed.message;
              if (typeof message === 'string') detail = message;
            }
          } catch { /* plain text */ }
          done(providerError(`${res.statusCode === 401 || res.statusCode === 403 ? 'The AI service refused the key' : 'The AI service returned an error'} (HTTP ${res.statusCode}): ${detail.slice(0, 400) || 'no details'}`, res.statusCode));
        });
        return;
      }
      let buffer = '';
      res.on('data', (chunk: string) => {
        buffer += chunk;
        if (buffer.length > 2_000_000 && !buffer.includes('\n')) {
          const error = new Error('The AI service sent an oversized response event.');
          req?.destroy(error); done(error); return;
        }
        for (let end = buffer.indexOf('\n'); end !== -1; end = buffer.indexOf('\n')) {
          const line = buffer.slice(0, end).trim();
          buffer = buffer.slice(end + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data) continue;
          if (data === '[DONE]') { streamDone = true; continue; }
          try {
            const event: unknown = JSON.parse(data);
            if (!isRecord(event)) throw new Error('The AI service sent an invalid response event.');
            onEvent(event as T);
          } catch (error) { req?.destroy(error as Error); done(error as Error); return; }
        }
      });
      res.on('end', () => done());
      res.on('error', (error) => done(error));
    };
    // Through the proxy and organization certificates; after a certificate error the
    // computer's trust store is read once and the request tried again (network.ts).
    const start = (retried: boolean) => {
      openRequest(url, { method: 'POST', headers: requestHeaders, timeoutMs: 300_000 }, network).then((opened) => {
        if (stopped) { opened.destroy(); return; }
        req = opened;
        let responded = false;
        opened.on('response', (res: IncomingMessage) => { responded = true; onResponse(res); });
        opened.setTimeout(300_000, () => opened.destroy(new Error('The AI service did not answer within 5 minutes.')));
        opened.on('error', (error) => {
          if (!retried && !responded && !stopped && isCertificateError(error) && network.autoTrust !== false) {
            void trustSystemCertificatesNow().then((found) => { if (found) start(true); else done(new Error(explainNetworkError(error))); });
            return;
          }
          done(isCertificateError(error) ? new Error(explainNetworkError(error)) : error);
        });
        opened.end(payload);
      }, (error: Error) => done(error));
    };
    start(false);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
