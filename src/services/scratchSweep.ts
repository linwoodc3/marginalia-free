import { lstatSync, readdirSync, rmSync, type Stats } from 'fs';
import path from 'path';

import { t } from '../i18n/t';
/**
 * Clears the scratch files Marginalia itself made and left behind: work folders from a reload,
 * a crash, or a closed Obsidian (prompt and instruction folders, Office save and export
 * folders, email and calendar hand-off files, share bundles). Only Marginalia's own scratch
 * locations are touched, never the person's notes or documents:
 *   - the plugin's tmp folder (.obsidian/plugins/marginalia/tmp), except OpenCode's saved
 *     conversations (opencode-storage);
 *   - folders and files in the system temp folder whose names start with Marginalia's prefixes.
 * Kept on purpose: crash-recovery drafts (marginalia-recovery-*), and anything newer than
 * `minAgeMs`, which another open window or a running reply may still be using.
 */

export const SCRATCH_PREFIXES = [
  'marginalia-agent-exchange-', 'marginalia-analysis-', 'marginalia-connectors-', 'marginalia-doc-tools-',
  'marginalia-docx-save-', 'marginalia-draft-', 'marginalia-export-', 'marginalia-hold-', 'marginalia-instructions-',
  'marginalia-new-draft-', 'marginalia-new-file-', 'marginalia-opencode-prompt-', 'marginalia-pi-', 'marginalia-pptx-save-',
  'marginalia-scan-', 'marginalia-selftest-', 'marginalia-session-', 'marginalia-share-', 'marginalia-xlsx-export-',
  'marginalia-xlsx-save-', 'claude-guard-',
] as const;

/** Never removed: the person may still need these. */
const KEEP = [/^marginalia-recovery-/, /^opencode-storage$/];

export const DEFAULT_SCRATCH_AGE_MS = 2 * 60 * 60 * 1000;

export interface SweepResult { removed: number; bytes: number; failed: number }

function sizeOf(target: string, stat: Stats, budget = { left: 20_000 }): number {
  if (!stat.isDirectory()) return stat.size;
  let total = 0;
  try {
    for (const name of readdirSync(target)) {
      if (--budget.left < 0) break;
      try { const child = path.join(target, name); total += sizeOf(child, lstatSync(child), budget); } catch { /* gone or unreadable */ }
    }
  } catch { /* unreadable */ }
  return total;
}

function sweepFolder(folder: string, include: (name: string) => boolean, minAgeMs: number, now: number, result: SweepResult): void {
  let names: string[];
  try { names = readdirSync(folder); } catch { return; }
  for (const name of names) {
    if (KEEP.some((rule) => rule.test(name)) || !include(name)) continue;
    const target = path.join(folder, name);
    try {
      const stat = lstatSync(target);
      // A link could point outside the scratch area: never followed, never removed.
      if (stat.isSymbolicLink()) continue;
      if (now - stat.mtimeMs < minAgeMs) continue;
      const bytes = sizeOf(target, stat);
      rmSync(target, { recursive: true, force: true });
      result.removed++;
      result.bytes += bytes;
    } catch { result.failed++; }
  }
}

export function sweepScratch(options: { pluginTmp?: string; osTmp?: string; minAgeMs?: number; now?: number }): SweepResult {
  const result: SweepResult = { removed: 0, bytes: 0, failed: 0 };
  const minAgeMs = options.minAgeMs ?? DEFAULT_SCRATCH_AGE_MS;
  const now = options.now ?? Date.now();
  if (options.pluginTmp) sweepFolder(options.pluginTmp, () => true, minAgeMs, now, result);
  if (options.osTmp) sweepFolder(options.osTmp, (name) => SCRATCH_PREFIXES.some((prefix) => name.startsWith(prefix)), minAgeMs, now, result);
  return result;
}

export function plainBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

/** The notice, or null when nothing was cleared. */
export function sweepNotice(result: SweepResult): string | null {
  if (!result.removed) return null;
  return t("Marginalia cleared {0} temporary {1} it left from earlier sessions ({2}). Your notes and documents were not touched.", result.removed, result.removed === 1 ? 'item' : 'items', plainBytes(result.bytes));
}
