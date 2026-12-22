import JSZip from 'jszip';
import { readFileSync } from 'fs';
import { DOMParser } from '@xmldom/xmldom';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const TYPES = new Set(['ins','del','moveFrom','moveTo','rPrChange','pPrChange','tblPrChange','trPrChange','tcPrChange','sectPrChange','numberingChange','cellIns','cellDel','cellMerge']);
function parse(source: string) {
  return new DOMParser({ errorHandler: { warning: (message: string) => { throw new Error(message); }, error: (message: string) => { throw new Error(message); }, fatalError: (message: string) => { throw new Error(message); } } }).parseFromString(source, 'application/xml');
}
function content(element: Element): string {
  return Array.from(element.getElementsByTagName('*')).filter(e => e.namespaceURI === W && ['t','delText','tab','br'].includes(e.localName)).map(e => e.localName === 'tab' ? '\t' : e.localName === 'br' ? '\n' : e.textContent ?? '').join('');
}
const EDITABLE_PARTS = ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml'];
type Revision = { type: string; author: string; date: string; id: string };
export interface MarkupParagraph {
  index: number;
  /** Package part; paragraph indexes count within it. */
  part: string;
  runs: (Revision & { text: string })[];
  /** A tracked insertion/deletion of this paragraph's mark (a split or a join). */
  mark?: Revision;
  /** Tracked formatting changes: run (rPrChange) or paragraph (pPrChange). */
  formats?: (Revision & { text: string })[];
  /** Holds a picture or drawing (no text of its own). */
  media?: boolean;
}
const revisionOf = (e: Element, type = e.localName): Revision => ({ type, author: e.getAttributeNS(W, 'author') || 'Unknown author', date: e.getAttributeNS(W, 'date') || '', id: e.getAttributeNS(W, 'id') || '' });
/** Same visible-text rules as docxPatch.ts: skip drawings/text boxes and note references. */
function readParagraph(p: Element, index: number, part: string): MarkupParagraph {
  const runs: MarkupParagraph['runs'] = [];
  const formats: NonNullable<MarkupParagraph['formats']> = [];
  const hidden = new Set(['pPr','rPr','drawing','pict','object','txbxContent','instrText','footnoteReference','endnoteReference','commentReference','p']);
  const walk = (node: Node, rev: Revision = { type: '', author: '', date: '', id: '' }, run: Element | null = null) => {
    if (node.nodeType === 1) {
      const e = node as Element;
      if (e.localName === 'AlternateContent') return;
      if (e.namespaceURI === W) {
        if (e !== p && hidden.has(e.localName)) return;
        if (['ins','del','moveFrom','moveTo'].includes(e.localName)) rev = revisionOf(e);
        if (e.localName === 'r') {
          run = e;
          const change = Array.from(e.childNodes).find((c) => c.nodeType === 1 && (c as Element).localName === 'rPr') as Element | undefined;
          const rPrChange = change && Array.from(change.childNodes).find((c) => c.nodeType === 1 && (c as Element).localName === 'rPrChange') as Element | undefined;
          if (rPrChange) {
            const text = Array.from(e.getElementsByTagNameNS(W, 't')).map((t) => t.textContent ?? '').join('');
            const last = formats[formats.length - 1];
            if (last && last.id === (rPrChange.getAttributeNS(W, 'id') || '')) last.text += text;
            else formats.push({ ...revisionOf(rPrChange, 'run'), text });
          }
        }
        if (['t','delText','tab','br'].includes(e.localName)) { runs.push({ text: e.localName === 'tab' ? '\t' : e.localName === 'br' ? '\n' : e.textContent ?? '', ...rev });return; }
      }
    }
    for (const child of Array.from(node.childNodes)) walk(child, rev, run);
  };
  walk(p);
  const pPr = Array.from(p.childNodes).find((c) => c.nodeType === 1 && (c as Element).localName === 'pPr') as Element | undefined;
  let mark: Revision | undefined;
  if (pPr) {
    const rPr = Array.from(pPr.childNodes).find((c) => c.nodeType === 1 && (c as Element).localName === 'rPr') as Element | undefined;
    const markEl = rPr && Array.from(rPr.childNodes).find((c) => c.nodeType === 1 && ['ins', 'del'].includes((c as Element).localName)) as Element | undefined;
    if (markEl) mark = revisionOf(markEl);
    const pPrChange = Array.from(pPr.childNodes).find((c) => c.nodeType === 1 && (c as Element).localName === 'pPrChange') as Element | undefined;
    if (pPrChange) formats.push({ ...revisionOf(pPrChange, 'paragraph'), text: runs.filter((r) => r.type !== 'del').map((r) => r.text).join('') });
  }
  const media = Array.from(p.getElementsByTagName('*')).some((e) => e.localName === 'drawing' || e.localName === 'pict');
  return { index, part, runs, ...(media ? { media } : {}), ...(mark ? { mark } : {}), ...(formats.length ? { formats } : {}) };
}

