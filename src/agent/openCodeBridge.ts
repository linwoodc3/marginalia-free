import { hostOpenCodeConfig } from './toolHost';
import { hostPlatformGuidance } from './hostCapabilities';
import { effectiveProviderApiType } from '../providerPresets';
import { SEEN_URLS_ENV, seenUrlsFile } from './sourceCheck';
import { contextWindowFor, openCodeLimit } from './contextWindow';
import { READ_GRANTS_ENV, vaultGrantFile } from './readGrants';
import { existsSync, writeFileSync } from 'fs';
import { obsidianAccentColor } from '../services/obsidianAccent';
import { agentTeamGuidance, agentRuntimeName, agentPrompt, agentToolPermissions, selectAgentServers, AGENT_NATIVE_TOOLS, type AgentTeam } from './team';
import { selectResearchServers } from '../research/team';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import type { AgentApiType, OperatingMode, ProviderConfig } from '../types';
import type { PermissionProfile } from './types';
import { scratchMkdtemp } from './vaultTemp';
import { buildOpenCodeDenyGlobs, openCodeShellGuardSource } from './destructiveGuard';
import { openCodeKeepOriginalsSource } from './keepOriginals';
import { openCodeOrganizeSource } from './organizeFiles';
import { protectedPathsFor } from './protectedPaths';
import { openCodeProtectedFilesSource } from './protectedFilesPlugin';
import { analysisNodeExecutable, describeDeterministicAnalysis, localAnalysisPythonPath, readAnalysisRuntimeManifest } from './analysisRuntimeDescriptor';

/**
 * OpenCode aborts a model request after 5 minutes by default. A model on this computer's CPU
 * (Ollama, LM Studio) can need longer to read a large first prompt, so give local addresses 30 minutes.
 */
export function isLocalBaseURL(baseURL: string | undefined): boolean {
  return !!baseURL && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(baseURL);
}

function localTimeout(baseURL: string | undefined): { timeout?: number } {
  return isLocalBaseURL(baseURL) ? { timeout: 1_800_000 } : {};
}

/** Env var name OpenCode's config resolves via `{env:VAR}` — never written into the config JSON as a literal. */
export function envVarNameFor(providerId: string): string {
  const safe = providerId.replace(/[^A-Za-z0-9_]/g, '_').toUpperCase();
  return `MARGINALIA_OC_KEY_${safe}`;
}

/**
 * Which Vercel AI SDK provider package OpenCode should load for a given
 * Marginalia provider. Confirmed against OpenCode's real published config
 * schema (https://opencode.ai/config.json) that `options: {baseURL, apiKey}`
 * is a SHARED shape across provider packages, not `@ai-sdk/openai-compatible`
 * specific — so reusing the same options object for the native packages
 * below is safe, not a guess about openai-compatible-only fields.
 */
function npmPackageFor(apiType: AgentApiType | undefined): string {
  switch (apiType) {
    case 'anthropic-messages':
      return '@ai-sdk/anthropic';
    case 'google-generative-ai':
      return '@ai-sdk/google';
    case 'openai-responses':
      return '@ai-sdk/openai';
    case 'openai-completions':
    default:
      return '@ai-sdk/openai-compatible';
  }
}

const GOOGLE_OPENAI_COMPAT = /^(https:\/\/generativelanguage\.googleapis\.com\/v1beta)\/openai\/?$/;

/**
 * Gemini through Google's OpenAI-compatible endpoint fails every model call
 * that follows a tool call with a 400 Bad Request (verified live: same model,
 * key and prompt succeed through the native endpoint and fail through the
 * compat one). Gemini 3 models require their function-call "thought
 * signatures" echoed back, and the openai-compatible SDK drops them. So a
 * Google compat base URL is routed to the native @ai-sdk/google package.
 */
export function resolveProviderTransport(provider: ProviderConfig): { npm: string; baseURL: string } {
  const baseURL = provider.baseUrl.trim().replace(/\/+$/, '');
  const googleCompat = baseURL.match(GOOGLE_OPENAI_COMPAT);
  if (googleCompat) return { npm: '@ai-sdk/google', baseURL: googleCompat[1] };
  return { npm: npmPackageFor(effectiveProviderApiType(provider)), baseURL };
}

function modelMetadataForConfig(modelId: string, context?: number): Record<string, unknown> {
  return {
    name: modelId,
    // A known window lets OpenCode compact before the conversation overflows (contextWindow.ts).
    ...(context ? { limit: openCodeLimit(context) } : {}),
    tool_call: true,
    attachment: true,
    modalities: { input: ['text', 'image', 'pdf'], output: ['text'] },
  };
}

/**
 * Builds the OPENCODE_CONFIG_CONTENT payload (confirmed real env var —
 * docs.opencode.ai/config: "Inline config (OPENCODE_CONFIG_CONTENT env
 * var) - runtime overrides") that registers ONE Marginalia provider and
 * sets the permission profile for the spawned run. The API key is never
 * written into this JSON as a literal — `{env:VAR}` (confirmed real
 * interpolation syntax) defers resolution to the child process's own env,
 * which Marginalia sets separately from the config string.
 */
