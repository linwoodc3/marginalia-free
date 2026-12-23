import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import path from 'path';

/**
 * Native readers for work files that have no OOXML/ODF structure: Word and
 * PowerPoint 97-2003 binaries, Apple Pages/Numbers/Keynote, and Visio .vsdx.
 * No external program is needed; the compound-file parser comes with SheetJS
 * and the zip reader with JSZip. Each returns text only; layout is not kept.
 */

type CfbEntry = { name: string; content: Uint8Array | number[] };
type Cfb = { FileIndex: CfbEntry[] };

function cfbStream(cfb: Cfb, name: string): Buffer | null {
  const entry = (XLSX as unknown as { CFB: { find: (c: Cfb, p: string) => CfbEntry | null } }).CFB.find(cfb, name);
  return entry ? Buffer.from(entry.content as Uint8Array) : null;
}

function readCfb(buf: Buffer): Cfb {
  try {
    return (XLSX as unknown as { CFB: { read: (b: Buffer, o: { type: string }) => Cfb } }).CFB.read(buf, { type: 'buffer' });
  } catch {
    // The parser's own messages (it may guess "ZIP encryption") would misreport a damaged file as protected.
    throw new Error('the file\'s internal structure is damaged or incomplete');
  }
}

const CP1252 = new TextDecoder('windows-1252');
const UTF16 = new TextDecoder('utf-16le');

