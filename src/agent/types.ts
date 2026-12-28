import type { AgentSessionRecord, OperatingMode, PermissionProfile, ProviderConfig } from '../types';

export type { AgentSessionRecord, PermissionProfile };

export type ThinkingLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** One finished turn, step by step: milliseconds from pressing send. */
export interface TurnTiming {
  mode: 'fast' | 'per-message';
  /** First visible text; null when the turn produced none. */
  firstTextMs: number | null;
  totalMs: number;
  marks: { label: string; ms: number }[];
  ended: 'settled' | 'aborted' | 'error';
  /** Largest input-token count a step of this turn reported: the instructions, tools and conversation sent. */
  inputTokens?: number;
}

export interface RuntimeStatus {
  installed: boolean;
  /** Absolute path to the resolved executable, if found. */
  executablePath: string | null;
  version: string | null;
  /** Present when detection or a version probe failed. */
  error?: string;
}

/**
 * Whether a given provider/model pairing is known to support an agent loop
 * (tool calling, streaming). Unknown must stay unknown — never assumed true.
 */
export interface ModelCapabilities {
  toolCalling?: boolean;
  reasoning?: boolean;
  streaming?: boolean;
  vision?: boolean;
  knownAgentCompatible?: boolean;
}

/** One on-demand guide: when to load it, and its text. */
export interface TopicGuide { name: string; when: string; text: string }

export interface AgentSessionConfig {
  operatingMode?: OperatingMode;
  agentTeam?: import('./team').AgentTeam;
  /** Exact inherited restrictions for a host-dispatched specialist. */
  toolPermissions?: Record<string, unknown>;
  stepLimit?: number;
  openCodePathOverride?: string;
  /** Restrictive research-only tool allowlist, without changing ordinary sessions. */
  researchPolicy?: { python: boolean; privateRoots?: string[]; tools?: string[] };
  /** Marginalia-side session id (not the runtime's own session id). */
  marginaliaSessionId: string;
  provider: ProviderConfig;
  model: string;
  thinkingLevel?: ThinkingLevel;
  permissionProfile: PermissionProfile;
  /** Absolute path to the Obsidian vault root — the agent process cwd. */
  vaultPath: string;
  /** Local paths the agent cannot read, search, list or change in any mode. */
  privatePaths?: string[];
  /** Project captured when this conversation started. */
  project?: string | null;
  /** Saved destination for outside-file edits in this vault or project. */
  outsideDestination?: import('./outsideDestination').OutsideDestination | null;
  /** Absolute path for the runtime's own persistent session storage. */
  sessionDir: string;
  /** Absolute path to Marginalia's bundled analysis MCP server script. */
  analysisMcpServerPath?: string;
  /** Installed/configured external MCP servers copied into Marginalia's isolated OpenCode config. */
  externalMcpServers?: Record<string, Record<string, unknown>>;
  /** OpenCode plugin packages or local plugin files already configured on this machine. */
  openCodePlugins?: string[];
  /** Folders holding the skills Marginalia offers this session, so OpenCode's own skill tool can load them by name. */
  skillPaths?: string[];
  /** When set, OpenCode may load only these skills and may not read inside turned-off skill folders. */
  skillAccess?: { allowedSkillNames: string[]; blockedSkillDirs: string[]; skills?: Array<{ name: string; description: string; location: string }> };
  /** Resuming a previously persisted conversation — seeds the runtime's own session-continuation id instead of starting blank. */
  resumeRuntimeSessionId?: string;
  /** Proficiency-level guidance (Developing/Capable/Expert) — written to a temp instructions file and passed via OpenCode's config `instructions` field, same mechanism as an AGENTS.md/CLAUDE.md. */
  systemPromptAppend?: string;
  /** Keep originals (agent/keepOriginals.ts): changes to existing documents become new versions. Unset means on; only the person turns it off. */
  keepOriginals?: boolean;
  /** Organize files (agent/organizeFiles.ts): new documents dropped in the vault root go to Marginalia/Documents. Unset means on. */
  organizeFiles?: boolean;
  /** Explicit opt-in only: lets 'fullComputer' sessions see paths outside vaultPath. */
  allowOutsideVault?: boolean;
  /** When true, every scratch/work directory the runtime itself creates (not the agent's own reads/writes) stays under the vault — see agent/vaultTemp.ts. */
  vaultOnlyTempFiles: boolean;
  /**
   * Topic guides the agent loads with marginalia_load_guide when a task needs them,
   * instead of every guide riding along in every message (see view.ts topicGuides).
   */
  guides?: TopicGuide[];
  /** Forces this session's OpenCode mode (the connection check tests fast mode); unset follows Settings. */
  executionMode?: 'perTurn' | 'persistentServer';
}

export interface AgentSession {
  subscriptionUsage?: import('./codexAppServer').CodexSubscriptionUsage;
  id: string;
  runtimeId: string;
  config: AgentSessionConfig;
  /** The runtime's own session id/file, once known (e.g. Pi's sessionId from get_state). */
  runtimeSessionId: string | null;
}

// ---- Normalized events (runtime-agnostic; UI only ever sees these) ----

export interface TextDelta {
  type: 'textDelta';
  delta: string;
}

export interface ThinkingDelta {
  type: 'thinkingDelta';
  delta: string;
}

