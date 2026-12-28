import type { SourceResult } from './agent/sourceCheck';
import type { ScheduledJob } from './services/scheduledJobs';

/** Shared id generator — not cryptographic, just unique-enough for local UI state (attachments, transcript entries). Consolidates what used to be three separate copies of the same inline expression. */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Which streaming protocol this provider speaks — used only by the agent
 * runtime bridge (src/agent/providerBridge.ts) to pick the right Pi `api`
 * value. Marginalia's own ProviderClient (Connect/Test/model listing in
 * Settings) always speaks OpenAI-compatible chat/completions regardless of
 * this field.
 */
export type AgentApiType =
  | 'openai-completions'
  | 'openai-responses'
  | 'anthropic-messages'
  | 'google-generative-ai';

export interface ProviderConfig {
  /** Host-generated CLI provider; no API credentials. */
  runtime?: 'claude' | 'codex' | 'gemini';
  id: string;
  displayName: string;
  baseUrl: string;
  apiKey: string;
  models: string[];
  /**
   * Optional reporting metadata for custom/local/OpenAI-compatible models.
   * Keys are exact model ids from `models`; values are analytics labels only.
   * Never affects runtime routing.
   */
  modelAliases?: Record<string, { family?: string; tier?: string }>;
  /** Defaults to 'openai-completions' when unset. */
  apiType?: AgentApiType;
  /**
   * Context window in tokens per model id: set by the person, or reported by the
   * provider when its models were listed. Lets OpenCode compact before overflow.
   */
  contextWindows?: Record<string, number>;
}

/**
 * A "connection" in index-v13.html's sense: a specific external tool wired
 * in, kept separate from the agent's own file/shell access. Personal access
 * token, not OAuth — no redirect listener to host inside an Electron
 * renderer, and it works identically against github.com and a GitHub
 * Enterprise Server host. Token is sealed in data.json with the operating
 * system's credential store (services/secretStore.ts), like ProviderConfig.apiKey above.
 */
export interface GitHubConnectionConfig {
  /** 'github.com', or a GitHub Enterprise Server hostname (e.g. 'github.mycompany.com'). */
  host: string;
  token: string;
  /** How the token got here: pasted by hand, or from Sign in with GitHub. */
  tokenSource?: 'pat' | 'device';
  /** Client ID of the GitHub app used for Sign in with GitHub. Empty uses Marginalia's built-in app, when one is set. */
  clientId?: string;
  /** Account name from the last successful sign-in or test, shown in Settings. */
  login?: string;
  /** Only for GitHub Apps with expiring tokens. */
  refreshToken?: string;
  expiresAt?: number;
  refreshTokenExpiresAt?: number;
  /** Set when renewing failed, or GitHub refused the token, and the person has to sign in again. */
  signInExpired?: boolean;
  /** When GitHub last accepted the token (verifyGitHubToken). */
  tokenVerifiedAt?: number;
  /** Stable id for this connection in Settings. */
  id?: string;
  /** github.com and ghe.com: GitHub's hosted server (default) or its server on this computer. Enterprise Server always runs locally. */
  serverMode?: 'hosted' | 'local';
  /** Local: run GitHub's server as a program or in Docker; auto tries the program, then Docker. */
  localRunner?: 'auto' | 'program' | 'docker';
  /** Local: path to github-mcp-server (github-mcp-server[.]exe on Windows), for machines without it on PATH. */
  programPath?: string;
}

export interface CustomPluginMarketplaceConfig {
  /** User-facing label in Settings. Empty means derive it from the registry name or source. */
  name: string;
  /** Claude Code marketplace registry source: owner/repo, GitHub URL, direct marketplace.json URL, or local folder/file. */
  source: string;
}

export interface DocxReviewPreset {
  id: string;
  name: string;
  checks: string[];
  skillPaths: string[];
  customInstructions: string;
  isDefault: boolean;
}

export type AnalyticsEventName =
  | 'session_started'
  | 'user_message_sent'
  | 'assistant_message_received'
  | 'artifact_created'
  | 'preview_opened'
  | 'path_interacted'
  | 'marketplace_loaded'
  | 'turn_completed'
  | 'tool_used'
  | 'runtime_error'
  | 'connector_available'
  | 'plugin_active'
  | 'provider_added';

