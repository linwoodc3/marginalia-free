import { readdir, readFile, stat, lstat } from 'fs/promises';
import path from 'path';

import { t } from '../i18n/t';
/** Portable, bounded literal text search. Never follows directory or file symlinks. */
export async function searchTextFiles(args: { root: string; query: string; caseSensitive?: boolean; maxFiles?: number; maxMatches?: number }) {
  if (!args.root || typeof args.query !== 'string' || !args.query.length) throw new Error(t('Provide a folder and non-empty search text.'));
  const root = path.resolve(args.root);
  if ((await lstat(root)).isSymbolicLink()) throw new Error(t('Choose the folder itself rather than a symbolic link.'));
  if (!(await stat(root)).isDirectory()) throw new Error(t('The search location must be a folder.'));
  const cap = (n: number | undefined, fallback: number, upper: number) => Number.isFinite(n) ? Math.max(1, Math.min(upper, Math.floor(n!))) : fallback;
  const maxFiles = cap(args.maxFiles, 5000, 20000), maxMatches = cap(args.maxMatches, 100, 1000);
  const matches: { path: string; line: number; text: string }[] = [];
  const warnings: string[] = [];
  let scanned = 0, truncated = false;
  const query = args.caseSensitive ? args.query : args.query.toLowerCase();
  const walk = async (folder: string): Promise<void> => {
    let entries;
    try { entries = await readdir(folder, { withFileTypes: true }); }
    catch (error) { warnings.push(`${folder}: ${(error as Error).message}`); return; }
    for (const entry of entries) {
      if (scanned >= maxFiles || matches.length >= maxMatches) { truncated = true; return; }
      if (entry.isSymbolicLink() || ['.git', '.obsidian', 'node_modules', '.venv', 'venv'].includes(entry.name)) continue;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) { await walk(file); continue; }
      if (!entry.isFile()) continue;
      scanned++;
      try {
        if ((await stat(file)).size > 1024 * 1024) continue;
        const bytes = await readFile(file);
        if (bytes.includes(0)) continue;
        const lines = bytes.toString('utf8').split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if ((args.caseSensitive ? lines[i] : lines[i].toLowerCase()).includes(query)) {
            matches.push({ path: file, line: i + 1, text: lines[i].slice(0, 2000) });
            if (matches.length >= maxMatches) { truncated = true; return; }
          }
        }
      } catch (error) { warnings.push(`${file}: ${(error as Error).message}`); }
    }
  };
  await walk(root);
  return { matches, scanned, truncated, warnings, message: matches.length ? `${matches.length} matches` : t('No matching text found.'), skipped: t('Symlinks, binary files, files over 1 MB and dependency/internal folders are excluded.') };
}

export const SEARCH_RECOVERY_GUIDANCE = 'To see what one folder contains, use marginalia_list_folder. To find files, use marginalia_find_files (a glob such as "**/*.md"). To search inside files, use marginalia_search_text (a regular expression, or plain text with literal: true; include narrows to matching files). They work everywhere with nothing installed; do not use rg, grep, find or findstr in the shell for this. No matches is a normal result: report it plainly, not as a failure. If a search stops early or is truncated, say so and narrow it; never claim an exhaustive search. Respect the active read permissions and never use another tool to reach a location a search was refused.';
