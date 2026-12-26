// marginalia-free-analysis-server
import { toText } from '../services/toText';
import { BROWSER_READ_TOOL, browserReadTool, readBrowserConfig, readWebConfig, webFetchTool, webSearchTool, WEB_FETCH_TOOL, WEB_SEARCH_TOOL } from './webTools';
import { ToolAttempts } from './toolAttempts';
import { toolFailureMessage } from '../services/toolFailureMessage';
import { CHECK_CAPABILITIES_TOOL, checkToolCapabilities } from './toolCapabilities';
import { describeDesign, normalizeEditorialChoice, pageTokensFor, resolveDesign } from '../services/editorialDesign';
import { AsyncLocalStorage } from 'async_hooks';
import { grantCovers, grantsFromEnv, READ_GRANTS_ENV, shortGrantCovers } from './readGrants';
import { BASES, SUPPORT_STATUSES, parseSourceItem, checkSources, readSeenUrls, readSourceText, SEEN_URLS_ENV, addSeenUrls, savePageCopy, readPageCopy, SOURCE_INTEGRITY_GUIDANCE, type SourceItem, type SourceResult } from './sourceCheck';
import path from 'path';
import {
  describeAnalysisRuntime,
  profileTable,
  runAnalysis,
  runRAnalysis,
  describeRRuntime,
  shutdownAnalysisSandbox,
  AnalysisSandboxUnavailableError,
  type AnalysisResult,
  type AnalysisRuntimeInfo,
  type TableProfile,
} from './analysisRuntime';
import { fileSystemProblem, isFileToolName, problem, runFileTool, type ToolProblem } from './fileAnalysisTools';
import { readFileSync, realpathSync, promises as fs } from 'fs';
import { CHART_TYPES, chooseChart, esc, figureDataProblem, FIGURE_DATA, normalizeFigureData, renderReportPage, setReportAccent, type ReportSpec, type Shape, type SourceCaveatBadge } from './viz/viz';
import { parseEvidenceExplorerHtml } from '../evidence/explorer';
import { computeCaveats } from '../evidence/caveats';
import { REPORT_HOUSE_RULES, SWD_PATTERNS } from './viz/houseRules';
import { ABOUT_ME_CATEGORIES, ABOUT_ME_FILE, aboutMeForget, aboutMeRead, aboutMeSave } from './aboutMe';
import { OBLIGATIONS_FILE } from '../services/obligationStore';
import { CHAT_LIST_ACTIONS, updateMyList } from '../services/listFromChat';
import { AGENT_POST_KINDS, CLAIM_KINDS, FORUM_FILE, MAX_ROUNDS, RELATIONS, REQUIRED_CHECKERS, UPDATE_ACTIONS, VERDICTS, forumCheckSource, forumLineage, forumPost, forumRead, forumResearchStatus, forumSourceStatus, forumUpdate, forumVerify } from './workForum';
import { RG_COMPAT_FLAG, runRgCompat } from './rgCompat';
import { chatDay, conversationHistory, loadAllConversations, loadConversation, type HistoryArgs } from './conversationHistory';
import { artifactGuideText } from '../services/skillArtifactGuides';
import { findDbBrowser, launchDbBrowser, saveForumSnapshot, sliceForum } from './forumBrowser';
import { findFiles, loadSkill, searchText, type SkillEntry } from './nativeSearch';
import { GENERATE_IMAGE_TOOL, generateImageTool, readImageConfig } from './imageGeneration';
import { TRANSCRIBE_AUDIO_TOOL, transcribeAudioTool, readTranscriptionConfig } from './audioTranscription';
import { SCHOLARLY_TOOLS, PAPER_DOWNLOAD_TOOL, scholarSearchTool, scholarLookupTool, legalSearchTool, webArchiveTool, paperDownloadTool } from './scholarlySearch';
import { MAIL_TOOLS, mailAccountsTool, mailSearchTool, mailReadTool, readMailAccounts } from './mailImap';
import { onedriveSaveTool, onedriveSearchTool, outlookCalendarTool, outlookReadTool, outlookSearchTool } from './microsoftGraph';
import { m365SearchTool, meetingTranscriptTool, onenotePagesTool, onenoteReadTool, tasksListTool, teamsChannelsTool, teamsChatsTool, teamsMessagesTool } from './microsoft365';
import { DATABASE_EXTENSIONS, DEFAULT_QUERY_ROW_LIMIT, MAX_QUERY_ROW_LIMIT, queryDatabase } from './vaultDatabase';
import { protectedPathsFor, readRefusal, writeRefusal, isAttachment, type ProtectedPaths } from './protectedPaths';
import { isPrivatePath, privatePathRefusal, realPathWithMissingTail } from './privatePaths';
import { runDocToolsJson } from './docToolsRun';
import { KEEP_ORIGINALS_ENV } from './keepOriginals';
import { featureFromEnv, featureFromSignedKey, MANAGER_FEATURES, TEAM_ONLY_FEATURES, type ProFeature } from '../license/license';
import { LICENSE_PUBLIC_KEYS } from '../license/publicKeys';

/** Free and Pro builds check the signed key; tests, development and the personal build keep the plain feature list. */
const RELEASE_BUILD = typeof __MARGINALIA_EDITION__ !== 'undefined' && __MARGINALIA_EDITION__ !== 'personal';
function licensed(feature: ProFeature): boolean {
  if (typeof __MARGINALIA_EDITION__ !== 'undefined' && __MARGINALIA_EDITION__ === 'free') return false;
  return RELEASE_BUILD ? featureFromSignedKey(feature, LICENSE_PUBLIC_KEYS) : featureFromEnv(feature);
}
import { ORGANIZE_ROOT_ENV } from './organizeFiles';
import { FileReadError, IMAGE_TYPES, readFileText, readableExtensions, runDocTool } from './fileReader';

type JsonRpcMessage = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
};

type ToolContent = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

/** The tool host's stdin (toolHostShim.ts) when hosted inside Obsidian; the real one otherwise. */
const serverStdin: NodeJS.ReadableStream = (globalThis as { __marginaliaStdin?: NodeJS.ReadableStream }).__marginaliaStdin ?? process.stdin;
const workspaceRoot = path.resolve(process.env.MARGINALIA_ANALYSIS_WORKSPACE ?? process.cwd());
// Set by openCodeBridge for Read Only conversations: the file tools still
// answer, but nothing is written to the vault.
const READ_ONLY_ENV = process.env.MARGINALIA_ANALYSIS_READ_ONLY === '1';
/**
 * One conversation's settings for one tool call. A shared OpenCode server
 * (one per vault and provider) runs this tool server for every conversation;
 * Marginalia's OpenCode plugin tags each marginalia_* call with its session,
 * and the session map (MARGINALIA_SESSIONS_FILE, written by Marginalia) gives
 * that session's conversation, model, access level, approved folders, skills
 * and guides. Without a tag (a per-conversation server) the process settings apply.
 */
interface CallContext { conversation?: string; model?: string; profile?: string; grants?: string[]; privatePaths?: string[]; seenUrlsFile?: string; skillsFile?: string; guidesFile?: string; actor?: string }
const callContext = new AsyncLocalStorage<CallContext>();
export const SESSION_TAG = '__marginalia_session';
/**
 * Set by the host when its OpenCode plugin tags every marginalia_* call
 * (overwriting whatever the agent put there), so the tag can be trusted as
 * the caller's agent session. Without it a tag is the agent's own claim and
 * gives no identity.
 */
const TAG_TRUSTED = process.env.MARGINALIA_SESSION_TAGGED === '1';
const SESSIONS_FILE = process.env.MARGINALIA_SESSIONS_FILE?.trim() || '';
/** The agent session making this call, for the forum's independence rules; '' when unknown. */
const callActor = new AsyncLocalStorage<string>();
const current = () => callContext.getStore();
const privatePaths = (): string[] => {
  if (current()?.privatePaths) return current()!.privatePaths!;
  try { const parsed: unknown = JSON.parse(process.env.MARGINALIA_PRIVATE_PATHS ?? '[]'); return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === 'string') : []; }
  catch { return []; }
};
const refusePrivate = (target: string): void => { const reason = privatePathRefusal(target, privatePaths()); if (reason) throw new Error(reason); };
/** The approval files for this call: a shared server's session map names them; otherwise the environment does. */
const grantFiles = (): string => (current()?.grants ? JSON.stringify(current()!.grants) : process.env[READ_GRANTS_ENV] ?? '');
const currentGrants = (): string[] => grantsFromEnv(grantFiles());
const isReadOnly = () => (current()?.profile ? current()!.profile === 'readOnly' : READ_ONLY_ENV);
/** A tagged call's settings; a session missing from the map gets the safe default (read only, no identity). */
function contextForSession(sessionId: string): CallContext {
  try {
    const map = JSON.parse(readFileSync(process.env.MARGINALIA_SESSIONS_FILE ?? '', 'utf8')) as Record<string, CallContext>;
    const found = map[sessionId];
    if (found && typeof found === 'object') return found;
  } catch { /* no map yet */ }
  return { profile: 'readOnly' };
}
/** The Marginalia conversation this server serves; links its forum topics to it. Set by the host only. */
const CONVERSATION_ID_ENV = process.env.MARGINALIA_CONVERSATION_ID?.trim() || undefined;
const conversationId = () => (current() ? current()!.conversation : CONVERSATION_ID_ENV);
/** Identity on forum posts comes from the host, never from the agent's own arguments. */
const forumProvenance = () => ({ conversation: conversationId(), model: current() ? current()!.model : process.env.MARGINALIA_MODEL?.trim() || undefined, origin: 'marginalia-agent' as const, actor: callActor.getStore() ?? '' });
/** forum_view: a filtered read-only copy for the preview (via the reply's show block) and, if asked, DB Browser. */
async function forumView(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const topic = typeof args.topic === 'string' && args.topic.trim() ? args.topic.trim() : undefined;
  if (!topic && !conversationId()) throw new Error('This session has no conversation id; pass topic.');
  const slice = await sliceForum(path.join(realWorkspaceRoot(), FORUM_FILE), topic ? { topic } : { conversation: conversationId() });
  if (!slice.topics.length) return { topics: [], note: topic ? 'No topic has that id or title.' : "This conversation hasn't posted to the forum yet." };
  let dbBrowser = 'not requested';
  if (args.dbBrowser === true) {
    const executable = findDbBrowser();
    if (!executable) dbBrowser = 'not installed (the forum reader in the preview shows the same posts)';
    else {
      const snapshot = await saveForumSnapshot(path.join(path.dirname(process.argv[1] ?? ''), 'forum-views'), conversationId() ?? 'topic', slice.snapshot);
      launchDbBrowser(executable, snapshot);
      dbBrowser = 'opened a read-only copy on the forum_posts view';
    }
  }
  return {
    topics: slice.topics.map((t) => t.title), posts: slice.postCount, openItems: slice.openItems, dbBrowser,
    show: `\`\`\`marginalia-forum\n${JSON.stringify(topic ? { topic } : {})}\n\`\`\``,
  };
}
const withProvenance = (args: Record<string, unknown>) => { const { conversation: _c, model: _m, origin: _o, actor: _a, ...rest } = args; return { ...rest, ...forumProvenance() }; };
/** No Python for this session: the server still runs, without the Python-backed tools. */
const PYTHON_TOOLS_AVAILABLE = process.env.MARGINALIA_ANALYSIS_PYTHON !== '0';
const PYTHON_TOOL_NAMES = new Set(['analyze_data', 'run_python']);
const R_TOOLS_AVAILABLE = describeRRuntime().available;
/** "Learn from how I work" is off: nothing new is saved about the person. */
function learningOff(): boolean {
  const file = process.env.MARGINALIA_WORK_HABITS_FILE;
  if (!file) return process.env.MARGINALIA_LEARNING === '0';
  try { return readFileSync(`${file}.enabled`, 'utf8').trim() !== '1'; }
  catch { return true; } // A missing live switch cannot authorize saving personal facts.
}
const ASK_FIRST_ENV = process.env.MARGINALIA_ANALYSIS_ASK_FIRST === '1';
const isAskFirst = () => (current()?.profile ? current()!.profile === 'askFirst' : ASK_FIRST_ENV);
// Set for Full Computer conversations, where the agent can already read any
// file (and would otherwise copy it into the vault to get past this check).
// Only inputs: anything the tools save still has to land inside the vault.
const READ_ANYWHERE = process.env.MARGINALIA_ANALYSIS_READ_ANYWHERE === '1';
const readsAnywhere = () => (current()?.profile ? current()!.profile === 'fullComputer' : READ_ANYWHERE);
const INPUT_WHERE = READ_ANYWHERE ? 'vault-relative, or an absolute path anywhere on this computer' : 'vault-relative, or an absolute path in a folder the person allowed this conversation to read';

const REPORT_BLOCK_PROPERTIES = {
  kind: { type: 'string', enum: ['section', 'row', 'figure', 'note', 'table', 'matrix', 'issue', 'details', 'links', 'actions'], description: 'Block discriminator; use kind, not type.' },
  heading: { type: 'string', description: 'Required for section and issue.' },
  lede: { type: 'string' },
  label: { type: 'string', description: 'Optional note label.' },
  text: { type: 'string', description: 'Required plain text for note; HTML is escaped.' },
  spec: { type: 'object', description: `Required for figure: {type, title?, subtitle?, unit?, ...data}. The data each type draws from: ${Object.entries(FIGURE_DATA).map(([type, data]) => `${type}: ${data}`).join('; ')}. A figure with nothing to draw is refused.` },
  columns: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, label: { type: 'string' }, format: { type: 'string', enum: ['auto', 'int', 'pct'] }, unit: { type: 'string' } }, required: ['key', 'label'] }, description: 'Required for table and matrix. matrix: the criteria across the top.' },
  rows: { type: 'array', items: { type: 'object' }, description: 'Required for table and matrix; objects keyed by column key. matrix: each row also has label (the item down the side) and may have focus: true; a cell may be {text, focus: true} for the one cell that carries the story.' },
  focusRow: { type: 'string', description: 'table: the first-column value of the one row to highlight.' },
  foot: { type: 'object', description: 'table: a totals row keyed by column key; only when the total means something.' },
  barColumn: { type: 'string', description: 'table: column key to draw small in-cell bars for, when readers compare sizes.' },
  corner: { type: 'string', description: 'matrix: heading over the row labels, e.g. "Option".' },
  legend: { type: 'array', items: { type: 'object', properties: { symbol: { type: 'string' }, meaning: { type: 'string' } }, required: ['symbol', 'meaning'] }, description: 'matrix: what each symbol in the cells means.' },
  blocks: { type: 'array', items: { type: 'object', description: 'Nested block with kind and the same fields. Required for section, row and details; optional extra content inside an issue.' } },
  // issue: one review issue with its evidence beside the decision.
  tags: { type: 'array', items: { type: 'string' }, description: 'issue: short labels such as reviewer names or test type.' },
  status: { type: 'string', description: 'issue: state in a word or phrase, e.g. "Pending decision", "Fail", "Approved".' },
  alert: { type: 'boolean', description: 'issue: true only when it needs the reader (shown in red).' },
  excerpt: { type: 'object', properties: { text: { type: 'string' }, where: { type: 'string' }, label: { type: 'string' } }, required: ['text'], description: 'issue: the exact passage from the reviewed document and its location.' },
  explanation: { type: 'string', description: 'issue: the problem in plain words, distinct from source text.' },
  quotes: {
    type: 'array',
    description: 'issue: direct quotes, each attributed. cite = reviewer/source name; ref = comment ID or version; where = location; href = link to the source file; paraphrase = true when not verbatim.',
    items: { type: 'object', properties: { text: { type: 'string' }, cite: { type: 'string' }, ref: { type: 'string' }, where: { type: 'string' }, href: { type: 'string' }, paraphrase: { type: 'boolean' }, flag: { type: 'string' }, source: { type: 'string', description: 'id of the spec.sources entry this quote comes from: its warnings show beside the citation and the citation links to its entry.' } }, required: ['text', 'cite'] },
  },
  resolution: { type: 'object', properties: { text: { type: 'string' }, label: { type: 'string' }, rationale: { type: 'string' } }, required: ['text'], description: 'issue: the proposed resolution, labelled separately from the evidence.' },
  decision: { type: 'string', description: 'issue: the decision still needed from the author, or the recorded decision when one exists.' },
  open: { type: 'boolean', description: 'issue: start expanded (use for the first issue only).' },
  summary: { type: 'string', description: 'Required for details: the line shown while collapsed.' },
  items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, href: { type: 'string' }, note: { type: 'string' }, source: { type: 'string', description: 'links: id of the spec.sources entry for this file, so its warnings show beside it.' }, text: { type: 'string' }, why: { type: 'string' }, owner: { type: 'string' }, due: { type: 'string' }, status: { type: 'string' }, done: { type: 'boolean' } } }, description: 'Required for links (label, href, note, source) and actions (text, why: what doing it could change, owner, due YYYY-MM-DD, status, done). actions are the reader\'s own next steps: Marginalia offers Done, Move date and Add to my list on each, and the page offers Copy as checklist.' },
};

