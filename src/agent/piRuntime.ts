import { toText } from '../services/toText';
import { withTaskOutputPolicy } from '../services/outputPolicy';
import { hostPlatformGuidance } from './hostCapabilities';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { augmentedPath, detectPi, requiresShellToSpawn } from './runtimeDetector';
import { generateProviderExtension, modelPatternFor } from './providerBridge';
import { planForProfile } from './permissionProfiles';
import { killGracefully } from './processUtil';
import type {
  AgentEvent,
  AgentEventListener,
  AgentRuntime,
  AgentSession,
  AgentSessionConfig,
  PermissionProfile,
  RuntimeStatus,
} from './types';

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
}

interface LiveSession {
  child: ChildProcessWithoutNullStreams;
  onEvent: AgentEventListener;
  buffer: string;
  nextRequestId: number;
  pending: Map<string, PendingRequest>;
  toolCalls: Map<string, { toolName: string; args: unknown }>;
  isStreaming: boolean;
  runtimeSessionId: string | null;
}

/**
 * `AgentRuntime` adapter for Pi (`@earendil-works/pi-coding-agent`, `pi
 * --mode rpc`). Protocol confirmed against the package's own bundled
 * docs/rpc.md: strict JSONL over stdin/stdout, LF-only framing (the docs
 * explicitly warn Node's `readline` is not protocol-compliant because it
 * also splits on U+2028/U+2029, which are valid inside JSON strings — so
 * framing here is a hand-rolled `\n` splitter, not `readline`).
 */
export class PiRuntime implements AgentRuntime {
  readonly id = 'pi';
  readonly name = 'Pi Agent';

  private sessions = new Map<string, LiveSession>();

  constructor(
    private getPathOverride: () => string,
    private getDebugLogging: () => boolean = () => false,
  ) {}

  /** `[Marginalia:pi]` prefix — mirrors OpenCodeRuntime's own debugLog, same setting. */
  private debugLog(...args: unknown[]): void {
    if (this.getDebugLogging()) console.debug('[Marginalia:pi]', ...args);
  }

  async detect(): Promise<RuntimeStatus> {
    return detectPi(this.getPathOverride());
  }

  async start(config: AgentSessionConfig, onEvent: AgentEventListener): Promise<AgentSession> {
    config = withTaskOutputPolicy(config);
    if (config.privatePaths?.length) throw new Error('Pi cannot enforce private paths in every tool yet. Choose Codex, Claude Code or OpenCode while private paths are set.');
    const status = await this.detect();
    if (!status.installed || !status.executablePath) {
      throw new Error(
        'Pi is not installed (or not on PATH for Obsidian). Install it with:\n' +
          '  npm install -g @earendil-works/pi-coding-agent\n' +
          'Then set an explicit path in Marginalia Settings -> Agent Runtime if it is still not detected.',
      );
    }

    const { filePath: providerExtPath, envVarName } = generateProviderExtension(config.provider, config.vaultPath, config.vaultOnlyTempFiles);
    const plan = planForProfile(config.permissionProfile, config.vaultPath, config.vaultOnlyTempFiles);

    const args = [
      '--mode',
      'rpc',
      '--session-dir',
      config.sessionDir,
      '--name',
      `marginalia-${config.marginaliaSessionId}`,
      '--extension',
      providerExtPath,
      ...plan.extensionFilePaths.flatMap((p) => ['--extension', p]),
      '--model',
      modelPatternFor(config.provider, config.model),
      ...(config.thinkingLevel ? ['--thinking', config.thinkingLevel] : []),
      '--append-system-prompt', hostPlatformGuidance() + '\n' + (config.systemPromptAppend || ''),
      ...plan.extraArgs,
    ];

    // `pi` is a `#[!]/usr/bin[/]env node` script — the child process needs `node`
    // resolvable through ITS PATH, which Electron's own inherited PATH may
    // not provide (see runtimeDetector.ts's augmentedPath() doc comment).
    // Both PATH and Path — see gitAware.ts's runGit for why.
    const env = { ...process.env, PATH: augmentedPath(), Path: augmentedPath(), [envVarName]: config.provider.apiKey };

    this.debugLog('spawning', { executable: status.executablePath, args, cwd: config.vaultPath });

    const child = spawn(status.executablePath, args, {
      cwd: config.vaultPath,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      // Windows [.]cmd/[.]bat shims (what `npm install -g` creates there) are
      // not directly executable via CreateProcess — they need cmd[.]exe as
      // the interpreter. [.]exe/[.]ps1 and macOS/Linux binaries run directly.
      shell: requiresShellToSpawn(status.executablePath),
      windowsHide: true,
    });

    const live: LiveSession = {
      child,
      onEvent,
      buffer: '',
      nextRequestId: 1,
      pending: new Map(),
      toolCalls: new Map(),
      isStreaming: false,
      runtimeSessionId: null,
    };

    const sessionId = config.marginaliaSessionId;
    this.sessions.set(sessionId, live);

    child.stdout.on('data', (chunk: Buffer) => this.onStdout(sessionId, chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      this.debugLog('stderr', text);
      onEvent({ type: 'runtimeError', message: text.trim() });
    });
    child.on('error', (err) => {
      this.debugLog('spawn error', err.message);
      onEvent({ type: 'runtimeError', message: `Failed to start pi: ${err.message}` });
    });
    child.on('exit', (code, signal) => {
      this.debugLog('exited', { code, signal });
      const s = this.sessions.get(sessionId);
      if (s) {
        for (const [, p] of s.pending) p.reject(new Error('pi process exited'));
      }
      if (code !== 0 && code !== null) {
        onEvent({ type: 'runtimeError', message: `pi exited with code ${code}${signal ? ` (signal ${signal})` : ''}` });
      }
      onEvent({ type: 'sessionEnded', reason: code === 0 ? 'settled' : 'error' });
      this.sessions.delete(sessionId);
    });

    // Confirms the session actually started with the requested model —
    // callers must read this back (data.model.id / data.sessionId), never
    // infer it from the assistant's own text.
    const state = (await this.sendCommand(sessionId, { type: 'get_state' })) as { sessionId?: string } | undefined;
    live.runtimeSessionId = state?.sessionId ?? null;
    onEvent({ type: 'sessionStarted', runtimeSessionId: live.runtimeSessionId });

    return {
      id: sessionId,
      runtimeId: this.id,
      config,
      runtimeSessionId: live.runtimeSessionId,
    };
  }

