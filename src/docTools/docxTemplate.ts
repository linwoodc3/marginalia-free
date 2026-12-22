/**
 * Puts content into the organization's own Word template.
 *
 * The template's package is the new document: its styles, theme, headers,
 * footers, logos, cover page and page setup are kept exactly as they are
 * (verified byte for byte before writing). Content is written as paragraphs
 * that use the template's own styles (its Heading 1, List Bullet, Quote,
 * Table Grid...), found by name, so the result looks like every other
 * document the organization makes. The template file itself is never
 * changed; the result is a new file the person opens and edits in Word.
 *
 * Where the content goes, in order: a content control tagged or titled
 * "Body" (or "Content"), a paragraph that reads {{body}} or [Body], else the
 * end of the document. {{Field}} placeholders and content controls named
 * after a field are filled from `fields`; any left unfilled are reported and
 * left visible, never guessed.
 */
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import { MANAGED_WORD_TEMPLATE_ENV } from '../services/adminPolicy';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const CT_TEMPLATE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml';
const CT_DOCUMENT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const serializer = new XMLSerializer();
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export const TEMPLATE_FOLDER = 'Marginalia/Templates';
/** Names the person's chosen template in TEMPLATE_FOLDER (set in Settings, Word template). */
export const TEMPLATE_POINTER = 'default-template.txt';

export function managedWordTemplate(): string | undefined {
  const file = process.env[MANAGED_WORD_TEMPLATE_ENV];
  if (!file) return undefined;
  if (!(path.isAbsolute(file) || path.win32.isAbsolute(file)) || !/\.(dotx|docx)$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) {
    throw new Error(`The organization's required Word template is unavailable: ${file}. Ask IT to fix the policy or template file.`);
  }
  return file;
}

export interface TemplateFillArgs {
  /** The organization's .dotx or .docx. Omit to use the one in Marginalia/Templates/ above outputPath. */
  templatePath?: string;
  /** The content, as Markdown: # headings, paragraphs, - and 1. lists, > quotes, | tables |, **bold**, *italic*. */
  markdown: string;
  /** Values for {{Field}} placeholders and content controls of that name (Title, Date, Author...). */
  fields?: Record<string, string>;
  outputPath: string;
}

export interface TemplateFillResult {
  outputPath: string;
  template: string;
  insertedAt: string;
  paragraphs: number;
  stylesUsed: string[];
  /** Kinds of content the template has no style for; written with plain formatting instead. */
  stylesMissing: string[];
  fieldsFilled: string[];
  /** Placeholders still in the document, for the person to fill. */
  fieldsMissing: string[];
}

function parse(text: string): Document {
  const fail = (message: string) => { throw new Error(`The template could not be read: ${message}`); };
  return new DOMParser({ errorHandler: { warning: () => {}, error: fail, fatalError: fail } }).parseFromString(text, 'application/xml');
}
const els = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS(W, name));
const child = (el: Element, name: string) => Array.from(el.childNodes).find((n) => (n as Element).namespaceURI === W && (n as Element).localName === name) as Element | undefined;
const textOf = (p: Element) => els(p, 't').map((t) => t.textContent ?? '').join('');