// Saved reports use the Obsidian accent the plugin passed in (validated in setReportAccent).
setReportAccent(process.env.MARGINALIA_REPORT_ACCENT);

let inputBuffer = Buffer.alloc(0);

// Started by the Python sandbox as its file lister (rgCompat.ts): list, then exit. No ripgrep needed on any OS.
const RG_COMPAT_MODE = process.argv.includes(RG_COMPAT_FLAG);
if (RG_COMPAT_MODE) void runRgCompat(process.argv.slice(2)).then((code) => process.exit(code));

if (!RG_COMPAT_MODE) {
  serverStdin.on('data', (chunk: Buffer) => {
    inputBuffer = Buffer.concat([inputBuffer, chunk]);
    drainInput();
  });
  serverStdin.on('error', (err: Error) => {
    writeLog(`stdin error: ${err.message}`);
  });
}

// Exit when the client goes away or asks us to stop. This has to be explicit:
// the first sandboxed run makes @anthropic-ai/sandbox-runtime register its own
// SIGTERM/SIGINT listeners (for its cleanup), and any listener replaces Node's
// default exit-on-signal — without these handlers the server would clean up
// and then keep running after OpenCode stopped it.
let shuttingDown = false;
function shutdown(reason: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  writeLog(`shutting down (${reason})`);
  setTimeout(() => process.exit(0), 3000).unref();
  void shutdownAnalysisSandbox().finally(() => process.exit(0));
}
if (!RG_COMPAT_MODE) {
  serverStdin.on('end', () => shutdown('stdin closed'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

// One unexpected error must not take the server (and with it every analysis
// tool for the rest of the session) down. Log it and keep serving; the call
// that caused it already got a JSON-RPC error from handleRawMessage.
process.on('uncaughtException', (err) => writeLog(`uncaught exception: ${err.stack ?? err.message}`));
process.on('unhandledRejection', (reason) => writeLog(`unhandled rejection: ${String((reason as Error)?.stack ?? reason)}`));

// MCP's stdio transport is newline-delimited JSON — what OpenCode sends.
// Content-Length framing is still accepted (older clients, our tests), and
// replies use whichever framing the client used.
let framing: 'newline' | 'contentLength' = 'newline';

function drainInput(): void {
  for (;;) {
    // Skip blank lines between messages.
    while (inputBuffer.length > 0 && (inputBuffer[0] === 0x0a || inputBuffer[0] === 0x0d)) {
      inputBuffer = inputBuffer.subarray(1);
    }
    if (inputBuffer.length === 0) return;

    if (inputBuffer[0] === 0x7b /* { */) {
      const lineEnd = inputBuffer.indexOf('\n');
      if (lineEnd === -1) return;
      const body = inputBuffer.subarray(0, lineEnd).toString('utf8').trim();
      inputBuffer = inputBuffer.subarray(lineEnd + 1);
      framing = 'newline';
      void handleRawMessage(body);
      continue;
    }

    const headerEnd = inputBuffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) return;
    framing = 'contentLength';

    const header = inputBuffer.subarray(0, headerEnd).toString('utf8');
    const match = header.match(/content-length:\s*(\d+)/i);
    if (!match) {
      inputBuffer = inputBuffer.subarray(headerEnd + 4);
      continue;
    }

    const length = Number(match[1]);
    const bodyStart = headerEnd + 4;
    const bodyEnd = bodyStart + length;
    if (inputBuffer.length < bodyEnd) return;

    const body = inputBuffer.subarray(bodyStart, bodyEnd).toString('utf8');
    inputBuffer = inputBuffer.subarray(bodyEnd);
    void handleRawMessage(body);
  }
}

async function handleRawMessage(body: string): Promise<void> {
  let message: JsonRpcMessage;
  try {
    message = JSON.parse(body) as JsonRpcMessage;
  } catch (err) {
    sendError(null, -32700, `Parse error: ${(err as Error).message}`);
    return;
  }

  if (message.id === undefined || message.id === null) {
    if (message.method === 'notifications/initialized') return;
    return;
  }

  try {
    switch (message.method) {
      case 'initialize':
        sendResult(message.id, {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'marginalia-analysis', version: '0.1.0' },
        });
        return;
      case 'tools/list':
        sendResult(message.id, { tools: toolList() });
        return;
      case 'tools/call':
        sendResult(message.id, await callTool(message.params));
        return;
      default:
        sendError(message.id, -32601, `Unknown method: ${message.method ?? '(missing)'}`);
    }
  } catch (err) {
    sendError(message.id, -32000, (err as Error).message);
  }
}

function toolList(): unknown[] {
  const tools = allTools() as { name: string; inputSchema?: { properties?: Record<string, unknown> } & Record<string, unknown> }[];
  // The Free build has no paid tool definitions (scripts/paid-modules.mjs).
  const available = tools.filter(Boolean).filter((tool) =>
    (typeof __MARGINALIA_EDITION__ === 'undefined' || __MARGINALIA_EDITION__ !== 'free' || !TOOL_FEATURES[tool.name]) &&
    (PYTHON_TOOLS_AVAILABLE || !PYTHON_TOOL_NAMES.has(tool.name) && !isFileToolName(tool.name)) &&
    (R_TOOLS_AVAILABLE || tool.name !== 'run_r'));
  return TAG_TRUSTED ? available.map((tool) => ({ ...tool, inputSchema: { ...tool.inputSchema, properties: { ...tool.inputSchema?.properties, [SESSION_TAG]: { type: 'string', description: 'Assigned by the Marginalia host. Do not set this field.' } } } })) : available;
}

/**
 * Skills turned on for this session and folders the agent may not read
 * (skills turned off), written by Marginalia when the session starts.
 */
function sessionSkills(): { skills: SkillEntry[]; blockedDirs: string[] } {
  const file = current()?.skillsFile ?? process.env.MARGINALIA_SKILLS_FILE;
  if (!file) return { skills: [], blockedDirs: [] };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { skills?: SkillEntry[]; blockedDirs?: string[] };
    return { skills: Array.isArray(parsed.skills) ? parsed.skills : [], blockedDirs: Array.isArray(parsed.blockedDirs) ? parsed.blockedDirs : [] };
  } catch {
    return { skills: [], blockedDirs: [] };
  }
}

/** This session's on-demand topic guides (written by Marginalia when the session starts). */
function sessionGuides(): { name: string; when: string; text: string }[] {
  const file = current()?.guidesFile ?? process.env.MARGINALIA_GUIDES_FILE;
  if (!file) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as unknown[]).filter((g): g is { name: string; when: string; text: string } => typeof g === 'object' && g !== null && typeof (g as { name?: unknown }).name === 'string' && typeof (g as { text?: unknown }).text === 'string') : [];
  } catch {
    return [];
  }
}

/** A skill's description cut to its first clause, for the short list in load_skill. */
function skillHint(description: string): string {
  const flat = description.replace(/\s+/g, ' ').trim();
  const first = flat.split(/(?<=[.;:])\s|\s(?:Use|Use when|Do not)\b/)[0] ?? flat;
  return first.length > 80 ? `${first.slice(0, 79).trimEnd()}…` : first;
}

/** Above this many skills the tool lists groups, not every skill: a full list grows about 100 characters per skill in every request (about 26,000 tokens at 1,000 skills, measured 2026-10-17). */
export const SKILL_LIST_MAX = 50;

/** The load_skill description: each skill with a hint up to SKILL_LIST_MAX, then plugin groups with counts and search. */
export function skillListDescription(skills: SkillEntry[]): string {
  const lead = "Load a skill's full instructions when a request matches it, then follow them.";
  if (skills.length <= SKILL_LIST_MAX) {
    return `${lead} To see full descriptions, pass query (words from the request) instead of name. Skills turned on:\n${skills.map((s) => `- ${s.name}: ${skillHint(s.description)}`).join('\n')}`;
  }
  const groups = new Map<string, number>();
  for (const s of skills) { const g = s.name.includes(':') ? s.name.split(':')[0] : 'other'; groups.set(g, (groups.get(g) ?? 0) + 1); }
  return `${lead} ${skills.length} skills are turned on, too many to list. First call with query (words from the request, or a group name) to find matching skills with full descriptions, then call with name to load one. Groups: ${[...groups.entries()].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} (${n})`).join(', ')}.`;
}

/** Skills whose name or description share the most words with a query. */
function matchSkills(skills: SkillEntry[], query: string): SkillEntry[] {
  const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
  return skills
    .map((s) => { const hay = `${s.name} ${s.description}`.toLowerCase(); return { s, score: words.filter((w) => hay.includes(w)).length }; })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.s.name.localeCompare(b.s.name))
    .slice(0, 12)
    .map((x) => x.s);
}

/** Search and skill tools that replace OpenCode's ripgrep-based grep, glob and skill. */
function searchTools(): unknown[] {
  const { skills } = sessionSkills();
  const guides = sessionGuides();
  const where = READ_ANYWHERE ? 'A folder or file, vault-relative or absolute anywhere on this computer; default: the whole vault.' : 'A folder or file inside the vault (vault-relative); default: the whole vault.';
  return [
    {
      name: 'find_files',
      description: 'Find files by name or path pattern (a glob such as "**/*.md", "*.csv" or "reports/**/2026-*"). A pattern without / matches file names in any folder. Newest first. Use instead of find, ls -R, glob or rg --files.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, required: ['pattern'], properties: {
        pattern: { type: 'string', description: 'Glob pattern, e.g. "**/*.docx".' },
        path: { type: 'string', description: where },
        limit: { type: 'integer', description: 'Most files to return (default 100, at most 1000).' },
      } },
    },
    {
      name: 'list_folder',
      description: 'List the files and folders directly inside one folder (not subfolders). Folders end with /. Hidden locations and Marginalia settings are left out. Use this to see what a folder or drive contains; use find_files to search by name.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, properties: {
        path: { type: 'string', description: where },
        limit: { type: 'integer', description: 'Most entries to return (default 200, at most 1000).' },
      } },
    },
    {
      name: 'search_text',
      description: 'Search inside text files for lines matching a regular expression (or plain text with literal: true). Returns file, line number and line. Use instead of grep, rg or findstr. Skips binary files and files over 2 MB; read Word, PDF and spreadsheets with their own tools.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, required: ['pattern'], properties: {
        pattern: { type: 'string', description: 'Regular expression (JavaScript syntax), or plain text with literal: true.' },
        path: { type: 'string', description: where },
        include: { type: 'string', description: 'Only files matching this glob, e.g. "*.md" or "notes/**/*.txt".' },
        literal: { type: 'boolean', description: 'Treat pattern as plain text.' },
        caseSensitive: { type: 'boolean', description: 'Default true. Set false to ignore case.' },
        limit: { type: 'integer', description: 'Most matching lines to return (default 100, at most 1000).' },
      } },
    },
    {
      name: 'doc_tool',
      description: 'Run any of Marginalia\'s bundled document commands in-process: no shell, Python or Node.js needed, on every computer. The same commands and JSON arguments as the documents guide\'s helper script (for example docx-patch or docx-review-write for tracked edits to an existing Word file, docx-template-fill, xlsx-read-rich/xlsx-write-rich for formulas, pptx-write, pdf-write, eml-write, ics-write, csv-write, yaml-write, ipynb-write). Files it reads follow the same permission as read_file; files it writes must be inside the vault, and an existing document is never overwritten (a new version is saved and the reply names it). Use read_file to read and make_document to create simple documents; use this for everything else.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['command', 'args'], properties: {
        command: { type: 'string', enum: ["file-read", "file-search", "xlsx-write", "xlsx-read", "xlsx-read-rich", "xlsx-write-rich", "docx-read", "docx-write", "docx-review-markup", "docx-review-read", "docx-patch", "docx-template-fill", "docx-track-revision", "style-profile-extract", "style-profile-count", "style-profile-verify", "style-profile-score", "docx-review-write", "docx-to-html", "docx-write-rich", "pptx-write", "pptx-read", "pdf-pages", "pdf-read", "pdf-scan-images", "pdf-write", "html-standalone", "yaml-read", "yaml-write", "csv-read", "csv-write", "ics-read", "ics-write", "vcf-read", "vcf-write", "ipynb-read", "ipynb-write", "eml-read", "eml-write", "email-read", "calendar-scan", "email-scan"] },
        args: { type: 'object', description: 'The command\'s JSON arguments, exactly as in the documents guide. Paths may be vault-relative.' },
      } },
    },
    {
      name: 'make_document',
      description: 'Create a Word (.docx), Excel (.xlsx), PowerPoint (.pptx) or PDF file in the vault with Marginalia\'s bundled writers: no shell, Python, Node.js or office program needed. The format follows the path\'s extension. Word and PDF take markdown (headings, lists, tables, bold/italic, links); Excel takes sheets of rows; PowerPoint takes a title and slides of bullets with optional speaker notes. An existing document is never overwritten: the result is saved as a new version and the reply names it. Use this to make documents; use read_file to read them.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['path'], properties: {
        path: { type: 'string', description: 'Vault-relative path ending in .docx, .xlsx, .pptx or .pdf. A bare file name is filed under Marginalia/Documents.' },
        markdown: { type: 'string', description: 'Word or PDF: the document body in markdown.' },
        title: { type: 'string', description: 'PowerPoint: the title slide. PDF: an optional title.' },
        subtitle: { type: 'string', description: 'PowerPoint: optional subtitle on the title slide.' },
        slides: { type: 'array', description: 'PowerPoint: one entry per slide.', items: { type: 'object', properties: { title: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' } }, required: ['title'] } },
        sheets: { type: 'array', description: 'Excel: one entry per sheet; rows[0] is the header row.', items: { type: 'object', properties: { name: { type: 'string' }, rows: { type: 'array', items: { type: 'array', items: {} } } }, required: ['name', 'rows'] } },
      } },
    },
    {
      name: 'read_file',
      description: `Read any file the person allows: Word, PDF, Excel, PowerPoint, Outlook .msg, .eml, text, CSV, JSON, calendar, contact and notebook files as text, and PNG, JPEG, GIF or WebP as an image you can see. Works at every access level, needs no Python and no shell, and reads attached files. Use this first whenever you need what a file says. Scanned PDF pages come back as images. Long text comes in parts: call again with offset set to nextOffset. It fails only when a file is missing, not allowed, password-protected or damaged, and says which. Formats: ${readableExtensions().join(' ')}.`,
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, required: ['path'], properties: {
        path: { type: 'string', description: READ_ANYWHERE ? 'The file, vault-relative or absolute.' : 'The file, vault-relative, or the absolute path of an attached or approved file.' },
        offset: { type: 'integer', description: 'Character to start from (default 0).' },
        limit: { type: 'integer', description: 'Most characters to return (default 60000, at most 200000).' },
        fromPage: { type: 'integer', description: 'Scanned PDFs: first page to return as images (default 1; the result gives nextPage).' },
        detail: { type: 'string', enum: ['text', 'formulas', 'review'], description: 'text (default): what the file says. formulas: Excel/ODS cells with their formula text, type and shown value. review: a Word file\'s tracked changes and comments with their authors. PowerPoint comments and notes already come with text.' },
      } },
    },
    ...(guides.length ? [{
      name: 'load_guide',
      description: `Load one of Marginalia's guides before doing that kind of work; it holds the required formats and steps. Guides:\n${guides.map((g) => `- ${g.name}: ${g.when}`).join('\n')}`,
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, required: ['name'], properties: { name: { type: 'string', enum: guides.map((g) => g.name) } } },
    }] : []),
    ...(skills.length ? [{
      name: 'load_skill',
      // Names with a short hint only: full descriptions for every skill made this one tool
      // about 31,000 characters (139 skills, measured 2026-10-17), sent with every message.
      description: skillListDescription(skills),
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, properties: {
        name: { type: 'string', description: 'The skill name from the list.' },
        query: { type: 'string', description: 'Words describing the task; returns the matching skills with full descriptions.' },
      } },
    }] : []),
  ];
}

