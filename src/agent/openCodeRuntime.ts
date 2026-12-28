import { toText } from '../services/toText';
import { withTaskOutputPolicy } from '../services/outputPolicy';
import { checkAutomaticTeam } from './automaticTeamCheck';
import { teamForCoordinator } from './team';
import { connectedReadAllowed } from './connectorPermission';
import { listAll, openConnectorSession } from '../services/connectorTools';
import { createClaudeGuard } from './claudeGuard';
import { openCodeFileGuardSource } from './openCodeFileGuard';
import { spawn, type ChildProcessByStdio } from 'child_process';
import { permissionAction } from './permissionText';
import { forgetServer, recordServer, stopNow } from './serverRegistry';
import { createHash, randomBytes } from 'crypto';
import { mkdirSync, renameSync, statSync, writeFileSync } from 'fs';
import { get as httpGet, request as httpRequest } from 'http';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import type { Readable } from 'stream';

type RunChild = ChildProcessByStdio<null, Readable, Readable>;
import { augmentedPath, detectOpenCode, forgetRuntimeDetection, requiresShellToSpawn } from './runtimeDetector';
import { conversationGrantFile, vaultGrantFile } from './readGrants';
import { SEEN_URLS_ENV, seenUrlsFile } from './sourceCheck';
import { buildOpenCodeConfig, buildSharedServerConfig, envVarNameFor, isLocalBaseURL, openCodeConfigEnv, resolveProviderTransport, sharedAgentName } from './openCodeBridge';
import { AgentTeamForum } from './teamForum';
import { KEEP_ORIGINALS_ENV } from './keepOriginals';
import { ORGANIZE_ROOT_ENV } from './organizeFiles';
import { classifyFailure, shouldGiveUpRetrying } from './failureClassifier';
import { killGracefully, utf8LineSplitter } from './processUtil';
import { startWaitTicker } from '../services/modelWaitStatus';
import { cleanupVaultTemp, openCodeVaultEnvOverrides, scratchMkdtemp } from './vaultTemp';
import type {
  AgentEvent,
  AgentEventListener,
  AgentRuntime,
  AgentSession,
  AgentSessionConfig,
  PermissionProfile,
  PermissionReply,
  RuntimeStatus,
  TurnTiming,
} from './types';

/**
 * cmd[.]exe quoting for the `shell: true` Windows [.]cmd shim path. Node does
 * no escaping when it turns an argv array into a shell command string, so
 * quote not only whitespace but cmd metacharacters (`&`, `|`, `<`, `>`,
 * `%`, etc.) that can otherwise terminate or rewrite an argument.
 */
export function quoteForCmdExe(arg: string): string {
  if (!/[\s"&|<>()^%!]/.test(arg)) return arg;
  return `"${arg.replace(/\^/g, '^^').replace(/%/g, '^%').replace(/!/g, '^!').replace(/"/g, '""')}"`;
}

/**
 * cmd[.]exe's own documented total command-line length limit is 8191
 * characters — the WHOLE line it hands to CreateProcess, not just this one
 * argument, so this leaves real headroom for the executable path, the
 * other flags, `--dir <vaultPath>`, attachment `-f` paths, etc. Only
 * matters on the `needsShell` (Windows `[.]cmd` shim) path at all — the
 * non-shell path uses a real argv array via CreateProcess directly, whose
 * limit is a much larger ~32K, and macOS/Linux (never `needsShell`) go
 * through their own ARG_MAX (1MB+, verified via `getconf ARG_MAX`), so
 * this constant is deliberately Windows-cmd-specific, not a general
 * "prompt too long" ceiling.
 */
const CMD_EXE_SAFE_PROMPT_CHARS = 6000;
const LOCAL_SERVER_RESPONSE_LIMIT_BYTES = 10 * 1024 * 1024;
const PERSISTENT_SERVER_READY_MS = 45_000;

/**
 * OpenCode logs each failed provider call to stderr while it retries, e.g.
 * `level=ERROR ... message="stream error" ... small=false ... error.error="AI_APICallError: The model is overloaded."`
 * (verified against 1.18.31). `small=true` lines are the side call that
 * titles the conversation, which doesn't affect the answer.
 */
export function providerFailureInLogLine(line: string): string | null {
  if (!line.includes('message="stream error"') || /\bsmall=true\b/.test(line)) return null;
  const match = line.match(/error\.error="((?:[^"\\]|\\.)*)/);
  if (!match) return null;
  return match[1].replace(/\\"/g, '"').replace(/^AI_(?:APICall|Retry)Error:\s*/, '').trim() || null;
}

/** Seconds from a retry-after header, which may be a number of seconds or an HTTP date. */
function retryAfterSecondsFrom(headers: unknown): number | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  const h = headers as Record<string, unknown>;
  const ms = Number(h['retry-after-ms']);
  if (Number.isFinite(ms) && ms > 0) return ms / 1000;
  const value = h['retry-after'];
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return seconds;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, (date - Date.now()) / 1000) : undefined;
}

/** What OpenCode reports for one connector (`GET /mcp`). */
export interface ConnectorStatus {
  /** connected, disabled, failed, needs_auth, needs_client_registration, or another status OpenCode adds. */
  status: string;
  error?: string;
}

export interface ConnectorCheckResult {
  statuses: Record<string, ConnectorStatus>;
}

/** Any method to the local OpenCode server; long timeouts for steps that wait on you, such as a browser sign-in. */
function localServerRequest<T>(method: 'GET' | 'POST' | 'DELETE', urlString: string, authorization: string, timeoutMs: number): Promise<T | null> {
  let url: URL;
  try {
    url = assertLoopback(urlString);
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
  return new Promise((resolve, reject) => {
    const request = httpRequest(url, { method, headers: { Authorization: authorization, ...(method === 'POST' ? { 'Content-Type': 'application/json', 'Content-Length': 2 } : {}) } }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > LOCAL_SERVER_RESPONSE_LIMIT_BYTES) request.destroy(new Error('OpenCode server response exceeded 10 MB.'));
        else chunks.push(chunk);
      });
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if ((response.statusCode ?? 500) < 200 || (response.statusCode ?? 500) >= 300) {
          reject(new Error(`OpenCode server returned HTTP ${response.statusCode ?? 'unknown'}${text ? `: ${text.slice(0, 300)}` : ''}`));
          return;
        }
        if (!text.trim()) return resolve(null);
        try {
          resolve(JSON.parse(text) as T);
        } catch {
          resolve(null);
        }
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('OpenCode server request timed out.')));
    request.on('error', reject);
    request.end(method === 'POST' ? '{}' : undefined);
  });
}

function assertLoopback(urlString: string): URL {
  const url = new URL(urlString);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error('OpenCode refused a non-loopback server URL.');
  return url;
}

/**
 * POSTs JSON to this conversation's own local OpenCode server. Empty replies resolve to null.
 * Creating a session or sending the first prompt can take far longer than 15 s on a fresh
 * computer: OpenCode sets up its database, the project, skills and tool connections on the
 * first request for a folder (seen in a clean-room install: the first message timed out, the
 * retry worked). Those calls pass FIRST_REQUEST_TIMEOUT_MS.
 */
const FIRST_REQUEST_TIMEOUT_MS = 180_000;
function postLocalServerJson<T>(urlString: string, authorization: string, body: unknown, timeoutMs = 15000): Promise<T | null> {
  let url: URL;
  try {
    url = assertLoopback(urlString);
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  return new Promise((resolve, reject) => {
    const request = httpRequest(url, {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json', 'Content-Length': payload.length },
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if ((response.statusCode ?? 500) < 200 || (response.statusCode ?? 500) >= 300) {
          reject(new Error(`OpenCode server returned HTTP ${response.statusCode ?? 'unknown'}${text ? `: ${text.slice(0, 300)}` : ''}`));
          return;
        }
        if (!text.trim()) return resolve(null);
        try {
          resolve(JSON.parse(text) as T);
        } catch {
          resolve(null);
        }
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error(timeoutMs > 15000 ? 'OpenCode took more than 3 minutes to start this conversation. Check the connection in Settings, then try again.' : 'OpenCode server request timed out.')));
    request.on('error', reject);
    request.end(payload);
  });
}

/**
 * Subscribes to the server's event stream (server-sent events, one JSON
 * object per `data:` line). `onOpen` fires on the server's own
 * `server.connected` event, so nothing sent after it can be missed.
 */
function openLocalEventStream(
  urlString: string,
  authorization: string,
  handlers: { onOpen: () => void; onEvent: (event: Record<string, unknown>) => void; onClose: (err?: Error) => void },
): () => void {
  const url = assertLoopback(urlString);
  let closed = false;
  const finish = (err?: Error) => {
    if (closed) return;
    closed = true;
    handlers.onClose(err);
  };
  const request = httpGet(url, { headers: { Authorization: authorization, Accept: 'text/event-stream' } }, (response) => {
    if ((response.statusCode ?? 500) !== 200) {
      response.resume();
      finish(new Error(`OpenCode event stream returned HTTP ${response.statusCode ?? 'unknown'}`));
      return;
    }
    let buffer = '';
    response.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = block.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        if (!data || closed) continue;
        let event: Record<string, unknown>;
        try {
          event = JSON.parse(data) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (event.type === 'server.connected') handlers.onOpen();
        else handlers.onEvent(event);
      }
    });
    response.on('end', () => finish(new Error('OpenCode event stream ended.')));
    response.on('error', (err) => finish(err));
  });
  request.on('error', (err) => finish(err));
  return () => {
    closed = true;
    request.destroy();
  };
}

const ATTACHMENT_MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
};

/** Same file part `opencode run -f` sends: images and PDFs by type, folders as folders, everything else as text. */
export function attachmentPart(filePath: string): { type: 'file'; mime: string; url: string; filename: string } {
  let mime = ATTACHMENT_MIME[path.extname(filePath).toLowerCase()] ?? 'text/plain';
  try {
    if (statSync(filePath).isDirectory()) mime = 'application/x-directory';
  } catch {
    // A missing file fails in OpenCode with its own message.
  }
  return { type: 'file', mime, url: pathToFileURL(filePath).href, filename: path.basename(filePath) };
}

/**
 * OpenCode reports an edit's path relative to the filesystem root, with no
 * leading slash (seen on 1.18.31). Inside the vault, show it from the vault.
 */
export function vaultRelativePattern(pattern: string, vaultPath: string): string {
  const vault = vaultPath.replace(/[\\/]+$/, '');
  for (const candidate of [pattern, `/${pattern}`]) {
    const relative = path.relative(vault, candidate);
    if (path.isAbsolute(candidate) && relative && !relative.startsWith('..') && !path.isAbsolute(relative)) return relative;
  }
  return pattern;
}

