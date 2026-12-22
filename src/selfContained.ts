import { brotliDecompress } from 'zlib';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'fs/promises';
import path from 'path';
import { PAYLOAD, PAYLOAD_ID } from 'marginalia-payload';

import { t } from './i18n/t';
/**
 * Writes the runtime files a store install lacks into the plugin folder.
 *
 * Obsidian's community plugin installer downloads only main.js, manifest.json
 * and styles.css. Free and Pro builds carry everything else (document tools,
 * tool servers, PDF worker, SQLite engine, fonts, skill library) compressed
 * inside main.js (scripts/self-contained-payload.mjs). On the first start
 * after an install or update this unpacks them; later starts only compare one
 * small marker file. Nothing is downloaded. Personal builds carry no payload
 * and their files are synced as before, so this does nothing there.
 */

const MARKER = '.marginalia-payload.json';

interface Marker { id: string; files: string[] }

export function hasPayload(): boolean {
  return PAYLOAD.length > 0;
}

export async function unpackSelfContained(pluginDir: string): Promise<{ unpacked: boolean; files: number }> {
  if (!PAYLOAD) return { unpacked: false, files: 0 };
  const markerPath = path.join(pluginDir, MARKER);
  const previous = await readMarker(markerPath);
  if (previous?.id === PAYLOAD_ID && await allPresent(pluginDir, previous.files)) return { unpacked: false, files: previous.files.length };

  const archive = await new Promise<Buffer>((resolve, reject) => brotliDecompress(Buffer.from(PAYLOAD, 'base64'), (err, out) => err ? reject(err) : resolve(out)));
  const headerLength = archive.readUInt32LE(0);
  const header = JSON.parse(archive.subarray(4, 4 + headerLength).toString('utf8')) as { files: { p: string; s: number; x?: boolean }[] };
  const root = path.resolve(pluginDir);
  let offset = 4 + headerLength;
  const written: string[] = [];
  for (const file of header.files) {
    const target = path.resolve(root, file.p);
    // Build-made paths; still never write outside the plugin folder.
    if (!target.startsWith(root + path.sep)) throw new Error(t("Refused a packed path outside the plugin folder: {0}", file.p));
    const bytes = archive.subarray(offset, offset + file.s);
    offset += file.s;
    await mkdir(path.dirname(target), { recursive: true });
    // Write then rename, so a tool already running never reads half a file.
    const temp = `${target}.unpack-${process.pid}`;
    await writeFile(temp, bytes, file.x ? { mode: 0o755 } : {});
    await rename(temp, target);
    written.push(file.p);
  }
  // Files an earlier version unpacked that this one no longer ships.
  const keep = new Set(written);
  for (const old of previous?.files ?? []) {
    if (keep.has(old)) continue;
    const target = path.resolve(root, old);
    if (target.startsWith(root + path.sep)) await rm(target, { force: true }).catch(() => undefined);
  }
  await writeFile(markerPath, JSON.stringify({ id: PAYLOAD_ID, files: written } satisfies Marker));
  return { unpacked: true, files: written.length };
}

async function readMarker(file: string): Promise<Marker | null> {
  try {
    const value = JSON.parse(await readFile(file, 'utf8')) as Marker;
    return typeof value.id === 'string' && Array.isArray(value.files) ? value : null;
  } catch {
    return null;
  }
}

/** A person or a sync tool may have removed some; then unpack again. */
async function allPresent(root: string, files: string[]): Promise<boolean> {
  for (const file of files) {
    try { await stat(path.join(root, file)); } catch { return false; }
  }
  return true;
}