/** Word field codes (0x13 code 0x14 result 0x15) keep only their result; Word's control marks become text breaks. */
export function cleanWordText(raw: string): string {
  let out = '';
  // eslint-disable-next-line no-control-regex -- Word marks table cells and rows with BEL characters.
  raw = raw.replace(/\u0007\u0007/g, '\r'); // a cell mark followed by the row mark ends a table row
  const stack: boolean[] = []; // per open field: true while inside its code part
  for (const ch of raw) {
    const c = ch.charCodeAt(0);
    if (c === 0x13) { stack.push(true); continue; }
    if (c === 0x14) { if (stack.length) stack[stack.length - 1] = false; continue; }
    if (c === 0x15) { stack.pop(); continue; }
    if (stack.some((inCode) => inCode)) continue;
    if (c === 0x0d || c === 0x0b || c === 0x0c || c === 0x0e) { out += '\n'; continue; }
    if (c === 0x07) { out += '\t'; continue; }
    if (c === 0x09 || c === 0x0a) { out += ch; continue; }
    if (c < 0x20 || c === 0xfffc) continue;
    out += ch;
  }
  return out.replace(/\t\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Text of a Word 97-2003 .doc from its piece table ([MS-DOC] FIB, Clx, PlcPcd). */
export function wordDocText(buf: Buffer): string {
  const cfb = readCfb(buf);
  const wd = cfbStream(cfb, 'WordDocument');
  if (!wd || wd.length < 0x1aa) throw new Error('this is not a Word 97-2003 document (no WordDocument stream)');
  if (wd.readUInt16LE(0) !== 0xa5ec) throw new Error('the Word document header is not recognised');
  const flags = wd.readUInt16LE(0x0a);
  if (flags & 0x0100) throw new Error('the document is password-protected (encrypted)');
  const nFib = wd.readUInt16LE(0x02);
  if (nFib < 0x00c1) throw new Error('this is a Word 6/95 document, older than Word 97');
  const table = cfbStream(cfb, flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('the Word document has no table stream');
  const fcClx = wd.readUInt32LE(0x01a2);
  const lcbClx = wd.readUInt32LE(0x01a6);
  if (!lcbClx || fcClx + lcbClx > table.length) throw new Error('the Word document has no text table');
  let pos = fcClx;
  const end = fcClx + lcbClx;
  while (pos < end && table[pos] === 0x01) pos += 3 + table.readUInt16LE(pos + 1); // skip Prc formatting runs
  if (table[pos] !== 0x02) throw new Error('the Word document text table is damaged');
  const lcb = table.readUInt32LE(pos + 1);
  const plc = pos + 5;
  const n = Math.floor((lcb - 4) / 12);
  let raw = '';
  for (let i = 0; i < n; i++) {
    const cpStart = table.readUInt32LE(plc + i * 4);
    const cpEnd = table.readUInt32LE(plc + (i + 1) * 4);
    const pcd = plc + (n + 1) * 4 + i * 8;
    const fcValue = table.readUInt32LE(pcd + 2);
    const compressed = (fcValue & 0x40000000) !== 0;
    const fc = fcValue & 0x3fffffff;
    const count = Math.max(0, cpEnd - cpStart);
    if (compressed) {
      const at = fc / 2;
      raw += CP1252.decode(wd.subarray(at, Math.min(wd.length, at + count)));
    } else {
      raw += UTF16.decode(wd.subarray(fc, Math.min(wd.length, fc + count * 2)));
    }
  }
  return cleanWordText(raw);
}

/** Slide and notes text of a PowerPoint 97-2003 .ppt ([MS-PPT] records). */
export function pptSlides(buf: Buffer): { text: string; notes: string }[] {
  const cfb = readCfb(buf);
  const doc = cfbStream(cfb, 'PowerPoint Document');
  if (!doc) throw new Error('this is not a PowerPoint 97-2003 file (no PowerPoint Document stream)');
  if (cfbStream(cfb, 'EncryptedSummary')) throw new Error('the presentation is password-protected (encrypted)');
  type Group = { text: string[]; notes: string[] };
  const outline: Group[] = []; // from SlideListWithText, in slide order
  const notesOutline: string[][] = [];
  const drawn: string[][] = []; // from each SlideContainer's drawing, in stream order
  const drawnNotes: { slideId: number; text: string[] }[] = [];
  const slideIds: number[] = []; // SlidePersistAtom.slideId for each slide, in order
  const atomText = (type: number, at: number, len: number): string | null => {
    if (type === 0x0fa0) return UTF16.decode(doc.subarray(at, at + len));
    if (type === 0x0fa8) return CP1252.decode(doc.subarray(at, at + len));
    return null;
  };
  const walk = (start: number, stop: number, ctx: { slwt?: number; slide?: string[]; notes?: string[]; master?: boolean }) => {
    let p = start;
    while (p + 8 <= stop) {
      const verInst = doc.readUInt16LE(p);
      const type = doc.readUInt16LE(p + 2);
      const len = doc.readUInt32LE(p + 4);
      const body = p + 8;
      if (body + len > stop) break;
      const container = (verInst & 0x0f) === 0x0f;
      const instance = verInst >> 4;
      if (container) {
        if (type === 0x03ee) { const s: string[] = []; drawn.push(s); walk(body, body + len, { slide: s }); }
        else if (type === 0x03f0) {
          // A notes page names its slide in NotesAtom.slideIdRef; the notes master names none (0).
          const entry = { slideId: 0, text: [] as string[] };
          if (body + 12 <= body + len && doc.readUInt16LE(body + 2) === 0x03f1) entry.slideId = doc.readUInt32LE(body + 8);
          drawnNotes.push(entry); walk(body, body + len, { notes: entry.text });
        }
        else if (type === 0x03f8 || type === 0x0fc9 || type === 0x0f8e) { walk(body, body + len, { master: true }); }
        else if (type === 0x0ff0) walk(body, body + len, { slwt: instance });
        else walk(body, body + len, ctx);
      } else if (!ctx.master) {
        if (ctx.slwt !== undefined && type === 0x03f3) {
          if (ctx.slwt === 0) { outline.push({ text: [], notes: [] }); if (len >= 16) slideIds.push(doc.readUInt32LE(body + 12)); }
          if (ctx.slwt === 2) notesOutline.push([]);
        }
        const text = atomText(type, body, len);
        if (text !== null && text.trim() && text.trim() !== '*') {
          // eslint-disable-next-line no-control-regex -- PowerPoint text atoms carry vertical tabs and other control bytes.
          const clean = text.replace(/\r|\u000b/g, '\n').replace(/[\u0000-\u0008\u000e-\u001f]/g, '').trim();
          if (ctx.slwt === 0 && outline.length) outline[outline.length - 1].text.push(clean);
          else if (ctx.slwt === 2 && notesOutline.length) notesOutline[notesOutline.length - 1].push(clean);
          else if (ctx.slide) ctx.slide.push(clean);
          else if (ctx.notes) ctx.notes.push(clean);
        }
      }
      p = body + len;
    }
  };
  walk(0, doc.length, {});
  const count = Math.max(outline.length, drawn.length);
  const slides: { text: string; notes: string }[] = [];
  for (let i = 0; i < count; i++) {
    const parts = [...(outline[i]?.text ?? [])];
    for (const t of drawn[i] ?? []) if (!parts.includes(t)) parts.push(t);
    const notes = [...(notesOutline[i] ?? [])];
    const pageNotes = slideIds[i] !== undefined
      ? drawnNotes.filter((n) => n.slideId === slideIds[i])
      : [drawnNotes.filter((n) => n.slideId !== 0)[i]].filter(Boolean);
    for (const n of pageNotes) for (const t of n.text) if (!notes.includes(t)) notes.push(t);
    slides.push({ text: parts.join('\n'), notes: notes.join('\n') });
  }
  return slides;
}

// ---- Apple iWork (Pages, Numbers, Keynote) ----

/** Decompresses one raw Snappy block (as used inside iWork .iwa chunks). */
export function snappyDecompress(src: Uint8Array): Uint8Array {
  let p = 0;
  let length = 0;
  for (let shift = 0; ; shift += 7) { const b = src[p++]; length |= (b & 0x7f) << shift; if (b < 0x80) break; if (shift > 28) throw new Error('bad snappy length'); }
  const out = new Uint8Array(length);
  let o = 0;
  while (p < src.length) {
    const tag = src[p++];
    const kind = tag & 3;
    if (kind === 0) {
      let len = tag >> 2;
      if (len >= 60) { const bytes = len - 59; len = 0; for (let i = 0; i < bytes; i++) len |= src[p++] << (8 * i); }
      len += 1;
      out.set(src.subarray(p, p + len), o); p += len; o += len;
    } else {
      let len: number; let offset: number;
      if (kind === 1) { len = ((tag >> 2) & 7) + 4; offset = ((tag >> 5) << 8) | src[p++]; }
      else if (kind === 2) { len = (tag >> 2) + 1; offset = src[p] | (src[p + 1] << 8); p += 2; }
      else { len = (tag >> 2) + 1; offset = (src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24)) >>> 0; p += 4; }
      if (!offset || offset > o) throw new Error('bad snappy copy');
      for (let i = 0; i < len; i++, o++) out[o] = out[o - offset];
    }
  }
  return out.subarray(0, o);
}

/** An .iwa file's decompressed bytes: chunks of [0x00][3-byte length][snappy block]. */
export function iwaDecompress(buf: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let p = 0;
  while (p + 4 <= buf.length) {
    if (buf[p] !== 0) throw new Error('not an iWork archive chunk');
    const len = buf[p + 1] | (buf[p + 2] << 8) | (buf[p + 3] << 16);
    parts.push(snappyDecompress(buf.subarray(p + 4, p + 4 + len)));
    p += 4 + len;
  }
  const total = parts.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const a of parts) { out.set(a, o); o += a.length; }
  return out;
}

function varint(buf: Uint8Array, p: number): [number, number] {
  let v = 0; let mul = 1;
  for (let i = 0; i < 10; i++) {
    const b = buf[p++];
    if (b === undefined) throw new Error('truncated varint');
    v += (b & 0x7f) * mul; mul *= 128;
    if (b < 0x80) return [v, p];
  }
  throw new Error('varint too long');
}

const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true });