export function buildOpenCodeConfig(
  provider: ProviderConfig,
  model: string,
  profile: PermissionProfile,
  instructionsText: string | undefined,
  vaultPath: string,
  vaultOnlyTemp: boolean,
  analysisMcpServerPath?: string,
  externalMcpServers: Record<string, Record<string, unknown>> = {},
  openCodePlugins: string[] = [],
  skillPaths: string[] = [],
  skillAccess?: OpenCodeSkillAccess,
  researchPolicy?: { python: boolean; privateRoots?: string[]; tools?: string[] },
  keepOriginals = true,
  organizeFiles = true,
  agentTeam?: AgentTeam,
  /** This conversation's own read-grants file (readGrants.ts); the vault-wide one is always included. */
  conversationGrantFile?: string,
  /** On-demand topic guides, served by the tool server's load_guide. */
  guides: { name: string; when: string; text: string }[] = [],
  toolPermissions?: Record<string, unknown>,
  stepLimit?: number,
  privatePaths: string[] = [],
  connectedReadTools: Record<string, string[]> = {},
  operatingMode: OperatingMode = 'work',
): { configJson: string; envVarName: string; instructionsDir: string | null } {
  // A local connector runs as another process with filesystem access outside our file guards.
  if (privatePaths.length) externalMcpServers = Object.fromEntries(Object.entries(externalMcpServers).filter(([, source]) => source.type !== 'local'));
  instructionsText = hostPlatformGuidance() + '\n' + (instructionsText ?? '');
  const envVarName = envVarNameFor(provider.id);
  const models: Record<string, Record<string, unknown>> = {};
  for (const id of provider.models) models[id] = modelMetadataForConfig(id, contextWindowFor(provider, id));

  const transport = resolveProviderTransport(provider);
  const config: Record<string, unknown> = {
    provider: {
      [provider.id]: {
        npm: transport.npm,
        name: provider.displayName || provider.id,
        options: {
          baseURL: transport.baseURL,
          apiKey: `{env:${envVarName}}`,
          ...localTimeout(transport.baseURL),
        },
        models,
      },
    },
    ...(Object.keys(externalMcpServers).length > 0 || analysisMcpServerPath
      ? {
          mcp: {
            // A model on this computer reads every tool definition at CPU speed, so it gets Marginalia's own tools only.
            ...(isLocalBaseURL(transport.baseURL) ? {} : externalMcpServers),
            ...(analysisMcpServerPath
              ? {
                  marginalia: {
                    type: 'local',
                    enabled: true,
                    command: [analysisNodeExecutable(path.dirname(analysisMcpServerPath)) ?? 'node', analysisMcpServerPath],
                    // OpenCode's default per-request MCP timeout is 5s, which
                    // cuts off nearly every real analysis. run_python allows
                    // up to 3600s (timeoutSeconds), plus margin.
                    timeout: 3_660_000,
                    environment: {
                      MARGINALIA_ANALYSIS_WORKSPACE: vaultPath,
                      MARGINALIA_PRIVATE_PATHS: JSON.stringify(privatePaths),
                      ...(obsidianAccentColor() ? { MARGINALIA_REPORT_ACCENT: obsidianAccentColor() } : {}),
                      ...(process.env.MARGINALIA_WORK_HABITS_FILE ? { MARGINALIA_WORK_HABITS_FILE: process.env.MARGINALIA_WORK_HABITS_FILE } : {}),
                      ...(process.env.MARGINALIA_TEAM_CONFIG ? { MARGINALIA_TEAM_CONFIG: process.env.MARGINALIA_TEAM_CONFIG } : {}),
                      // A file path only; the image key stays in that private file (imageGeneration.ts).
                      ...(process.env.MARGINALIA_IMAGE_CONFIG ? { MARGINALIA_IMAGE_CONFIG: process.env.MARGINALIA_IMAGE_CONFIG } : {}),
                      ...(process.env.MARGINALIA_TRANSCRIPTION_CONFIG ? { MARGINALIA_TRANSCRIPTION_CONFIG: process.env.MARGINALIA_TRANSCRIPTION_CONFIG } : {}),
                      // File paths only; app passwords and research keys stay in those private files (mailImap.ts, scholarlySearch.ts).
                      ...(process.env.MARGINALIA_MAIL_CONFIG ? { MARGINALIA_MAIL_CONFIG: process.env.MARGINALIA_MAIL_CONFIG } : {}),
                      ...(process.env.MARGINALIA_RESEARCH_KEYS ? { MARGINALIA_RESEARCH_KEYS: process.env.MARGINALIA_RESEARCH_KEYS } : {}),
                      // Web search service (a file path; the key stays in that private file) and the network settings (webTools.ts, network.ts).
                      ...(process.env.MARGINALIA_WEB_CONFIG ? { MARGINALIA_WEB_CONFIG: process.env.MARGINALIA_WEB_CONFIG } : {}),
                      ...(process.env.MARGINALIA_NETWORK ? { MARGINALIA_NETWORK: process.env.MARGINALIA_NETWORK } : {}),
                      // Which paid features the license turns on (license/gate.ts).
                      ...(process.env.MARGINALIA_LICENSE_FEATURES !== undefined ? { MARGINALIA_LICENSE_FEATURES: process.env.MARGINALIA_LICENSE_FEATURES } : {}),
                      ...(process.env.MARGINALIA_SHARED_CONFIG ? { MARGINALIA_SHARED_CONFIG: process.env.MARGINALIA_SHARED_CONFIG } : {}),
                      ...(profile === 'readOnly' ? { MARGINALIA_ANALYSIS_READ_ONLY: '1' } : {}),
                      ...(profile === 'askFirst' ? { MARGINALIA_ANALYSIS_ASK_FIRST: '1' } : {}),
                      ...(profile === 'fullComputer' ? { MARGINALIA_ANALYSIS_READ_ANYWHERE: '1' } : {}),
                      // Web addresses tools opened or returned in this conversation (sourceCheck.ts).
                      // Which conversation posts to the forum, so the person can open that conversation's part of it.
                      // The model on forum posts is recorded from here, not from what the agent says.
                      MARGINALIA_MODEL: `${provider.id}/${model}`,
                      ...(conversationGrantFile ? { MARGINALIA_CONVERSATION_ID: path.basename(conversationGrantFile, '.json').replace(/^conversation-/, '') } : {}),
                      ...(conversationGrantFile ? { [SEEN_URLS_ENV]: seenUrlsFile(path.dirname(analysisMcpServerPath), path.basename(conversationGrantFile, '.json').replace(/^conversation-/, '')) } : {}),
                      // Approved outside folders, read by the server on every call (readGrants.ts).
                      // Not for isolated research runs, which must not read the person's private files.
                      ...(profile === 'askFirst' && !researchPolicy ? { [READ_GRANTS_ENV]: JSON.stringify([vaultGrantFile(path.dirname(analysisMcpServerPath)), conversationGrantFile].filter(Boolean)) } : {}),
                      ...localAnalysisPythonEnv(analysisMcpServerPath),
                      // Without Python the server still runs; it hides the Python-backed tools.
                      ...(describeDeterministicAnalysis(path.dirname(analysisMcpServerPath)).runtimeAvailable ? {} : { MARGINALIA_ANALYSIS_PYTHON: '0' }),
                      ...(process.env.MARGINALIA_LEARNING ? { MARGINALIA_LEARNING: process.env.MARGINALIA_LEARNING } : {}),
                      ...localAnalysisSandboxEnv(analysisMcpServerPath),
                      ...(process.env.MARGINALIA_BUNDLED_PYTHON_PATH
                        ? { MARGINALIA_BUNDLED_PYTHON_PATH: process.env.MARGINALIA_BUNDLED_PYTHON_PATH }
                        : {}),
                      ...(process.env.MARGINALIA_BUNDLED_PYTHON_READ_PATHS
                        ? { MARGINALIA_BUNDLED_PYTHON_READ_PATHS: process.env.MARGINALIA_BUNDLED_PYTHON_READ_PATHS }
                        : {}),
                      ...(process.env.MARGINALIA_ANALYSIS_PYTHON_PATH
                        ? { MARGINALIA_ANALYSIS_PYTHON_PATH: process.env.MARGINALIA_ANALYSIS_PYTHON_PATH }
                        : {}),
                      ...(process.env.MARGINALIA_ANALYSIS_PYTHON_READ_PATHS
                        ? { MARGINALIA_ANALYSIS_PYTHON_READ_PATHS: process.env.MARGINALIA_ANALYSIS_PYTHON_READ_PATHS }
                        : {}),
                      ...(process.env.MARGINALIA_ANALYSIS_R_PATH
                        ? { MARGINALIA_ANALYSIS_R_PATH: process.env.MARGINALIA_ANALYSIS_R_PATH }
                        : {}),
                    },
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(openCodePlugins.length > 0 ? { plugin: openCodePlugins } : {}),
    // OpenCode only finds skills in its own folders and ~/.claude/skills.
    // Skills from plugins and Settings folders are listed in the prompt, so
    // the model calls the skill tool with their names; without these paths
    // that call fails with "Skill not found".
    ...(skillPaths.length > 0 ? { skills: { paths: [...new Set(skillPaths)] } } : {}),
    permission: permissionConfigFor(profile, vaultPath, skillAccess),
    // OpenCode's grep, glob and skill tools run ripgrep and download it from
    // GitHub when it isn't installed (fails without internet). Marginalia's
    // tool server offers find_files, search_text and load_skill instead.
    tools: { ...RIPGREP_TOOLS_OFF, ...(isLocalBaseURL(transport.baseURL) ? LOCAL_MODEL_TOOLS_OFF : {}) },
    // Confirmed real field (opencode.ai/docs/config's "Small model" section):
    // used for lightweight background tasks (session title generation being
    // the one that actually matters here) — "by default, OpenCode tries to
    // use a cheaper model if one is available from your provider," i.e. it
    // AUTO-GUESSES one from whatever's in `provider.models` above when this
    // is left unset. Verified live that guess can go badly wrong: a
    // registered provider whose model catalog includes non-text entries
    // (Live-API/audio/video/image variants, not just chat models — routine
    // for a raw ListModels response) had OpenCode's auto-pick land on one of
    // those, which the API then rejected outright (400) on every single
    // title-generation attempt, crashing the whole `opencode run` process —
    // exit code 1, nothing on stderr, every retry, no matter how many times
    // auto-continue tried again, since retrying can't fix a config problem.
    // Pointing this at the SAME model already selected for the real
    // conversation is the fix: it's a model already confirmed working in
    // this exact session, so there is nothing left to auto-guess.
    small_model: `${provider.id}/${model}`,
  };

  if (agentTeam && !researchPolicy) {
    const keyOwners = new Map<string, string>();
    for (const p of [provider, ...agentTeam.agents.map(a => a.provider)]) {
      const env = envVarNameFor(p.id);
      if (keyOwners.has(env) && keyOwners.get(env) !== p.id) throw new Error('Agent providers have conflicting credential names. Rename one provider before running the team.');
      keyOwners.set(env, p.id);
    }
    const providers = config.provider as Record<string, unknown>;
    if (agentTeam.restrictConnectorTools) {
      const permission = config.permission as Record<string, unknown>;
      for (const name of Object.keys(externalMcpServers)) permission[`${name}_*`] = 'deny';
      for (const agent of agentTeam.agents) for (const tool of agent.tools.filter(t => !AGENT_NATIVE_TOOLS.includes(t) && !t.startsWith('marginalia_'))) permission[tool] = 'allow';
    }
    const agents: Record<string, unknown> = {};
    const taskRules: Record<string, string> = {};
    for (const agent of agentTeam.agents) {
      selectAgentServers(agent.tools, externalMcpServers);
      if (agent.tools.some(t => t.startsWith('marginalia_')) && !analysisMcpServerPath) throw new Error(`The analysis tools selected for ${agent.name} are unavailable in this session.`);
      const p = agent.provider;
      const transport = resolveProviderTransport(p);
      providers[p.id] = { npm: transport.npm, name: p.displayName || p.id, options: { baseURL: transport.baseURL, apiKey: `{env:${envVarNameFor(p.id)}}`, ...localTimeout(transport.baseURL) }, models: Object.fromEntries(p.models.map(id => [id, modelMetadataForConfig(id)])) };
      const permission = agentToolPermissions(agent, permissionConfigFor(profile, vaultPath, skillAccess));
      agents[agentRuntimeName(agent)] = {
        mode: 'subagent', description: `${agent.name}: ${agent.instructions}`,
        model: `${p.id}/${agent.model}`, steps: agent.steps,
        prompt: agentPrompt(agent, operatingMode),
        permission,
      };
      taskRules[agentRuntimeName(agent)] = agentTeam.decision === 'ask' ? 'ask' : 'allow';
    }
    config.agent = agents;
    (config.permission as Record<string, unknown>).task = { '*': 'allow', ...taskRules };
    instructionsText = (instructionsText ?? '') + agentTeamGuidance(agentTeam);
  }

  // Confirmed real field (https://opencode.ai/config.json $defs.Config.
  // instructions: string[], "Additional instruction files or patterns to
  // include") — same mechanism OpenCode uses for AGENTS.md/CLAUDE.md, just
  // pointed at a generated temp file instead of a file already in the repo.
  const instructionsDir = scratchMkdtemp(vaultPath, vaultOnlyTemp, 'marginalia-instructions-', os.tmpdir());
  const guardFile = path.join(instructionsDir, 'shell-guard.mjs');
  // Research works on throwaway snapshots in its own workspace; nothing there is an original.
  const keep = keepOriginals && !researchPolicy;
  writeFileSync(guardFile, openCodeShellGuardSource([vaultPath], keep), 'utf8');
  config.plugin = [...openCodePlugins, pathToFileURL(guardFile).href];
  if (keep) {
    const versionFile = path.join(instructionsDir, 'keep-originals.mjs');
    writeFileSync(versionFile, openCodeKeepOriginalsSource(vaultPath), 'utf8');
    config.plugin = [...(config.plugin as string[]), pathToFileURL(versionFile).href];
  }
  if (organizeFiles && !researchPolicy) {
    const organizeFile = path.join(instructionsDir, 'organize-files.mjs');
    writeFileSync(organizeFile, openCodeOrganizeSource(vaultPath), 'utf8');
    config.plugin = [...(config.plugin as string[]), pathToFileURL(organizeFile).href];
  }
  // Last, so it checks the path a keep-originals rewrite chose (protectedFilesPlugin.ts).
  const protectedFile = path.join(instructionsDir, 'protected-files.mjs');
  writeFileSync(protectedFile, openCodeProtectedFilesSource(protectedPathsFor(vaultPath, analysisMcpServerPath ? path.dirname(analysisMcpServerPath) : null), privatePaths, profile === 'vault' ? vaultPath : undefined), 'utf8');
  config.plugin = [...(config.plugin as string[]), pathToFileURL(protectedFile).href];
  // Skills that are on (for load_skill) and folders that stay unreadable (skills that are off).
  const analysisServer = (config.mcp as Record<string, { environment?: Record<string, string> }> | undefined)?.marginalia;
  if (analysisServer?.environment) {
    // Every marginalia_* call carries the session that made it, set by the host (never by the agent), so
    // the forum can tell agent sessions apart (workForum.ts independence).
    const tagger = path.join(instructionsDir, 'session-tag.mjs');
    writeFileSync(tagger, sessionTagPluginSource(SESSION_TAG), 'utf8');
    config.plugin = [...(config.plugin as string[]), pathToFileURL(tagger).href];
    analysisServer.environment.MARGINALIA_SESSION_TAGGED = '1';
  }
  if (analysisServer?.environment && !researchPolicy) {
    const skillsFile = path.join(instructionsDir, 'skills.json');
    writeFileSync(skillsFile, JSON.stringify({ skills: skillAccess?.skills ?? [], blockedDirs: skillAccess?.blockedSkillDirs ?? [] }), 'utf8');
    analysisServer.environment.MARGINALIA_SKILLS_FILE = skillsFile;
    if (guides.length) {
      const guidesFile = path.join(instructionsDir, 'guides.json');
      writeFileSync(guidesFile, JSON.stringify(guides), 'utf8');
      analysisServer.environment.MARGINALIA_GUIDES_FILE = guidesFile;
    }
  }
  if (instructionsText && instructionsText.trim()) {
    const file = path.join(instructionsDir, 'PROFICIENCY.md');
    writeFileSync(file, instructionsText, 'utf8');
    config.instructions = [file];
  }

  if (researchPolicy) {
    const analysis = (config.mcp as Record<string, { environment: Record<string, string> }> | undefined)?.marginalia;
    if (analysis) Object.assign(analysis.environment, { MARGINALIA_RESEARCH_ISOLATED: '1', MARGINALIA_RESEARCH_PRIVATE_ROOTS: JSON.stringify(researchPolicy.privateRoots ?? []), MARGINALIA_ANALYSIS_PYTHON_READ_PATHS: '', MARGINALIA_BUNDLED_PYTHON_READ_PATHS: '' });
    const permission: Record<string, string> = { '*': 'deny', external_directory: 'deny', read: 'deny', glob: 'deny', grep: 'deny', list: 'deny', skill: 'deny', task: 'deny', edit: 'deny', bash: 'deny', webfetch: 'deny', websearch: 'deny' };
    // All supplied servers are controlled by the research controller, never by source content.
    for (const name of ['register_external_source','get_research_state','retrieve_relevant_memory','search_forum','inspect_source','inspect_record','get_open_challenges','get_claim_history','get_research_changes','checkpoint_research','post_evidence','post_claim','propose_hypothesis','raise_challenge','respond_to_challenge','verify_response','revise_claim','record_discovery','propose_research_branch','submit_report','request_additional_context','reopen_challenge']) permission[`research_${name}`] = 'allow';
    for (const name of ['analysis_runtime_info','analyze_data','describe_data','chart_data','chart_patterns']) permission[`marginalia_${name}`] = 'allow';
    permission.marginalia_run_python = researchPolicy.python ? 'allow' : 'deny';
    permission.marginalia_run_r = researchPolicy.python ? 'allow' : 'deny';
    selectResearchServers(researchPolicy.tools ?? [], externalMcpServers);
    for (const tool of researchPolicy.tools ?? []) permission[tool] = 'allow';
    config.permission = permission;
  }
  if (toolPermissions) config.permission = toolPermissions;
  if (!researchPolicy && !toolPermissions && (profile === 'askFirst' || profile === 'readOnly' || profile === 'vault' || profile === 'fullComputer')) {
    const permissions = config.permission as Record<string, unknown>;
    for (const name of Object.keys(externalMcpServers)) permissions[`${name}_*`] = profile === 'readOnly' ? 'deny' : profile === 'fullComputer' ? 'allow' : 'ask';
    for (const [server, names] of Object.entries(connectedReadTools)) {
      if (!externalMcpServers[server]) continue;
      for (const name of names) permissions[`${server}_${name}`] = 'allow';
    }
  }
  if (privatePaths.length) {
    // OpenCode's native list has no result filter; marginalia_list_folder lists folders with hidden locations left out.
    (config.permission as Record<string, unknown>).bash = 'deny';
    (config.permission as Record<string, unknown>).list = 'deny';
  }
  if (stepLimit !== undefined) {
    config.agent = { ...(config.agent || {}), 'marginalia-specialist': { mode: 'primary', steps: stepLimit, permission: config.permission } };
    config.default_agent = 'marginalia-specialist';
  }
  return { configJson: JSON.stringify(config), envVarName, instructionsDir };
}

function localAnalysisSandboxEnv(serverPath: string): Record<string, string> {
  if (process.env.MARGINALIA_SRT_WIN_PATH) return { MARGINALIA_SRT_WIN_PATH: process.env.MARGINALIA_SRT_WIN_PATH };
  try {
    const manifest = readAnalysisRuntimeManifest(path.dirname(serverPath));
    return manifest?.srtWinPath ? { MARGINALIA_SRT_WIN_PATH: manifest.srtWinPath } : {};
  } catch { return {}; }
}

function localAnalysisPythonEnv(analysisMcpServerPath: string): Record<string, string> {
  if (process.env.MARGINALIA_BUNDLED_PYTHON_PATH || process.env.MARGINALIA_ANALYSIS_PYTHON_PATH) return {};
  const pluginDir = path.dirname(analysisMcpServerPath);

  // A hand-registered runtime (analysis-runtime.yaml in the plugin folder)
  // takes priority over the bundled .marginalia-python — same precedence
  // as describeDeterministicAnalysis, which is what decided whether to
  // register the MCP server at all. A manifest that fails to parse, or
  // whose executable is missing, falls through to the bundled path below
  // rather than breaking the whole config.
  try {
    const manifest = readAnalysisRuntimeManifest(pluginDir);
    if (manifest?.pythonExecutable && existsSync(manifest.pythonExecutable)) {
      return {
        MARGINALIA_ANALYSIS_PYTHON_PATH: manifest.pythonExecutable,
        ...(manifest.readPaths.length ? { MARGINALIA_ANALYSIS_PYTHON_READ_PATHS: manifest.readPaths.join(path.delimiter) } : {}),
      };
    }
  } catch {
    // Malformed manifest — already reported to the agent via
    // deterministicAnalysisGuidance's manifestError line; fall through here.
  }

  const pythonPath = localAnalysisPythonPath(pluginDir);
  return existsSync(pythonPath) ? { MARGINALIA_ANALYSIS_PYTHON_PATH: pythonPath } : {};
}

/**
 * Confirmed real permission schema (https://opencode.ai/config.json
 * $defs.PermissionConfig): per-capability "allow"|"ask"|"deny", including
 * `external_directory` — OpenCode enforces the vault boundary NATIVELY
 * (verified live: a real run attempting to read /Volumes with this key set
 * to "deny" was auto-rejected by OpenCode itself), unlike Pi, which needed
 * a hand-written path-guard extension because it has no built-in sandbox
 * at all.
 *
 * No `task` key here on purpose (the shared server adds one per level; see
 * sharedAgents), not an oversight — verified live with this
 * exact permission shape (both the readOnly and vault variants below,
 * OPENCODE_CONFIG_CONTENT set directly to what this function returns) that
 * subagent delegation completes normally with no hang and no approval
 * prompt. An unlisted permission does not default to "ask" here.
 */
export interface OpenCodeSkillAccess {
  /** Exact names of the skills turned on in Settings — the only ones OpenCode's skill tool may load. */
  allowedSkillNames: string[];
  /** Folders of skills that are off (and their real paths); OpenCode's read tool is denied inside them. */
  blockedSkillDirs: string[];
  /** The skills that are on, for Marginalia's load_skill tool. */
  skills?: Array<{ name: string; description: string; location: string }>;
}

/**
 * Tools a model on this computer does not get: every definition is read again on each turn at CPU speed.
 * It keeps the file, document and web tools (find_files, list_folder, search_text, read_file, doc_tool,
 * make_document, web_fetch) and load_guide. The person can still use the others with a remote model.
 */
const LOCAL_MODEL_TOOLS_OFF: Record<string, false> = Object.fromEntries([
  'task', 'todowrite',
  ...['schedule_draft', 'year_notes', 'make_movie', 'image_info', 'scholar_search', 'scholar_lookup', 'legal_search', 'web_archive',
    'paper_download', 'make_evidence_explorer', 'about_me_read', 'about_me_save', 'about_me_forget', 'update_my_list', 'check_capabilities',
    'analysis_runtime_info', 'analyze_data', 'run_python', 'run_r', 'query_database', 'check_sources', 'chart_patterns', 'forum_read',
    'forum_post', 'forum_check_source', 'forum_update', 'forum_view', 'forum_verify', 'work_habits', 'chat_day', 'team_journal',
    'make_report', 'describe_data', 'docx_revisions', 'extract_images', 'chart_data', 'pdf_tables', 'pdf_pages', 'pdf_review', 'html_page',
  ].map((name) => `marginalia_${name}`),
].map((name) => [name, false] as const));

/** OpenCode tools that need ripgrep. Always off; see buildOpenCodeConfig. */
export const RIPGREP_TOOLS_OFF = { grep: false, glob: false, skill: false } as const;

/** These formats are handled by Marginalia's bundled doc-tools.cjs. */
const NATIVE_FORMAT_SKILL_DENIES = {
  docx: 'deny',
  xlsx: 'deny',
  pptx: 'deny',
  pdf: 'deny',
  '*:docx': 'deny',
  '*:xlsx': 'deny',
  '*:pptx': 'deny',
  '*:pdf': 'deny',
} as const;

/**
 * With `access`, the skill tool is an allowlist: OpenCode also discovers
 * skills on its own (~/.claude/skills, ~/.agents/skills, its own folders,
 * built-ins), so a skill turned off in Settings is only really off if
 * everything not explicitly on is denied. Last matching rule wins, so `*`
 * goes first and the format denials last. The read map keeps a model from
 * opening an off skill's SKILL.md and following it by hand. Explicit `deny`
 * survives `--auto` (see shellPermissionMap).
 */
function skillPermissions(access: OpenCodeSkillAccess | undefined): { skill: Record<string, string>; read: string | Record<string, string> } {
  if (!access) return { skill: { '*': 'allow', ...NATIVE_FORMAT_SKILL_DENIES }, read: 'allow' };
  const skill: Record<string, string> = { '*': 'deny' };
  for (const name of access.allowedSkillNames) skill[name] = 'allow';
  Object.assign(skill, NATIVE_FORMAT_SKILL_DENIES);
  if (access.blockedSkillDirs.length === 0) return { skill, read: 'allow' };
  const read: Record<string, string> = { '*': 'allow' };
  for (const dir of access.blockedSkillDirs) read[`${dir.replace(/[\\/]+$/, '')}/*`] = 'deny';
  return { skill, read };
}

export function permissionConfigFor(profile: PermissionProfile, vaultPath: string, skillAccess?: OpenCodeSkillAccess): Record<string, unknown> {
  const { skill, read } = skillPermissions(skillAccess);
  const base = {
    read,
    // Replaced by Marginalia's own search (ripgrep-free); refused if anything still calls them.
    glob: 'deny',
    grep: 'deny',
    list: 'allow',
    marginalia_find_files: 'allow',
    marginalia_list_folder: 'allow',
    marginalia_search_text: 'allow',
    // Reads any allowed file (Word, PDF, Excel, PowerPoint, email, images) with no shell or Python, so Read Only can read too.
    marginalia_read_file: 'allow',
    marginalia_load_skill: 'allow',
    marginalia_load_guide: 'allow',
    marginalia_conversation_history: 'allow',
    // Read only: the person's own chats on one day, for the end-of-day job jar.
    marginalia_chat_day: 'allow',
    // Deny both ordinary and plugin-prefixed format names so OpenCode cannot
    // load a conflicting external workflow even when it discovers one itself.
    skill,
    marginalia_analysis_runtime_info: 'allow',
    marginalia_check_capabilities: 'allow',
    // Returns a review link only; the person saves any computer schedule in Marginalia.
    marginalia_schedule_draft: 'allow',
    marginalia_analyze_data: 'allow',
    // Reads an in-memory copy, so it cannot change the file in any mode.
    marginalia_query_database: 'allow',
    marginalia_forum_read: 'allow',
    marginalia_chart_patterns: 'allow',
    // Reads only; proves cited sources are real (sourceCheck.ts).
    marginalia_check_sources: 'allow',
    // Answer with data; in Read Only mode the server also skips their
    // optional report files (MARGINALIA_ANALYSIS_READ_ONLY below).
    marginalia_describe_data: 'allow',
    marginalia_docx_revisions: 'allow',
    marginalia_chart_data: 'allow',
    marginalia_pdf_review: 'allow',
    marginalia_html_page: 'allow',
    marginalia_image_info: 'allow',
    // Read only: a filtered copy of the forum, shown to the person, and a tamper check.
    marginalia_forum_view: 'allow',
    marginalia_forum_verify: 'allow',
    // Read only: shared folder states and version history.
    marginalia_shared_files: 'allow',
    // Public scholarly, legal and archive search: sends only the query, like web search (allowed in every mode).
    marginalia_scholar_search: 'allow',
    marginalia_scholar_lookup: 'allow',
    marginalia_legal_search: 'allow',
    marginalia_web_archive: 'allow',
    // Web search through the person's chosen service: sends only the query, like scholar_search.
    marginalia_web_search: 'allow',
    // Reading a page can carry text out in the address, so it follows native webfetch per profile below.
    marginalia_web_fetch: 'ask',
    // The person's own connected mailbox, read-only (EXAMINE and BODY.PEEK; nothing is marked read).
    marginalia_mail_accounts: 'allow',
    marginalia_mail_search: 'allow',
    marginalia_mail_read: 'allow',
    // The person's connected Microsoft account through Graph, read-only (Mail.Read, Calendars.Read, Files.Read.All).
    marginalia_outlook_search: 'allow',
    marginalia_outlook_read: 'allow',
    marginalia_outlook_calendar: 'allow',
    marginalia_onedrive_search: 'allow',
    // The rest of Microsoft 365, read-only (microsoft365.ts).
    marginalia_m365_search: 'allow',
    marginalia_teams_chats: 'allow',
    marginalia_teams_channels: 'allow',
    marginalia_teams_messages: 'allow',
    marginalia_onenote_pages: 'allow',
    marginalia_onenote_read: 'allow',
    marginalia_tasks_list: 'allow',
    marginalia_meeting_transcript: 'allow',
  } as const;
  if (profile === 'readOnly') {
    return {
      ...base,
      marginalia_run_python: 'deny',
      marginalia_run_r: 'deny',
      marginalia_make_report: 'deny',
      marginalia_make_document: 'deny',
      // Reads still work in Read Only: the tool itself refuses writes.
      marginalia_doc_tool: 'allow',
      marginalia_make_movie: 'deny',
      marginalia_generate_image: 'deny',
      // Sends a recording to an outside service; the tool itself refuses to save in Read Only.
      marginalia_transcribe_audio: 'ask',
      // Saves a PDF into the vault.
      marginalia_paper_download: 'deny',
      marginalia_onedrive_save: 'deny',
      // An Outlook draft (never sent) and a hold on the person's own calendar change their account.
      marginalia_outlook_draft: 'deny',
      marginalia_outlook_hold: 'deny',
      marginalia_make_evidence_explorer: 'deny',
      // These exist to save files into the vault, so they follow run_python's rule.
      marginalia_extract_images: 'deny',
      marginalia_pdf_tables: 'deny',
      marginalia_pdf_pages: 'deny',
      marginalia_forum_post: 'deny',
      marginalia_forum_check_source: 'deny',
      marginalia_forum_update: 'deny',
      // Changes the person's own list, only when they ask in chat (listFromChat.ts).
      marginalia_update_my_list: 'deny',
      edit: 'deny',
      bash: 'deny',
      external_directory: 'deny',
      webfetch: 'deny',
      marginalia_web_fetch: 'deny',
    };
  }
  if (profile === 'askFirst') {
    // Each of these pauses the turn until the person answers in the chat;
    // OpenCodeRuntime drives Ask First turns over the server API for this
    // reason (`opencode run` auto-rejects every "ask"). Explicit denies in
    // the shell map still win, so a drive wipe is never even offered.
    return {
      ...base,
      marginalia_run_python: 'ask',
      marginalia_run_r: 'ask',
      marginalia_make_report: 'ask',
      marginalia_make_document: 'ask',
      marginalia_doc_tool: 'ask',
      marginalia_make_movie: 'ask',
      // Calls an outside image service and saves a file.
      marginalia_generate_image: 'ask',
      // Sends a recording to the speech-to-text service and may save a note.
      marginalia_transcribe_audio: 'ask',
      // Downloads a PDF and saves it in the vault.
      marginalia_paper_download: 'ask',
      marginalia_onedrive_save: 'ask',
      marginalia_outlook_draft: 'ask',
      marginalia_outlook_hold: 'ask',
      marginalia_make_evidence_explorer: 'ask',
      marginalia_extract_images: 'ask',
      marginalia_pdf_tables: 'ask',
      marginalia_pdf_pages: 'ask',
      // Marginalia's own coordination log, not the person's files: agents
      // post and claim without a prompt each time.
      marginalia_forum_post: 'allow',
      marginalia_forum_check_source: 'allow',
      marginalia_forum_update: 'allow',
      marginalia_update_my_list: 'ask',
      edit: 'ask',
      bash: bashPermissionMap(vaultPath, 'ask'),
      external_directory: 'ask',
      webfetch: 'ask',
      marginalia_web_fetch: 'ask',
    };
  }
  return {
    ...base,
    marginalia_run_python: 'allow',
    marginalia_run_r: 'allow',
    marginalia_make_report: 'allow',
    marginalia_make_document: 'allow',
    marginalia_doc_tool: 'allow',
    marginalia_make_movie: 'allow',
    marginalia_generate_image: 'allow',
    marginalia_transcribe_audio: 'allow',
    marginalia_paper_download: 'allow',
    marginalia_onedrive_save: 'allow',
    // Outside the vault (the person's mailbox and calendar): asks unless Full Computer.
    marginalia_outlook_draft: profile === 'fullComputer' ? 'allow' : 'ask',
    marginalia_outlook_hold: profile === 'fullComputer' ? 'allow' : 'ask',
    marginalia_make_evidence_explorer: 'allow',
    marginalia_extract_images: 'allow',
    marginalia_pdf_tables: 'allow',
    marginalia_pdf_pages: 'allow',
    marginalia_forum_post: 'allow',
    marginalia_forum_check_source: 'allow',
    marginalia_forum_update: 'allow',
    marginalia_update_my_list: 'allow',
    edit: 'allow',
    bash: profile === 'vault' ? 'deny' : bashPermissionMap(vaultPath, 'allow'),
    external_directory: profile === 'fullComputer' ? 'allow' : 'deny',
    webfetch: profile === 'fullComputer' ? 'allow' : 'ask',
    marginalia_web_fetch: profile === 'fullComputer' ? 'allow' : 'ask',
  };
}

/**
 * Whole-drive-wipe/format commands and delete-or-move of the vault root are
 * denied here regardless of permission profile — including Full Computer,
 * whose own disclosure otherwise promises "no limits." OpenCode's own docs
 * confirm `shell` accepts a pattern map (`{"*": "allow", "rm -rf *": "ask",
 * ...}`, simple `*`/`?` wildcards, LAST MATCHING RULE WINS) rather than one
 * flat value for the whole tool — so put `"*"` first and the destructive
 * patterns after it. `deny` (not `ask`) is used deliberately: Marginalia
 * spawns `opencode run --format json` non-interactively (no TTY, no client
 * wired to answer a pending permission prompt), and OpenCode's own CLI
 * docs do not document what "ask" resolves to with no terminal attached —
 * only `allow`/`deny` are unambiguous, natively-enforced outcomes in that
 * mode. `fullComputer` additionally passes `--auto` (see openCodeRuntime.ts),
 * documented as "auto-approve permissions that are NOT explicitly denied" —
 * an explicit `deny` entry here survives that flag, it is not overridden by
 * it.
 */
function bashPermissionMap(vaultPath: string, fallback: 'allow' | 'ask' = 'allow'): Record<string, 'allow' | 'ask' | 'deny'> {
  const map: Record<string, 'allow' | 'ask' | 'deny'> = { '*': fallback };
  for (const glob of buildOpenCodeDenyGlobs([vaultPath])) map[glob] = 'deny';
  // Marginalia's document pipeline is entirely bundled JavaScript. These
  // denials are independent of skill routing, so stale sessions or an
  // incorrectly authored external skill still cannot launch an office
  // converter behind the user's back. Explicit OS "Open with default app"
  // uses Electron shell.openPath and does not pass through this shell map.
  for (const glob of [
    '*soffice*', '*SOFFICE*',
    '*libreoffice*', '*LibreOffice*', '*LIBREOFFICE*',
    '*openoffice*', '*OpenOffice*', '*OPENOFFICE*',
    '*unoconv*', '*UNOCONV*',
  ]) map[glob] = 'deny';
  return map;
}

/** The access levels a shared server offers, one OpenCode agent each; a message picks its agent. */
export const SHARED_PROFILES: PermissionProfile[] = ['readOnly', 'askFirst', 'vault', 'fullComputer'];
export const sharedAgentName = (profile: PermissionProfile) => `marginalia-${profile}`;
/** The subagent a conversation at this access level delegates to (OpenCode's `task` tool). */
export const sharedHelperName = (profile: PermissionProfile) => `marginalia-${profile}-helper`;

/**
 * One primary agent and one helper subagent per access level. Verified in
 * OpenCode 1.18.31's task tool (2026-10-18): a subagent's session gets its
 * own agent's rules plus only the parent *session's* denies, never the
 * parent *agent's* rules. The built-in `general` subagent therefore ran under
 * the shared server's top-level Read Only rules, so delegated agents could
 * not post to the forum or edit. Each level's helper carries that level's
 * rules, and each primary may delegate only to its own helper, so a subagent
 * has exactly the chat's permissions (Ask First prompts reach the chat's
 * approval cards, since child sessions belong to the conversation).
 */
export function sharedAgents(vaultPath: string, skillAccess?: OpenCodeSkillAccess): Record<string, Record<string, unknown>> {
  const agents: Record<string, Record<string, unknown>> = {};
  for (const p of SHARED_PROFILES) {
    const rules = permissionConfigFor(p, vaultPath, skillAccess);
    agents[sharedAgentName(p)] = { mode: 'primary', permission: { ...rules, task: { '*': 'deny', [sharedHelperName(p)]: 'allow' } } };
    agents[sharedHelperName(p)] = {
      mode: 'subagent',
      description: 'General helper for research, reading and multi-step work. Runs with the same access as this chat, including the Marginalia forum and file tools.',
      permission: rules,
    };
  }
  return agents;
}

/**
 * Tags every marginalia_* tool call with its OpenCode session, so one tool
 * server can serve every conversation on a shared server (verified with
 * OpenCode 1.18.31: arguments changed in place reach the tool server).
 */
/** Must match analysisMcpServer.ts SESSION_TAG and openCodeRuntime.ts. */
export const SESSION_TAG = '__marginalia_session';

export function sessionTagPluginSource(tag: string): string {
  return `export default async () => ({ "tool.execute.before": async (input, output) => {
  if (String(input.tool).startsWith("marginalia_") && output.args && typeof output.args === "object") output.args[${JSON.stringify(tag)}] = input.sessionID;
} });
`;
}

/**
 * Config for one OpenCode server shared by every conversation in a vault that
 * uses the same provider and settings. What differs per conversation moves to
 * each message (agent for the access level, system for the instructions,
 * model) or to the session map the tool server reads per call.
 */
export function buildSharedServerConfig(input: {
  provider: ProviderConfig; model: string; vaultPath: string; vaultOnlyTemp: boolean; analysisMcpServerPath?: string;
  externalMcpServers?: Record<string, Record<string, unknown>>; openCodePlugins?: string[]; skillPaths?: string[];
  skillAccess?: OpenCodeSkillAccess; keepOriginals: boolean; organizeFiles: boolean; guides: { name: string; when: string; text: string }[]; sessionTag: string;
}): { configJson: string; envVarName: string; instructionsDir: string | null; sessionsFile: string | null } {
  const built = buildOpenCodeConfig(input.provider, input.model, 'readOnly', undefined, input.vaultPath, input.vaultOnlyTemp, input.analysisMcpServerPath,
    input.externalMcpServers ?? {}, input.openCodePlugins ?? [], input.skillPaths ?? [], input.skillAccess, undefined, input.keepOriginals, input.organizeFiles, undefined, undefined, input.guides);
  const config = JSON.parse(built.configJson) as Record<string, unknown>;
  // The top-level rules stay Read Only: a message that names no agent can change nothing.
  config.agent = { ...(config.agent as Record<string, unknown> | undefined), ...sharedAgents(input.vaultPath, input.skillAccess) };
  delete config.instructions;
  let sessionsFile: string | null = null;
  const server = (config.mcp as Record<string, { environment?: Record<string, string> }> | undefined)?.marginalia;
  if (server?.environment && built.instructionsDir) {
    for (const key of ['MARGINALIA_ANALYSIS_ASK_FIRST', 'MARGINALIA_ANALYSIS_READ_ANYWHERE', 'MARGINALIA_ANALYSIS_READ_GRANTS', 'MARGINALIA_CONVERSATION_ID', 'MARGINALIA_MODEL', SEEN_URLS_ENV]) delete server.environment[key];
    // Untagged calls (none are expected) fall back to read only.
    server.environment.MARGINALIA_ANALYSIS_READ_ONLY = '1';
    sessionsFile = path.join(built.instructionsDir, 'sessions.json');
    writeFileSync(sessionsFile, '{}', 'utf8');
    server.environment.MARGINALIA_SESSIONS_FILE = sessionsFile;
    // buildOpenCodeConfig already installed the session tag plugin.
    if (input.sessionTag !== SESSION_TAG) throw new Error('The session tag must match the tool server\'s.');
  }
  return { configJson: JSON.stringify(config), envVarName: built.envVarName, instructionsDir: built.instructionsDir, sessionsFile };
}

/**
 * How every OpenCode launch receives its config: a file, with the vault's own
 * opencode.json switched off. Verified with OpenCode 1.18.31 (2026-10-17):
 * passed inline (OPENCODE_CONFIG_CONTENT), a vault opencode.json could
 * override Marginalia's permission rules, and the config itself (about
 * 780,000 characters with the shell guard's rules) is far past Windows'
 * 32,767-character environment limit. The file holds no keys: provider keys
 * stay {env:...} references.
 */
export function openCodeConfigEnv(configJson: string, dir: string): Record<string, string> {
  const file = path.join(dir, 'opencode-config.json');
  // Marginalia's own tool servers become localhost URLs served by Obsidian's tool host
  // (toolHost.ts) when it is running, so they need no Node.js installation.
  writeFileSync(file, hostOpenCodeConfig(configJson), 'utf8');
  return { OPENCODE_CONFIG: file, OPENCODE_DISABLE_PROJECT_CONFIG: '1', ...OPENCODE_OFFLINE_ENV };
}

/**
 * Keeps OpenCode off the internet and away from the person's own Claude
 * files. Verified with OpenCode 1.18.31 (2026-10-17), outbound traffic
 * blocked, fresh cache: without these it contacted models.opencode.ai and
 * registry.npmjs.org on every start (one run of six hung 150 s), and it
 * copied ~/.claude/CLAUDE.md into every prompt. Marginalia supplies the
 * provider, models, plugins and skills itself, so none of this is needed.
 */
export const OPENCODE_OFFLINE_ENV: Readonly<Record<string, string>> = {
  OPENCODE_DISABLE_MODELS_FETCH: '1',
  OPENCODE_DISABLE_DEFAULT_PLUGINS: '1',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
  OPENCODE_DISABLE_SHARE: '1',
  OPENCODE_DISABLE_CLAUDE_CODE: '1',
};
