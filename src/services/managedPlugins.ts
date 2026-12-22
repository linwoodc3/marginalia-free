import { toText } from './toText';
import { execFile } from 'child_process';
import { isPersonalEdition } from '../license/gate';
import { mkdir, mkdtemp, readFile, writeFile, rename, rm, readdir, lstat, realpath } from 'fs/promises';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { augmentedPath } from '../agent/runtimeDetector';

import { t } from '../i18n/t';
interface RegistryEntry { name: string; source: unknown; [key: string]: unknown }
type PluginFormat = 'claude' | 'codex';
interface Registry { name: string; plugins: RegistryEntry[]; format?: PluginFormat }
interface Marketplace { name: string; source: string; autoUpdate: boolean; updatedAt: number; format?: PluginFormat }
interface Installed { id: string; marketplace: string; name: string; version: string; warnings: string[]; format?: PluginFormat; parentPlugin?: string; skill?: string }
interface State { version: 1; marketplaces: Marketplace[]; installed: Installed[]; migratedFrom?: string[] }
export interface ManagedPluginCommandResult { message: string; changed: boolean }
/** What Settings shows for each connected marketplace: its plugins and which are installed. */
export interface MarketplaceOverview {
  name: string;
  source: string;
  autoUpdate: boolean;
  updatedAt: number;
  plugins: { id: string; name: string; description: string; category: string; installed: boolean; version?: string }[];
}
export interface ManagedPluginIO {
  cwd?: string;
  storage?: Record<PluginFormat, string>;
  download?: (url: string) => Promise<Uint8Array>;
  git?: (args: string[]) => Promise<void>;
}

const HELP = [
  '/plugin marketplace add <owner/repo, git URL, registry URL, or local folder>',
  '/plugin marketplace list',
  '/plugin marketplace update [marketplace]',
  '/plugin marketplace auto-update <marketplace> on|off',
  '/plugin marketplace remove <marketplace>',
  '/plugin install <plugin>@<marketplace>',
  '/plugin skills <plugin>@<marketplace>',
  '/plugin install <plugin>@<marketplace> --skill <skill-folder>',
  'Individual skills have their own IDs in /plugin list; use those IDs to update or uninstall them.',
  '/plugin update [plugin@marketplace]',
  '/plugin uninstall <plugin>@<marketplace>',
  '/plugin list',
  'Automatic updates run at startup and before new conversations, at most once an hour.',
  'Plugins are ready-made packs of skills (saved how-tos), connectors (links to other apps) and commands (/ shortcuts); a marketplace is a catalog of plugins, like an app store. You can do all of this in Settings → Plugin marketplaces too.',
  'Skills, commands and connectors from plugins work in Marginalia. Hooks (automatic actions at set moments), helper agents and code-editor settings are kept up to date but do not run.',
].join('\n');

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(t('Expected a JSON object.'));
  return value as Record<string, unknown>;
}
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(value)) throw new Error(t("Invalid plugin or marketplace name: {0}", String(value)));
  return value;
}
function registry(value: unknown, format?: PluginFormat): Registry {
  const raw = object(value);
  const name = identifier(raw.name);
  if (!Array.isArray(raw.plugins)) throw new Error(t('Marketplace must contain a plugins array.'));
  const names = new Set<string>();
  const plugins = raw.plugins.map((value) => {
    const entry = object(value);
    const name = identifier(entry.name);
    if (names.has(name)) throw new Error(t("Duplicate marketplace plugin: {0}", name));
    names.add(name);
    return { ...entry, name, source: entry.source };
  });
  return { name, plugins, ...(format ? { format } : {}) };
}
export function managedPluginStorage(home = os.homedir()): Record<PluginFormat, string> {
  return { claude: path.join(home, '.claude', 'plugins', 'marginalia'), codex: path.join(home, '.codex', 'plugins', 'marginalia') };
}
function inside(root: string, relative: string): string {
  if (!relative || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) throw new Error(t("Plugin path must stay inside its source: {0}", relative));
  const target = path.resolve(root, relative);
  const relation = path.relative(root, target);
  if (relation.startsWith('..') || path.isAbsolute(relation)) throw new Error(t('Plugin path escapes its source.'));
  return target;
}
async function exists(file: string): Promise<boolean> {
  try { await lstat(file); return true; } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}
