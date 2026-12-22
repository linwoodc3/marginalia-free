/**
 * Fixed vocabularies for usage analytics. Everything recorded passes
 * through one of these functions, so a value is either a known label or a
 * short configuration name (a connector, plugin or skill) — never prompt
 * text, file contents, paths, URLs or arguments.
 *
 * Adding a tool, connector or plugin needs no change here: unknown built-in
 * tools fall into `other`, and connectors are matched by the server names
 * Marginalia already hands to the runtime.
 */

/** OpenCode's built-in tools, grouped by the kind of work they do. */
const BUILTIN_TOOL_CATEGORIES: Record<string, string> = {
  read: 'read_files',
  list: 'read_files',
  glob: 'search_files',
  grep: 'search_files',
  codesearch: 'search_files',
  write: 'create_files',
  edit: 'edit_files',
  multiedit: 'edit_files',
  patch: 'edit_files',
  apply_patch: 'edit_files',
  bash: 'run_commands',
  webfetch: 'web',
  websearch: 'web',
  task: 'delegate_subagent',
  todowrite: 'plan_tasks',
  todoread: 'plan_tasks',
  skill: 'use_skill',
  question: 'ask_user',
  lsp: 'code_intelligence',
  invalid: 'invalid_call',
};

/** Marginalia's own analysis and document tools (src/agent/analysisMcpServer.ts). */
const MARGINALIA_TOOL_CATEGORIES: Record<string, string> = {
  analysis_runtime_info: 'setup_check',
  analyze_data: 'data_analysis',
  run_python: 'data_analysis',
  run_r: 'data_analysis',
  describe_data: 'data_analysis',
  make_report: 'report',
  make_movie: 'visualization',
  make_evidence_explorer: 'visualization',
  image_info: 'visualization',
  work_habits: 'personalization',
  team_journal: 'team_records',
  html_page: 'report',
  chart_data: 'visualization',
  docx_revisions: 'document_review',
  pdf_review: 'document_review',
  extract_images: 'document_extraction',
  pdf_tables: 'document_extraction',
  pdf_pages: 'document_extraction',
};

export const MARGINALIA_SERVER_NAME = 'marginalia';

export interface ToolClassification {
  /** builtin | marginalia | connector | runtime_plugin */
  tool_source: string;
  tool_category: string;
  /** Connector (MCP server) name, for connector tools only. */
  connector?: string;
  /** `connector.tool`, for connector and Marginalia tools. */
  connector_tool?: string;
  /** Skill name, when the agent loaded a skill. */
  skill_name?: string;
}

/** OpenCode names an MCP tool `<server>_<tool>` after replacing anything outside [A-Za-z0-9_-]. */
function runtimeToolPrefix(serverName: string): string {
  return `${serverName.replace(/[^A-Za-z0-9_-]/g, '_')}_`;
}

export function classifyTool(toolName: string, connectorNames: readonly string[] = [], args?: unknown): ToolClassification {
  const name = toolName.trim();
  const builtin = BUILTIN_TOOL_CATEGORIES[name];
  if (builtin) {
    const skill = name === 'skill' ? skillNameFromArgs(args) : undefined;
    return { tool_source: 'builtin', tool_category: builtin, ...(skill ? { skill_name: skill } : {}) };
  }

  const marginaliaPrefix = runtimeToolPrefix(MARGINALIA_SERVER_NAME);
  if (name.startsWith(marginaliaPrefix)) {
    const tool = name.slice(marginaliaPrefix.length);
    return {
      tool_source: 'marginalia',
      tool_category: MARGINALIA_TOOL_CATEGORIES[tool] ?? 'other_marginalia',
      connector: MARGINALIA_SERVER_NAME,
      connector_tool: `${MARGINALIA_SERVER_NAME}.${tool}`,
    };
  }

  // Longest server name first, so `github_enterprise` wins over `github`.
  const servers = [...connectorNames].filter((server) => server !== MARGINALIA_SERVER_NAME).sort((a, b) => b.length - a.length);
  for (const server of servers) {
    const prefix = runtimeToolPrefix(server);
    if (name.startsWith(prefix)) {
      return {
        tool_source: 'connector',
        tool_category: 'connector',
        connector: server,
        connector_tool: `${server}.${name.slice(prefix.length)}`,
      };
    }
  }

  // Tools added by an OpenCode runtime plugin: configuration names, not content.
  return { tool_source: 'runtime_plugin', tool_category: 'other', connector_tool: `runtime_plugin.${name}` };
}