  // Pi is the inactive/backup runtime (OpenCode is active — see main.ts) and
  // has no attachment support; the param is accepted only to satisfy
  // AgentRuntime and is otherwise ignored. Same for permissionOverride —
  // Pi's permission guard is baked into an extension file generated once
  // at session start (see permissionProfiles.ts), not re-evaluated per
  // send() the way OpenCode's per-turn spawn allows; this runtime is not
  // currently the active one anyway (see main.ts: agentRuntime is always
  // openCodeRuntime), so this is an interface-compliance stub, not a gap
  // that affects anything reachable today.
  async send(sessionId: string, prompt: string, _attachmentPaths: string[] = [], _permissionOverride?: PermissionProfile): Promise<void> {
    const live = this.requireSession(sessionId);
    const command = live.isStreaming
      ? { type: 'steer', message: prompt }
      : { type: 'prompt', message: prompt };
    await this.sendCommand(sessionId, command);
  }

  async setModel(sessionId: string, model: { provider: string; modelId: string }): Promise<void> {
    await this.sendCommand(sessionId, { type: 'set_model', provider: model.provider, modelId: model.modelId });
  }

  /**
   * If the process is genuinely wedged (e.g. stuck inside a provider fetch
   * with no internal timeout), waiting on `abort`'s response forever would
   * leave the user with no way to regain control at all — worse than doing
   * nothing. Give it 5s, then kill the process outright and let the next
   * message spawn a fresh one.
   */
  async cancel(sessionId: string): Promise<void> {
    try {
      await this.sendCommand(sessionId, { type: 'abort' }, 5000);
    } catch (err) {
      await this.dispose(sessionId);
      throw new Error(`Agent did not respond to Stop — process killed instead. (${(err as Error).message})`);
    }
  }

  async getState(sessionId: string): Promise<unknown> {
    return this.sendCommand(sessionId, { type: 'get_state' });
  }

  async dispose(sessionId: string): Promise<void> {
    const live = this.sessions.get(sessionId);
    if (!live) return;
    for (const [, p] of live.pending) p.reject(new Error('session disposed'));
    live.pending.clear();
    this.sessions.delete(sessionId);
    await killGracefully(live.child);
  }

  /** Kills every live child process — call from plugin onunload() to avoid orphans. */
  async disposeAll(): Promise<void> {
    const ids = [...this.sessions.keys()];
    await Promise.all(ids.map((id) => this.dispose(id)));
  }

  // ---- internals ----

  private requireSession(sessionId: string): LiveSession {
    const live = this.sessions.get(sessionId);
    if (!live) throw new Error(`No active Pi session: ${sessionId}`);
    return live;
  }

  private sendCommand(sessionId: string, command: Record<string, unknown>, timeoutMs?: number): Promise<unknown> {
    const live = this.requireSession(sessionId);
    const id = `req-${live.nextRequestId++}`;
    return new Promise((resolve, reject) => {
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      live.pending.set(id, {
        resolve: (v) => {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          resolve(v);
        },
        reject: (err) => {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          reject(err);
        },
      });
      if (timeoutMs) {
        timeoutHandle = setTimeout(() => {
          live.pending.delete(id);
          reject(new Error(`Command "${toText(command.type)}" got no response within ${timeoutMs}ms`));
        }, timeoutMs);
      }
      const line = `${JSON.stringify({ ...command, id })}\n`;
      this.debugLog('stdin', line.trim());
      live.child.stdin.write(line, (err) => {
        if (err) {
          live.pending.delete(id);
          if (timeoutHandle) clearTimeout(timeoutHandle);
          reject(err);
        }
      });
    });
  }

