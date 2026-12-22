import fs from 'fs';
import path from 'path';
import { buildOpenCodeConfig, permissionConfigFor } from './openCodeBridge';
import { conversationGrantFile } from './readGrants';
import { cleanupVaultTemp } from './vaultTemp';
import { DRIVE_WIPE_PATTERNS, ROOT_LIKE_TARGETS, shellMutationReason } from './destructiveGuard';
import { KEEP_ORIGINALS_EXTENSIONS, inPlaceRewriteReason } from './keepOriginals';
import type { AgentSessionConfig, PermissionProfile } from './types';

export type ToolDecision = 'allow' | 'ask' | 'deny';
export function matchesPermission(pattern: string, value: string): boolean {
  return new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 's').test(value);
}
export function permissionDecision(rules: Record<string, unknown>, name: string, patterns: string[] = []): ToolDecision {
  let rule: unknown = rules['*'] ?? 'allow';
  for (const [pattern, value] of Object.entries(rules)) if (matchesPermission(pattern, name)) rule = value;
  if (typeof rule === 'string') return rule as ToolDecision;
  if (!rule || typeof rule !== 'object') return 'deny';
  const decisions = (patterns.length ? patterns : ['*']).map(target => {
    let decision: ToolDecision = 'deny';
    for (const [pattern, value] of Object.entries(rule as Record<string, ToolDecision>)) if (matchesPermission(pattern, target)) decision = value;
    return decision;
  });
  return decisions.includes('deny') ? 'deny' : decisions.includes('ask') ? 'ask' : 'allow';
}

/** Claude's names are mapped onto the same permission table the OpenCode adapter uses. */
export function claudeToolName(name: string): string {
  if (name === 'mcp__marginalia_team__task') return 'task';
  if (name.startsWith('mcp__')) return name.slice(5).replace('__', '_');
  return ({ Read: 'read', Write: 'edit', Edit: 'edit', Bash: 'bash', WebFetch: 'webfetch', WebSearch: 'websearch', Agent: 'task', Task: 'task', TodoWrite: 'todowrite', Glob: 'glob', Grep: 'grep', ToolSearch: 'tool_search' } as Record<string, string>)[name] || name.toLowerCase();
}

type ClaudeServer = ({ type: 'stdio'; command: string; args: string[] } | { type: 'http'; url: string; headers?: Record<string, string> })
  & { env?: Record<string, string>; timeout?: number };
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function stringMap(value: unknown): Record<string, string> {
  const entries = Object.entries(record(value));
  if (entries.some(([, item]) => typeof item !== 'string')) throw new Error('Connector environment and headers must contain text values.');
  return Object.fromEntries(entries) as Record<string, string>;
}
export function claudeMcpServers(servers: Record<string, unknown>): Record<string, ClaudeServer> {
  const result: Record<string, ClaudeServer> = {};
  for (const [name, value] of Object.entries(servers)) {
    const server = record(value);
    if (server.enabled === false) continue;
    if (server.type === 'local' && Array.isArray(server.command) && server.command.length && server.command.every((part: unknown) => typeof part === 'string')) {
      const command = server.command;
      result[name] = { type: 'stdio', command: command[0], args: command.slice(1), ...(typeof server.timeout === 'number' ? { timeout: server.timeout } : {}), ...(server.environment ? { env: stringMap(server.environment) } : {}) };
    } else if (server.type === 'remote' && typeof server.url === 'string') {
      result[name] = { type: 'http', url: server.url, ...(typeof server.timeout === 'number' ? { timeout: server.timeout } : {}), ...(server.headers ? { headers: stringMap(server.headers) } : {}) };
    } else throw new Error(`The ${name} connector has a configuration Claude Code cannot use. Reconnect it in Settings.`);
  }
  return result;
}

/** Build, rather than approximate, OpenCode's effective server environment and tool rules. */
export function prepareClaudeParity(config: AgentSessionConfig, profile: PermissionProfile) {
  const pluginDir = config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : undefined;
  const built = buildOpenCodeConfig(config.provider, config.model, profile, config.systemPromptAppend, config.vaultPath, config.vaultOnlyTempFiles,
    config.analysisMcpServerPath, config.externalMcpServers, [], config.skillPaths, config.skillAccess, config.researchPolicy,
    config.keepOriginals !== false, config.organizeFiles !== false, config.agentTeam,
    pluginDir ? conversationGrantFile(pluginDir, config.marginaliaSessionId) : undefined, config.guides || [], config.toolPermissions, config.stepLimit, config.privatePaths ?? []);
  try {
    const shared = record(JSON.parse(built.configJson) as unknown);
    const servers = claudeMcpServers(record(shared.mcp));
    // The hook assigns the main/helper identity before every call. It cannot be chosen by the model.
    if (servers.marginalia) servers.marginalia.env = { ...servers.marginalia.env, MARGINALIA_MODEL: `claude/${config.model}` };
    // OpenCode denies its native list when locations are hidden because it cannot filter results.
    // These runtimes list through Marginalia's host List, which refuses hidden folders and drops
    // hidden entries, so keep it unless research isolation or custom tool rules decided otherwise.
    const permissions = record(shared.permission);
    if (config.privatePaths?.length && !config.researchPolicy && !config.toolPermissions && permissions.list === 'deny') permissions.list = 'allow';
    return {
      servers,
      rules: permissions,
      dir: built.instructionsDir!,
      instructions: (Array.isArray(shared.instructions) ? shared.instructions as unknown[] : [])
        .filter((file): file is string => typeof file === 'string')
        .map((file) => fs.readFileSync(file, 'utf8')).join('\n\n'),
      close: () => built.instructionsDir && cleanupVaultTemp(built.instructionsDir),
    };
  } catch (error) { built.instructionsDir && cleanupVaultTemp(built.instructionsDir); throw error; }
}

/**
 * The same shell guard OpenCode runs (openCodeShellGuardSource), as a direct
 * call: the same shellMutationReason and inPlaceRewriteReason checks and the
 * same messages, with nothing evaluated from generated source.
 */
export async function claudeShellGuard(config: AgentSessionConfig): Promise<(command: string) => Promise<void>> {
  const protectedPaths = [...new Set([config.vaultPath, fs.realpathSync(config.vaultPath)])];
  const keepOriginals = config.keepOriginals !== false && !config.researchPolicy;
  const patterns = DRIVE_WIPE_PATTERNS.map(p => ({ source: p.regex.source, flags: p.regex.flags, description: p.description }));
  const startedAt = Date.now();
  const kept = new Set(KEEP_ORIGINALS_EXTENSIONS);
  const isOriginal = (p: string) => {
    if (!kept.has(path.extname(p).slice(1).toLowerCase())) return false;
    try { const s = fs.statSync(p); return s.isFile() && !(s.birthtimeMs > 0 && s.birthtimeMs >= startedAt - 1000); } catch { return false; }
  };
  return async (command: string) => {
    const destructive = shellMutationReason(command, ROOT_LIKE_TARGETS, protectedPaths, patterns);
    if (destructive) throw new Error(destructive + " Marginalia stopped this command. Check the target and make a backup before using your computer's own tools if this is intentional.");
    if (!keepOriginals) return;
    const reason = inPlaceRewriteReason(command, config.vaultPath, isOriginal);
    if (reason) throw new Error(reason + ' Ask the agent to use a file tool so you can review where the change goes.');
  };
}
export { permissionConfigFor };
