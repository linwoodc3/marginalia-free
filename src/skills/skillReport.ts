import path from 'path';
import { MARGINALIA_FOLDERS } from '../services/vaultLayout';
import type { App } from 'obsidian';
import { resolveAgentPaths } from '../agent/agentPaths';
import { esc, renderReportPage, setReportAccent, type ReportSpec } from '../agent/viz/viz';
import { openMarginaliaPreview } from '../previewView';
import { obsidianAccentColor } from '../services/obsidianAccent';

/**
 * Opens a skill's report page (Investigate, Debate) in the preview panel
 * without writing a file: the reader keeps it with "Save to Marginalia
 * Exports" when it's worth keeping. Relative source links resolve as if
 * the page already sat in that folder, so they work before and after
 * saving.
 */
export async function openSkillReport(app: App, spec: ReportSpec, fileStem: string): Promise<void> {
  setReportAccent(obsidianAccentColor());
  // The renderer treats subtitle as HTML; these subtitles carry model text.
  const html = renderReportPage({ ...spec, subtitle: spec.subtitle === undefined ? undefined : esc(spec.subtitle), generatedAt: new Date() });
  let linkBase: string | undefined;
  try {
    const safeStem = fileStem.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'Report';
    linkBase = path.join(resolveAgentPaths(app).vaultPath, MARGINALIA_FOLDERS.exports, `${safeStem}.html`);
  } catch {
    linkBase = undefined;
  }
  await openMarginaliaPreview(app, { kind: 'html', html, title: spec.title, linkBase });
}

/** "partially_confirmed" -> "Partially confirmed". */
export function humanize(value: string): string {
  const text = value.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Cuts a long title at a word boundary so the headline stays readable. */
export function shortTitle(text: string, max = 110): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, clean.lastIndexOf(' ', max) > 40 ? clean.lastIndexOf(' ', max) : max).trim()}…`;
}

/**
 * Model answers often arrive as Markdown; readers of these reports never
 * see Markdown syntax, so emphasis, heading marks and code ticks are
 * dropped and list markers become bullets. Line breaks are kept.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[a-z0-9_-]*\n?/gi, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, '$1$2')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