function textyString(bytes: Uint8Array): string | null {
  if (bytes.length < 2) return null;
  let s: string;
  try { s = STRICT_UTF8.decode(bytes); } catch { return null; }
  // eslint-disable-next-line no-control-regex -- control bytes mean this is not a real text string.
  if (/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(s)) return null;
  if (!/\p{L}/u.test(s)) return null;
  return s;
}

/** Strings in a protobuf message, depth first; nested messages are walked, other bytes kept only when they read as text. */
function protobufStrings(buf: Uint8Array, out: string[], depth = 0): boolean {
  let p = 0;
  const found: string[] = [];
  try {
    while (p < buf.length) {
      const [key, next] = varint(buf, p); p = next;
      const wire = key & 7;
      if (key >>> 3 === 0) return false;
      if (wire === 0) { p = varint(buf, p)[1]; }
      else if (wire === 1) p += 8;
      else if (wire === 5) p += 4;
      else if (wire === 2) {
        const [len, at] = varint(buf, p); p = at;
        if (p + len > buf.length) return false;
        const field = buf.subarray(p, p + len); p += len;
        const text = textyString(field);
        if (text !== null) found.push(text);
        else if (depth < 40) protobufStrings(field, found, depth + 1);
      } else return false;
    }
  } catch { return false; }
  out.push(...found);
  return true;
}

/** Every string in one decompressed .iwa stream, message by message (ArchiveInfo header, then payloads). */
export function iwaStrings(data: Uint8Array): string[] {
  const out: string[] = [];
  let p = 0;
  while (p < data.length) {
    let infoLen: number;
    [infoLen, p] = varint(data, p);
    const info = data.subarray(p, p + infoLen); p += infoLen;
    const lengths: number[] = [];
    let q = 0;
    while (q < info.length) {
      const [key, n1] = varint(info, q); q = n1;
      const wire = key & 7;
      if (wire === 0) { q = varint(info, q)[1]; continue; }
      if (wire !== 2) break;
      const [len, n2] = varint(info, q); q = n2;
      if ((key >>> 3) === 2) {
        const mi = info.subarray(q, q + len);
        let r = 0;
        while (r < mi.length) {
          const [k, m1] = varint(mi, r); r = m1;
          const w = k & 7;
          if (w === 0) { const [v, m2] = varint(mi, r); r = m2; if ((k >>> 3) === 3) lengths.push(v); }
          else if (w === 2) { const [l, m2] = varint(mi, r); r = m2 + l; }
          else if (w === 1) r += 8; else if (w === 5) r += 4; else break;
        }
      }
      q += len;
    }
    for (const len of lengths) { protobufStrings(data.subarray(p, p + len), out); p += len; }
  }
  return out;
}

