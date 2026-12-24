// Stages one downloaded Marginalia plugin ZIP without executing its contents.
// Node only (zlib), so it works on Windows, macOS and Linux with no Python,
// unzip or rsync. Same rules as prepare-release.py, which it replaces.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';

export const RUNTIME_FILES = ['main.js', 'styles.css', 'manifest.json', 'versions.json', 'doc-tools.cjs', 'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs', 'pdf.worker.mjs', 'sql-wasm.wasm', 'RELEASE_MANIFEST.json'];
const REQUIRED = RUNTIME_FILES.filter((file) => file !== 'versions.json');
// examples/ carries the house-style Office templates the plugin reads at runtime (blankOfficeFiles.ts).
const RUNTIME_DIRECTORIES = ['fonts', 'assets', 'examples', 'skills', 'plugins', 'knowledge-work-suite', 'video-toolkit', '.marginalia-python'];
const LIMIT = 2 * 1024 * 1024 * 1024;

/** Central-directory entries of a ZIP (no ZIP64; releases are far smaller). */
export function readZipEntries(buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('Not a ZIP file (no end-of-archive record).');
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Damaged ZIP central directory.');
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const madeBy = buffer.readUInt16LE(offset + 4) >> 8;
    const external = buffer.readUInt32LE(offset + 38);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    entries.push({ name, method, compressedSize, size, localOffset, unixMode: madeBy === 3 ? external >>> 16 : 0, isDir: name.endsWith('/') });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export function readZipEntry(buffer, entry) {
  const local = entry.localOffset;
  if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error(`Damaged ZIP entry: ${entry.name}`);
  const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
  const raw = buffer.subarray(start, start + entry.compressedSize);
  const data = entry.method === 0 ? raw : entry.method === 8 ? inflateRawSync(raw) : null;
  if (!data) throw new Error(`Unsupported ZIP compression in ${entry.name}.`);
  if (data.length !== entry.size) throw new Error(`ZIP entry size mismatch: ${entry.name}`);
  return data;
}

/** Extracts the plugin's runtime files to a new temporary folder and returns its path. */
export async function stageReleaseZip(zipPath, outputParent = os.tmpdir()) {
  const buffer = await fs.readFile(zipPath);
  const entries = readZipEntries(buffer);
  const seen = new Set();
  let total = 0;
  for (const entry of entries) {
    const parts = entry.name.split('/').filter(Boolean);
    if (!parts.length || entry.name.startsWith('/') || entry.name.includes('\\') || parts.includes('..') || parts[0].includes(':')) throw new Error(`Unsafe archive path: ${entry.name}`);
    if (seen.has(entry.name)) throw new Error(`Duplicate archive entry: ${entry.name}`);
    seen.add(entry.name);
    const type = entry.unixMode & 0o170000;
    if (type && type !== 0o100000 && type !== 0o040000) throw new Error(`Unsupported archive entry (link or device): ${entry.name}`);
    total += entry.size;
    if (total > LIMIT) throw new Error('Release archive exceeds the 1 GiB staging limit.');
  }
  const roots = [];
  for (const entry of entries) {
    if (entry.isDir || path.posix.basename(entry.name) !== 'manifest.json') continue;
    if (entry.size > 1024 * 1024) throw new Error('Plugin manifest is unexpectedly large.');
    try {
      if (JSON.parse(readZipEntry(buffer, entry).toString('utf8'))?.id === 'marginalia') roots.push(path.posix.dirname(entry.name));
    } catch { /* not a plugin manifest */ }
  }
  if (roots.length !== 1) throw new Error('ZIP must contain exactly one Marginalia plugin manifest.');
  const root = roots[0] === '.' ? '' : `${roots[0]}/`;
  const selected = new Map();
  for (const entry of entries) {
    if (entry.isDir || !entry.name.startsWith(root)) continue;
    const relative = entry.name.slice(root.length);
    if (RUNTIME_FILES.includes(relative) || RUNTIME_DIRECTORIES.includes(relative.split('/')[0])) selected.set(relative, entry);
  }
  const manifestEntry = selected.get('RELEASE_MANIFEST.json');
  if (!manifestEntry) throw new Error('This ZIP has no release manifest. GitHub Code → Download ZIP is source code, not a complete prebuilt plugin. Use the platform ZIP attached to a GitHub Release.');
  const manifest = manifestEntry ? JSON.parse(readZipEntry(buffer, manifestEntry).toString('utf8')) : null;
  if (manifest) {
    if (manifest.schema !== 1 || manifest.platform !== `${process.platform}-${process.arch}`) throw new Error(`This release is for ${manifest.platform ?? 'an unknown platform'}; this computer is ${process.platform}-${process.arch}. Choose the matching release ZIP.`);
    for (const [file, hash] of Object.entries(manifest.files ?? {})) {
      const entry = selected.get(file);
      if (!entry || createHash('sha256').update(readZipEntry(buffer, entry)).digest('hex') !== hash) throw new Error(`Release file is missing or changed: ${file}`);
    }
    if (!hasCompleteRuntime(manifest.files)) throw new Error('This release lacks Python (bundled, or its installer) or the video toolkit runtime. Download the complete platform release ZIP.');
  }
  const missing = REQUIRED.filter((file) => file !== 'RELEASE_MANIFEST.json' && !selected.has(file));
  const has = (dir) => [...selected.keys()].some((file) => file.startsWith(`${dir}/`));
  if (missing.length || !has('fonts') || !has('assets')) {
    throw new Error(`This is not a complete prebuilt plugin release. Missing runtime files/assets: ${missing.join(', ') || 'fonts or assets'}. A GitHub source-code ZIP ("Code > Download ZIP") must be built separately; use the plugin ZIP attached to a GitHub Release.`);
  }
  const stage = await fs.mkdtemp(path.join(outputParent, 'marginalia-release-'));
  try {
    for (const [relative, entry] of selected) {
      const target = path.join(stage, ...relative.split('/'));
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, readZipEntry(buffer, entry), { flag: 'wx' });
      if (process.platform !== 'win32' && entry.unixMode) await fs.chmod(target, entry.unixMode & 0o777);
    }
    return stage;
  } catch (error) {
    await fs.rm(stage, { recursive: true, force: true });
    throw error;
  }
}

function hasCompleteRuntime(files) {
  const names = Object.keys(files ?? {});
  // Python is bundled (older releases) or installed by the release's runtimes.mjs from its lock lists.
  const python = names.some(name => /^\.marginalia-python\/(?:bin\/python|python\.exe)$/.test(name))
    || (names.includes('skills/marginalia-obsidian-sync/scripts/runtimes.mjs') && names.some(name => /^skills\/marginalia-obsidian-sync\/runtimes\/python-.+\.lock\.txt$/.test(name)));
  return python && names.includes('video-toolkit/render.mjs') && names.some(name => name.startsWith('video-toolkit/node_modules/@remotion/renderer/')) && names.includes('knowledge-work-suite/registry.json');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [zipPath, flag, parent] = process.argv.slice(2);
  stageReleaseZip(zipPath, flag === '--output-parent' ? parent : undefined)
    .then((source) => console.log(JSON.stringify({ source })))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
