import { DOMParser } from '@xmldom/xmldom';
import { createHash } from 'crypto';
import { decodeEntities, htmlToMarkdown, type HtmlImage } from './noteHtml';
import { parseDelimitedRows } from './delimitedText';
import { FOLDER_NAMES, type LayoutStyle } from './noteMigrationCopy';
import { baseFileContent, indexNoteContent } from './noteMigrationGraph';

import { t as i18nT } from '../i18n/t';
/**
 * Moving notes into Obsidian: read an export, plan where every note and file will go, and show
 * that plan, all before anything is written. Nothing here touches the vault. The part that
 * writes is noteMigrationRun.ts, and it only runs a plan the person has seen.
 */

// ---------- what a reader gets and gives ----------

export interface SourceFile {
  /** Path inside the export or folder, with / between parts. */
  path: string;
  size: number;
  mtime?: number;
  read: () => Promise<Uint8Array>;
}

export interface ImportAttachment {
  /** Original path inside the export (for link repair); empty for pictures taken out of a note. */
  sourcePath: string;
  name: string;
  mime?: string;
  size: number;
  read: () => Promise<Uint8Array>;
}

export interface ImportItem {
  id: string;
  title: string;
  sourcePath: string;
  folders: string[];
  created?: number;
  updated?: number;
  tags: string[];
  body: string;
  /** Names of attachments this note shows, as written in `body` as ![[name]] placeholders already. */
  attachmentNames: string[];
  extra?: Record<string, string>;
}

export interface ReadResult {
  items: ImportItem[];
  attachments: ImportAttachment[];
  warnings: string[];
}

export const LIMITS = {
  /** A note larger than this is kept as a file, not read into memory as text. */
  maxNoteBytes: 20 * 1024 * 1024,
  maxEnexBytes: 600 * 1024 * 1024,
  maxFiles: 200_000,
  maxZipBytes: 4 * 1024 ** 3,
};

// ---------- safe names and paths ----------

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** One folder or file name that is safe on Windows, macOS, Linux and inside a [[link]]. */
export function safeSegment(name: string, fallback: string = FOLDER_NAMES.untitled): string {
  let s = name.normalize('NFC').split('').map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');
  if (!s) s = fallback;
  if (RESERVED.test(s)) s = `${s}_`;
  if (s.length > 120) s = s.slice(0, 120).trim();
  return s;
}

/** A path from an export, with anything that could leave its folder removed ("..", drive letters, leading slashes). */
export function safeRelPath(path: string): string {
  return path.replace(/\\/g, '/').split('/').map((p) => p.trim()).filter((p) => p && p !== '.' && p !== '..' && !/^[a-zA-Z]:$/.test(p)).join('/');
}

const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|__MACOSX|\.git|\.obsidian|\.trash|node_modules)(\/|$)|(^|\/)\._[^/]*$|~\$[^/]*$/i;
export function isJunk(path: string): boolean { return JUNK.test(path); }

export function extOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}
export function baseNoExt(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(0, i) : base;
}
function dirOf(path: string): string { const i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }

const NOTION_ID = /\s+[0-9a-f]{32}$/i;
/** "Meeting notes 3f9a…(32 hex)" becomes "Meeting notes". Only the trailing ID is removed. */
export function stripNotionId(name: string): string { return name.replace(NOTION_ID, ''); }

function textOf(bytes: Uint8Array): string {
  let s = new TextDecoder('utf-8').decode(bytes);
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return s.replace(/\r\n?/g, '\n');
}

let counter = 0;
const nextId = () => `n${(++counter).toString(36)}`;

const NOTE_EXT = new Set(['md', 'markdown', 'txt', 'text']);
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic', 'avif']);
const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'application/pdf': 'pdf', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a', 'audio/mp4': 'm4a', 'video/mp4': 'mp4', 'text/plain': 'txt', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' };

// ---------- generic Markdown / text exports (Notion, Bear, Joplin, Logseq, plain folders …) ----------

interface FrontmatterSplit { front: string[] | null; body: string }
function splitFrontmatter(text: string): FrontmatterSplit {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  return m ? { front: m[1].split('\n'), body: text.slice(m[0].length) } : { front: null, body: text };
}

/** Notion puts a page's properties as "Key: value" lines straight after the title. */
function liftNotionProperties(body: string): { body: string; props: Record<string, string> } {
  const lines = body.split('\n');
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (!lines[i]?.startsWith('# ')) return { body, props: {} };
  const heading = i;
  i++;
  while (i < lines.length && lines[i].trim() === '') i++;
  const props: Record<string, string> = {};
  const start = i;
  while (i < lines.length) {
    const m = /^([A-Za-z][\w ()/-]{0,40}):\s+(.+)$/.exec(lines[i]);
    if (!m || /^https?$/i.test(m[1])) break;
    props[m[1].trim()] = m[2].trim();
    i++;
  }
  if (Object.keys(props).length < 1 || (i < lines.length && lines[i].trim() !== '')) return { body, props: {} };
  return { body: [...lines.slice(0, heading + 1), ...lines.slice(start === i ? start : i)].join('\n'), props };
}

function parseLooseDate(text: string): number | undefined {
  const t = Date.parse(text.replace(/^@/, ''));
  return Number.isFinite(t) ? t : undefined;
}