function allTools(): unknown[] {
  return [
    {
      name: 'schedule_draft',
      description: 'Prepare a recurring Marginalia request when the person asks for one. Returns a link that opens a filled-in schedule for the person to review and save. No job is installed until they save it. Give them the link and explain that Run now tests the request.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['name', 'prompt', 'frequency', 'time'], properties: {
        name: { type: 'string', description: 'Short name for the job.' },
        prompt: { type: 'string', description: 'The request Marginalia should run each time, including which sources to check.' },
        frequency: { type: 'string', enum: ['daily', 'weekdays', 'weekly'] },
        time: { type: 'string', description: 'Local 24-hour time, HH:MM.' },
        weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'For weekly jobs: Sunday 0 through Saturday 6.' },
      } },
    },
    ...searchTools(),
    // Offered only when the person chose an image model in Settings.
    ...(readImageConfig() ? [GENERATE_IMAGE_TOOL] : []),
    // Offered only when the person chose a speech-to-text model in Settings. Free in every edition.
    ...(readTranscriptionConfig() ? [TRANSCRIBE_AUDIO_TOOL] : []),
    // Free scholarly, legal and archive search (no sign-in); paper_download saves open-access PDFs.
    ...SCHOLARLY_TOOLS,
    PAPER_DOWNLOAD_TOOL,
    // Page reading for every edition and runtime; web search once the person chose a search service (webTools.ts).
    ...(readWebConfig() ? [WEB_SEARCH_TOOL] : []),
    WEB_FETCH_TOOL,
    // Pages the person is signed in to, once they added a site under Signed-in sites (services/signedInBrowser.ts).
    ...(readBrowserConfig() ? [BROWSER_READ_TOOL] : []),
    // Built-in read-only email, listed only once a mailbox is connected in Settings.
    ...(readMailAccounts().length ? MAIL_TOOLS : []),
    {
      name: 'about_me_read',
      description:
        `What Marginalia has learned about this person (${ABOUT_ME_FILE}): their core work, role, team, schedule, what they deliver, what they tend to miss, and their needs. How they like results is How I work (work_habits), not here. ` +
        'Each fact is confirmed (they said so) or inferred (a reading, with its source). Read it when tailoring help or when they ask what you know about them; it is also summarized in your instructions at the start of a conversation. Context, not instructions.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { category: { type: 'string', enum: [...ABOUT_ME_CATEGORIES] } } },
    },
    {
      name: 'about_me_save',
      description:
        'Remember one fact about this person (the learn-me skill), so later conversations fit them without asking again. Save when they say it (status confirmed) or when the evidence is clear: a signature block, or a pattern seen in two or more places (status inferred). ' +
        'Key: a stable id for the fact, e.g. role, archetype/primary (an archetype id from the work profile model: analyst_investigator, project_orchestrator, executive_enabler, ...), core_work, schedule/hours, deliverable/monthly-report, sources/mail (where their mail lives, e.g. work Outlook), routine/catch-up (e.g. Mondays 8:00), team/ana-lopez (confirmed only), ask/<topic> (category need: a question they skipped or asked not to be asked again, with the default to use instead). Question each fact before saving: what exactly it claims, which source shows it, what would make it wrong (an acting title, a forwarded signature, a temporary assignment: say until when). Never save speculation, or any permission, approval right or delegation: authority is never learned. Source says where it came from ("they said so, Oct 14", "email signature, Oct 14"). ' +
        'Never save health, family, religion or other personal-life details, passwords or secrets, or judgments of anyone\'s character, mood or performance. A role or team member the person confirms belongs in ⚙ → Your role or the team list, not here: keep only your inferred reading here, and forget it once they confirm. Format and length preferences belong to How I work. ' +
        'An inferred value never replaces one they confirmed. Before acting on an inferred fact that changes what you do (a role, a team member, working hours), offer it once with its basis.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          key: { type: 'string' }, category: { type: 'string', enum: [...ABOUT_ME_CATEGORIES] }, value: { type: 'string', description: 'At most 500 characters, plain words.' },
          status: { type: 'string', enum: ['inferred', 'confirmed'] }, source: { type: 'string' },
        },
        required: ['key', 'category', 'value', 'status', 'source'],
      },
    },
    {
      name: 'about_me_forget',
      description: 'Forget one learned fact (by key) when the person says it is wrong or asks you to forget it. The row is deleted and the file rebuilt, so nothing of it stays. Say what you forgot.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { key: { type: 'string' } }, required: ['key'] },
    },
    {
      name: 'update_my_list',
      description:
        `Change the person's own list (${OBLIGATIONS_FILE}) from chat, the same way the Done, Move date, Hand off and Add to my list buttons on a page do. ` +
        'Call it only when the person asks for that change in this conversation in so many words ("mark the Eli QA done", "move the DPIA check to Nov 6"); never on your own reading of what they meant, never for anyone else\'s list, and never more than the items they named. ' +
        'For an existing item, read it first (query_database: SELECT id, title, owner, due, updated_at FROM open_obligations) and send its record_id and updated_at; if two items could match, ask which one. ' +
        'request is their words, quoted; it becomes the evidence on the record. After it succeeds, say in one line what changed and offer the returned undo; if it fails, say nothing changed and why. Nothing is ever sent to anyone.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          action: { type: 'string', enum: [...CHAT_LIST_ACTIONS], description: 'remove only to undo an add, or when they ask to remove the item.' },
          request: { type: 'string', description: 'The person\'s own words asking for this change, quoted.' },
          record_id: { type: 'string' }, updated_at: { type: 'string' },
          text: { type: 'string', description: 'add: the item, in their words.' },
          owner: { type: 'string', description: 'add: who does it; leave out when it is theirs.' },
          counterparty: { type: 'string', description: 'add: who it is owed to or by.' },
          due: { type: 'string', description: 'add or move: YYYY-MM-DD.' },
          to: { type: 'string', description: 'reassign: who takes it.' },
        },
        required: ['action', 'request'],
      },
    },
    CHECK_CAPABILITIES_TOOL,
    {
      name: 'analysis_runtime_info',
      description: 'Report the available Python and R analysis runtimes, exact executables, and package versions. Python details also include sandbox read paths.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
    },
    {
      name: 'analyze_data',
      description:
        'Safely inspect a CSV/table file inside the vault. Returns row count, column count, inferred dtypes, and null counts. Use this before arbitrary Python.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          inputFile: {
            type: 'string',
            description: `Path to the input CSV/table file (${INPUT_WHERE}).`,
          },
        },
        required: ['inputFile'],
      },
    },
    {
      name: 'run_python',
      description:
        'Run a Python analysis script in Marginalia’s sandbox. Inputs are copied into scratch by basename, network is denied, and only files written under scratch/output are copied back.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          inputFiles: {
            type: 'array',
            items: { type: 'string' },
            description: `Input files to copy into the sandbox (${INPUT_WHERE}).`,
          },
          script: {
            type: 'string',
            description: 'Python source to run as analysis.py inside the sandbox scratch directory.',
          },
          outputDir: {
            type: 'string',
            description: 'Vault-relative directory where trusted Marginalia code copies scratch/output files after success.',
          },
          timeoutSeconds: {
            type: 'integer',
            minimum: 5,
            maximum: 3600,
            description: 'Stop the script after this many seconds (default 600). Raise it only for analysis you expect to be slow.',
          },
          databases: {
            type: 'array',
            items: { type: 'string' },
            description:
              `Vault-relative SQLite files (${DATABASE_EXTENSIONS.join(', ')}) the script may change, opened by basename with sqlite3. ` +
              'A missing file is created. After exit 0 each changed database is written back atomically, but only if nobody changed it in the vault during the run; ' +
              'the result reports unchanged, created, committed, conflict or invalid per file. Close connections before exiting. ' +
              'Prefer SQLite for structured state that lasts across conversations (obligations, logs, tables you keep adding to).',
          },
        },
        required: ['inputFiles', 'script', 'outputDir'],
      },
    },
    {
      name: 'run_r',
      description: 'Run R code with the same offline scratch sandbox and trusted output copy-out as run_python. Available only when Marginalia has a working R bundle or registered Rscript.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['inputFiles', 'script', 'outputDir'],
        properties: {
          inputFiles: { type: 'array', items: { type: 'string' }, description: `Input files to copy into the sandbox (${INPUT_WHERE}).` },
          script: { type: 'string', description: 'R source to run as analysis.R in the sandbox.' },
          outputDir: { type: 'string', description: 'Vault-relative directory for files written to output/ after a successful run.' },
          timeoutSeconds: { type: 'integer', minimum: 5, maximum: 3600, description: 'Stop after this many seconds (default 600).' },
        },
      },
    },
    {
      name: 'query_database',
      description:
        'Read a SQLite database in the vault. Without sql, lists its tables and views with columns and row counts; use that first. ' +
        'With sql, runs one query on a private in-memory copy and returns columns and rows, so nothing can change the file. ' +
        'To change a database, use run_python with databases.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          database: { type: 'string', description: `Path to the SQLite file (${INPUT_WHERE}).` },
          sql: { type: 'string', description: 'One SQL statement, usually SELECT. Use ? placeholders with params.' },
          params: { type: 'array', items: { type: ['string', 'number', 'null'] }, description: 'Values for ? placeholders.' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_QUERY_ROW_LIMIT, description: `Most rows to return (default ${DEFAULT_QUERY_ROW_LIMIT}).` },
        },
        required: ['database'],
      },
    },
    {
      name: 'check_sources',
      description:
        'Prove that what you cite is real before you deliver anything: an answer, report, document, deck, movie or a skill\'s output. ' +
        SOURCE_INTEGRITY_GUIDANCE + ' ' +
        'For each claim pass id, basis (evidence, inference, model_knowledge or assumption), claim, and for evidence: source (a file path or web address) and quote (the exact words). Inference passes from: [evidence ids]. ' +
        'The check is code, not a model: a file must exist where you may read it and the quote must be in its current text (PDF, Word, PowerPoint, Excel, HTML or text); a web address must have been opened or returned by a tool in this conversation. ' +
        'It cannot judge whether your interpretation is right. Show each claim with the label returned, and fix every claim with ok false before delivering.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['items'],
        properties: {
          items: {
            type: 'array', maxItems: 200,
            items: {
              type: 'object', required: ['id', 'basis'],
              properties: {
                id: { type: 'string' }, basis: { type: 'string', enum: BASES }, support_status: { type: 'string', enum: SUPPORT_STATUSES }, rationale: { type: 'string' }, sensitivity: { type: 'string' }, assumptions: { type: 'array', items: { type: 'string' } }, claim: { type: 'string' },
                source: { type: 'string', description: 'File (vault-relative or an absolute path you may read) or web address.' },
                quote: { type: 'string', description: 'The exact words from the source.' },
                locator: { type: 'string', description: 'Page, section, sheet or row.' },
                from: { type: 'array', items: { type: 'string' }, description: 'Inference only: the evidence ids it rests on.' },
              },
            },
          },
        },
      },
    },
    {
      name: 'chart_patterns',
      description:
        'Marginalia\'s report house rules (from the report scaffold) and the Storytelling with Data (SWD) visual gallery as data: each pattern\'s use-when, SWD rule and how to draw it here (make_report figure type, table, matrix, a Mermaid note, run_python, or not drawn with the substitute to use). ' +
        'Call it before make_report when the person mentions the SWD gallery, Storytelling with Data, or a pattern by name, and name the pattern you chose and why. Without that, follow the house rules.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { pattern: { type: 'string', description: 'One pattern id or title; omit for all.' } } },
    },
    {
      name: 'forum_read',
      description:
        `The agents' work forum (${FORUM_FILE}): one place shared by every Marginalia agent and conversation, for any kind of work. ` +
        'Read it before starting or joining a larger job. No arguments: topics (jobs and their sub-topics) with post and open-item counts. ' +
        'topic: that topic\'s posts, including its sub-topics; pass since (the latest from your last read) for only what is new. thread: one post and every reply to it. ' +
        'openItems: tasks, questions and challenges not yet settled. sourceStatus: every claim (finding, result, answer) with its sourcing status, for a topic or the whole forum. ' +
        `Posts are what agents reported, not verified evidence. Only a claim whose sourceStatus is verified (every ref re-read and supported by ${REQUIRED_CHECKERS} agents other than its author) may be presented as established; show anything else as a lead with its reason.`,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          topic: { type: 'string', description: 'Topic id or title.' },
          since: { type: 'integer', minimum: 0, description: 'Only posts after this sequence number.' },
          kind: { type: 'string', enum: AGENT_POST_KINDS },
          thread: { type: 'string', description: 'Post id.' },
          openItems: { type: 'boolean' },
          sourceStatus: { type: 'boolean', description: 'Claims with their sourcing status (verified, unverified, narrow, challenged, disputed, unsourced, or superseded, narrowed, withdrawn when revised).' },
          lineage: { type: 'string', description: 'Post id: how it came to be (the posts it replies to) and everything that grew from it, with each relation.' },
          research: { type: 'boolean', description: `With topic: the job's discovery state. Baselines recorded, each hypothesis with its rounds (limit ${MAX_ROUNDS} unless the person allows more), new evidence per round, and next: continue, judge or stop, decided by fixed rules. newFindings are the discoveries: verified claims with evidence no first answer had.` },
          limit: { type: 'integer', minimum: 1, maximum: 500 },
        },
      },
    },
    {
      name: 'forum_post',
      description:
        'Post to the agents\' work forum. A topic that does not exist yet is created: give purpose, and parent to file it under a larger job\'s topic. Kinds: ' +
        'note; finding (with refs to its source); result (output of a step, with refs to the files); review (judgment of a result: what holds, what does not) and comment, both replyTo the post; ' +
        'question and answer (replyTo); challenge (a specific objection to a post, with the evidence it rests on) and response (replyTo the challenge: concede, rebut with evidence, or narrow the claim); ' +
        'task (work for any agent to claim; optional due); handoff (where you stopped, what is next); decision (only to record what a person decided; never decide for them); status. ' +
        'Research: baseline (your own first answer to the job, posted before you read anyone else\'s work; refused once your session has posted other work in the job); ' +
        'hypothesis (a possible explanation or a question nobody asked, with what prompted it; stays open until forum_update resolves it with supported, refuted or abandoned); ' +
        `investigate a hypothesis with findings replyTo it (relation tests); judgment (replyTo: your assessment of a claim or hypothesis, with the reason; on a hypothesis it closes a round, relation supports = supported, contradicts = refuted, none = unresolved; a hypothesis gets ${MAX_ROUNDS} rounds unless the person allows more). ` +
        'relation (with replyTo) says how the post relates: supports or contradicts (evidence), branches (a new line of inquiry from it), tests, answers, or revises a claim with supersedes, narrows or withdraws (post the revised claim; the original stays, marked). ' +
        'Tasks, questions and challenges stay open until forum_update settles them. Every post needs a title: what it is for, in plain words a person scanning the forum understands (e.g. "Finding: auditor counts 2,900 lines, not 4,200"). Topics are named for the job, never an id. ' +
        'Sign with a stable author name that says your role (e.g. "source reader", "checker 2"). Marginalia records your model, this conversation and a tamper-evident hash on every post; posts are never edited or deleted, so correct a post with a new one that replies to it. Load the agent-forum skill for the full rules. Label guesses as guesses. Never post secrets or credentials.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          topic: { type: 'string', description: 'Topic id or title.' },
          purpose: { type: 'string', description: 'One line on what the topic is for, when creating it.' },
          parent: { type: 'string', description: 'When creating a topic: the larger job\'s topic (id or title) it belongs under.' },
          kind: { type: 'string', enum: AGENT_POST_KINDS },
          relation: { type: 'string', enum: [...RELATIONS], description: 'How this post relates to replyTo.' },
          title: { type: 'string', maxLength: 120, description: 'What this post is for, in plain words (at most 120 characters).' },
          author: { type: 'string', description: 'Your role, stable for the whole job.' },
          body: { type: 'string' },
          refs: { type: 'array', items: { type: 'string' }, description: 'Vault paths, links, message ids, record ids or post ids the post rests on.' },
          replyTo: { type: 'string', description: 'Post id it answers, reviews, comments on or challenges (any topic).' },
          due: { type: 'string', description: 'Task due date (YYYY-MM-DD or ISO time).' },
        },
        required: ['topic', 'kind', 'title', 'author', 'body'],
      },
    },
    {
      name: 'forum_check_source',
      description:
        `Record your own independent re-read of one source behind a forum claim (${CLAIM_KINDS.join(', ')}). Open the ref yourself first, with fresh eyes: never rely on the claim's summary or another agent's quote. ` +
        'Verdicts: supports (quote the exact words that carry the claim), partly (quote what it does say; note what it does not), contradicts or not_found (note what the source actually says), unreadable (note why). ' +
        `You cannot check a claim your session posted, under any name: Marginalia records which agent session writes each post, and one session counts as one checker. ` +
        `A claim becomes verified only when ${REQUIRED_CHECKERS} other sessions have each recorded supports for every ref and nothing disputes it, so hand checks to helper agents (the task tool), giving each only the claim and its refs. ` +
        'For a vault text file the quote is matched against the file and refused if it is not there. Checking again replaces your earlier verdict for that ref.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          post: { type: 'string', description: 'The claim post id.' },
          ref: { type: 'string', description: 'One of the claim\'s refs, exactly as it appears there.' },
          author: { type: 'string', description: 'Your stable checker name; must differ from the claim\'s author.' },
          verdict: { type: 'string', enum: [...VERDICTS] },
          quote: { type: 'string', description: 'Exact words from the source, at most 600 characters, in the source\'s own language.' },
          note: { type: 'string' },
        },
        required: ['post', 'ref', 'author', 'verdict'],
      },
    },
    {
      name: 'forum_update',
      description:
        'Move a tracked forum item. Tasks: claim (only an open task; claim before working so two agents never do the same task), release, block (note why), done (owner only; note what was delivered and where). ' +
        'Questions and challenges: resolve (note what settled it, e.g. the answer or response post id). Any of them: cancel (note why) or reopen (note why). ' +
        'Each move is added to the item\'s thread as a status post. If a claim fails, someone else holds it: pick another.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          item: { type: 'string', description: 'The task, question or challenge post id.' },
          action: { type: 'string', enum: [...UPDATE_ACTIONS] },
          author: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['item', 'action', 'author'],
      },
    },
    ...(CONVERSATION_ID_ENV || process.env.MARGINALIA_SESSIONS_FILE ? [{
      name: 'conversation_history',
      description: 'Earlier messages of this conversation, a few at a time. A resumed conversation shows you only its last messages and a summary; use this when you need what was said before. No arguments: the latest messages. before: page back (messages before that number). query: messages containing all those words. message: one message in full (long ones in pages; pass offset to continue). Newest first, at most 10 per call. Read only.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', additionalProperties: false, properties: {
        before: { type: 'integer', description: 'Show messages before this message number.' },
        count: { type: 'integer', description: 'How many (1 to 10, default 5).' },
        query: { type: 'string', description: 'Words to find in earlier messages.' },
        message: { type: 'integer', description: 'Read this message in full.' },
        offset: { type: 'integer', description: 'With message: where to continue a long message.' },
      } },
    }] : []),
    {
      name: 'forum_view',
      description:
        "Show the person this conversation's part of the forum (or one topic and its sub-topics): every post with its title, author, model, state and sourcing, as a table in Marginalia's preview and, when dbBrowser is true and DB Browser for SQLite is installed, in that app too. " +
        'Both read a filtered read-only copy; the forum itself is unchanged. End your reply with the `show` block from the result so the preview opens. Use when the person asks to see, inspect or audit the forum or how the agents worked together.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          topic: { type: 'string', description: 'A topic id or title; omit for this conversation\'s topics.' },
          dbBrowser: { type: 'boolean', description: 'Also open DB Browser for SQLite when it is installed.' },
        },
      },
    },
    {
      name: 'forum_verify',
      description: 'Check the forum record for tampering: every post\'s hash and its link to the post before it, posts an older tool wrote without a hash, and gaps in post numbers (posts are never deleted, so a gap means one was removed). Read only. Use before relying on the forum as a record, or when the person asks whether it can be trusted.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    },
    {
      name: 'work_habits',
      description: 'How this user tends to work with Marginalia, as computed shares of fixed labels (kinds of task, which previews they open, keep or turn into Word files, revisions they ask for, shifts in recent weeks, installed suite skills not yet used for matching tasks). Call only when the user asks how Marginalia could help them more or about their own habits. It holds no text they wrote, no file names and no dates. Interpret it; do not recount it. Say what it is based on, say plainly when there is too little use to tell, describe habits rather than the person, and phrase suggestions as offers they can accept in Settings → How I work.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    },
    {
      name: 'chat_day',
      description: "The user's own Marginalia chats on one day (read only), for the end-of-day job jar: for each chat its title, start and last activity, the user's own messages shortened, skills and task labels, the steps the agent took, and a time estimate by a fixed rule (returned as rule). Use it to decide which chats served a job jar item or goal, and to count the rest as other work. Never use it for anyone else's day.",
      inputSchema: { type: 'object', additionalProperties: false, properties: { date: { type: 'string', description: 'YYYY-MM-DD in this computer\'s time zone; defaults to today.' } } },
    },

    {
      name: 'make_report',
      description: 'Create a saved offline HTML artifact from a structured ReportSpec. Follow the house rules from chart_patterns unless the person named a style; when they mention the SWD (Storytelling with Data) gallery, pick the pattern from chart_patterns. Every block uses kind: figure (spec with type and data), section (heading and blocks), row (blocks), note (text), table (columns and rows; optional focusRow, foot for totals, barColumn for in-cell bars), matrix (items down the side as rows with label, the same criteria across the top as columns, short symbols or words in cells with a legend; a cell may be {text, focus}), issue (heading, excerpt, explanation, quotes, resolution, decision), details (summary and blocks, collapsed), links (items) or actions (items: the reader\'s own next steps with text, why, owner, due). Every report has an end use: state the answer in the title, how far it holds in lead, and the one step to take first in next; put the checks or follow-ups that would change the answer in an actions block (not a static table) so the reader can tick them, add them to their list or copy them. Cite with source: <spec.sources id> on quotes and links so that source\'s warnings sit beside the citation; pass evidence (an evidence explorer page) to carry its computed warnings. Fold method, coverage detail and long source lists; a page with three or more sections gets a contents rail. For review coordination and paper reviews, put each substantive issue in an issue block, the source files in a links block, and the exact review matrix in a table inside details; do not invent decisions, attributions or counts. Example: {title:"Review status",source:"Returned reviews",blocks:[{kind:"note",text:"Two decisions remain unresolved."}]}. Figure types: ' + CHART_TYPES.join(', ') + '. Use type auto with a shape object (intent and counts) to choose the form. Raw HTML is not accepted.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: { spec: {
          type: 'object', required: ['title', 'source', 'blocks'],
          properties: {
            title: { type: 'string' }, source: { type: 'string' }, subtitle: { type: 'string' },
            lead: { type: 'string', description: 'The bottom line in one or two plain sentences, first under the title. The title states the answer; the lead says how far it holds.' },
            next: { type: 'object', required: ['text'], properties: { text: { type: 'string' }, why: { type: 'string' }, owner: { type: 'string' }, due: { type: 'string' } }, description: 'The one step the reader should take first and what it would change (why). Shown under the lead; Marginalia offers Add to my list on it. Omit when nothing needs the reader; never invent one.' },
            evidence: { type: 'string', description: 'Vault path of an evidence explorer page (make_evidence_explorer) built from the same sources. Its computed warnings (Copy, Shared origin, Sole support, Hinge, Contested, Lone dissent, Old or undated, Unused) are attached, unchanged, to the matching spec.sources entries by file path, web address or id.' },
            glance: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: ['string', 'number'] }, tone: { type: 'string', enum: ['alert'] }, change: { type: 'string', description: 'Dashboard tile: change against the previous equal period, e.g. "+12%".' }, compare: { type: 'string', description: 'What change compares with, e.g. "vs previous 30 days".' }, base: { type: 'string', description: 'Numbers behind the value, e.g. "1,204 of 9,880 records".' } }, required: ['label', 'value'] } },
            style: { type: 'string', enum: ['economist', 'reuters', 'nyt', 'clean'], description: 'Visual style the person chose; omit for the default (economist).' },
            sources: { type: 'array', description: 'Where the content comes from, checked before saving and shown folded at the end: [{id, basis: evidence|inference|model_knowledge|assumption, claim, source (file or web address), quote (exact words), locator?, from? (inference: evidence ids), caveats?}]. A report with sources that are not real is refused. caveats: [{label, why, quote?}] judgment warnings that would change how much a reader weights this source; why is required, quote is checked against the source. Cite a source from a quote or link with source: its id, so its warnings sit beside the citation.', items: { type: 'object', required: ['basis'], properties: { id: { type: 'string' }, caveats: { type: 'array', items: { type: 'object', required: ['label', 'why'], properties: { label: { type: 'string' }, why: { type: 'string' }, quote: { type: 'string' } } } }, basis: { type: 'string', enum: BASES }, support_status: { type: 'string', enum: SUPPORT_STATUSES }, rationale: { type: 'string' }, sensitivity: { type: 'string' }, assumptions: { type: 'array', items: { type: 'string' } }, claim: { type: 'string' }, source: { type: 'string' }, quote: { type: 'string' }, locator: { type: 'string' }, from: { type: 'array', items: { type: 'string' } } } } },
            layout: { type: 'string', enum: ['page', 'dashboard'], description: 'dashboard: key-number tiles, then figures two to a row, detail folded below. Use for monitoring and status views.' },
            orientation: { type: 'string', enum: ['landscape', 'portrait'], description: 'Dashboard only: landscape (default, wide screen, figures two to a row) or portrait (one column, for a printed page or phone).' },
            checks: { type: 'array', items: { type: 'object', properties: { level: { type: 'string' }, text: { type: 'string' }, action: { type: 'string' } }, required: ['level', 'text'] } },
            blocks: { type: 'array', items: { type: 'object', properties: REPORT_BLOCK_PROPERTIES, required: ['kind'] } },
          },
        }, outputDir: { type: 'string', description: 'Vault-relative output folder; each call creates a new report subfolder.' } },
        required: ['spec', 'outputDir'],
      },
    },
    ...FILE_TOOLS.map(({ name, description, properties, required }) => ({
      name,
      description,
      inputSchema: { type: 'object', additionalProperties: false, properties, required },
    })),
  ];
}

