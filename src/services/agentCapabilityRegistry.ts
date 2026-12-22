import { readdir, readFile, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import { isNewerRelease, normalizeReleaseDate, normalizeReleaseVersion, type ReleaseStamp } from './releaseRecency';
import { parse as parseYaml } from 'yaml';

import { t } from '../i18n/t';
export interface PluginPromptCommand { name: string; description: string; body: string }

export type OpenCodeMcpConfig = Record<string, Record<string, unknown>>;

export interface InstalledAgentCapabilities {
  skillFolders: string[];
  mcpServers: OpenCodeMcpConfig;
  /** Where each MCP server came from: `opencode_config`, or the plugin name that ships it. */
  mcpServerSources: Record<string, string>;
  plugins: string[];
  installedPluginNames: string[];
  installedPlugins: InstalledAgentPlugin[];
  roleBundles: InstalledRoleBundle[];
  warnings: string[];
  /**
   * Plugins found but turned off in Settings (every copy, not just the one
   * shown). Their names exclude Marginalia's bundled copy of the same plugin
   * and their skill folders feed the OpenCode block list, so turning a
   * plugin off stops its skills from loading anywhere.
   */
  disabledPlugins: { name: string; skillFolder?: string }[];
  promptCommands?: PluginPromptCommand[];
}

async function readPromptCommands(root: string, pluginName: string, warnings: string[]): Promise<PluginPromptCommand[]> {
  const found: PluginPromptCommand[] = [];
  const walk = async (dir: string, prefix = ''): Promise<void> => {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw err;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), `${prefix}${entry.name}:`);
      else if (entry.isFile() && entry.name.endsWith('.md')) {
        const source = await readFile(path.join(dir, entry.name), 'utf8');
        const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
        const metadata = match ? parseYaml(match[1]) as Record<string, unknown> | null : null;
        // Shell substitutions/tool grants in Claude commands have no OpenCode equivalent.
        if (metadata?.['allowed-tools'] || /!`[^`]*`/.test(source)) {
          warnings.push(`Command ${pluginName}:${entry.name.slice(0, -3)} is not loaded: Claude-specific tool permissions or shell preprocessing are not supported.`);
          continue;
        }
        found.push({ name: `${pluginName}:${prefix}${entry.name.slice(0, -3)}`, description: typeof metadata?.description === 'string' ? metadata.description : `Command from ${pluginName}`, body: String(resolvePluginRoot(match ? source.slice(match[0].length) : source, root)) });
      }
    }
  };
  await walk(path.join(root, 'commands'));
  return found;
}

function resolvePluginRoot(value: unknown, root: string, mcp = false): unknown {
  if (typeof value === 'string') {
    const resolved = value.replace(/\$\{CLAUDE_PLUGIN_ROOT\}|\$\{CODEX_PLUGIN_ROOT\}/g, () => root);
    return mcp ? resolved.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g,
      (_, name: string, fallback: string | undefined) => fallback !== undefined ? process.env[name] ?? fallback : `{env:${name}}`) : resolved;
  }
  if (Array.isArray(value)) return value.map((item) => resolvePluginRoot(item, root, mcp));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolvePluginRoot(item, root, mcp)]));
  return value;
}

export interface InstalledAgentPlugin {
  key: string;
  name: string;
  description: string;
  root: string;
  skillFolder?: string;
}

export interface InstalledRoleBundle {
  pluginName: string;
  name: string;
  defaultSkills: string[];
  instructions?: string;
}

async function isDirectory(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isDirectory();
  } catch {
    return false;
  }
}

/** JSONC parser for OpenCode's config files. Comments and trailing commas are allowed; string contents are preserved. */
function parseJsonc(source: string): unknown {
  let output = '';
  let inString = false;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (char === '\n') {
        lineComment = false;
        output += char;
      }
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        i += 1;
      }
      continue;
    }
    if (!inString && char === '/' && next === '/') {
      lineComment = true;
      i += 1;
      continue;
    }
    if (!inString && char === '/' && next === '*') {
      blockComment = true;
      i += 1;
      continue;
    }
    output += char;
    if (inString && char === '\\' && !escaped) {
      escaped = true;
      continue;
    }
    if (char === '"' && !escaped) inString = !inString;
    escaped = false;
  }
  return JSON.parse(output.replace(/,\s*([}\]])/g, '$1'));
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Windows can't start `npx`, `uvx` or another [.]cmd/[.]bat launcher directly
 * without a shell, so a connector command that is not already an [.]exe runs
 * through `cmd /c`, the usual fix for MCP servers on Windows. Elsewhere the
 * command is unchanged.
 */
export function platformMcpCommand(command: string[], platform: string = process.platform): string[] {
  if (platform !== 'win32' || command.length === 0) return command;
  const first = command[0].replace(/^"|"$/g, '');
  const base = first.split(/[\\/]/).pop()?.toLowerCase() ?? '';
  if (base === 'cmd' || base === 'cmd.exe') return command;
  if (/\.(exe|com)$/.test(base)) return command;
  return ['cmd', '/c', ...command];
}

function normalizeMcpServer(value: unknown): Record<string, unknown> | null {
  const server = objectValue(value);
  if (!server || server.enabled === false) return null;
  if ((server.type === 'remote' || server.type === undefined) && typeof server.url === 'string') return { ...server, type: 'remote', enabled: true };
  // Claude Code's .mcp.json calls remote servers `http` or (older) `sse`.
  if ((server.type === 'http' || server.type === 'sse') && typeof server.url === 'string') {
    const { bearer_token_env_var: tokenEnv, ...rest } = server;
    const headers = objectValue(server.headers) ?? {};
    return {
      ...rest,
      type: 'remote',
      enabled: true,
      ...(typeof tokenEnv === 'string'
        ? { headers: { ...headers, Authorization: `Bearer {env:${tokenEnv}}` } }
        : Object.keys(headers).length > 0
          ? { headers }
          : {}),
    };
  }
  if (server.type === 'local' && Array.isArray(server.command)) return { ...server, command: platformMcpCommand(server.command.map(String)), enabled: true };
  if (typeof server.command === 'string') {
    const args = Array.isArray(server.args) ? server.args.filter((item): item is string => typeof item === 'string') : [];
    const environment = objectValue(server.env) ?? objectValue(server.environment) ?? undefined;
    return { type: 'local', command: platformMcpCommand([server.command, ...args]), enabled: true, ...(environment ? { environment } : {}) };
  }
  return null;
}

function mergeMcp(target: OpenCodeMcpConfig, source: unknown, origin: string, origins: Record<string, string>): void {
  const record = objectValue(source);
  if (!record) return;
  for (const [name, value] of Object.entries(record)) {
    const normalized = normalizeMcpServer(value);
    if (normalized) {
      Object.defineProperty(target, name, { value: normalized, enumerable: true, configurable: true, writable: true });
      Object.defineProperty(origins, name, { value: origin, enumerable: true, configurable: true, writable: true });
    }
  }
}

async function readJson(filePath: string, jsonc = false): Promise<unknown> {
  const source = await readFile(filePath, 'utf8');
  return jsonc ? parseJsonc(source) : JSON.parse(source);
}

function parseRoleBundle(value: unknown, pluginName: string): InstalledRoleBundle | null {
  const sidecar = objectValue(value);
  const bundle = objectValue(sidecar?.roleBundle);
  if (!bundle || typeof bundle.name !== 'string' || !bundle.name.trim()) return null;
  const defaultSkills = Array.isArray(bundle.defaultSkills)
    ? bundle.defaultSkills.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((item) => item.trim()).slice(0, 50)
    : [];
  const instructions = typeof bundle.instructions === 'string' && bundle.instructions.trim()
    ? bundle.instructions.trim().slice(0, 4000)
    : undefined;
  return { pluginName, name: bundle.name.trim(), defaultSkills: [...new Set(defaultSkills)], instructions };
}

async function readRoleBundle(root: string, pluginName: string): Promise<{ bundle: InstalledRoleBundle | null; warning?: string }> {
  for (const fileName of ['.marginalia.json', 'marginalia.json']) {
    const filePath = path.join(root, fileName);
    try {
      const bundle = parseRoleBundle(await readJson(filePath), pluginName);
      return bundle
        ? { bundle }
        : { bundle: null, warning: `${filePath} does not contain a valid roleBundle with a name.` };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        return { bundle: null, warning: t("Could not read role bundle for {0}: {1}", pluginName, (err as Error).message) };
      }
    }
  }
  return { bundle: null };
}

async function activeClaudePluginRoots(home: string): Promise<string[]> {
  const synced = path.join(home, '.claude', 'plugins', 'synced');
  if (!(await isDirectory(synced))) return [];
  const roots: string[] = [];
  for (const bucket of await readdir(synced, { withFileTypes: true })) {
    if (!bucket.isDirectory() || bucket.name.startsWith('.')) continue;
    const bucketPath = path.join(synced, bucket.name);
    for (const plugin of await readdir(bucketPath, { withFileTypes: true })) {
      if (plugin.isDirectory() && !plugin.name.startsWith('.')) roots.push(path.join(bucketPath, plugin.name));
    }
  }
  return roots;
}

/**
 * Plugins installed through Claude Code's own `/plugin install` (recorded in
 * installed_plugins.json, copied under plugins/cache/). Only user-scope
 * installs count — project/local scopes belong to some other repo — and a
 * plugin the user disabled in ~/.claude/settings.json enabledPlugins is
 * skipped, matching what Claude Code itself would load.
 */
async function installedClaudePluginRoots(home: string): Promise<string[]> {
  let installed: Record<string, unknown> | null = null;
  try {
    installed = objectValue(objectValue(await readJson(path.join(home, '.claude', 'plugins', 'installed_plugins.json')))?.plugins);
  } catch {
    return [];
  }
  if (!installed) return [];
  let enabled: Record<string, unknown> = {};
  try {
    enabled = objectValue(objectValue(await readJson(path.join(home, '.claude', 'settings.json')))?.enabledPlugins) ?? {};
  } catch {
    // No settings file: Claude Code treats installed plugins as enabled.
  }
  const roots: string[] = [];
  for (const [id, entries] of Object.entries(installed)) {
    if (enabled[id] === false || !Array.isArray(entries)) continue;
    for (const entry of entries) {
      const record = objectValue(entry);
      if (record?.scope !== 'user' || typeof record.installPath !== 'string') continue;
      if (await isDirectory(record.installPath)) roots.push(record.installPath);
    }
  }
  return roots;
}

async function installedCodexPluginRoots(home: string): Promise<string[]> {
  let source: string;
  try {
    source = await readFile(path.join(home, '.codex', 'config.toml'), 'utf8');
  } catch {
    return [];
  }

  const roots: string[] = [];
  const sectionPattern = /^\[plugins\."([^"]+)"\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/gm;
  for (const match of source.matchAll(sectionPattern)) {
    const id = match[1];
    const body = match[2];
    if (/^\s*enabled\s*=\s*false\s*$/m.test(body)) continue;
    const sourcePath = body.match(/^\s*source\s*=\s*"([^"]+)"\s*$/m)?.[1];
    if (sourcePath && await isDirectory(sourcePath)) {
      const candidates = await expandPluginRoots([sourcePath]);
      const pluginName = id.split('@')[0];
      roots.push(...candidates.filter((root) => path.basename(root) === pluginName));
      continue;
    }

    const separator = id.lastIndexOf('@');
    if (separator <= 0 || separator === id.length - 1) continue;
    const pluginName = id.slice(0, separator);
    const marketplace = id.slice(separator + 1);
    const pluginCache = path.join(home, '.codex', 'plugins', 'cache', marketplace, pluginName);
    if (!(await isDirectory(pluginCache))) continue;
    const versions = (await readdir(pluginCache, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => path.join(pluginCache, entry.name));
    if (versions.length === 0) continue;
    const byModified = await Promise.all(versions.map(async (root) => ({ root, modified: (await stat(root)).mtimeMs })));
    byModified.sort((a, b) => b.modified - a.modified || b.root.localeCompare(a.root));
    roots.push(byModified[0].root);
  }
  return roots;
}

async function pluginManifestPath(root: string): Promise<string | null> {
  const portable = path.join(root, 'plugin.json');
  try {
    const manifest = objectValue(await readJson(portable));
    if (typeof manifest?.$schema === 'string' && manifest.$schema.includes('agent-plugins.org/') || objectValue(manifest?.extensions)?.['com.openai']) return portable;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  for (const directory of ['.codex-plugin', '.claude-plugin']) {
    const candidate = path.join(root, directory, 'plugin.json');
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // Try the other supported plugin manifest.
    }
  }
  return null;
}

function pluginKeyFor(description: string, name: string, root: string): string {
  const normalizedDescription = description.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  if (normalizedDescription) return `description:${normalizedDescription}`;
  const normalizedName = name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return normalizedName ? `name:${normalizedName}` : `path:${path.resolve(root)}`;
}

async function expandPluginRoots(folders: string[]): Promise<string[]> {
  const roots: string[] = [];
  for (const folder of folders) {
    if (!(await isDirectory(folder))) continue;
    try {
      if (!(await pluginManifestPath(folder))) throw new Error(t('Not a plugin root'));
      roots.push(folder);
      continue;
    } catch {
      // A library folder may contain several plugin roots.
    }
    try {
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const candidate = path.join(folder, entry.name);
        if (await pluginManifestPath(candidate)) roots.push(candidate);
      }
    } catch {
      // Best-effort discovery: an unreadable extra folder contributes nothing.
    }
  }
  return roots;
}

/**
 * Discovers only capabilities that are installed or explicitly configured.
 * Marketplace checkout/cache directories are intentionally excluded: being
 * searchable or downloaded is not the same as being installed and trusted.
 */
export async function discoverInstalledAgentCapabilities(
  home = os.homedir(),
  extraPluginFolders: string[] = [],
  ignoredPluginKeys: string[] = [],
  /** Plugins Marginalia ships (its knowledge-work suite): each outranks any installed plugin of the same name or description. */
  bundledPluginRoots: string[] = [],
): Promise<InstalledAgentCapabilities> {
  const skillFolders = [path.join(home, '.config', 'opencode', 'skills')];
  const mcpServers: OpenCodeMcpConfig = {};
  const mcpServerSources: Record<string, string> = {};
  const plugins: string[] = [];
  const installedPluginNames: string[] = [];
  const installedPlugins: InstalledAgentPlugin[] = [];
  const roleBundles: InstalledRoleBundle[] = [];
  const warnings: string[] = [];
  const disabledPlugins: { name: string; skillFolder?: string }[] = [];
  const promptCommands: PluginPromptCommand[] = [];

  const openCodeConfigCandidates = [
    path.join(home, '.config', 'opencode', 'opencode.json'),
    path.join(home, '.config', 'opencode', 'opencode.jsonc'),
  ];
  for (const configPath of openCodeConfigCandidates) {
    try {
      const config = objectValue(await readJson(configPath, configPath.endsWith('.jsonc')));
      if (!config) continue;
      mergeMcp(mcpServers, config.mcp, 'opencode_config', mcpServerSources);
      if (Array.isArray(config.plugin)) plugins.push(...config.plugin.filter((item): item is string => typeof item === 'string'));
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') warnings.push(t("Could not read {0}: {1}", configPath, (err as Error).message));
    }
  }

  const openCodePluginDir = path.join(home, '.config', 'opencode', 'plugins');
  if (await isDirectory(openCodePluginDir)) {
    for (const entry of await readdir(openCodePluginDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(?:js|mjs|cjs|ts)$/.test(entry.name)) plugins.push(path.join(openCodePluginDir, entry.name));
    }
  }

  const bundled = new Set(await expandPluginRoots(bundledPluginRoots));
  const roots = [
    ...bundled,
    // Explicit Settings folders (including managed installs) win when two
    // copies have equal/unknown recency. A proven newer release still wins.
    ...await expandPluginRoots(extraPluginFolders),
    ...await activeClaudePluginRoots(home),
    ...await installedClaudePluginRoots(home),
    ...await installedCodexPluginRoots(home),
  ];
  // The same plugin is often reachable twice (Claude Code and Codex installs
  // of one marketplace). Group copies by description key OR name, keep the
  // newest (manifest `updated`, then `version`) in the slot of the group's
  // first copy, and drop the whole group when any copy's key is ignored.
  // A bundled copy is never replaced, whatever the other copy's date.
  const ignored = new Set(ignoredPluginKeys);
  type PluginCopy = { root: string; pluginName: string; pluginDescription: string; pluginKey: string; release: ReleaseStamp };
  const groups: { winner: PluginCopy; copies: PluginCopy[]; ignored: boolean }[] = [];
  const groupByKey = new Map<string, number>();
  const groupByName = new Map<string, number>();
  for (const root of [...new Set(roots)]) {
    let pluginName = path.basename(root);
    let pluginDescription = '';
    const release: ReleaseStamp = {};
    try {
      const manifestPath = await pluginManifestPath(root);
      const manifest = manifestPath ? objectValue(await readJson(manifestPath)) : null;
      if (typeof manifest?.name === 'string') pluginName = manifest.name;
      if (typeof manifest?.description === 'string') pluginDescription = manifest.description.trim();
      release.updated = normalizeReleaseDate(manifest?.updated);
      release.version = normalizeReleaseVersion(manifest?.version);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') warnings.push(t("Could not read plugin manifest in {0}: {1}", root, (err as Error).message));
    }
    const pluginKey = pluginKeyFor(pluginDescription, pluginName, root);
    const nameKey = `name:${pluginName.trim().replace(/\s+/g, ' ').toLocaleLowerCase()}`;
    const candidate = { root, pluginName, pluginDescription, pluginKey, release };
    const index = groupByKey.get(pluginKey) ?? groupByName.get(nameKey);
    if (index === undefined) {
      groupByKey.set(pluginKey, groups.length);
      groupByName.set(nameKey, groups.length);
      groups.push({ winner: candidate, copies: [candidate], ignored: ignored.has(pluginKey) });
      continue;
    }
    const group = groups[index];
    groupByKey.set(pluginKey, index);
    groupByName.set(nameKey, index);
    group.copies.push(candidate);
    if (ignored.has(pluginKey)) group.ignored = true;
    if (!bundled.has(group.winner.root) && (bundled.has(root) || isNewerRelease(release, group.winner.release))) group.winner = candidate;
  }

  for (const { winner, copies, ignored: groupIgnored } of groups) {
    if (groupIgnored) {
      for (const copy of copies) {
        const skills = path.join(copy.root, 'skills');
        disabledPlugins.push({ name: copy.pluginName, ...(await isDirectory(skills) ? { skillFolder: skills } : {}) });
      }
      continue;
    }
    const { root, pluginName, pluginDescription, pluginKey } = winner;
    const skills = path.join(root, 'skills');
    const skillFolder = await isDirectory(skills) ? skills : undefined;
    installedPlugins.push({
      key: pluginKey,
      name: pluginName,
      description: pluginDescription || t('(no description in plugin manifest)'),
      root,
      ...(skillFolder ? { skillFolder } : {}),
    });
    installedPluginNames.push(pluginName);
    const roleBundle = await readRoleBundle(root, pluginName);
    if (roleBundle.bundle) roleBundles.push(roleBundle.bundle);
    if (roleBundle.warning) warnings.push(roleBundle.warning);
    if (skillFolder) skillFolders.push(skillFolder);
    try { promptCommands.push(...await readPromptCommands(root, pluginName, warnings)); }
    catch (err) { warnings.push(t("Could not load commands for {0}: {1}", pluginName, (err as Error).message)); }
    try {
      const manifest = objectValue(await readJson(path.join(root, '.mcp.json')));
      mergeMcp(mcpServers, resolvePluginRoot(manifest?.mcpServers ?? manifest, root, true), pluginName, mcpServerSources);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') warnings.push(t("Could not read MCP manifest for {0}: {1}", pluginName, (err as Error).message));
    }
  }

  return {
    skillFolders: [...new Set(skillFolders)],
    mcpServers,
    mcpServerSources,
    plugins: [...new Set(plugins)],
    installedPluginNames: [...new Set(installedPluginNames)],
    installedPlugins,
    roleBundles,
    warnings,
    disabledPlugins,
    promptCommands,
  };
}

export function agentCapabilitySummary(capabilities: InstalledAgentCapabilities, availableSkillNames: string[] = []): string {
  const parts = [
    `${capabilities.installedPluginNames.length} installed plugin${capabilities.installedPluginNames.length === 1 ? '' : 's'}`,
    `${Object.keys(capabilities.mcpServers).length} configured MCP server${Object.keys(capabilities.mcpServers).length === 1 ? '' : 's'}`,
    `${capabilities.plugins.length} OpenCode plugin${capabilities.plugins.length === 1 ? '' : 's'}`,
  ];
  const names = capabilities.installedPluginNames.length > 0 ? t(" Installed plugins: {0}.", capabilities.installedPluginNames.join(', ')) : '';
  const available = new Set(availableSkillNames);
  const bundles = capabilities.roleBundles.map((bundle) => {
    const enabledSkills = bundle.defaultSkills.filter((name) => available.has(name));
    const unavailableSkills = bundle.defaultSkills.filter((name) => !available.has(name));
    return [
      t("Role bundle \"{0}\" from {1} is active for this session.", bundle.name, bundle.pluginName),
      enabledSkills.length > 0 ? t("Use these bundle-default skills when relevant: {0}.", enabledSkills.join(', ')) : '',
      unavailableSkills.length > 0 ? t("Do not assume these missing bundle skills are available: {0}.", unavailableSkills.join(', ')) : '',
      bundle.instructions ? t("Bundle instructions: {0}", bundle.instructions) : '',
    ].filter(Boolean).join(' ');
  });
  return [
    t("Installed agent capabilities detected for this session: {0}.{1} Use them only when relevant or explicitly requested; marketplace listings are not installed capabilities.", parts.join(', '), names),
    ...bundles,
  ].join('\n');
}