export interface ToolStarted {
  type: 'toolStarted';
  toolCallId: string;
  toolName: string;
  args: unknown;
}

/**
 * The tool's arguments, once known. Runtimes that announce a tool before its
 * arguments arrive (OpenCode's first "pending" update is empty) send this
 * afterwards so the step can say what it actually runs.
 */
export interface ToolInput {
  type: 'toolInput';
  toolCallId: string;
  toolName: string;
  args: unknown;
}

export interface ToolProgress {
  type: 'toolProgress';
  toolCallId: string;
  toolName: string;
  partialText: string;
}

export interface ToolCompleted {
  type: 'toolCompleted';
  toolCallId: string;
  toolName: string;
  resultText: string;
}

export interface ToolFailed {
  type: 'toolFailed';
  toolCallId: string;
  toolName: string;
  errorText: string;
}

export interface FileChanged {
  type: 'fileChanged';
  path: string;
  kind: 'write' | 'edit';
}

export interface PermissionRequested {
  type: 'permissionRequested';
  /** Actual runtime deadline, when known. Explaining never extends it. */
  expiresAt?: number;
  requestId: string;
  message: string;
  /** What kind of access: 'shell', 'edit', 'external_directory', 'webfetch', a tool name. */
  permission?: string;
  /** The exact commands, paths or addresses this one request covers. */
  patterns?: string[];
  /** What "Always allow" grants for the rest of the conversation; empty when the runtime offers no standing grant. */
  always?: string[];
  /** The step this request is for, when the runtime says; its answer is then shown on that step. */
  toolCallId?: string;
  /** Set when a delegated subagent asked: what that subagent is doing. */
  subagent?: string;
}

export type PermissionReply = 'once' | 'always' | 'reject' | import('./outsideDestination').DestinationReply;

export interface SessionStarted {
  type: 'sessionStarted';
  runtimeSessionId: string | null;
}

export interface SessionEnded {
  type: 'sessionEnded';
  reason: 'settled' | 'aborted' | 'error';
}

export interface RuntimeError {
  type: 'runtimeError';
  message: string;
  /** Set when the runtime reported the provider's own failure (see agent/failureClassifier.ts). */
  statusCode?: number;
  isRetryable?: boolean;
  retryAfterSeconds?: number;
}

/**
 * The provider call failed and the runtime is retrying on its own. OpenCode
 * does this silently for over a minute; this lets the chat say so instead
 * of showing "Thinking" the whole time.
 */
export interface ProviderRetrying {
  type: 'providerRetrying';
  attempt: number;
  message: string;
}

/**
 * OpenCode condensed the conversation to make room (compaction). The chat
 * says so once, because earlier details are now a summary.
 */
export interface ContextCompacted {
  type: 'contextCompacted';
  /** True when the provider had already refused the conversation as too long. */
  overflow: boolean;
}

/** The model has not answered yet: which stage it is in and for how long (modelWaitStatus.ts). */
export interface WaitingStatus {
  type: 'waitingStatus';
  phase: 'loading' | 'reading' | 'waiting';
  model: string;
  elapsedSeconds: number;
}

export type AgentEvent =
  | { type: 'generatedImage'; imageUrl: string }
  | TextDelta
  | ThinkingDelta
  | ToolStarted
  | ToolInput
  | ToolProgress
  | ToolCompleted
  | ToolFailed
  | FileChanged
  | PermissionRequested
  | SessionStarted
  | SessionEnded
  | RuntimeError
  | ProviderRetrying
  | WaitingStatus
  | ContextCompacted;

export type AgentEventListener = (event: AgentEvent) => void;

/**
 * Provider-neutral local agent runtime. OpenCode, Claude Code and Codex
 * adapters normalize their events here. Runtime selection and vendor-specific
 * protocol details stay outside the chat event renderer.
 */
export interface AgentRuntime {
  id: string;
  name: string;

  detect(): Promise<RuntimeStatus>;
  start(config: AgentSessionConfig, onEvent: AgentEventListener): Promise<AgentSession>;
  /**
   * `attachmentPaths` — absolute paths on disk (images/files) sent
   * alongside the prompt. Runtimes without attachment support (Pi) accept
   * and ignore it.
   * `permissionOverride` — Plan Mode's mechanism: OpenCode spawns a fresh
   * process per turn rather than per session, so a stricter profile for
   * just THIS turn (typically 'readOnly', to force research-and-propose
   * without touching files) is just a different value passed into that
   * one spawn's config, not a persistent session-level change. Omitted,
   * the session's own configured profile is used as before.
   */
  send(sessionId: string, prompt: string, attachmentPaths?: string[], permissionOverride?: PermissionProfile): Promise<void>;
  setModel?(sessionId: string, model: { provider: string; modelId: string }): Promise<void>;
  cancel(sessionId: string): Promise<void>;
  /** Answers a `permissionRequested` event. Only runtimes that emit one implement it. */
  respondPermission?(sessionId: string, requestId: string, reply: PermissionReply): Promise<void>;
  dispose(sessionId: string): Promise<void>;
  /** Whether this host has registered the conversation; does not contact the provider. */
  hasSession?(sessionId: string): boolean;
  /** Raw runtime state (e.g. Pi's get_state) — for verification/debugging, not for the chat UI to depend on. */
  getState?(sessionId: string): Promise<unknown>;
}
