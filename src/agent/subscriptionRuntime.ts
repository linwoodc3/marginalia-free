import { desktopAppCandidates } from './desktopAppEngines';
import { withTaskOutputPolicy } from '../services/outputPolicy';
import { OpenCodeRuntime } from './openCodeRuntime';
import { checkAutomaticTeam } from './automaticTeamCheck';
import { teamForCoordinator } from './team';
import { ReasoningStream } from './reasoningStream';
import { runCodexAppTurn } from './codexAppServer';
import { createCodexBridge, inlineToml } from './codexBridge';
import { prepareClaudeParity, claudeToolName } from './claudeParity';
import { claudeDelegation } from './claudeDelegation';
import { AgentTeamForum } from './teamForum';
import { KEEP_ORIGINALS_ENV } from './keepOriginals';
import { ORGANIZE_ROOT_ENV } from './organizeFiles';
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'fs';
import { readFile, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { augmentedPath } from './runtimeDetector';
import { npmCodexExecutables } from './npmGlobalPaths';
import { ensureCodexApiSignIn, withApiKey } from './subscriptionAuth';
import { protectedPathsFor, attachmentsDirFor } from './protectedPaths';
import { hostClaudeServers } from './toolHost';
import { hardKill, killGracefully, utf8LineSplitter } from './processUtil';
import type { AgentRuntime, AgentSession, AgentSessionConfig, AgentEventListener, RuntimeStatus, PermissionProfile, PermissionReply } from './types';

export type SubscriptionRuntimeId = 'claude' | 'codex';
export interface SubscriptionOptions { path: string; model: string; effort: string; /** Optional; blank uses the program's own sign-in. */ apiKey?: string }

/** Use the vendor's own sign-in. Never copy credentials or send Marginalia API keys. */
export function subscriptionEnvironment(kind: SubscriptionRuntimeId | 'gemini'): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: augmentedPath() };
  for (const key of Object.keys(env)) {
    if (/^(ANTHROPIC_|OPENAI_|CODEX_API_KEY$|CLAUDE_CODE_OAUTH_TOKEN$|CLAUDE_CODE_USE_|MARGINALIA_OC_KEY_)/.test(key)) delete env[key];
  }
  delete env.CLAUDECODE;
  env.ELECTRON_RUN_AS_NODE = '1';
  if (kind === 'claude') env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';
  return env;
}

