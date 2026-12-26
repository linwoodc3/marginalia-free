import { existsSync, readFileSync } from 'fs';
import { readdir, readFile, realpath, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import { parse as parseYaml } from 'yaml';
import type { PermissionProfile } from '../types';
import { isNewerRelease, normalizeReleaseDate, normalizeReleaseVersion } from './releaseRecency';
import { artifactGuidesForPrompt } from './skillArtifactGuides';
import { SKILL_READ_GUIDANCE } from './textFileReader';

import { t } from '../i18n/t';
import skillTiers from './skillTiers.json';

export interface SkillInfo {
  name: string;
  description: string;
  /** Absolute path to SKILL.md — handed to the agent so it can read the full skill itself when one looks relevant, instead of every skill's full body being dumped into every prompt. */
  path: string;
  /** Which configured/auto-detected folder this came from — shown in Settings so a folder with zero skills is visibly distinguishable from one that was never scanned. */
  sourceFolder: string;
  /**
   * Full SKILL.md source — already read once here to parse frontmatter, so
   * keeping it costs nothing extra. Needed because "Read Only" and "Vault"
   * permission profiles set OpenCode's `external_directory` to `deny`
   * (see openCodeBridge.ts's permissionConfigFor), and a skill's real path
   * is almost always outside the vault (`~/.claude/skills`, `~/.codex/skills`,
   * or any user-added folder) — telling the agent to "read {path} yourself"
   * under those two profiles just fails. skillIndexForPrompt uses this to
   * inline the content instead, for exactly those two profiles.
   */
  body: string;
  /** Stable selection/deduplication identity. Skills with matching frontmatter descriptions intentionally share a key. */
  key: string;
  /** `metadata.updated` (or top-level `updated`) as YYYY-MM-DD — decides which copy wins when the same skill is found twice. */
  updated?: string;
  /** `metadata.version` (or top-level `version`) — the tie-breaker when dates are missing or equal. */
  version?: string;
}

/**
 * Marginalia owns these formats end to end through bundled doc-tools.cjs.
 * Loading a same-named external skill adds slower, conflicting workflows
 * (and may ask for Python or an office converter Marginalia does not use).
 */
const MARGINALIA_NATIVE_FORMAT_SKILL_NAMES = new Set(['docx', 'xlsx', 'pptx', 'pdf']);

export function isMarginaliaNativeFormatSkill(skillName: string): boolean {
  const normalized = skillName.trim().toLocaleLowerCase();
  const finalSegment = normalized.split(':').pop() ?? normalized;
  return MARGINALIA_NATIVE_FORMAT_SKILL_NAMES.has(finalSegment);
}

/**
 * Real, existing conventions on this machine (and by extension, most
 * Claude Code / Codex users') — checked for existence, never assumed
 * present. `~/.claude/skills` entries are commonly symlinks to a shared
 * skills repo elsewhere; `readdir`/`stat` follow symlinks by default, so
 * that resolves transparently with no special-casing needed here.
 */
export function autoDetectedSkillFolders(): string[] {
  const home = os.homedir();
  // ~/.agents/skills is the shared folder Codex and OpenCode both read; it is
  // listed so Settings shows (and can turn off) everything OpenCode can reach.
  return [path.join(home, '.claude', 'skills'), path.join(home, '.codex', 'skills'), path.join(home, '.agents', 'skills')];
}

async function dirExists(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

function parseFrontmatter(source: string): { name?: string; description?: string; updated?: string; version?: string } {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  try {
    const metadata = parseYaml(match[1]) as Record<string, unknown> | null;
    const name = typeof metadata?.name === 'string' ? metadata.name.trim() : undefined;
    const description = typeof metadata?.description === 'string' ? metadata.description.trim() : undefined;
    // Agent Skills keeps extra fields under `metadata`; accept top-level too for hand-written skills.
    const nested = metadata?.metadata && typeof metadata.metadata === 'object' ? (metadata.metadata as Record<string, unknown>) : {};
    const updated = normalizeReleaseDate(nested.updated ?? metadata?.updated);
    const version = normalizeReleaseVersion(nested.version ?? metadata?.version);
    return { name, description, updated, version };
  } catch {
    return {};
  }
}

function normalizeDescription(description: string): string {
  return description.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function skillKeyFor(description: string | undefined, skillPath: string): string {
  const normalized = description ? normalizeDescription(description) : '';
  return normalized ? `description:${normalized}` : `path:${path.resolve(skillPath)}`;
}

/** A folder's immediate subdirectories, each checked for a SKILL.md — and one level deeper too, since some skill libraries namespace by plugin (`plugin-name/skill-name/SKILL.md`). */
export async function scanFolder(folder: string): Promise<SkillInfo[]> {
  if (!(await dirExists(folder))) return [];
  const found: SkillInfo[] = [];

  const tryLoad = async (dir: string): Promise<boolean> => {
    const skillFile = path.join(dir, 'SKILL.md');
    let source: string;
    try {
      source = await readFile(skillFile, 'utf8');
    } catch {
      return false;
    }
    // Older Free bundles used SKILL.md files as Pro advertisements. They are
    // not executable methods and must not enter the Skills menu or load tool.
    if (source.includes('<!-- marginalia-pro-stub -->')) return false;
    const { name, description, updated, version } = parseFrontmatter(source);
    found.push({
      name: name || path.basename(dir),
      description: description || t('(no description in frontmatter)'),
      path: skillFile,
      sourceFolder: folder,
      body: source,
      key: skillKeyFor(description, skillFile),
      ...(updated ? { updated } : {}),
      ...(version ? { version } : {}),
    });
    return true;
  };

  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const subDir = path.join(folder, entry.name);
    if (!(await dirExists(subDir))) continue; // a symlink to a non-directory
    const hasSkill = await tryLoad(subDir);
    if (hasSkill) continue;
    // One level deeper for plugin-namespaced layouts (plugin/skill/SKILL.md).
    let nested;
    try {
      nested = await readdir(subDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const inner of nested) {
      if (!inner.isDirectory() && !inner.isSymbolicLink()) continue;
      const innerDir = path.join(subDir, inner.name);
      if (await dirExists(innerDir)) await tryLoad(innerDir);
    }
  }

  return found;
}

/** Live-scanned every call, same "never stale" rule as vaultCapabilities.ts — skills get added/edited on disk and the next new conversation should just see them. */
/**
 * The knowledge-work plugin suite Marginalia ships with (knowledge-work,
 * productivity, review-coordination, research-evidence, analytic-rigor,
 * writing-deliverables, translation) — each a real Claude Code plugin root
 * with its skills one level down at `<plugin>/skills/<name>/SKILL.md`, the
 * same convention agentCapabilityRegistry.ts's activeClaudePluginRoots
 * uses for any other installed plugin. Returns one skills dir per plugin
 * listed in the suite's own registry.json, so a plugin added to the suite
 * is picked up without a code change here.
 *
 * Listed FIRST by every discoverSkills caller, so if the user ALSO has the
 * same suite installed in ~/.claude/plugins, the identical descriptions
 * give identical skill keys and discoverSkills' dedupe keeps exactly one
 * copy rather than showing the agent two. (This replaced a standalone
 * marginalia-analyst-skills bundle whose skills were merged into the
 * suite's analytic-rigor/research-evidence plugins — keeping both would
 * have surfaced near-duplicate skills under different names.)
 */
export function marginaliaBundledSkillsDirs(pluginDir: string, excludedPluginNames: Iterable<string> = []): string[] {
  // Skills that ship inside the plugin itself, such as the updater.
  const own = path.join(pluginDir, 'skills');
  return [...(existsSync(own) ? [own] : []), ...suiteSkillsDirs(pluginDir, excludedPluginNames)];
}

function suiteSkillsDirs(pluginDir: string, excludedPluginNames: Iterable<string>): string[] {
  return marginaliaBundledPluginRoots(pluginDir, excludedPluginNames).map((root) => path.join(root, 'skills'));
}

/**
 * Root folder of each plugin in the suite Marginalia ships. A bundled plugin
 * outranks an installed plugin of the same name (~/.claude/plugins,
 * ~/.codex/plugins), whatever either copy's date says.
 */
export function marginaliaBundledPluginRoots(pluginDir: string, excludedPluginNames: Iterable<string> = []): string[] {
  const suiteRoot = path.join(pluginDir, 'knowledge-work-suite');
  const excluded = new Set([...excludedPluginNames].map(skillNameKey));
  try {
    const registry = JSON.parse(readFileSync(path.join(suiteRoot, 'registry.json'), 'utf8')) as { plugins?: { id?: unknown; path?: unknown }[] };
    return (registry.plugins ?? [])
      // A plugin turned off in Settings is off in its bundled copy too.
      .filter((p) => !excluded.has(skillNameKey(typeof p.id === 'string' ? p.id : typeof p.path === 'string' ? path.basename(p.path) : '')))
      .map((p) => (typeof p.path === 'string' ? path.join(suiteRoot, p.path) : null))
      .filter((p): p is string => p !== null);
  } catch {
    // Suite not bundled (dev checkout without it, or a stripped install) —
    // no bundled skills, not an error; ~/.claude/plugins discovery still runs.
    return [];
  }
}

function skillNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/**
 * Two skills are the same skill when they share a description key OR a name:
 * the agent calls skills by name, so two entries with one name are ambiguous
 * even when an edited description makes their keys differ (e.g. an older
 * suite copy reachable through ~/.codex/plugins next to the current one).
 * A copy from one of `bundledFolders` (Marginalia's own) always wins over a
 * copy from anywhere else. Otherwise the copy with the newer `updated` date
 * (then version) wins and takes the slot of the group's first copy; when
 * recency cannot be proven, folder priority decides as before. Ignoring any
 * copy's key hides the whole group, so a duplicate cannot resurface a skill
 * the user turned off.
 */
export async function discoverSkills(
  extraFolders: string[],
  ignoredSkillKeys: string[] = [],
  excludedRealDirs: ReadonlySet<string> = new Set(),
  bundledFolders: ReadonlySet<string> = new Set(),
): Promise<SkillInfo[]> {
  // Explicit/plugin folders come first so their copy wins deduplication over
  // a standalone duplicate in an auto-detected folder when recency is unknown.
  const folders = [...new Set([...extraFolders.filter((f) => f.trim()), ...autoDetectedSkillFolders()])];
  const results = await Promise.all(folders.map(scanFolder));
  const ignored = new Set(ignoredSkillKeys);
  const groups: { winner: SkillInfo; ignored: boolean }[] = [];
  const groupByKey = new Map<string, number>();
  const groupByName = new Map<string, number>();
  for (const skill of results.flat()) {
    if (isMarginaliaNativeFormatSkill(skill.name)) continue;
    if (excludedRealDirs.size > 0 && excludedRealDirs.has(await realDirOf(skill))) continue;
    const nameKey = skillNameKey(skill.name);
    const index = groupByKey.get(skill.key) ?? groupByName.get(nameKey);
    if (index === undefined) {
      groupByKey.set(skill.key, groups.length);
      groupByName.set(nameKey, groups.length);
      groups.push({ winner: skill, ignored: ignored.has(skill.key) });
      continue;
    }
    const group = groups[index];
    groupByKey.set(skill.key, index);
    groupByName.set(nameKey, index);
    if (ignored.has(skill.key)) group.ignored = true;
    const bundled = bundledFolders.has(skill.sourceFolder);
    const winnerBundled = bundledFolders.has(group.winner.sourceFolder);
    if (bundled !== winnerBundled ? bundled : isNewerRelease(skill, group.winner)) group.winner = skill;
  }
  return groups.filter((group) => !group.ignored).map((group) => group.winner);
}

export interface SkillSources {
  /** Folders whose skills may be offered, in priority order. */
  enabledFolders: string[];
  /** Skill folders of plugins turned off in Settings, including Marginalia's bundled copy of them. */
  disabledFolders: string[];
  /** Marginalia's own skill folders (enabled ones): their copy of a skill outranks any same-named copy elsewhere. */
  bundledFolders?: string[];
}

/** Where a session's skills come from: the bundled suite (minus turned-off plugins), installed plugins, and Settings folders. */
export function skillSourcesFor(
  pluginDir: string,
  capabilities: { skillFolders: string[]; disabledPlugins?: { name: string; skillFolder?: string }[] },
  settingsFolders: string[],
  vaultPath?: string,
): SkillSources {
  const disabledPlugins = capabilities.disabledPlugins ?? [];
  const enabledBundled = marginaliaBundledSkillsDirs(pluginDir, disabledPlugins.map((plugin) => plugin.name));
  const offBundled = marginaliaBundledSkillsDirs(pluginDir).filter((dir) => !enabledBundled.includes(dir));
  return {
    enabledFolders: [...enabledBundled, ...capabilities.skillFolders, ...settingsFolders, ...(vaultPath ? [path.join(vaultPath, t('Marginalia Skills')), path.join(vaultPath, '.agents', 'skills')] : [])],
    disabledFolders: [...offBundled, ...disabledPlugins.flatMap((plugin) => (plugin.skillFolder ? [plugin.skillFolder] : []))],
    bundledFolders: enabledBundled,
  };
}

async function realDirOf(skill: SkillInfo): Promise<string> {
  const dir = path.dirname(skill.path);
  try {
    return await realpath(dir);
  } catch {
    return path.resolve(dir);
  }
}

/**
 * Real locations of every skill that belongs to a turned-off plugin. A skill
 * is identified by where its files really live, so a turned-off plugin's
 * skill stays off even when another folder links to it (OpenCode's own
 * ~/.config/opencode/skills commonly holds symlinks into a plugin suite).
 */
async function disabledRealDirs(sources: SkillSources): Promise<Set<string>> {
  const copies = (await Promise.all([...new Set(sources.disabledFolders)].map(scanFolder))).flat();
  return new Set(await Promise.all(copies.map(realDirOf)));
}

/**
 * What a key unlocks among the skills Marginalia ships: `pro` (every paid key), `manager`
 * (Manage and Team). Set once at start-up from the license; with nothing set, every skill
 * is offered. A skill the person installed or wrote is never locked, whatever its name.
 */
export interface SkillEntitlement { pro: boolean; manager: boolean }
let skillEntitlement: SkillEntitlement | null = null;
export function setSkillEntitlement(entitlement: SkillEntitlement | null): void { skillEntitlement = entitlement; }

const PRO_SKILL_NAMES = new Set(skillTiers.pro.map(skillNameKey));
const MANAGER_SKILL_NAMES = new Set(skillTiers.manager.map(skillNameKey));

/** Which key a bundled skill needs: `manager` (Manage or Team), `pro` (any Pro key), or null (every plan). */
export function skillTier(name: string): 'manager' | 'pro' | null {
  const key = skillNameKey(name);
  return MANAGER_SKILL_NAMES.has(key) ? 'manager' : PRO_SKILL_NAMES.has(key) ? 'pro' : null;
}

/** Names of the shipped skills the current key does not unlock, grouped by what they need. */
export function lockedSkillNames(entitlement: SkillEntitlement | null = skillEntitlement): { pro: string[]; manager: string[] } {
  if (!entitlement) return { pro: [], manager: [] };
  return {
    pro: entitlement.pro ? [] : [...skillTiers.pro],
    manager: entitlement.manager ? [] : [...skillTiers.manager],
  };
}

function skillUnlocked(skill: SkillInfo): boolean {
  if (!skillEntitlement) return true;
  const tier = skillTier(skill.name);
  return tier === null || (tier === 'manager' ? skillEntitlement.manager : skillEntitlement.pro);
}

/** Real folders of the shipped skills this key does not unlock, left out before copies are compared so a skill you own with the same name stays. */
async function lockedBundledDirs(bundledFolders: ReadonlySet<string>): Promise<Set<string>> {
  if (!skillEntitlement) return new Set();
  const shipped = (await Promise.all([...bundledFolders].map(scanFolder))).flat();
  return new Set(await Promise.all(shipped.filter((skill) => !skillUnlocked(skill)).map(realDirOf)));
}

/** Every skill offered by these sources (on or off in Settings), minus skills of turned-off plugins and skills the key does not unlock — what the Skills menu lists. */
export async function discoverSkillsFromSources(sources: SkillSources, ignoredSkillKeys: string[] = []): Promise<SkillInfo[]> {
  const bundled = new Set(sources.bundledFolders ?? []);
  const excluded = new Set([...(await disabledRealDirs(sources)), ...(await lockedBundledDirs(bundled))]);
  return discoverSkills(sources.enabledFolders, ignoredSkillKeys, excluded, bundled);
}

export interface SkillAccess {
  /** Skills that are on, deduplicated — what the prompt lists. */
  skills: SkillInfo[];
  /** The only skill names OpenCode's skill tool may load this session. */
  allowedSkillNames: string[];
  /** Folders (and their real paths) of every skill copy that is off; OpenCode may not read inside them. */
  blockedSkillDirs: string[];
}

/**
 * One decision for prompt, OpenCode skill tool and OpenCode read tool, so a
 * skill turned off (directly, or via its plugin) is off everywhere. A copy
 * is blocked unless a skill with its name is on: name is the identity the
 * agent calls a skill by, so an older duplicate of an enabled skill is not
 * blocked by name, it just never wins. The exception is a copy outranked by
 * Marginalia's bundled one: it is blocked too, so the agent cannot read the
 * local copy's (different) instructions or references by path.
 */
export async function resolveSkillAccess(sources: SkillSources, ignoredSkillKeys: string[] = []): Promise<SkillAccess> {
  const skills = await discoverSkillsFromSources(sources, ignoredSkillKeys);
  const allowed = new Set(skills.map((skill) => skillNameKey(skill.name)));
  const bundledFolders = new Set(sources.bundledFolders ?? []);
  const bundledWinners = new Map<string, string>();
  for (const skill of skills) {
    if (bundledFolders.has(skill.sourceFolder)) bundledWinners.set(skillNameKey(skill.name), await realDirOf(skill));
  }
  const folders = [...new Set([...sources.enabledFolders, ...autoDetectedSkillFolders(), ...sources.disabledFolders].filter((f) => f.trim()))];
  const everyCopy = (await Promise.all(folders.map(scanFolder))).flat();
  const blocked = new Set<string>();
  for (const copy of everyCopy) {
    const winnerDir = bundledWinners.get(skillNameKey(copy.name));
    // A link to the bundled copy itself (OpenCode's skills folder) is the winner, not a rival.
    if (winnerDir !== undefined ? (await realDirOf(copy)) === winnerDir : allowed.has(skillNameKey(copy.name))) continue;
    const dir = path.dirname(copy.path);
    blocked.add(dir);
    // Skill folders are often symlinks; block the target path too.
    try {
      blocked.add(await realpath(dir));
    } catch {
      // Unresolvable link — the link path itself is still blocked.
    }
  }
  return { skills, allowedSkillNames: skills.map((skill) => skill.name), blockedSkillDirs: [...blocked] };
}

/**
 * A compact index, not full skill bodies, for `fullComputer` — that
 * profile's agent has ordinary file-read access anywhere (see
 * openCodeBridge.ts's permissionConfigFor: `external_directory: 'allow'`),
 * so it can open a skill's SKILL.md itself once it looks relevant, same
 * progressive-disclosure principle Claude Code's own Skill tool uses.
 *
 * `readOnly` and `vault` are different: both set `external_directory:
 * 'deny'`, and a skill's real path is almost always outside the vault —
 * telling that agent to "read {path} yourself" fails outright (confirmed:
 * this is the concrete cause of a skill-read failure report). Since the
 * frontmatter parse already read the full file, inlining it here costs no
 * extra I/O and is the only way the feature works under those two
 * profiles at all.
 */
/**
 * How the agent learns which skills exist. With Marginalia's tool server
 * (every normal session), the names and one-line descriptions are in the
 * marginalia_load_skill tool and a skill's full text is loaded only when a
 * request needs it. Pasting every skill's full text into the instructions,
 * as Read Only and Vault used to, sent about 1.4 MB (some 350,000 tokens)
 * with every message for a typical install (measured 2026-10-17): more than
 * most models' whole context, and slow and costly for every provider.
 */
export function skillIndexForPrompt(skills: SkillInfo[], profile: PermissionProfile, options: { loadTool?: boolean } = {}): string {
  if (skills.length === 0) {
    return 'No custom skills were found in the configured skill folders (Settings → Marginalia → Skills). Proceed without them.';
  }
  const playbooks = 'When a task matches one, follow it: these are the user\'s own deliberately-authored playbooks for exactly this kind of work, not optional background reading.';
  if (options.loadTool !== false) {
    return (
      `${skills.length} skill${skills.length === 1 ? ' is' : 's are'} available. ` +
      (skills.length > 50
        ? 'There are too many to list: when a request might match one, call marginalia_load_skill with query (words from the request) to find it, then with its name to load it. '
        : 'Their names and one-line descriptions are listed in the marginalia_load_skill tool. When a request matches one, call marginalia_load_skill with its name and follow what it returns. ') +
      `${playbooks} ` +
      SKILL_READ_GUIDANCE +
      artifactGuidesForPrompt(skills)
    );
  }
  // No tool server (a misconfigured install): a short index; Full Computer can read the files.
  const lines = skills.map((s) => `- ${s.name}: ${s.description.replace(/\s+/g, ' ').slice(0, 160)}${profile === 'fullComputer' ? ` (read ${s.path})` : ''}`);
  return (
    `${skills.length} skill${skills.length === 1 ? '' : 's'} available:\n${lines.join('\n')}\n\n` +
    (profile === 'fullComputer' ? `${SKILL_READ_GUIDANCE} ` : 'Their full instructions cannot be loaded in this session; follow the description and say so if more detail is needed. ') +
    playbooks +
    artifactGuidesForPrompt(skills)
  );
}