/** Never dereference links from a downloaded bundle or copy Git internals. */
async function copyTree(source: string, target: string): Promise<void> {
  const info = await lstat(source);
  if (info.isSymbolicLink()) throw new Error(t("Plugin contains a symbolic link: {0}", source));
  if (info.isDirectory()) {
    await mkdir(target, { recursive: true });
    for (const name of await readdir(source)) {
      if (name === '.git') continue;
      await copyTree(path.join(source, name), path.join(target, name));
    }
  } else if (info.isFile()) {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await readFile(source), { mode: info.mode & 0o777 });
  } else throw new Error(t("Unsupported plugin file: {0}", source));
}
function localPath(source: string, cwd = process.cwd()): string | null {
  if (/^file:/i.test(source)) return fileURLToPath(source);
  if (source.startsWith('~/')) return path.join(os.homedir(), source.slice(2));
  return path.isAbsolute(source) || /^\.\.?[\\/]/.test(source) ? path.resolve(cwd, source) : null;
}
function gitSource(source: string): { url: string; ref?: string; subdir?: string } {
  if (/^[\w.-]+\/[\w.-]+$/.test(source)) return { url: `https://github.com/${source}.git` };
  if (/^https?:\/\/github\.com\//i.test(source)) {
    const url = new URL(source);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) throw new Error(t('GitHub source must include owner/repo.'));
    const ref = parts[2] === 'tree' || parts[2] === 'blob' ? decodeURIComponent(parts[3] ?? '') : undefined;
    const rest = parts.slice(4).join('/');
    const subdir = parts[2] === 'blob' ? rest.replace(/(?:\.claude-plugin|\.codex-plugin|\.agents\/plugins)\/marketplace\.json$/, '').replace(/\/$/, '') : rest;
    return { url: `https://github.com/${parts[0]}/${parts[1].replace(/\.git$/, '')}.git`, ...(ref ? { ref } : {}), ...(subdir ? { subdir } : {}) };
  }
  if (/^(?:https?:\/\/|ssh:\/\/|git@)[^\s]+$/.test(source)) return { url: source };
  throw new Error(t('Use owner/repo, a git URL, an HTTP registry URL, or an absolute/local folder path.'));
}

/** owner and repo of a GitHub git URL, or null for any other host. */
export function githubRepo(url: string): { owner: string; repo: string } | null {
  const match = url.match(/^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return match ? { owner: match[1], repo: match[2] } : null;
}

/** Unpacks a ZIP into `root` with the same safety rules for every source: no escaping paths, no links, bounded size. */
async function extractZip(bytes: Uint8Array, root: string, maxBytes: number): Promise<void> {
  const zip = await JSZip.loadAsync(bytes);
  let expanded = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name) throw new Error(t('Plugin ZIP contains an unsafe path.'));
    if ((Number(entry.unixPermissions) & 0o170000) === 0o120000) throw new Error(t('Plugin ZIP contains a symbolic link.'));
    const target = inside(root, entry.name.replace(/\/$/, ''));
    if (entry.dir) { await mkdir(target, { recursive: true }); continue; }
    const content = await entry.async('uint8array');
    expanded += content.length;
    if (expanded > maxBytes) throw new Error(t("Expanded plugin ZIP exceeds {0} MB.", Math.round(maxBytes / 1048576)));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, { mode: Number(entry.unixPermissions) & 0o777 || 0o644 });
  }
}

const GIT_MISSING = 'GIT_MISSING';