function csvToNoteBody(text: string): string {
  let rows: string[][];
  try { rows = parseDelimitedRows(text, ','); } catch { return ''; }
  if (!rows.length) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const cell = (c: string | undefined) => (c ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => cell(r[i])).join(' | ')} |`;
  const shown = rows.slice(0, 501);
  const out = [line(shown[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...shown.slice(1).map(line)];
  if (rows.length > 501) out.push('', i18nT(`Only the first 500 rows are shown. The full table is in the original CSV file kept with this note.`));
  return out.join('\n');
}

export interface ReadOptions {
  sourceId: string;
  sourceName: string;
}

export async function readMarkdownExport(files: SourceFile[], opts: ReadOptions): Promise<ReadResult> {
  const warnings: string[] = [];
  const items: ImportItem[] = [];
  const attachments: ImportAttachment[] = [];
  const notion = opts.sourceId === 'notion';
  let skippedBig = 0;
  for (const file of files) {
    const path = safeRelPath(file.path);
    if (!path || isJunk(path)) continue;
    const ext = extOf(path);
    const isNote = NOTE_EXT.has(ext);
    const isCsvDb = ext === 'csv' && notion && file.size <= LIMITS.maxNoteBytes;
    if ((isNote || isCsvDb) && file.size <= LIMITS.maxNoteBytes) {
      let text: string;
      try { text = textOf(await file.read()); } catch { warnings.push(i18nT("Could not read {0}; it was kept as a file.", path)); attachments.push(asAttachment(file, path)); continue; }
      const folders = dirOf(path).split('/').filter(Boolean).map((p) => (notion ? stripNotionId(p) : p));
      let title = baseNoExt(path);
      if (notion) title = stripNotionId(title);
      let body = text;
      const extra: Record<string, string> = {};
      let created: number | undefined = file.mtime;
      let updated: number | undefined = file.mtime;
      const tags: string[] = [];
      if (isCsvDb) {
        body = csvToNoteBody(text);
        title = `${title} (table)`;
        attachments.push(asAttachment(file, path));
      } else {
        const fm = splitFrontmatter(body);
        if (fm.front) {
          extra.__frontmatter = fm.front.join('\n');
          body = fm.body;
        }
        if (notion) {
          const lifted = liftNotionProperties(body);
          body = lifted.body;
          for (const [k, v] of Object.entries(lifted.props)) {
            const key = k.toLowerCase();
            if (key === 'created' || key === 'created time') created = parseLooseDate(v) ?? created;
            else if (key === 'last edited' || key === 'last edited time' || key === 'updated') updated = parseLooseDate(v) ?? updated;
            else if (key === 'tags' || key === 'tag') tags.push(...v.split(',').map((s) => s.trim()).filter(Boolean));
            else extra[`notion ${k}`] = v;
          }
        }
        const h1 = /^\s*#\s+(.+?)\s*\n/.exec(body);
        if (h1) {
          const heading = h1[1].trim();
          if (!notion && (ext === 'md' || ext === 'markdown') && /^(untitled|new note)$/i.test(title)) title = heading;
          if (heading.toLowerCase() === title.toLowerCase()) body = body.slice(h1[0].length);
        } else if (ext === 'txt' && /^(untitled|new note)$/i.test(title)) {
          const first = body.split('\n').find((l) => l.trim());
          if (first) title = first.trim().slice(0, 80);
        }
      }
      items.push({ id: nextId(), title: title || FOLDER_NAMES.untitled, sourcePath: path, folders, created, updated, tags, body: body.trim(), attachmentNames: [], extra });
    } else if (isNote || isCsvDb) {
      skippedBig++;
      attachments.push(asAttachment(file, path));
    } else if ((ext === 'html' || ext === 'htm') && file.size <= LIMITS.maxNoteBytes) {
      // A Notion export made as HTML: the pages are notes, so read them like any web page.
      const found: ImportAttachment[] = [];
      const converted = htmlToMarkdown(textOf(await file.read()), { image: (img) => embeddedImage(img, found) });
      attachments.push(...found);
      let title = baseNoExt(path);
      if (notion) title = stripNotionId(title);
      const h1 = /^#\s+(.+)$/m.exec(converted.markdown);
      let body = converted.markdown;
      if (h1 && h1[1].trim().toLowerCase() === title.toLowerCase()) body = body.replace(h1[0], '').trim();
      items.push({ id: nextId(), title: title || FOLDER_NAMES.untitled, sourcePath: path, folders: dirOf(path).split('/').filter(Boolean).map((p) => (notion ? stripNotionId(p) : p)), created: file.mtime, updated: file.mtime, tags: [], body, attachmentNames: found.map((a) => a.name), extra: {} });
    } else {
      attachments.push(asAttachment(file, path));
    }
  }
  if (skippedBig) warnings.push(`${skippedBig} note file(s) were too large to read as text and were kept as files instead.`);
  return { items, attachments, warnings };
}

function asAttachment(file: SourceFile, path: string): ImportAttachment {
  return { sourcePath: path, name: path.slice(path.lastIndexOf('/') + 1), size: file.size, read: file.read };
}

// ---------- HTML pages ----------

export async function readHtmlExport(files: SourceFile[], opts: ReadOptions): Promise<ReadResult> {
  const warnings: string[] = [];
  const items: ImportItem[] = [];
  const attachments: ImportAttachment[] = [];
  for (const file of files) {
    const path = safeRelPath(file.path);
    if (!path || isJunk(path)) continue;
    const ext = extOf(path);
    if (ext !== 'html' && ext !== 'htm') { attachments.push(asAttachment(file, path)); continue; }
    if (file.size > LIMITS.maxNoteBytes) { warnings.push(`${path} is too large to convert and was kept as a file.`); attachments.push(asAttachment(file, path)); continue; }
    const text = textOf(await file.read());
    const found: ImportAttachment[] = [];
    const converted = htmlToMarkdown(text, { image: (img) => embeddedImage(img, found) });
    const names: string[] = [];
    for (const a of found) { attachments.push(a); names.push(a.name); }
    const h1 = /^#\s+(.+)$/m.exec(converted.markdown);
    const title = (converted.title || (h1 ? h1[1] : '') || baseNoExt(path)).trim();
    items.push({
      id: nextId(), title: title || baseNoExt(path), sourcePath: path, folders: dirOf(path).split('/').filter(Boolean),
      created: file.mtime, updated: file.mtime, tags: [], body: converted.markdown, attachmentNames: names, extra: { source: opts.sourceName },
    });
  }
  return { items, attachments, warnings };
}

/** Takes a picture that is stored inside the page (data:...) out as a file and returns the link to it. */
function embeddedImage(img: HtmlImage, sink: ImportAttachment[]): string | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(img.src);
  if (!m) return null;
  const mime = (m[1] || 'application/octet-stream').toLowerCase();
  let bytes: Uint8Array;
  try { bytes = m[2] ? Uint8Array.from(Buffer.from(m[3], 'base64')) : new TextEncoder().encode(decodeURIComponent(m[3])); } catch { return null; }
  const ext = MIME_EXT[mime] ?? 'bin';
  const name = `${safeSegment(img.alt || 'image').slice(0, 40)}-${md5(bytes).slice(0, 8)}.${ext}`;
  sink.push({ sourcePath: '', name, mime, size: bytes.length, read: async () => bytes });
  return `![[${name}]]`;
}

// ---------- Evernote (.enex) ----------

function md5(bytes: Uint8Array): string { return createHash('md5').update(bytes).digest('hex'); }
function enexDate(text: string | undefined): number | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/.exec((text ?? '').trim());
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : undefined;
}
function childText(el: Element, name: string): string | undefined {
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (n as Element).tagName === name) return n.textContent ?? '';
  return undefined;
}
function children(el: Element, name: string): Element[] {
  const out: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (n as Element).tagName === name) out.push(n as Element);
  return out;
}

export async function readEnex(files: SourceFile[]): Promise<ReadResult> {
  const warnings: string[] = [];
  const items: ImportItem[] = [];
  const attachments: ImportAttachment[] = [];
  for (const file of files) {
    const path = safeRelPath(file.path);
    if (extOf(path) !== 'enex' || isJunk(path)) continue;
    if (file.size > LIMITS.maxEnexBytes) { warnings.push(`${path} is larger than ${Math.round(LIMITS.maxEnexBytes / 1048576)} MB. Export that notebook in smaller parts and try again.`); continue; }
    const notebook = safeSegment(baseNoExt(path), FOLDER_NAMES.evernote);
    let doc: ReturnType<InstanceType<typeof DOMParser>['parseFromString']>;
    const problems: string[] = [];
    try {
      doc = new DOMParser({ errorHandler: { warning: () => undefined, error: (m: string) => problems.push(String(m)), fatalError: (m: string) => problems.push(String(m)) } }).parseFromString(textOf(await file.read()), 'text/xml');
    } catch { warnings.push(`${path} could not be read as an Evernote export.`); continue; }
    const notes = Array.from(doc.getElementsByTagName('note'));
    if (!notes.length) { warnings.push(`${path} has no notes in it. If it should, export it again from Evernote.`); continue; }
    let n = 0;
    for (const note of notes) {
      n++;
      const title = (childText(note, 'title') ?? '').trim() || `${FOLDER_NAMES.untitled} ${notebook} ${n}`;
      const created = enexDate(childText(note, 'created'));
      const updated = enexDate(childText(note, 'updated')) ?? created;
      const tags = children(note, 'tag').map((t) => (t.textContent ?? '').trim()).filter(Boolean);
      const byHash = new Map<string, ImportAttachment>();
      const noteAttachments: ImportAttachment[] = [];
      for (const res of children(note, 'resource')) {
        const dataEl = children(res, 'data')[0];
        const b64 = (dataEl?.textContent ?? '').replace(/\s+/g, '');
        if (!b64) continue;
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(Buffer.from(b64, 'base64')); } catch { continue; }
        const mime = (childText(res, 'mime') ?? '').trim().toLowerCase();
        const attrs = children(res, 'resource-attributes')[0];
        const fileName = attrs ? (childText(attrs, 'file-name') ?? '').trim() : '';
        const ext = extOf(fileName) || MIME_EXT[mime] || 'bin';
        const base = safeSegment(fileName ? baseNoExt(fileName) : `${safeSegment(title).slice(0, 40)} attachment`, 'attachment');
        const att: ImportAttachment = { sourcePath: '', name: `${base}-${md5(bytes).slice(0, 8)}.${ext}`, mime, size: bytes.length, read: async () => bytes };
        byHash.set(md5(bytes), att);
        noteAttachments.push(att);
      }
      const used = new Set<ImportAttachment>();
      const content = childText(note, 'content') ?? '';
      const converted = htmlToMarkdown(content, {
        image: (img) => {
          const att = img.hash ? byHash.get(img.hash.toLowerCase()) : undefined;
          if (!att) return img.src ? null : `*(an attachment that was not in the export)*`;
          used.add(att);
          return `![[${att.name}]]`;
        },
      });
      // files the note had but never showed inline still belong with it
      const unplaced = noteAttachments.filter((a) => !used.has(a));
      let body = converted.markdown;
      if (unplaced.length) body += `\n\n${unplaced.map((a) => `![[${a.name}]]`).join('\n')}`;
      const extra: Record<string, string> = {};
      const attrs = children(note, 'note-attributes')[0];
      const url = attrs ? (childText(attrs, 'source-url') ?? '').trim() : '';
      if (url) extra['source url'] = url;
      const author = attrs ? (childText(attrs, 'author') ?? '').trim() : '';
      if (author) extra.author = author;
      attachments.push(...noteAttachments);
      items.push({ id: nextId(), title, sourcePath: `${path}#${n}`, folders: [notebook], created, updated, tags, body: body.trim(), attachmentNames: noteAttachments.map((a) => a.name), extra });
    }
    if (problems.length) warnings.push(`${path}: the file had ${problems.length} formatting problem(s); notes were read as far as possible.`);
  }
  return { items, attachments, warnings };
}