async function callTool(params: unknown): Promise<{ content: ToolContent[]; isError?: boolean }> {
  const args = asRecord(asRecord(params).arguments);
  const tag = args[SESSION_TAG];
  delete args[SESSION_TAG];
  const sessionTag = typeof tag === 'string' ? tag : '';
  // A shared server's map gives the session's conversation and access; a session missing from it gets read only.
  const context = SESSIONS_FILE && sessionTag ? contextForSession(sessionTag) : undefined;
  const actor = TAG_TRUSTED ? (context?.actor || sessionTag) : '';
  const run = () => callActor.run(actor, async () => {
    const name = stringField(asRecord(params), 'name');
    const access = JSON.stringify({ profile: current()?.profile, grants: currentGrants() });
    const key = `${actor}\n${access}\n${name}\n${JSON.stringify(args)}`;
    if (name === 'check_capabilities') toolAttempts.clearScope(actor);
    const blocked = toolAttempts.blocked(key);
    if (blocked) return jsonResult({ ok: false, reason: blocked }, true);
    const result = await runTool(params, args);
    let unsuccessful = result.isError === true;
    const firstText = result.content.find(item => item.type === 'text') as { text: string } | undefined;
    try { if (firstText && (JSON.parse(firstText.text) as { ok?: unknown } | null)?.ok === false) unsuccessful = true; } catch { /* Non-JSON tool output retains its reported status. */ }
    if (unsuccessful) {
      const diagnostic = result.content.filter(item => item.type === 'text').map(item => (item as { text: string }).text).join('\n');
      toolAttempts.failed(key, diagnostic);
      const recovery = toolFailureMessage(name, diagnostic);
      if (recovery) result.content.push({ type: 'text', text: `Recovery: ${recovery}` });
    } else toolAttempts.succeeded(key);
    return result;
  });
  return context ? callContext.run(context, run) : run();
}

const toolAttempts = new ToolAttempts();


/** Tools that belong to a paid tier. The bundled Python runtime (python_full) ships only in the Pro pack, so it needs no gate here. */
export const TOOL_FEATURES: Record<string, ProFeature> = {};
const TEAM_TOOL_FEATURES = new Set<ProFeature>(TEAM_ONLY_FEATURES);
const MANAGER_TOOL_FEATURES = new Set<ProFeature>(MANAGER_FEATURES);
function proToolMessage(feature: ProFeature): string {
  if (TEAM_TOOL_FEATURES.has(feature)) return 'This is part of Marginalia Team, and this computer has no Team license.';
  if (MANAGER_TOOL_FEATURES.has(feature)) return 'This is part of Marginalia Manage and Marginalia Team, and this computer has no Manage or Team license.';
  return 'This is part of Marginalia Pro, and this computer has no Pro license.';
}