/** Marginalia owns these installs; native CLI registries and configuration are preserved. */
export class ManagedPluginManager {
  readonly installedRoot: string;
  readonly installedRoots: string[];
  private queue: Promise<unknown> = Promise.resolve();
  private lastRefresh = 0;
  constructor(readonly root: string, private io: ManagedPluginIO = {}) {
    this.installedRoot = path.join(root, 'installed');
    this.installedRoots = this.io.storage ? Object.values(this.io.storage).map((dir) => path.join(dir, 'installed')) : [this.installedRoot];
  }
  private installPath(installed: Pick<Installed, 'id' | 'format'>): string {
    return path.join(this.io.storage?.[installed.format ?? 'claude'] ?? this.root, 'installed', installed.id);
  }
  private cataloguePath(marketplace: Pick<Marketplace, 'name' | 'format'>): string {
    return path.join(this.io.storage?.[marketplace.format ?? 'claude'] ?? this.root, 'catalogues', `${marketplace.name}.json`);
  }
  /** Offline, non-destructive migration from the earlier vault-managed installation. */
  async migrateLegacy(legacyRoot: string): Promise<boolean> {
    return this.serialized(async () => {
      if (path.resolve(legacyRoot) === path.resolve(this.root) || !await exists(path.join(legacyRoot, 'state.json'))) return false;
      const legacyIdentity = path.resolve(legacyRoot);
      if ((await this.state()).migratedFrom?.includes(legacyIdentity)) return false;
      if (await exists(path.join(legacyRoot, '.lock'))) throw new Error(t('The old plugin store is locked; finish or recover its update before migrating.'));
      const legacy = await new ManagedPluginManager(legacyRoot).state();
      await this.transaction(async (state, stage, swaps) => {
        for (const marketplace of legacy.marketplaces) {
          const existing = state.marketplaces.find((item) => item.name === marketplace.name);
          if (existing) {
            if (existing.source !== marketplace.source) throw new Error(t("Cannot migrate marketplace {0}: another vault registered that name with a different source.", marketplace.name));
            continue;
          }
          state.marketplaces.push(marketplace);
          const source = path.join(legacyRoot, 'catalogues', `${marketplace.name}.json`);
          registry(JSON.parse(await readFile(source, 'utf8')));
          const destination = path.join(stage, `${marketplace.name}.json`);
          await copyTree(source, destination);
          swaps.set(this.cataloguePath(marketplace), destination);
        }
        for (const item of legacy.installed) {
          if (state.installed.some((installed) => installed.id === item.id)) continue;
          const source = path.join(legacyRoot, 'installed', item.id);
          const format = await this.formatFor(source, item.format ?? 'claude');
          const installed = { ...item, format };
          if (await exists(this.installPath(installed))) throw new Error(t("Migration destination already contains an unmanaged plugin: {0}", installed.id));
          const destination = await mkdtemp(path.join(stage, 'migrate-'));
          await copyTree(source, destination);
          state.installed.push(installed);
          swaps.set(this.installPath(installed), destination);
        }
        state.migratedFrom = [...(state.migratedFrom ?? []), legacyIdentity];
      });
      return true;
    });
  }
  private async formatFor(root: string, preferred: PluginFormat): Promise<PluginFormat> {
    if (await exists(path.join(root, `.${preferred}-plugin`, 'plugin.json'))) return preferred;
    if (await exists(path.join(root, '.codex-plugin', 'plugin.json'))) return 'codex';
    if (await exists(path.join(root, '.claude-plugin', 'plugin.json'))) return 'claude';
    if (await exists(path.join(root, 'plugin.json'))) {
      const portable = object(JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8')));
      const extensions = portable.extensions ? object(portable.extensions) : null;
      if (extensions && extensions['com.openai']) return 'codex';
      return preferred;
    }
    return preferred;
  }
  private async git(args: string[]): Promise<void> {
    if (this.io.git) return this.io.git(args);
    await new Promise<void>((resolve, reject) => {
      // Obsidian started from the Dock or Start menu does not get a terminal's PATH; look where Git is usually installed too.
      const pathValue = augmentedPath();
      execFile('git', ['-c', 'core.hooksPath=', ...args], {
        env: { ...process.env, PATH: pathValue, Path: pathValue, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' },
        timeout: 120000, maxBuffer: 1024 * 1024, windowsHide: true,
      }, (err) => {
        if (!err) return resolve();
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return reject(Object.assign(new Error(t('Git is not installed, or Obsidian cannot find it.')), { code: GIT_MISSING }));
        reject(new Error(t("Git could not fetch the plugin source ({0}). Check the address, and if the repository is private, that Git on this computer is signed in.", err.code ?? 'error')));
      });
    });
  }
  private async download(url: string): Promise<Uint8Array> {
    if (!/^https?:\/\//i.test(url)) throw new Error(t('Download URL must use HTTP or HTTPS.'));
    if (this.io.download) return this.io.download(url);
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(t("Marketplace download returned HTTP {0}.", response.status));
    return new Uint8Array(await response.arrayBuffer());
  }
  private async state(): Promise<State> {
    const file = path.join(this.root, 'state.json');
    if (!await exists(file)) return { version: 1, marketplaces: [], installed: [] };
    const value = object(JSON.parse(await readFile(file, 'utf8')));
    if (value.version !== 1 || !Array.isArray(value.marketplaces) || !Array.isArray(value.installed)) throw new Error(t('Managed plugin state is invalid; restore state.json from backup.'));
    if (value.migratedFrom !== undefined && (!Array.isArray(value.migratedFrom) || !value.migratedFrom.every((entry) => typeof entry === 'string'))) throw new Error(t('Invalid plugin migration record.'));
    for (const item of value.marketplaces) {
      const m = object(item);
      identifier(m.name);
      if (m.format !== undefined && !['claude', 'codex'].includes(toText(m.format))) throw new Error(t('Unknown marketplace storage format.'));
      if (typeof m.source !== 'string' || typeof m.autoUpdate !== 'boolean' || typeof m.updatedAt !== 'number' || !Number.isFinite(m.updatedAt)) throw new Error(t('Managed marketplace state is invalid.'));
    }
    for (const item of value.installed) {
      const p = object(item);
      identifier(p.name); identifier(p.marketplace);
      if (p.parentPlugin !== undefined) identifier(p.parentPlugin);
      if (p.skill !== undefined) identifier(p.skill);
      if ((p.parentPlugin === undefined) !== (p.skill === undefined)) throw new Error(t('Invalid individual skill record.'));
      if (p.format !== undefined && !['claude', 'codex'].includes(toText(p.format))) throw new Error(t('Unknown plugin storage format.'));
      if (p.id !== `${toText(p.name)}@${toText(p.marketplace)}` || typeof p.version !== 'string' || !Array.isArray(p.warnings) || !p.warnings.every((warning) => typeof warning === 'string')) throw new Error(t('Managed plugin identity is invalid.'));
    }
    return value as unknown as State;
  }
  private serialized<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }
  /** Stage all affected bundles, then publish together. Failed updates retain the last good install. */
  private async transaction<T>(run: (state: State, stage: string, swaps: Map<string, string | null>) => Promise<T>): Promise<T> {
    await mkdir(this.root, { recursive: true });
    const lock = path.join(this.root, '.lock');
    try { await mkdir(lock); } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(t('Another plugin update is in progress. If Obsidian crashed, remove the managed-plugins/.lock folder after closing Obsidian.'));
      throw err;
    }
    let stage: string | undefined;
    let preserveRecovery = false;
    const undo: { target: string; backup?: string; published: boolean }[] = [];
    try {
      stage = await mkdtemp(path.join(this.root, '.stage-'));
      const state = await this.state();
      const swaps = new Map<string, string | null>();
      const result = await run(state, stage, swaps);
      const stagedState = path.join(stage, 'state.json');
      await writeFile(stagedState, JSON.stringify(state, null, 2));
      swaps.set(path.join(this.root, 'state.json'), stagedState);
      for (const [target, source] of swaps) {
        await mkdir(path.dirname(target), { recursive: true });
        const backup = await exists(target) ? path.join(stage, `backup-${undo.length}`) : undefined;
        const operation = { target, backup, published: false };
        undo.push(operation);
        if (backup) await rename(target, backup);
        if (source) { await rename(source, target); operation.published = true; }
      }
      return result;
    } catch (err) {
      try {
        for (const operation of undo.reverse()) {
          if (operation.published) await rm(operation.target, { recursive: true, force: true });
          if (operation.backup && await exists(operation.backup)) await rename(operation.backup, operation.target);
        }
      } catch (rollbackError) {
        preserveRecovery = true;
        throw new Error(t("Plugin update failed and rollback could not finish. Backups are retained in {0}. Close Obsidian and restore them before removing .lock. {1}", stage, (rollbackError as Error).message));
      }
      throw err;
    } finally {
      if (!preserveRecovery) {
        if (stage) await rm(stage, { recursive: true, force: true });
        await rm(lock, { recursive: true, force: true });
      }
    }
  }
  /**
   * A copy of a git source. Git first (it also reaches private repositories
   * this computer is signed in to). For GitHub, when Git is missing or
   * cannot fetch, the public ZIP over HTTPS instead, so most people need no
   * Git at all. `sha` pins an exact commit either way.
   */
  private async checkout(source: string, stage: string, ref?: string, sha?: string): Promise<string> {
    const parsed = gitSource(source);
    const checkout = await mkdtemp(path.join(stage, 'git-'));
    const github = githubRepo(parsed.url);
    let gitError: Error | null = null;
    try {
      // No shell interpolation; ref/sha is a separate Git revision argument.
      await this.git(['clone', '--depth', '1', ...(ref || parsed.ref ? ['--branch', ref || parsed.ref!] : []), '--', parsed.url, checkout]);
      if (sha) {
        await this.git(['-C', checkout, 'fetch', '--depth', '1', 'origin', sha]);
        await this.git(['-C', checkout, 'checkout', '--detach', sha]);
      }
      return parsed.subdir ? inside(checkout, parsed.subdir) : checkout;
    } catch (err) {
      gitError = err as Error;
      if (!github) {
        if ((err as { code?: string }).code === GIT_MISSING) throw new Error(t('This source needs Git, which is not installed or not found. Install Git, or use a GitHub address, a marketplace.json link or a local folder instead.'));
        throw err;
      }
    }
    await rm(checkout, { recursive: true, force: true });
    const archive = await mkdtemp(path.join(stage, 'github-'));
    try {
      const bytes = await this.download(`https://codeload.github.com/${github.owner}/${github.repo}/zip/${encodeURIComponent(sha || ref || parsed.ref || 'HEAD')}`);
      await extractZip(bytes, archive, 200 * 1024 * 1024);
    } catch (zipError) {
      const missing = (gitError as { code?: string } | null)?.code === GIT_MISSING;
      throw new Error(missing
        ? t("Could not download {0}/{1} from GitHub ({2}). If it is private, install Git and sign in to GitHub on this computer, or use a local folder.", github.owner, github.repo, (zipError as Error).message.replace(/\.$/, ''))
        : `${gitError?.message ?? t('Git failed.')} Downloading it from GitHub also failed: ${(zipError as Error).message}`);
    }
    // GitHub wraps the files in one <repo>-<ref> folder.
    const top = (await readdir(archive, { withFileTypes: true })).filter((entry) => entry.isDirectory());
    const root = top.length === 1 ? path.join(archive, top[0].name) : archive;
    return parsed.subdir ? inside(root, parsed.subdir) : root;
  }
  private async fetchMarketplace(source: string, stage: string): Promise<{ registry: Registry; root?: string }> {
    const local = localPath(source, this.io.cwd);
    if (local) {
      const info = await lstat(local);
      const file = info.isDirectory() ? await this.registryFile(local) : local;
      const codex = /(?:^|[\\/])\.agents[\\/]plugins[\\/]marketplace\.json$/.test(file) || /(?:^|[\\/])\.codex-plugin[\\/]marketplace\.json$/.test(file);
      const root = this.marketplaceRoot(file);
      return { registry: registry(JSON.parse(await readFile(file, 'utf8')), codex ? 'codex' : 'claude'), root };
    }
    if (/^https?:\/\//i.test(source) && /\.json(?:[?#]|$)/i.test(source) && !/^https?:\/\/github\.com\//i.test(source)) {
      return { registry: registry(JSON.parse(new TextDecoder().decode(await this.download(source))), source.includes('/.agents/plugins/') || source.includes('/.codex-plugin/') ? 'codex' : 'claude') };
    }
    const root = await this.checkout(source, stage);
    const file = await this.registryFile(root);
    return { registry: registry(JSON.parse(await readFile(file, 'utf8')), file.includes(`${path.sep}.agents${path.sep}`) || file.includes(`${path.sep}.codex-plugin${path.sep}`) ? 'codex' : 'claude'), root: this.marketplaceRoot(file) };
  }
  private marketplaceRoot(file: string): string {
    const parent = path.dirname(file);
    if (path.basename(parent) === 'plugins' && path.basename(path.dirname(parent)) === '.agents') return path.dirname(path.dirname(parent));
    return ['.claude-plugin', '.codex-plugin'].includes(path.basename(parent)) ? path.dirname(parent) : parent;
  }
  private async registryFile(root: string): Promise<string> {
    for (const parts of [['.claude-plugin', 'marketplace.json'], ['.agents', 'plugins', 'marketplace.json'], ['.codex-plugin', 'marketplace.json']]) {
      const file = path.join(root, ...parts);
      if (await exists(file)) return file;
    }
    if (['.claude-plugin', '.codex-plugin'].includes(path.basename(root)) || path.basename(root) === 'plugins' && path.basename(path.dirname(root)) === '.agents') {
      const file = path.join(root, 'marketplace.json');
      if (await exists(file)) return file;
    }
    throw new Error(t('Source has no .claude-plugin/marketplace.json or .agents/plugins/marketplace.json registry.'));
  }
  private async pluginSource(entry: RegistryEntry, marketplaceRoot: string | undefined, stage: string): Promise<string> {
    if (typeof entry.source === 'string') {
      if (!marketplaceRoot) throw new Error(t('Relative plugin sources need a marketplace repository or local folder, not a registry-only URL.'));
      const target = inside(marketplaceRoot, entry.source);
      const actual = await realpath(target);
      const root = await realpath(marketplaceRoot);
      const relative = path.relative(root, actual);
      if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(t('Plugin source link escapes its marketplace.'));
      return target;
    }
    const source = object(entry.source);
    if (source.source === 'local' && typeof source.path === 'string') return this.pluginSource({ ...entry, source: source.path }, marketplaceRoot, stage);
    if (source.source === 'github' || source.source === 'url' || source.source === 'git-subdir') {
      const url = source.source === 'github' ? source.repo : source.url;
      if (typeof url !== 'string') throw new Error(t('Plugin git source is missing its repository URL.'));
      const ref = typeof source.ref === 'string' ? source.ref : undefined;
      const sha = typeof source.sha === 'string' ? source.sha : undefined;
      if (sha && !/^[a-f0-9]{40}$/i.test(sha)) throw new Error(t('Pinned Git SHA must have 40 hexadecimal characters.'));
      const root = await this.checkout(url, stage, sha ? undefined : ref, sha);
      return source.source === 'git-subdir' ? inside(root, toText(source.path ?? '')) : root;
    }
    if (source.source === 'archive' && typeof source.url === 'string') {
      const bytes = await this.download(source.url);
      if (bytes.length > 50 * 1024 * 1024) throw new Error(t('Plugin ZIP exceeds 50 MB.'));
      const root = await mkdtemp(path.join(stage, 'zip-'));
      await extractZip(bytes, root, 100 * 1024 * 1024);
      return typeof source.path === 'string' ? inside(root, source.path) : root;
    }
    throw new Error(t("Plugin source type {0} is not supported. Use a relative folder, github, url, git-subdir, or archive source.", String(source.source)));
  }
  private async stageInstall(entry: RegistryEntry, marketplace: string, root: string | undefined, stage: string, state: State, swaps: Map<string, string | null>, skill?: string, listOnly = false): Promise<Installed> {
    const source = await this.pluginSource(entry, root, stage);
    let destination = await mkdtemp(path.join(stage, 'plugin-'));
    await copyTree(source, destination);
    const preferred = state.marketplaces.find((item) => item.name === marketplace)?.format ?? 'claude';
    const format = await this.formatFor(destination, preferred);
    let manifest: Record<string, unknown> | undefined;
    for (const directory of [`.${format}-plugin`, format === 'claude' ? '.codex-plugin' : '.claude-plugin']) {
      const file = path.join(destination, directory, 'plugin.json');
      if (await exists(file)) { manifest = object(JSON.parse(await readFile(file, 'utf8'))); break; }
    }
    if (!manifest && await exists(path.join(destination, 'plugin.json'))) manifest = object(JSON.parse(await readFile(path.join(destination, 'plugin.json'), 'utf8')));
    if (!manifest && entry.strict === false) {
      manifest = { name: entry.name, description: entry.description, version: entry.version };
      await mkdir(path.join(destination, '.claude-plugin'), { recursive: true });
      await writeFile(path.join(destination, '.claude-plugin', 'plugin.json'), JSON.stringify(manifest));
    }
    if (!manifest) throw new Error(t("Plugin {0} has no plugin.json manifest.", entry.name));
    if (manifest.name !== entry.name) throw new Error(t("Plugin manifest name does not match {0}.", entry.name));
    // Materialize manifest-declared paths into the conventions our runtime discovers.
    for (const field of ['skills', 'commands'] as const) {
      const declaration = manifest[field] ?? (entry.strict === false ? entry[field] : undefined);
      if (declaration === undefined) continue;
      const paths = Array.isArray(declaration) ? declaration : [declaration];
      for (const value of paths) {
        if (typeof value !== 'string') throw new Error(`${field} component paths must be strings.`);
        const component = inside(destination, value);
        if (component === path.join(destination, field)) continue;
        const info = await lstat(component);
        if (info.isDirectory()) {
          const componentCopy = await mkdtemp(path.join(stage, 'component-'));
          await copyTree(component, componentCopy);
          const target = field === 'skills' && await exists(path.join(componentCopy, 'SKILL.md'))
            ? path.join(destination, field, path.basename(component)) : path.join(destination, field);
          await copyTree(componentCopy, target);
        }
        else if (field === 'commands' && info.isFile()) await copyTree(component, path.join(destination, field, path.basename(component)));
        else throw new Error(t("Unsupported {0} component: {1}", field, value));
      }
    }
    if (listOnly) {
      const folder = path.join(destination, 'skills');
      const names: string[] = [];
      if (await exists(folder)) for (const name of await readdir(folder)) {
        if (await exists(path.join(folder, name, 'SKILL.md'))) names.push(name);
      }
      return { id: '', name: entry.name, marketplace, version: '', warnings: names.sort(), format };
    }
    if (skill) {
      identifier(skill);
      const selected = path.join(destination, 'skills', skill);
      if (!await exists(path.join(selected, 'SKILL.md'))) throw new Error(t("Skill {0} is not in {1}. Use /plugin skills {2}@{3}.", skill, entry.name, entry.name, marketplace));
      const isolated = await mkdtemp(path.join(stage, 'skill-'));
      await copyTree(selected, path.join(isolated, 'skills', skill));
      const name = identifier(`${entry.name}--skill--${skill}`);
      manifest = { name, version: manifest.version, description: t("Individual skill {0} from {1}", skill, entry.name) };
      await mkdir(path.join(isolated, `.${format}-plugin`), { recursive: true });
      await writeFile(path.join(isolated, `.${format}-plugin`, 'plugin.json'), JSON.stringify(manifest));
      destination = isolated;
    }
    const mcpFile = path.join(destination, '.mcp.json');
    let mcp = Object.create(null) as Record<string, unknown>;
    for (const file of [path.join(destination, 'mcp.json'), mcpFile]) {
      if (!await exists(file)) continue;
      const config = object(JSON.parse(await readFile(file, 'utf8')));
      const servers = config.mcpServers ?? config.servers ?? Object.fromEntries(Object.entries(config).filter(([key]) => key !== '$schema'));
      Object.assign(mcp, object(servers));
    }
    const mcpDeclaration = skill ? undefined : manifest.mcpServers ?? (entry.strict === false ? entry.mcpServers : undefined);
    if (mcpDeclaration !== undefined) {
      const configs = Array.isArray(mcpDeclaration) ? mcpDeclaration : [mcpDeclaration];
      for (const config of configs) {
        const loaded = typeof config === 'string' ? object(JSON.parse(await readFile(inside(destination, config), 'utf8'))) : object(config);
        Object.assign(mcp, loaded.mcpServers ? object(loaded.mcpServers) : loaded);
      }
    }
    for (const [name, value] of Object.entries(mcp)) {
      const config = object(value);
      if (typeof config.command !== 'string' && !Array.isArray(config.command) && typeof config.url !== 'string') throw new Error(t("MCP connector {0} needs a command or URL.", name));
      if (Array.isArray(config.command) && (!config.command.length || !config.command.every((arg) => typeof arg === 'string') || !config.command[0])) throw new Error(t("MCP connector {0} has an invalid command array.", name));
      if (config.args !== undefined && (!Array.isArray(config.args) || !config.args.every((arg) => typeof arg === 'string'))) throw new Error(t("MCP connector {0} has invalid arguments.", name));
    }
    if (Object.keys(mcp).length) await writeFile(mcpFile, JSON.stringify({ mcpServers: mcp }));
    const warnings: string[] = [];
    for (const [component, location] of [['hooks', 'hooks'], ['agents', 'agents'], ['LSP', '.lsp.json']] as const) {
      const field = component === 'LSP' ? 'lspServers' : component;
      if (manifest[field] || entry.strict === false && entry[field] || await exists(path.join(destination, location))) warnings.push(t("This plugin also includes {0}. Marginalia keeps them up to date but does not run them; its skills, commands and connectors work as usual.", ({ hooks: 'hooks (automatic actions at set moments)', agents: 'helper agents', LSP: 'code-editor settings' } as Record<string, string>)[component]));
    }
    if (!skill && (manifest.dependencies || entry.dependencies)) warnings.push(t('This plugin depends on other plugins, which are not installed automatically. Install each one it lists from the same marketplace.'));
    const installedName = skill ? identifier(`${entry.name}--skill--${skill}`) : entry.name;
    const id = `${installedName}@${marketplace}`;
    const installed = { id, name: installedName, ...(skill ? { parentPlugin: entry.name, skill } : {}), marketplace, version: typeof manifest.version === 'string' ? manifest.version : '', warnings, format };
    const previous = state.installed.find((item) => item.id === id);
    if (previous && (previous.parentPlugin !== installed.parentPlugin || previous.skill !== installed.skill)) throw new Error(t("Installation ID {0} is already used by a different package.", id));
    if ((!previous || this.installPath(previous) !== this.installPath(installed)) && await exists(this.installPath(installed))) throw new Error(t("Plugin destination already contains an unmanaged installation: {0}", id));
    if (previous && this.installPath(previous) !== this.installPath(installed)) swaps.set(this.installPath(previous), null);
    state.installed = [...state.installed.filter((item) => item.id !== id), installed];
    swaps.set(this.installPath(installed), destination);
    return installed;
  }
  private async update(state: State, stage: string, swaps: Map<string, string | null>, marketplace: Marketplace, only?: string): Promise<void> {
    const fetched = await this.fetchMarketplace(marketplace.source, stage);
    if (fetched.registry.name !== marketplace.name) throw new Error(t("Marketplace renamed from {0} to {1}; add it separately.", marketplace.name, fetched.registry.name));
    const targets = state.installed.filter((item) => item.marketplace === marketplace.name && (!only || item.id === only));
    for (const installed of targets) {
      const entry = fetched.registry.plugins.find((item) => item.name === (installed.parentPlugin ?? installed.name));
      if (!entry) throw new Error(t("Installed plugin {0} was removed from the registry. The existing installation is retained.", installed.id));
      await this.stageInstall(entry, marketplace.name, fetched.root, stage, state, swaps, installed.skill);
    }
    const cache = path.join(stage, `${marketplace.name}.json`);
    await writeFile(cache, JSON.stringify(fetched.registry));
    swaps.set(this.cataloguePath(marketplace), cache);
    marketplace.updatedAt = Date.now();
  }
  /** Read-only listing for Settings, from the cached catalogues (no network). */
  async overview(): Promise<MarketplaceOverview[]> {
    const state = await this.state();
    const result: MarketplaceOverview[] = [];
    for (const marketplace of state.marketplaces) {
      let entries: RegistryEntry[] = [];
      try {
        entries = registry(JSON.parse(await readFile(this.cataloguePath(marketplace), 'utf8'))).plugins;
      } catch {
        // A missing catalogue shows as empty until the next update.
      }
      result.push({
        name: marketplace.name,
        source: marketplace.source,
        autoUpdate: marketplace.autoUpdate,
        updatedAt: marketplace.updatedAt,
        plugins: entries.map((entry) => {
          const id = `${entry.name}@${marketplace.name}`;
          const installed = state.installed.find((item) => item.id === id);
          return {
            id,
            name: entry.name,
            description: typeof entry.description === 'string' ? entry.description : '',
            category: typeof entry.category === 'string' ? entry.category : '',
            installed: Boolean(installed),
            ...(installed?.version ? { version: installed.version } : {}),
          };
        }),
      });
    }
    return result;
  }

  async refreshDue(now = Date.now()): Promise<string[]> {
    return this.serialized(async () => {
      if (now - this.lastRefresh < 3600000) return [];
      this.lastRefresh = now;
      const state = await this.state();
      const warnings: string[] = [];
      for (const marketplace of state.marketplaces.filter((item) => item.autoUpdate && now - item.updatedAt >= 3600000)) {
        try {
          await this.transaction(async (current, stage, swaps) => {
            const item = current.marketplaces.find((entry) => entry.name === marketplace.name)!;
            await this.update(current, stage, swaps, item);
          });
        } catch (err) { warnings.push(t("Could not update {0}: {1}", marketplace.name, (err as Error).message)); }
      }
      return warnings;
    });
  }
  async execute(text: string): Promise<ManagedPluginCommandResult> {
    const tokens = tokenizePluginCommand(text);
    return this.serialized(async () => {
      if (tokens.length === 1 || tokens[1] === 'help') return { message: HELP, changed: false };
      if (tokens[1] === 'list' && tokens.length === 2 || tokens[1] === 'marketplace' && tokens[2] === 'list' && tokens.length === 3) {
        const state = await this.state();
        if (tokens[1] === 'list') return { message: state.installed.map((item) => `${item.id}${item.version ? ` (${item.version})` : ''}${item.warnings.length ? `\n  ${item.warnings.join('\n  ')}` : ''}`).join('\n') || t('No managed plugins installed. Use /plugin marketplace add, then /plugin install.'), changed: false };
        const lines: string[] = [];
        for (const marketplace of state.marketplaces) {
          lines.push(`${marketplace.name} — automatic updates ${marketplace.autoUpdate ? 'on' : 'off'}`);
          const catalogue = registry(JSON.parse(await readFile(this.cataloguePath(marketplace), 'utf8')));
          lines.push(t("Available: {0}", catalogue.plugins.map((item) => `${item.name}@${marketplace.name}`).join(', ') || '(empty)'));
        }
        return { message: lines.join('\n') || t('No marketplaces added.'), changed: false };
      }
      return this.transaction(async (state, stage, swaps) => {
        if (tokens[1] === 'marketplace') {
          const action = tokens[2];
          const arg = tokens[3];
          if (action === 'add' && arg && tokens.length === 4) {
            const source = localPath(arg, this.io.cwd) ?? arg;
            const fetched = await this.fetchMarketplace(source, stage);
            if (state.marketplaces.some((item) => item.name === fetched.registry.name)) throw new Error(t("Marketplace {0} is already added. Use marketplace update or remove it first.", fetched.registry.name));
            const catalogue = path.join(stage, 'catalogue.json');
            await writeFile(catalogue, JSON.stringify(fetched.registry));
            // Public editions never update plugins in the background unless the person turns it on:
            // a marketplace plugin can carry commands that run, and Obsidian's policies forbid silent updates.
            const autoUpdate = isPersonalEdition();
            const marketplace = { name: fetched.registry.name, source, autoUpdate, updatedAt: Date.now(), format: fetched.registry.format };
            swaps.set(this.cataloguePath(marketplace), catalogue);
            state.marketplaces.push(marketplace);
            return { message: `Added ${fetched.registry.name}. Automatic updates are ${autoUpdate ? 'on' : `off (turn them on with /plugin marketplace auto-update ${fetched.registry.name} on)`}.\n${fetched.registry.plugins.length} plugins available. Use /plugin marketplace list, then /plugin install <plugin>@${fetched.registry.name}.`, changed: true };
          }
          const marketplace = state.marketplaces.find((item) => item.name === arg);
          if (action === 'update' && tokens.length <= 4) {
            if (arg && !marketplace) throw new Error(t("Marketplace {0} is not added.", arg));
            for (const item of marketplace ? [marketplace] : state.marketplaces) await this.update(state, stage, swaps, item);
            return { message: t('Marketplace listings and installed plugins updated. Start a new conversation to load changed connectors.'), changed: true };
          }
          if (!marketplace) throw new Error(`Marketplace ${arg ?? ''} is not added.
${HELP}`);
          if (action === 'auto-update' && tokens.length === 5 && ['on', 'off'].includes(tokens[4])) {
            marketplace.autoUpdate = tokens[4] === 'on';
            return { message: t("Automatic updates for {0}: {1}.", marketplace.name, tokens[4]), changed: true };
          }
          if (action === 'remove' && tokens.length === 4) {
            for (const item of state.installed.filter((entry) => entry.marketplace === arg)) swaps.set(this.installPath(item), null);
            state.installed = state.installed.filter((item) => item.marketplace !== arg);
            state.marketplaces = state.marketplaces.filter((item) => item.name !== arg);
            swaps.set(this.cataloguePath(marketplace), null);
            return { message: t("Removed {0} and its managed plugins. Start a new conversation to remove their connectors.", arg), changed: true };
          }
        } else if (['install', 'update', 'uninstall', 'skills'].includes(tokens[1]) && (tokens.length <= 3 || tokens[1] === 'install' && tokens.length === 5 && tokens[3] === '--skill')) {
          const id = tokens[2];
          if (tokens[1] === 'update' && !id) {
            for (const marketplace of state.marketplaces) await this.update(state, stage, swaps, marketplace);
            return { message: t('All managed plugins updated. Start a new conversation to load changed connectors.'), changed: true };
          }
          if (!id || !/^[^@]+@[^@]+$/.test(id)) throw new Error(t('Use a plugin id in the form name@marketplace.'));
          const [name, marketplaceName] = id.split('@'); identifier(name); identifier(marketplaceName);
          const marketplace = state.marketplaces.find((item) => item.name === marketplaceName);
          if (!marketplace) throw new Error(t("Marketplace {0} is not added.", marketplaceName));
          if (tokens[1] === 'uninstall') {
            if (!state.installed.some((item) => item.id === id)) throw new Error(`${id} is not installed.`);
            const installed = state.installed.find((item) => item.id === id)!;
            state.installed = state.installed.filter((item) => item.id !== id);
            swaps.set(this.installPath(installed), null);
            return { message: t("Uninstalled {0}. Start a new conversation to remove its connectors.", id), changed: true };
          }
          if (tokens[1] === 'update') {
            if (!state.installed.some((item) => item.id === id)) throw new Error(`${id} is not installed.`);
            await this.update(state, stage, swaps, marketplace, id);
            return { message: t("Updated {0}. Start a new conversation to load changed connectors.", id), changed: true };
          }
          const fetched = await this.fetchMarketplace(marketplace.source, stage);
          if (fetched.registry.name !== marketplaceName) throw new Error(t('Marketplace name changed.'));
          const entry = fetched.registry.plugins.find((item) => item.name === name);
          if (!entry) throw new Error(t("Plugin {0} is not in this marketplace.", id));
          const skill = tokens[3] === '--skill' ? identifier(tokens[4]) : undefined;
          const installed = await this.stageInstall(entry, marketplaceName, fetched.root, stage, state, swaps, skill, tokens[1] === 'skills');
          if (tokens[1] === 'skills') return { message: installed.warnings.join('\n') || t('This plugin has no skills.'), changed: false };
          if (skill) return { message: t("Installed skill {0} as {1}. Start a new conversation to use it. Supporting files are included; other plugin skills and connectors are not installed.", skill, installed.id), changed: true };
          return { message: t("Installed {0}. Its skills, commands and MCP connectors are available to new conversations.{1}", id, installed.warnings.length ? `\n${installed.warnings.join('\n')}` : ''), changed: true };
        }
        throw new Error(`Unknown plugin command.
${HELP}`);
      });
    });
  }
}

export function tokenizePluginCommand(text: string): string[] {
  const tokens: string[] = [];
  let token = '', quote = '', started = false;
  for (const char of text.trim()) {
    if (quote) { if (char === quote) quote = ''; else token += char; started = true; }
    else if (char === '"' || char === "'") { quote = char; started = true; }
    else if (/\s/.test(char)) { if (started) { tokens.push(token); token = ''; started = false; } }
    else { token += char; started = true; }
  }
  if (quote) throw new Error(t('Close the quote around the plugin source.'));
  if (started) tokens.push(token);
  if (tokens[0] !== '/plugin') throw new Error(t('Expected /plugin command.'));
  return tokens;
}