// ---------- Google Keep (Takeout) ----------

interface KeepNote {
  title?: string; textContent?: string; textContentHtml?: string; listContent?: Array<{ text?: string; isChecked?: boolean }>;
  labels?: Array<{ name?: string }>; createdTimestampUsec?: number; userEditedTimestampUsec?: number;
  isTrashed?: boolean; isArchived?: boolean; attachments?: Array<{ filePath?: string; mimetype?: string }>;
}

export async function readKeep(files: SourceFile[]): Promise<ReadResult> {
  const warnings: string[] = [];
  const items: ImportItem[] = [];
  const attachments: ImportAttachment[] = [];
  const byPath = new Map(files.map((f) => [safeRelPath(f.path).toLowerCase(), f]));
  let trashed = 0, bad = 0;
  for (const file of files) {
    const path = safeRelPath(file.path);
    if (extOf(path) !== 'json' || isJunk(path) || file.size > LIMITS.maxNoteBytes) continue;
    let note: KeepNote;
    try { note = JSON.parse(textOf(await file.read())) as KeepNote; } catch { bad++; continue; }
    if (!note || typeof note !== 'object' || (note.textContent === undefined && note.listContent === undefined && note.title === undefined)) continue;
    if (note.isTrashed) { trashed++; continue; }
    const created = note.createdTimestampUsec ? Math.round(note.createdTimestampUsec / 1000) : file.mtime;
    const updated = note.userEditedTimestampUsec ? Math.round(note.userEditedTimestampUsec / 1000) : created;
    const lines: string[] = [];
    if (note.textContentHtml && /<[a-z]/i.test(note.textContentHtml)) lines.push(htmlToMarkdown(note.textContentHtml).markdown);
    else if (note.textContent) lines.push(note.textContent.replace(/\r\n?/g, '\n'));
    if (note.listContent?.length) lines.push(note.listContent.map((i) => `- [${i.isChecked ? 'x' : ' '}] ${i.text ?? ''}`).join('\n'));
    const names: string[] = [];
    for (const a of note.attachments ?? []) {
      const rel = a.filePath ? safeRelPath(`${dirOf(path)}/${a.filePath}`).toLowerCase() : '';
      const f = byPath.get(rel);
      if (f) { attachments.push(asAttachment(f, safeRelPath(f.path))); names.push(f.path.slice(f.path.lastIndexOf('/') + 1)); lines.push(`![[${f.path.slice(f.path.lastIndexOf('/') + 1)}]]`); }
    }
    const first = (note.textContent ?? '').split('\n').find((l) => l.trim());
    const title = (note.title ?? '').trim() || (first ? first.trim().slice(0, 60) : `${FOLDER_NAMES.keepNote} ${new Date(created ?? 0).toISOString().slice(0, 10)}`);
    items.push({
      id: nextId(), title, sourcePath: path, folders: note.isArchived ? ['Archived'] : [], created, updated,
      tags: (note.labels ?? []).map((l) => (l.name ?? '').trim()).filter(Boolean), body: lines.join('\n\n').trim(), attachmentNames: names,
    });
  }
  // pictures Keep stored beside the notes that no note named stay as files
  const placed = new Set(attachments.map((a) => a.sourcePath));
  for (const file of files) {
    const path = safeRelPath(file.path);
    if (!path || isJunk(path) || extOf(path) === 'json' || extOf(path) === 'html' || placed.has(path)) continue;
    attachments.push(asAttachment(file, path));
  }
  if (trashed) warnings.push(`${trashed} note(s) were in Keep's trash and were left out.`);
  if (bad) warnings.push(`${bad} file(s) could not be read as Keep notes.`);
  return { items, attachments, warnings };
}

// ---------- Word documents ----------