export type AnalyticsDimensionKey =
  | 'permission'
  | 'knowledge_move'
  | 'kw_loop_step'
  | 'kw_support_style'
  | 'kw_human_role'
  | 'workflow_phase'
  | 'ai_use_type'
  | 'productivity_area'
  | 'context_source'
  | 'proficiency'
  | 'runtime'
  | 'provider_api'
  | 'provider_category'
  | 'model_id'
  | 'model_family'
  | 'model_tier'
  | 'skill_count'
  | 'message_length'
  | 'turn_position'
  | 'response_length'
  | 'attachment_mix'
  | 'plan_mode'
  | 'artifact_kind'
  | 'preview_kind'
  | 'preview_open_type'
  | 'path_action'
  | 'path_kind'
  | 'path_ext'
  | 'marketplace_kind'
  | 'app_version'
  | 'os_platform'
  | 'turn_outcome'
  | 'turn_duration'
  | 'tool_calls'
  | 'tool_failures'
  | 'files_changed'
  | 'tool_source'
  | 'tool_category'
  | 'tool_outcome'
  | 'connector'
  | 'connector_tool'
  | 'connector_transport'
  | 'connector_origin'
  | 'connector_count'
  | 'plugin_name'
  | 'plugin_count'
  | 'skill_name'
  | 'error_category'
  | 'provider_setup';

export interface AnalyticsDayBucket {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  events: Partial<Record<AnalyticsEventName, number>>;
  /** All events' dimension counts together (kept for older summaries). */
  dimensions: Partial<Record<AnalyticsDimensionKey, Record<string, number>>>;
  /** Dimension counts per event, so a value is never counted against the wrong event. */
  eventDimensions?: Partial<Record<AnalyticsEventName, Partial<Record<AnalyticsDimensionKey, Record<string, number>>>>>;
  /**
   * Declared two-way breakdowns (see ANALYTICS_PAIRS), keyed
   * `event:dimA×dimB` → `valueA|valueB` → count. Only pairs, never whole
   * event records, so a combination of many values can't single out a turn.
   */
  pairs?: Record<string, Record<string, number>>;
}

export interface MarginaliaAnalyticsSettings {
  /**
   * On by default (counting stays on this computer); the user can turn it
   * off. Sharing is always the user's action (Export to share / Email it).
   * Stored as aggregate counts, not raw prompts, replies, paths, filenames, or URLs.
   */
  enabled: boolean;
  /** Set once the version that made counting opt-out has switched it on; after that, the user's choice stands. */
  defaultOnApplied?: boolean;
  startedAt: string | null;
  /** Random export id (see AnalyticsExport.exportId); renewed by Reset counts. */
  exportId?: string;
  /** Email address "Email it" fills in as the recipient; kept across Reset counts. */
  shareTo?: string;
  buckets: AnalyticsDayBucket[];
}

export type PermissionProfile = 'readOnly' | 'askFirst' | 'vault' | 'fullComputer';
export const PERMISSION_PROFILE_ORDER: PermissionProfile[] = ['readOnly', 'askFirst', 'vault', 'fullComputer'];
export const PERMISSION_LABEL: Record<PermissionProfile, string> = {
  readOnly: 'Read only',
  askFirst: 'Ask me first',
  vault: 'Vault only',
  fullComputer: 'Full access',
};
/** Toolbar icon per level; the shield gets louder as access widens. */
export const PERMISSION_ICON: Record<PermissionProfile, string> = {
  readOnly: 'eye',
  askFirst: 'shield-check',
  vault: 'folder-lock',
  fullComputer: 'shield-alert',
};
/** The access choices offered in the chat toolbar. Read only stays in Settings. */
export const PERMISSION_TOOLBAR_CHOICES: PermissionProfile[] = ['askFirst', 'vault', 'fullComputer'];
/** Plain-language, front-loaded (nobs-writing pass) — what happens, not the mechanism. Shared between the chat status line (view.ts) and the Settings control (settings.ts) so the two never drift. */
export const PERMISSION_TOOLTIP: Record<PermissionProfile, string> = {
  readOnly: "Reads allowed vault files and connected services. Can't change files or run commands.",
  askFirst: 'Reads vault files and connected services. Asks before vault changes, outside-file access and connected-service changes. Commands and risky changes need separate review.',
  vault: 'Reads and changes vault files. Blocks local files outside the vault and commands. Connected-service changes ask first.',
  fullComputer: 'Reads vault and outside files. Outside edits ask where to save. Commands and connected-service changes ask because Marginalia cannot always undo them.',
};