export async function detectSubscriptionRuntime(kind: SubscriptionRuntimeId | 'gemini', override = ''): Promise<RuntimeStatus> {
  const candidates = override.trim() ? [override.trim().replace(/^(['"])(.*)\1$/, '$2')] : augmentedPath().split(path.delimiter).map(dir => path.join(dir, process.platform === 'win32' ? `${kind}.exe` : kind));
  // npm's Codex: the native program inside the package. Needed on Windows (npm adds only codex[.]cmd)
  // and wherever npm's Node script can't run (no node, or one too old for it).
  if (!override.trim() && kind === 'codex') candidates.push(...augmentedPath().split(path.delimiter).flatMap(dir => npmCodexExecutables(dir)));
  if (!override.trim() && kind === 'claude') {
    const extensions = path.join(os.homedir(), '.vscode', 'extensions');
    try {
      for (const entry of readdirSync(extensions).filter(n => n.startsWith('anthropic.claude-code-')).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) {
        candidates.push(path.join(extensions, entry, 'resources', 'native-binary', process.platform === 'win32' ? 'claude.exe' : 'claude'));
      }
    } catch { /* VS Code is optional. */ }
  }
  // The vendor's desktop app (no terminal needed): Claude's app keeps Claude Code, the ChatGPT/Codex app ships codex.
  if (!override.trim() && kind !== 'gemini') candidates.push(...desktopAppCandidates(kind));
  let firstTooOld: RuntimeStatus | undefined;
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    const result = await new Promise<RuntimeStatus>(resolve => execFile(candidate, ['--version'], { timeout: 10000, env: subscriptionEnvironment(kind), windowsHide: true }, (error, stdout) => resolve(error
      ? { installed: false, executablePath: candidate, version: null, error: error.message }
      : { installed: true, executablePath: candidate, version: stdout.trim() })));
    const tooOld = result.installed && kind === 'codex' ? codexTooOld(result.version) : '';
    if (tooOld) { firstTooOld ??= { installed: false, executablePath: candidate, version: result.version, error: tooOld }; if (override.trim()) return firstTooOld; continue; }
    if (result.installed || override.trim()) return result;
  }
  return firstTooOld ?? { installed: false, executablePath: null, version: null, error: `Choose the full path to ${kind} in Marginalia settings.` };
}

/** Oldest Codex seen working with Marginalia's sign-in, model list and chat (Ubuntu Snap, 2026-12-07). */
export const MIN_CODEX_VERSION = '0.114.0';

/** Returns a plain message when `codex --version` output is below the floor; '' when fine or unreadable. */
export function codexTooOld(versionOutput: string | null, floor = MIN_CODEX_VERSION): string {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(versionOutput ?? '');
  if (!found) return '';
  const have = found.slice(1, 4).map(Number), need = floor.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (have[i] > need[i]) return '';
    if (have[i] < need[i]) return `Codex ${found[0]} is too old. Marginalia needs Codex ${floor} or newer. Update Codex (Snap: sudo snap refresh codex; npm: npm install -g @openai/codex), then try again.`;
  }
  return '';
}

/** A version probe only proves installation. First-run selection needs a usable sign-in. */
export async function subscriptionSignedIn(kind: SubscriptionRuntimeId, executablePath: string): Promise<boolean> {
  const args = kind === 'codex' ? ['login', 'status'] : ['auth', 'status'];
  return new Promise(resolve => execFile(executablePath, args, {
    timeout: 10000, env: subscriptionEnvironment(kind), windowsHide: true,
  }, (error, stdout, stderr) => resolve(!error && (kind === 'codex' ? codexStatusSignedIn(`${stdout}\n${stderr}`) : claudeStatusSignedIn(stdout)))));
}

/** Model listing is Gemini CLI's non-interactive sign-in check; it sends no prompt. */
export async function geminiSignedIn(executablePath: string): Promise<boolean> {
  return new Promise(resolve => execFile(executablePath, ['--list-models'], {
    timeout: 12_000, env: subscriptionEnvironment('gemini'), windowsHide: true,
  }, (error, stdout) => resolve(!error && /\bgemini-[a-z0-9]/i.test(stdout))));
}

/** `codex login status` (0.155) prints "Logged in using ChatGPT" on stderr, not stdout: read both. */
export function codexStatusSignedIn(output: string): boolean { return /logged in using chatgpt/i.test(output); }

/** `claude auth status` prints JSON with `loggedIn`; older versions print text, where a clean exit is the signal. */
export function claudeStatusSignedIn(stdout: string): boolean {
  try { return (JSON.parse(stdout) as { loggedIn?: unknown }).loggedIn === true; } catch { return true; }
}

interface Live {
  session: AgentSession;
  emit: AgentEventListener;
  child: ChildProcessWithoutNullStreams | null;
  cancelled: boolean;
  busy: boolean;
  settled?: Promise<void>;
  forum?: AgentTeamForum;
  conversationApprovals: Map<string, Set<string>>;
  guard?: { respond: (id: string, reply: PermissionReply) => void; close: () => Promise<void> };
}

interface WireError { message?: string }
interface WireImageBlock { type?: string; image_url?: string; imageUrl?: string; data?: string; mimeType?: string; text?: string }
interface CodexWireItem {
  id?: string; type?: string; status?: string; text?: string; result?: string | { isError?: boolean; content?: WireImageBlock[] };
  output?: string | WireImageBlock[]; contentItems?: WireImageBlock[];
  exitCode?: number; aggregatedOutput?: string; exit_code?: number; aggregated_output?: string;
  server?: string; tool?: string; arguments?: unknown; command?: string; error?: WireError;
}
interface CodexWireEvent {
  method?: string; type?: string; thread_id?: string; error?: WireError; message?: string; item?: CodexWireItem;
  params?: {
    itemId?: string; delta?: string; summaryIndex?: number; contentIndex?: number;
    turn?: { status?: string; error?: WireError }; willRetry?: boolean; error?: WireError; item?: CodexWireItem;
  };
}
interface ClaudeWireBlock {
  type?: string; thinking?: string; text?: string; id?: string; name?: string;
  input?: unknown; tool_use_id?: string; is_error?: boolean; content?: unknown;
}
interface ClaudeWireEvent {
  type?: string; subtype?: string; session_id?: string; parent_tool_use_id?: string;
  event?: { type?: string; index?: number; delta?: { type?: string; text?: string; thinking?: string }; content_block?: ClaudeWireBlock };
  message?: { content?: ClaudeWireBlock[] };
  is_error?: boolean; errors?: string[]; result?: string;
}

type ClaudeInputBlock = { type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

/** Stream normalization is separate from process management so protocol fixtures can test it. */
/**
 * One Codex webSearch item as a Marginalia tool step. An opened page or a find in it is a
 * webfetch (input: the address); a search is a websearch. The result carries the opened address
 * and each result's title and address, which is all the source checks need (realUrlsFromTool).
 */
export function codexWebStep(webItem: object): { toolName: 'webfetch' | 'websearch'; args: Record<string, unknown>; resultText: string } {
  const item = webItem as { query?: unknown; action?: unknown; results?: unknown };
  const action = (item.action && typeof item.action === 'object' ? item.action : {}) as Record<string, unknown>;
  const kind = typeof action.type === 'string' ? action.type : '';
  const url = typeof action.url === 'string' && /^https?:\/\//i.test(action.url) ? action.url : undefined;
  const opens = /^(openPage|open_page|findInPage|find_in_page)$/.test(kind);
  const queries = Array.isArray(action.queries) ? action.queries.filter((q): q is string => typeof q === 'string') : [];
  const query = typeof action.query === 'string' && action.query ? action.query : typeof item.query === 'string' ? item.query : '';
  const results = (Array.isArray(item.results) ? item.results : []).flatMap((r) => {
    const rec = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    return typeof rec.url === 'string' && /^https?:\/\//i.test(rec.url) ? [{ title: typeof rec.title === 'string' ? rec.title.slice(0, 200) : undefined, url: rec.url }] : [];
  }).slice(0, 50);
  const args: Record<string, unknown> = opens
    ? { ...(url ? { url } : {}), ...(typeof action.pattern === 'string' ? { pattern: action.pattern } : {}) }
    : { query: queries.length ? queries.join(' | ') : query };
  return { toolName: opens ? 'webfetch' : 'websearch', args, resultText: JSON.stringify({ ...(url ? { url } : {}), results }) };
}

export class SubscriptionEvents {
  private imageSources = new Set<string>();
  private emitImage(imageUrl: unknown): void {
    if (typeof imageUrl !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(imageUrl) || imageUrl.length > 56_000_000 || this.imageSources.has(imageUrl)) return;
    this.imageSources.add(imageUrl);
    this.emit({ type: 'generatedImage', imageUrl });
  }
  private streamed = new Set<string>();
  private tools = new Map<string, string>();
  private webStarted = new Map<string, string>();
  private lastTextItem: string | undefined;
  private textSeen = false;
  private separateNextText = false;
  private reasoning: ReasoningStream;
  private claudeMessages = new Map<string, number>();
  private emitText(text: string, item?: string): void {
    if (!text) return;
    if (this.textSeen && (this.separateNextText || (item !== undefined && this.lastTextItem !== undefined && item !== this.lastTextItem))) {
      this.emit({ type: 'textDelta', delta: '\n\n' });
    }
    this.separateNextText = false;
    this.textSeen = true;
    if (item !== undefined) this.lastTextItem = item;
    this.emit({ type: 'textDelta', delta: text });
  }
  failed = false;
  completed = false;
  constructor(private kind: SubscriptionRuntimeId, private emit: AgentEventListener, private sessionId: (id: string) => void) { this.reasoning = new ReasoningStream(emit); }
  accept(input: unknown): void {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return;
    if (this.kind === 'codex') {
      let event = input as CodexWireEvent;
      if (event.method) {
        const p = event.params ?? {};
        if(event.method==='item/agentMessage/delta'){
          if (p.itemId) this.streamed.add(p.itemId);
          this.emitText(p.delta ?? '', p.itemId);
          return;
        }
        if(['item/reasoning/summaryTextDelta','item/reasoning/textDelta'].includes(event.method)) {
          const summary = event.method === 'item/reasoning/summaryTextDelta';
          this.reasoning.append(`codex:${p.itemId || 'reasoning'}:${summary ? 'summary' : 'content'}:${(summary ? p.summaryIndex : p.contentIndex) ?? 0}`, p.delta);
          return;
        }
        if(event.method==='thread/compacted'){this.emit({type:'contextCompacted',overflow:false});return;}
        if(event.method==='turn/completed'){this.completed=true;if(p.turn?.status==='failed'){this.failed=true;this.emit({type:'runtimeError',message:p.turn.error?.message||'Codex could not finish this turn.'});}return;}
        if(event.method==='error'){if(!p.willRetry){this.failed=true;this.emit({type:'runtimeError',message:p.error?.message||'Codex app-server error.'});}return;}
        if (event.method === 'rawResponseItem/completed') {
          const item = p.item;
          if (item?.type && ['function_call_output', 'custom_tool_call_output'].includes(item.type) && Array.isArray(item.output)) {
            for (const content of item.output) if (content.type === 'input_image') this.emitImage(content.image_url);
          }
          if (item?.type === 'image_generation_call' && item.status === 'completed' && typeof item.result === 'string' && item.result) this.emitImage(`data:image/png;base64,${item.result}`);
          return;
        }
        if (event.method === 'item/completed') {
          const item = p.item;
          if (item?.type === 'imageGeneration' && item.status === 'completed' && typeof item.result === 'string' && item.result) this.emitImage(item.result.startsWith('data:') ? item.result : `data:image/png;base64,${item.result}`);
          const content = item?.type === 'functionCallOutput' ? item.output : item?.type === 'dynamicToolCall' ? item.contentItems : item?.type === 'mcpToolCall' && typeof item.result === 'object' && item.result !== null ? item.result.content : null;
          if (Array.isArray(content)) for (const block of content) {
            if (block.type === 'input_image') this.emitImage(block.image_url);
            if (block.type === 'inputImage') this.emitImage(block.imageUrl);
            if (block.type === 'image' && block.data) this.emitImage(`data:${block.mimeType};base64,${block.data}`);
          }
        }
        if(!['item/started','item/completed'].includes(event.method))return;
        const item=p.item;if(!item)return;
        if(item.type==='contextCompaction'){if(event.method==='item/completed')this.emit({type:'contextCompacted',overflow:false});return;}
        if(item.type==='agentMessage'&&item.id&&this.streamed.has(item.id))return;
        event={type:event.method==='item/started'?'item.started':'item.completed',item:{...item,type:({agentMessage:'agent_message',mcpToolCall:'mcp_tool_call',commandExecution:'command_execution'} as Record<string,string>)[item.type ?? '']||item.type,exit_code:item.exitCode,aggregated_output:item.aggregatedOutput}};
      }
      if (event.type === 'thread.started' && event.thread_id) this.sessionId(event.thread_id);
      if (event.type === 'turn.completed') this.completed = true;
      if (event.type === 'error' || event.type === 'turn.failed') {
        this.failed = true;
        this.emit({ type: 'runtimeError', message: event.error?.message || event.message || 'Codex could not finish this turn.' });
      }
      const item = event.item;
      if (!item) return;
      if (item.type === 'reasoning' && (event.type === 'item.started' || event.type === 'item.completed')) this.reasoning.codexItem(item);
      if (!item.id) {
        if (event.type === 'item.completed' && item.type === 'agent_message') this.emitText(item.text || '');
        return;
      }
      // Codex's own web tool (web.run): searches and opened pages arrive as webSearch items.
      // Shown as steps, and passed on so the source checks know these addresses were opened.
      if ((item.type === 'webSearch' || item.type === 'web_search') && (event.type === 'item.started' || event.type === 'item.completed')) {
        const web = codexWebStep(item);
        if (!this.webStarted.has(item.id)) {
          this.webStarted.set(item.id, web.toolName);
          this.emit({ type: 'toolStarted', toolCallId: item.id, toolName: web.toolName, args: web.args });
        }
        if (event.type === 'item.completed') {
          // One name per step (Codex often says what a step opened only when it ends); both names record addresses.
          const toolName = this.webStarted.get(item.id) ?? web.toolName;
          this.webStarted.delete(item.id);
          this.emit({ type: 'toolCompleted', toolCallId: item.id, toolName, resultText: web.resultText });
        }
        return;
      }
      if (item.type === 'mcp_tool_call' && item.tool && item.server) {
        const toolName = item.server === 'marginalia_team' && item.tool === 'task' ? 'task' : item.server === 'marginalia_host' ? (item.tool === 'Write' ? 'write' : claudeToolName(item.tool)) : `${item.server}_${item.tool}`;
        if (event.type === 'item.started') this.emit({type:'toolStarted',toolCallId:item.id,toolName,args:item.arguments});
        if (event.type === 'item.completed') {
          const resultObject = typeof item.result === 'object' && item.result !== null ? item.result : undefined;
          const failed = item.status === 'failed' || Boolean(item.error) || Boolean(resultObject?.isError);
          const result = item.error?.message || (typeof item.result === 'string' ? item.result : JSON.stringify(item.result ?? {}));
          this.emit(failed ? {type:'toolFailed',toolCallId:item.id,toolName,errorText:result} : {type:'toolCompleted',toolCallId:item.id,toolName,resultText:result});
        }
      }
      if (event.type === 'item.completed' && item.type === 'agent_message') this.emitText(item.text || '', item.id);
      if (event.type === 'item.started' && item.type === 'command_execution') this.emit({ type: 'toolStarted', toolCallId: item.id, toolName: 'bash', args: { command: item.command } });
      if (event.type === 'item.completed' && item.type === 'command_execution') this.emit(item.exit_code ? { type: 'toolFailed', toolCallId: item.id, toolName: 'bash', errorText: item.aggregated_output || `Exit ${item.exit_code}` } : { type: 'toolCompleted', toolCallId: item.id, toolName: 'bash', resultText: item.aggregated_output || '' });
      return;
    }
    const event = input as ClaudeWireEvent;
    if (event.session_id) this.sessionId(event.session_id);
    if(event.type==='system' && event.subtype==='compact_boundary'){this.emit({type:'contextCompacted',overflow:false});return;}
    const reasoningOwner = event.parent_tool_use_id || 'main';
    if (event.type === 'stream_event' && event.event?.type === 'message_start') this.claudeMessages.set(reasoningOwner, (this.claudeMessages.get(reasoningOwner) || 0) + 1);
    const reasoningKey = (index: number) => `claude:${reasoningOwner}:${this.claudeMessages.get(reasoningOwner) || 0}:${index}`;
    if (event.type === 'stream_event' && event.event?.type === 'message_start' && !event.parent_tool_use_id) this.separateNextText = this.textSeen;
    if (event.type === 'stream_event') {
      const e = event.event;
      if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
        this.streamed.add(event.parent_tool_use_id || 'main');
        if (event.parent_tool_use_id) this.emit({ type: 'toolProgress', toolCallId: event.parent_tool_use_id, toolName: 'task', partialText: e.delta.text ?? '' });
        else this.emitText(e.delta.text ?? '');
      }
      if (e?.type === 'content_block_start' && e.content_block?.type === 'thinking') this.reasoning.append(reasoningKey(e.index ?? 0), e.content_block.thinking, true);
      if (e?.type === 'content_block_delta' && e.delta?.type === 'thinking_delta') this.reasoning.append(reasoningKey(e.index ?? 0), e.delta.thinking);
    }
    if (event.type === 'assistant') {
      for (const [index, block] of (event.message?.content || []).entries()) {
        if (block.type === 'thinking') this.reasoning.append(reasoningKey(index), block.thinking, true);
        if (block.type === 'text' && !this.streamed.has(event.parent_tool_use_id || 'main')) { if (event.parent_tool_use_id) this.emit({ type: 'toolProgress', toolCallId: event.parent_tool_use_id, toolName: 'task', partialText: block.text ?? '' }); else this.emitText(block.text ?? ''); }
        if (block.type === 'tool_use' && block.id && block.name) {
          const toolName = block.name === 'Write' ? 'write' : claudeToolName(block.name);
          this.tools.set(block.id, toolName);
          this.emit({ type: 'toolStarted', toolCallId: block.id, toolName, args: block.input });
        }
      }
      this.streamed.delete(event.parent_tool_use_id || 'main');
      if (!event.parent_tool_use_id) this.separateNextText = this.textSeen;
      // A final-only message has no message_start; keep its block keys distinct.
      this.claudeMessages.set(reasoningOwner, (this.claudeMessages.get(reasoningOwner) || 0) + 1);
    }
    if (event.type === 'user') for (const block of event.message?.content || []) {
      if (block.type !== 'tool_result' || !block.tool_use_id) continue;
      const text = typeof block.content === 'string' ? block.content : Array.isArray(block.content) ? block.content.map((part: unknown) => {
        if (typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string' && part.text) return part.text;
        if (typeof part === 'object' && part !== null && 'type' in part && part.type === 'image') return '[image]';
        return JSON.stringify(part);
      }).join('\n') : JSON.stringify(block.content ?? '');
      const toolName = this.tools.get(block.tool_use_id) || 'tool';
      this.emit(block.is_error ? { type: 'toolFailed', toolCallId: block.tool_use_id, toolName, errorText: text } : { type: 'toolCompleted', toolCallId: block.tool_use_id, toolName, resultText: text });
    }
    if (event.type === 'result') {
      this.completed = true;
      if (event.is_error) {
        this.failed = true;
        this.emit({ type: 'runtimeError', message: event.errors?.join('\n') || event.result || 'Claude Code could not finish this turn.' });
      }
    }
  }
}

/** Named permissions deny private files as well as writes; older CLIs fail closed. */
export function codexPermissionArgs(config: AgentSessionConfig, executable?: string, login: 'chatgpt' | 'api' = 'chatgpt', platform: NodeJS.Platform = process.platform): string[] {
  const protectedPaths = protectedPathsFor(config.vaultPath, config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : undefined);
  const filesystem: Record<string, string> = { ':root': 'deny', ':minimal': 'read' };
  // Linux's sandbox (bubblewrap) enforces a rule by mounting over the path, which fails for a
  // missing path inside a read-only area ("Can't mkdir parents ... Read-only file system"),
  // and then every chat fails. Marginalia's own folders are made first; other missing paths are
  // skipped there (Codex can't write, so it can't create them either). macOS and Windows keep every rule.
  const attached = attachmentsDirFor(config.sessionDir);
  try { mkdirSync(attached, { recursive: true }); } catch { /* the rule below still names it */ }
  const ruleFor = (p: string) => platform !== 'linux' || existsSync(p);
  // Native reads cannot be checked against link aliases. With a private path,
  // agents use the host Read tool, which resolves links before opening files.
  if (!config.privatePaths?.length) {
    filesystem[path.resolve(config.vaultPath)] = 'read';
    filesystem[realpathSync(config.vaultPath)] = 'read';
  }
  if (executable) { filesystem[path.dirname(path.resolve(executable))] = 'read'; filesystem[path.dirname(realpathSync(executable))] = 'read'; }
  for (const dir of [...protectedPaths.configDirs, config.sessionDir, path.join(os.homedir(), '.codex', 'auth.json'), path.join(os.homedir(), '.codex', 'config.toml'), path.join(os.homedir(), '.codex', 'sessions'), path.join(os.homedir(), '.claude')]) {
    if (!ruleFor(dir)) continue;
    filesystem[path.resolve(dir)] = 'deny';
    if (existsSync(dir)) filesystem[realpathSync(dir)] = 'deny';
  }
  for (const privatePath of config.privatePaths ?? []) {
    if (!ruleFor(privatePath)) continue;
    filesystem[path.resolve(privatePath)] = 'deny';
    if (existsSync(privatePath)) filesystem[realpathSync(privatePath)] = 'deny';
  }
  // Files the person attached are staged inside the denied session folder; the more specific rule lets agents read them.
  if (ruleFor(attached)) filesystem[path.resolve(attached)] = 'read';
  if (existsSync(attached)) filesystem[realpathSync(attached)] = 'read';
  // Linux: with no writable folders, Codex's bubblewrap masks every denied path shallowest-first
  // and does not skip one already inside a masked folder (codex-rs/linux-sandbox/src/bwrap.rs,
  // rootless_unreadable_roots). Masking .obsidian first leaves no room to mount .obsidian/.../agent-sessions:
  // "bwrap: Can't mkdir parents ... Read-only file system". A rule inside a denied folder is redundant
  // there (the parent already hides it), and a read rule inside one can't be honored, so both are dropped.
  // Attached files stay readable through Marginalia's read_file tool, which allows them by name.
  if (platform === 'linux') {
    const denied = Object.keys(filesystem).filter(key => !key.startsWith(':') && filesystem[key] === 'deny');
    for (const key of Object.keys(filesystem)) {
      if (key.startsWith(':')) continue;
      if (denied.some(parent => parent !== key && key.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep))) delete filesystem[key];
    }
  }
  const rules = Object.entries(filesystem).map(([key, value]) => `${JSON.stringify(key)} = ${JSON.stringify(value)}`).join(', ');
  // Codex reads project AGENTS.md files through its sandbox whenever the profile lacks full-disk
  // read, and any sandbox error there fails the whole chat. On Windows the default sandbox refuses a
  // profile with read denials, so every Vault-access chat failed at thread start (seen 2026-12-18,
  // Codex 0.174). Marginalia sends its own instructions, and a vault AGENTS.md must not become
  // instructions anyway, so the lookup is off on every OS. Codex's own file tools still fail closed
  // on Windows (its sandbox refuses rather than running unsandboxed); Marginalia's host tools do the work.
  return ['--strict-config', '-c', `forced_login_method="${login}"`, '-c', 'default_permissions="marginalia"', '-c', `permissions.marginalia.filesystem={${rules}}`, '-c', 'permissions.marginalia.network.enabled=false', '-c', 'approval_policy="never"', '-c', 'project_doc_max_bytes=0', '-c', 'mcp_servers={}', '-c', 'agents.enabled=false', '-c', 'features.multi_agent_v2=false', '-c', 'features.apps=false', '-c', 'hooks.enabled=false'];
}

/**
 * Codex's own browser, in-app browser and computer use act outside Marginalia's tool bridge, so
 * no Ask First card or vault rule can stop them, and inside Marginalia their kernel crashed on
 * its first call ("trusted Node process exited unexpectedly", seen 2026-12-18). They are turned
 * off like the native shell. Only names this Codex knows are sent: --strict-config refuses an
 * unknown one, and older builds lack them. Asked once per program (and again when it changes).
 */
export const CODEX_UNGUARDED_FEATURES = ['browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'in_app_browser', 'computer_use'];
const codexFeatureProbes = new Map<string, Promise<string[]>>();

export function codexUnguardedFeatureArgs(executable: string | null | undefined): Promise<string[]> {
  if (!executable) return Promise.resolve([]);
  let stamp = '';
  try { stamp = String(statSync(executable).mtimeMs); } catch { return Promise.resolve([]); }
  const key = `${executable}\u0000${stamp}`;
  const known = codexFeatureProbes.get(key);
  if (known) return known;
  const probe = new Promise<string[]>(resolve => execFile(executable, ['features', 'list'], { timeout: 15000, env: subscriptionEnvironment('codex'), windowsHide: true, maxBuffer: 1 << 20 }, (error, stdout) => {
    const names = new Set(String(stdout ?? '').split(/\r?\n/).map(line => line.trim().split(/\s+/)[0]).filter(Boolean));
    // A failed probe is asked again next time rather than remembered as "none".
    if (error && !names.size) codexFeatureProbes.delete(key);
    resolve(CODEX_UNGUARDED_FEATURES.filter(name => names.has(name)).flatMap(name => ['-c', `features.${name}=false`]));
  }));
  codexFeatureProbes.set(key, probe);
  return probe;
}

export class SubscriptionRuntime implements AgentRuntime {
  readonly name: string;
  private sessions = new Map<string, Live>();
  constructor(readonly id: SubscriptionRuntimeId, private options: () => SubscriptionOptions) { this.name = id === 'claude' ? 'Claude Code' : 'Codex'; }
  detect(): Promise<RuntimeStatus> { return detectSubscriptionRuntime(this.id, this.options().path); }
  async start(config: AgentSessionConfig, emit: AgentEventListener): Promise<AgentSession> {
    config = withTaskOutputPolicy(config);
    config = { ...config, agentTeam: teamForCoordinator(config.agentTeam, config.provider, config.model) };
    if (this.sessions.has(config.marginaliaSessionId)) await this.dispose(config.marginaliaSessionId);
    const status = await this.detect();
    if (!status.installed) throw new Error(status.error || `${this.name} was not found.`);
    await checkAutomaticTeam(config, () => new OpenCodeRuntime(() => config.openCodePathOverride || ''));
    const session: AgentSession = { id: config.marginaliaSessionId, runtimeId: this.id, config, runtimeSessionId: config.resumeRuntimeSessionId || null };
    const forum = config.agentTeam ? await AgentTeamForum.open(config.vaultPath, config.marginaliaSessionId, config.agentTeam) : undefined;
    const forward: AgentEventListener = event => { forum?.capture(event); emit(event); };
    this.sessions.set(session.id, { session, emit: forward, child: null, cancelled: false, busy: false, forum, conversationApprovals: new Map() });
    return session;
  }
  hasSession(id: string): boolean { return this.sessions.has(id); }
  async getState(id: string): Promise<unknown> { return this.get(id).session; }
  private get(id: string): Live { const live = this.sessions.get(id); if (!live) throw new Error(`No active ${this.name} session: ${id}`); return live; }
  async setModel(id: string, model: { provider: string; modelId: string }): Promise<void> {
    const live = this.get(id);
    if (live.busy) throw new Error('Wait for the current reply to finish.');
    live.session.config.model = model.modelId;
  }
  async send(id: string, prompt: string, attachments: string[] = [], permissionOverride?: PermissionProfile): Promise<void> {
    const live = this.get(id);
    if (live.busy) throw new Error('A reply is already running.');
    live.busy = true; live.cancelled = false;
    let resolveSettled!: () => void;
    live.settled = new Promise<void>(resolve => { resolveSettled = resolve; });
    const { config } = live.session;
    let cleanup: (() => Promise<void>) | undefined;
    let failureMessage: string | undefined;
    let reason: 'settled' | 'error' = 'settled';
    try {
      const status = await this.detect();
      if (!status.executablePath || !status.installed) throw new Error(status.error || `${this.name} was not found.`);
      const settings = this.options();
      const profile = permissionOverride || config.permissionProfile;
      // Set by each runtime branch below (Claude or Codex parity instructions).
      let instructions: string;
      const pluginDir = config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : path.join(config.vaultPath, '.obsidian', 'plugins', 'marginalia');
      const apiKey = settings.apiKey?.trim();
      let childEnv = withApiKey(this.id, subscriptionEnvironment(this.id), apiKey, pluginDir);
      if (apiKey && this.id === 'codex') await ensureCodexApiSignIn(realpathSync(status.executablePath), pluginDir, apiKey, subscriptionEnvironment('codex'));
      let args: string[];
      let stdin = prompt;
      if (this.id === 'claude') {
        const { createClaudeGuard } = await import('./claudeGuard');
        const parity = prepareClaudeParity(config, profile);
        const delegate = config.agentTeam ? claudeDelegation({ ...config, permissionProfile: profile }, parity.rules, live.emit, provider => provider.runtime === 'claude' ? new SubscriptionRuntime('claude', this.options) : undefined) : undefined;
        cleanup = async () => { await delegate?.close(); parity.close(); };
        const guard = await createClaudeGuard(config, profile, live.emit, { rules: parity.rules, servers: parity.servers, delegate, conversationApprovals: live.conversationApprovals });
        live.guard = guard;
        cleanup = async () => { try { await guard.close(); } finally { parity.close(); } };
        await guard.addTeamServer(parity.servers);
        await live.forum?.beginTurn(prompt);
        instructions = parity.instructions + (live.forum?.guidance() || '') + '\nRuntime: Claude Code. In Ask First, call Read, marginalia_list_folder (to see what a folder or drive contains), marginalia_find_files or marginalia_read_file on the requested external path so Marginalia can ask for permission; do not substitute instructions to copy files into scratch. Vault access is confined to the vault; Full Computer allows external reads. Tool names marginalia_X appear as mcp__marginalia__X. Use the Agent tool for ordinary Claude helpers; its permissions and guards are inherited. For the configured provider/model specialists listed in the agent-team guidance, use mcp__marginalia_team__task with their exact configured subagent_type. Configured specialist calls use their configured runtime and model; API providers bill separately, while Claude Code specialists use the CLI sign-in. Native Claude helpers use the Claude CLI sign-in. Never substitute a different model or helper while claiming the configured specialist ran.';
        childEnv = { ...childEnv, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS: '0', ...(config.keepOriginals !== false ? { [KEEP_ORIGINALS_ENV]: '1' } : {}), ...(config.organizeFiles !== false ? { [ORGANIZE_ROOT_ENV]: config.vaultPath } : {}), MARGINALIA_ANALYSIS_WORKSPACE: config.vaultPath, ...(profile === 'readOnly' ? { MARGINALIA_ANALYSIS_READ_ONLY: '1' } : {}) };
        const mcpFile = path.join(parity.dir, 'claude-mcp.json');
        const promptFile = path.join(parity.dir, 'claude-instructions.md');
        const helperFile = path.join(parity.dir, 'claude-helper-instructions.md');
        // Marginalia's own servers run in Obsidian's tool host when it is up (no Node.js needed).
        await writeFile(mcpFile, JSON.stringify({ mcpServers: hostClaudeServers(parity.servers) }), { mode: 0o600 });
        await writeFile(promptFile, instructions, { mode: 0o600 });
        await writeFile(helperFile, `${instructions}\nYou are a bounded helper. Do not delegate further. Inherit the coordinator’s chosen model and permission level. If a required tool is unavailable or denied, stop that part and return an Access needed line.`, { mode: 0o600 });
        args = ['-p', '--verbose', '--thinking', 'adaptive', '--thinking-display', 'summarized', '--output-format', 'stream-json', '--include-partial-messages', '--input-format', 'stream-json', '--setting-sources', '', '--tools', config.toolPermissions?.['*'] === 'deny' && Object.keys(config.toolPermissions).length === 1 ? '' : 'Read,Write,Edit,Bash,WebFetch,WebSearch,Agent,TodoWrite,ToolSearch', '--strict-mcp-config', '--mcp-config', mcpFile, '--settings', JSON.stringify({ ...guard.settings, showThinkingSummaries: true, alwaysThinkingEnabled: true }), '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--system-prompt-snapshot', 'off', '--append-system-prompt-file', promptFile, '--append-subagent-system-prompt-file', helperFile];
        if (live.session.runtimeSessionId) args.push('--resume', live.session.runtimeSessionId);
        if (config.model && config.model !== 'default') args.push('--model', config.model);
        if (settings.effort) args.push('--effort', settings.effort);
        if (config.stepLimit !== undefined) args.push('--max-turns', String(config.stepLimit));
        const content: ClaudeInputBlock[] = [{ type: 'text', text: prompt }];
        for (const file of attachments) {
          const ext = path.extname(file).toLowerCase();
          const media = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' } as Record<string, string>)[ext];
          if (media) content.push({ type: 'image', source: { type: 'base64', media_type: media, data: (await readFile(file)).toString('base64') } });
          else content.push({ type: 'text', text: `Attached file (read it with marginalia_read_file): ${file}` });
        }
        stdin = JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
      } else {
        const bridge = await createCodexBridge(config, profile, live.emit, live.conversationApprovals, provider =>
          provider.runtime === 'codex' ? new SubscriptionRuntime('codex', this.options) : undefined, { ...childEnv, ...(config.keepOriginals !== false ? { [KEEP_ORIGINALS_ENV]: '1' } : {}), ...(config.organizeFiles !== false ? { [ORGANIZE_ROOT_ENV]: config.vaultPath } : {}), MARGINALIA_ANALYSIS_WORKSPACE: config.vaultPath, ...(profile === 'readOnly' ? {MARGINALIA_ANALYSIS_READ_ONLY:'1'} : {}) });
        live.guard = bridge; cleanup = bridge.close;
        await live.forum?.beginTurn(prompt);
        instructions = bridge.instructions + (live.forum?.guidance() || '') + '\nRuntime: Codex. Use marginalia_host Read, Write, Edit and Bash for file and shell work; these enforce the same Marginalia guards and approval cards as OpenCode. Native filesystem execution is deliberately read-only to prevent bypassing those guards. These native limits do not restrict Marginalia host tools: use marginalia_host.List with path and pattern * (or marginalia.list_folder) to list a drive or folder, and marginalia_host.Read or marginalia.read_file to read files. In Ask First, attempt the guarded tool call so Marginalia shows an approval card; do not claim access is impossible or ask the person to copy files to scratch before requesting approval. Vault access stays inside the vault; Full Computer permits external host reads without an extra access card. Use marginalia_team.task for configured specialists with exact subagent_type or marginalia-agent-codex-helper for an ordinary helper. All helpers inherit access, original preservation and protected-file rules and cannot delegate again. Shared tools appear under their configured MCP server names. Only claim actions that actually completed.';
        args = ['app-server', ...codexPermissionArgs(config, status.executablePath, apiKey ? 'api' : 'chatgpt'), ...(await codexUnguardedFeatureArgs(status.executablePath)), '-c', 'features.shell_tool=false', '-c', 'features.unified_exec=false', '-c', `web_search=${JSON.stringify(bridge.webSearch?'live':'disabled')}`, '-c', `mcp_servers=${inlineToml(bridge.configs)}`];
        // Instructions go in thread/start and thread/resume (codexAppServer.ts), never on the command line:
        // they run to tens of thousands of characters and Windows refuses a command line over 32,767
        // ("spawn ENAMETOOLONG", seen live 2026-12-08).
        args.push('-c','model_provider="openai"','-c','model_providers={}','-c','plugins={}','-c','notify=[]');
      }
      if (live.cancelled) return;
      const normalizer = new SubscriptionEvents(this.id, event => {
        // The chat enables retry on errors; defer them until the adapter is ready.
        if (event.type === 'runtimeError') { failureMessage = event.message; return; }
        live.emit(event);
      }, runtimeSessionId => {
        if (live.session.runtimeSessionId === runtimeSessionId) return;
        live.session.runtimeSessionId = runtimeSessionId;
        live.emit({ type: 'sessionStarted', runtimeSessionId });
      });
      if (this.id === 'codex') {
        live.session.subscriptionUsage = await runCodexAppTurn({executable:realpathSync(status.executablePath),args,cwd:realpathSync(config.vaultPath),environment:childEnv,threadId:live.session.runtimeSessionId,model:config.model,effort:settings.effort,instructions,prompt,attachments,onEvent:event=>normalizer.accept(event),onChild:child=>{live.child=child;},onSession:runtimeSessionId=>{if(live.session.runtimeSessionId!==runtimeSessionId){live.session.runtimeSessionId=runtimeSessionId;live.emit({type:'sessionStarted',runtimeSessionId});}}});
        if(normalizer.failed||!normalizer.completed)throw Error('Codex did not complete the turn.');
      } else await new Promise<void>((resolve, reject) => {
        const child = spawn(realpathSync(status.executablePath!), args, { cwd: realpathSync(config.vaultPath), env: childEnv, windowsHide: true, detached: process.platform !== 'win32', stdio: 'pipe' });
        live.child = child;
        let stderr = '';
        let parseError: Error | null = null;
        const lines = utf8LineSplitter(line => {
          try { normalizer.accept(JSON.parse(line)); }
          catch (error) { parseError = new Error(`Invalid ${this.name} event: ${(error as Error).message}`); }
        });
        child.stdout.on('data', (chunk: Buffer) => lines.push(chunk));
        child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-6000); });
        child.stdin.on('error', error => { if ((error as NodeJS.ErrnoException).code !== 'EPIPE') parseError = error; });
        child.on('error', reject);
        child.on('close', code => {
          this.stopGroup(child, 'SIGKILL');
          const tail = lines.end();
          if (tail.trim()) { try { normalizer.accept(JSON.parse(tail)); } catch { parseError = new Error(`Incomplete ${this.name} event.`); } }
          live.child = null;
          if (live.cancelled) resolve();
          else if (parseError) reject(parseError);
          else if (code !== 0 || normalizer.failed) reject(new Error(stderr.trim() || `${this.name} exited with code ${code}.`));
          else if (!normalizer.completed) reject(new Error(`${this.name} stopped before reporting a completed turn.`));
          else resolve();
        });
        child.stdin.end(stdin);
      });
    } catch (error) {
      reason = 'error';
      failureMessage ??= (error as Error).message;
    } finally {
      try {
        try { await live.forum?.finish(); } finally { await cleanup?.(); }
      } catch (error) {
        reason = 'error';
        failureMessage ??= `Could not finish reply cleanup: ${(error as Error).message}`;
      }
      // Queue draining and automatic retries can run synchronously on sessionEnded.
      // Release all old-turn state before notifying the chat that it can send again.
      live.guard = undefined;
      live.busy = false;
      live.settled = undefined;
      resolveSettled();
      if (!live.cancelled && failureMessage) live.emit({ type: 'runtimeError', message: failureMessage });
      live.emit({ type: 'sessionEnded', reason: live.cancelled ? 'aborted' : reason });
    }
  }
  private stopGroup(child: ChildProcessWithoutNullStreams, signal: NodeJS.Signals): void {
    if (process.platform === 'win32' || !child.pid) return;
    try { process.kill(-child.pid, signal); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
  }
  stopAllNow(): void { for (const live of this.sessions.values()) { live.cancelled = true; if (live.child) { this.stopGroup(live.child, 'SIGKILL'); hardKill(live.child); } } }
  async disposeAll(): Promise<void> { await Promise.all([...this.sessions.keys()].map(id => this.dispose(id))); }
  async respondPermission(id: string, requestId: string, reply: PermissionReply): Promise<void> { this.get(id).guard?.respond(requestId, reply); }
  async cancel(id: string): Promise<void> {
    const live = this.sessions.get(id);
    if (!live) return;
    const settled = live.settled;
    live.cancelled = true;
    if (live.child) { const child = live.child; this.stopGroup(child, 'SIGTERM'); await killGracefully(child); this.stopGroup(child, 'SIGKILL'); }
    await settled;
  }
  async dispose(id: string): Promise<void> { await this.cancel(id); this.sessions.delete(id); }
}