export type DocxConverter = (bytes: Uint8Array) => Promise<{ html: string; messages: string[] }>;

export async function readDocx(files: SourceFile[], convert: DocxConverter, opts: ReadOptions): Promise<ReadResult> {
  const warnings: string[] = [];
  const items: ImportItem[] = [];
  const attachments: ImportAttachment[] = [];
  for (const file of files) {
    const path = safeRelPath(file.path);
    if (!path || isJunk(path)) continue;
    if (extOf(path) !== 'docx') { attachments.push(asAttachment(file, path)); continue; }
    if (file.size > 200 * 1024 * 1024) { warnings.push(`${path} is very large and was kept as a file.`); attachments.push(asAttachment(file, path)); continue; }
    try {
      const { html } = await convert(await file.read());
      const found: ImportAttachment[] = [];
      const converted = htmlToMarkdown(html, { image: (img) => embeddedImage(img, found) });
      attachments.push(...found);
      items.push({ id: nextId(), title: baseNoExt(path), sourcePath: path, folders: dirOf(path).split('/').filter(Boolean), created: file.mtime, updated: file.mtime, tags: [], body: converted.markdown, attachmentNames: found.map((a) => a.name), extra: { source: opts.sourceName } });
      // the original stays too, so nothing in the Word file is lost to the conversion
      attachments.push(asAttachment(file, path));
    } catch {
      warnings.push(`${path} could not be converted and was kept as a file.`);
      attachments.push(asAttachment(file, path));
    }
  }
  return { items, attachments, warnings };
}

// ---------- plan: where everything will go ----------

export type { LayoutStyle };

export interface Rule { kind: 'contains' | 'tag' | 'title' | 'path' | 'ext'; text: string; folder: string }

/**
 * Lines like "ext:csv -> Data" (files that are not notes), "invoice -> Finance", "tag:work -> Projects/Work", "title:Meeting -> Meetings",
 * "path:Recipes -> Kitchen". An arrow can be "->", "→" or "=>". Lines that do not parse come back in `errors`.
 */
export function parseRules(text: string): { rules: Rule[]; errors: string[] } {
  const rules: Rule[] = [];
  const errors: string[] = [];
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(.*?)\s*(?:->|→|=>)\s*(.+)$/.exec(line);
    if (!m || !m[1].trim()) { errors.push(`Line ${i + 1}: write it as "words -> Folder".`); continue; }
    const left = m[1].trim();
    const folder = safeRelPath(m[2].trim()).split('/').map((s) => safeSegment(s)).join('/');
    const kind = /^(tag|title|path|ext):/i.exec(left);
    const needle = (kind ? left.slice(kind[0].length) : left).trim();
    if (!needle || !folder) { errors.push(i18nT("Line {0}: it needs words before the arrow and a folder after it.", i + 1)); continue; }
    rules.push({ kind: (kind ? kind[1].toLowerCase() : 'contains') as Rule['kind'], text: needle, folder });
  }
  return { rules, errors };
}

export interface PlanOptions {
  style: LayoutStyle;
  /** Folder in the vault everything goes under, such as "Imported". Empty puts folders at the top. */
  root: string;
  /** Overrides for where a top-level group goes. Key is the group as shown in the preview. */
  groupFolders: Record<string, string>;
  rules: Rule[];
  /** Layout "ai": the folder a model chose for each note id (the vault path, when organizing notes already in the vault). */
  aiAssignments?: Record<string, string>;
  /** Groups, or single note ids, the person turned off. */
  excludedGroups: string[];
  excludedIds: string[];
  attachmentsFolder: string;
  /** Lower-cased paths and base names already in the vault, so nothing is overwritten or made ambiguous. */
  existingPaths: Set<string>;
  existingBasenames: Set<string>;
  /** Lower-cased file names (with extension) of every file in the vault. */
  existingFileNames: Set<string>;
  sourceName: string;
  today: string;
  /** Whether to write source, dates and tags into each note's properties. */
  addProperties: boolean;
  /** A .base file (Obsidian Bases) listing the imported notes as a table. Needs addProperties and runId. */
  addBase?: boolean;
  /** One index note per folder that links every note in it, so Graph view shows structure. */
  addIndexNotes?: boolean;
  /** Names this run in each note's properties and in the .base file. */
  runId?: string;
}

export interface PlannedNote {
  id: string; title: string; fileName: string; folder: string; path: string; group: string;
  reason: string; sourcePath: string; content: string;
}
export interface PlannedAttachment { name: string; path: string; sourcePath: string; size: number; read: () => Promise<Uint8Array> }
export interface Plan {
  notes: PlannedNote[];
  /** Index notes and the .base file: written with the notes, but not counted as imported notes. */
  extras: PlannedNote[];
  attachments: PlannedAttachment[];
  groups: Array<{ group: string; folder: string; count: number; examples: string[] }>;
  excluded: number;
  warnings: string[];
  unresolvedLinks: number;
  repairedLinks: number;
}

const PARA = [
  { folder: '4 Archive', words: ['archive', 'archived', 'old', 'done', 'completed', 'finished', 'past'] },
  { folder: '1 Projects', words: ['project', 'plan', 'launch', 'sprint', 'proposal', 'roadmap', 'milestone', 'deadline', 'client'] },
  { folder: '2 Areas', words: ['health', 'finance', 'budget', 'home', 'career', 'family', 'fitness', 'taxes', 'insurance', 'meeting', '1:1', 'work'] },
  { folder: '3 Resources', words: ['recipe', 'reference', 'research', 'how to', 'howto', 'guide', 'reading', 'book', 'article', 'tutorial', 'learning', 'ideas'] },
];