/**
 * Developing / Capable / Expert — not a permanent grade, a per-conversation
 * dial for how much the agent explains itself vs. just acts. Carried over
 * from the pre-strip-down design's proficiency chip; re-applied here via
 * OpenCode's `instructions` config field instead of a system-message prefix.
 */
export type ProficiencyLevel = 'developing' | 'capable' | 'expert';
/** The purpose of a conversation: finish a task or practice understanding. */
export type OperatingMode = 'work' | 'learning';

export type KnowledgeMoveId =
  | 'auto'
  | 'frame'
  | 'plan'
  | 'discover'
  | 'organize'
  | 'explore'
  | 'challenge'
  | 'interpret'
  | 'judge'
  | 'draft'
  | 'visuals'
  | 'review'
  | 'brief'
  | 'deliver';

/** Used only by ProviderClient (Settings' Connect/Test/model-listing calls), not by the agent runtime. */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AgentRuntimeSettings {
  selectedRuntime?: 'opencode' | 'claude' | 'codex' | 'gemini' | 'builtin';
  /** Set once first-run picked the engine already on this computer (main.ts autoPickRuntime); a person's later choice always wins. */
  /** The person chose this engine themselves (Settings, or Use in the engine panel); built-in then stops nudging. */
  runtimeChosenByPerson?: boolean;
  /** "Remind me later" on the full-engine nudge: no chat banner until this time (ms). */
  engineNudgeSnoozedUntil?: number;
  runtimeAutoPicked?: boolean;
  claudePathOverride?: string;
  codexPathOverride?: string;
  geminiPathOverride?: string;
  /** Optional. Blank uses Claude Code's own sign-in. */
  claudeApiKey?: string;
  /** Optional. Blank uses Codex's own sign-in. */
  codexApiKey?: string;
  claudeModel?: string;
  codexModel?: string;
  geminiModel?: string;
  claudeEffort?: string;
  codexEffort?: string;
  /** User-entered override; empty string means "auto-detect on PATH." Pi is currently unused (OpenCode is the active runtime) but kept for a future switch-back. */
  piPathOverride: string;
  opencodePathOverride: string;
  /** `perTurn` preserves the original process-per-message behavior; `persistentServer` keeps a local OpenCode engine warm for each conversation. */
  openCodeExecutionMode: 'perTurn' | 'persistentServer';
  /**
   * True once the person picks a mode themselves. Until then Marginalia uses
   * fast mode, unless the connection check found it does not start here.
   */
  openCodeExecutionModeChosen?: boolean;
}

/**
 * Persisted agent session metadata — never credentials. Kept as a field on
 * MarginaliaSettings (not a separate loadData()/saveData() key) because
 * MarginaliaPlugin.saveSettings() calls `this.saveData(this.settings)`,
 * which replaces the whole data.json; a sibling top-level key would be
 * silently dropped on the next settings save.
 */
export interface AgentTranscriptEntry {
  /** Unique per message, not just per conversation — marginaliaSessionId already uniquely identifies the chat; this identifies one message within it (for export, and any future per-message action like citing or deleting one). Backfilled retroactively for existing entries missing it — see SessionStore.list(). */
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** ISO time the person sent the message; shown on hover beside Copy. Absent on messages saved before it was recorded. */
  sentAt?: string;
  /** Name/kind only, never the staged temp path — those files aren't guaranteed to survive an Obsidian restart. Replay shows what was sent without pretending a live preview still exists. */
  attachments?: { name: string; kind: 'image' | 'file' }[];
  /** Action summaries and structured basis checks; no general raw tool-output log. */
  activity?: {
    basisChecks?: SourceResult[];
    durationSeconds?: number;
    stopped?: boolean;
    /** helper: the role of a named helper step (ui/helperRoles.ts). */
    steps: { label: string; icon: string; failed?: boolean; detail?: string; helper?: string }[];
  };
}