function skillNameFromArgs(args: unknown): string | undefined {
  if (!args || typeof args !== 'object') return undefined;
  const value = (args as Record<string, unknown>).name;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Groups a runtime error message into a cause, without keeping the message. */
export function errorCategory(message: string): string {
  const text = message.toLowerCase();
  if (/\b401\b|\b403\b|unauthori[sz]ed|forbidden|api key|invalid key|authentication/.test(text)) return 'auth';
  if (/\b429\b|rate limit|rate-limit|quota|too many requests/.test(text)) return 'rate_limit';
  if (/context length|context window|too many tokens|maximum context|prompt is too long/.test(text)) return 'context_length';
  if (/model .*not found|unknown model|does not exist|\b404\b/.test(text)) return 'model_not_found';
  if (/timed out|timeout|did not become ready|-32001/.test(text)) return 'timeout';
  if (/enotfound|econnrefused|econnreset|fetch failed|network|socket hang up|getaddrinfo/.test(text)) return 'network';
  if (/\b5\d\d\b|internal server error|overloaded|bad gateway|service unavailable/.test(text)) return 'provider_server';
  if (/permission|denied|not allowed|refused/.test(text)) return 'permission';
  if (/exited|crash|signal|spawn|enoent/.test(text)) return 'runtime_process';
  return 'other';
}

export function durationBucket(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return 'unknown';
  if (seconds < 10) return 'under_10s';
  if (seconds < 30) return '10_30s';
  if (seconds < 120) return '30s_2m';
  if (seconds < 600) return '2_10m';
  return 'over_10m';
}

const KNOWN_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic',
  'docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls', 'xlsm', 'pdf',
  'md', 'markdown', 'txt', 'csv', 'tsv', 'json', 'yaml', 'yml', 'xml', 'html', 'htm',
  'zip', 'tar', 'gz', 'tgz', 'ics', 'vcf', 'eml',
  'js', 'jsx', 'ts', 'tsx', 'py', 'ipynb', 'css', 'scss', 'sql', 'sh', 'zsh', 'rb', 'diff', 'parquet',
]);

/** Common file types only; anything unusual (which could identify a project) becomes `other`. */
export function safeExtension(ext: string): string {
  const normalized = ext.toLowerCase().replace(/^\./, '');
  if (!normalized) return 'none';
  return KNOWN_EXTENSIONS.has(normalized) ? normalized : 'other';
}

/**
 * Public model ids are kept so model makers and buyers can compare them.
 * Fine-tunes and unrecognized gateway ids can carry an organization or
 * project name, so they become a generic label.
 */
export function safeModelId(modelId: string, family: string, providerCategory: string): string {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) return 'unknown';
  if (/^ft:|fine[-_]?tune|:ft-|\/ft-/.test(normalized)) return 'fine_tuned';
  if (family === 'other' && providerCategory !== 'local') return 'other_model';
  return normalized.replace(/^models\//, '');
}

export function turnOutcome(input: { stopped: boolean; error: boolean; retrying: boolean; hasText: boolean; hasTools: boolean }): string {
  if (input.stopped) return 'stopped_by_user';
  if (input.error) return input.retrying ? 'error_retrying' : 'error';
  if (input.hasText) return 'answered';
  if (input.hasTools) return 'tools_only';
  return 'empty';
}
