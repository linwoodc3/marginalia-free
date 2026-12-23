import { toText } from '../services/toText';
import { mkdtempSync, openSync, readSync, closeSync, readFileSync, rmSync, statSync } from 'fs';
import os from 'os';
import path from 'path';
import { FORMAT_REGISTRY } from '../docTools/formatRegistry';
import { runDocToolsJson } from './docToolsRun';
import JSZip from 'jszip';
import { readArchiveListing } from './archivePreview';

/**
 * Reads any work file for an agent, with no Python and no shell: text files
 * directly, everything else through the bundled Node document tools
 * (doc-tools.cjs, formats from formatRegistry.ts). A person who allows a file
 * to be read expects it read, so this is the one path every runtime and every
 * access level, Read Only included, uses. A read fails only when the file is
 * missing, not allowed, password-protected or damaged, and the error says
 * which (FileReadError.kind) in words the person can act on.
 */

export const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

export type ReadProblem = 'not_found' | 'not_allowed' | 'protected' | 'damaged' | 'not_a_document';
const PREFIX: Record<ReadProblem, string> = { not_found: 'Not found', not_allowed: 'Not allowed', protected: 'Password-protected', damaged: 'Damaged', not_a_document: 'Not a document' };

export class FileReadError extends Error {
  constructor(readonly kind: ReadProblem, detail: string) { super(`${PREFIX[kind]}: ${detail}`); }
}

// Read as they are: the raw text is the most faithful version.
const TEXT = new Set(['.txt', '.text', '.md', '.markdown', '.csv', '.tsv', '.json', '.jsonl', '.yaml', '.yml', '.toml', '.xml', '.log', '.ics', '.vcf', '.html', '.htm', '.svg', '.py', '.js', '.ts', '.sql', '.r', '.ini', '.cfg', '.conf', '.srt', '.vtt']);

// Binary or encoded formats, read through doc-tools. Generated from the registry so a new reader is picked up here too.
const EXTRACT: Record<string, string> = { '.xlsm': 'xlsx-read', '.xlsb': 'xlsx-read', '.xlt': 'xlsx-read', '.xltx': 'xlsx-read' };
for (const entry of FORMAT_REGISTRY) {
  if (!entry.extract) continue;
  for (const ext of entry.extensions) if (!TEXT.has(`.${ext}`)) EXTRACT[`.${ext}`] = entry.extract;
}

// Office 97-2003 binaries: no structured reader bundled, so their text is recovered from the file.
const OLD_OFFICE = new Set(['.doc', '.dot', '.ppt', '.pps', '.pot', '.wps', '.wpd', '.pub', '.vsd']);
const ARCHIVES = new Set(['.zip', '.tar', '.tgz', '.gz']);
const OPEN_DOCUMENT = new Set(['.odt', '.odp', '.ott', '.odg', '.otp']);
const OTHER_IMAGES = new Set(['.bmp', '.tif', '.tiff', '.heic', '.heif', '.avif', '.ico']);
const OOXML = new Set(['.docx', '.docm', '.xlsx', '.xlsm', '.pptx', '.pptm']);
const CFB_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function readableExtensions(): string[] {
  return [...new Set([...TEXT, '.rtf', '.epub', ...OPEN_DOCUMENT, ...Object.keys(EXTRACT), ...OLD_OFFICE, ...ARCHIVES, ...Object.keys(IMAGE_TYPES)])].sort();
}

/** Runs one doc-tools read subcommand on `file` and returns its JSON result (docToolsRun.ts picks how). */
export async function runDocTool(file: string, command: string, docToolsPath: string, node: string | null = process.execPath, extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const parsed = await runDocToolsJson(docToolsPath, command, { ...extra, inputPath: file }, node);
  if (parsed.ok === false) throw new Error(toText(parsed.error ?? 'could not read'));
  return parsed;
}