export interface AgentSessionRecord {
  marginaliaSessionId: string;
  runtimeId: string;
  runtimeSessionId: string | null;
  providerId: string;
  modelId: string;
  permissionProfile: PermissionProfile;
  vaultPath: string;
  activeSkillNames: string[];
  /** Project selected when this conversation started. Undefined means a legacy record whose project is unknown; null means explicitly no project. */
  project?: string | null;
  /** An outside-edit choice made for the rest of this conversation. */
  outsideDestination?: import('./agent/outsideDestination').OutsideDestination;
  /** The knowledge-work move selected when this session started. Undefined means pre-feature history; fall back to current settings. */
  knowledgeMoveId?: KnowledgeMoveId;
  /** Saved per conversation so resuming does not silently change its purpose. */
  operatingMode?: OperatingMode;
  /** Replayed as chat bubbles on reopen — separate from the runtime's own session history, which is what actually gives the agent memory via --session. */
  transcript: AgentTranscriptEntry[];
  /** Derived context only; original messages remain authoritative in SQLite. */
  memoryHandoff?: { text: string; sourceHash: string };
  /** Guided task context follows the saved conversation, not the device default. */
  taskWorkflow?: { id: string; instructions: string; requiresReview?: boolean };
  /** Latest local context-limit checkpoint; full transcript remains authoritative. */
  contextRecovery?: { text: string; createdAt: string; interruptedMessageId?: string };
  createdAt: string;
  updatedAt: string;
  /** Soft-hide from the History panel and from auto-resume — same "archive, never delete" rule as ShiiTakE/Glasshouse's conversation lists. Undefined/false means visible. */
  archived?: boolean;
}

/**
 * Which embedded font leads the reading-surface stack (assistant response
 * prose/headings, the header wordmark, the empty-state hero, onboarding's
 * brand text) — all three are already bundled offline (see styles.css'
 * @font-face rules), this just reorders which one CSS tries first. The
 * other two always stay in the fallback chain regardless of which is
 * primary, so switching never leaves a font totally unreachable.
 */
export type ReadingFontId = 'roboto-slab' | 'bookerly' | 'anthropic-sans';

const READING_FONT_BODY_CLASSES: Record<ReadingFontId, string> = {
  'roboto-slab': 'marginalia-reading-font-roboto-slab',
  bookerly: 'marginalia-reading-font-bookerly',
  'anthropic-sans': 'marginalia-reading-font-anthropic-sans',
};

/** Global (not per-leaf) — the reading font is one plugin-wide choice, and styles.css keys the actual font-family reorder off this body class. Called on plugin load and again immediately whenever the setting changes in Settings, so an already-open pane updates without a reload. */
export function applyReadingFontClass(fontId: ReadingFontId): void {
  for (const cls of Object.values(READING_FONT_BODY_CLASSES)) document.body.classList.remove(cls);
  document.body.classList.add(READING_FONT_BODY_CLASSES[fontId]);
}

