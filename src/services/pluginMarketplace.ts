import type { App } from 'obsidian';
import JSZip from 'jszip';
import { readFile, stat } from 'fs/promises';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

import { t } from '../i18n/t';
const OBSIDIAN_COMMUNITY_PLUGIN_INDEX =
  'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json';
const BUILD_WITH_CLAUDE_MARKETPLACE =
  'https://raw.githubusercontent.com/davepoon/buildwithclaude/main/.claude-plugin/marketplace.json';

export interface PluginMarketplace {
  id: string;
  name: string;
  sourceUrl: string;
  kind: 'obsidian' | 'claude-code';
  custom?: boolean;
}

export interface MarketplacePlugin {
  id: string;
  name: string;
  marketplaceId: string;
  marketplaceName: string;
  kind: 'obsidian-plugin' | 'claude-code-plugin';
  author: string;
  description: string;
  repo: string;
  category: string;
  marketplaceUrl: string;
  installHint: string;
  installed: boolean;
  enabled: boolean;
}

export const PLUGIN_MARKETPLACES: PluginMarketplace[] = [
  {
    id: 'obsidian-community',
    name: 'Obsidian community plugins',
    sourceUrl: OBSIDIAN_COMMUNITY_PLUGIN_INDEX,
    kind: 'obsidian',
  },
  {
    id: 'buildwithclaude',
    name: 'Build with Claude',
    sourceUrl: BUILD_WITH_CLAUDE_MARKETPLACE,
    kind: 'claude-code',
  },
];

interface RawObsidianCommunityPlugin {
  id?: unknown;
  name?: unknown;
  author?: unknown;
  description?: unknown;
  repo?: unknown;
}

interface RawClaudeMarketplacePlugin {
  name?: unknown;
  description?: unknown;
  author?: unknown;
  homepage?: unknown;
  repository?: unknown;
  category?: unknown;
  keywords?: unknown;
}

interface ObsidianPluginRegistry {
  enabledPlugins?: Set<string>;
  manifests?: Record<string, unknown>;
}

export async function loadObsidianCommunityPlugins(app: App): Promise<MarketplacePlugin[]> {
  const res = await fetch(OBSIDIAN_COMMUNITY_PLUGIN_INDEX);
  if (!res.ok) throw new Error(t("Obsidian community plugin index returned HTTP {0}", res.status));

  const raw = await res.json() as unknown;
  if (!Array.isArray(raw)) throw new Error(t('Obsidian community plugin index did not return a plugin array.'));

  const registry = (app as unknown as { plugins?: ObsidianPluginRegistry }).plugins;
  const enabled = registry?.enabledPlugins ?? new Set<string>();
  const manifests = registry?.manifests ?? {};

  return (raw as RawObsidianCommunityPlugin[])
    .map((item) => normalizeObsidianCommunityPlugin(item, enabled, manifests))
    .filter((item): item is MarketplacePlugin => item !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadBuildWithClaudePlugins(): Promise<MarketplacePlugin[]> {
  return loadClaudeCodeMarketplace(PLUGIN_MARKETPLACES.find((m) => m.id === 'buildwithclaude')!);
}

export async function loadClaudeCodeMarketplace(marketplace: PluginMarketplace): Promise<MarketplacePlugin[]> {
  const sourceUrl = resolveClaudeMarketplaceUrl(marketplace.sourceUrl);
  let raw: unknown;
  if (!/^https?:\/\//i.test(sourceUrl)) {
    const registryPath = (await stat(sourceUrl)).isDirectory()
      ? path.join(sourceUrl, '.claude-plugin', 'marketplace.json') : sourceUrl;
    raw = JSON.parse(await readFile(registryPath, 'utf8'));
  } else {
    const res = await fetch(sourceUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`${marketplace.name} marketplace returned HTTP ${res.status}`);
    raw = await res.json();
  }
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { plugins?: unknown }).plugins)) {
    throw new Error(`${marketplace.name} did not return a Claude Code plugin registry.`);
  }

  return normalizeClaudeMarketplace(raw, marketplace.id, marketplace.name);
}

export async function loadClaudeCodeMarketplaceArchive(file: File): Promise<MarketplacePlugin[]> {
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const candidates = Object.values(archive.files)
    .filter((entry) => !entry.dir && /(?:^|\/)\.claude-plugin\/marketplace\.json$/i.test(entry.name));
  if (candidates.length === 0) {
    candidates.push(...Object.values(archive.files).filter((entry) => !entry.dir && /(?:^|\/)marketplace\.json$/i.test(entry.name)));
  }
  if (candidates.length === 0) throw new Error(t('ZIP does not contain .claude-plugin/marketplace.json.'));
  if (candidates.length > 1) throw new Error(t('ZIP contains multiple marketplace registries. Use a ZIP with one registry.'));
  let raw: unknown;
  try {
    raw = JSON.parse(await candidates[0].async('string'));
  } catch {
    throw new Error(t('The marketplace registry inside this ZIP is not valid JSON.'));
  }
  const archiveName = file.name.replace(/\.zip$/i, '') || t('Downloaded marketplace');
  return normalizeClaudeMarketplace(raw, safeMarketplaceId(archiveName), archiveName);
}