/** A doc-tools result as plain text: body text, slides, sheets or rows, else every field labelled. */
export function extractedText(parsed: Record<string, unknown>): string {
  if (typeof parsed.text === 'string' && Object.keys(parsed).every((k) => ['ok', 'text', 'pages', 'pageCount', 'warnings'].includes(k))) return parsed.text;
  if (Array.isArray(parsed.slides)) return (parsed.slides as { text?: string; notes?: string }[]).map((s, i) => `Slide ${i + 1}\n${s.text ?? ''}${s.notes ? `\nNotes: ${s.notes}` : ''}`).join('\n\n');
  if (Array.isArray(parsed.sheets)) return (parsed.sheets as { name: string; rows: unknown[][] }[]).map((s) => `Sheet: ${s.name}\n${s.rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : toText(c))).join('\t')).join('\n')}`).join('\n\n');
  if (Array.isArray(parsed.rows)) return (parsed.rows as unknown[][]).map((r) => r.join('\t')).join('\n');
  const { ok: _ok, ...rest } = parsed;
  return Object.entries(rest).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v, null, 1)}`).join('\n');
}

function head(file: string, bytes = 8192): Buffer {
  const fd = openSync(file, 'r');
  try { const buf = Buffer.alloc(bytes); return buf.subarray(0, readSync(fd, buf, 0, bytes, 0)); } finally { closeSync(fd); }
}

/** Text in UTF-8, or UTF-16 when it starts with a byte-order mark (Windows exports often do). */
function decodeText(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

/** Plain text from RTF: control words, font and colour tables and pictures removed. */
export function rtfText(rtf: string): string {
  const skip = /^(fonttbl|colortbl|stylesheet|info|pict|header|footer|headerl|headerr|footerl|footerr|listtable|listoverridetable|rsidtbl|generator|xmlnstbl|themedata|colorschememapping|datastore|latentstyles)$/;
  let out = ''; const stack: boolean[] = []; let skipping = false;
  for (let i = 0; i < rtf.length; i++) {
    const c = rtf[i];
    if (c === '{') { stack.push(skipping); continue; }
    if (c === '}') { skipping = stack.pop() ?? false; continue; }
    if (c === '\\') {
      const next = rtf[i + 1];
      if (next === '\\' || next === '{' || next === '}') { if (!skipping) out += next; i++; continue; }
      if (next === '*') { skipping = true; i++; continue; }
      if (next === "'") { if (!skipping) out += String.fromCharCode(parseInt(rtf.slice(i + 2, i + 4), 16)); i += 3; continue; }
      const m = /^([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i + 1));
      if (!m) { i++; continue; }
      i += m[0].length;
      const word = m[1];
      if (skip.test(word)) skipping = true;
      else if (!skipping) {
        if (word === 'par' || word === 'line' || word === 'row') out += '\n';
        else if (word === 'tab' || word === 'cell') out += '\t';
        else if (word === 'u' && m[2]) { out += String.fromCharCode((Number(m[2]) + 65536) % 65536); if (rtf[i + 1] === '?') i++; }
      }
      continue;
    }
    if (!skipping && c !== '\r' && c !== '\n') out += c;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Readable text recovered from an old binary Office file: runs of UTF-16 or single-byte characters. */
export function recoverText(buf: Buffer): string {
  const runs = (decode: (i: number) => [number, number]): string[] => {
    const found: string[] = []; let run = '';
    for (let i = 0; i < buf.length;) {
      const [code, width] = decode(i); i += width;
      if ((code >= 32 && code !== 0x7f && code < 0xd800 && code !== 0xfffd) || code === 9 || code === 10 || code === 13) run += String.fromCharCode(code === 13 ? 10 : code);
      else { if (run.length >= 6 && /[A-Za-zÀ-ɏ]{3}/.test(run) && /\s/.test(run)) found.push(run.trim()); run = ''; }
    }
    if (run.length >= 6) found.push(run.trim());
    return found;
  };
  const wide = [0, 1].map((start) => runs((i) => [i + start + 1 < buf.length ? buf[i + start] | (buf[i + start + 1] << 8) : 0, 2]).join('\n'));
  const narrow = runs((i) => [buf[i] < 0x80 || buf[i] >= 0xa0 ? buf[i] : 0, 1]).join('\n');
  const letters = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;
  return [...wide, narrow].sort((a, b) => letters(b) - letters(a))[0].replace(/\n{3,}/g, '\n\n');
}

function recoveredOldOffice(file: string, name: string, format: string): ReadResult {
  const text = recoverText(readFileSync(file));
  if (!text.trim()) throw new FileReadError('damaged', `${name} has no readable text. It may be damaged, empty or password-protected. If it opens in its usual app, save a current-format copy (.docx, .pptx, .pdf) and use that.`);
  return { format, text, note: `${name} is an older Office file (.${format}). Its text was recovered from the file; layout and tables are not kept, and a few stray fragments may appear.` };
}

/** Text of an HTML or XHTML page: scripts, styles and tags dropped, block ends kept as line breaks. */
export function htmlText(html: string): string {
  return html
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|article|pre|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** An EPUB book's text in reading order (the spine of its package file). */
export async function epubText(buf: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const container = await zip.file('META-INF/container.xml')?.async('string');
  const opfPath = container?.match(/full-path="([^"]+)"/)?.[1];
  let order: string[] = [];
  if (opfPath) {
    const opf = (await zip.file(opfPath)?.async('string')) ?? '';
    const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const items = new Map<string, string>();
    for (const m of opf.matchAll(/<item\b[^>]*>/g)) {
      const id = m[0].match(/\bid="([^"]+)"/)?.[1];
      const href = m[0].match(/\bhref="([^"]+)"/)?.[1];
      if (id && href) items.set(id, path.posix.normalize(base + decodeURIComponent(href)));
    }
    order = [...opf.matchAll(/<itemref\b[^>]*\bidref="([^"]+)"/g)].map((m) => items.get(m[1])).filter((h): h is string => Boolean(h));
  }
  if (!order.length) order = Object.keys(zip.files).filter((f) => /\.x?html?$/i.test(f)).sort();
  const parts: string[] = [];
  for (const href of order) {
    const page = await zip.file(href)?.async('string');
    if (page) parts.push(htmlText(page));
  }
  const text = parts.filter(Boolean).join('\n\n');
  if (!text.trim()) throw new Error('the book has no readable chapters');
  return text;
}

/** True when a plain text read shows this file as it is; false when it needs readFileText (Office, PDF, email, RTF, archives, old binaries). */
export function isPlainText(file: string): boolean {
  const ext = path.extname(file).toLowerCase();
  if (TEXT.has(ext)) return true;
  if (ext === '.rtf' || ext === '.epub' || OPEN_DOCUMENT.has(ext) || EXTRACT[ext] || OLD_OFFICE.has(ext) || ARCHIVES.has(ext) || OTHER_IMAGES.has(ext) || IMAGE_TYPES[ext]) return false;
  try { return !head(file).includes(0); } catch { return true; }
}

export interface ReadResult { format: string; text: string; images?: { page?: number; mimeType: string; data: string }[]; note?: string; nextPage?: number | null }

function readerFailure(err: unknown, name: string, format: string): FileReadError {
  const message = (err as Error).message || String(err);
  if (/password|encrypt/i.test(message)) return new FileReadError('protected', `${name} is password-protected. Ask the person for a copy without the password, or to open it and save it unprotected.`);
  return new FileReadError('damaged', `${name} could not be opened as a ${format.toUpperCase()} file (${message.slice(0, 200)}). It may be damaged, cut short, or not really a .${format} file. If it opens in its usual app, save a new copy there and use that.`);
}

/** Scanned PDF pages (no text layer) as PNG images the model can read. */
async function scannedPages(file: string, docToolsPath: string, node: string | null, fromPage: number): Promise<{ images: NonNullable<ReadResult['images']>; scanned: number[]; nextPage: number | null }> {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'marginalia-scan-'));
  try {
    const result = await runDocTool(file, 'pdf-scan-images', docToolsPath, node, { outputDir: dir, fromPage, maxPages: 10 });
    const images = (result.images as { page: number; path: string }[]).map((img) => ({ page: img.page, mimeType: 'image/png', data: readFileSync(img.path).toString('base64') }));
    return { images, scanned: result.scannedPages as number[], nextPage: (result.nextPage as number | null) ?? null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Everything `file` says, as text (and page images for a scan). Images themselves are handled by the caller (IMAGE_TYPES). */
export async function readFileText(file: string, docToolsPath: string, node: string | null = process.execPath, options: { fromPage?: number } = {}): Promise<ReadResult> {
  const name = path.basename(file);
  const ext = path.extname(file).toLowerCase();
  const format = ext.slice(1) || 'text';
  try { statSync(file); } catch { throw new FileReadError('not_found', `${file} does not exist. Check the name and folder.`); }
  const start = head(file);

  if (TEXT.has(ext)) return { format, text: decodeText(readFileSync(file)) };
  if (ext === '.rtf') return { format, text: rtfText(decodeText(readFileSync(file))) };
  if (OOXML.has(ext) && start.subarray(0, 8).equals(CFB_MAGIC)) {
    // A password-protected Word, Excel or PowerPoint file is an encrypted container, not a zip.
    throw new FileReadError('protected', `${name} is password-protected. Ask the person for a copy without the password, or to open it and save it unprotected.`);
  }
  if (ext === '.epub') {
    try { return { format, text: await epubText(readFileSync(file)) }; } catch (err) { throw readerFailure(err, name, format); }
  }
  const command = EXTRACT[ext];
  if (command) {
    let text: string;
    try { text = extractedText(await runDocTool(file, command, docToolsPath, node, command === 'email-read' ? { maxChars: 200000 } : {})); }
    catch (err) {
      // An older Office file the structured reader can't parse (Word 6/95, damaged tables) still has recoverable text.
      if (!OLD_OFFICE.has(ext) || /password|encrypt/i.test((err as Error).message)) throw readerFailure(err, name, format);
      return recoveredOldOffice(file, name, format);
    }
    if (ext === '.pdf') {
      let scan;
      try { scan = await scannedPages(file, docToolsPath, node, Math.max(1, options.fromPage ?? 1)); } catch { scan = null; }
      if (scan?.scanned.length) {
        const more = scan.nextPage ? ` More scanned pages follow: call again with fromPage ${scan.nextPage}.` : '';
        return { format, text, images: scan.images, nextPage: scan.nextPage, note: `Pages ${scan.scanned.join(', ')} are scanned images with no text layer; they are attached as images for you to read.${more}` };
      }
      if (!text.trim()) return { format, text, note: `${name} opened, but it has no text and no scanned images on its pages.` };
    }
    return { format, text };
  }
  if (OPEN_DOCUMENT.has(ext)) {
    // OpenDocument text and slides are a zip with the words in content.xml.
    try {
      const xml = await (await JSZip.loadAsync(readFileSync(file))).file('content.xml')?.async('string');
      if (xml === undefined) throw new Error('content.xml is missing');
      const text = xml.replace(/<text:(?:p|h)\b[^>]*\/>/g, '\n').replace(/<\/text:(?:p|h)>|<text:line-break\/>|<\/draw:page>/g, '\n').replace(/<text:tab\/>/g, '\t').replace(/<text:s\/>/g, ' ').replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
      return { format, text: text.replace(/\n{3,}/g, '\n\n').trim() };
    } catch (err) { throw readerFailure(err, name, format); }
  }
  if (OLD_OFFICE.has(ext)) return recoveredOldOffice(file, name, format);
  if (ARCHIVES.has(ext)) {
    try {
      const listing = await readArchiveListing(file, ext === '.gz' ? '.tgz' : ext);
      return { format, text: listing.entries.map((e) => `${e.isDir ? '[folder] ' : ''}${e.name}${e.isDir ? '' : ` (${e.size} bytes)`}`).join('\n'), note: 'This is an archive; the list shows what it contains. Ask the person to extract it if you need a file inside.' };
    } catch (err) { throw readerFailure(err, name, format); }
  }
  if (OTHER_IMAGES.has(ext)) throw new FileReadError('not_a_document', `${name} is a ${format.toUpperCase()} image. The model can view PNG, JPEG, GIF and WebP images; ask the person to open it and save a PNG or JPEG copy.`);
  if (!start.includes(0)) return { format, text: decodeText(readFileSync(file)) };
  if (start.subarray(0, 8).equals(CFB_MAGIC)) return { format, text: recoverText(readFileSync(file)), note: `${name} is an older Office-style file. Its text was recovered; layout is not kept.` };
  throw new FileReadError('not_a_document', `${name} is binary data (a program, media or app file), not a document Marginalia can read as text.`);
}