export interface MarginaliaSettings {
  language?: import('./services/language').LanguageSettings;
  workTips?: import('./services/aiWorkTips').WorkTipPreferences;
  watermarkStyle?: import('./ui/providerWatermark').WatermarkStyle;
  /** Chat fills the main area with previews split beside it ('full', the default), or sits in the left sidebar. */
  chatPlacement?: import('./ui/previewPlacement').ChatPlacement;
  /** Explicit local choice; manager tasks remain available through More. */
  managerShortcutPinned?: boolean;
  agentTeam?: import('./agent/team').AgentTeamSettings;
  /** Legacy research profiles are read until saved as an agent team. */
  researchTeam?: import('./agent/team').AgentTeamSettings;
  providers: ProviderConfig[];
  primaryProviderId: string;
  primaryModel: string;
  /** The person's own model pick per skill, chosen by comparing models on it (skill name → pick). */
  skillModelPicks?: Record<string, import('./services/skillModelPreference').SkillModelPick>;
  /** The models last used for agentic research, offered first next time. */
  researchFamilies?: { providerId: string; model: string; family: string }[];
  agentRuntime: AgentRuntimeSettings;
  /** Never silently changed by the plugin — only by the user in the terminal view or Settings. */
  agentPermissionProfile: PermissionProfile;
  /** Explicit standing grants, scoped to this vault until removed in Settings. */
  savedPermissionApprovals: import('./agent/permissionText').StandingApproval[];
  /** Where outside-file edits go in future chats, when the person has saved a choice. */
  savedOutsideDestinations: import('./agent/outsideDestination').SavedOutsideDestination[];
  /** Paths the agent must not read, list, search or change, regardless of access level. */
  privatePaths: string[];
  /** Ignored drives are also present in privatePaths so every file guard sees them. */
  ignoredDrives: string[];
  /** Prevents the example default from returning after the person removes it. */
  ignoredDrivesInitialized: boolean;
  /** When the agent changes an existing document, save a new version and leave the original untouched. Only the person turns this off. */
  keepOriginals: boolean;
  /** File the agent's new documents under Marginalia/Documents when it would drop them in the vault root. */
  organizeFiles: boolean;
  proficiencyLevel: ProficiencyLevel;
  /** Default for new conversations; an existing conversation keeps its own choice. */
  operatingMode: OperatingMode;
  knowledgeMoveId: KnowledgeMoveId;
  agentSessions: AgentSessionRecord[];
  /** Defaults to 'roboto-slab' — see ReadingFontId's doc comment. */
  readingFont: ReadingFontId;
  /** Shows the onboarding walkthrough once, automatically, on first pane open. Replayable via the header's "?" button regardless of this flag. */
  onboardingCompleted: boolean;
  /**
   * How knowledge-work previews appear: 'auto' opens the preview panel when
   * a reply has one; 'offer' shows a "Preview ready" chip in the chat and
   * opens nothing until clicked. Per-type "only when asked" choices from
   * How I work override 'auto'.
   */
  artifactPreviews: 'auto' | 'offer';
  /** Team journal for managers (services/teamJournal.ts). Settings only; people notes default to native Year Notes, with earlier Markdown records read for continuity. */
  team?: Partial<import('./services/teamJournal').TeamConfig>;
  /** A vault folder paired with a shared drive folder (services/sharedFolder.ts). Off while either path is empty. */
  shared?: import('./ui/sharedFiles').SharedSettings;
  /** The image model generate_image uses (agent/imageGeneration.ts). Off while unset. */
  imageGeneration?: { providerId: string; model: string; size?: string };
  /** The speech-to-text model transcribe_audio uses (agent/audioTranscription.ts). Off while unset. */
  transcription?: { providerId: string; model: string; language?: string };
  /** Built-in read-only email (agent/mailImap.ts): mailboxes with an app password. Passwords stay here and in mail-accounts.json. */
  mailAccounts?: import('./agent/mailImap').MailAccount[];
  /** Microsoft account for Outlook, Outlook Calendar and OneDrive (services/accountConnect.ts). Tokens stay here and in microsoft-account.json. */
  microsoftAccount?: import('./services/accountConnect').MicrosoftAccount;
  /** The person's own Microsoft app, for builds without Marginalia's (services/signInApps.ts). */
  microsoftClientId?: string;
  /** Optional free keys for scholarly and legal search (agent/scholarlySearch.ts). */
  researchKeys?: import('./agent/scholarlySearch').ResearchKeys;
  /** Proxy, organization certificates and private-network access for Node requests (agent/network.ts). Every edition. */
  network?: Partial<import('./agent/network').NetworkSettings>;
  /** Web search service for the web_search tool (agent/webTools.ts). The key stays here and in web-search.json. Every edition. */
  webSearch?: import('./agent/webTools').WebSearchSettings;
  /** Sites the person signed in to in Marginalia's own browser session, for browser_read (services/signedInBrowser.ts). Origins only; the session itself stays in Obsidian. Every edition. */
  signedInSites?: { origin: string; added: string }[];
  /** Pasted Marginalia license key (license/license.ts); checked offline. */
  licenseKey?: string;
  /** Latest date this computer has seen, so a turned-back clock does not extend a key. */
  licenseLastSeen?: string;
  /** Pro and Team update notice (services/paidUpdates.ts): when the feed was last read, and the version last announced. */
  paidUpdateCheckedAt?: string;
  paidUpdateNotified?: string;
  /** Release testing only: a test update feed in the downloads bucket instead of releases/latest.json. */
  updateFeedUrl?: string;
  /**
   * Extra folders to scan for custom skills (SKILL.md + frontmatter), on
   * top of the auto-detected `~/.claude/skills` and `~/.codex/skills` —
   * see services/skillRegistry.ts. Never required to be non-empty; the
   * auto-detected folders alone already cover the common case.
   */
  skillFolders: string[];
  /** Last format chosen in the document/report starter. Explicit requests take priority. */
  preferredWorkFormat?: import('./services/workProducts').WorkFormat;
  /** Look for anything Marginalia draws: pages, dashboards, charts, slides, Word, PDF and movies. */
  preferredVisualStyle?: import('./services/visualStyles').VisualStyle;
  /** The editorial design chosen in the Design picker (profile and Custom tokens); supersedes preferredVisualStyle, which is kept for older readers. */
  preferredDesign?: { profile: import('./services/editorialDesign').EditorialChoice; overrides?: import('./services/editorialDesign').CustomDesign };
  /** Name on tracked changes and comments in Word documents; blank uses the computer's user name. */
  reviewAuthorName?: string;
  /** Confirmed identity used only as editable suggestions in document forms. */
  documentAuthorName?: string;
  documentAuthoringOrg?: string;
  /** Stable skill identities the user chose not to expose to Marginalia. Description-backed skills share one identity across duplicate installs. */
  ignoredSkillKeys: string[];
  /** Additional local Claude-compatible plugin roots (or folders containing plugin roots) to scan. */
  agentPluginFolders: string[];
  /** Stable plugin identities disabled as a complete bundle, including their skills, MCP servers, and role defaults. */
  ignoredAgentPluginKeys: string[];
  /** Reusable DOCX review setups. Skill paths are references so updated organization rules are used on the next review. */
  docxReviewPresets: DocxReviewPreset[];
  /** MCP connectors added in Settings → Connectors (see services/connectors.ts). */
  connectors: import('./services/connectors').ConnectorConfig[];
  /** Connector (MCP server) names turned off, whatever configured them. */
  disabledConnectorNames: string[];
  /** Saved custom Claude Code plugin marketplace registries. Fetched fresh when loaded from Settings. */
  pluginMarketplaces: CustomPluginMarketplaceConfig[];
  /** Connect to the marketplaces listed in the plugin's plugins/marketplaces.json. */
  useShippedMarketplaces: boolean;
  /** Shipped marketplace sources already added once; removing one later is respected. */
  appliedShippedMarketplaces: string[];
  /** Local, opt-in aggregate usage counts for adoption/readiness signals. */
  analytics: MarginaliaAnalyticsSettings;
  /** Which paid features were needed and when a plan offer was last shown. Local only; see services/upgradeOffer.ts. */
  upgradePrompts?: import('./services/upgradeOffer').UpgradePromptState;
  /** Undefined until the user opens the GitHub settings section — treated as {host: 'github.com', token: ''}. */
  /** Older single connection; moved into githubConnections on load. */
  githubConnection?: GitHubConnectionConfig;
  /** One per GitHub host or account; each becomes a read-only connector for the agent. */
  githubConnections?: GitHubConnectionConfig[];
  /**
   * When true, every scratch/work directory Marginalia itself creates
   * (system-prompt instructions file, Office conversion work dirs,
   * Share/Import bundle work dirs, the Read Only/Vault permission guard's
   * temp copy) is created under the vault (.obsidian/plugins/marginalia/tmp)
   * instead of the OS-wide temp directory — see agent/vaultTemp.ts. This is
   * separate from OpenCode's own `external_directory` permission, which
   * governs what the AGENT reads/writes, not Marginalia's own files.
   * Defaults to true: matches the vault-confinement the permission
   * profiles already promise, and a user on a locked-down/air-gapped
   * machine is the more common case than one who cares about OS temp
   * dir's automatic cleanup.
   */
  vaultOnlyTempFiles: boolean;
  /**
   * Logs every agent-runtime request/response to the console (Cmd+Option+I
   * / Ctrl+Shift+I → Console) — the spawn args, the generated config (API
   * key redacted), every raw stdout/stderr line before Marginalia parses or
   * summarizes any of it, and the final exit code. Off by default: this is
   * genuinely verbose (every tool call, every streamed token line), meant
   * for diagnosing a specific failure, not left on day to day. Doesn't
   * cover Marginalia's own direct provider HTTP calls (Settings' "Connect"/
   * "Test connection") — those are plain `fetch()` calls already visible
   * in DevTools' own Network tab with no extra logging needed.
   */
  debugLogging: boolean;
  /**
   * "Agent roles belong to the plugin; model assignments belong to
   * host/user configuration" — the adversarial generator/challenger/
   * adjudicator workflow (src/agent/adversarialWorkflow.ts) is fixed
   * logic; WHICH provider+model fills each role is this, kept separate so
   * the workflow code never hardcodes a vendor. Undefined until the user
   * runs the workflow once and picks roles (or accepts the default of
   * reusing the primary provider/model for all three) — never silently
   * defaulted to a real, name-bearing assignment the user didn't choose.
   */
  modelRoles?: ModelRolesConfig;
  /**
   * Vault-relative paths of spreadsheets the user has explicitly confirmed
   * are safe to save in place despite containing formulas — see
   * SpreadsheetEditorView's save-as-by-default behavior for a
   * formula-bearing workbook. Absent/not-listed means "ask again" (the
   * safe default); once a path is here, in-place saving is allowed for it
   * going forward.
   */
  spreadsheetInPlaceConfirmedPaths: string[];
  /** Requests Marginalia sends by itself at set times (src/services/scheduledJobs.ts). */
  scheduledJobs?: ScheduledJob[];
}

