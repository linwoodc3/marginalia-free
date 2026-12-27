import JSZip from 'jszip';
import { LIMITS, safeRelPath, type SourceFile } from './noteMigration';

import { t } from '../i18n/t';
/**
 * Turns what the person picked (a folder, some files, or a .zip) into SourceFiles. A zip is
 * checked before it is opened: too many files or too large when unpacked is refused, since a small
 * zip can hold a very large amount (a "zip bomb"), and every path inside is made safe.
 */

/** Largest zip Marginalia will unpack in memory. Bigger exports should be unzipped by the person first. */
export const MAX_UNPACKED_BYTES = 1.5 * 1024 ** 3;

export interface PickedFile { name: string; size: number; lastModified: number; relativePath?: string; arrayBuffer: () => Promise<ArrayBuffer> }

export function toSourceFiles(picked: PickedFile[]): SourceFile[] {
  // a folder pick names every file "Folder/sub/file"; the folder's own name is not part of the notes' paths
  const rels = picked.map((p) => (p.relativePath || p.name).replace(/\\/g, '/'));
  const shared = rels.length > 1 && rels.every((r) => r.includes('/')) && new Set(rels.map((r) => r.split('/')[0])).size === 1 ? rels[0].split('/')[0] : '';
  return picked.map((p, i) => ({
    path: safeRelPath(shared ? rels[i].slice(shared.length + 1) : rels[i]),
    size: p.size,
    mtime: p.lastModified || undefined,
    read: async () => new Uint8Array(await p.arrayBuffer()),
  })).filter((f) => f.path);
}

export type ZipResult = { ok: true; files: SourceFile[] } | { ok: false; reason: string };

export async function expandZip(bytes: ArrayBuffer | Uint8Array, depth = 0, budget = { left: MAX_UNPACKED_BYTES }): Promise<ZipResult> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes); } catch { return { ok: false, reason: t('This zip could not be opened. It may be damaged, or protected by a password. Unzip it yourself and pick the folder instead.') }; }
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  if (entries.length > LIMITS.maxFiles) return { ok: false, reason: t("This zip has more than {0} files. Unzip it and pick the folder instead.", LIMITS.maxFiles.toLocaleString('en-US')) };
  const declared = entries.reduce((n, e) => n + (Number((e as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize) || 0), 0);
  const tooBig = { ok: false as const, reason: t('This zip is larger than 1.5 GB when unpacked, too big to open here safely. Unzip it yourself and pick the folder instead.') };
  if (declared > budget.left) return tooBig;
  const files: SourceFile[] = [];
  for (const entry of entries) {
    const path = safeRelPath(entry.name);
    if (!path) continue;
    const data = await entry.async('uint8array');
    budget.left -= data.length;
    if (budget.left < 0) return tooBig;
    // Notion's "Export all workspace content" is a zip of zips (Export-…-Part-1.zip). Open those too, one level down.
    if (depth < 2 && /\.zip$/i.test(path) && !/(^|\/)__MACOSX\//.test(path)) {
      const inner = await expandZip(data, depth + 1, budget);
      if (inner.ok) { files.push(...inner.files); continue; }
    }
    files.push({ path, size: data.length, mtime: entry.date ? entry.date.getTime() : undefined, read: async () => data });
  }
  return { ok: true, files };
}

/** One zip, or a mix of zips and other files, as one list. Zips are unpacked; everything else is passed through. */
export async function gatherSourceFiles(picked: PickedFile[]): Promise<ZipResult> {
  const zips = picked.filter((p) => /\.zip$/i.test(p.name));
  const rest = picked.filter((p) => !/\.zip$/i.test(p.name));
  const files = toSourceFiles(rest);
  for (const z of zips) {
    const r = await expandZip(await z.arrayBuffer());
    if (!r.ok) return r;
    files.push(...r.files);
  }
  return { ok: true, files };
}
