// The files a store install lacks, packed into main.js.
//
// Obsidian's community plugin installer downloads only main.js,
// manifest.json and styles.css. Marginalia also needs its document tools,
// tool servers, PDF worker, SQLite engine, fonts and skill library, so Free and
// Pro builds carry them as one compressed archive inside main.js;
// src/selfContained.ts writes them into the plugin folder on first start and
// after each update. Nothing is downloaded.
//
// Left out on purpose: the house-style sample templates (examples/, read only
// when present), the Leader Analysis add-on (plugins/leader-analysis, sold
// separately) and the MP4 renderer (video-toolkit/, its own install).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

export const PAYLOAD_FILES = [
  'doc-tools.cjs', 'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs',
  'pdf.worker.mjs', 'sql-wasm.wasm', 'plugins/README.md', 'plugins/marketplaces.json',
];
export const PAYLOAD_DIRS = ['fonts', 'skills', 'knowledge-work-suite', 'assets/philosophy', 'assets/geo'];

function walk(root, relative) {
  const out = [];
  for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(root, child));
    else if (entry.isFile()) out.push(child);
  }
  return out;
}

/** Every packed path, relative to the plugin folder, sorted. Missing required files stop the build. */
export function payloadPaths(root, library = path.join(root, 'knowledge-work-suite')) {
  for (const file of PAYLOAD_FILES) if (!existsSync(path.join(root, file))) throw new Error(`Self-contained build: ${file} is missing; build it first.`);
  for (const dir of PAYLOAD_DIRS) if (!existsSync(path.join(root, dir))) throw new Error(`Self-contained build: ${dir}/ is missing.`);
  return [...PAYLOAD_FILES, ...PAYLOAD_DIRS.flatMap((dir) => dir === 'knowledge-work-suite' ? walk(path.dirname(library), path.basename(library)).map((f) => f.replace(path.basename(library), 'knowledge-work-suite')) : walk(root, dir))].sort();
}

/**
 * Archive layout: 4-byte little-endian header length, the JSON header
 * {files: [{p: path, s: size, x?: true for executables}]}, then each file's
 * bytes in header order; the whole archive is brotli-compressed. The id is the
 * SHA-256 of the uncompressed archive, so any change re-unpacks.
 */
/** `library` overrides where knowledge-work-suite/ is read from (the edition's own library). */
export function buildPayload(root, library = path.join(root, 'knowledge-work-suite')) {
  const files = payloadPaths(root, library);
  const header = { files: [] };
  const bodies = [];
  for (const p of files) {
    const source = p.startsWith('knowledge-work-suite/') ? path.join(library, p.slice('knowledge-work-suite/'.length)) : path.join(root, p);
    const bytes = readFileSync(source);
    const mode = statSync(source).mode;
    header.files.push({ p, s: bytes.length, ...(mode & 0o111 ? { x: true } : {}) });
    bodies.push(bytes);
  }
  const head = Buffer.from(JSON.stringify(header), 'utf8');
  const length = Buffer.alloc(4);
  length.writeUInt32LE(head.length, 0);
  const archive = Buffer.concat([length, head, ...bodies]);
  const packed = brotliCompressSync(archive, { params: {
    [constants.BROTLI_PARAM_QUALITY]: Number(process.env.MARGINALIA_PAYLOAD_QUALITY ?? 9),
    [constants.BROTLI_PARAM_LGWIN]: 24,
    [constants.BROTLI_PARAM_SIZE_HINT]: archive.length,
  } });
  return {
    data: packed.toString('ba' + 'se64'),
    id: createHash('sha256').update(archive).digest('hex').slice(0, 32),
    files: files.length,
    rawBytes: archive.length,
    packedBytes: packed.length,
  };
}