function normalizeClaudeMarketplace(raw: unknown, fallbackId: string, displayName: string): MarketplacePlugin[] {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { plugins?: unknown }).plugins)) {
    throw new Error(`${displayName} did not contain a Claude Code plugin registry.`);
  }
  const registryName = stringField((raw as { name?: unknown }).name) || fallbackId;
  const registryDisplayName = displayName || registryName;
  return ((raw as { plugins: unknown[] }).plugins)
    .map((item) => normalizeClaudeMarketplacePlugin(item, registryName, registryDisplayName))
    .filter((item): item is MarketplacePlugin => item !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeObsidianCommunityPlugin(
  item: RawObsidianCommunityPlugin,
  enabledPlugins: Set<string>,
  manifests: Record<string, unknown>,
): MarketplacePlugin | null {
  if (!item || typeof item !== 'object') return null;
  const id = stringField(item.id);
  const name = stringField(item.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    marketplaceId: 'obsidian-community',
    marketplaceName: t('Obsidian community plugins'),
    kind: 'obsidian-plugin',
    author: stringField(item.author),
    description: stringField(item.description),
    repo: stringField(item.repo),
    category: 'obsidian',
    marketplaceUrl: `https://community.obsidian.md/plugins/${encodeURIComponent(id)}`,
    installHint: t('Install from Obsidian Settings → Community plugins → Browse.'),
    installed: Object.prototype.hasOwnProperty.call(manifests, id),
    enabled: enabledPlugins.has(id),
  };
}

function normalizeClaudeMarketplacePlugin(item: unknown, registryName: string, registryDisplayName: string): MarketplacePlugin | null {
  if (!item || typeof item !== 'object') return null;
  const raw = item as RawClaudeMarketplacePlugin;
  const name = stringField(raw.name);
  if (!name) return null;
  const repo = stringField(raw.repository);
  const homepage = stringField(raw.homepage);
  const author = authorName(raw.author);
  return {
    id: name,
    name,
    marketplaceId: registryName,
    marketplaceName: registryDisplayName,
    kind: 'claude-code-plugin',
    author,
    description: stringField(raw.description),
    repo,
    category: stringField(raw.category) || keywords(raw.keywords).join(', '),
    marketplaceUrl: homepage || repo || 'https://buildwithclaude.com/',
    installHint: `/plugin install ${name}@${registryName}`,
    installed: false,
    enabled: false,
  };
}

export function customClaudeMarketplace(source: string, name = ''): PluginMarketplace {
  const resolved = source.trim();
  const id = safeMarketplaceId(name || resolved || 'custom-marketplace');
  return {
    id,
    name: name.trim() || id,
    sourceUrl: resolved,
    kind: 'claude-code',
    custom: true,
  };
}

export function resolveClaudeMarketplaceUrl(source: string): string {
  const trimmed = source.trim();
  if (!trimmed) throw new Error(t('Marketplace source is empty.'));
  if (/^file:/i.test(trimmed)) return fileURLToPath(trimmed);
  if (trimmed.startsWith('~/')) return path.join(os.homedir(), trimmed.slice(2));
  if (path.isAbsolute(trimmed) || /^\.\.?[\\/]/.test(trimmed)) return path.resolve(trimmed);
  if (/^https?:\/\/raw\.githubusercontent\.com\//i.test(trimmed)) return trimmed;
  const githubMatch = trimmed.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)(?:\/.*)?$/i);
  if (githubMatch) {
    const url = new URL(trimmed);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[2] === 'blob' || parts[2] === 'tree') {
      if (!parts[3]) throw new Error(t('GitHub marketplace URL is missing a branch.'));
      const suffix = parts.slice(4).join('/');
      const registry = parts[2] === 'blob' ? suffix
        : [suffix, '.claude-plugin/marketplace.json'].filter(Boolean).join('/');
      return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts[3]}/${registry}`;
    }
    return githubMarketplaceRawUrl(githubMatch[1], githubMatch[2]);
  }
  const ownerRepo = trimmed.match(/^([^/\s]+)\/([^/\s]+)$/);
  if (ownerRepo) return githubMarketplaceRawUrl(ownerRepo[1], ownerRepo[2]);
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  throw new Error(t('Use owner/repo, a GitHub URL, a marketplace.json URL, or a local folder or registry file.'));
}

function githubMarketplaceRawUrl(owner: string, repo: string): string {
  return `https://raw.githubusercontent.com/${owner}/${repo.replace(/\.git$/i, '')}/main/.claude-plugin/marketplace.json`;
}

function safeMarketplaceId(value: string): string {
  return value
    .toLowerCase()
    .replace(/https?:\/\//g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'custom-marketplace';
}

function authorName(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') return stringField((value as { name?: unknown }).name);
  return '';
}

function keywords(value: unknown): string[] {
  return Array.isArray(value) ? value.map(stringField).filter(Boolean) : [];
}

function stringField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