interface Bucket { folder: string; words: string[] }
const ZETTEL: Bucket[] = [
  { folder: '3 Maps', words: ['map of content', 'moc', 'index', 'overview', 'hub'] },
  { folder: '1 Literature', words: ['book', 'article', 'paper', 'source', 'reading', 'highlights', 'podcast', 'video', 'lecture', 'quote'] },
  { folder: '0 Fleeting', words: ['fleeting', 'quick', 'random', 'thought', 'scratch', 'brainstorm'] },
  { folder: '2 Permanent', words: ['concept', 'principle', 'idea', 'theory', 'insight', 'definition'] },
];
const JOHNNY: Bucket[] = [
  { folder: '90-99 Archive', words: ['archive', 'archived', 'old', 'completed', 'finished'] },
  { folder: '10-19 Admin', words: ['finance', 'tax', 'taxes', 'insurance', 'legal', 'contract', 'invoice', 'budget', 'receipt'] },
  { folder: '20-29 Work', words: ['project', 'client', 'meeting', 'proposal', 'roadmap', 'sprint', 'work'] },
  { folder: '30-39 Learning', words: ['book', 'course', 'research', 'reading', 'tutorial', 'study', 'lecture', 'learning'] },
  { folder: '40-49 Personal', words: ['health', 'family', 'home', 'travel', 'recipe', 'fitness', 'journal'] },
];
const GTD: Bucket[] = [
  { folder: '7 Done', words: ['done', 'completed', 'archive', 'archived'] },
  { folder: '4 Waiting for', words: ['waiting', 'follow up', 'follow-up', 'pending', 'delegated'] },
  { folder: '5 Someday', words: ['someday', 'maybe', 'wishlist', 'idea', 'ideas'] },
  { folder: '3 Projects', words: ['project', 'plan', 'launch', 'proposal', 'roadmap', 'milestone'] },
  { folder: '2 Next actions', words: ['todo', 'next', 'action', 'call', 'email', 'buy', 'schedule'] },
  { folder: '6 Reference', words: ['reference', 'manual', 'how to', 'howto', 'guide', 'recipe', 'notes', 'research'] },
];
const HYBRID: Bucket[] = [
  { folder: '07 Templates', words: ['template'] },
  { folder: '06 Maps of Content', words: ['map of content', 'moc', 'index', 'overview', 'hub'] },
  { folder: '04 Archives', words: ['archive', 'archived', 'old', 'done', 'completed', 'finished', 'past'] },
  { folder: '01 Projects', words: ['project', 'plan', 'launch', 'sprint', 'proposal', 'roadmap', 'milestone', 'deadline', 'client'] },
  { folder: '02 Areas', words: ['health', 'finance', 'budget', 'home', 'career', 'family', 'fitness', 'taxes', 'insurance', 'meeting', 'work'] },
  { folder: '03 Resources', words: ['recipe', 'reference', 'research', 'how to', 'howto', 'guide', 'reading', 'book', 'article', 'tutorial', 'learning'] },
];
HYBRID.unshift({ folder: '05 Daily Notes', words: ['daily note', 'journal'] });

/** The first bucket with a word in the title, folder or tags. What matches nothing waits in the Inbox. */
function byKeywords(item: ImportItem, buckets: Bucket[], first?: { folder: string; why: string }): Placement {
  if (first) return { group: first.folder, folder: first.folder, reason: first.why };
  const near = `${item.title} ${item.folders.join(' ')} ${item.tags.join(' ')}`.toLowerCase();
  for (const bucket of buckets) {
    const word = bucket.words.find((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'u').test(near));
    if (word) return { group: bucket.folder, folder: bucket.folder, reason: i18nT("Mentions \"{0}\"", word) };
  }
  return { group: FOLDER_NAMES.inbox, folder: FOLDER_NAMES.inbox, reason: i18nT('Could not tell; wait here for a look') };
}

const joinPath = (...parts: string[]) => parts.filter(Boolean).join('/');
const cleanFolderPath = (p: string) => safeRelPath(p).split('/').filter(Boolean).map((s) => safeSegment(s)).join('/');

function dateParts(ms: number | undefined): { y: string; m: string } | null {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  return { y: String(d.getUTCFullYear()), m: String(d.getUTCMonth() + 1).padStart(2, '0') };
}