export interface ModelRoleAssignment {
  providerId: string;
  model: string;
}

/**
 * Three roles, not an open-ended list: matches the one adversarial pattern
 * src/agent/adversarialWorkflow.ts actually implements (independent
 * primary + independent challenger, both given the same evidence, then an
 * adjudicator comparing the two candidates labeled A/B — never by vendor
 * name, see adversarialWorkflow.ts's doc comment for why). A different
 * workflow shape would need its own role set, not a generic N-role array
 * this one repurposes.
 */
export interface ModelRolesConfig {
  primary: ModelRoleAssignment;
  challenger: ModelRoleAssignment;
  adjudicator: ModelRoleAssignment;
}

export const DEFAULT_SETTINGS: MarginaliaSettings = {
  language: { version: 2, interface: 'auto', reply: 'master', document: 'master' },
  workTips: { enabled: true },
  watermarkStyle: 'auto',
  managerShortcutPinned: false,
  providers: [],
  primaryProviderId: '',
  primaryModel: '',
  agentRuntime: { piPathOverride: '', opencodePathOverride: '', openCodeExecutionMode: 'perTurn' },
  agentPermissionProfile: 'vault',
  savedPermissionApprovals: [],
  savedOutsideDestinations: [],
  privatePaths: [],
  ignoredDrives: [],
  ignoredDrivesInitialized: false,
  keepOriginals: true,
  organizeFiles: true,
  skillFolders: [],
  preferredWorkFormat: 'docx',
  preferredVisualStyle: 'economist',
  ignoredSkillKeys: [],
  agentPluginFolders: [],
  ignoredAgentPluginKeys: [],
  docxReviewPresets: [],
  pluginMarketplaces: [],
  useShippedMarketplaces: true,
  appliedShippedMarketplaces: [],
  connectors: [],
  disabledConnectorNames: [],
  analytics: { enabled: false, startedAt: null, buckets: [] },
  proficiencyLevel: 'capable',
  operatingMode: 'work',
  knowledgeMoveId: 'auto',
  agentSessions: [],
  readingFont: 'roboto-slab',
  onboardingCompleted: false,
  artifactPreviews: 'auto',
  vaultOnlyTempFiles: true,
  debugLogging: false,
  spreadsheetInPlaceConfirmedPaths: [],
};
