import { readFile } from 'fs/promises';
import { gunzipSync } from 'zlib';
import JSZip from 'jszip';

export interface ArchiveEntry {
  name: string;
  size: number;
  isDir: boolean;
}

export interface ArchiveListing {
  entries: ArchiveEntry[];
  totalUncompressedSize: number;
}

/** zip via JSZip (pure JS, no native/CLI dependency); .tar/.tar.gz/.tgz via a hand-rolled USTAR
 *  header reader below — the `tar` npm package pulls in a dozen Node built-ins (node:stream,
 *  node:events, node:string_decoder, ...) that this project's browser-platform esbuild bundle
 *  would need externalizing one by one, for a format simple enough to parse directly. */
export async function readArchiveListing(absolutePath: string, ext: string): Promise<ArchiveListing> {
  const buf = await readFile(absolutePath);
  const entries = ext === 'zip' ? await readZipEntries(buf) : readTarEntries(ext === 'tar' ? buf : gunzipSync(buf));
  const totalUncompressedSize = entries.reduce((sum, e) => (e.isDir ? sum : sum + e.size), 0);
  return { entries, totalUncompressedSize };
}

async function readZipEntries(buf: Buffer): Promise<ArchiveEntry[]> {
  const zip = await JSZip.loadAsync(buf);
  const entries: ArchiveEntry[] = [];
  zip.forEach((relPath, file) => {
    // JSZip has no public "uncompressed size" getter — `_data.uncompressedSize` is the
    // pragmatic, widely-used way to read it without decompressing every entry just to
    // list a directory. Falls back to 0 (shown as "—") if that internal shape ever changes.
    const internal = file as unknown as { _data?: { uncompressedSize?: number } };
    entries.push({ name: relPath, size: internal._data?.uncompressedSize ?? 0, isDir: file.dir });
  });
  return entries;
}

const TAR_BLOCK_SIZE = 512;

function readTarEntries(buf: Buffer): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  let offset = 0;
  while (offset + TAR_BLOCK_SIZE <= buf.length) {
    const header = buf.subarray(offset, offset + TAR_BLOCK_SIZE);
    // Two consecutive zero-filled blocks mark the end of the archive.
    if (header.every((b) => b === 0)) break;

    const name = readTarField(header, 0, 100);
    const sizeOctal = readTarField(header, 124, 12).trim();
    const size = sizeOctal ? parseInt(sizeOctal, 8) || 0 : 0;
    const typeflag = String.fromCharCode(header[156] || 0);

    // 'x'/'g' = a PAX extended-attribute header — metadata ABOUT the entry
    // that immediately follows (e.g. a long path), not a real archive
    // member itself. Its data block still has to be skipped over (below),
    // but it doesn't belong in a "what's in this archive" listing —
    // showing it as its own row would list what's really just a name
    // override as a spurious extra file (this is exactly what a real
    // macOS `tar`-created .tar.gz produces for every file: a
    // "PaxHeader/<name>" entry alongside the real one).
    if (typeflag !== 'x' && typeflag !== 'g') {
      // USTAR long-path extension: prefix (offset 345) + '/' + name, when set.
      const prefix = readTarField(header, 345, 155);
      const fullName = prefix ? `${prefix}/${name}` : name;
      const isDir = typeflag === '5' || fullName.endsWith('/');
      if (fullName) entries.push({ name: fullName, size, isDir });
    }

    offset += TAR_BLOCK_SIZE + Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
  }
  return entries;
}

function readTarField(header: Buffer, start: number, length: number): string {
  const slice = header.subarray(start, start + length);
  const nul = slice.indexOf(0);
  return (nul === -1 ? slice : slice.subarray(0, nul)).toString('utf8');
}