export function tagName(tag: string): string {
  const t = tag.trim().replace(/^#+/, '').replace(/[\s]+/g, '-').replace(/[^\p{L}\p{N}_\-/]/gu, '');
  return /\p{L}/u.test(t) ? t : '';
}

interface Placement { group: string; folder: string; reason: string }

function place(item: ImportItem, opts: PlanOptions): Placement {
  const hay = `${item.title}\n${item.folders.join('/')}\n${item.tags.join(' ')}\n${item.body.slice(0, 1500)}`.toLowerCase();
  for (const rule of opts.rules) {
    const needle = rule.text.toLowerCase();
    const hit = rule.kind === 'tag' ? item.tags.some((t) => tagName(t).toLowerCase() === tagName(needle).toLowerCase())
      : rule.kind === 'title' ? item.title.toLowerCase().includes(needle)
        : rule.kind === 'path' ? item.folders.join('/').toLowerCase().includes(needle)
          : rule.kind === 'ext' ? false
            : hay.includes(needle);
    if (hit) return { group: rule.folder, folder: rule.folder, reason: i18nT("Your rule: {0}\"{1}\"", rule.kind === 'contains' ? '' : rule.kind + ' ', rule.text) };
  }
  switch (opts.style) {
    case 'ai': {
      const chosen = opts.aiAssignments?.[item.id];
      if (!chosen) return { group: FOLDER_NAMES.unsorted, folder: FOLDER_NAMES.unsorted, reason: i18nT('The AI has not sorted this one yet') };
      const parts = chosen.split('/').map((x) => safeSegment(x)).filter(Boolean);
      if (!parts.length || chosen === FOLDER_NAMES.unsorted) return { group: FOLDER_NAMES.unsorted, folder: FOLDER_NAMES.unsorted, reason: i18nT('The AI could not place this one') };
      return { group: parts[0], folder: parts.join('/'), reason: i18nT('Chosen by the AI') };
    }
    case 'keep': {
      const folders = item.folders.map((f) => safeSegment(f));
      return { group: folders[0] ?? FOLDER_NAMES.topLevel, folder: folders.join('/'), reason: i18nT('Same folder as before') };
    }
    case 'by-tag': {
      const tag = item.tags.map(tagName).find(Boolean);
      return tag ? { group: tag.split('/')[0], folder: tag.split('/').map((s) => safeSegment(s)).join('/'), reason: i18nT("First tag: {0}", tag) } : { group: FOLDER_NAMES.unsorted, folder: FOLDER_NAMES.unsorted, reason: i18nT('No tag') };
    }
    case 'by-date': {
      const d = dateParts(item.created ?? item.updated);
      return d ? { group: d.y, folder: `${d.y}/${d.m}`, reason: i18nT('Written {0}', `${d.y}-${d.m}`) } : { group: FOLDER_NAMES.undated, folder: FOLDER_NAMES.undated, reason: i18nT('No date in the export') };
    }
    case 'simple': {
      if (/^\d{4}-\d{2}-\d{2}\b/.test(item.title)) return { group: FOLDER_NAMES.journal, folder: FOLDER_NAMES.journal, reason: i18nT('Title starts with a date') };
      return { group: FOLDER_NAMES.notes, folder: FOLDER_NAMES.notes, reason: i18nT('Everything else') };
    }
    case 'para': return byKeywords(item, PARA);
    case 'zettelkasten': return byKeywords(item, ZETTEL);
    case 'johnny-decimal': return byKeywords(item, JOHNNY);
    case 'gtd': return byKeywords(item, GTD);
    case 'hybrid': return byKeywords(item, HYBRID, /^\d{4}-\d{2}-\d{2}\b/.test(item.title) ? { folder: '05 Daily Notes', why: i18nT('Title starts with a date') } : undefined);
    case 'moc': {
      const folders = item.folders.map((f) => safeSegment(f));
      return { group: folders[0] ?? FOLDER_NAMES.topLevel, folder: folders.join('/'), reason: i18nT('Same folder as before') };
    }
  }
}

function frontmatter(item: ImportItem, opts: PlanOptions): string[] {
  const lines: string[] = [];
  const existing = item.extra?.__frontmatter;
  const has = (key: string) => !!existing && new RegExp(`^${key}\\s*:`, 'mi').test(existing);
  const iso = (ms?: number) => (ms && Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '');
  if (opts.addProperties) {
    if (item.created && !has('created')) lines.push(`created: ${iso(item.created)}`);
    if (item.updated && !has('updated')) lines.push(`updated: ${iso(item.updated)}`);
    const tags = [...new Set(item.tags.map(tagName).filter(Boolean))];
    if (tags.length && !has('tags')) lines.push('tags:', ...tags.map((t) => `  - ${t}`));
    if (!has('source')) lines.push(`source: ${yamlString(opts.sourceName)}`);
    if (!has('imported')) lines.push(`imported: ${opts.today}`);
    if (opts.runId && !has('import_id')) lines.push(`import_id: ${yamlString(opts.runId)}`);
    for (const [k, v] of Object.entries(item.extra ?? {})) {
      if (k === '__frontmatter' || k === 'source') continue;
      const key = k.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-').toLowerCase();
      if (key && !has(key) && !lines.some((l) => l.startsWith(`${key}:`))) lines.push(`${key}: ${yamlString(v)}`);
    }
  }
  if (!existing && !lines.length) return [];
  return ['---', ...(existing ? existing.split('\n') : []), ...lines, '---'];
}
function yamlString(v: string): string { return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`; }

/** Makes `name` unique among names already taken, without ever matching one that exists. */
export function uniqueName(base: string, taken: Set<string>): string {
  let name = base;
  let n = 2;
  while (taken.has(name.toLowerCase())) name = `${base} ${n++}`;
  taken.add(name.toLowerCase());
  return name;
}

function resolveLinkTarget(rawTarget: string, fromDir: string): string[] {
  let target = rawTarget;
  try { target = decodeURIComponent(rawTarget); } catch { /* keep as written */ }
  target = target.replace(/\\/g, '/');
  const hashAt = target.indexOf('#');
  if (hashAt >= 0) target = target.slice(0, hashAt);
  target = target.replace(/\?.*$/, '');
  const parts = (target.startsWith('/') ? target.slice(1) : `${fromDir}/${target}`).split('/');
  const stack: string[] = [];
  for (const p of parts) { if (!p || p === '.') continue; if (p === '..') stack.pop(); else stack.push(p); }
  const full = stack.join('/');
  return [full.toLowerCase(), ...(full.toLowerCase().endsWith('.md') ? [] : [`${full.toLowerCase()}.md`])];
}

export function buildPlan(read: ReadResult, opts: PlanOptions): Plan {
  const warnings = [...read.warnings];
  const excludedGroups = new Set(opts.excludedGroups);
  const excludedIds = new Set(opts.excludedIds);
  const root = cleanFolderPath(opts.root);
  const names = new Set(opts.existingBasenames);
  const paths = new Set(opts.existingPaths);

  // 1. group and place every note
  const placed: Array<{ item: ImportItem; placement: Placement; folder: string }> = [];
  let excluded = 0;
  for (const item of read.items) {
    const placement = place(item, opts);
    if (excludedGroups.has(placement.group) || excludedIds.has(item.id)) { excluded++; continue; }
    const override = opts.groupFolders[placement.group];
    let folder = placement.folder;
    if (override !== undefined) {
      const rest = placement.folder.split('/').slice(placement.group.split('/').length).join('/');
      folder = joinPath(cleanFolderPath(override), rest);
    }
    placed.push({ item, placement, folder: joinPath(root, folder) });
  }

  // 2. give each one a name that cannot collide, anywhere in the vault
  const noteByPath = new Map<string, PlannedNote>();
  const titleBySource = new Map<string, string>();
  const notes: PlannedNote[] = [];
  for (const { item, placement, folder } of placed) {
    const base = uniqueName(safeSegment(item.title), names);
    let fileName = `${base}.md`;
    let path = joinPath(folder, fileName);
    if (paths.has(path.toLowerCase())) { const again = uniqueName(`${base} (imported)`, names); fileName = `${again}.md`; path = joinPath(folder, fileName); }
    paths.add(path.toLowerCase());
    const note: PlannedNote = { id: item.id, title: base, fileName, folder, path, group: placement.group, reason: placement.reason, sourcePath: item.sourcePath, content: '' };
    notes.push(note);
    noteByPath.set(item.id, note);
    titleBySource.set(item.sourcePath.toLowerCase(), base);
    if (!item.sourcePath.toLowerCase().endsWith('.md')) titleBySource.set(`${item.sourcePath.toLowerCase()}.md`, base);
  }

  // 3. attachments: one folder, and a file name that is unique in the whole vault
  const attFolder = joinPath(root, cleanFolderPath(opts.attachmentsFolder));
  const attachments: PlannedAttachment[] = [];
  const attBySource = new Map<string, string>();
  const attByName = new Map<string, string[]>();
  const renamed = new Map<string, string>();
  const takenFiles = new Set(opts.existingFileNames);
  const placedPictures = new Map<string, string>();
  for (const att of read.attachments) {
    if (!att.sourcePath && placedPictures.has(att.name)) continue; // the same picture shown in more than one note
    const ext = extOf(att.name);
    const stem = safeSegment(ext ? att.name.slice(0, -(ext.length + 1)) : att.name, 'file');
    let finalName = ext ? `${stem}.${ext}` : stem;
    for (let n = 2; takenFiles.has(finalName.toLowerCase()); n++) finalName = ext ? `${stem} ${n}.${ext}` : `${stem} ${n}`;
    takenFiles.add(finalName.toLowerCase());
    const path = joinPath(attFolder, finalName);
    paths.add(path.toLowerCase());
    attachments.push({ name: finalName, path, sourcePath: att.sourcePath, size: att.size, read: att.read });
    if (att.sourcePath) attBySource.set(att.sourcePath.toLowerCase(), finalName);
    else placedPictures.set(att.name, finalName);
    const list = attByName.get(att.name.toLowerCase()) ?? [];
    list.push(finalName);
    attByName.set(att.name.toLowerCase(), list);
    if (finalName !== att.name) renamed.set(att.name, finalName);
  }
  const renamedPictures = renamed;

  // 4. write each note's final text: properties, then the body with its links repaired
  let unresolved = 0, repaired = 0;
  const linkRe = /(!?)\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\s*\)/g;
  for (const note of notes) {
    const item = read.items.find((i) => i.id === note.id)!;
    const fromDir = dirOf(item.sourcePath.split('#')[0]);
    let body = item.body.replace(linkRe, (whole, bang: string, label: string, rawTarget: string) => {
      const target = rawTarget.startsWith('<') ? rawTarget.slice(1, -1) : rawTarget;
      if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target) && !/^file:/i.test(target)) return whole;
      const anchor = /#(.+)$/.exec(decodeSafe(target))?.[1];
      const keys = resolveLinkTarget(target, fromDir);
      for (const key of keys) {
        const title = titleBySource.get(key);
        if (title) { repaired++; return `[[${title}${anchor ? `#${anchor}` : ''}${label && label !== title && !bang ? `|${label}` : ''}]]`; }
        const att = attBySource.get(key);
        if (att) { repaired++; return IMAGE_EXT.has(extOf(att)) || bang ? `![[${att}]]` : `[[${att}]]`; }
      }
      // some exports write only the file name
      const base = decodeSafe(target).split('#')[0].split('/').pop() ?? '';
      const byName = attByName.get(base.toLowerCase());
      if (byName && byName.length === 1) { repaired++; return IMAGE_EXT.has(extOf(byName[0])) || bang ? `![[${byName[0]}]]` : `[[${byName[0]}]]`; }
      if (/\.(md|markdown|png|jpe?g|gif|webp|svg|pdf|docx?|xlsx?|pptx?|csv|txt|mp3|mp4|m4a|wav)$/i.test(decodeSafe(target).split('#')[0])) unresolved++;
      return whole;
    });
    // embedded pictures that had to be renamed to stay unique
    if (renamedPictures.size) body = body.replace(/!\[\[([^\]]+)\]\]/g, (whole, name: string) => (renamedPictures.has(name) ? `![[${renamedPictures.get(name)}]]` : whole));
    const front = frontmatter(item, opts);
    note.content = `${front.length ? front.join('\n') + '\n\n' : ''}${body.trim() ? body.trim() : ''}\n`;
  }
  // 5. extras that make the notes work with Bases and Graph view
  const extras: PlannedNote[] = [];
  const extra = (title: string, ext: string, group: string, folder: string, content: string, reason: string) => {
    const base = ext === 'md' ? uniqueName(safeSegment(title), names) : safeSegment(title);
    let fileName = `${base}.${ext}`;
    let path = joinPath(folder, fileName);
    for (let n = 2; paths.has(path.toLowerCase()); n++) { fileName = `${base} ${n}.${ext}`; path = joinPath(folder, fileName); }
    paths.add(path.toLowerCase());
    extras.push({ id: `extra-${extras.length}`, title: base, fileName, folder, path, group, reason, sourcePath: '', content });
  };
  if (opts.addIndexNotes) {
    const byGroup = new Map<string, PlannedNote[]>();
    for (const n of notes) byGroup.set(n.group, [...(byGroup.get(n.group) ?? []), n]);
    for (const [group, list] of byGroup) {
      if (list.length < 2) continue;
      const folder = list.map((n) => n.folder).sort((a, b) => a.length - b.length)[0];
      extra(`${group} index`, 'md', group, folder, indexNoteContent(group, list.map((n) => n.title), { today: opts.today, sourceName: opts.sourceName, runId: opts.runId }), i18nT('Index note for the folder'));
    }
  }
  if (opts.addBase && opts.addProperties && opts.runId && notes.length) {
    extra(`${opts.sourceName} import ${opts.today}`, 'base', '', root, baseFileContent({ sourceName: opts.sourceName, runId: opts.runId }), i18nT('Table of the imported notes'));
  }
  if (unresolved) warnings.push(`${unresolved} link(s) point to files that were not in the export. They are left as written.`);
  const groupMap = new Map<string, { folder: string; count: number; examples: string[] }>();
  for (const n of notes) {
    const g = groupMap.get(n.group) ?? { folder: n.folder.split('/').slice(0, root ? 1 + n.group.split('/').length : n.group.split('/').length).join('/'), count: 0, examples: [] };
    g.count++;
    if (g.examples.length < 3) g.examples.push(n.title);
    groupMap.set(n.group, g);
  }
  return {
    notes, extras, attachments, warnings, excluded, unresolvedLinks: unresolved, repairedLinks: repaired,
    groups: [...groupMap.entries()].map(([group, g]) => ({ group, ...g })).sort((a, b) => b.count - a.count || a.group.localeCompare(b.group)),
  };
}

/** Pictures taken out of notes that share a name with an earlier one; the plan keeps each name once. */
export function countSameNamePictures(read: ReadResult): number {
  const seen = new Set<string>();
  let same = 0;
  for (const a of read.attachments) { if (a.sourcePath) continue; if (seen.has(a.name)) same++; else seen.add(a.name); }
  return same;
}

function decodeSafe(s: string): string { try { return decodeURIComponent(s); } catch { return s; } }

// ---------- organizing notes already in the vault ----------

export interface VaultNote { path: string; basename: string; created?: number; updated?: number; tags: string[]; size: number }
export interface VaultMove { from: string; to: string; reason: string; group: string }
export interface VaultPlan {
  moves: VaultMove[];
  alreadyFit: number;
  skipped: Array<{ path: string; why: string }>;
  groups: Array<{ group: string; folder: string; count: number; examples: string[] }>;
  total: number;
}

const VAULT_NEVER = /(^|\/)\.[^/]+(\/|$)/;

/** What to move so the vault matches the chosen layout. Nothing is written. */
export function planVaultMoves(notes: VaultNote[], opts: PlanOptions & { skipFolders: string[]; onlyFolder?: string }): VaultPlan {
  const root = cleanFolderPath(opts.root);
  const skip = opts.skipFolders.map((s) => s.replace(/\/+$/, '').toLowerCase()).filter(Boolean);
  const only = (opts.onlyFolder ?? '').replace(/\/+$/, '').toLowerCase();
  const taken = new Set([...opts.existingPaths]);
  const excludedGroups = new Set(opts.excludedGroups);
  const moves: VaultMove[] = [];
  const skipped: VaultPlan['skipped'] = [];
  let already = 0, total = 0;
  const groups = new Map<string, { folder: string; count: number; examples: string[] }>();
  for (const note of notes) {
    const lower = note.path.toLowerCase();
    if (VAULT_NEVER.test(note.path)) continue;
    if (only && !(lower === only || lower.startsWith(`${only}/`))) continue;
    if (skip.some((s) => lower === s || lower.startsWith(`${s}/`))) continue;
    total++;
    const folders = dirOf(note.path).split('/').filter(Boolean);
    const item: ImportItem = { id: note.path, title: note.basename, sourcePath: note.path, folders, created: note.created, updated: note.updated, tags: note.tags, body: '', attachmentNames: [] };
    const placement = place(item, opts);
    if (excludedGroups.has(placement.group) || opts.excludedIds.includes(note.path)) continue;
    const override = opts.groupFolders[placement.group];
    let folder = placement.folder;
    if (override !== undefined) folder = joinPath(cleanFolderPath(override), placement.folder.split('/').slice(placement.group.split('/').length).join('/'));
    // "keep" means leave notes where they are; the root only applies when something is being moved
    const dest = opts.style === 'keep' && !opts.rules.length ? dirOf(note.path) : joinPath(root, folder);
    const to = joinPath(dest, `${note.basename}.md`);
    const g = groups.get(placement.group) ?? { folder: dest, count: 0, examples: [] };
    g.count++; if (g.examples.length < 3) g.examples.push(note.basename);
    groups.set(placement.group, g);
    if (to.toLowerCase() === lower) { already++; continue; }
    if (taken.has(to.toLowerCase())) { skipped.push({ path: note.path, why: i18nT('A note with this name is already in the destination folder. It was left where it is.') }); continue; }
    taken.add(to.toLowerCase());
    moves.push({ from: note.path, to, reason: placement.reason, group: placement.group });
  }
  return { moves, alreadyFit: already, skipped, total, groups: [...groups.entries()].map(([group, g]) => ({ group, ...g })).sort((a, b) => b.count - a.count || a.group.localeCompare(b.group)) };
}


// ---------- files that are not notes ----------

export interface VaultFile { path: string; name: string; ext: string; size: number; created?: number; updated?: number }

const FILE_TYPES: Array<{ folder: string; label: string; exts: string[] }> = [
  { folder: 'Documents', label: 'Documents', exts: ['pdf', 'doc', 'docx', 'rtf', 'odt', 'txt', 'ppt', 'pptx', 'odp', 'pages', 'key'] },
  { folder: 'Spreadsheets and data', label: 'Spreadsheets and data', exts: ['xls', 'xlsx', 'xlsm', 'csv', 'tsv', 'ods', 'numbers', 'json', 'parquet', 'sqlite', 'db', 'xml', 'yaml', 'yml'] },
  { folder: 'Images', label: 'Images', exts: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic', 'bmp', 'tif', 'tiff'] },
  { folder: 'Audio and video', label: 'Audio and video', exts: ['mp3', 'm4a', 'wav', 'ogg', 'flac', 'mp4', 'mov', 'mkv', 'webm', 'm4v'] },
];
/** What Obsidian itself uses, and what holds code or a plugin's data: never moved. */
const FILE_NEVER_EXT = new Set(['md', 'canvas', 'base', 'css', 'js', 'ts', 'cjs', 'mjs', 'html', 'htm', 'py', 'r', 'sh', 'bat', 'exe', 'dll', 'app', 'lock']);

/**
 * Plans where files that are not notes go. A file moves only when a rule names it ("ext:csv -> Data",
 * or words in its name or path) or when "sort by type" is on. Files in dot folders, in the attachments
 * folder, and files Obsidian or code depends on are left alone. Nothing is written.
 */
export function planFileMoves(files: VaultFile[], opts: { rules: Rule[]; root: string; skipFolders: string[]; onlyFolder?: string; existingPaths: Set<string>; excludedGroups: string[]; groupFolders: Record<string, string>; sortByType: boolean }): VaultPlan {
  const root = cleanFolderPath(opts.root);
  const skip = opts.skipFolders.map((x) => x.replace(/\/+$/, '').toLowerCase()).filter(Boolean);
  const only = (opts.onlyFolder ?? '').replace(/\/+$/, '').toLowerCase();
  const taken = new Set([...opts.existingPaths]);
  const excluded = new Set(opts.excludedGroups);
  const moves: VaultMove[] = [];
  const skipped: VaultPlan['skipped'] = [];
  const groups = new Map<string, { folder: string; count: number; examples: string[] }>();
  let already = 0, total = 0;
  for (const f of files) {
    const lower = f.path.toLowerCase();
    if (VAULT_NEVER.test(f.path) || FILE_NEVER_EXT.has(f.ext.toLowerCase())) continue;
    if (only && !(lower === only || lower.startsWith(`${only}/`))) continue;
    if (skip.some((x) => lower === x || lower.startsWith(`${x}/`))) continue;
    total++;
    const ext = f.ext.toLowerCase();
    const folders = dirOf(f.path);
    let group = '', dest = '', reason = '';
    for (const rule of opts.rules) {
      const needle = rule.text.toLowerCase();
      const hit = rule.kind === 'ext' ? ext === needle.replace(/^\./, '')
        : rule.kind === 'title' ? f.name.toLowerCase().includes(needle)
          : rule.kind === 'path' ? folders.toLowerCase().includes(needle)
            : rule.kind === 'contains' ? lower.includes(needle) : false;
      if (hit) { group = rule.folder; dest = rule.folder; reason = i18nT('Your rule: {0}"{1}"', rule.kind === 'contains' ? '' : rule.kind + ' ', rule.text); break; }
    }
    if (!group && opts.sortByType) {
      const type = FILE_TYPES.find((x) => x.exts.includes(ext));
      const folder = type ? type.folder : FOLDER_NAMES.otherFiles;
      dest = `Files/${folder}`; group = dest; reason = type ? i18nT('A {0} file', ext.toUpperCase()) : i18nT('A type with no folder of its own');
    }
    if (!group || excluded.has(group)) continue;
    dest = opts.groupFolders[group] !== undefined ? cleanFolderPath(opts.groupFolders[group]) : dest;
    const to = joinPath(joinPath(root, dest), f.name);
    const g = groups.get(group) ?? { folder: joinPath(root, dest), count: 0, examples: [] };
    g.count++; if (g.examples.length < 3) g.examples.push(f.name);
    groups.set(group, g);
    if (to.toLowerCase() === lower) { already++; continue; }
    if (taken.has(to.toLowerCase())) { skipped.push({ path: f.path, why: i18nT('A file with this name is already in the destination folder. It was left where it is.') }); continue; }
    taken.add(to.toLowerCase());
    moves.push({ from: f.path, to, reason, group });
  }
  return { moves, alreadyFit: already, skipped, total, groups: [...groups.entries()].map(([group, g]) => ({ group, ...g })).sort((a, b) => b.count - a.count || a.group.localeCompare(b.group)) };
}

/** One plan from two: the notes' and the other files'. */
export function mergeVaultPlans(a: VaultPlan, b: VaultPlan): VaultPlan {
  return { moves: [...a.moves, ...b.moves], alreadyFit: a.alreadyFit + b.alreadyFit, skipped: [...a.skipped, ...b.skipped], total: a.total + b.total, groups: [...a.groups, ...b.groups].sort((x, y) => y.count - x.count || x.group.localeCompare(y.group)) };
}

// ---------- showing the plan ----------

export interface PreviewSample { title: string; from: string; to: string; reason: string; snippet: string }

/** A few real notes, before and after, spread across the groups. */
export function previewSamples(plan: Plan, count = 4): PreviewSample[] {
  const seen = new Set<string>();
  const out: PreviewSample[] = [];
  for (const n of plan.notes) {
    if (seen.has(n.group)) continue;
    seen.add(n.group);
    out.push({ title: n.title, from: n.sourcePath.split('#')[0], to: n.path, reason: n.reason, snippet: n.content.replace(/^---[\s\S]*?---\n+/, '').slice(0, 220) });
    if (out.length >= count) break;
  }
  return out;
}

export function planSummary(plan: Plan): { notes: number; attachments: number; folders: number } {
  return { notes: plan.notes.length, attachments: plan.attachments.length, folders: new Set(plan.notes.map((n) => n.folder)).size };
}

/** Plain-language lines about what will not carry over, for the screen and the report. */
export function describeWarnings(plan: Plan): string[] { return plan.warnings; }

export { decodeEntities };
