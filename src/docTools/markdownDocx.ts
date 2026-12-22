import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Lexer, marked, type Token, type Tokens } from 'marked';
import {
  AlignmentType,
  ExternalHyperlink,
  FootnoteReferenceRun,
  HeadingLevel,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from 'docx';

/**
 * Markdown (including Obsidian notes) to Word paragraphs for docx-write.
 * Nothing in the note is silently dropped: nested lists keep their level,
 * images are embedded, links are real hyperlinks, footnotes are Word
 * footnotes, callouts keep their title, and YAML front matter (note
 * metadata, not text) is left out. Anything that cannot be carried over —
 * a missing or web-only image — stays visible as text and is reported in
 * `warnings`.
 */
export interface MarkdownDocx {
  children: (Paragraph | Table)[];
  footnotes: Record<number, { children: Paragraph[] }>;
  warnings: string[];
}

export interface MarkdownDocxOptions {
  /** Folder that relative image paths are resolved against (the note's own folder). */
  baseDir?: string;
  /** Vault folder, tried second for relative and ![[embed]] image paths. */
  vaultPath?: string;
}

const HEADING_LEVELS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

const CELL_ALIGNMENT = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT } as const;

/** Widest an embedded image may be: 6.5 in of a Letter/A4 page at 96 px per inch. */
const MAX_IMAGE_WIDTH_PX = 624;
const LIST_INDENT = 720;
const QUOTE_BORDER = { style: 'single' as const, size: 12, color: 'BFBFBF', space: 8 };

export function stripFrontMatter(markdown: string): string {
  return markdown.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');
}

/** Pulls `[^label]: text` definitions (and their indented continuation lines) out of the body. */
function extractFootnotes(markdown: string): { body: string; definitions: Map<string, string> } {
  const definitions = new Map<string, string>();
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1][0];
      else if (fenceMatch[1][0] === fence) fence = null;
    }
    const def = fence ? null : /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line);
    if (!def) { kept.push(line); continue; }
    const text = [def[2]];
    while (i + 1 < lines.length && /^(?: {2,}|\t)\S/.test(lines[i + 1])) text.push(lines[++i].trim());
    definitions.set(def[1], text.join(' ').trim());
  }
  return { body: kept.join('\n'), definitions };
}

function imageType(bytes: Buffer): { type: 'png' | 'jpg' | 'gif' | 'bmp'; width: number; height: number } | null {
  if (bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes.length >= 10 && bytes.toString('ascii', 0, 3) === 'GIF') return { type: 'gif', width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
  if (bytes.length >= 26 && bytes.toString('ascii', 0, 2) === 'BM') return { type: 'bmp', width: bytes.readInt32LE(18), height: Math.abs(bytes.readInt32LE(22)) };
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: 'jpg', width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
      }
      i += 2 + bytes.readUInt16BE(i + 2);
    }
  }
  return null;
}

/** Obsidian hides <!-- … --> notes when reading; Word should too. */
const withoutComments = (s: string): string => s.replace(/<!--[\s\S]*?-->/g, '');