  private onStdout(sessionId: string, chunk: Buffer): void {
    const live = this.sessions.get(sessionId);
    if (!live) return;
    live.buffer += chunk.toString('utf8');

    // Strict JSONL: split on '\n' only (see class doc comment).
    for (;;) {
      const newlineIndex = live.buffer.indexOf('\n');
      if (newlineIndex === -1) break;
      let line = live.buffer.slice(0, newlineIndex);
      live.buffer = live.buffer.slice(newlineIndex + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (!line.trim()) continue;
      this.debugLog('stdout', line);
      this.handleLine(sessionId, live, line);
    }
  }

  private handleLine(sessionId: string, live: LiveSession, line: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      live.onEvent({ type: 'runtimeError', message: `Unparseable pi RPC line: ${line.slice(0, 200)}` });
      return;
    }

    if (msg.type === 'response') {
      const id = msg.id as string | undefined;
      const pending = id ? live.pending.get(id) : undefined;
      if (id && pending) {
        live.pending.delete(id);
        if (msg.success) pending.resolve(msg.data);
        else pending.reject(new Error((msg.error as string) || `pi command "${toText(msg.command)}" failed`));
      }
      return;
    }

    const event = this.normalizeEvent(live, msg);
    if (event) live.onEvent(event);
  }

  private normalizeEvent(live: LiveSession, msg: Record<string, unknown>): AgentEvent | null {
    switch (msg.type) {
      case 'agent_start':
        live.isStreaming = true;
        return null;
      // The pi process stays alive across turns (it's a persistent RPC
      // session), so 'exit' never fires after a normal turn — agent_settled
      // is the only signal that THIS turn is done. Without mapping it to
      // sessionEnded, a turn that produces no text at all (silent failure,
      // or a response the model chose to answer purely via tool calls with
      // no closing text) leaves the UI's busy/thinking state stuck forever
      // with nothing to clear it.
      case 'agent_settled':
        live.isStreaming = false;
        return { type: 'sessionEnded', reason: 'settled' };
      case 'message_update': {
        const evt = msg.assistantMessageEvent as { type?: string; delta?: string } | undefined;
        if (evt?.type === 'text_delta' && typeof evt.delta === 'string') {
          return { type: 'textDelta', delta: evt.delta };
        }
        if (evt?.type === 'thinking_delta' && typeof evt.delta === 'string') {
          return { type: 'thinkingDelta', delta: evt.delta };
        }
        return null;
      }
      // Carries the terminal state of an assistant message — this is where
      // an LLM-call failure (bad model id, auth error, network error) shows
      // up. Without this, a failed call produces zero events: no text, no
      // tool call, and (before the agent_settled fix above) no sessionEnded
      // either — a silent, indefinite hang with no error surfaced anywhere.
      case 'message_end': {
        const message = msg.message as { role?: string; stopReason?: string; errorMessage?: string } | undefined;
        if (message?.role === 'assistant' && message.stopReason === 'error') {
          return { type: 'runtimeError', message: message.errorMessage || 'The model call failed with no error message.' };
        }
        return null;
      }
      case 'tool_execution_start': {
        const toolCallId = toText(msg.toolCallId ?? '');
        const toolName = toText(msg.toolName ?? '');
        const args = msg.args;
        live.toolCalls.set(toolCallId, { toolName, args });
        return { type: 'toolStarted', toolCallId, toolName, args };
      }
      case 'tool_execution_update': {
        const toolCallId = toText(msg.toolCallId ?? '');
        const toolName = toText(msg.toolName ?? '');
        const partial = msg.partialResult as { content?: Array<{ type: string; text?: string }> } | undefined;
        const partialText = partial?.content?.find((c) => c.type === 'text')?.text ?? '';
        return { type: 'toolProgress', toolCallId, toolName, partialText };
      }
      case 'tool_execution_end': {
        const toolCallId = toText(msg.toolCallId ?? '');
        const toolName = toText(msg.toolName ?? '');
        const started = live.toolCalls.get(toolCallId);
        live.toolCalls.delete(toolCallId);
        const result = msg.result as { content?: Array<{ type: string; text?: string }> } | undefined;
        const text = result?.content?.find((c) => c.type === 'text')?.text ?? '';
        if (msg.isError) {
          return { type: 'toolFailed', toolCallId, toolName, errorText: text };
        }
        if ((toolName === 'write' || toolName === 'edit') && started) {
          const args = started.args as { path?: string } | undefined;
          if (args?.path) {
            live.onEvent({ type: 'fileChanged', path: args.path, kind: toolName });
          }
        }
        return { type: 'toolCompleted', toolCallId, toolName, resultText: text };
      }
      case 'extension_error':
        return { type: 'runtimeError', message: `Extension error: ${msg.error as string}` };
      default:
        return null;
    }
  }
}

