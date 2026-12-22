import { readdir } from 'fs/promises';
import path from 'path';

export interface SummaryLocalEntry { name: string; path: string; folder: boolean }
/** List only one directory at a time; never walk a selected tree in the picker. */
export async function listSummaryLocalDirectory(directory: string): Promise<SummaryLocalEntry[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory() || entry.isFile()).map((entry) => ({
    name: entry.name, path: path.join(directory, entry.name), folder: entry.isDirectory(),
  })).sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
}
export function summaryLocalParent(directory: string): string { return path.dirname(directory); }