export function markdownToDocx(markdown: string, options: MarkdownDocxOptions = {}): MarkdownDocx {
  const warnings: string[] = [];
  const { body, definitions } = extractFootnotes(stripFrontMatter(markdown));
  const footnoteIds = new Map<string, number>();
  const footnotes: MarkdownDocx['footnotes'] = {};

  function footnoteId(label: string): number | null {
    if (footnoteIds.has(label)) return footnoteIds.get(label)!;
    const text = definitions.get(label);
    if (text === undefined) return null;
    const id = footnoteIds.size + 1;
    footnoteIds.set(label, id);
    footnotes[id] = { children: [new Paragraph({ children: inline(Lexer.lexInline(text), {}) })] };
    return id;
  }

  function readImage(src: string): Buffer | null {
    const data = /^data:image\/[a-z+]+;base64,(.*)$/is.exec(src);
    if (data) return Buffer.from(data[1], 'base64');
    let file: string;
    try {
      file = /^file:/i.test(src) ? fileURLToPath(src) : decodeURI(src);
    } catch { file = src; }
    const candidates = path.isAbsolute(file)
      ? [file]
      : [options.baseDir, options.vaultPath, process.cwd()].filter((d): d is string => Boolean(d)).map((d) => path.resolve(d, file));
    const found = candidates.find((c) => existsSync(c));
    return found ? readFileSync(found) : null;
  }

  function image(src: string, alt: string): ParagraphChild[] {
    const shown = alt || path.basename(src.split(/[?#]/)[0]) || 'image';
    if (/^https?:/i.test(src)) {
      warnings.push(`Web image not embedded (no download): ${src}`);
      return [new ExternalHyperlink({ link: src, children: [new TextRun({ text: `[Image: ${shown}]`, style: 'Hyperlink' })] })];
    }
    const bytes = readImage(src);
    const info = bytes ? imageType(bytes) : null;
    if (!bytes || !info || info.width <= 0 || info.height <= 0) {
      warnings.push(bytes ? `Image format not supported in Word export (use PNG, JPEG, GIF or BMP): ${src}` : `Image not found: ${src}`);
      return [new TextRun({ text: `[Image: ${shown}]`, italics: true })];
    }
    const scale = Math.min(1, MAX_IMAGE_WIDTH_PX / info.width);
    return [new ImageRun({
      data: bytes,
      type: info.type,
      transformation: { width: Math.round(info.width * scale), height: Math.round(info.height * scale) },
      altText: { name: shown, description: shown, title: shown },
    })];
  }

  interface Marks { bold?: boolean; italics?: boolean; strike?: boolean }

  /** Plain text with Obsidian [[wiki links]], ![[image embeds]] and [^footnote] references resolved. */
  function text(value: string, marks: Marks): ParagraphChild[] {
    const out: ParagraphChild[] = [];
    const pattern = /(!?)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]|\[\^([^\]\s]+)\]/g;
    let last = 0;
    const plain = (s: string) => {
      s.split('\n').forEach((part, i) => {
        if (i > 0) out.push(new TextRun({ text: '', break: 1 }));
        if (part) out.push(new TextRun({ text: part, ...marks }));
      });
    };
    for (const m of value.matchAll(pattern)) {
      plain(value.slice(last, m.index));
      last = m.index + m[0].length;
      if (m[4] !== undefined) {
        const id = footnoteId(m[4]);
        if (id === null) plain(m[0]);
        else out.push(new FootnoteReferenceRun(id));
      } else if (m[1] && /\.(png|jpe?g|gif|bmp|svg|webp)$/i.test(m[2].trim())) {
        out.push(...image(m[2].trim(), m[3] && !/^\d+(x\d+)?$/.test(m[3]) ? m[3] : ''));
      } else {
        plain(m[3] || m[2].trim());
      }
    }
    plain(value.slice(last));
    return out;
  }

  function inline(tokens: Token[] | undefined, marks: Marks): ParagraphChild[] {
    if (!tokens) return [];
    return tokens.flatMap((t): ParagraphChild[] => {
      switch (t.type) {
        case 'strong':
          return inline((t as Tokens.Strong).tokens, { ...marks, bold: true });
        case 'em':
          return inline((t as Tokens.Em).tokens, { ...marks, italics: true });
        case 'del':
          return inline((t as Tokens.Del).tokens, { ...marks, strike: true });
        case 'codespan':
          return [new TextRun({ text: (t as Tokens.Codespan).text, font: 'Consolas', ...marks })];
        case 'link': {
          const link = t as Tokens.Link;
          const label = inline(link.tokens, marks);
          if (/^(https?:|mailto:)/i.test(link.href)) {
            const runs = (link.tokens ?? []).flatMap((lt) => ('text' in lt && typeof lt.text === 'string' ? [lt.text] : []));
            return [new ExternalHyperlink({ link: link.href, children: [new TextRun({ text: runs.join('') || link.href, style: 'Hyperlink', ...marks })] })];
          }
          return label.length ? label : text(link.href, marks);
        }
        case 'image': {
          const img = t as Tokens.Image;
          return image(img.href, img.text);
        }
        case 'br':
          return [new TextRun({ text: '', break: 1 })];
        case 'checkbox':
          return [];
        case 'html':
          // Hidden notes (<!-- … -->) stay hidden in Word, as they do in Obsidian.
          if (!withoutComments(t.raw).trim()) return [];
          return text(withoutComments(t.raw), marks);
        case 'text':
        case 'escape': {
          const inner = 'tokens' in t && Array.isArray(t.tokens) && t.tokens.length ? t.tokens : null;
          return inner ? inline(inner, marks) : text((t as Tokens.Text).text ?? t.raw, marks);
        }
        default:
          return 'text' in t && typeof t.text === 'string' ? text(t.text, marks) : [];
      }
    });
  }

  function list(t: Tokens.List, level: number): (Paragraph | Table)[] {
    const start = typeof t.start === 'number' ? t.start : 1;
    return t.items.flatMap((item, i) => {
      const out: (Paragraph | Table)[] = [];
      const marker: ParagraphChild[] = [];
      if (item.task) marker.push(new TextRun(item.checked ? '☒ ' : '☐ '));
      if (t.ordered) marker.unshift(new TextRun(`${start + i}. `));
      let first = true;
      for (const block of item.tokens) {
        if (block.type === 'checkbox' || block.type === 'space') continue;
        if (block.type === 'list') { out.push(...list(block as Tokens.List, level + 1)); continue; }
        if (block.type === 'text' || block.type === 'paragraph') {
          const runs = inline('tokens' in block ? block.tokens : undefined, {});
          if (first && !t.ordered) out.push(new Paragraph({ bullet: { level: Math.min(level, 8) }, children: [...marker, ...runs] }));
          else out.push(new Paragraph({ indent: { left: LIST_INDENT * (level + 1), hanging: first ? 360 : 0 }, children: first ? [...marker, ...runs] : runs }));
          first = false;
          continue;
        }
        out.push(...blockElements(block));
      }
      if (first) out.push(new Paragraph({ bullet: t.ordered ? undefined : { level: Math.min(level, 8) }, children: marker }));
      return out;
    });
  }

  function quote(t: Tokens.Blockquote): (Paragraph | Table)[] {
    const tokens = [...t.tokens];
    const out: (Paragraph | Table)[] = [];
    const head = tokens[0];
    const callout = head?.type === 'paragraph' ? /^\[!([A-Za-z-]+)\][+-]?[ \t]*([^\n]*)\n?/.exec((head as Tokens.Paragraph).text) : null;
    if (callout) {
      const title = callout[2].trim() || callout[1][0].toUpperCase() + callout[1].slice(1).toLowerCase();
      out.push(new Paragraph({ indent: { left: LIST_INDENT }, border: { left: QUOTE_BORDER }, children: [new TextRun({ text: title, bold: true })] }));
      const rest = (head as Tokens.Paragraph).text.slice(callout[0].length);
      tokens.shift();
      if (rest.trim()) tokens.unshift(...marked.lexer(rest));
    }
    for (const inner of tokens) {
      if (inner.type === 'paragraph' || inner.type === 'text') {
        const innerTokens = 'tokens' in inner && inner.tokens ? inner.tokens : undefined;
        out.push(new Paragraph({ indent: { left: LIST_INDENT }, border: { left: QUOTE_BORDER }, children: inline(innerTokens, { italics: !callout }) }));
      } else {
        out.push(...blockElements(inner));
      }
    }
    return out;
  }

  function blockElements(token: Token): (Paragraph | Table)[] {
    switch (token.type) {
      case 'heading': {
        const t = token as Tokens.Heading;
        return [new Paragraph({ heading: HEADING_LEVELS[t.depth - 1] ?? HeadingLevel.HEADING_6, children: inline(t.tokens, {}) })];
      }
      case 'paragraph':
        return [new Paragraph({ children: inline((token as Tokens.Paragraph).tokens, {}) })];
      case 'list':
        return list(token as Tokens.List, 0);
      case 'code':
        return (token as Tokens.Code).text.split('\n').map((line) => new Paragraph({
          children: [new TextRun({ text: line || ' ', font: 'Consolas' })],
          shading: { fill: 'F2F2F2' },
        }));
      case 'blockquote':
        return quote(token as Tokens.Blockquote);
      case 'table': {
        const t = token as Tokens.Table;
        const row = (cells: Tokens.TableCell[], header: boolean) => new TableRow({
          tableHeader: header,
          children: cells.map((cell, i) => new TableCell({
            children: [new Paragraph({ alignment: t.align[i] ? CELL_ALIGNMENT[t.align[i]] : undefined, children: inline(cell.tokens, header ? { bold: true } : {}) })],
          })),
        });
        return [new Table({ rows: [row(t.header, true), ...t.rows.map((r) => row(r, false))], width: { size: 100, type: WidthType.PERCENTAGE } })];
      }
      case 'hr':
        return [new Paragraph({ border: { bottom: { style: 'single', size: 6, color: 'AAAAAA' } } })];
      case 'space':
      case 'def':
        return [];
      default:
        // html blocks and anything unknown: keep the source text rather than dropping it, minus hidden notes.
        { const raw = 'raw' in token && typeof token.raw === 'string' ? withoutComments(token.raw).trim() : '';
          return raw ? [new Paragraph({ children: text(raw, {}) })] : []; }
    }
  }

  const children = marked.lexer(body).flatMap(blockElements);
  return { children, footnotes, warnings };
}