/** The template in Marginalia/Templates/ above `from`: the first .dotx, else .docx, by name. */
export function findOrgTemplate(from: string): string | undefined {
  const managed = managedWordTemplate();
  if (managed) return managed;
  let dir = path.resolve(path.dirname(from));
  for (let i = 0; i < 30; i++) {
    const folder = path.join(dir, TEMPLATE_FOLDER);
    if (existsSync(folder)) {
      if (existsSync(path.join(folder, TEMPLATE_POINTER))) {
        const chosen = readFileSync(path.join(folder, TEMPLATE_POINTER), 'utf8').trim();
        // An empty pointer means the person explicitly stopped using a default.
        if (!chosen) return undefined;
        const selected = path.join(folder, path.basename(chosen));
        if (chosen !== path.basename(chosen) || !/\.(dotx|docx)$/i.test(chosen) || !existsSync(selected) || !statSync(selected).isFile()) {
          throw new Error(`The selected Word template (${chosen}) is missing or unsupported. Choose another in Settings → Marginalia → Word template, or stop using it there.`);
        }
        return selected;
      }
      const files = readdirSync(folder).filter((f) => /\.(dotx|docx)$/i.test(f) && !f.startsWith('~$')).sort((a, b) => Number(/\.docx$/i.test(a)) - Number(/\.docx$/i.test(b)) || a.localeCompare(b));
      if (files.length) return path.join(folder, files[0]);
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return undefined;
}

/** Style ids by lower-case style name, from the template's styles.xml. */
function styleIds(stylesXml: string | undefined): Map<string, { id: string; type: string }> {
  const out = new Map<string, { id: string; type: string }>();
  if (!stylesXml) return out;
  for (const s of els(parse(stylesXml), 'style')) {
    const name = child(s, 'name')?.getAttributeNS(W, 'val') ?? child(s, 'name')?.getAttribute('w:val');
    const id = s.getAttributeNS(W, 'styleId') || s.getAttribute('w:styleId');
    if (name && id) out.set(name.toLowerCase(), { id, type: s.getAttributeNS(W, 'type') || s.getAttribute('w:type') || 'paragraph' });
  }
  return out;
}

type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean };
type Block =
  | { kind: 'heading'; level: number; inlines: Inline[] }
  | { kind: 'para' | 'quote'; inlines: Inline[] }
  | { kind: 'bullet' | 'number'; inlines: Inline[]; n: number }
  | { kind: 'table'; rows: Inline[][][] };

function inlines(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    if (m[2] ?? m[3]) out.push({ text: (m[2] ?? m[3]), bold: true });
    else if (m[4] ?? m[5]) out.push({ text: (m[4] ?? m[5]), italic: true });
    else if (m[6]) out.push({ text: m[6], code: true });
    else out.push({ text: `${m[7]} (${m[8]})` });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out.filter((i) => i.text);
}

export function parseMarkdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/^\uFEFF/, '').replace(/^---\n[\s\S]*?\n---\n/, '').split(/\r?\n/);
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) blocks.push({ kind: 'para', inlines: inlines(para.join(' ')) }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m: RegExpExecArray | null;
    if (!line.trim()) { flush(); continue; }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) { flush(); blocks.push({ kind: 'heading', level: m[1].length, inlines: inlines(m[2].replace(/\s+#+\s*$/, '')) }); continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { flush(); continue; }
    if ((m = /^\s*[-*+]\s+(.*)$/.exec(line))) { flush(); blocks.push({ kind: 'bullet', inlines: inlines(m[1]), n: 0 }); continue; }
    if ((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(line))) { flush(); blocks.push({ kind: 'number', inlines: inlines(m[2]), n: Number(m[1]) }); continue; }
    if ((m = /^>\s?(.*)$/.exec(line))) { flush(); blocks.push({ kind: 'quote', inlines: inlines(m[1]) }); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows: Inline[][][] = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) {
        if (/^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(lines[i])) continue;
        rows.push(lines[i].trim().slice(1, -1).split('|').map((c) => inlines(c.trim())));
      }
      i--;
      blocks.push({ kind: 'table', rows });
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return blocks;
}

/** Writes blocks as WordprocessingML using the template's styles; returns the elements and what was used. */
function buildBlocks(doc: Document, blocks: Block[], styles: Map<string, { id: string; type: string }>) {
  const used = new Set<string>(), missing = new Set<string>();
  const style = (name: string, kind: string) => {
    const s = styles.get(name.toLowerCase());
    if (s) { used.add(name); return s.id; }
    missing.add(kind);
    return undefined;
  };
  const el = (name: string, attrs: Record<string, string> = {}) => {
    const e = doc.createElementNS(W, `w:${name}`);
    for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, `w:${k}`, v);
    return e;
  };
  const runs = (p: Element, list: Inline[], prefix = '') => {
    const all = prefix ? [{ text: prefix }, ...list] : list;
    for (const i of all) {
      const r = el('r');
      if (i.bold || i.italic || i.code) {
        const rPr = el('rPr');
        if (i.bold) rPr.appendChild(el('b'));
        if (i.italic) rPr.appendChild(el('i'));
        if (i.code) rPr.appendChild(el('rFonts', { ascii: 'Consolas', hAnsi: 'Consolas' }));
        r.appendChild(rPr);
      }
      const t = el('t');
      t.setAttribute('xml:space', 'preserve');
      t.appendChild(doc.createTextNode(i.text));
      r.appendChild(t);
      p.appendChild(r);
    }
  };
  const paragraph = (styleId: string | undefined, list: Inline[], prefix = '') => {
    const p = el('p');
    if (styleId) { const pPr = el('pPr'); pPr.appendChild(el('pStyle', { val: styleId })); p.appendChild(pPr); }
    runs(p, list, prefix);
    return p;
  };
  const out: Element[] = [];
  for (const b of blocks) {
    if (b.kind === 'heading') out.push(paragraph(style(`heading ${b.level}`, `heading ${b.level}`), b.inlines));
    else if (b.kind === 'para') out.push(paragraph(undefined, b.inlines));
    else if (b.kind === 'quote') out.push(paragraph(style('Quote', 'quote'), b.inlines));
    else if (b.kind === 'bullet') { const id = style('List Bullet', 'bulleted list'); out.push(paragraph(id, b.inlines, id ? '' : '• ')); }
    else if (b.kind === 'number') { const id = style('List Number', 'numbered list'); out.push(paragraph(id, b.inlines, id ? '' : `${b.n}. `)); }
    else if (b.kind === 'table') {
      const tbl = el('tbl');
      const tblPr = el('tblPr');
      const grid = style('Table Grid', 'table');
      if (grid) tblPr.appendChild(el('tblStyle', { val: grid }));
      else {
        // No table style in the template: plain single borders, so the table still reads as one.
        const borders = el('tblBorders');
        for (const side of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']) borders.appendChild(el(side, { val: 'single', sz: '4', space: '0', color: 'auto' }));
        tblPr.appendChild(borders);
      }
      tblPr.appendChild(el('tblW', { w: '5000', type: 'pct' }));
      tbl.appendChild(tblPr);
      const cols = Math.max(...b.rows.map((r) => r.length));
      const tblGrid = el('tblGrid');
      for (let c = 0; c < cols; c++) tblGrid.appendChild(el('gridCol'));
      tbl.appendChild(tblGrid);
      b.rows.forEach((row, ri) => {
        const tr = el('tr');
        if (ri === 0) { const trPr = el('trPr'); trPr.appendChild(el('tblHeader')); tr.appendChild(trPr); }
        for (let c = 0; c < cols; c++) {
          const tc = el('tc');
          tc.appendChild(paragraph(undefined, (row[c] ?? []).map((i: Inline) => (ri === 0 ? { ...i, bold: true } : i))));
          tr.appendChild(tc);
        }
        tbl.appendChild(tr);
      });
      out.push(tbl);
      // Word needs a paragraph between a table and whatever follows it.
      out.push(el('p'));
    }
  }
  return { elements: out, used: [...used], missing: [...missing] };
}

const BODY_NAMES = /^(body|content|main text|document body)$/i;
const BODY_MARKER = /^\s*(\{\{\s*(body|content)\s*\}\}|\[\s*(body|content|insert (body|content|text) here)\s*\])\s*$/i;

function sdtName(sdt: Element): string {
  const pr = child(sdt, 'sdtPr');
  if (!pr) return '';
  const tag = child(pr, 'tag'), alias = child(pr, 'alias');
  return (tag?.getAttributeNS(W, 'val') || tag?.getAttribute('w:val') || alias?.getAttributeNS(W, 'val') || alias?.getAttribute('w:val') || '').trim();
}

/** Fills {{Field}} tokens and named content controls in one part. Returns names filled and names still present. */
function fillFields(doc: Document, fields: Record<string, string>): { filled: Set<string>; left: Set<string> } {
  const filled = new Set<string>(), left = new Set<string>();
  const lookup = new Map(Object.entries(fields).map(([k, v]) => [k.trim().toLowerCase(), v]));
  for (const sdt of els(doc, 'sdt')) {
    const name = sdtName(sdt);
    const value = lookup.get(name.toLowerCase());
    if (!name || value === undefined || BODY_NAMES.test(name)) continue;
    const content = child(sdt, 'sdtContent');
    const ts = content ? els(content, 't') : [];
    if (!ts.length) continue;
    ts[0].textContent = value;
    ts.slice(1).forEach((t) => { t.textContent = ''; });
    const pr = child(sdt, 'sdtPr');
    const ph = pr && child(pr, 'showingPlcHdr');
    if (ph) pr.removeChild(ph);
    filled.add(name);
  }
  for (const p of els(doc, 'p')) {
    const full = textOf(p);
    if (!/\{\{\s*[^{}]+?\s*\}\}/.test(full)) continue;
    const replaced = full.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (token, name: string) => {
      const value = lookup.get(name.toLowerCase());
      if (value === undefined) { if (!BODY_NAMES.test(name)) left.add(name); return token; }
      filled.add(name);
      return value;
    });
    if (replaced === full) continue;
    const ts = els(p, 't');
    const single = ts.find((t) => /\{\{[^{}]+\}\}/.test(t.textContent ?? ''));
    if (single && ts.filter((t) => /\{\{|\}\}/.test(t.textContent ?? '')).length === 1) {
      single.textContent = (single.textContent ?? '').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (token, name: string) => lookup.get(name.toLowerCase()) ?? token);
    } else {
      // The token is split across runs (Word does this): keep the first run's formatting for the whole line.
      ts[0].textContent = replaced;
      ts[0].setAttribute('xml:space', 'preserve');
      ts.slice(1).forEach((t) => { t.textContent = ''; });
    }
  }
  return { filled, left };
}

export async function fillDocxTemplate(args: TemplateFillArgs): Promise<TemplateFillResult> {
  if (typeof args.markdown !== 'string' || !args.markdown.trim()) throw new Error('markdown: give the content to put into the template.');
  if (!args.outputPath) throw new Error('outputPath: say where to save the new document.');
  const template = managedWordTemplate() ?? (args.templatePath ? path.resolve(args.templatePath) : findOrgTemplate(args.outputPath));
  if (!template) throw new Error(`No template given and none found in ${TEMPLATE_FOLDER}/. Pass templatePath, or ask the person to add their organization's template there (Settings, Word template).`);
  if (!existsSync(template)) throw new Error(`Template not found: ${template}`);
  const output = path.resolve(args.outputPath.replace(/\.dotx$/i, '.docx'));
  if (output === template) throw new Error('The template is never overwritten; save the new document under another name.');
  const bytes = readFileSync(template);
  const zip = await JSZip.loadAsync(bytes);
  const docPart = zip.file('word/document.xml');
  if (!docPart) throw new Error('This is not a Word template (no word/document.xml).');
  const before = new Map<string, string>();
  for (const name of Object.keys(zip.files)) if (!zip.files[name].dir) before.set(name, sha(await zip.file(name)!.async('uint8array')));

  const styles = styleIds(await zip.file('word/styles.xml')?.async('string'));
  const doc = parse(await docPart.async('string'));
  const body = els(doc, 'body')[0];
  if (!body) throw new Error('The template has no document body.');
  const built = buildBlocks(doc, parseMarkdownBlocks(args.markdown), styles);

  let insertedAt = '';
  const sdt = els(doc, 'sdt').find((s) => BODY_NAMES.test(sdtName(s)) && s.parentNode === body);
  const marker = !sdt ? els(doc, 'p').find((p) => p.parentNode === body && BODY_MARKER.test(textOf(p))) : undefined;
  const anchor = sdt ?? marker;
  if (anchor) {
    for (const e of built.elements) body.insertBefore(e, anchor);
    body.removeChild(anchor);
    insertedAt = sdt ? `the template's "${sdtName(sdt)}" content control` : `the template's ${textOf(marker!).trim()} placeholder`;
  } else {
    const sect = child(body, 'sectPr');
    for (const e of built.elements) body.insertBefore(e, sect ?? null);
    insertedAt = "the end of the template (it has no {{body}} placeholder or Body content control, so the template's own text is still above the content)";
  }

  const fields = args.fields ?? {};
  const filled = new Set<string>(), left = new Set<string>();
  const merge = (r: { filled: Set<string>; left: Set<string> }) => { r.filled.forEach((x) => filled.add(x)); r.left.forEach((x) => left.add(x)); };
  merge(fillFields(doc, fields));
  zip.file('word/document.xml', serializer.serializeToString(doc as never));
  const changed = new Set(['word/document.xml']);
  for (const name of Object.keys(zip.files).filter((n) => /^word\/(header|footer)\d*\.xml$/.test(n))) {
    const part = parse(await zip.file(name)!.async('string'));
    const r = fillFields(part, fields);
    if (r.filled.size) { zip.file(name, serializer.serializeToString(part as never)); changed.add(name); }
    merge(r);
  }
  const ct = await zip.file('[Content_Types].xml')!.async('string');
  if (ct.includes(CT_TEMPLATE)) { zip.file('[Content_Types].xml', ct.replace(CT_TEMPLATE, CT_DOCUMENT)); changed.add('[Content_Types].xml'); }

  // Everything the template carries besides the parts filled here must come through unchanged.
  for (const [name, digest] of before) {
    if (changed.has(name)) continue;
    const now = zip.file(name);
    if (!now || sha(await now.async('uint8array')) !== digest) throw new Error(`Refused: the template's ${name} would have changed.`);
  }
  const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  writeFileSync(output, out);
  for (const f of filled) left.delete(f);
  return {
    outputPath: output, template, insertedAt,
    paragraphs: built.elements.length,
    stylesUsed: built.used, stylesMissing: built.missing,
    fieldsFilled: [...filled], fieldsMissing: [...left],
  };
}
