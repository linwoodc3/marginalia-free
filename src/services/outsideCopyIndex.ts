import { FileSystemAdapter, type App, type TFile } from 'obsidian';
import { copyFile, mkdir, readFile, stat, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { nextVersionPath } from '../agent/keepOriginals';
import { MARGINALIA_FOLDERS } from './vaultLayout';

import { t } from '../i18n/t';
/**
 * The index of working copies of files outside the vault (see
 * outsideCopies.ts), without any interface code, so services that only need
 * to find or make a copy (passageFix.ts) stay light.
 */

function vaultBase(app: App): string {
  const adapter = app.vault.adapter;
  if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('Working copies need the desktop app.'));
  return adapter.getBasePath();
}

export interface CopyEntry {
  /** Absolute path of the file outside the vault. */
  original: string;
  /** The original's modified time when it was last copied or saved back. */
  originalMtimeMs: number;
  copiedAt: string;
}
export type CopyIndex = Record<string, CopyEntry>;

const INDEX_FILE = 'outside-copies.json';

function indexPath(app: App): string {
  return path.join(vaultBase(app), '.obsidian', 'plugins', 'marginalia', INDEX_FILE);
}

export async function loadIndex(app: App): Promise<CopyIndex> {
  try {
    return JSON.parse(await readFile(indexPath(app), 'utf8')) as CopyIndex;
  } catch {
    return {};
  }
}

export async function saveIndex(app: App, index: CopyIndex): Promise<void> {
  await writeFile(indexPath(app), JSON.stringify(index, null, 2), 'utf8');
}

export function isOutsideVault(app: App, absolutePath: string): boolean {
  const relative = path.relative(vaultBase(app), absolutePath);
  return relative.startsWith('..') || path.isAbsolute(relative);
}

/**
 * The vault path of an up-to-date working copy of `original`, creating one
 * when there is none or the original changed since the last copy.
 */
export async function workingCopyFor(app: App, original: string): Promise<string> {
  const vaultPath = vaultBase(app);
  const index = await loadIndex(app);
  const originalMtimeMs = (await stat(original)).mtimeMs;
  const reusable = Object.entries(index)
    .filter(([copy, entry]) => entry.original === original && entry.originalMtimeMs === originalMtimeMs && existsSync(path.join(vaultPath, copy)))
    .sort((a, b) => b[1].copiedAt.localeCompare(a[1].copiedAt))[0];
  if (reusable) return reusable[0];
  const folder = path.join(vaultPath, MARGINALIA_FOLDERS.outside);
  await mkdir(folder, { recursive: true });
  let target = path.join(folder, path.basename(original));
  if (existsSync(target)) target = nextVersionPath(target);
  await copyFile(original, target);
  const relative = path.relative(vaultPath, target).split(path.sep).join('/');
  index[relative] = { original, originalMtimeMs, copiedAt: new Date().toISOString() };
  await saveIndex(app, index);
  return relative;
}

export async function originalOf(app: App, file: TFile | null): Promise<CopyEntry | null> {
  if (!file) return null;
  return (await loadIndex(app))[file.path] ?? null;
}