const IWORK_NOISE = /^(Body|Title|Subtitle|Heading(\s\d+)?|Caption|Footer|Header|Footnote|Free Form|Normal|Default|None|Table Style \d+|Sheet \d+|Table \d+|Slide Number|Chart Style \d+|Shape Style \d+|Text Style \d+|Bullet|Basic|Gallery|Black|White|Gradient|Bold|Italic|[A-Z][a-zA-Z]+(-[A-Z][a-zA-Z]+)?(Neue|MT|Std|Pro)?(-\w+)?)$/;

function looksLikeIdentifier(s: string): boolean {
  if (/\s/.test(s)) return false;
  return /[._:/\\]|[a-z][A-Z]|^\d|^[A-Z0-9_]+$/.test(s) || s.length > 40;
}

function readableIworkText(strings: string[]): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of strings) {
    const s = raw.replace(/[\u2028\u2029]/g, '\n').replace(/\ufffc/g, '').trim();
    if (!s || seen.has(s) || IWORK_NOISE.test(s) || looksLikeIdentifier(s)) continue;
    seen.add(s); kept.push(s);
  }
  return kept.join('\n');
}

/** Text of an Apple Pages, Numbers or Keynote file (2013+ .iwa archives, or the older XML format). */
export async function iworkText(buf: Buffer): Promise<{ text: string; warnings: string[] }> {
  let zip = await JSZip.loadAsync(buf);
  const inner = zip.file('Index.zip');
  if (inner) zip = await JSZip.loadAsync(await inner.async('uint8array'));
  const names = Object.keys(zip.files);
  const legacyXml = names.find((n) => /(^|\/)index\.(xml|apxl)(\.gz)?$/i.test(n) && !n.endsWith('.gz'));
  if (legacyXml) {
    const xml = await zip.file(legacyXml)!.async('string');
    const text = xml.replace(/<sf:(br|lnbr|tab)\b[^>]*\/>/g, ' ').replace(/<\/sf:p>|<\/sf:li>/g, '\n').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    return { text: text.replace(/\n{3,}/g, '\n\n').trim(), warnings: ['Older iWork format: text only; layout is not kept.'] };
  }
  const iwa = names.filter((n) => n.toLowerCase().endsWith('.iwa'));
  if (!iwa.length) throw new Error('no iWork content was found in this file');
  const rank = (n: string) => (/document\.iwa$/i.test(n) ? 0 : /slide\d*\.iwa$/i.test(n) ? 1 : /tables\//i.test(n) ? 2 : 3);
  const num = (n: string) => Number(path.basename(n).match(/\d+/)?.[0] ?? 0);
  iwa.sort((a, b) => rank(a) - rank(b) || num(a) - num(b) || a.localeCompare(b));
  const strings: string[] = [];
  const warnings = ['Text recovered from the iWork file; layout, formulas and numeric cell values are not kept. For a full copy, export it from Pages, Numbers or Keynote as .docx, .xlsx, .pptx or PDF.'];
  for (const name of iwa) {
    try { strings.push(...iwaStrings(iwaDecompress(await zip.file(name)!.async('uint8array')))); }
    catch { warnings.push(`${name} could not be read and was skipped.`); }
  }
  const text = readableIworkText(strings);
  if (!text) throw new Error('no readable text was found in this iWork file');
  return { text, warnings };
}

// ---- Visio .vsdx ----

/** Shape text of a Visio 2013+ drawing, page by page. */
export async function vsdxPages(buf: Buffer): Promise<{ name: string; text: string }[]> {
  const zip = await JSZip.loadAsync(buf);
  const pageFiles = Object.keys(zip.files).filter((n) => /^visio\/pages\/page\d+\.xml$/i.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/i)![1]) - Number(b.match(/(\d+)\.xml$/i)![1]));
  if (!pageFiles.length) throw new Error('this is not a Visio drawing (no pages)');
  const index = (await zip.file('visio/pages/pages.xml')?.async('string')) ?? '';
  const names = [...index.matchAll(/<Page\b[^>]*\bName(?:U)?="([^"]*)"/g)].map((m) => m[1]);
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const pages: { name: string; text: string }[] = [];
  for (const [i, file] of pageFiles.entries()) {
    const xml = await zip.file(file)!.async('string');
    const texts = [...xml.matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, '')).trim()).filter(Boolean);
    pages.push({ name: names[i] ?? `Page ${i + 1}`, text: texts.join('\n') });
  }
  return pages;
}