export async function readWordReviewMarkup(inputPath: string) {
  const zip = await JSZip.loadAsync(readFileSync(inputPath));
  const changes: { id: string; type: string; author: string; date: string; text: string; location: string }[] = [];
  const comments: { id: string; author: string; date: string; text: string; location: string; /** The commented words as originally written (pending insertions left out, deletions kept). */ anchorText?: string }[] = [];
  const anchorText = new Map<string, string>();
  const warnings: string[] = [];
  const paragraphs: MarkupParagraph[] = [];
  const anchors = new Map<string, string>();
  for (const part of Object.keys(zip.files).filter(p => /^word\/.*\.xml$/.test(p) && !/comments[^/]*\.xml$/.test(p))) {
    const document = parse(await zip.file(part)!.async('text'));
    const partParagraphs = Array.from(document.getElementsByTagNameNS(W, 'p'));
    if (part === 'word/document.xml' && document.documentElement.namespaceURI !== W) warnings.push('This Word namespace is not supported by the tracked-text reader. Use the desktop app to inspect revisions.');
    if (EDITABLE_PARTS.includes(part)) partParagraphs.forEach((p, index) => paragraphs.push(readParagraph(p, index, part)));
    const open = new Set<string>();
    for (const element of Array.from(document.getElementsByTagName('*'))) {
      if (element.namespaceURI !== W) continue;
      if (part === 'word/document.xml') {
        if (element.localName === 'commentRangeStart') open.add(element.getAttributeNS(W, 'id') ?? '');
        else if (element.localName === 'commentRangeEnd') open.delete(element.getAttributeNS(W, 'id') ?? '');
        else if (open.size && (element.localName === 't' || element.localName === 'delText')) {
          let inserted = false;
          for (let up: Node | null = element.parentNode; up && !(up.nodeType === 1 && (up as Element).localName === 'p'); up = up.parentNode) if (up.nodeType === 1 && ['ins', 'moveTo'].includes((up as Element).localName)) inserted = true;
          if (!inserted) for (const id of open) anchorText.set(id, (anchorText.get(id) ?? '') + (element.textContent ?? ''));
        }
      }
      let parent: Node | null = element;
      while (parent && !(parent.nodeType === 1 && (parent as Element).namespaceURI === W && (parent as Element).localName === 'p')) parent = parent.parentNode;
      const index = parent ? partParagraphs.indexOf(parent as Element) : -1;
      const location = `${part.replace(/^word\//, '')}${index >= 0 ? ` · Paragraph ${index + 1}` : ''}`;
      if (element.localName === 'commentRangeStart' || element.localName === 'commentReference') anchors.set(element.getAttributeNS(W, 'id') ?? '', location);
      if (TYPES.has(element.localName)) changes.push({ id: `${part}:${element.getAttributeNS(W, 'id') ?? changes.length}`, type: element.localName, author: element.getAttributeNS(W, 'author') || 'Unknown author', date: element.getAttributeNS(W, 'date') || '', text: content(element), location });
    }
  }
  const commentsPart = zip.file('word/comments.xml');
  if (commentsPart) {
    const document = parse(await commentsPart.async('text'));
    for (const comment of Array.from(document.getElementsByTagNameNS(W, 'comment'))) {
      const id = comment.getAttributeNS(W, 'id') ?? '';
      comments.push({ id, author: comment.getAttributeNS(W, 'author') || 'Unknown author', date: comment.getAttributeNS(W, 'date') || '', text: Array.from(comment.getElementsByTagNameNS(W, 'p')).map(content).join('\n') || content(comment), location: anchors.get(id) || 'Comment anchor not located', ...(anchorText.get(id) ? { anchorText: anchorText.get(id) } : {}) });
    }
  }
  if (zip.file('word/commentsExtended.xml') || zip.file('word/commentsExtensible.xml')) warnings.push('Comment text is shown; reply threading and resolved status are not shown in this panel.');
  const body = await zip.file('word/document.xml')?.async('text') ?? '';
  const settings = await zip.file('word/settings.xml')?.async('text') ?? '';
  // What Marginalia's editor cannot write back, in words a Word user knows.
  const dropsOnSave = [
    [/<w:(footnoteReference|endnoteReference)\b/, 'footnotes'],
    [/<w:(headerReference|footerReference)\b/, 'headers and footers'],
    [/<w:(fldChar|fldSimple)\b/, 'fields such as citations, page numbers and tables of contents'],
    [/<w:sdt\b/, 'content controls'],
    [/<wp:anchor\b|<w:pict\b|<mc:AlternateContent\b/, 'floating shapes and text boxes'],
    [/<w:(rPrChange|pPrChange|tblPrChange|trPrChange|tcPrChange|sectPrChange)\b/, 'tracked formatting changes'],
    [/<w:cols\b[^>]*w:num="[2-9]/, 'multiple columns'],
  ].filter(([pattern]) => (pattern as RegExp).test(body)).map(([, label]) => label as string);
  const trackRevisions = /<w:trackRevisions\b(?![^>]*w:val="(false|0|off)")/.test(settings);
  return { changes, comments, warnings, paragraphs, dropsOnSave, trackRevisions };
}
