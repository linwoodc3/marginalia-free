import type { App } from 'obsidian';
import { findExecutable } from '../agent/runtimeDetector';

import { t } from '../i18n/t';
export interface VaultCapability {
  id: string;
  name: string;
  kind: 'obsidian-plugin' | 'system-binary';
  installed: boolean;
  /** Why it matters — shown in Settings, folded into the agent's system-prompt summary. */
  benefit: string;
  url?: string;
  /** Alternatives that satisfy the same need (e.g. five different Office-viewer plugins) — the agent only needs to know ONE of the group is available, not all five by name. */
  group?: string;
}

/**
 * Obsidian's own plugin registry — NOT in the public `obsidian` package
 * typings, but a long-stable internal shape (`app.plugins.enabledPlugins`,
 * a `Set<string>` of enabled community plugin ids) that community plugins
 * routinely rely on to check for each other. Checks ENABLED, not just
 * installed-but-disabled — a disabled plugin doesn't actually help.
 */
function isObsidianPluginEnabled(app: App, pluginId: string): boolean {
  const registry = (app as unknown as { plugins?: { enabledPlugins?: Set<string> } }).plugins;
  return registry?.enabledPlugins?.has(pluginId) ?? false;
}

/**
 * Only plugins listed on community.obsidian.md (passed Obsidian's plugin
 * review) — a real trust signal. Deliberately excludes GitHub-only forks
 * found during research that have no visible review/adoption signal.
 * Plugin ids are the community.obsidian.md URL slug, which is the real
 * manifest id by Obsidian's own convention.
 */
const OFFICE_VIEWER_PLUGINS: { id: string; name: string }[] = [
  { id: 'word-reader', name: 'Office Reader' },
  { id: 'local-office-preview', name: 'Local Office Preview' },
  { id: 'office-viewer', name: 'Office Viewer' },
  { id: 'doc-preview', name: 'Doc Preview' },
  { id: 'xlsx-viewer', name: 'XLSX Viewer' },
];

const GENERAL_COMPANION_PLUGINS: { id: string; name: string; benefit: string }[] = [
  {
    id: 'dataview',
    name: 'Dataview',
    benefit: 'Lets the agent query your notes directly instead of reading them one by one.',
  },
  {
    id: 'templater-obsidian',
    name: 'Templater',
    benefit: 'Lets the agent fill in your templates.',
  },
  {
    id: 'obsidian-excalidraw-plugin',
    name: 'Excalidraw',
    benefit: 'Lets the agent draw diagrams and sketches.',
  },
  {
    id: 'pdf-plus',
    name: 'PDF++',
    benefit: 'Lets you and the agent link to and annotate an exact spot in a PDF.',
  },
];

/** Live-checked every time this is called — never cached, so it can't go stale while the pane is open. */
export function detectVaultCapabilities(app: App): VaultCapability[] {
  // Word export uses Marginalia's own writer on every OS, so Pandoc is no longer listed or used.
  const git = findExecutable('git');
  const capabilities: VaultCapability[] = [
    {
      id: 'git',
      name: t('Git'),
      kind: 'system-binary',
      installed: git !== null,
      benefit: t('Shows what the agent changed in a file (View diff), if your vault uses Git. Without it, that button doesn’t appear.'),
      url: 'https://git-scm.com/downloads',
    },
  ];

  // Node handles document tools and helper scripts. Python is registered
  // only by analysisRuntimeDescriptor, which selects Marginalia's configured
  // analysis interpreter; advertising PATH Python here creates a competing route.
  const node = findExecutable('node');
  capabilities.push(
    {
      id: 'node',
      name: 'Node.js',
      kind: 'system-binary',
      installed: node !== null,
      benefit: t('Needed to read and write Word, Excel and PowerPoint files, and for helper scripts the agent writes.'),
      url: 'https://nodejs.org/en/download',
    },
  );

  for (const p of OFFICE_VIEWER_PLUGINS) {
    capabilities.push({
      id: p.id,
      name: p.name,
      kind: 'obsidian-plugin',
      installed: isObsidianPluginEnabled(app, p.id),
      benefit: t('Opens Word, Excel and PowerPoint files in a normal Obsidian tab.'),
      url: `https://community.obsidian.md/plugins/${p.id}`,
      group: 'office-viewer',
    });
  }

  for (const p of GENERAL_COMPANION_PLUGINS) {
    capabilities.push({
      id: p.id,
      name: p.name,
      kind: 'obsidian-plugin',
      installed: isObsidianPluginEnabled(app, p.id),
      benefit: p.benefit,
      url: `https://community.obsidian.md/plugins/${p.id}`,
    });
  }

  return capabilities;
}

/**
 * Folded into the agent's system prompt at the start of every new session
 * so it knows what it can rely on BEFORE trying — the point is a docx
 * preview or a Dataview-query suggestion should never just fail with no
 * explanation; the agent should already know going in.
 */
export function capabilitySummaryForPrompt(capabilities: VaultCapability[]): string {
  const grouped = new Map<string, VaultCapability[]>();
  const standalone: VaultCapability[] = [];
  for (const cap of capabilities) {
    if (cap.group) {
      const list = grouped.get(cap.group) ?? [];
      list.push(cap);
      grouped.set(cap.group, list);
    } else {
      standalone.push(cap);
    }
  }

  const lines: string[] = [];
  for (const cap of standalone) lines.push(`- ${cap.name}: ${cap.installed ? 'available' : 'NOT available'}`);
  for (const [group, list] of grouped) {
    const match = list.find((c) => c.installed);
    lines.push(
      match
        ? `- Office-file viewer plugin (${group}): available (${match.name})`
        : `- Office-file viewer plugin (${group}): NOT installed — none of ${list.map((c) => c.name).join('/')} is enabled`,
    );
  }

  return (
    'Vault capability check, detected automatically just now (not guessed):\n' +
    lines.join('\n') +
    '\n\nIf something depends on a capability marked NOT available, say so upfront instead of attempting it and ' +
    'reporting a failure afterward. Office files use Marginalia’s bundled readers where supported: docx opens in ' +
    'the document editor, xlsx/xls open in the spreadsheet preview, and other Office formats should be extracted ' +
    'with doc-tools.cjs or opened externally instead of pretending a layout preview is available.'
  );
}