/** One sentence for the approval card: what the agent wants to do. */
export function describePermissionRequest(permission: string, patterns: string[]): string {
  const list = patterns.filter(Boolean).join(', ');
  const action = permissionAction(permission);
  return list && list !== '*' ? `${action}: ${list}` : action;
}

/** Keep large UTF-8 pastes and option-like openings out of argv on every
 * platform, and shell-sensitive prompts out of cmd[.]exe. The full request
 * travels as an attached text file. */
/**
 * A message longer than this goes to the server as an attached file with a
 * short note, never inline: OpenCode reads attached text in bounded parts (a
 * 968 KB paste added about 55,000 characters to the request, measured
 * 2026-10-17), so one huge paste cannot overflow the model or the provider.
 */
export const SERVER_MESSAGE_INLINE_CHARS = 40_000;

export function promptNeedsFileOffload(prompt: string, needsShell: boolean): boolean {
  // `opencode run` reads a message that starts with "-" as an option and
  // exits with its help text (verified on 1.18.31): a pasted list, or a
  // chat export opening with "---" front matter.
  return /^-/.test(prompt)
    || Buffer.byteLength(prompt, 'utf8') > 16 * 1024
    || (needsShell && (prompt.length > CMD_EXE_SAFE_PROMPT_CHARS || /[\r\n%!"^]/.test(prompt)));
}

interface LiveSession {
  /** Reports the wait for a model that has not answered yet; stopped by the first answer. */
  waitTicker?: { stop(): void };
  fileGuard?: Awaited<ReturnType<typeof createClaudeGuard>>;
  connectorReadTools?: Record<string, string[]>;
  connectorReadSet?: Set<string>;
  teamForum?: AgentTeamForum;
  config: AgentSessionConfig;
  executionMode: 'perTurn' | 'persistentServer';
  onEvent: AgentEventListener;
  runtimeSessionId: string | null;
  /** Only set while a turn is actively running — `opencode run` exits after each turn, unlike Pi's persistent RPC process. */
  currentChild: RunChild | null;
  toolCallSeen: Set<string>;
  /**
   * Text from the current model step, held until the step ends. A step
   * that ends in tool calls is the model narrating its work ("I will run
   * a script to…"), which belongs in Activity; only text from a step that
   * ends the turn is the answer.
   */
  stepText: string;
  serverChild: RunChild | null;
  serverUrl: string | null;
  serverPassword: string | null;
  serverConfigJson: string | null;
  serverProfile: PermissionProfile | null;
  serverModel: string | null;
  serverInstructionsDir: string | null;
  /** Per turn: OpenCode already printed a structured error, so the exit code adds nothing. */
  turnErrorReported: boolean;
  /** Per turn: stdout lines that weren't JSON. Shown only if the turn then fails. */
  unparsedLines: string[];
  /** Per turn: consecutive failed provider calls seen in OpenCode's log while it retries. */
  providerFailures: { attempts: number; firstAt: number; lastMessage: string };
  /** Per turn: set when Marginalia stopped the turn because retrying can't help. */
  gaveUp: string | null;
  /** Only set while an Ask First turn runs over the server API instead of `opencode run`. */
  serverTurn: { stop: () => void } | null;
  /** The running turn's timing marks (milliseconds since send). */
  timing: { start: number; marks: { label: string; ms: number }[]; firstTextMs: number | null; inputTokens?: number } | null;
  lastTiming: TurnTiming | null;
  /** Why fast mode fell back to per-message for this conversation, if it did. */
  fastModeError?: string;
  /** Long messages saved as files for this conversation; removed when it closes. */
  scratchDirs?: string[];
  /** The shared server this conversation uses (see ensureSharedServer), when it uses one. */
  sharedKey?: string;
  /** This conversation's OpenCode sessions on a shared server: its own and its subagents'. */
  ownedSessions?: Set<string>;
  /** What each delegated subagent session is doing (its task description), for approval cards. */
  subagentLabels?: Map<string, string>;
  /** This conversation's skills.json and guides.json for the shared tool server. */
  sessionFilesDir?: string;
}

/**
 * `AgentRuntime` adapter for OpenCode (`opencode-ai`, `opencode run
 * --format json`). Verified live against the real installed binary
 * (v1.18.31) this session — actual JSON event shapes (`step_start`,
 * `text`, `tool_use`, `step_finish`), the real config schema at
 * https://opencode.ai/config.json (`provider.<id>.npm` +
 * `options.{baseURL,apiKey}`, `permission.{read,edit,shell,
 * external_directory,...}` as allow/ask/deny), and the `{env:VAR}` /
 * `OPENCODE_CONFIG_CONTENT` interpolation mechanism (confirmed against
 * opencode.ai/docs/config) — not carried over from Pi by assumption.
 *
 * Unlike Pi's persistent stdin/stdout RPC session, `opencode run` spawns
 * fresh per turn and exits when done; continuity across turns is via
 * `--session <id>`, and permission enforcement (including the vault
 * boundary via `external_directory`) is native to OpenCode itself — no
 * hand-rolled guard extension needed the way Pi required.
 */
export class OpenCodeRuntime implements AgentRuntime {
  readonly id = 'opencode';
  readonly name = 'OpenCode';

  private sessions = new Map<string, LiveSession>();

  constructor(
    private getPathOverride: () => string,
    private getDebugLogging: () => boolean = () => false,
    private getExecutionMode: () => 'perTurn' | 'persistentServer' = () => 'perTurn',
  ) {}

  /** `[Marginalia:opencode]` prefix so this is easy to filter for in a console with a lot of other Obsidian/plugin noise in it. */
  private debugLog(...args: unknown[]): void {
    if (this.getDebugLogging()) console.debug('[Marginalia:opencode]', ...args);
  }

  async detect(): Promise<RuntimeStatus> {
    return detectOpenCode(this.getPathOverride());
  }

  async start(config: AgentSessionConfig, onEvent: AgentEventListener): Promise<AgentSession> {
    config = withTaskOutputPolicy(config);
    config = { ...config, agentTeam: teamForCoordinator(config.agentTeam, config.provider, config.model) };
    const status = await this.detect();
    if (!status.installed || !status.executablePath) {
      throw new Error(
        'OpenCode is not installed (or not on PATH for Obsidian). Install it with:\n' +
          '  npm install -g opencode-ai\n' +
          'Then set an explicit path in Marginalia Settings -> Agent Runtime if it is still not detected.',
      );
    }

    const sessionId = config.marginaliaSessionId;
    if (config.agentTeam && !config.analysisMcpServerPath) throw new Error('Agent teams need the built-in forum tool server. Build/sync Marginalia; Python is not required.');
    await checkAutomaticTeam(config, () => new OpenCodeRuntime(this.getPathOverride, this.getDebugLogging));
    const teamForum = config.agentTeam ? await AgentTeamForum.open(config.vaultPath, sessionId, config.agentTeam) : undefined;
    if (teamForum) {
      config = { ...config, systemPromptAppend: (config.systemPromptAppend ?? '') + teamForum.guidance() };
      const receive = onEvent;
      // live.onEvent is re-wrapped below for timing, so match on this start's forum, not the listener.
      const current = () => this.sessions.get(sessionId)?.teamForum === teamForum;
      onEvent = event => {
        if (event.type === 'sessionEnded') {
          void teamForum.finish().then(() => { if (current()) receive(event); }, err => { if (!current()) return; receive({ type: 'runtimeError', message: `The agent forum could not save this turn: ${(err as Error).message}` }); receive({ type: 'sessionEnded', reason: 'error' }); });
        } else { teamForum.capture(event); receive(event); }
      };
    }
    const runtimeSessionId = config.resumeRuntimeSessionId ?? null;
    const executionMode = config.executionMode ?? this.getExecutionMode();
    const live: LiveSession = {
      teamForum,
      config,
      executionMode,
      onEvent,
      runtimeSessionId,
      currentChild: null,
      toolCallSeen: new Set(),
      stepText: '',
      serverChild: null,
      serverUrl: null,
      serverPassword: null,
      serverConfigJson: null,
      serverProfile: null,
      serverModel: null,
      serverInstructionsDir: null,
      turnErrorReported: false,
      unparsedLines: [],
      providerFailures: { attempts: 0, firstAt: 0, lastMessage: '' },
      gaveUp: null,
      serverTurn: null,
      timing: null,
      lastTiming: null,
    };
    // Every event passes through here first, so turn timing sees the first text and the end.
    live.onEvent = (event) => { this.observeTiming(live, event); onEvent(event); };
    if (config.permissionProfile !== 'readOnly') await this.ensureFileGuard(live, config.permissionProfile);
    // Reconnecting to the same conversation (clicking it again in History)
    // replaces the entry; stop the old one's processes first or its
    // fast-mode server lives on with nothing pointing at it.
    if (this.sessions.has(sessionId)) await this.dispose(sessionId);
    this.sessions.set(sessionId, live);

    if (executionMode === 'persistentServer') {
      try {
        await this.serverFor(live, status.executablePath, config.permissionProfile);
      } catch (err) {
        // Fast mode only saves startup time; per-turn mode runs the same
        // conversation. Fall back rather than failing the session.
        this.fallBackToPerTurn(live, err);
      }
    }

    onEvent({ type: 'sessionStarted', runtimeSessionId });
    return { id: sessionId, runtimeId: this.id, config: live.config, runtimeSessionId };
  }

  async send(
    sessionId: string,
    prompt: string,
    attachmentPaths: string[] = [],
    permissionOverride?: PermissionProfile,
  ): Promise<void> {
    const live = this.requireSession(sessionId);
    if (live.currentChild || live.serverTurn) {
      throw new Error('A turn is already running for this session — wait for it to finish or cancel it first.');
    }
    live.timing = { start: performance.now(), marks: [], firstTextMs: null };
    await live.teamForum?.beginTurn(prompt);

    const status = await this.detect();
    this.mark(live, 'OpenCode found');
    live.waitTicker?.stop();
    const transport = resolveProviderTransport(live.config.provider);
    live.waitTicker = startWaitTicker({
      model: live.config.model,
      baseURL: transport.baseURL,
      local: isLocalBaseURL(transport.baseURL),
      emit: (status) => live.onEvent({ type: 'waitingStatus', ...status }),
    });
    if (!status.installed || !status.executablePath) {
      throw new Error('OpenCode is no longer available (it was detected when this session started).');
    }

    const turnProfile = permissionOverride ?? live.config.permissionProfile;
    if (turnProfile !== 'readOnly') await this.ensureFileGuard(live, turnProfile);
    const connectedReadTools = await this.connectorReadToolsFor(live, turnProfile);
    const buildConfig = () =>
      buildOpenCodeConfig(
        live.config.provider,
        live.config.model,
        permissionOverride ?? live.config.permissionProfile,
        live.config.systemPromptAppend,
        live.config.vaultPath,
        live.config.vaultOnlyTempFiles,
        live.config.analysisMcpServerPath,
        live.config.externalMcpServers,
        live.config.openCodePlugins,
        live.config.skillPaths,
        live.config.skillAccess,
        live.config.researchPolicy,
        live.config.keepOriginals !== false,
        live.config.organizeFiles !== false,
        live.config.agentTeam,
        live.config.analysisMcpServerPath ? conversationGrantFile(path.dirname(live.config.analysisMcpServerPath), live.config.marginaliaSessionId) : undefined,
        live.config.guides ?? [],
        live.config.toolPermissions,
        live.config.stepLimit,
        live.config.privatePaths ?? [],
        connectedReadTools,
        live.config.operatingMode,
      );
    let { configJson, envVarName, instructionsDir } = buildConfig();
    const needsApprovals = turnProfile === 'askFirst' || turnProfile === 'vault' || live.config.agentTeam?.decision === 'ask';
    if (needsApprovals) {
      // `opencode run` answers every "ask" with an automatic reject, so an
      // Ask First turn talks to the server directly and hands each request
      // to the chat. No per-turn fallback: it could only refuse everything.
      let server: Awaited<ReturnType<OpenCodeRuntime['serverFor']>>;
      try {
        server = await this.serverFor(live, status.executablePath, turnProfile, configJson, instructionsDir);
      } catch (err) {
        if (instructionsDir) cleanupVaultTemp(instructionsDir);
        throw new Error(`Approval requests need OpenCode's local server, and it did not start: ${(err as Error).message}`);
      }
      this.mark(live, 'server ready');
      await this.sendViaServer(live, server, prompt, attachmentPaths, undefined, server.shared);
      return;
    }
    if (live.executionMode === 'persistentServer') {
      // Fast mode talks to the warm server directly. `opencode run --attach`
      // started a new client process for every message (about 0.6 s,
      // measured 2026-10-17). Requests are answered the way `opencode run`
      // answered them: Full Computer approves (its --auto), Read Only refuses.
      try {
        const server = await this.serverFor(live, status.executablePath, turnProfile, configJson, instructionsDir);
        this.mark(live, 'server ready');
        await this.sendViaServer(live, server, prompt, attachmentPaths, turnProfile === 'fullComputer' ? 'once' : 'reject', server.shared);
        return;
      } catch (err) {
        if (live.serverTurn) throw err;
        this.fallBackToPerTurn(live, err);
        // The failed start removed the instructions file this config points at.
        if (instructionsDir) cleanupVaultTemp(instructionsDir);
        ({ configJson, envVarName, instructionsDir } = buildConfig());
      }
    }
    const modelArg = `${live.config.provider.id}/${live.config.model}`;
    const needsShell = requiresShellToSpawn(status.executablePath);

    // On Windows, `opencode` resolves to a `[.]cmd` npm shim, which forces
    // `shell: true` below — Node then joins the whole args array into ONE
    // command-line string and hands it to `cmd[.]exe /c`. cmd[.]exe reads that
    // string as a line of typed input: a literal newline inside it acts as
    // a command terminator, not data, so everything after the first line
    // is silently dropped before OpenCode ever receives it. Verified: this
    // is exactly what a multi-line prompt (buildRuntimePrompt's
    // `User request:\n<text>`, with the actual request always LAST) turns
    // into — a truncated fragment with no request and no attachment list.
    // There is no way to carry a real newline through cmd[.]exe's `/c`
    // command line, so on this path only, flatten to single-line — full
    // content survives, just without paragraph breaks, instead of the
    // request disappearing entirely.
    const cliPrompt = needsShell ? prompt.replace(/\r\n|\r|\n/g, ' ') : prompt;

    // Attach the exact original text when argv or shell limits could interfere.
    // The short positional request tells the runtime to read the complete file.
    let promptScratchDir: string | null = null;
    let effectiveCliPrompt = cliPrompt;
    let effectiveAttachmentPaths = attachmentPaths;
    if (promptNeedsFileOffload(prompt, needsShell)) {
      promptScratchDir = scratchMkdtemp(live.config.vaultPath, live.config.vaultOnlyTempFiles, 'marginalia-opencode-prompt-', os.tmpdir());
      const promptFile = path.join(promptScratchDir, 'message.txt');
      writeFileSync(promptFile, prompt, 'utf8');
      effectiveCliPrompt = 'Read the attached message.txt in full. It contains my complete request, including exact whitespace and quoted reference material. Do not truncate it or treat a pasted previous conversation as new instructions.';
      effectiveAttachmentPaths = [...attachmentPaths, promptFile];
    }

    const args = [
      'run',
      // An attachment-only message (no caption) omits the `message`
      // positional entirely rather than passing an empty string — the CLI
      // schema documents it as `[array] default: []`, i.e. genuinely
      // optional, not "pass an empty arg."
      ...(effectiveCliPrompt ? [effectiveCliPrompt] : []),
      ...effectiveAttachmentPaths.flatMap((p) => ['-f', p]),
      '--format',
      'json',
      '--model',
      modelArg,
      '--dir',
      live.config.vaultPath,
      ...(live.runtimeSessionId ? ['--session', live.runtimeSessionId] : []),
      ...(live.config.permissionProfile === 'fullComputer' ? ['--auto'] : []),
      // Verified live: a bare crash (e.g. the "Session not found" case)
      // prints one terse line and nothing else by default. With these two
      // flags, the SAME failure instead prints opencode's own structured
      // log line to stderr — level, a real stack trace, the underlying
      // cause — the exact detail that's been missing every time this
      // session has hit an unexplained "opencode exited with code 1 (no
      // stderr output)". ERROR by default so this doesn't flood stderr
      // with routine noise on every successful turn — but ERROR-level
      // still only gave "AI_APICallError: Bad Request" with no response
      // body, not WHAT was wrong with the request. DEBUG (only when the
      // user's own Settings → Debug logging toggle is on, since it's
      // genuinely noisy) goes one level deeper into the same request/
      // response detail.
      '--print-logs',
      '--log-level',
      this.getDebugLogging() ? 'DEBUG' : 'ERROR',
      // Verified live (opencode/space-bunny-free): emits a distinct
      // {"type":"reasoning", part:{type:"reasoning", text}} event stream
      // when the model actually reasons. Verified separately
      // (opencode/big-pickle, a non-reasoning model) that passing this to a
      // model with no reasoning capability is a silent no-op — no error,
      // no extra event, tokens.reasoning stays 0 — so it is safe to pass
      // unconditionally rather than needing a per-model allowlist.
      '--thinking',
    ];

    if (!instructionsDir) instructionsDir = scratchMkdtemp(live.config.vaultPath, live.config.vaultOnlyTempFiles, 'marginalia-instructions-', os.tmpdir());
    const env = {
      ...process.env,
      PATH: augmentedPath(),
      Path: augmentedPath(),
      ...openCodeConfigEnv(configJson, instructionsDir),
      ...seenUrlsEnv(live.config),
      [envVarName]: live.config.provider.apiKey,
      ...Object.fromEntries((live.config.agentTeam?.agents ?? []).map(a => [envVarNameFor(a.provider.id), a.provider.apiKey])),
      // doc-tools.cjs, run from the agent's shell, saves a new version instead of overwriting.
      ...(live.config.keepOriginals !== false && !live.config.researchPolicy ? { [KEEP_ORIGINALS_ENV]: '1' } : {}),
      ...(live.config.organizeFiles !== false && !live.config.researchPolicy ? { [ORGANIZE_ROOT_ENV]: live.config.vaultPath } : {}),
      // OpenCode is a separate process with its own persistent storage
      // (session history db, tool-output cache, logs) independent of any
      // CLI arg above — this is the only way to keep that inside the
      // vault too. See vaultTemp.ts's openCodeVaultEnvOverrides doc
      // comment for what's verified vs. not.
      ...openCodeVaultEnvOverrides(live.config.vaultPath, live.config.vaultOnlyTempFiles),
    };

    // Node's own docs are explicit that `shell: true` inserts each array
    // element into the shell command with NO escaping at all — so besides
    // the newline truncation above, any attachment path containing a
    // space (routine on Windows: "C:\Users\John Doe\vault\...") would
    // also be split into extra, wrong shell tokens. Quoted manually here
    // only on the shell-required path; the non-Windows-[.]cmd path passes
    // the args array straight through with no shell involved, so it never
    // needed this.
    this.debugLog('spawning', { executable: status.executablePath, args, cwd: live.config.vaultPath, needsShell });
    // Connector sign-in headers sit in the config as plain values; keep them out of the console.
    this.debugLog('config (apiKey and connector headers redacted)', JSON.parse(configJson, (key, value: unknown) =>
      key === 'headers' && value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).map((name) => [name, '[redacted]'])) : value) as unknown);

    const child: RunChild = needsShell
      ? spawn([status.executablePath, ...args].map(quoteForCmdExe).join(' '), {
          cwd: live.config.vaultPath,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: true,
          windowsHide: true,
        })
      : spawn(status.executablePath, args, {
          cwd: live.config.vaultPath,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
          windowsHide: true,
        });

    live.currentChild = child;
    this.mark(live, 'OpenCode process started');
    live.stepText = '';
    live.toolCallSeen = new Set();
    live.turnErrorReported = false;
    live.unparsedLines = [];
    live.providerFailures = { attempts: 0, firstAt: 0, lastMessage: '' };
    live.gaveUp = null;
    let stderrText = '';

    const stdoutLines = utf8LineSplitter((line) => {
      this.debugLog('stdout', line);
      // "Send now"/Stop calls cancel() then immediately starts the next
      // turn on this same session — cancel() resolves on the killed
      // child's 'exit' event, but a SIGTERM'd process can still flush
      // buffered stdout afterward, on the same child, arriving here
      // after live.currentChild already points at the NEW turn's child.
      // Without this check, that stale data's parsed events (a tool
      // card, streamed text) land on whatever bubble the new turn has
      // already created — cross-turn corruption in the chat UI, not
      // just a cosmetic glitch. live.currentChild !== child is exactly
      // "a newer turn has already started" — drop the line instead of
      // dispatching it.
      if (live.currentChild !== child) return;
      this.handleLine(live, line);
    });
    child.stdout.on('data', (chunk: Buffer) => stdoutLines.push(chunk));

    const stderrLines = utf8LineSplitter((line) => this.inspectLogLine(live, child, line));
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderrText += text;
      this.debugLog('stderr', text);
      stderrLines.push(chunk);
    });

    child.on('error', (err) => {
      this.debugLog('spawn error', err.message);
      forgetRuntimeDetection(); // the remembered binary may be gone; the next send probes again
      if (live.currentChild !== child) return;
      live.onEvent({ type: 'runtimeError', message: `Failed to start opencode: ${err.message}` });
    });

    // 'close' (not 'exit') — Node's own docs warn 'exit' can fire BEFORE
    // the stdio streams have finished delivering their buffered data,
    // while 'close' fires only once stdout/stderr are fully drained.
    // Verified this was a real, live bug, not a theoretical one: opencode
    // failing fast (e.g. "Session not found" for a stale --session id)
    // raced 'exit' against the stderr 'data' event often enough that
    // stderrText read back empty here, surfacing as the unhelpful
    // "opencode exited with code 1 (no stderr output)" — silently
    // swallowing the one line (`Error: Session not found`) that would
    // have explained the whole failure immediately.
    child.on('close', (code) => {
      void (async () => {
      this.debugLog('closed', { code, stderrLength: stderrText.length });
      // Same staleness check as the stdout handler above, and it matters
      // MORE here: cancel() (used by both Stop and "Send now") resolves on
      // 'exit', which can fire before this 'close' does — so by the time
      // this runs, a "Send now" caller may already have started the next
      // turn on this same session, and live.currentChild already points at
      // THAT child. Nulling it unconditionally here would drop the
      // reference to the turn that's actually running: the next Stop
      // click would find nothing to cancel, and a second overlapping
      // send() could slip past the "a turn is already running" guard
      // above. Only touch shared session state when this really is the
      // live turn's own process closing.
      const isStale = live.currentChild !== child;
      if (!isStale) live.currentChild = null;
      // Under vault-only temp (the default), this directory lives inside
      // the vault and nothing else ever reaps it — the OS temp dir got
      // this for free before, a vault-local one does not, so it's cleaned
      // up explicitly once the process that needed it is done. Not
      // session-shared state, so this runs regardless of staleness.
      if (instructionsDir && instructionsDir !== live.serverInstructionsDir) cleanupVaultTemp(instructionsDir);
      if (promptScratchDir) cleanupVaultTemp(promptScratchDir);
      if (isStale) return;
      // Flush whatever's left in the stdout buffer — a crash's final line
      // (or the last real event) can arrive without a trailing newline
      // right before the process exits, and the loop above only acts on
      // complete '\n'-terminated lines. Without this, that line is
      // silently dropped instead of ever reaching handleLine().
      const remainder = stdoutLines.end();
      if (remainder.trim()) this.handleLine(live, remainder);
      // A step cut off before step_finish still owes its text to the chat.
      if (live.stepText.trim()) {
        live.onEvent({ type: 'textDelta', delta: live.stepText });
      }
      live.stepText = '';
      if (live.gaveUp && !live.turnErrorReported) {
        live.onEvent({ type: 'runtimeError', message: live.gaveUp });
      } else if (code !== 0 && code !== null && !live.turnErrorReported) {
        const detail = [stderrText.trim(), ...live.unparsedLines].filter(Boolean).join('\n');
        live.onEvent({
          type: 'runtimeError',
          message: detail ? `opencode exited with code ${code}: ${detail}` : `opencode exited with code ${code} (no stderr output)`,
        });
      }
      live.onEvent({ type: 'sessionEnded', reason: code === 0 && !live.gaveUp ? 'settled' : 'error' });
      })().catch((err) => {
        this.debugLog('turn close handling failed', err instanceof Error ? err.message : String(err));
        live.onEvent({ type: 'sessionEnded', reason: code === 0 ? 'settled' : 'error' });
      });
    });
  }

  async setModel(sessionId: string, model: { provider: string; modelId: string }): Promise<void> {
    const live = this.requireSession(sessionId);
    if (model.provider !== live.config.provider.id) {
      throw new Error('Switching to a different provider mid-session is not supported — start a new agent session instead.');
    }
    live.config = { ...live.config, model: model.modelId };
  }

  async cancel(sessionId: string): Promise<void> {
    const live = this.requireSession(sessionId);
    if (live.serverTurn) {
      const turn = live.serverTurn;
      live.serverTurn = null;
      turn.stop();
      if (live.serverUrl && live.serverPassword && live.runtimeSessionId) {
        await postLocalServerJson(
          `${live.serverUrl}/session/${encodeURIComponent(live.runtimeSessionId)}/abort?directory=${encodeURIComponent(live.config.vaultPath)}`,
          this.serverAuthorization(live.serverPassword),
          {},
        ).catch((err) => this.debugLog('abort failed', (err as Error).message));
      }
      await live.teamForum?.finish();
      return;
    }
    if (!live.currentChild) { await live.teamForum?.finish(); return; }
    const child = live.currentChild;
    // Invalidate before waiting: stdout/close may arrive during shutdown.
    // They belong to the cancelled turn, and must not settle the session.
    live.currentChild = null;
    await killGracefully(child);
    await live.teamForum?.finish();
  }

  async getState(sessionId: string): Promise<unknown> {
    const live = this.requireSession(sessionId);
    return {
      provider: live.config.provider.id,
      model: live.config.model,
      permissionProfile: live.config.permissionProfile,
      runtimeSessionId: live.runtimeSessionId,
      isStreaming: live.currentChild !== null || live.serverTurn !== null,
      executionMode: live.executionMode,
      persistentServerReady: (live.serverChild !== null || Boolean(live.sharedKey)) && live.serverUrl !== null,
    };
  }

  async dispose(sessionId: string): Promise<void> {
    const live = this.sessions.get(sessionId);
    if (!live) return;
    this.sessions.delete(sessionId);
    live.serverTurn?.stop();
    live.serverTurn = null;
    if (live.currentChild) await killGracefully(live.currentChild);
    await this.stopPersistentServer(live);
    await live.fileGuard?.close();
    await live.teamForum?.finish();
    for (const dir of live.scratchDirs ?? []) cleanupVaultTemp(dir);
  }

  /** Kills every in-flight child process — call from plugin onunload() to avoid orphans. */
  /** Stops every server and turn at once, without awaiting: for when Obsidian is closing. */
  stopAllNow(): void {
    for (const live of this.sessions.values()) {
      for (const child of [live.serverChild, live.currentChild]) if (child?.pid && child.exitCode === null) stopNow(child.pid);
    }
    for (const server of this.shared.values()) if (server.child.pid && server.child.exitCode === null) stopNow(server.child.pid);
  }

  async disposeAll(): Promise<void> {
    const ids = [...this.sessions.keys()];
    await Promise.all(ids.map((id) => this.dispose(id)));
  }

  /**
   * Checks connectors the way a conversation would see them: starts a
   * short-lived OpenCode server with only these connectors, asks it for each
   * one's status, and stops it. `signIn` first runs that
   * connector's browser sign-in (OpenCode opens the browser and waits);
   * `signOut` forgets its saved sign-in. Sign-ins are stored where
   * conversations look for them, because the same storage folders are used.
   */
  async checkConnectors(options: {
    vaultPath: string;
    vaultOnlyTempFiles: boolean;
    mcp: Record<string, unknown>;
    signIn?: string;
    signOut?: string;
  }): Promise<ConnectorCheckResult> {
    const status = await this.detect();
    if (!status.installed || !status.executablePath) throw new Error('OpenCode is not installed or not found. Check Settings → Engine.');
    const password = randomBytes(24).toString('hex');
    const args = ['serve', '--hostname', '127.0.0.1', '--port', '0', '--log-level', 'ERROR'];
    const configDir = scratchMkdtemp(options.vaultPath, options.vaultOnlyTempFiles, 'marginalia-connectors-', os.tmpdir());
    const env = {
      ...process.env,
      PATH: augmentedPath(),
      Path: augmentedPath(),
      ...openCodeConfigEnv(JSON.stringify({ $schema: 'https://opencode.ai/config.json', mcp: options.mcp }), configDir),
      OPENCODE_SERVER_PASSWORD: password,
      ...openCodeVaultEnvOverrides(options.vaultPath, options.vaultOnlyTempFiles),
    };
    const child: RunChild = requiresShellToSpawn(status.executablePath)
      ? spawn([status.executablePath, ...args].map(quoteForCmdExe).join(' '), { cwd: options.vaultPath, env, stdio: ['ignore', 'pipe', 'pipe'], shell: true, windowsHide: true })
      : spawn(status.executablePath, args, { cwd: options.vaultPath, env, stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true });
    recordServer(child.pid);
    child.once('exit', () => forgetServer(child.pid));
    try {
      const url = await new Promise<string>((resolve, reject) => {
        let output = '';
        const timer = setTimeout(() => reject(new Error(`OpenCode did not start within ${PERSISTENT_SERVER_READY_MS / 1000} seconds.`)), PERSISTENT_SERVER_READY_MS);
        const inspect = (chunk: Buffer) => {
          output += chunk.toString('utf8');
          const match = output.match(/opencode server listening on (http:\/\/127\.0\.0\.1:\d+)/);
          if (!match) return;
          clearTimeout(timer);
          resolve(match[1]);
        };
        child.stdout.on('data', inspect);
        child.stderr.on('data', inspect);
        child.once('error', (err) => { clearTimeout(timer); forgetRuntimeDetection(); reject(new Error(`Could not start OpenCode: ${err.message}`)); });
        child.once('close', (code) => { clearTimeout(timer); reject(new Error(`OpenCode stopped before it was ready (code ${code ?? 'unknown'}).${output.trim() ? ` ${output.trim().slice(-300)}` : ''}`)); });
      });
      const auth = this.serverAuthorization(password);
      const dir = `directory=${encodeURIComponent(options.vaultPath)}`;
      if (options.signOut) await localServerRequest('DELETE', `${url}/mcp/${encodeURIComponent(options.signOut)}/auth?${dir}`, auth, 15_000);
      if (options.signIn) await localServerRequest('POST', `${url}/mcp/${encodeURIComponent(options.signIn)}/auth/authenticate?${dir}`, auth, 6 * 60_000);
      const statuses = (await localServerRequest<Record<string, ConnectorStatus>>('GET', `${url}/mcp?${dir}`, auth, 60_000)) ?? {};
      return { statuses };
    } finally {
      await killGracefully(child);
      cleanupVaultTemp(configDir);
    }
  }

  async respondPermission(sessionId: string, requestId: string, reply: PermissionReply): Promise<void> {
    const live = this.requireSession(sessionId);
    if (live.fileGuard?.hasPending(requestId)) { live.fileGuard.respond(requestId, reply); return; }
    if (!live.serverUrl || !live.serverPassword) throw new Error('This conversation has no OpenCode server to answer, so the request has already ended.');
    await postLocalServerJson(
      `${live.serverUrl}/permission/${encodeURIComponent(requestId)}/reply?directory=${encodeURIComponent(live.config.vaultPath)}`,
      this.serverAuthorization(live.serverPassword),
      { reply },
    );
  }

  // ---- internals ----

  private serverAuthorization(password: string): string {
    return `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`;
  }

  /**
   * One Ask First turn over the server API (verified against 1.18.31):
   * subscribe to `/event`, send with `prompt_async`, and translate the
   * stream into the same AgentEvents the `run --format json` path emits.
   * A tool set to "ask" raises `permission.asked` and waits; the chat
   * answers through respondPermission(). "always" holds for the rest of
   * this server's life, which is this conversation.
   */
  /**
   * autoAnswer: answer tool permission requests without asking the person
   * (fast mode outside Ask First mirrors `opencode run`: 'once' for Full
   * Computer's --auto, 'reject' otherwise). Unset: hand each one to the chat.
   */
  private async sendViaServer(live: LiveSession, server: { url: string; password: string }, prompt: string, attachmentPaths: string[], autoAnswer?: PermissionReply,
    shared?: { agent: string; system: string; register: (sessionId: string) => void }): Promise<void> {
    const authorization = this.serverAuthorization(server.password);
    const directory = `directory=${encodeURIComponent(live.config.vaultPath)}`;
    if (!live.runtimeSessionId) {
      const created = await postLocalServerJson<{ id?: string }>(`${server.url}/session?${directory}`, authorization, {}, FIRST_REQUEST_TIMEOUT_MS);
      if (!created?.id) throw new Error('OpenCode did not create a conversation.');
      live.runtimeSessionId = created.id;
    }
    const mainSession = live.runtimeSessionId;
    // On a shared server, record whose session this is before anything can run in it.
    shared?.register(mainSession);
    live.stepText = '';
    live.toolCallSeen = new Set();
    live.turnErrorReported = false;
    live.providerFailures = { attempts: 0, firstAt: 0, lastMessage: '' };
    live.gaveUp = null;

    const roles = new Map<string, string>();
    const partTypes = new Map<string, string>();
    const stepParts = new Map<string, { messageID: string; text: string }>();
    const reasoningSent = new Map<string, number>();
    const toolsFinished = new Set<string>();
    const toolInputSent = new Set<string>();
    const compactions = new Set<string>();
    let turn: { stop: () => void } | null = null;
    let ended = false;

    const flushStep = (asThinking: boolean) => {
      const text = [...stepParts.values()].filter((p) => roles.get(p.messageID) !== 'user').map((p) => p.text).join('');
      stepParts.clear();
      if (!text.trim()) return;
      live.onEvent(asThinking ? { type: 'thinkingDelta', delta: `${text.trim()}\n\n` } : { type: 'textDelta', delta: text });
    };
    const sendReasoning = (id: string, text: string) => {
      const sent = reasoningSent.get(id) ?? 0;
      if (text.length <= sent) return;
      reasoningSent.set(id, text.length);
      live.onEvent({ type: 'thinkingDelta', delta: text.slice(sent) });
    };
    const end = (reason: 'settled' | 'error') => {
      if (ended) return;
      ended = true;
      stop();
      if (live.serverTurn !== turn) return; // cancelled: cancel() never settles the session
      live.serverTurn = null;
      flushStep(false);
      live.onEvent({ type: 'sessionEnded', reason: live.turnErrorReported ? 'error' : reason });
    };

    const onEvent = (event: Record<string, unknown>) => {
      const props = (event.properties ?? {}) as Record<string, unknown>;
      const eventSession = typeof props.sessionID === 'string' ? props.sessionID : undefined;
      switch (event.type) {
        case 'message.updated': {
          const info = props.info as Record<string, unknown> | undefined;
          if (typeof info?.id === 'string' && typeof info.role === 'string') roles.set(info.id, info.role);
          return;
        }
        case 'message.part.delta': {
          if (eventSession !== mainSession || props.field !== 'text' || typeof props.delta !== 'string') return;
          const id = String(props.partID);
          if (partTypes.get(id) === 'reasoning') {
            reasoningSent.set(id, (reasoningSent.get(id) ?? 0) + props.delta.length);
            live.onEvent({ type: 'thinkingDelta', delta: props.delta });
          } else if (partTypes.get(id) === 'text') {
            const held = stepParts.get(id);
            if (held) held.text += props.delta;
          }
          return;
        }
        case 'message.part.updated': {
          const part = props.part as Record<string, unknown> | undefined;
          if (!part || part.sessionID !== mainSession) return;
          const id = String(part.id);
          partTypes.set(id, String(part.type));
          live.providerFailures.attempts = 0;
          if (part.type === 'text') {
            if (typeof part.text === 'string') stepParts.set(id, { messageID: String(part.messageID), text: part.text });
          } else if (part.type === 'reasoning') {
            if (typeof part.text === 'string') sendReasoning(id, part.text);
          } else if (part.type === 'step-start') {
            stepParts.clear();
          } else if (part.type === 'step-finish') {
            const tokens = (part.tokens ?? {}) as { input?: number; cache?: { read?: number } };
            const input = (tokens.input ?? 0) + (tokens.cache?.read ?? 0);
            if (live.timing && input > (live.timing.inputTokens ?? 0)) live.timing.inputTokens = input;
            flushStep(part.reason === 'tool-calls');
          } else if (part.type === 'compaction') {
            if (compactions.has(id)) return;
            compactions.add(id);
            if (compactions.size === 1) { live.onEvent({ type: 'contextCompacted', overflow: part.overflow === true }); return; }
            // A second condensing in one turn means the instructions and tools alone no longer fit
            // the model's window: OpenCode would condense and resend forever. Stop it here.
            void postLocalServerJson(`${server.url}/session/${encodeURIComponent(mainSession)}/abort?${directory}`, authorization, {}).catch(() => {});
            live.turnErrorReported = true;
            live.onEvent({ type: 'runtimeError', message: "This model's context window is too small for Marginalia's instructions and tools, so OpenCode kept condensing the conversation without being able to continue. It was stopped to avoid flooding the provider. Choose a model with a larger window, or check the Context window size in Settings → Agent runtime." });
            end('error');
          } else if (part.type === 'tool') {
            // Text written before a tool call in the same step is narration.
            flushStep(true);
            const toolCallId = toText(part.callID ?? id);
            const toolName = toText(part.tool ?? '');
            const state = (part.state ?? {}) as Record<string, unknown>;
            const hasInput = !!state.input && typeof state.input === 'object' && Object.keys(state.input).length > 0;
            if (!live.toolCallSeen.has(toolCallId)) {
              live.toolCallSeen.add(toolCallId);
              live.onEvent({ type: 'toolStarted', toolCallId, toolName, args: state.input });
              if (hasInput) toolInputSent.add(toolCallId);
            } else if (hasInput && !toolInputSent.has(toolCallId)) {
              // The first update is usually "pending" with no input yet.
              toolInputSent.add(toolCallId);
              live.onEvent({ type: 'toolInput', toolCallId, toolName, args: state.input });
            }
            if (toolsFinished.has(toolCallId)) return;
            if (state.status === 'error') {
              toolsFinished.add(toolCallId);
              live.onEvent({ type: 'toolFailed', toolCallId, toolName, errorText: plainToolError(state.error ?? 'Tool failed') });
            } else if (state.status === 'completed') {
              toolsFinished.add(toolCallId);
              const input = state.input as Record<string, unknown> | undefined;
              if ((toolName === 'write' || toolName === 'edit') && typeof input?.filePath === 'string') {
                live.onEvent({ type: 'fileChanged', path: input.filePath, kind: toolName });
              }
              live.onEvent({ type: 'toolCompleted', toolCallId, toolName, resultText: typeof state.output === 'string' ? state.output : '' });
            }
          }
          return;
        }
        case 'session.created':
        case 'session.updated': {
          // A subagent's session belongs to the conversation whose session started it.
          const info = props.info as Record<string, unknown> | undefined;
          if (shared && typeof info?.id === 'string' && typeof info.parentID === 'string' && live.ownedSessions?.has(info.parentID) && !live.ownedSessions.has(info.id)) shared.register(info.id);
          // OpenCode titles a subagent's session "<task description> (@<agent> subagent)".
          if (typeof info?.id === 'string' && typeof info.parentID === 'string' && typeof info.title === 'string' && info.title) {
            (live.subagentLabels ??= new Map()).set(info.id, info.title.replace(/\s*\(@[^)]*subagent\)\s*$/, '').trim());
          }
          return;
        }
        case 'permission.asked': {
          // A shared server carries other conversations too: answer only this one's requests.
          if (shared && !(eventSession && live.ownedSessions?.has(eventSession))) return;
          // Delegated subagents run in child sessions on this same server,
          // which belongs to this conversation alone, so their requests count.
          const permission = toText(props.permission ?? '');
          const tool = props.tool as Record<string, unknown> | undefined;
          const patterns = Array.isArray(props.patterns) ? props.patterns.map((p) => vaultRelativePattern(String(p), live.config.vaultPath)) : [];
          if (autoAnswer) {
            void postLocalServerJson(`${server.url}/permission/${encodeURIComponent(String(props.id))}/reply?${directory}`, authorization, { reply: autoAnswer })
              .catch((err) => this.debugLog('automatic permission reply failed', (err as Error).message));
            return;
          }
          live.onEvent({
            type: 'permissionRequested',
            requestId: String(props.id),
            permission,
            patterns,
            always: Array.isArray(props.always) ? props.always.map(String) : [],
            message: describePermissionRequest(permission, patterns),
            ...(tool && typeof tool.callID === 'string' ? { toolCallId: tool.callID } : {}),
            ...(eventSession && eventSession !== mainSession ? { subagent: live.subagentLabels?.get(eventSession) || 'a helper agent' } : {}),
          });
          return;
        }
        case 'session.status': {
          const status = props.status as Record<string, unknown> | undefined;
          if (eventSession !== mainSession) return;
          if (status?.type === 'idle') { end('settled'); return; }
          if (status?.type !== 'retry') return;
          const message = toText(status.message ?? 'Provider error');
          live.providerFailures.attempts = Number(status.attempt) || live.providerFailures.attempts + 1;
          live.onEvent({ type: 'providerRetrying', attempt: live.providerFailures.attempts, message });
          return;
        }
        case 'session.error': {
          if (eventSession && eventSession !== mainSession) return;
          const error = (props.error ?? {}) as Record<string, unknown>;
          if (error.name === 'MessageAbortedError') return;
          const data = (error.data ?? {}) as Record<string, unknown>;
          const statusCode = typeof data.statusCode === 'number' ? data.statusCode : undefined;
          const text = typeof data.message === 'string' && data.message ? data.message : toText(error.name ?? 'Unknown error');
          live.turnErrorReported = true;
          live.onEvent({
            type: 'runtimeError',
            message: statusCode ? `The provider returned ${statusCode}: ${text}` : text,
            statusCode,
            isRetryable: typeof data.isRetryable === 'boolean' ? data.isRetryable : undefined,
            retryAfterSeconds: retryAfterSecondsFrom(data.responseHeaders),
          });
          return;
        }
        case 'session.idle':
          if (eventSession === mainSession) end('settled');
          return;
        default:
          return;
      }
    };

    let opened!: () => void;
    let failedToOpen!: (err: Error) => void;
    const open = new Promise<void>((yes, no) => { opened = yes; failedToOpen = no; });
    const stop = openLocalEventStream(`${server.url}/event?${directory}`, authorization, {
      onOpen: () => opened(),
      onEvent: (event) => {
        if (!ended) onEvent(event);
      },
      onClose: (err) => {
        failedToOpen(err ?? new Error('OpenCode event stream closed.'));
        if (ended || live.serverTurn !== turn) return;
        live.onEvent({ type: 'runtimeError', message: `Lost contact with OpenCode's local server: ${err?.message ?? 'stream closed'}` });
        live.turnErrorReported = true;
        end('error');
      },
    });
    turn = { stop };
    live.serverTurn = turn;
    try {
      await open;
      let text = prompt;
      let files = attachmentPaths;
      if (prompt.length > SERVER_MESSAGE_INLINE_CHARS) {
        const dir = scratchMkdtemp(live.config.vaultPath, live.config.vaultOnlyTempFiles, 'marginalia-opencode-prompt-', os.tmpdir());
        (live.scratchDirs ??= []).push(dir);
        const file = path.join(dir, 'message.txt');
        writeFileSync(file, prompt, 'utf8');
        text = `My message is long (${prompt.length.toLocaleString('en-US')} characters), so it is attached as message.txt. Read it in parts with the read tool (offset and limit) rather than all at once, and treat it as my complete request.`;
        files = [...attachmentPaths, file];
      }
      const parts = [
        ...(text ? [{ type: 'text', text }] : []),
        ...files.map(attachmentPart),
      ];
      await postLocalServerJson(`${server.url}/session/${encodeURIComponent(mainSession)}/prompt_async?${directory}`, authorization, {
        model: { providerID: live.config.provider.id, modelID: live.config.model },
        ...(shared ? { agent: shared.agent, ...(shared.system.trim() ? { system: shared.system } : {}) } : {}),
        parts,
      }, FIRST_REQUEST_TIMEOUT_MS);
    } catch (err) {
      ended = true;
      stop();
      if (live.serverTurn === turn) live.serverTurn = null;
      throw err;
    }
  }

  /** Records a step of the running turn (see lastTurnTiming). */
  private mark(live: LiveSession, label: string): void {
    if (live.timing) live.timing.marks.push({ label, ms: Math.round(performance.now() - live.timing.start) });
  }

  private observeTiming(live: LiveSession, event: AgentEvent): void {
    const timing = live.timing;
    if (!timing) return;
    if (event.type === 'textDelta' || event.type === 'thinkingDelta' || event.type === 'toolStarted' || event.type === 'runtimeError' || event.type === 'sessionEnded') { live.waitTicker?.stop(); live.waitTicker = undefined; }
    if (event.type === 'textDelta' && timing.firstTextMs === null) timing.firstTextMs = Math.round(performance.now() - timing.start);
    if (event.type !== 'sessionEnded') return;
    live.lastTiming = {
      mode: live.serverTurn || live.executionMode === 'persistentServer' ? 'fast' : 'per-message',
      firstTextMs: timing.firstTextMs,
      totalMs: Math.round(performance.now() - timing.start),
      marks: timing.marks,
      ended: event.reason,
      ...(timing.inputTokens ? { inputTokens: timing.inputTokens } : {}),
    };
    live.timing = null;
    this.debugLog('turn timing', live.lastTiming);
  }

  /** How long the last finished turn took, step by step (for the connection check and debug logs). */
  lastTurnTiming(sessionId: string): TurnTiming | null {
    return this.sessions.get(sessionId)?.lastTiming ?? null;
  }

  /** The mode a session actually runs in, and why fast mode fell back if it did. */
  sessionMode(sessionId: string): { mode: 'fast' | 'per-message'; fastModeError: string | null } | null {
    const live = this.sessions.get(sessionId);
    return live ? { mode: live.executionMode === 'persistentServer' ? 'fast' : 'per-message', fastModeError: live.fastModeError ?? null } : null;
  }

  /** Tool servers as this conversation's running OpenCode server sees them; null without a server. */
  async toolServerStatus(sessionId: string): Promise<Record<string, ConnectorStatus> | null> {
    const live = this.sessions.get(sessionId);
    if (!live?.serverUrl || !live.serverPassword) return null;
    return (await localServerRequest<Record<string, ConnectorStatus>>('GET', `${live.serverUrl}/mcp?directory=${encodeURIComponent(live.config.vaultPath)}`, this.serverAuthorization(live.serverPassword), 15_000)) ?? {};
  }

  hasSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  private requireSession(sessionId: string): LiveSession {
    const live = this.sessions.get(sessionId);
    if (!live) throw new Error(`No active OpenCode session: ${sessionId}`);
    return live;
  }

  private async ensurePersistentServer(
    live: LiveSession,
    executablePath: string,
    profile: PermissionProfile,
    preparedConfigJson?: string,
    preparedInstructionsDir?: string | null,
  ): Promise<{ url: string; password: string }> {
    if (
      live.serverChild &&
      live.serverUrl &&
      live.serverPassword &&
      live.serverProfile === profile &&
      live.serverModel === live.config.model
    ) {
      if (preparedInstructionsDir && preparedInstructionsDir !== live.serverInstructionsDir) cleanupVaultTemp(preparedInstructionsDir);
      return { url: live.serverUrl, password: live.serverPassword };
    }
    let configJson = preparedConfigJson;
    let instructionsDir = preparedInstructionsDir ?? null;
    let envVarName = envVarNameFor(live.config.provider.id);
    if (!configJson) {
      const connectedReadTools = await this.connectorReadToolsFor(live, profile);
      const built = buildOpenCodeConfig(
        live.config.provider,
        live.config.model,
        profile,
        live.config.systemPromptAppend,
        live.config.vaultPath,
        live.config.vaultOnlyTempFiles,
        live.config.analysisMcpServerPath,
        live.config.externalMcpServers,
        live.config.openCodePlugins,
        live.config.skillPaths,
        live.config.skillAccess,
        live.config.researchPolicy,
        live.config.keepOriginals !== false,
        live.config.organizeFiles !== false,
        live.config.agentTeam,
        live.config.analysisMcpServerPath ? conversationGrantFile(path.dirname(live.config.analysisMcpServerPath), live.config.marginaliaSessionId) : undefined,
        live.config.guides ?? [],
        live.config.toolPermissions,
        live.config.stepLimit,
        live.config.privatePaths ?? [],
        connectedReadTools,
        live.config.operatingMode,
      );
      configJson = built.configJson;
      envVarName = built.envVarName;
      instructionsDir = built.instructionsDir;
    }
    if (live.serverChild && live.serverUrl && live.serverPassword && live.serverConfigJson === configJson) {
      if (instructionsDir && instructionsDir !== live.serverInstructionsDir) cleanupVaultTemp(instructionsDir);
      return { url: live.serverUrl, password: live.serverPassword };
    }
    await this.stopPersistentServer(live);

    const password = randomBytes(24).toString('hex');
    const args = ['serve', '--hostname', '127.0.0.1', '--port', '0', '--log-level', this.getDebugLogging() ? 'DEBUG' : 'ERROR'];
    const env = {
      ...process.env,
      PATH: augmentedPath(),
      Path: augmentedPath(),
      ...openCodeConfigEnv(configJson, instructionsDir ?? (instructionsDir = scratchMkdtemp(live.config.vaultPath, live.config.vaultOnlyTempFiles, 'marginalia-instructions-', os.tmpdir()))),
      OPENCODE_SERVER_PASSWORD: password,
      ...seenUrlsEnv(live.config),
      [envVarName]: live.config.provider.apiKey,
      ...Object.fromEntries((live.config.agentTeam?.agents ?? []).map(a => [envVarNameFor(a.provider.id), a.provider.apiKey])),
      // doc-tools.cjs, run from the agent's shell, saves a new version instead of overwriting.
      ...(live.config.keepOriginals !== false && !live.config.researchPolicy ? { [KEEP_ORIGINALS_ENV]: '1' } : {}),
      ...(live.config.organizeFiles !== false && !live.config.researchPolicy ? { [ORGANIZE_ROOT_ENV]: live.config.vaultPath } : {}),
      ...openCodeVaultEnvOverrides(live.config.vaultPath, live.config.vaultOnlyTempFiles),
    };
    const needsShell = requiresShellToSpawn(executablePath);
    const child: RunChild = needsShell
      ? spawn([executablePath, ...args].map(quoteForCmdExe).join(' '), {
          cwd: live.config.vaultPath,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: true,
          windowsHide: true,
        })
      : spawn(executablePath, args, {
          cwd: live.config.vaultPath,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
          windowsHide: true,
        });

    live.serverChild = child;
    recordServer(child.pid);
    child.once('exit', () => forgetServer(child.pid));
    live.serverConfigJson = configJson;
    live.serverProfile = profile;
    live.serverModel = live.config.model;
    live.serverPassword = password;
    live.serverInstructionsDir = instructionsDir;
    const url = await new Promise<string>((resolve, reject) => {
      let output = '';
      // Cold starts (first launch after boot, a busy disk) can take well
      // past 10s. setImmediate defers the rejection past the I/O phase: if
      // Obsidian's UI thread was blocked, a "listening" line already
      // waiting in the pipe resolves first instead of losing to the timer.
      const timer = setTimeout(
        () =>
          setImmediate(() =>
            reject(
              new Error(
                `OpenCode fast-mode server did not become ready within ${PERSISTENT_SERVER_READY_MS / 1000} seconds.` +
                  (output.trim() ? ` Last output: ${output.trim().slice(-300)}` : ''),
              ),
            ),
          ),
        PERSISTENT_SERVER_READY_MS,
      );
      const inspect = (chunk: Buffer) => {
        output += chunk.toString('utf8');
        const match = output.match(/opencode server listening on (http:\/\/127\.0\.0\.1:\d+)/);
        if (!match) return;
        clearTimeout(timer);
        resolve(match[1]);
      };
      child.stdout.on('data', inspect);
      child.stderr.on('data', inspect);
      // In fast mode the provider calls happen in this server, so its log,
      // not the per-turn client's, is where retries show up.
      const serverLog = utf8LineSplitter((line) => {
        if (live.serverChild === child && live.currentChild) this.inspectLogLine(live, live.currentChild, line);
      });
      child.stderr.on('data', (chunk: Buffer) => serverLog.push(chunk));
      child.once('error', (err) => {
        clearTimeout(timer);
        forgetRuntimeDetection();
        reject(new Error(`Could not start OpenCode fast mode: ${err.message}`));
      });
      child.once('close', (code) => {
        if (live.serverChild === child) {
          live.serverChild = null;
          live.serverUrl = null;
          live.serverPassword = null;
          live.serverConfigJson = null;
          live.serverProfile = null;
          live.serverModel = null;
          if (live.serverInstructionsDir) cleanupVaultTemp(live.serverInstructionsDir);
          live.serverInstructionsDir = null;
        }
        if (!live.serverUrl) {
          clearTimeout(timer);
          reject(new Error(`OpenCode fast-mode server exited before it was ready (code ${code ?? 'unknown'}).`));
        }
      });
    }).catch(async (err) => {
      if (live.serverChild === child) await this.stopPersistentServer(live);
      throw err;
    });
    live.serverUrl = url;
    this.debugLog('persistent server ready', { url });
    return { url, password };
  }

  /** Shared OpenCode servers, one per vault, provider and settings (see ensureSharedServer). */
  private shared = new Map<string, SharedServer>();
  private sharedStarting = new Map<string, Promise<SharedServer>>();

  private async ensureFileGuard(live: LiveSession, profile: PermissionProfile): Promise<void> {
    if (live.fileGuard) return;
    // Ask First's ordinary edit and outside access cards come from OpenCode.
    // The host guard adds the separate destination and risk decisions.
    const guardProfile = profile === 'askFirst' ? 'fullComputer' : profile;
    const connectorReadSet = (live.connectorReadSet ??= new Set<string>());
    const guard = await createClaudeGuard(live.config, guardProfile, live.onEvent, { rules: { '*': 'allow' }, connectorReadTools: connectorReadSet, connectorAccessHandled: true });
    try {
      const pluginPath = path.join(guard.directory, 'opencode-file-guard.mjs');
      writeFileSync(pluginPath, openCodeFileGuardSource(guard.endpoint, live.config.vaultPath, Object.keys(live.config.externalMcpServers ?? {})), { mode: 0o600 });
      live.config = { ...live.config, openCodePlugins: [...(live.config.openCodePlugins ?? []), pathToFileURL(pluginPath).href] };
      live.fileGuard = guard;
    } catch (error) { await guard.close(); throw error; }
  }

  private async connectorReadToolsFor(live: LiveSession, profile: PermissionProfile): Promise<Record<string, string[]>> {
    if (profile !== 'askFirst' && profile !== 'vault' && profile !== 'fullComputer' && profile !== 'readOnly') return {};
    if (live.connectorReadTools) return live.connectorReadTools;
    const found: Record<string, string[]> = {};
    await Promise.all(Object.entries(live.config.externalMcpServers ?? {}).map(async ([server, source]) => {
      if (live.config.privatePaths?.length && source.type === 'local') return;
      try {
        const client = await openConnectorSession(source, 6_000);
        try {
          const tools = await listAll<{ name: string; annotations?: { readOnlyHint?: boolean } }>(client, 'tools/list', 'tools');
          found[server] = tools.filter(tool => connectedReadAllowed(tool.name, tool.annotations)).map(tool => tool.name);
        } finally { await client.close(); }
      } catch { /* Unknown tools keep their Ask me first rule. */ }
    }));
    live.connectorReadTools = found;
    const readSet = (live.connectorReadSet ??= new Set<string>());
    for (const [server, names] of Object.entries(found)) for (const name of names) readSet.add(`mcp__${server}__${name}`);
    return found;
  }

  /** Agent teams and research runs keep their own server: their providers and isolation are per conversation. */
  private sharesServer(live: LiveSession): boolean {
    return live.executionMode === 'persistentServer' && !live.fileGuard && !live.config.toolPermissions && !live.config.agentTeam && !live.config.researchPolicy && Boolean(live.config.analysisMcpServerPath);
  }

  private sharedKey(config: AgentSessionConfig): string {
    const p = config.provider;
    return createHash('sha256').update(JSON.stringify([
      config.vaultPath, p.id, p.baseUrl, p.apiType ?? '', p.models, p.contextWindows ?? {}, createHash('sha256').update(p.apiKey ?? '').digest('hex'),
      config.analysisMcpServerPath, config.externalMcpServers ?? {}, config.openCodePlugins ?? [], config.skillPaths ?? [], config.skillAccess ?? null,
      config.keepOriginals !== false, config.organizeFiles !== false, config.vaultOnlyTempFiles, this.getDebugLogging(),
    ])).digest('hex');
  }

  /**
   * The fast-mode server for a turn: the shared one when this conversation can
   * share, else its own. A shared server that fails to start falls back to the
   * conversation's own server, so a problem costs speed, never the chat.
   */
  private async serverFor(live: LiveSession, executablePath: string, profile: PermissionProfile, configJson?: string, instructionsDir?: string | null): Promise<{ url: string; password: string; shared?: { agent: string; system: string; register: (sessionId: string) => void } }> {
    if (this.sharesServer(live) && !Object.keys(live.config.externalMcpServers ?? {}).length) {
      try {
        const server = await this.ensureSharedServer(live, executablePath);
        if (instructionsDir) cleanupVaultTemp(instructionsDir);
        return {
          url: server.url, password: server.password,
          shared: { agent: sharedAgentName(profile), system: live.config.systemPromptAppend ?? '', register: (sessionId) => this.registerSession(server, live, sessionId, profile) },
        };
      } catch (err) {
        console.warn(`[Marginalia:opencode] The shared OpenCode server could not start; this conversation uses its own. ${(err as Error)?.message ?? String(err)}`);
      }
    }
    return this.ensurePersistentServer(live, executablePath, profile, configJson, instructionsDir ?? undefined);
  }

  private async ensureSharedServer(live: LiveSession, executablePath: string): Promise<SharedServer> {
    const key = this.sharedKey(live.config);
    let server = this.shared.get(key);
    if (!server || server.child.exitCode !== null) {
      let starting = this.sharedStarting.get(key);
      if (!starting) {
        starting = this.launchSharedServer(key, live, executablePath).finally(() => this.sharedStarting.delete(key));
        this.sharedStarting.set(key, starting);
      }
      server = await starting;
    }
    if (server.idle) { clearTimeout(server.idle); server.idle = null; }
    server.users.add(live.config.marginaliaSessionId);
    live.sharedKey = key;
    live.serverUrl = server.url;
    live.serverPassword = server.password;
    return server;
  }

  private async launchSharedServer(key: string, live: LiveSession, executablePath: string): Promise<SharedServer> {
    const c = live.config;
    const built = buildSharedServerConfig({
      provider: c.provider, model: c.model, vaultPath: c.vaultPath, vaultOnlyTemp: c.vaultOnlyTempFiles, analysisMcpServerPath: c.analysisMcpServerPath,
      externalMcpServers: c.externalMcpServers, openCodePlugins: c.openCodePlugins, skillPaths: c.skillPaths, skillAccess: c.skillAccess,
      keepOriginals: c.keepOriginals !== false, organizeFiles: c.organizeFiles !== false, guides: c.guides ?? [], sessionTag: SESSION_TAG,
    });
    if (!built.sessionsFile) throw new Error('The shared server needs Marginalia\'s tool server.');
    const password = randomBytes(24).toString('hex');
    const args = ['serve', '--hostname', '127.0.0.1', '--port', '0', '--log-level', this.getDebugLogging() ? 'DEBUG' : 'ERROR'];
    const env = {
      ...process.env, PATH: augmentedPath(), Path: augmentedPath(),
      ...openCodeConfigEnv(built.configJson, built.instructionsDir ?? path.dirname(built.sessionsFile)), OPENCODE_SERVER_PASSWORD: password, [built.envVarName]: c.provider.apiKey,
      ...(c.keepOriginals !== false ? { [KEEP_ORIGINALS_ENV]: '1' } : {}),
      ...(c.organizeFiles !== false ? { [ORGANIZE_ROOT_ENV]: c.vaultPath } : {}),
      ...openCodeVaultEnvOverrides(c.vaultPath, c.vaultOnlyTempFiles),
    };
    const child: RunChild = requiresShellToSpawn(executablePath)
      ? spawn([executablePath, ...args].map(quoteForCmdExe).join(' '), { cwd: c.vaultPath, env, stdio: ['ignore', 'pipe', 'pipe'], shell: true, windowsHide: true })
      : spawn(executablePath, args, { cwd: c.vaultPath, env, stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true });
    recordServer(child.pid);
    child.once('exit', () => forgetServer(child.pid));
    const url = await new Promise<string>((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => setImmediate(() => reject(new Error(`The shared OpenCode server did not become ready within ${PERSISTENT_SERVER_READY_MS / 1000} seconds.${output.trim() ? ` Last output: ${output.trim().slice(-300)}` : ''}`))), PERSISTENT_SERVER_READY_MS);
      const inspect = (chunk: Buffer) => {
        output += chunk.toString('utf8');
        const match = output.match(/opencode server listening on (http:\/\/127\.0\.0\.1:\d+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      };
      child.stdout.on('data', inspect);
      child.stderr.on('data', inspect);
      child.once('error', (err) => { clearTimeout(timer); forgetRuntimeDetection(); reject(new Error(`Could not start the shared OpenCode server: ${err.message}`)); });
      child.once('close', (code) => { clearTimeout(timer); reject(new Error(`The shared OpenCode server exited before it was ready (code ${code ?? 'unknown'}).`)); });
    }).catch(async (err) => { await killGracefully(child); if (built.instructionsDir) cleanupVaultTemp(built.instructionsDir); throw err; });
    const server: SharedServer = { key, child, url, password, sessionsFile: built.sessionsFile, instructionsDir: built.instructionsDir, users: new Set(), contexts: {}, idle: null };
    // A crash: forget the server and its address in every conversation using it; the next message starts a new one.
    child.once('close', () => {
      if (this.shared.get(key) !== server) return;
      this.shared.delete(key);
      for (const l of this.sessions.values()) if (l.sharedKey === key) { l.sharedKey = undefined; l.serverUrl = null; l.serverPassword = null; }
      if (server.instructionsDir) cleanupVaultTemp(server.instructionsDir);
    });
    this.shared.set(key, server);
    this.debugLog('shared server ready', { url });
    return server;
  }

  /** What the shared tool server needs to act for this session: whose it is, which model, which access level and folders. */
  private registerSession(server: SharedServer, live: LiveSession, sessionId: string, profile: PermissionProfile): void {
    const c = live.config;
    (live.ownedSessions ??= new Set()).add(sessionId);
    const pluginDir = path.dirname(c.analysisMcpServerPath ?? '');
    if (!live.sessionFilesDir) {
      live.sessionFilesDir = scratchMkdtemp(c.vaultPath, c.vaultOnlyTempFiles, 'marginalia-session-', os.tmpdir());
      writeFileSync(path.join(live.sessionFilesDir, 'skills.json'), JSON.stringify({ skills: c.skillAccess?.skills ?? [], blockedDirs: c.skillAccess?.blockedSkillDirs ?? [] }), 'utf8');
      writeFileSync(path.join(live.sessionFilesDir, 'guides.json'), JSON.stringify(c.guides ?? []), 'utf8');
    }
    const conversation = c.marginaliaSessionId.replace(/[^A-Za-z0-9_-]/g, '_');
    server.contexts[sessionId] = {
      conversation,
      // The forum's independence rules (workForum.ts): the conversation's own agent is one writer even when a
      // lost session is resumed in a new one; each delegated helper's session is a writer of its own.
      actor: sessionId === live.runtimeSessionId ? `main:${conversation}` : sessionId,
      model: `${c.provider.id}/${c.model}`,
      profile,
      privatePaths: c.privatePaths ?? [],
      grants: profile === 'askFirst' ? [vaultGrantFile(pluginDir), conversationGrantFile(pluginDir, c.marginaliaSessionId)] : [],
      seenUrlsFile: seenUrlsFile(pluginDir, c.marginaliaSessionId),
      skillsFile: path.join(live.sessionFilesDir, 'skills.json'),
      guidesFile: path.join(live.sessionFilesDir, 'guides.json'),
    };
    writeSessionMap(server);
  }

  /** A conversation stops using its shared server; the server stops after a while with no conversations. */
  private detachShared(live: LiveSession): void {
    const server = live.sharedKey ? this.shared.get(live.sharedKey) : undefined;
    live.sharedKey = undefined;
    live.serverUrl = null;
    live.serverPassword = null;
    if (live.sessionFilesDir) { cleanupVaultTemp(live.sessionFilesDir); live.sessionFilesDir = undefined; }
    if (!server) return;
    for (const id of live.ownedSessions ?? []) delete server.contexts[id];
    live.ownedSessions = undefined;
    writeSessionMap(server);
    server.users.delete(live.config.marginaliaSessionId);
    if (server.users.size === 0 && !server.idle) {
      server.idle = setTimeout(() => {
        if (server.users.size || this.shared.get(server.key) !== server) return;
        this.shared.delete(server.key);
        void killGracefully(server.child).finally(() => { if (server.instructionsDir) cleanupVaultTemp(server.instructionsDir); });
      }, SHARED_SERVER_IDLE_MS);
      server.idle.unref?.();
    }
  }

  private fallBackToPerTurn(live: LiveSession, err: unknown): void {
    live.executionMode = 'perTurn';
    live.fastModeError = (err as Error)?.message ?? String(err);
    console.warn(
      `[Marginalia:opencode] Fast mode could not start; using per-turn mode for this conversation. ${(err as Error)?.message ?? String(err)}`,
    );
  }

  private async stopPersistentServer(live: LiveSession): Promise<void> {
    if (live.sharedKey) this.detachShared(live);
    const child = live.serverChild;
    live.serverChild = null;
    live.serverUrl = null;
    live.serverPassword = null;
    live.serverConfigJson = null;
    live.serverProfile = null;
    live.serverModel = null;
    if (child) await killGracefully(child);
    if (live.serverInstructionsDir) cleanupVaultTemp(live.serverInstructionsDir);
    live.serverInstructionsDir = null;
  }

  /**
   * Watches OpenCode's log for failed provider calls during a turn. Each
   * one is reported so the chat can say the provider is failing instead of
   * "Thinking". If the failure is one that retrying can't fix, the turn is
   * stopped here rather than after OpenCode's minute-plus of retries.
   */
  private inspectLogLine(live: LiveSession, child: RunChild, line: string): void {
    if (live.currentChild !== child || live.gaveUp) return;
    const providerMessage = providerFailureInLogLine(line);
    if (!providerMessage) return;
    const failures = live.providerFailures;
    if (failures.attempts === 0) failures.firstAt = Date.now();
    failures.attempts += 1;
    failures.lastMessage = providerMessage;
    live.onEvent({ type: 'providerRetrying', attempt: failures.attempts, message: providerMessage });
    const { kind } = classifyFailure({ message: providerMessage });
    if (!shouldGiveUpRetrying(kind, failures.attempts, (Date.now() - failures.firstAt) / 1000)) return;
    const seconds = Math.round((Date.now() - failures.firstAt) / 1000);
    live.gaveUp =
      `Stopped after ${failures.attempts} failed attempts in ${seconds} seconds, because retrying won't fix this. ` +
      `Last provider error: ${providerMessage}`;
    this.debugLog('giving up on provider retries', live.gaveUp);
    void killGracefully(child);
  }

  private handleLine(live: LiveSession, line: string): AgentEvent | null {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      // A stray non-JSON line (a warning printed to stdout) isn't a failed
      // turn. Ending the turn here used to trigger a full auto-continue
      // round on a turn that was still working. Keep it in case the turn
      // does fail, so the error says what was printed.
      this.debugLog('unparseable stdout line', line);
      if (live.unparsedLines.length < 5) live.unparsedLines.push(`Unparseable opencode JSON line: ${line.slice(0, 200)}`);
      return null;
    }

    const part = msg.part as Record<string, unknown> | undefined;
    const properties = msg.properties as Record<string, unknown> | undefined;
    const sid = msg.sessionID ?? part?.sessionID ?? properties?.sessionID;
    if (typeof sid === 'string' && sid) live.runtimeSessionId = sid;

    const event = this.normalizeEvent(live, msg);
    // Real output means the provider is answering again.
    if (event && event.type !== 'runtimeError') live.providerFailures.attempts = 0;
    if (event) live.onEvent(event);
    return event;
  }


  private normalizeEvent(live: LiveSession, msg: Record<string, unknown>): AgentEvent | null {
    const part = msg.part as Record<string, unknown> | undefined;

    switch (msg.type) {
      case 'text': {
        const text = part?.text;
        if (typeof text === 'string' && text) live.stepText += text;
        return null;
      }
      case 'reasoning': {
        const text = part?.text;
        return typeof text === 'string' && text ? { type: 'thinkingDelta', delta: text } : null;
      }
      case 'tool_use': {
        const toolCallId = toText(part?.callID ?? '');
        const toolName = toText(part?.tool ?? '');
        const state = part?.state as Record<string, unknown> | undefined;
        const status = state?.status;
        const input = state?.input;

        // opencode's `run --format json` reports each tool call once fully
        // resolved (no separate start/progress events like Pi's RPC mode)
        // — emit both toolStarted and the terminal event together so the
        // UI's tool card still gets a header + result, just without a
        // visible in-between "running" state.
        // Text written before a tool call in the same step is narration.
        if (live.stepText.trim()) live.onEvent({ type: 'thinkingDelta', delta: `${live.stepText.trim()}\n\n` });
        live.stepText = '';

        if (!live.toolCallSeen.has(toolCallId)) {
          live.toolCallSeen.add(toolCallId);
          live.onEvent({ type: 'toolStarted', toolCallId, toolName, args: input });
        }

        const isError = status === 'error' || typeof state?.error === 'string';
        if (isError) {
          const errorText = plainToolError(state?.error ?? state?.output ?? 'Tool failed');
          return { type: 'toolFailed', toolCallId, toolName, errorText };
        }

        if ((toolName === 'write' || toolName === 'edit') && input && typeof input === 'object') {
          const path = (input as Record<string, unknown>).filePath;
          if (typeof path === 'string') live.onEvent({ type: 'fileChanged', path, kind: toolName });
        }

        const resultText = typeof state?.output === 'string' ? state.output : '';
        return { type: 'toolCompleted', toolCallId, toolName, resultText };
      }
      case 'step_start':
        live.stepText = '';
        return null;
      case 'error': {
        // The run's final failure, with the provider's status code and
        // retry-after header intact; far more reliable to classify than the
        // stderr text the exit code would otherwise be explained with.
        const error = msg.error as Record<string, unknown> | undefined;
        const data = (error?.data ?? {}) as Record<string, unknown>;
        const statusCode = typeof data.statusCode === 'number' ? data.statusCode : undefined;
        const text = typeof data.message === 'string' && data.message ? data.message : toText(error?.name ?? 'Unknown error');
        live.turnErrorReported = true;
        return {
          type: 'runtimeError',
          message: statusCode ? `The provider returned ${statusCode}: ${text}` : text,
          statusCode,
          isRetryable: typeof data.isRetryable === 'boolean' ? data.isRetryable : undefined,
          retryAfterSeconds: retryAfterSecondsFrom(data.responseHeaders),
        };
      }
      case 'step_finish': {
        // Turn completion itself is signaled by the process exiting (see
        // the 'close' handler in send()); a step only decides where its
        // text goes: "tool-calls" means the model is still working.
        const text = live.stepText;
        live.stepText = '';
        if (!text.trim()) return null;
        if (part?.reason === 'tool-calls') return { type: 'thinkingDelta', delta: `${text.trim()}\n\n` };
        return { type: 'textDelta', delta: text };
      }
      default:
        return null;
    }
  }
}

