import path from 'path';
import { readdir, readFile, stat } from 'fs/promises';
import { parse as parseYaml } from 'yaml';
import { scanFolder, type SkillInfo } from './skillRegistry';

import { t } from '../i18n/t';
/**
 * Everything Marginalia can switch on or off — plugins, skills and
 * connections — listed whether on or off, so a switch turned off can always
 * be found and turned back on. The chat panel and Settings share these lists
 * and the toggle functions below; they write the same three settings.
 */

export type PluginEntry = { key?: string; name: string; description: string; root: string; skillFolder?: string; skillIdentities?: { name: string; key: string }[] };

export interface PluginGroup {
  /** The plugin's settings key; absent for "Your own skills". */
  key?: string;
  name: string;
  description: string;
  skills: SkillInfo[];
}

export const OTHER_SKILLS = 'Your own skills';

function within(file: string, folder: string | undefined): boolean {
  if (!folder) return false;
  const rel = path.relative(folder, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Resolve membership from the plugin's own files, independently of which enabled copy won deduplication. */
export async function pluginSkillMembership<T extends PluginEntry>(plugins: T[]): Promise<T[]> {
  return Promise.all(plugins.map(async plugin => ({
    ...plugin,
    skillIdentities: plugin.skillFolder
      ? (await scanFolder(plugin.skillFolder)).map(({ name, key }) => ({ name, key }))
      : [],
  })));
}

function sameSkillName(a: string, b: string): boolean {
  return a.trim().replace(/\s+/g, ' ').toLocaleLowerCase() === b.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function groupSkillsByPlugin(plugins: PluginEntry[], skills: SkillInfo[]): PluginGroup[] {
  const groups: PluginGroup[] = plugins.map((plugin) => ({ ...(plugin.key ? { key: plugin.key } : {}), name: plugin.name, description: plugin.description, skills: [] }));
  const other: PluginGroup = { name: OTHER_SKILLS, description: t('Skills from your skill folders, not part of a plugin.'), skills: [] };
  for (const skill of skills) {
    const direct = plugins.findIndex((plugin) =>
      within(skill.path, plugin.skillFolder) || within(skill.path, plugin.root) || Boolean(plugin.skillFolder && skill.sourceFolder === plugin.skillFolder));
    const index = direct >= 0 ? direct : plugins.findIndex(plugin => plugin.skillIdentities?.some(identity =>
      (Boolean(skill.key) && identity.key === skill.key) || sameSkillName(identity.name, skill.name)));
    (index >= 0 ? groups[index] : other).skills.push(skill);
  }
  for (const group of groups) group.skills.sort((a, b) => a.name.localeCompare(b.name));
  other.skills.sort((a, b) => a.name.localeCompare(b.name));
  return [...groups.sort((a, b) => a.name.localeCompare(b.name)), ...(other.skills.length ? [other] : [])];
}

// ---------- skills that reach outside services ----------

/** How a skill reaches outside this computer, from its own files. */
export interface SkillReach {
  /** Outside hosts named in its code, e.g. api.congress.gov. */
  hosts: string[];
  /** Plain words for how: "web search", "network calls", "the gmail connector". */
  via: string[];
  /** The skill itself is an interface to a service, rather than a workflow that uses one. */
  connection: boolean;
}

const NETWORK_CODE = /\b(?:requests\.(?:get|post|put|patch|delete|Session)|urllib\.request|urlopen|httpx\.|aiohttp|axios|XMLHttpRequest|http\.client|smtplib|imaplib|Invoke-WebRequest|Invoke-RestMethod)\b|\bfetch\(\s*['"`h]|\bcurl\s+-|\bwget\s+/;
const WEB_TOOLS = /\b(?:WebSearch|WebFetch|web_search|web_fetch)\b/;
const MCP_TOOL = /\bmcp__([A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*?)__/g;
const URL_HOST = /https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
/** Hosts that name a format or a test target, not a service the skill calls. */
const NOT_A_SERVICE = /^(?:localhost|127\.|0\.0\.0\.0|example\.(?:com|org|net)|.*\.example\.com|json-schema\.org|www\.w3\.org|schemas\.openxmlformats\.org|purl\.org|github\.com|raw\.githubusercontent\.com|claude\.com|anthropic\.com)$/i;
/** App names that, in a skill's name, mean it works through a connector (gmail-triage, slack-digest). */
const CONNECTING_SKILL = /\b(e-?mail|inbox|gmail|outlook|mailbox|calendar|drive|onedrive|sharepoint|dropbox|box\.com|slack|teams|jira|confluence|github|connector|mcp|workspace)\b/i;
const SERVICE_NAME = /^(?:gmail|outlook|onedrive|sharepoint|dropbox|slack|jira|confluence|github|google[-_ ](?:drive|calendar)|microsoft[-_ ]teams)$/i;
const INTERFACE_NAME = /(?:^|[-_: ])(?:api|connector|client|integration|gateway)(?:$|[-_: ])/i;
const INTERFACE_DESCRIPTION = /\b(?:interface|connector|client|integration|gateway)\s+(?:to|for|with)\b|\b(?:connects? to|provides access to)\s+(?:the\s+)?[\w .-]+\b(?:api|service)\b/i;

function declaredConnection(source: string): boolean | undefined {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return undefined;
  try {
    const front = parseYaml(match[1]) as Record<string, unknown> | null;
    const metadata = front?.metadata && typeof front.metadata === 'object' ? front.metadata as Record<string, unknown> : {};
    const value = metadata.connection ?? front?.connection;
    return typeof value === 'boolean' ? value : undefined;
  } catch { return undefined; }
}

const CODE_FILE = /\.(?:py|js|mjs|cjs|ts|sh|bash|zsh|ps1|rb|go)$/i;
const MAX_FILES = 40;
const MAX_BYTES = 256 * 1024;

async function codeFiles(dir: string, depth = 0, found: string[] = []): Promise<string[]> {
  if (depth > 3 || found.length >= MAX_FILES) return found;
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    if (found.length >= MAX_FILES) break;
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__pycache__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await codeFiles(full, depth + 1, found);
    else if (entry.isFile() && CODE_FILE.test(entry.name)) found.push(full);
  }
  return found;
}

/** Reads what a skill text names. Pure, for tests and for the SKILL.md itself. */
export function reachInText(text: string, isCode: boolean): { network: boolean; web: boolean; connectors: string[]; hosts: string[] } {
  const connectors = [...text.matchAll(MCP_TOOL)].map((m) => m[1]);
  const network = NETWORK_CODE.test(text);
  const hosts = isCode || network
    ? [...text.matchAll(URL_HOST)].map((m) => m[1].toLowerCase()).filter((host) => !NOT_A_SERVICE.test(host))
    : [];
  return { network, web: WEB_TOOLS.test(text), connectors, hosts };
}

/**
 * Whether a skill reaches outside services: network code in its scripts,
 * web search or fetch tools, connector (MCP) tools, or a name that is an app
 * only reachable through a connector. Null when none of these appear. Links
 * that are only mentioned in prose do not count.
 */
export async function detectSkillReach(skill: SkillInfo): Promise<SkillReach | null> {
  const found = { network: false, web: false, connectors: new Set<string>(), hosts: new Set<string>(), proseHosts: new Set<string>() };
  const add = (text: string, isCode: boolean) => {
    const r = reachInText(text, isCode);
    found.network ||= r.network;
    found.web ||= r.web;
    r.connectors.forEach((c) => found.connectors.add(c));
    r.hosts.forEach((h) => found.hosts.add(h));
  };
  add(skill.body, false);
  // Hosts the SKILL.md names count once anything shows the skill calls out.
  for (const m of skill.body.matchAll(URL_HOST)) if (!NOT_A_SERVICE.test(m[1])) found.proseHosts.add(m[1].toLowerCase());
  for (const file of await codeFiles(path.dirname(skill.path))) {
    try {
      if ((await stat(file)).size > MAX_BYTES) continue;
      add(await readFile(file, 'utf8'), true);
    } catch { /* unreadable file: skip */ }
  }
  // Only the name: descriptions mention mail or drives in passing ("if email access exists").
  const named = CONNECTING_SKILL.test(skill.name.replace(/[-_:]/g, ' '));
  const declared = declaredConnection(skill.body);
  if (!found.network && !found.web && !found.connectors.size && !named && declared !== true) return null;
  const via: string[] = [];
  if (found.network) via.push('network calls');
  if (found.web) via.push('web search');
  for (const c of [...found.connectors].sort()) via.push(`the ${c} connector`);
  if (!via.length) via.push('a connector to another app');
  const hosts = found.network ? new Set([...found.hosts, ...found.proseHosts]) : found.hosts;
  // Tool use alone does not make a workflow a connection. Skill authors can
  // settle ambiguous cases with `metadata.connection: true` (or false).
  const connection = declared ?? (INTERFACE_NAME.test(skill.name) || SERVICE_NAME.test(skill.name) || INTERFACE_DESCRIPTION.test(skill.description));
  return { hosts: [...hosts].sort().slice(0, 4), via, connection };
}

export function describeReach(reach: SkillReach): string {
  const reaches = reach.hosts.length ? t("Reaches {0}", reach.hosts.join(', ')) : t('Reaches outside services');
  return `${reaches} through ${reach.via.join(', ')}`;
}

// ---------- the catalog ----------

export interface CatalogSkill {
  skill: SkillInfo;
  /** The skill's own switch. */
  ownOn: boolean;
  /** Its plugin's name and switch, when it belongs to one. */
  plugin?: { key?: string; name: string; on: boolean };
  /** Whether it loads in new conversations: its own switch and its plugin's. */
  on: boolean;
  reach: SkillReach | null;
}

export interface CatalogPlugin {
  key?: string;
  name: string;
  description: string;
  on: boolean;
  skills: CatalogSkill[];
}

export interface CatalogConnector {
  name: string;
  config: Record<string, unknown>;
  origin?: string;
  ownOn: boolean;
  plugin?: { key?: string; name: string; on: boolean };
  on: boolean;
}

export interface CapabilityCatalog {
  /** Plugins, then "Your own skills" when there are any. */
  plugins: CatalogPlugin[];
  connectors: CatalogConnector[];
  /** Skills that reach outside services, from every plugin. */
  reachingSkills: CatalogSkill[];
  /** Skills whose primary purpose is access to an outside API or service. */
  connectionSkills: CatalogSkill[];
}

export interface ToggleSettings {
  ignoredAgentPluginKeys: string[];
  ignoredSkillKeys: string[];
  disabledConnectorNames: string[];
}

export interface CatalogInputs {
  /** Every installed plugin, on or off, with skill membership resolved. */
  plugins: (PluginEntry & { key: string })[];
  /** Every skill, on or off. */
  skills: SkillInfo[];
  /** Every connector, on or off, and where each came from. */
  connectors: Record<string, Record<string, unknown>>;
  connectorSources: Record<string, string>;
  /** detectSkillReach results by skill path. */
  reach: Map<string, SkillReach | null>;
}

export function buildCatalog(inputs: CatalogInputs, settings: ToggleSettings): CapabilityCatalog {
  const offPlugins = new Set(settings.ignoredAgentPluginKeys);
  const offSkills = new Set(settings.ignoredSkillKeys);
  const offConnectors = new Set(settings.disabledConnectorNames);
  const plugins: CatalogPlugin[] = groupSkillsByPlugin(inputs.plugins, inputs.skills).map((group) => {
    const pluginOn = !group.key || !offPlugins.has(group.key);
    const owner = group.key ? { key: group.key, name: group.name, on: pluginOn } : undefined;
    return {
      ...(group.key ? { key: group.key } : {}),
      name: group.name,
      description: group.description,
      on: pluginOn,
      skills: group.skills.map((skill) => {
        const ownOn = !offSkills.has(skill.key);
        return { skill, ownOn, ...(owner ? { plugin: owner } : {}), on: ownOn && pluginOn, reach: inputs.reach.get(skill.path) ?? null };
      }),
    };
  });
  const byName = new Map(inputs.plugins.map((plugin) => [plugin.name, plugin]));
  const connectors = Object.keys(inputs.connectors).sort((a, b) => a.localeCompare(b)).map((name) => {
    const origin = inputs.connectorSources[name];
    const source = origin ? byName.get(origin) : undefined;
    const plugin = source ? { key: source.key, name: source.name, on: !offPlugins.has(source.key) } : undefined;
    const ownOn = !offConnectors.has(name);
    return { name, config: inputs.connectors[name], ...(origin ? { origin } : {}), ownOn, ...(plugin ? { plugin } : {}), on: ownOn && (plugin?.on ?? true) };
  });
  const reachingSkills = plugins.flatMap((plugin) => plugin.skills).filter((entry) => entry.reach)
    .sort((a, b) => a.skill.name.localeCompare(b.skill.name));
  const connectionSkills = reachingSkills.filter((entry) => entry.reach?.connection);
  return { plugins, connectors, reachingSkills, connectionSkills };
}

// ---------- switches ----------

function setMembership(list: string[], ids: string[], on: boolean): string[] {
  const set = new Set(list);
  for (const id of ids) {
    if (on) set.delete(id);
    else set.add(id);
  }
  return [...set];
}

export function setPluginsOn(settings: ToggleSettings, keys: string[], on: boolean): void {
  settings.ignoredAgentPluginKeys = setMembership(settings.ignoredAgentPluginKeys ?? [], keys, on);
}

export function setSkillsOn(settings: ToggleSettings, keys: string[], on: boolean): void {
  settings.ignoredSkillKeys = setMembership(settings.ignoredSkillKeys ?? [], keys, on);
}

export function setConnectorsOn(settings: ToggleSettings, names: string[], on: boolean): void {
  settings.disabledConnectorNames = setMembership(settings.disabledConnectorNames ?? [], names, on);
}