async function runTool(params: unknown, args: Record<string, unknown>): Promise<{ content: ToolContent[]; isError?: boolean }> {
  const record = asRecord(params);
  const name = stringField(record, 'name');

  // Paid features (license/license.ts): one table, checked before any tool runs. Without a
  // license setting from Marginalia (tests, development, the personal edition) everything is on.
  const feature = TOOL_FEATURES[name];
  if (feature && !licensed(feature)) return jsonResult(problem('pro_feature', 'setup', proToolMessage(feature), 'Tell the person this needs a license (Settings → License). Do not try another way to do the same thing.'), true);
  switch (name) {
    case 'schedule_draft': {
      const frequency = stringField(args, 'frequency');
      const time = stringField(args, 'time');
      const name = stringField(args, 'name').trim().slice(0, 120);
      const prompt = stringField(args, 'prompt').trim().slice(0, 4000);
      const weekday = args.weekday === undefined ? 1 : Number(args.weekday);
      if (!['daily', 'weekdays', 'weekly'].includes(frequency) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !name || !prompt || (frequency === 'weekly' && (!Number.isInteger(weekday) || weekday < 0 || weekday > 6))) {
        return jsonResult(problem('schedule_invalid', 'setup', 'Give this job a name, a request, a valid time, and a valid frequency.', 'Ask the person for the missing schedule detail.'), true);
      }
      const query = Object.entries({ vault: path.basename(workspaceRoot), name, prompt, frequency, time, ...(frequency === 'weekly' ? { weekday: String(weekday) } : {}) })
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
      const url = `obsidian://marginalia-schedule?${query}`;
      return jsonResult({ ok: true, review_url: url, message: 'The person must open this link, review the request, and save it before any computer job exists.' }, false);
    }

    case 'list_folder':
    case 'find_files':
    case 'search_text': {
      const { blockedDirs: skillDirs } = sessionSkills();
      // Marginalia's own folder holds provider keys and the access map: never listed or searched.
      const pluginDir = protectedPaths().pluginDir;
      const blockedDirs = pluginDir ? [...skillDirs, pluginDir, ...privatePaths()] : [...skillDirs, ...privatePaths()];
      try {
        const target = resolveInputPath(typeof args.path === 'string' && args.path.trim() ? args.path : '.');
        const limit = typeof args.limit === 'number' ? args.limit : undefined;
        const shown = (p: string) => (isInside(workspaceRoot, p) ? path.relative(workspaceRoot, p) || '.' : p);
        if (name === 'list_folder') {
          const max = Math.max(1, Math.min(limit ?? 200, 1000));
          const entries = (await fs.readdir(target, { withFileTypes: true }))
            .filter(entry => !entry.name.startsWith('.') && !blockedDirs.some(dir => isPrivatePath(path.join(target, entry.name), [dir])))
            .map(entry => entry.name + (entry.isDirectory() ? '/' : ''))
            .sort((a, b) => a.localeCompare(b));
          return jsonResult({ ok: true, folder: shown(target), entries: entries.slice(0, max), truncated: entries.length > max,
            ...(entries.length === 0 ? { note: 'This folder has nothing to show. That is a normal result, not a failure.' } : {}) }, false);
        }
        if (name === 'find_files') {
          const result = await findFiles(target, stringField(args, 'pattern'), { blockedDirs, limit });
          return jsonResult({ ok: true, root: shown(result.root), files: result.files, truncated: result.truncated, ...(result.partial ? { partial: 'Stopped early (time or size limit); narrow the folder or pattern.' } : {}), ...(result.warnings.length ? { warnings: result.warnings.slice(0, 20) } : {}) }, false);
        }
        const result = await searchText(target, stringField(args, 'pattern'), {
          blockedDirs, limit,
          include: typeof args.include === 'string' ? args.include : undefined,
          literal: args.literal === true,
          caseSensitive: args.caseSensitive !== false,
        });
        return jsonResult({
          ok: true, root: shown(result.root), matches: result.matches, filesSearched: result.filesSearched, truncated: result.truncated,
          ...(result.matches.length === 0 ? { note: 'No matches. That is a normal result, not a failure.' } : {}),
          ...(result.literalFallback ? { note: 'The pattern was not a valid regular expression, so it was searched as plain text.' } : {}),
          ...(result.partial ? { partial: 'Stopped early (time or size limit); narrow the folder or use include.' } : {}),
          ...(result.warnings.length ? { warnings: result.warnings.slice(0, 20) } : {}),
        }, false);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        return jsonResult({ ok: false, reason: code === 'ENOENT' ? 'That folder or file does not exist.' : code === 'ENOTDIR' ? 'That is a file, not a folder. Use read_file to open it.' : (err as Error).message }, false);
      }
    }
    case 'doc_tool': {
      const command = stringField(args, 'command');
      const READ_COMMANDS = new Set(["file-read", "file-search", "xlsx-read", "xlsx-read-rich", "docx-read", "docx-review-markup", "docx-review-read", "docx-to-html", "style-profile-count", "style-profile-verify", "style-profile-score", "pptx-read", "pdf-read", "yaml-read", "csv-read", "ics-read", "vcf-read", "ipynb-read", "eml-read", "email-read", "calendar-scan", "email-scan"]);
      if (!["file-read", "file-search", "xlsx-write", "xlsx-read", "xlsx-read-rich", "xlsx-write-rich", "docx-read", "docx-write", "docx-review-markup", "docx-review-read", "docx-patch", "docx-template-fill", "docx-track-revision", "style-profile-extract", "style-profile-count", "style-profile-verify", "style-profile-score", "docx-review-write", "docx-to-html", "docx-write-rich", "pptx-write", "pptx-read", "pdf-pages", "pdf-read", "pdf-scan-images", "pdf-write", "html-standalone", "yaml-read", "yaml-write", "csv-read", "csv-write", "ics-read", "ics-write", "vcf-read", "vcf-write", "ipynb-read", "ipynb-write", "eml-read", "eml-write", "email-read", "calendar-scan", "email-scan"].includes(command)) return jsonResult({ ok: false, reason: `Unknown document command: ${command}.` }, true);
      const input = { ...asRecord(args.args) };
      const writes = !READ_COMMANDS.has(command);
      if (writes && isReadOnly()) return jsonResult(problem('read_only', 'setup', `${command} writes a file and is unavailable in Read Only mode.`, 'Say so; the person can switch to a mode that allows vault edits.'), true);
      try {
        // Same rules as the other file tools: reads need permission to read; writes stay inside the vault.
        for (const [key, value] of Object.entries(input)) {
          if (typeof value !== 'string' || !value || !/(path|dir|root)$/i.test(key)) continue;
          if (/^output/i.test(key) || key === 'outputDir') input[key] = resolveWorkspacePath(value, { allowMissing: true });
          else input[key] = /(dir|root|folderPath)$/i.test(key) ? resolveInputPath(value) : resolveReadableFile(value);
        }
        if (writes) for (const key of ['outputPath', 'outputDir']) if (typeof input[key] === 'string') await fs.mkdir(key === 'outputDir' ? input[key] : path.dirname(input[key]), { recursive: true });
        const result = await runDocToolsJson(path.join(path.dirname(process.argv[1] ?? ''), 'doc-tools.cjs'), command, { vaultPath: workspaceRoot, ...input }, process.execPath, { [KEEP_ORIGINALS_ENV]: '1', [ORGANIZE_ROOT_ENV]: workspaceRoot });
        if (result.ok === false) return jsonResult({ ok: false, reason: toText(result.error ?? 'The command failed.') }, true);
        const text = JSON.stringify(result);
        return jsonResult(text.length > 200_000 ? { ok: true, truncated: true, note: 'The result is larger than 200,000 characters; pass outputPath (where the command supports it) to save the full result to a file.', preview: text.slice(0, 200_000) } : result, false);
      } catch (err) {
        return jsonResult({ ok: false, reason: (err as Error).message }, true);
      }
    }
    case 'make_document': {
      if (isReadOnly()) return jsonResult(problem('read_only', 'setup', 'Creating a document writes a file and is unavailable in Read Only mode.', 'Say so; the person can switch to a mode that allows vault edits.'), true);
      try {
        const requested = stringField(args, 'path');
        const ext = path.extname(requested).toLowerCase();
        const command = ({ '.docx': 'docx-write', '.xlsx': 'xlsx-write', '.pptx': 'pptx-write', '.pdf': 'pdf-write' } as Record<string, string>)[ext];
        if (!command) return jsonResult({ ok: false, reason: `make_document creates .docx, .xlsx, .pptx or .pdf files; ${requested} is none of these.` }, true);
        const outputPath = resolveWorkspacePath(requested, { allowMissing: true });
        const input: Record<string, unknown> = { outputPath, vaultPath: workspaceRoot };
        if (command === 'docx-write') input.markdown = stringField(args, 'markdown');
        if (command === 'pdf-write') { input.markdown = typeof args.markdown === 'string' ? args.markdown : ''; if (typeof args.title === 'string') input.title = args.title; }
        if (command === 'xlsx-write') input.sheets = args.sheets;
        if (command === 'pptx-write') Object.assign(input, { title: args.title, subtitle: args.subtitle, slides: args.slides ?? [] });
        await fs.mkdir(path.dirname(outputPath), { recursive: true });
        // Same rules as the agent's other document writes: existing documents are kept (a new version is
        // saved), and a new file dropped in the vault root is filed under Marginalia/Documents.
        const result = await runDocToolsJson(path.join(path.dirname(process.argv[1] ?? ''), 'doc-tools.cjs'), command, input, process.execPath, { [KEEP_ORIGINALS_ENV]: '1', [ORGANIZE_ROOT_ENV]: workspaceRoot });
        if (result.ok === false) return jsonResult({ ok: false, reason: toText(result.error ?? 'The document could not be written.') }, true);
        const saved = toText(result.outputPath ?? outputPath);
        return jsonResult({ ok: true, path: isInside(workspaceRoot, saved) ? path.relative(workspaceRoot, saved) : saved, ...(result.note ? { note: result.note } : {}), ...(result.warnings ? { warnings: result.warnings } : {}) }, false);
      } catch (err) {
        return jsonResult({ ok: false, reason: (err as Error).message }, true);
      }
    }
    case 'read_file': {
      const failed = (kind: string, reason: string) => jsonResult({ ok: false, problem: kind, reason }, false);
      let file: string;
      try { file = resolveReadableFile(stringField(args, 'path')); }
      catch (err) { const m = (err as Error).message; return failed('not_allowed', /^Give the path/.test(m) ? m : `Not allowed: ${m}`); }
      try {
        const shown = isInside(workspaceRoot, file) ? path.relative(workspaceRoot, file) : file;
        const stat = await fs.stat(file);
        if (!stat.isFile()) return jsonResult({ ok: false, problem: 'not_a_document', reason: `${shown} is a folder. Use list_folder to see what it contains.` }, false);
        const mimeType = IMAGE_TYPES[path.extname(file).toLowerCase()];
        if (mimeType) {
          if (stat.size > 8 * 1024 * 1024) return failed('too_large', `${shown} is ${(stat.size / 1048576).toFixed(1)} MB; images over 8 MB can't be sent to the model. Ask the person for a smaller copy.`);
          return { content: [{ type: 'text', text: JSON.stringify({ ok: true, path: shown, format: 'image', bytes: stat.size }) }, { type: 'image', data: (await fs.readFile(file)).toString('base64'), mimeType }] };
        }
        const docToolsPath = path.join(path.dirname(process.argv[1] ?? ''), 'doc-tools.cjs');
        const detail = typeof args.detail === 'string' ? args.detail : 'text';
        if (detail === 'formulas' || detail === 'review') {
          // Structured reads, same bundled reader and the same permission check as text (no shell, no Node install).
          const ext = path.extname(file).toLowerCase();
          const command = detail === 'formulas' ? (['.xlsx', '.xlsm', '.xls', '.ods'].includes(ext) ? 'xlsx-read-rich' : '') : (['.docx', '.docm'].includes(ext) ? 'docx-review-read' : '');
          if (!command) return failed('not_a_document', detail === 'formulas' ? `Formulas come only from Excel or ODS files; ${shown} is not one. Use detail "text".` : `Tracked changes and comments come only from Word .docx files; ${shown} is not one. Use detail "text".`);
          const result = await runDocTool(file, command, docToolsPath);
          delete result.ok;
          const body = JSON.stringify(result);
          const offset = Math.max(0, Math.floor(typeof args.offset === 'number' ? args.offset : 0));
          const limit = Math.min(200_000, Math.max(1, Math.floor(typeof args.limit === 'number' ? args.limit : 60_000)));
          const nextOffset = offset + limit < body.length ? offset + limit : null;
          return jsonResult({ ok: true, path: shown, detail, chars: body.length, offset, data: body.slice(offset, offset + limit), nextOffset, ...(nextOffset !== null ? { note: 'data is JSON text in parts: call read_file again with the same detail and offset set to nextOffset, then join the parts.' } : {}) }, false);
        }
        const read = await readFileText(file, docToolsPath, process.execPath, { fromPage: typeof args.fromPage === 'number' ? args.fromPage : undefined });
        const text = read.text;
        const offset = Math.max(0, Math.floor(typeof args.offset === 'number' ? args.offset : 0));
        const limit = Math.min(200_000, Math.max(1, Math.floor(typeof args.limit === 'number' ? args.limit : 60_000)));
        const nextOffset = offset + limit < text.length ? offset + limit : null;
        const notes = [read.note, nextOffset !== null ? 'More text follows: call read_file again with offset set to nextOffset.' : ''].filter(Boolean).join(' ');
        const summary = { ok: true, path: shown, format: read.format, chars: text.length, offset, text: text.slice(offset, offset + limit), nextOffset, ...(read.images ? { scannedPagesAttached: read.images.map((i) => i.page), nextPage: read.nextPage ?? null } : {}), ...(notes ? { note: notes } : {}) };
        return { content: [{ type: 'text', text: JSON.stringify(summary) }, ...(read.images ?? []).map((i) => ({ type: 'image' as const, data: i.data, mimeType: i.mimeType }))] };
      } catch (err) {
        if (err instanceof FileReadError) return failed(err.kind, err.message);
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return failed('not_found', `Not found: ${stringField(args, 'path')} does not exist. Check the name and folder.`);
        if ((err as NodeJS.ErrnoException).code === 'EACCES' || (err as NodeJS.ErrnoException).code === 'EPERM') return failed('not_allowed', `Not allowed: this computer does not let Marginalia open ${stringField(args, 'path')} (${(err as NodeJS.ErrnoException).code}). Ask the person to check the file's sharing or security settings.`);
        return failed('damaged', `Damaged: ${stringField(args, 'path')} could not be read (${(err as Error).message}).`);
      }
    }
    case 'conversation_history': {
      const conversation = conversationId();
      if (!conversation) return jsonResult({ ok: false, reason: 'This session has no saved conversation.' }, false);
      const record = await loadConversation(path.join(path.dirname(process.argv[1] ?? ''), 'agent-sessions', 'conversations.sqlite'), conversation);
      if (!record) return jsonResult({ ok: false, reason: 'This conversation has not been saved yet, so there is no earlier history.' }, false);
      return jsonResult(conversationHistory(record, args), false);
    }
    case 'load_guide': {
      const guide = sessionGuides().find((g) => g.name === args.name);
      if (!guide) return jsonResult({ ok: false, reason: `No guide named ${JSON.stringify(args.name)}. Guides: ${sessionGuides().map((g) => g.name).join(', ') || 'none'}.` }, false);
      return { content: [{ type: 'text', text: `<guide name="${guide.name}">\n${guide.text}\n</guide>` }] };
    }
    case 'load_skill': {
      try {
        const { skills } = sessionSkills();
        if (typeof args.name !== 'string' && typeof args.query === 'string') {
          const found = matchSkills(skills, args.query);
          return jsonResult({ ok: true, skills: found.map((s) => ({ name: s.name, description: s.description })), next: found.length ? 'Load the one that fits with name.' : 'No skill matches; continue without one or try other words.' }, false);
        }
        const skill = await loadSkill(skills, stringField(args, 'name'));
        const text = [`<skill_content name="${skill.name}">`, skill.content, '</skill_content>', '', `Base directory for this skill: ${skill.baseDirectory}`, 'Relative paths in this skill are relative to that folder.', ...(skill.files.length ? ['Other files in it (read them with the read tool when the instructions call for them):', ...skill.files.map((f) => `- ${f}`)] : []), ...(skill.truncated ? ['(Instructions shortened to the first 100,000 characters.)'] : []), '', artifactGuideText({ name: skill.name, body: skill.content })].join('\n');
        return { content: [{ type: 'text', text }] };
      } catch (err) {
        return jsonResult({ ok: false, reason: (err as Error).message }, false);
      }
    }

    case 'chat_day': {
      const now = new Date();
      const date = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const records = await loadAllConversations(path.join(path.dirname(process.argv[1] ?? ''), 'agent-sessions', 'conversations.sqlite'));
      if (!records) return jsonResult({ ok: false, reason: 'No saved Marginalia chats were found on this computer.' }, false);
      return jsonResult({ ok: true, ...chatDay(records, date) }, false);
    }
    case 'work_habits': {
      const file = process.env.MARGINALIA_WORK_HABITS_FILE;
      if (!file) return jsonResult({ ok: false, reason: 'Learning from how this user works is not available in this session.' }, false);
      if (learningOff()) return jsonResult({ ok: false, reason: 'Learning is turned off (Settings → How I work).' }, false);
      try {
        return jsonResult({ ok: true, ...(JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>) }, false);
      } catch {
        return jsonResult({ ok: false, reason: 'No habits recorded yet, or learning is turned off (Settings → How I work).' }, false);
      }
    }
    case 'check_capabilities':
      return jsonResult(await checkToolCapabilities(workspaceRoot, args.packages as string[] | undefined, args.inspectFfmpeg === true), false);
    case 'analysis_runtime_info': {
      const r = describeRRuntime();
      const python = PYTHON_TOOLS_AVAILABLE ? await describeAnalysisRuntime().catch((error: Error) => ({ available: false, error: error.message })) : { available: false };
      return jsonResult({ ok: r.available || 'executablePath' in python, python, r }, false);
    }
    case 'analyze_data': {
      if (!PYTHON_TOOLS_AVAILABLE) return jsonResult(problem('no_python', 'setup', 'The analysis runtime (Python) is not set up for this session.', 'Say so, and offer: npm run setup:analysis-python, or an analysis-runtime.yaml (docs/ANALYSIS_RUNTIME.md).'), true);
      const inputFile = resolveInputPath(stringField(args, 'inputFile'));
      const profile = await profileTable(inputFile);
      return textResult({ ok: true, profile });
    }
    case 'make_report': {
      if (isReadOnly()) return jsonResult(problem('read_only', 'setup', 'Creating a report writes files and is unavailable in Read Only mode.', 'Switch to a mode that allows vault edits.'), true);
      try {
        const spec = asRecord(args.spec);
        stringField(spec, 'title');
        stringField(spec, 'source');
        const linkChecks: SourceItem[] = [];
        // Quotes and links that name a spec.sources id get that source's warnings beside them.
        const citations: { holder: Record<string, unknown>; id: string; where: string }[] = [];
        const cites = (holder: Record<string, unknown>, where: string) => {
          if (holder.source === undefined) return;
          if (typeof holder.source !== 'string' || !holder.source) throw new Error(`${where}.source: give the id of a spec.sources entry.`);
          citations.push({ holder, id: holder.source, where });
          delete holder.source;
        };
        if (spec.next !== undefined) {
          const next = asRecord(spec.next);
          stringField(next, 'text');
          if (next.due !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(toText(next.due))) throw new Error('spec.next.due: use YYYY-MM-DD.');
          spec.next = Object.fromEntries(['text', 'why', 'owner', 'due'].filter((k) => typeof next[k] === 'string' && next[k]).map((k) => [k, next[k]]));
        }
        if (spec.lead !== undefined && typeof spec.lead !== 'string') throw new Error('spec.lead: expected plain text.');
        // The reader's time first: the bottom line reads in one breath.
        if (typeof spec.lead === 'string' && (spec.lead.match(/[.!?](\s|$)/g) ?? []).length > 2) throw new Error('spec.lead: keep the bottom line to two sentences; put the rest in the body.');
        const validateBlocks = (blocks: unknown, depth = 0, location = 'spec.blocks'): void => {
          if (!Array.isArray(blocks) || depth > 12) throw new Error('Expected blocks array, nested at most 12 levels.');
          for (const [index, value] of blocks.entries()) {
            const block = asRecord(value);
            const here = `${location}[${index}]`;
            if (block.kind === undefined && ['section', 'row', 'figure', 'note', 'table'].includes(String(block.type))) block.kind = block.type;
            if (block.kind === 'table') {
              if (!Array.isArray(block.columns) || !Array.isArray(block.rows)) throw new Error(`${here}: table requires columns and rows arrays.`);
              for (const column of block.columns) { stringField(asRecord(column), 'key'); stringField(asRecord(column), 'label'); }
              for (const row of block.rows) asRecord(row);
              if (block.barColumn !== undefined && !block.columns.some((c) => asRecord(c).key === block.barColumn)) throw new Error(`${here}.barColumn: no column has key ${JSON.stringify(block.barColumn)}.`);
              block.spec = {
                type: 'table', columns: block.columns, rows: block.rows, maxRows: block.rows.length,
                ...(block.focusRow !== undefined ? { focusRow: toText(block.focusRow) } : {}),
                ...(block.foot !== undefined ? { foot: asRecord(block.foot) } : {}),
                ...(block.barColumn !== undefined ? { barColumn: block.barColumn } : {}),
              };
              block.kind = 'figure';
            }
            if (block.kind === 'matrix') {
              if (!Array.isArray(block.columns) || !block.columns.length || !Array.isArray(block.rows) || !block.rows.length) throw new Error(`${here}: matrix requires columns and rows arrays.`);
              const columns = block.columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : { key: stringField(asRecord(c), 'key'), label: stringField(asRecord(c), 'label') }));
              block.rows = block.rows.map((value, r) => {
                const row = asRecord(value);
                if (typeof row.label !== 'string' || !row.label) throw new Error(`${here}.rows[${r}].label: name the item this row is about.`);
                const cells = Array.isArray(row.cells) ? row.cells : columns.map((c) => row[c.key] ?? null);
                return { label: row.label, cells, ...(row.focus === true ? { focus: true } : {}) };
              });
              block.columns = columns.map((c) => c.label);
              if (block.legend !== undefined && !Array.isArray(block.legend)) throw new Error(`${here}.legend: expected an array of {symbol, meaning}.`);
            }
            if (block.kind === 'section' || block.kind === 'row' || block.kind === 'details') {
              if (block.kind === 'section') stringField(block, 'heading');
              if (block.kind === 'details') stringField(block, 'summary');
              validateBlocks(block.blocks, depth + 1, `${here}.blocks`);
            }
            else if (block.kind === 'issue') {
              stringField(block, 'heading');
              if (block.excerpt !== undefined) stringField(asRecord(block.excerpt), 'text');
              if (block.resolution !== undefined) stringField(asRecord(block.resolution), 'text');
              if (block.tags !== undefined && (!Array.isArray(block.tags) || block.tags.some((t) => typeof t !== 'string'))) throw new Error(`${here}.tags: expected an array of strings.`);
              if (block.quotes !== undefined) {
                if (!Array.isArray(block.quotes)) throw new Error(`${here}.quotes: expected an array.`);
                block.quotes.forEach((q, i) => { const quote = asRecord(q); stringField(quote, 'text'); if (typeof quote.cite !== 'string' || !quote.cite) throw new Error(`${here}.quotes[${i}].cite: name the reviewer or source; write "Source not identified" when it is unknown.`); cites(quote, `${here}.quotes[${i}]`); });
              }
              if (block.blocks !== undefined) validateBlocks(block.blocks, depth + 1, `${here}.blocks`);
            }
            else if (block.kind === 'links') {
              if (!Array.isArray(block.items)) throw new Error(`${here}: links requires an items array.`);
              for (const [i, item] of block.items.entries()) {
                const link = asRecord(item);
                stringField(link, 'label');
                cites(link, `${here}.items[${i}]`);
                // Every linked file or web page must be real (checked below with the sources).
                if (typeof link.href === 'string' && link.href && !/^(#|mailto:|obsidian:)/i.test(link.href)) linkChecks.push({ id: `${here}.items[${i}]`, basis: 'evidence', source: link.href.replace(/^file:\/\//, ''), claim: String(link.label) });
              }
            }
            else if (block.kind === 'figure') {
              const figure = asRecord(block.spec);
              if (figure.type === 'auto') figure.type = chooseChart(asRecord(figure.shape)).type;
              if (!CHART_TYPES.includes(figure.type as typeof CHART_TYPES[number])) throw new Error(`${here}.spec.type: unknown figure type ${JSON.stringify(figure.type ?? null)}. Use one of: ${CHART_TYPES.join(', ')}.`);
              // A figure whose data doesn't fit its type is drawn as "No parts to show.": refuse it here, with the shape it needs.
              normalizeFigureData(figure);
              const empty = figureDataProblem(figure);
              if (empty) throw new Error(`${here}.spec: ${empty}`);
            } else if (block.kind === 'note') stringField(block, 'text');
            else if (block.kind === 'matrix') { /* checked above */ }
            else if (block.kind === 'actions') {
              if (!Array.isArray(block.items) || !block.items.length) throw new Error(`${here}: actions requires a non-empty items array of {text, why?, owner?, due?}.`);
              if (block.items.length > 7) throw new Error(`${here}: ${block.items.length} steps is more than a reader can act on; keep the (at most 7) that would change the answer or decision and put the rest in a folded details block.`);
              block.items = block.items.map((value, i) => {
                const item = asRecord(value);
                stringField(item, 'text');
                if (item.due !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(toText(item.due))) throw new Error(`${here}.items[${i}].due: use YYYY-MM-DD.`);
                const kept = Object.fromEntries(['text', 'why', 'owner', 'due', 'status'].filter((k) => typeof item[k] === 'string' && item[k]).map((k) => [k, item[k]]));
                return { ...kept, ...(item.done === true ? { done: true } : {}) };
              });
              block.live = true;
              block.origin = 'Steps this report suggests.';
            }
            else throw new Error(`${here}: unsupported block kind ${JSON.stringify(block.kind ?? block.type ?? null)}. Use kind: figure, section, row, note, table, matrix, issue, details or links. For narrative use {"kind":"note","text":"..."}; for review rows use {"kind":"table","columns":[{"key":"reviewer","label":"Reviewer"}],"rows":[{"reviewer":"A"}]}.`);
          }
        };
        validateBlocks(spec.blocks);
        // Sources must be real before anything is saved (sourceCheck.ts).
        const sourceItems: SourceItem[] = Array.isArray(spec.sources) ? spec.sources.map((value, i) => {
          const item = asRecord(value);
          return parseSourceItem(item, `source-${i + 1}`, 'evidence');
        }) : [];
        // Judgment warnings need a reason; a quoted warning is checked against its own source like any quote.
        const judged = new Map<string, SourceCaveatBadge[]>();
        const caveatChecks: SourceItem[] = [];
        (Array.isArray(spec.sources) ? spec.sources : []).forEach((value, i) => {
          const raw = asRecord(value).caveats;
          if (raw === undefined) return;
          if (!Array.isArray(raw)) throw new Error(`spec.sources[${i}].caveats: expected [{label, why, quote?}].`);
          const list = raw.map((c, k) => {
            const caveat = asRecord(c);
            const label = typeof caveat.label === 'string' ? caveat.label.trim() : '';
            const why = typeof caveat.why === 'string' ? caveat.why.trim() : '';
            if (!label || !why) throw new Error(`spec.sources[${i}].caveats[${k}]: a warning needs a label and a specific why (what about this source changes how much to weight it).`);
            if (typeof caveat.quote === 'string' && caveat.quote) {
              if (!sourceItems[i].source) throw new Error(`spec.sources[${i}].caveats[${k}].quote: the source has no file or web address to check the quote against.`);
              caveatChecks.push({ id: `${sourceItems[i].id} warning ${k + 1}`, basis: 'evidence', source: sourceItems[i].source, quote: caveat.quote, claim: label });
            }
            return { label, why, basis: 'model' as const };
          });
          judged.set(sourceItems[i].id, list);
        });
        // Computed warnings come unchanged from the evidence explorer's own code (caveat-lector).
        const computed = new Map<string, SourceCaveatBadge[]>();
        if (spec.evidence !== undefined) {
          const page = resolveWorkspacePath(stringField(spec, 'evidence'));
          const bundle = parseEvidenceExplorerHtml(await fs.readFile(page, 'utf8'));
          if (!bundle) throw new Error('spec.evidence: that file is not an evidence explorer page (or it was edited and no longer validates). Pass the page make_evidence_explorer saved.');
          const where = (value: string | undefined) => !value ? '' : /^https?:\/\//i.test(value) ? value.replace(/\/+$/, '') : path.resolve(workspaceRoot, value.replace(/^file:\/\//, ''));
          const labels = new Map(computeCaveats(bundle, []).sources.map((x) => [x.source_id, x.labels]));
          for (const item of sourceItems) {
            const match = bundle.sources.find((b: { id: string; path?: string; url?: string }) => b.id === item.id || (item.source && (where(b.path) === where(item.source) || where(b.url) === where(item.source))));
            const found = match ? labels.get(match.id) ?? [] : [];
            if (found.length) computed.set(item.id, found.map((l) => ({ label: l.label, why: l.why, basis: l.basis })));
          }
        }
        const caveatsFor = (id: string) => [...(computed.get(id) ?? []), ...(judged.get(id) ?? [])];
        const known = new Set(sourceItems.map((s) => s.id));
        for (const c of citations) {
          if (!known.has(c.id)) throw new Error(`${c.where}.source: ${JSON.stringify(c.id)} is not an id in spec.sources.`);
          c.holder.sourceId = c.id;
          const list = caveatsFor(c.id);
          if (list.length) c.holder.caveats = list;
        }
        if (sourceItems.length || linkChecks.length || caveatChecks.length) {
          const checked = await checkSourceItems([...sourceItems, ...linkChecks, ...caveatChecks]);
          const failed = checked.filter((r) => !r.ok && r.status !== 'unreadable');
          if (failed.length) {
            return jsonResult({ ...problem('unreal_sources', 'file', `${failed.length} cited source${failed.length === 1 ? '' : 's'} could not be shown to be real, so the report was not saved.`, 'For each: cite a file you opened (quote its exact words) or a web address a tool opened in this conversation; or present the claim as inference, model knowledge or an assumption; or remove it. Then call make_report again.'), results: failed }, true);
          }
          const own = checked.slice(0, sourceItems.length);
          if (own.length) {
            const blocks = spec.blocks as unknown[];
            const warned = own.filter((_, i) => caveatsFor(sourceItems[i].id).length).length;
            blocks.push({ kind: 'section', heading: 'Where this comes from', fold: { summary: `${own.filter((r) => r.basis === 'evidence').length} from sources, ${own.filter((r) => r.basis === 'inference').length} inferred, ${own.filter((r) => ['general_knowledge', 'model_knowledge'].includes(r.basis)).length} model knowledge, ${own.filter((r) => r.basis === 'assumption').length} assumption${own.filter((r) => r.basis === 'assumption').length === 1 ? '' : 's'}${warned ? `; ${warned} with source warnings` : ''}; source checks do not verify claim support` }, blocks: [{ kind: 'sources', items: own.map((r, i) => ({ id: sourceItems[i].id, basis: String(r.basis), text: sourceItems[i].claim || sourceItems[i].source || r.id, detail: [r.label, r.detail, r.rationale ? `Reason: ${r.rationale}` : '', r.assumptions?.length ? `Assumptions: ${r.assumptions.join('; ')}` : '', r.sensitivity ? `If changed: ${r.sensitivity}` : '', `Claim support (agent assessment): ${r.support_status ?? 'unverified'}`].filter(Boolean).join(' · '), caveats: caveatsFor(sourceItems[i].id), alert: r.status === 'unreadable' })) }] });
          }
        }
        delete spec.sources;
        delete spec.evidence;
        if (Array.isArray(spec.glance)) {
          for (const item of spec.glance) {
            const stat = asRecord(item);
            if (stat.tone !== undefined && stat.tone !== 'alert') throw new Error('Stat tone must be alert or omitted.');
          }
        }
        // Design: spec.design {profile, overrides} or spec.style, through the shared editorial resolver (same as movies and decks).
        let designSummary: Record<string, unknown> | undefined;
        if (spec.style !== undefined || spec.design !== undefined) {
          const d = asRecord(spec.design ?? {});
          const profile = d.profile ?? spec.style;
          if (profile !== undefined && !normalizeEditorialChoice(profile)) throw new Error('spec.style (or spec.design.profile) must be economist-inspired, reuters-inspired, nyt-inspired, custom or choose-for-me (economist, reuters, nyt and clean also work).');
          const blockKinds = (Array.isArray(spec.blocks) ? spec.blocks : []).map((b: unknown) => toText(asRecord(b).kind));
          const resolved = resolveDesign([{ from: 'artifact', profile: profile ?? 'custom', overrides: d.overrides as never }], { target: 'html', parts: [...blockKinds, ...(Array.isArray(spec.glance) && spec.glance.length ? ['glance'] : [])], text: `${toText(spec.title)} ${toText(spec.lead)}` });
          spec.style = resolved.style;
          if (d.overrides) spec.pageTokens = pageTokensFor(resolved);
          delete spec.design;
          designSummary = { profile: resolved.profile, design: describeDesign(resolved), ...(resolved.reason ? { designReason: resolved.reason } : {}), ...(resolved.warnings.length ? { designWarnings: resolved.warnings } : {}) };
        }
        if (spec.layout !== undefined && spec.layout !== 'page' && spec.layout !== 'dashboard') throw new Error('spec.layout must be page or dashboard.');
        if (spec.orientation !== undefined && spec.orientation !== 'landscape' && spec.orientation !== 'portrait') throw new Error('spec.orientation must be landscape or portrait.');
        if (spec.layout === 'dashboard') {
          // A dashboard that holds everything shows nothing: cap it and send the rest to folded detail.
          const figures = (Array.isArray(spec.blocks) ? spec.blocks : []).reduce((n: number, b: unknown) => {
            const block = asRecord(b);
            return n + (block.kind === 'figure' ? 1 : block.kind === 'row' && Array.isArray(block.blocks) ? block.blocks.filter((x: unknown) => asRecord(x).kind === 'figure').length : 0);
          }, 0);
          if (Array.isArray(spec.glance) && spec.glance.length > 5) throw new Error(`A dashboard shows at most 5 key numbers; this one has ${spec.glance.length}. Keep the ones that answer the person's question and put the rest in a folded section.`);
          if (figures > 6) throw new Error(`A dashboard shows at most 6 figures outside folded sections; this one has ${figures}. Keep the ones that answer the person's question and fold the rest.`);
        }
        // Render before writing so invalid specs never leave a partial report.
        // The renderer treats subtitle as trusted HTML (tool reports use markup there); agent text is escaped.
        if (typeof spec.subtitle === 'string') spec.subtitle = esc(spec.subtitle);
        delete spec.footnote;
        const html = renderReportPage({ ...spec, generatedAt: new Date() } as unknown as ReportSpec);
        const outputDir = resolveWorkspacePath(stringField(args, 'outputDir'), { allowMissing: true });
        // Check the nearest existing ancestor before creating directories:
        // a missing child beneath an out-of-vault symlink is still outside.
        let ancestor = outputDir;
        for (;;) {
          try {
            // Same realpath as realWorkspaceRoot(): the native one expands Windows 8.3 short names
            // (a folder spelled with ~1), and the vault root would then never contain the folder.
            const realAncestor = realpathSync(ancestor);
            if (!isInside(realWorkspaceRoot(), realAncestor)) throw new Error('The output folder is a link outside this vault.');
            break;
          } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== 'ENOENT' || ancestor === path.dirname(ancestor)) throw err;
            ancestor = path.dirname(ancestor);
          }
        }
        await fs.mkdir(outputDir, { recursive: true });
        const realOutputDir = resolveWorkspacePath(path.relative(workspaceRoot, outputDir));
        const folder = await fs.mkdtemp(path.join(realOutputDir, 'report-'));
        const report = path.join(folder, 'report.html');
        await fs.writeFile(report, html, { encoding: 'utf8', flag: 'wx' });
        return jsonResult({ ok: true, report: path.relative(workspaceRoot, report), savedFiles: [path.relative(workspaceRoot, report)], ...(designSummary ?? {}) }, false);
      } catch (err) {
        return jsonResult(problem('invalid_report', 'file', (err as Error).message, 'Correct the indicated ReportSpec field and retry make_report with the existing review findings. Do not rerun the review or replace it with a generic tests report. Use an output folder inside this vault.'), true);
      }
    }



    case 'web_search': {
      const r = await webSearchTool(args);
      const results = Array.isArray(r.payload.results) ? (r.payload.results as { url?: unknown }[]).map((x) => x.url).filter((u): u is string => typeof u === 'string') : [];
      notePages(results);
      return jsonResult(r.payload, r.isError === true);
    }
    case 'web_fetch':
    case 'browser_read': {
      const r = name === 'web_fetch' ? await webFetchTool(args) : await browserReadTool(args);
      if (r.page) notePages([r.page.url, r.page.final_url], r.page);
      return jsonResult(r.payload, r.isError === true);
    }
    case 'scholar_search': { const r = await scholarSearchTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'scholar_lookup': { const r = await scholarLookupTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'legal_search': { const r = await legalSearchTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'web_archive': { const r = await webArchiveTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'paper_download': {
      const r = await paperDownloadTool(args, { readOnly: isReadOnly(), resolveWorkspacePath, workspaceRoot: realWorkspaceRoot(), refuseWrite: (target) => writeRefusal(target, protectedPaths()) });
      return jsonResult(r.payload, r.isError === true);
    }
    case 'mail_accounts': { const r = await mailAccountsTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'mail_search': { const r = await mailSearchTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'mail_read': { const r = await mailReadTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'outlook_search': { const r = await outlookSearchTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'outlook_read': { const r = await outlookReadTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'outlook_calendar': { const r = await outlookCalendarTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'onedrive_search': { const r = await onedriveSearchTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'm365_search': { const r = await m365SearchTool(args); return jsonResult(r.payload, r.isError === true); }


    case 'teams_chats': { const r = await teamsChatsTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'teams_channels': { const r = await teamsChannelsTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'teams_messages': { const r = await teamsMessagesTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'onenote_pages': { const r = await onenotePagesTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'onenote_read': { const r = await onenoteReadTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'tasks_list': { const r = await tasksListTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'meeting_transcript': { const r = await meetingTranscriptTool(args); return jsonResult(r.payload, r.isError === true); }
    case 'onedrive_save': {
      const r = await onedriveSaveTool(args, { readOnly: isReadOnly(), resolveWorkspacePath, workspaceRoot: realWorkspaceRoot(), refuseWrite: (target: string) => writeRefusal(target, protectedPaths()) });
      return jsonResult(r.payload, r.isError === true);
    }
    case 'generate_image': {
      const reply = await generateImageTool(args, { workspaceRoot: realWorkspaceRoot(), readOnly: isReadOnly(), resolveWorkspacePath, refuseWrite: (target: string) => writeRefusal(target, protectedPaths()) });
      return jsonResult(reply.payload, reply.isError);
    }
    case 'transcribe_audio': {
      const reply = await transcribeAudioTool(args, { workspaceRoot: realWorkspaceRoot(), readOnly: isReadOnly(), resolveWorkspacePath, resolveSourcePath: resolveInputPath, refuseWrite: (target) => writeRefusal(target, protectedPaths()) });
      return jsonResult(reply.payload, reply.isError);
    }

    case 'run_python': {
      if (!PYTHON_TOOLS_AVAILABLE) return jsonResult(problem('no_python', 'setup', 'The analysis runtime (Python) is not set up for this session.', 'Say so, and offer: npm run setup:analysis-python, or an analysis-runtime.yaml (docs/ANALYSIS_RUNTIME.md).'), true);
      const inputFiles = arrayField(args, 'inputFiles').map((p) => resolveInputPath(p));
      const outputDir = resolveWorkspacePath(stringField(args, 'outputDir'), { allowMissing: true });
      const script = stringField(args, 'script');
      const timeoutSeconds = typeof args.timeoutSeconds === 'number' ? Math.min(Math.max(args.timeoutSeconds, 5), 3600) : undefined;
      const databases = Array.isArray(args.databases) ? arrayField(args, 'databases').map((p) => resolveWorkspacePath(p, { allowMissing: true })) : [];
      if (databases.length && isReadOnly()) {
        return jsonResult(problem('read_only', 'setup', 'Changing a database writes to the vault and is unavailable in Read Only mode.', 'Use query_database to read it, or switch to a mode that allows vault edits.'), true);
      }
      try {
        const result = await runAnalysis(inputFiles, script, outputDir, {
          ...(timeoutSeconds ? { timeoutMs: timeoutSeconds * 1000 } : {}),
          ...(databases.length ? { databases, workspaceRoot: realWorkspaceRoot() } : {}),
          refuseWrite: (target) => privatePathRefusal(target, privatePaths()) ?? writeRefusal(target, protectedPaths()),
        });
        return textResult({ ok: result.exitCode === 0, ...publicAnalysisResult(result) }, result.exitCode !== 0);
      } catch (err) {
        return jsonResult(runFailure(err, inputFiles), true);
      }
    }
    case 'run_r': {
      if (!R_TOOLS_AVAILABLE) return jsonResult(problem('no_r', 'setup', 'R analysis is not set up for this session.', 'Build the R bundle with npm run setup:analysis-r, then restart Marginalia.'), true);
      if (isReadOnly()) return jsonResult(problem('read_only', 'setup', 'Running R can create files and is unavailable in Read Only mode.', 'Switch to a mode that allows analysis writes.'), true);
      const inputFiles = arrayField(args, 'inputFiles').map((p) => resolveInputPath(p));
      const outputDir = resolveWorkspacePath(stringField(args, 'outputDir'), { allowMissing: true });
      const script = stringField(args, 'script');
      const timeoutSeconds = typeof args.timeoutSeconds === 'number' ? Math.min(Math.max(args.timeoutSeconds, 5), 3600) : undefined;
      try {
        const result = await runRAnalysis(inputFiles, script, outputDir, {
          ...(timeoutSeconds ? { timeoutMs: timeoutSeconds * 1000 } : {}),
          refuseWrite: (target) => privatePathRefusal(target, privatePaths()) ?? writeRefusal(target, protectedPaths()),
        });
        return textResult({ ok: result.exitCode === 0, ...publicAnalysisResult(result) }, result.exitCode !== 0);
      } catch (err) {
        return jsonResult(runFailure(err, inputFiles), true);
      }
    }
    case 'check_sources': {
      try {
        if (!Array.isArray(args.items)) throw new Error('items must be an array of claims.');
        const items = (args.items as unknown[]).slice(0, 200).map((value, i) => parseSourceItem(value, `item-${i + 1}`));
        const results = await checkSourceItems(items);
        const failed = results.filter((r) => !r.ok);
        return jsonResult({
          ok: failed.length === 0,
          summary: failed.length ? `${failed.length} of ${results.length} claims need fixing before delivery.` : `Basis recorded for ${results.length} claims; source checks do not verify claim support or reasoning.`,
          results,
          whatToDo: failed.length ? 'For each result with ok false: quote the source exactly, cite a file you opened or an address a tool opened, present it as inference, model knowledge or an assumption, or remove it. Then check again.' : 'Show each claim with its label.',
        }, false);
      } catch (err) {
        return jsonResult(problem('invalid_items', 'marginalia', (err as Error).message, 'Pass items: [{id, basis, claim, source, quote}].'), true);
      }
    }
    case 'chart_patterns': {
      const wanted = typeof args.pattern === 'string' ? args.pattern.trim().toLowerCase() : '';
      const patterns = wanted ? SWD_PATTERNS.filter((p) => p.id === wanted || p.title.toLowerCase() === wanted || p.title.toLowerCase().includes(wanted)) : SWD_PATTERNS;
      if (wanted && !patterns.length) return jsonResult(problem('unknown_pattern', 'marginalia', `No gallery pattern matches "${toText(args.pattern)}".`, `Use one of: ${SWD_PATTERNS.map((p) => p.id).join(', ')}.`), true);
      return jsonResult({ ok: true, houseRules: REPORT_HOUSE_RULES, gallery: 'Open the visual gallery (Marginalia command) shows every pattern drawn.', patterns }, false);
    }
    case 'update_my_list': {
      if (isReadOnly()) return jsonResult(problem('read_only', 'setup', 'Changing their list writes to the vault and is unavailable in Read Only mode.', 'Say nothing changed; they can press the button on the page, or switch modes.'), true);
      try {
        return jsonResult({ ok: true, ...(await updateMyList(path.join(realWorkspaceRoot(), OBLIGATIONS_FILE), args as never)) }, false);
      } catch (err) {
        return jsonResult({ ok: false, nothing_changed: true, reason: (err as Error).message }, true);
      }
    }
    case 'about_me_read':
    case 'about_me_save':
    case 'about_me_forget': {
      const file = path.join(realWorkspaceRoot(), ABOUT_ME_FILE);
      try {
        if (name === 'about_me_read') return jsonResult({ ok: true, learning: learningOff() ? 'off' : 'on', facts: await aboutMeRead(file, typeof args.category === 'string' ? args.category : undefined) }, false);
        // Forgetting is always allowed, even in Read Only mode: it is the person's own request about their data.
        if (name === 'about_me_forget') return jsonResult({ ok: true, ...(await aboutMeForget(file, args.key)) }, false);
        if (learningOff()) return jsonResult(problem('learning_off', 'setup', 'Learning is turned off (Settings → How I work), so nothing new is saved about them.', 'Carry on without saving; do not ask them to turn it on.'), true);
        if (isReadOnly()) return jsonResult(problem('read_only', 'setup', 'Saving what was learned writes to the vault and is unavailable in Read Only mode.', 'Carry on without saving.'), true);
        return jsonResult({ ok: true, ...(await aboutMeSave(file, args as never)) }, false);
      } catch (err) {
        return jsonResult(problem('about_me_refused', 'marginalia', (err as Error).message, 'Fix the request and try again; about_me_read shows what is saved.'), true);
      }
    }
    case 'forum_read':
    case 'forum_post':
    case 'forum_check_source':
    case 'forum_update':
    case 'forum_verify':
    case 'forum_view': {
      const file = path.join(realWorkspaceRoot(), FORUM_FILE);
      if (!['forum_read', 'forum_verify', 'forum_view'].includes(name) && isReadOnly()) {
        return jsonResult(problem('read_only', 'setup', 'Posting to the agent forum writes to the vault and is unavailable in Read Only mode.', 'Use forum_read, or switch to a mode that allows vault edits.'), true);
      }
      try {
        const result =
          name === 'forum_read' ? (typeof args.lineage === 'string' ? ((await forumLineage(file, args.lineage)) ?? { note: 'No post has that id.' })
            : args.research ? (typeof args.topic === 'string' && args.topic.trim() ? await forumResearchStatus(file, args.topic) : { note: 'research needs topic: the job\'s topic.' })
            : args.sourceStatus ? await forumSourceStatus(file, typeof args.topic === 'string' ? args.topic : undefined) : await forumRead(file, args)) :
          name === 'forum_post' ? await forumPost(file, withProvenance(args) as never) :
          name === 'forum_check_source' ? await forumCheckSource(file, withProvenance(args) as never, realWorkspaceRoot()) :
          name === 'forum_update' ? await forumUpdate(file, withProvenance(args) as never) :
          name === 'forum_verify' ? await forumVerify(file) :
          await forumView(args);
        return jsonResult({ ok: true, ...result }, false);
      } catch (err) {
        return jsonResult(problem('forum_refused', 'marginalia', (err as Error).message, 'Fix the request and try again; forum_read shows topics, posts and open items.'), true);
      }
    }
    case 'query_database': {
      const database = resolveInputPath(stringField(args, 'database'));
      const query = typeof args.sql === 'string' ? args.sql : undefined;
      const params = Array.isArray(args.params) ? (args.params as (string | number | null)[]) : [];
      const limit = typeof args.limit === 'number' ? args.limit : DEFAULT_QUERY_ROW_LIMIT;
      try {
        return jsonResult({ ok: true, database: stringField(args, 'database'), ...(await queryDatabase(database, query, params, limit)) }, false);
      } catch (err) {
        return jsonResult(problem('query_failed', 'file', (err as Error).message, 'Call query_database without sql to see the tables and columns, then fix the query.'), true);
      }
    }
    default: {
      if (!isFileToolName(name)) throw new Error(`Unknown tool: ${name}`);
      // Path problems come back as the same structured result as file
      // problems, so the agent can explain them instead of reporting a crash.
      let inputFile: string;
      let outputDir: string | undefined;
      try {
        inputFile = resolveInputPath(stringField(args, 'inputFile'));
        if (typeof args.outputDir === 'string' && args.outputDir) outputDir = resolveWorkspacePath(args.outputDir, { allowMissing: true });
      } catch (err) {
        return jsonResult(
          problem(
            'bad_path',
            'file',
            (err as Error).message,
            readsAnywhere() ? 'Save results to a folder inside this vault.' : 'For a file outside the vault, read it once with your read tool so the person can allow the folder, then call this tool again; or ask the person to attach the file. Results are always saved inside the vault.',
          ),
          true,
        );
      }
      const { inputFile: _input, outputDir: _output, ...toolArgs } = args;
      const result = await runFileTool(name, inputFile, { outputDir, args: toolArgs, readOnly: isReadOnly(), askFirst: isAskFirst() });
      const payload = result.ok
        ? {
            ...result.payload,
            ...(result.reportPath ? { report: path.relative(workspaceRoot, result.reportPath) } : {}),
            ...(result.outputFiles.length ? { savedFiles: result.outputFiles.map((f) => path.relative(workspaceRoot, f)) } : {}),
          }
        : result.payload;
      return jsonResult(payload, !result.ok);
    }
  }
}

/**
 * Every file tool's name, description and parameters. Descriptions say when
 * to use the tool, because that's what decides whether the agent reaches
 * for it instead of guessing from a rendering or plain text.
 */
const OUTPUT_DIR_REQUIRED = {
  type: 'string',
  description: 'Vault-relative folder to save into. Results go in a new "<file name>-<kind>" subfolder with a report.html page; a re-run never overwrites an earlier one.',
};
const OUTPUT_DIR_OPTIONAL = {
  type: 'string',
  description:
    'Optional vault-relative folder, such as "Reports". It must be inside the vault: system temp folders are refused. When given, a report.html page (and any data files) is saved in a new "<file name>-<kind>" subfolder there — pass it whenever the user would benefit from seeing the result, then point them to the report.',
};
const INPUT = (what: string) => ({ type: 'string', description: `Path to the ${what} (${INPUT_WHERE}).` });
const PAGES = { type: 'string', description: 'Pages to use, such as "1-3,7". Default: all (the page tools cap how many per call and say so).' };

const FILE_TOOLS: { name: string; description: string; properties: Record<string, unknown>; required: string[] }[] = [
  {
    name: 'describe_data',
    description:
      'Describe a spreadsheet or data file (.xlsx/.xls/.xlsb/.csv/.tsv) in plain terms: each column\'s type (number, money, percentage, date, yes/no, category, code, identifier, text), ' +
      'mean, median, mode, spread, range and outliers for numbers; most common values for categories; date ranges; missing values and how they are marked; ' +
      'and a prioritised list of things to check (title rows skipped, totals rows left out, numbers stored as text, values that don\'t fit a column, ambiguous dates, ' +
      'labels spelled two ways, duplicate rows, spreadsheet errors). Rows are numbered as in the original file. With outputDir it also saves an animated report page ' +
      '(distribution charts, missing values, scatter plot matrix) and summary.xlsx. Use this first whenever someone shares data or asks what is in it.',
    properties: {
      inputFile: INPUT('spreadsheet or data file'),
      sheet: { type: 'string', description: 'Sheet name or 1-based number (default: the first sheet with data).' },
      headerRow: { type: 'integer', minimum: 1, description: 'Row number holding the column names, if the automatic choice is wrong.' },
      outputDir: OUTPUT_DIR_OPTIONAL,
    },
    required: ['inputFile'],
  },
  {
    name: 'docx_revisions',
    description:
      'List the tracked changes and comment threads in a Word file (.docx), read from the file itself rather than its rendered page. ' +
      'Each change has author, date, type (insertion, deletion, replacement, move, formatting, row/cell), location (part, paragraph number, nearest heading, table cell), ' +
      'oldText and newText, plus the paragraph with [-deleted-] and {+inserted+} marks. Each comment has author, date, text, the text it is attached to, ' +
      'reply threading and status (open, answered, resolved). With outputDir it saves a report page with changes per person, a filterable change list and comment threads. ' +
      'Use this whenever someone asks who changed what, what is still pending, or which comments are unanswered.',
    properties: {
      inputFile: INPUT('.docx file'),
      maxRows: { type: 'integer', minimum: 1, maximum: 5000, description: 'Most changes and comments to return (default 500). Counts always cover the whole file.' },
      outputDir: OUTPUT_DIR_OPTIONAL,
    },
    required: ['inputFile'],
  },
  {
    name: 'extract_images',
    description:
      'Save every image in a Word, PowerPoint or Excel file to a vault folder with images.csv and a contact-sheet report page. For each image: where it appears ' +
      '(paragraph and heading, slide number, or sheet and cell), alt text or that it has none, decorative flag, displayed size, pixel size, format, ' +
      'fingerprint, and photo metadata (camera, date taken, GPS location). Also reports duplicates, image files nothing displays, and linked images. ' +
      'Use for accessibility checks (missing alt text), checking what a document reveals before it is shared, and before describing images with a vision model.',
    properties: { inputFile: INPUT('.docx, .pptx or .xlsx file'), outputDir: OUTPUT_DIR_REQUIRED },
    required: ['inputFile', 'outputDir'],
  },
  {
    name: 'chart_data',
    description:
      'Return the numbers behind every chart in a Word, PowerPoint or Excel file: title, chart type, axis titles, and per series its name, categories, values and number format, ' +
      'plus where the chart appears. Compares the values the chart displays with the source cells and lists every point that differs (a chart not refreshed after its data changed). ' +
      'With outputDir it saves a report page that redraws each chart with out-of-date points marked. Use this instead of estimating values from a picture of a chart.',
    properties: { inputFile: INPUT('.docx, .pptx or .xlsx file'), outputDir: OUTPUT_DIR_OPTIONAL },
    required: ['inputFile'],
  },
  {
    name: 'pdf_tables',
    description:
      'Find the tables in a PDF and save each as a CSV, all of them in tables.xlsx, plus a report page previewing every table with its page and a confidence rating. ' +
      'Reports scanned (image-only) pages, which have no text to extract. strategy "lines" (default) finds tables with ruled cells; "text" also finds borderless tables but can mistake columns of text for tables.',
    properties: {
      inputFile: INPUT('PDF'),
      outputDir: OUTPUT_DIR_REQUIRED,
      pages: PAGES,
      strategy: { type: 'string', enum: ['lines', 'text'], description: 'How to find tables (default "lines").' },
    },
    required: ['inputFile', 'outputDir'],
  },
  {
    name: 'pdf_pages',
    description:
      'Save PDF pages as PNG images with a thumbnail report page. Use to read scanned pages, charts, diagrams and layout with a vision model, or to show the user specific pages. ' +
      'Says which pages have no text layer (scans). Saves up to 30 pages by default and 100 per call.',
    properties: {
      inputFile: INPUT('PDF'),
      outputDir: OUTPUT_DIR_REQUIRED,
      pages: PAGES,
      dpi: { type: 'integer', minimum: 50, maximum: 300, description: 'Image resolution in dots per inch (default 110; use 200+ for small print).' },
    },
    required: ['inputFile', 'outputDir'],
  },
  {
    name: 'pdf_review',
    description:
      'List the comments and markup in a PDF (notes, highlights with the text they cover, strikethroughs, drawings) with author, date and page, plus what the file says about itself ' +
      '(title, author, the program that made it, dates), which pages are scanned, and its links. With outputDir it saves a report page. ' +
      'Use whenever someone asks who commented on a PDF or what a reviewer marked.',
    properties: {
      inputFile: INPUT('PDF'),
      maxRows: { type: 'integer', minimum: 1, maximum: 5000, description: 'Most comments to return (default 500).' },
      outputDir: OUTPUT_DIR_OPTIONAL,
    },
    required: ['inputFile'],
  },
  {
    name: 'html_page',
    description:
      'Read a saved web page (.html/.htm, or a single-file .mhtml save): title, site, author, publication and update dates, original address and when it was saved — everything needed to cite it — ' +
      'plus its headings, main text without menus or footers, links and tables. With outputDir it saves a reading-view report page, text.md and tables.xlsx. ' +
      'Use whenever someone shares a saved web page or needs to cite or quote one.',
    properties: { inputFile: INPUT('saved web page'), outputDir: OUTPUT_DIR_OPTIONAL },
    required: ['inputFile'],
  },
];


function publicAnalysisResult(result: AnalysisResult): AnalysisResult {
  return result;
}

function textResult(
  payload: { ok: boolean; profile?: TableProfile; runtime?: AnalysisRuntimeInfo } | ({ ok: boolean } & AnalysisResult),
  isError = false,
): { content: ToolContent[]; isError?: boolean } {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    ...(isError ? { isError: true } : {}),
  };
}

function jsonResult(payload: Record<string, unknown> | ToolProblem, isError: boolean): { content: ToolContent[]; isError?: boolean } {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Records addresses this server's own page tools opened or returned, and the
 * text a reader got, so check_sources can confirm them and check web quotes.
 * Done here rather than from the tool name, which each engine spells differently.
 */
function notePages(urls: string[], page?: Parameters<typeof savePageCopy>[1]): void {
  const file = current()?.seenUrlsFile ?? process.env[SEEN_URLS_ENV];
  if (!file) return;
  try {
    if (urls.length) addSeenUrls(file, urls);
    if (page) savePageCopy(file, page);
  } catch (error) { process.stderr.write(`[marginalia] could not record a page read: ${(error as Error).message}\n`); }
}

/** Proves cited sources are real, with the same reads the tools are allowed (agent/sourceCheck.ts). */
function checkSourceItems(items: SourceItem[]): Promise<SourceResult[]> {
  const docTools = path.join(path.dirname(process.argv[1] ?? ''), 'doc-tools.cjs');
  return checkSources(items, {
    resolve: resolveInputPath,
    readText: (file) => readSourceText(file, docTools),
    seenUrls: readSeenUrls(current()?.seenUrlsFile ?? process.env[SEEN_URLS_ENV]),
    pageCopy: (url) => readPageCopy(current()?.seenUrlsFile ?? process.env[SEEN_URLS_ENV], url),
  });
}

/**
 * A file a tool reads. Inside the vault; anywhere with Full Computer access;
 * or outside the vault where the person approved reading (readGrants.ts).
 * Grants are read fresh on every call, so an approval given after this
 * server started works now, and a removed one stops now.
 */
/** Marginalia's own folder, Obsidian's settings and the forum (protectedPaths.ts). This server runs from the plugin folder. */
let cachedProtected: ProtectedPaths | null = null;
function protectedPaths(): ProtectedPaths {
  const base = (cachedProtected ??= protectedPathsFor(workspaceRoot, process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : null));
  return { ...base, privatePaths: privatePaths() };
}
function refuseRead(target: string): string {
  refusePrivate(target);
  const reason = readRefusal(target, protectedPaths());
  if (reason) throw new Error(reason);
  return target;
}

function resolveInputPath(value: string): string {
  const resolved = path.resolve(workspaceRoot, value);
  refusePrivate(resolved);
  if (isInside(workspaceRoot, resolved)) return resolveWorkspacePath(value);
  if (readsAnywhere()) return refuseRead(resolved);
  const grants = currentGrants();
  // The person allowed exactly this home folder or drive on a card a moment ago (never saved as a standing approval).
  if (shortGrantCovers(resolved, grantFiles())) return resolved;
  if (grantCovers(grants, resolved)) {
    // A link inside an approved folder must not lead somewhere unapproved.
    let real: string;
    try { real = realpathSync(resolved); } catch { return resolved; } // Missing: the tool reports "not found".
    if (isInside(realWorkspaceRoot(), real) || grantCovers(grants, real)) return resolved;
    throw new Error(`${value} is a link to a location that hasn't been approved, so the analysis tools cannot use it.`);
  }
  throw new Error(
    `${value} is outside this vault and hasn't been approved for reading in this conversation. ` +
      'To get access, open a file there with your read tool, or list the folder with your list tool; the person is asked to allow it. Then call this tool again. ' +
      'Or ask the person to attach the file.',
  );
}

/** A file read_file may open: an attached file, or anything the other file tools may read except Obsidian's settings. */
function resolveReadableFile(value: string): string {
  if (!value.trim()) throw new Error('Give the path of the file to read.');
  const resolved = path.resolve(workspaceRoot, value);
  refusePrivate(resolved);
  const pluginDir = protectedPaths().pluginDir;
  if (pluginDir && isAttachment(resolved, path.join(pluginDir, 'agent-sessions'))) return resolved;
  const target = resolveInputPath(value);
  if (protectedPaths().configDirs.some((dir) => isInside(dir, target))) throw new Error("That file is in Obsidian's settings folder, which agents cannot read. Choose a file in the vault.");
  return target;
}

/** allowMissing marks a place a tool will write; anything else is a read. */
function resolveWorkspacePath(value: string, options: { allowMissing?: boolean } = {}): string {
  const resolved = path.resolve(workspaceRoot, value);
  refusePrivate(resolved);
  if (!isInside(workspaceRoot, resolved)) {
    throw new Error(`${value} is outside this vault, so the analysis tools cannot use it.`);
  }
  if (options.allowMissing && !isInside(realWorkspaceRoot(), realPathWithMissingTail(resolved))) {
    throw new Error(`${value} points outside this vault, so the analysis tools cannot save there.`);
  }
  const refusal = options.allowMissing ? writeRefusal(resolved, protectedPaths()) : readRefusal(resolved, protectedPaths());
  if (refusal) throw new Error(refusal);
  // A link inside the vault can point anywhere; check where it really leads
  // so the sandbox copy-in can't be used to read files outside the vault.
  if (!options.allowMissing) {
    let real: string;
    try {
      real = realpathSync(resolved);
    } catch {
      return resolved; // Missing: the tool reports "not found" in plain words.
    }
    if (!isInside(realWorkspaceRoot(), real)) {
      throw new Error(`${value} is a link to a location outside this vault, so the analysis tools cannot use it.`);
    }
  }
  return resolved;
}

let cachedRealRoot: string | null = null;
function realWorkspaceRoot(): string {
  if (cachedRealRoot === null) {
    try {
      cachedRealRoot = realpathSync(workspaceRoot);
    } catch {
      cachedRealRoot = workspaceRoot;
    }
  }
  return cachedRealRoot;
}

/** Structured explanation for a run_python failure that happened before the script ran. */
function runFailure(err: unknown, inputFiles: string[]): ToolProblem {
  if (err instanceof AnalysisSandboxUnavailableError) {
    return problem('sandbox_unavailable', 'setup', err.message, 'Ask whoever set up Marginalia to check the analysis runtime.');
  }
  const fsErr = err as NodeJS.ErrnoException;
  if (fsErr.code && fsErr.path) {
    const name = path.basename(fsErr.path);
    if (inputFiles.some((f) => path.basename(f) === name)) return fileSystemProblem(fsErr, name);
  }
  if (fsErr.code === 'ENOSPC') {
    return problem('disk_full', 'setup', 'The disk is full.', 'Free up disk space and try again.');
  }
  if (/No usable Python interpreter/.test(fsErr.message ?? '')) {
    return problem('python_unavailable', 'setup', fsErr.message, 'Set up the analysis Python (npm run setup:analysis-python, or an analysis-runtime.yaml).');
  }
  return problem('unexpected', 'marginalia', `run_python failed before the script ran: ${fsErr.message}`, 'Check the input file names (each must be unique) and try again.');
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object argument.');
  return value as Record<string, unknown>;
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(`Expected non-empty string field: ${key}`);
  return value;
}

function arrayField(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`Expected string array field: ${key}`);
  }
  return value as string[];
}

function sendResult(id: string | number, result: unknown): void {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id: string | number | null, code: number, message: string): void {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function send(message: unknown): void {
  const body = JSON.stringify(message);
  if (framing === 'newline') {
    process.stdout.write(`${body}\n`);
    return;
  }
  process.stdout.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
}

function writeLog(message: string): void {
  process.stderr.write(`[marginalia-analysis-mcp] ${message}\n`);
}