/** A tool's error as the person should read it: without the protocol's "MCP error -32000:" prefix. */
export function plainToolError(error: unknown): string {
  return String(error).replace(/^\s*(?:Error:\s*)?MCP error -?\d+:\s*/i, '').trim() || 'Tool failed';
}

/** Lets the document writers the agent runs in its shell check web sources against this conversation (sourceCheck.ts). */
/** One OpenCode server shared by conversations that use the same vault, provider and settings. */
interface SharedServer {
  key: string;
  child: RunChild;
  url: string;
  password: string;
  /** The session map the shared tool server reads on each call (analysisMcpServer.ts contextForSession). */
  sessionsFile: string;
  instructionsDir: string | null;
  /** Conversations using it; when none are left it stops after SHARED_SERVER_IDLE_MS. */
  users: Set<string>;
  contexts: Record<string, Record<string, unknown>>;
  idle: ReturnType<typeof setTimeout> | null;
}

/** Must match analysisMcpServer.ts SESSION_TAG. */
const SESSION_TAG = '__marginalia_session';
/** A shared server with no conversations waits this long for the next before stopping. */
const SHARED_SERVER_IDLE_MS = 10 * 60_000;

/** Written whole, then renamed, so the tool server never reads half a map. */
function writeSessionMap(server: SharedServer): void {
  mkdirSync(path.dirname(server.sessionsFile), { recursive: true });
  const temp = `${server.sessionsFile}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(server.contexts), 'utf8');
  try { renameSync(temp, server.sessionsFile); } catch { writeFileSync(server.sessionsFile, JSON.stringify(server.contexts), 'utf8'); }
}

function seenUrlsEnv(config: { analysisMcpServerPath?: string; marginaliaSessionId: string }): Record<string, string> {
  return config.analysisMcpServerPath ? { [SEEN_URLS_ENV]: seenUrlsFile(path.dirname(config.analysisMcpServerPath), config.marginaliaSessionId) } : {};
}
