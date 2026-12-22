/**
 * Writes edits made on Marginalia's page into the ORIGINAL Word package.
 *
 * Nothing is rebuilt. Each edited paragraph is patched run by run: typed
 * text is spliced into the existing runs (inheriting their formatting),
 * tracked edits become real w:ins/w:del, accepted/rejected revisions are
 * resolved in place, formatting changes set only the properties the person
 * changed, and comments are added/removed in comments.xml. Footnotes,
 * fields, bookmarks, styles, headers, other people's revisions and every
 * other package part are left exactly as they were — and that is verified
 * (untouched paragraphs and parts must be byte-identical) before writing.
 */
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import crypto, { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { diffEdits } from '../services/textDiff';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const REL_COMMENTS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';
const CT_COMMENTS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';
const serializer = new XMLSerializer();
const xml = (node: Node) => serializer.serializeToString(node);
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function parse(text: string): Document {
  const fail = (message: string) => { throw new Error(message); };
  return new DOMParser({ errorHandler: { warning: () => {}, error: fail, fatalError: fail } }).parseFromString(text, 'application/xml');
}

export interface FormatSpan { start: number; end: number; bold?: boolean; italics?: boolean; underline?: boolean; font?: string; sizePt?: number; color?: string }
export interface CommentSpan { id: string; start: number; end: number }
export interface TrackedOp { type: 'del' | 'ins'; start: number; end?: number; text?: string; /** Defaults to the patch author; AI suggestions carry their own. */ author?: string }

export interface PatchParagraph {
  /** Package part holding the paragraph (default word/document.xml; footnotes/endnotes too). */
  part?: string;
  /** Index of the w:p in its part (document order) when the page was loaded. */
  index: number;
  /** Visible text when the page loaded; the patch refuses to run if the file disagrees. */
  original: string;
  decisions?: { id: string; accept: boolean }[];
  /** Text after untracked edits, before tracked ones (tracked deletions still present). */
  base: string;
  /** Tracked edits in `base` offsets. */
  tracked?: TrackedOp[];
  /** Visible text when done (tracked deletions removed, insertions present). */
  final: string;
  formats?: FormatSpan[];
  comments?: CommentSpan[];
  /** Offsets in `final` where Enter started a new paragraph; tracked splits get an inserted paragraph mark. */
  splits?: (number | { at: number; tracked?: boolean })[];
  /** Paragraph properties per piece (piece 0 = before the first split). */
  pieceProps?: (ParagraphProps | null)[];
}

export interface JoinOp {
  /** The paragraph that continues (its last piece). */
  into: number;
  /** The paragraph appended to it (its first piece). */
  from: number;
  /** Tracked: mark `into`'s paragraph mark deleted (Word shows them joined). Otherwise merge now. */
  tracked?: boolean;
  author?: string;
}

export interface NewParagraph {
  /** Insert after this original paragraph; -1 = start of the body. */
  after: number;
  /** After which piece of that paragraph (default: its last). */
  afterPiece?: number;
  /** Place a new editor block beside its containing table, not inside a cell. */
  bodyBlock?: boolean;
  text: string;
  tracked?: boolean;
  props?: ParagraphProps;
  /** A new table instead of a paragraph: plain cell text by row. */
  table?: string[][];
  /** A new picture paragraph. */
  image?: { base64: string; format: 'png' | 'jpg' | 'gif' | 'bmp'; widthPx: number; heightPx: number };
  heading?: number;
  listItem?: boolean;
  formats?: FormatSpan[];
  comments?: CommentSpan[];
}

export interface PatchArgs {
  inputPath: string;
  outputPath: string;
  sourceHash: string;
  author: string;
  /** Record edits as tracked changes (Track Changes on). Applies to new paragraphs and splits. */
  track: boolean;
  paragraphs?: PatchParagraph[];
  newParagraphs?: NewParagraph[];
  /** Original figure or caption blocks explicitly replaced in the editor. */
  replacedBlocks?: { kind: 'table' | 'paragraph'; indexes: number[] }[];
  joins?: JoinOp[];
  newComments?: { id: string; author: string; date?: string; text: string }[];
  deleteComments?: string[];
}

const isW = (n: Node | null, name?: string): n is Element =>
  !!n && n.nodeType === 1 && (n as Element).namespaceURI === W && (!name || (n as Element).localName === name);
const children = (el: Node) => Array.from(el.childNodes).filter((n) => n.nodeType === 1) as Element[];

/** Subtrees whose text is not part of the paragraph's own visible text. */
const HIDDEN = new Set(['del', 'moveFrom', 'pPr', 'rPr', 'drawing', 'pict', 'object', 'txbxContent', 'instrText', 'delText', 'footnoteReference', 'endnoteReference', 'commentReference']);
const VISIBLE_LEAF: Record<string, string> = { t: '', tab: '\t', br: '\n' };

interface Item { el: Element; run: Element; start: number; len: number }

class ParagraphPatcher {
  constructor(private doc: Document, public p: Element, private ctx: PatchContext) {}

  items(): Item[] {
    const out: Item[] = [];
    let pos = 0;
    const walk = (node: Element, run: Element | null) => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType !== 1) continue;
        const el = child as Element;
        if (el.localName === 'AlternateContent') continue;
        if (el.namespaceURI !== W) continue;
        if (HIDDEN.has(el.localName) || el.localName === 'p') continue;
        if (el.localName in VISIBLE_LEAF && run) {
          const len = el.localName === 't' ? (el.textContent ?? '').length : 1;
          if (len) out.push({ el, run, start: pos, len });
          pos += len;
          continue;
        }
        walk(el, el.localName === 'r' ? el : run);
      }
    };
    walk(this.p, null);
    return out;
  }

  text(): string {
    return this.items().map((i) => (i.el.localName === 't' ? i.el.textContent ?? '' : VISIBLE_LEAF[i.el.localName])).join('');
  }

  /** Ensures a run boundary at visible offset `pos`. */
  split(pos: number): void {
    const items = this.items();
    const item = items.find((i) => i.start <= pos && pos < i.start + i.len);
    if (!item || (item.start === pos && this.firstContent(item.run) === item.el)) return;
    let moveFrom: Element = item.el;
    if (item.start < pos) {
      // Split the text node itself.
      const k = pos - item.start;
      const full = item.el.textContent ?? '';
      item.el.textContent = full.slice(0, k);
      this.preserve(item.el);
      const tail = this.doc.createElementNS(W, 'w:t');
      tail.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      tail.appendChild(this.doc.createTextNode(full.slice(k)));
      item.el.parentNode!.insertBefore(tail, item.el.nextSibling);
      moveFrom = tail;
    }
    this.splitRunBefore(item.run, moveFrom);
  }

  private firstContent(run: Element): Element | undefined {
    return children(run).find((c) => !isW(c, 'rPr'));
  }

  private preserve(t: Element): void {
    if (/^\s|\s$/.test(t.textContent ?? '')) t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  }

  /** Moves `child` and everything after it into a new run (same formatting) right after `run`. */
  private splitRunBefore(run: Element, child: Node): Element {
    const next = run.cloneNode(false) as Element;
    const rPr = children(run).find((c) => isW(c, 'rPr'));
    if (rPr) next.appendChild(rPr.cloneNode(true));
    let node: Node | null = child;
    while (node) {
      const after: Node | null = node.nextSibling;
      next.appendChild(node);
      node = after;
    }
    run.parentNode!.insertBefore(next, run.nextSibling);
    return next;
  }

  /** Runs whose visible content lies in [a, b) — call after split(a) and split(b). */
  runsIn(a: number, b: number): Element[] {
    const runs: Element[] = [];
    for (const i of this.items()) if (i.start >= a && i.start < b && !runs.includes(i.run)) runs.push(i.run);
    return runs;
  }

  /** Splits a run so text-bearing content and anything else (note references, fields) are in separate runs. */
  private isolateVisible(run: Element): Element[] {
    const pieces: Element[] = [run];
    let current = run;
    let kind: boolean | null = null;
    for (const child of children(run)) {
      if (child.localName === 'rPr') continue;
      const visible = child.localName in VISIBLE_LEAF;
      if (kind !== null && visible !== kind) { current = this.splitRunBefore(current, child); pieces.push(current); }
      kind = visible;
    }
    return pieces.filter((piece) => children(piece).some((c) => c.localName in VISIBLE_LEAF));
  }

  /** Where to insert new content so it follows the character before `pos` (inherits its formatting). */
  pointAfter(pos: number): { parent: Node; ref: Node | null; template: Element | null } {
    this.split(pos);
    const items = this.items();
    const prev = [...items].reverse().find((i) => i.start + i.len <= pos);
    if (prev && pos > 0) return { parent: prev.run.parentNode!, ref: prev.run.nextSibling, template: prev.run };
    const first = items[0];
    if (first) return { parent: first.run.parentNode!, ref: first.run, template: first.run };
    const lastRun = Array.from(this.p.getElementsByTagNameNS(W, 'r')).pop() ?? null;
    return { parent: this.p, ref: null, template: lastRun };
  }

  makeRun(text: string, template: Element | null): Element {
    const run = this.doc.createElementNS(W, 'w:r');
    const rPr = template ? children(template).find((c) => isW(c, 'rPr')) : undefined;
    if (rPr) {
      const copy = rPr.cloneNode(true) as Element;
      for (const change of Array.from(copy.getElementsByTagNameNS(W, 'rPrChange'))) change.parentNode!.removeChild(change);
      run.appendChild(copy);
    }
    text.split(/(\t|\n)/).forEach((part) => {
      if (!part) return;
      if (part === '\t') { run.appendChild(this.doc.createElementNS(W, 'w:tab')); return; }
      if (part === '\n') { run.appendChild(this.doc.createElementNS(W, 'w:br')); return; }
      const t = this.doc.createElementNS(W, 'w:t');
      t.appendChild(this.doc.createTextNode(part));
      this.preserve(t);
      run.appendChild(t);
    });
    return run;
  }

  /** If the insertion point sits inside a revision wrapper, split it so new content goes beside, not inside, it. */
  private escapeRevision(point: { parent: Node; ref: Node | null }): { parent: Node; ref: Node | null } {
    let { parent, ref } = point;
    while (isW(parent, 'ins') || isW(parent, 'moveTo')) {
      const container = parent;
      if (!ref) { ref = container.nextSibling; parent = container.parentNode!; continue; }
      if (ref === container.firstChild) { ref = container; parent = container.parentNode!; continue; }
      const clone = container.cloneNode(false) as Element;
      if (clone.hasAttributeNS(W, 'id')) clone.setAttributeNS(W, 'w:id', String(this.ctx.nextId()));
      let node: Node | null = ref;
      while (node) { const after: Node | null = node.nextSibling; clone.appendChild(node); node = after; }
      container.parentNode!.insertBefore(clone, container.nextSibling);
      ref = clone;
      parent = container.parentNode!;
    }
    return { parent, ref };
  }

  replace(a: number, b: number, text: string): void {
    this.split(a);
    this.split(b);
    const runs = this.runsIn(a, b);
    const point = runs.length ? { parent: runs[0].parentNode!, ref: runs[0] as Node | null, template: runs[0] } : this.pointAfter(a);
    if (text) point.parent.insertBefore(this.makeRun(text, point.template), point.ref);
    for (const run of runs) {
      for (const child of children(run)) if (child.localName in VISIBLE_LEAF) run.removeChild(child);
      if (!children(run).some((c) => !isW(c, 'rPr'))) run.parentNode?.removeChild(run);
    }
  }

  trackedDelete(a: number, b: number, author?: string): void {
    this.split(a);
    this.split(b);
    const runs = this.runsIn(a, b).flatMap((run) => this.isolateVisible(run));
    let wrapper: Element | null = null;
    for (const run of runs) {
      for (const t of children(run)) {
        if (isW(t, 't')) {
          const d = this.doc.createElementNS(W, 'w:delText');
          d.setAttributeNS(XML_NS, 'xml:space', 'preserve');
          d.appendChild(this.doc.createTextNode(t.textContent ?? ''));
          run.replaceChild(d, t);
        }
      }
      if (!wrapper || wrapper.nextSibling !== run) {
        wrapper = this.ctx.revision('del', author);
        run.parentNode!.insertBefore(wrapper, run);
        this.ctx.created.add(wrapper);
      }
      wrapper.appendChild(run);
    }
  }

  trackedInsert(pos: number, text: string, author?: string): void {
    const at = this.pointAfter(pos);
    let point = this.escapeRevision(at);
    // A replacement reads deletion-then-insertion, as in Word.
    while (point.ref && this.ctx.created.has(point.ref as Element)) point = { parent: point.parent, ref: point.ref.nextSibling };
    const ins = this.ctx.revision('ins', author);
    ins.appendChild(this.makeRun(text, at.template));
    point.parent.insertBefore(ins, point.ref);
  }

  /**
   * Accepts or rejects a revision already in this paragraph, by w:id:
   * inserted/deleted text, a paragraph mark (split/join; the page sends the
   * matching join separately), or a formatting change.
   */
  resolve(id: string, accept: boolean): boolean {
    const target = Array.from(this.p.getElementsByTagNameNS(W, '*')).find((el) => ['ins', 'del', 'rPrChange', 'pPrChange'].includes(el.localName) && el.getAttributeNS(W, 'id') === id);
    if (!target) return false;
    const parent = target.parentNode as Element;
    if (target.localName === 'rPrChange' || target.localName === 'pPrChange') {
      if (!accept) {
        // Reject: restore the properties recorded before the change.
        const old = children(target).find((c) => c.localName === 'rPr' || c.localName === 'pPr');
        const keep = target.localName === 'pPrChange' ? ['rPr', 'sectPr'] : [];
        for (const c of children(parent)) if (c !== target && !keep.includes(c.localName)) parent.removeChild(c);
        const anchor = children(parent).find((c) => keep.includes(c.localName)) ?? null;
        for (const c of old ? children(old) : []) parent.insertBefore(c.cloneNode(true), anchor);
      }
      parent.removeChild(target);
      return true;
    }
    if (parent.localName === 'rPr') {
      parent.removeChild(target);
      if (!children(parent).length) parent.parentNode?.removeChild(parent);
      return true;
    }
    const keep = (target.localName === 'ins') === accept;
    if (!keep) { parent.removeChild(target); return true; }
    if (target.localName === 'del') {
      for (const d of Array.from(target.getElementsByTagNameNS(W, 'delText'))) {
        const t = this.doc.createElementNS(W, 'w:t');
        t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        t.appendChild(this.doc.createTextNode(d.textContent ?? ''));
        d.parentNode!.replaceChild(t, d);
      }
      for (const d of Array.from(target.getElementsByTagNameNS(W, 'delInstrText'))) {
        const t = this.doc.createElementNS(W, 'w:instrText');
        t.appendChild(this.doc.createTextNode(d.textContent ?? ''));
        d.parentNode!.replaceChild(t, d);
      }
    }
    while (target.firstChild) parent.insertBefore(target.firstChild, target);
    parent.removeChild(target);
    return true;
  }

  format(span: FormatSpan, track = false, author?: string): void {
    if (span.end <= span.start) return;
    this.split(span.start);
    this.split(span.end);
    for (const run of this.runsIn(span.start, span.end)) {
      let rPr = children(run).find((c) => isW(c, 'rPr'));
      if (!rPr) { rPr = this.doc.createElementNS(W, 'w:rPr'); run.insertBefore(rPr, run.firstChild); }
      if (track && !children(rPr).some((c) => c.localName === 'rPrChange')) {
        // Tracked formatting: keep the old properties so Word can show and undo the change.
        const change = this.ctx.revision('rPrChange' as 'ins', author);
        const old = this.doc.createElementNS(W, 'w:rPr');
        for (const c of children(rPr)) old.appendChild(c.cloneNode(true));
        change.appendChild(old);
        rPr.appendChild(change);
      }
      const set = (name: string, attrs: Record<string, string> | null) => setRunProperty(this.doc, rPr, name, attrs);
      if (span.bold !== undefined) { set('b', span.bold ? {} : { val: '0' }); set('bCs', span.bold ? {} : { val: '0' }); }
      if (span.italics !== undefined) { set('i', span.italics ? {} : { val: '0' }); set('iCs', span.italics ? {} : { val: '0' }); }
      if (span.underline !== undefined) set('u', { val: span.underline ? 'single' : 'none' });
      if (span.font) set('rFonts', { ascii: span.font, hAnsi: span.font, cs: span.font, eastAsia: span.font });
      if (span.sizePt) { const half = String(Math.round(span.sizePt * 2)); set('sz', { val: half }); set('szCs', { val: half }); }
      if (span.color && /^[0-9A-Fa-f]{6}$/.test(span.color)) set('color', { val: span.color.toUpperCase() });
    }
  }

  /** Line spacing, text-box borders and list membership, written as paragraph properties. */
  paragraphProps(props: ParagraphProps, track: boolean, author: string | undefined, numbering: Numbering): void {
    if (props.lineSpacing === undefined && props.textbox === undefined && props.list === undefined) return;
    let pPr = children(this.p).find((c) => isW(c, 'pPr'));
    if (!pPr) { pPr = this.doc.createElementNS(W, 'w:pPr'); this.p.insertBefore(pPr, this.p.firstChild); }
    if (track && !children(pPr).some((c) => c.localName === 'pPrChange')) {
      const change = this.ctx.revision('pPrChange' as 'ins', author);
      const old = this.doc.createElementNS(W, 'w:pPr');
      for (const c of children(pPr)) if (!['rPr', 'sectPr', 'pPrChange'].includes(c.localName)) old.appendChild(c.cloneNode(true));
      change.appendChild(old);
      pPr.appendChild(change);
    }
    const set = (name: string, build: (() => Element) | null) => setParagraphProperty(this.doc, pPr, name, build);
    if (props.lineSpacing !== undefined) {
      const existing = children(pPr).find((c) => c.localName === 'spacing');
      set('spacing', () => {
        const el = (existing?.cloneNode(true) as Element | undefined) ?? this.doc.createElementNS(W, 'w:spacing');
        if (props.lineSpacing) { el.setAttributeNS(W, 'w:line', String(Math.round(props.lineSpacing * 240))); el.setAttributeNS(W, 'w:lineRule', 'auto'); }
        else { el.removeAttributeNS(W, 'line'); el.removeAttributeNS(W, 'lineRule'); }
        return el;
      });
    }
    if (props.textbox !== undefined) {
      set('pBdr', props.textbox ? () => {
        const bdr = this.doc.createElementNS(W, 'w:pBdr');
        for (const side of ['top', 'left', 'bottom', 'right']) {
          const b = this.doc.createElementNS(W, `w:${side}`);
          b.setAttributeNS(W, 'w:val', 'single'); b.setAttributeNS(W, 'w:sz', '8'); b.setAttributeNS(W, 'w:space', '4'); b.setAttributeNS(W, 'w:color', 'AAAAAA');
          bdr.appendChild(b);
        }
        return bdr;
      } : null);
      set('shd', props.textbox ? () => {
        const shd = this.doc.createElementNS(W, 'w:shd');
        shd.setAttributeNS(W, 'w:val', 'clear'); shd.setAttributeNS(W, 'w:color', 'auto'); shd.setAttributeNS(W, 'w:fill', 'F2F2F2');
        return shd;
      } : null);
    }
    if (props.list !== undefined) {
      set('numPr', props.list === 'none' ? null : () => {
        const numPr = this.doc.createElementNS(W, 'w:numPr');
        const ilvl = this.doc.createElementNS(W, 'w:ilvl'); ilvl.setAttributeNS(W, 'w:val', '0');
        const numId = this.doc.createElementNS(W, 'w:numId'); numId.setAttributeNS(W, 'w:val', numbering.numIdFor(props.list as 'bullet' | 'number'));
        numPr.appendChild(ilvl);
        numPr.appendChild(numId);
        return numPr;
      });
    }
  }

  comment(span: CommentSpan, wordId: string): void {
    const start = this.doc.createElementNS(W, 'w:commentRangeStart');
    start.setAttributeNS(W, 'w:id', wordId);
    const end = this.doc.createElementNS(W, 'w:commentRangeEnd');
    end.setAttributeNS(W, 'w:id', wordId);
    const refRun = this.doc.createElementNS(W, 'w:r');
    const ref = this.doc.createElementNS(W, 'w:commentReference');
    ref.setAttributeNS(W, 'w:id', wordId);
    refRun.appendChild(ref);
    const total = this.text().length;
    const a = Math.max(0, Math.min(span.start, total));
    const b = Math.max(a, Math.min(span.end, total));
    // End first: inserting the start marker does not move visible offsets.
    const endPoint = this.escapeRevision(this.pointAfter(b));
    endPoint.parent.insertBefore(end, endPoint.ref);
    endPoint.parent.insertBefore(refRun, end.nextSibling);
    this.split(a);
    const first = this.items().find((i) => i.start >= a);
    const startPoint = first && first.start < b
      ? this.escapeRevision({ parent: first.run.parentNode!, ref: first.run })
      : { parent: end.parentNode!, ref: end as Node };
    startPoint.parent.insertBefore(start, startPoint.ref);
  }

  /** Splits this paragraph at `pos`; returns the new second paragraph. */
  splitParagraph(pos: number, track: boolean): Element {
    this.split(pos);
    const items = this.items();
    const first = items.find((i) => i.start >= pos);
    const second = this.p.cloneNode(false) as Element;
    const pPr = children(this.p).find((c) => isW(c, 'pPr'));
    if (pPr) second.appendChild(pPr.cloneNode(true));
    if (first) {
      // Lift the boundary up to a direct child of the paragraph.
      let node: Node = first.run;
      while (node.parentNode !== this.p) {
        const container = node.parentNode as Element;
        if (node !== container.firstChild) {
          const clone = container.cloneNode(false) as Element;
          if (clone.hasAttributeNS(W, 'id') && (container.localName === 'ins' || container.localName === 'del')) clone.setAttributeNS(W, 'w:id', String(this.ctx.nextId()));
          let move: Node | null = node;
          while (move) { const after: Node | null = move.nextSibling; clone.appendChild(move); move = after; }
          container.parentNode!.insertBefore(clone, container.nextSibling);
          node = clone;
        } else node = container;
      }
      // Range starts that mark the moved text travel with it.
      while (node.previousSibling && ['commentRangeStart', 'bookmarkStart', 'permStart'].includes((node.previousSibling as Element).localName ?? '')) node = node.previousSibling;
      let move: Node | null = node;
      while (move) { const after: Node | null = move.nextSibling; second.appendChild(move); move = after; }
    }
    this.p.parentNode!.insertBefore(second, this.p.nextSibling);
    // The section break (if any) stays with the paragraph that keeps the original mark.
    if (pPr) for (const sect of children(pPr).filter((c) => isW(c, 'sectPr'))) pPr.removeChild(sect);
    if (track) markParagraphInserted(this.doc, this.p, this.ctx);
    return second;
  }
}

const PPR_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];

/** Sets (or with `build` null, removes) one paragraph property in schema order. */
function setParagraphProperty(doc: Document, pPr: Element, name: string, build: (() => Element) | null): void {
  const existing = children(pPr).find((c) => isW(c, name));
  if (!build) { if (existing) pPr.removeChild(existing); return; }
  const el = build();
  if (existing) { pPr.replaceChild(el, existing); return; }
  const rank = PPR_ORDER.indexOf(name);
  pPr.insertBefore(el, children(pPr).find((c) => PPR_ORDER.indexOf(c.localName) > rank) ?? null);
  void doc;
}

export interface ParagraphProps { lineSpacing?: number | null; textbox?: boolean; list?: 'bullet' | 'number' | 'none' }

/** Finds (or adds) a one-level bullet or numbered list definition in numbering.xml. */
class Numbering {
  doc: Document | null = null;
  changed = false;
  private cache = new Map<string, string>();
  constructor(private zip: JSZip) {}
  async load(): Promise<void> {
    const text = await this.zip.file('word/numbering.xml')?.async('text');
    this.doc = text ? parse(text) : null;
  }
  numIdFor(kind: 'bullet' | 'number'): string {
    const cached = this.cache.get(kind);
    if (cached) return cached;
    if (!this.doc) {
      this.doc = parse(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="${W}"/>`);
      this.changed = true;
    }
    const root = this.doc.documentElement;
    const fmt = kind === 'bullet' ? 'bullet' : 'decimal';
    const abstracts = Array.from(root.getElementsByTagNameNS(W, 'abstractNum'));
    const nums = Array.from(root.getElementsByTagNameNS(W, 'num'));
    // Reuse the document's own list style when it has one.
    for (const num of nums) {
      const absId = children(num).find((c) => c.localName === 'abstractNumId')?.getAttributeNS(W, 'val');
      const abs = abstracts.find((a) => a.getAttributeNS(W, 'abstractNumId') === absId);
      const lvl0 = abs && Array.from(abs.getElementsByTagNameNS(W, 'lvl')).find((l) => l.getAttributeNS(W, 'ilvl') === '0');
      const numFmt = lvl0 && Array.from(lvl0.getElementsByTagNameNS(W, 'numFmt'))[0]?.getAttributeNS(W, 'val');
      if (numFmt === fmt) { const id = num.getAttributeNS(W, 'numId') ?? ''; this.cache.set(kind, id); return id; }
    }
    const absId = String(Math.max(-1, ...abstracts.map((a) => Number(a.getAttributeNS(W, 'abstractNumId')) || 0)) + 1);
    const numId = String(Math.max(0, ...nums.map((n) => Number(n.getAttributeNS(W, 'numId')) || 0)) + 1);
    const text = kind === 'bullet' ? '•' : '%1.';
    const abs = parse(`<w:abstractNum xmlns:w="${W}" w:abstractNumId="${absId}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`).documentElement;
    const num = parse(`<w:num xmlns:w="${W}" w:numId="${numId}"><w:abstractNumId w:val="${absId}"/></w:num>`).documentElement;
    // Schema order: every abstractNum before the first num.
    const absNode = this.doc.importNode(abs, true) as Element;
    const numNode = this.doc.importNode(num, true) as Element;
    absNode.removeAttribute('xmlns:w');
    numNode.removeAttribute('xmlns:w');
    root.insertBefore(absNode, nums[0] ?? null);
    root.appendChild(numNode);
    this.changed = true;
    this.cache.set(kind, numId);
    return numId;
  }
}

const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath', 'rPrChange'];

/** Sets one run property, keeping the schema's element order (Word rejects out-of-order rPr). */
function setRunProperty(doc: Document, rPr: Element, name: string, attrs: Record<string, string> | null): void {
  const existing = children(rPr).find((c) => isW(c, name));
  const el = doc.createElementNS(W, `w:${name}`);
  for (const [key, value] of Object.entries(attrs ?? {})) el.setAttributeNS(W, `w:${key}`, value);
  if (existing) { rPr.replaceChild(el, existing); return; }
  const rank = RPR_ORDER.indexOf(name);
  const before = children(rPr).find((c) => RPR_ORDER.indexOf(c.localName) > rank) ?? null;
  rPr.insertBefore(el, before);
}

function markParagraphInserted(doc: Document, p: Element, ctx: PatchContext): void {
  let pPr = children(p).find((c) => isW(c, 'pPr'));
  if (!pPr) { pPr = doc.createElementNS(W, 'w:pPr'); p.insertBefore(pPr, p.firstChild); }
  let rPr = children(pPr).find((c) => isW(c, 'rPr'));
  if (!rPr) {
    rPr = doc.createElementNS(W, 'w:rPr');
    pPr.insertBefore(rPr, children(pPr).find((c) => isW(c, 'sectPr') || isW(c, 'pPrChange')) ?? null);
  }
  if (children(rPr).some((c) => isW(c, 'ins'))) return;
  rPr.insertBefore(ctx.revision('ins'), rPr.firstChild);
}

class PatchContext {
  created = new Set<Element>();
  private id: number;
  private date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  constructor(private doc: Document, maxId: number, private author: string) { this.id = maxId + 1; }
  nextId(): number { return this.id++; }
  revision(kind: 'ins' | 'del', author?: string): Element {
    const el = this.doc.createElementNS(W, `w:${kind}`);
    el.setAttributeNS(W, 'w:id', String(this.nextId()));
    el.setAttributeNS(W, 'w:author', author?.trim() || this.author);
    el.setAttributeNS(W, 'w:date', this.date);
    return el;
  }
}

function maxNumericId(...docs: (Document | null)[]): number {
  let max = 0;
  for (const doc of docs) {
    if (!doc) continue;
    for (const el of Array.from(doc.getElementsByTagName('*'))) {
      const id = Number(el.getAttributeNS(W, 'id'));
      if (Number.isSafeInteger(id) && id > max) max = id;
    }
  }
  return max;
}

/** Each body paragraph's visible text, indexed exactly as patchDocx indexes and checks them. */
export async function readDocxParagraphs(inputPath: string): Promise<{ sourceHash: string; paragraphs: string[] }> {
  const bytes = readFileSync(inputPath);
  const zip = await JSZip.loadAsync(bytes);
  const body = zip.file('word/document.xml');
  if (!body) throw new Error('The Word document body is missing.');
  const doc = parse(await body.async('text'));
  const ctx = new PatchContext(doc, 0, '');
  return { sourceHash: sha(bytes), paragraphs: Array.from(doc.getElementsByTagNameNS(W, 'p')).map((p) => new ParagraphPatcher(doc, p, ctx).text()) };
}

interface PartState { doc: Document; paragraphs: Element[]; before: string[]; touched: Set<Element> }

export async function patchDocx(args: PatchArgs): Promise<{ outputPath: string; changedParagraphs: number }> {
  if (args.inputPath === args.outputPath) throw new Error('Patch output must be a separate file.');
  const bytes = readFileSync(args.inputPath);
  if (sha(bytes) !== args.sourceHash) throw new Error('This document changed in another app after you opened it. Reopen it to see the latest version; your edits are still on the page.');
  const zip = await JSZip.loadAsync(bytes);
  if (Object.keys(zip.files).some((p) => p.startsWith('_xmlsignatures/'))) throw new Error('This document is digitally signed. Edit it in Word so its signature workflow is kept.');
  if (!zip.file('word/document.xml')) throw new Error('The Word document body is missing.');
  const parts = new Map<string, PartState>();
  const partState = async (name: string): Promise<PartState> => {
    const known = parts.get(name);
    if (known) return known;
    const file = zip.file(name);
    if (!file || !/^word\/(document|footnotes|endnotes)\.xml$/.test(name)) throw new Error(`Cannot edit ${name}.`);
    const doc = parse(await file.async('text'));
    const paragraphs = Array.from(doc.getElementsByTagNameNS(W, 'p'));
    const state = { doc, paragraphs, before: paragraphs.map((p) => xml(p)), touched: new Set<Element>() };
    parts.set(name, state);
    return state;
  };
  const main = await partState('word/document.xml');
  const doc = main.doc;
  const commentsPart = zip.file('word/comments.xml');
  const commentsDoc = commentsPart ? parse(await commentsPart.async('text')) : null;
  const author = args.author?.trim() || 'Marginalia user';
  for (const name of ['word/footnotes.xml', 'word/endnotes.xml']) if ((args.paragraphs ?? []).some((p) => p.part === name)) await partState(name);
  const ctx = new PatchContext(doc, maxNumericId(...[...parts.values()].map((p) => p.doc), commentsDoc), author);
  const numbering = new Numbering(zip);
  await numbering.load();
  const media: { path: string; bytes: Buffer; ext: string }[] = [];
  const wordIds = new Map<string, string>();
  for (const c of args.newComments ?? []) wordIds.set(c.id, String(ctx.nextId()));
  /** Pieces of each edited document paragraph after splits, in order. */
  const pieces = new Map<number, Element[]>();

  for (const edit of args.paragraphs ?? []) {
    const state = await partState(edit.part ?? 'word/document.xml');
    const p = state.paragraphs[edit.index];
    if (!p) throw new Error(`Paragraph ${edit.index + 1} no longer exists in this document.`);
    const patcher = new ParagraphPatcher(state.doc, p, ctx);
    const where = `paragraph starting “${edit.original.slice(0, 40)}”`;
    if (patcher.text() !== edit.original) throw new Error(`Could not match the ${where} to the Word file. Nothing was saved.`);
    state.touched.add(p);
    for (const decision of edit.decisions ?? []) {
      if (!patcher.resolve(decision.id, decision.accept)) throw new Error(`A tracked change in the ${where} could not be found. Nothing was saved.`);
    }
    const resolved = patcher.text();
    for (const change of diffEdits(resolved, edit.base).reverse()) patcher.replace(change.start, change.end, change.text);
    if (patcher.text() !== edit.base) throw new Error(`Could not apply your edit in the ${where}. Nothing was saved.`);
    const ops = [...(edit.tracked ?? [])].sort((x, y) => y.start - x.start || (x.type === 'del' ? -1 : 1));
    for (const op of ops) {
      if (op.type === 'del') patcher.trackedDelete(op.start, op.end ?? op.start, op.author);
      else if (op.text) patcher.trackedInsert(op.start, op.text, op.author);
    }
    if (patcher.text() !== edit.final) throw new Error(`Could not record the tracked change in the ${where}. Nothing was saved.`);
    for (const span of edit.formats ?? []) patcher.format(span, args.track, author);
    for (const span of edit.comments ?? []) { const id = wordIds.get(span.id); if (id) patcher.comment(span, id); }
    const splits = (edit.splits ?? []).map((x) => (typeof x === 'number' ? { at: x, tracked: args.track } : { at: x.at, tracked: !!x.tracked })).sort((x, y) => y.at - x.at);
    const list: Element[] = [p];
    for (const split of splits) {
      const second = patcher.splitParagraph(split.at, split.tracked);
      state.touched.add(second);
      list.splice(1, 0, second);
    }
    // splitParagraph keeps the first part in `p`; later pieces were created back to front.
    edit.pieceProps?.forEach((props, i) => {
      if (props && list[i]) new ParagraphPatcher(state.doc, list[i], ctx).paragraphProps(props, args.track, author, numbering);
    });
    if ((edit.part ?? 'word/document.xml') === 'word/document.xml') pieces.set(edit.index, list);
  }
  const firstPiece = (index: number) => pieces.get(index)?.[0] ?? main.paragraphs[index];
  const lastPiece = (index: number) => { const list = pieces.get(index); return list ? list[list.length - 1] : main.paragraphs[index]; };

  // New paragraphs, tables and pictures, in page order after their anchor.
  const styles = await zip.file('word/styles.xml')?.async('text') ?? '';
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const lastInserted = new Map<string, Element>();
  let docPrId = Math.max(0, ...Array.from(doc.getElementsByTagName('*')).filter((e) => e.localName === 'docPr').map((e) => Number(e.getAttribute('id')) || 0));
  for (const add of args.newParagraphs ?? []) {
    const key = `${add.after}:${add.afterPiece ?? 'last'}`;
    let anchor = lastInserted.get(key) ?? (add.after >= 0 ? (add.afterPiece !== undefined ? (pieces.get(add.after) ?? [main.paragraphs[add.after]])[add.afterPiece] : lastPiece(add.after)) : null);
    if (add.after >= 0 && !anchor) throw new Error('Could not place new content. Nothing was saved.');
    if (add.bodyBlock && anchor) {
      while (anchor.parentNode && !isW(anchor.parentNode, 'body')) anchor = anchor.parentNode as Element;
      if (!isW(anchor.parentNode, 'body')) throw new Error('Could not place new content in the document body. Nothing was saved.');
    }
    const tracked = add.tracked ?? args.track;
    let block: Element;
    if (add.table) {
      block = buildTable(doc, add.table, tracked ? ctx : null);
    } else {
      const p = doc.createElementNS(W, 'w:p');
      const anchorPPr = anchor && isW(anchor, 'p') ? children(anchor).find((c) => isW(c, 'pPr')) : undefined;
      let pPr: Element | null = null;
      if (anchorPPr) {
        pPr = anchorPPr.cloneNode(true) as Element;
        for (const c of children(pPr)) if (['sectPr', 'pPrChange', 'rPr', 'pBdr', 'shd'].includes(c.localName) || (!add.listItem && ['pStyle', 'numPr'].includes(c.localName))) pPr.removeChild(c);
      }
      if (add.heading && new RegExp(`w:styleId="Heading${add.heading}"`).test(styles)) {
        pPr ??= doc.createElementNS(W, 'w:pPr');
        for (const c of children(pPr)) if (c.localName === 'pStyle') pPr.removeChild(c);
        const style = doc.createElementNS(W, 'w:pStyle');
        style.setAttributeNS(W, 'w:val', `Heading${add.heading}`);
        pPr.insertBefore(style, pPr.firstChild);
      }
      if (pPr) p.appendChild(pPr);
      const patcher = new ParagraphPatcher(doc, p, ctx);
      let content: Element | null = null;
      if (add.image) {
        const ext = add.image.format === 'jpg' ? 'jpeg' : add.image.format;
        const name = `marginalia-${crypto.randomUUID().slice(0, 8)}.${ext}`;
        const relId = await addRelationship(zip, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', `media/${name}`);
        media.push({ path: `word/media/${name}`, bytes: Buffer.from(add.image.base64, 'base64'), ext });
        content = buildPicture(doc, relId, ++docPrId, add.image.widthPx, add.image.heightPx);
      } else if (add.text) content = patcher.makeRun(add.text, null);
      if (content) {
        if (tracked) { const ins = ctx.revision('ins'); ins.appendChild(content); p.appendChild(ins); }
        else p.appendChild(content);
      }
      if (tracked) markParagraphInserted(doc, p, ctx);
      if (add.props) patcher.paragraphProps(add.props, false, author, numbering);
      for (const span of add.formats ?? []) patcher.format(span);
      for (const span of add.comments ?? []) { const id = wordIds.get(span.id); if (id) patcher.comment(span, id); }
      block = p;
    }
    if (anchor) anchor.parentNode!.insertBefore(block, anchor.nextSibling);
    else body.insertBefore(block, body.firstChild);
    // A table cell must end with a paragraph.
    if (isW(block, 'tbl') && isW(block.parentNode, 'tc') && !block.nextSibling) block.parentNode.appendChild(doc.createElementNS(W, 'w:p'));
    lastInserted.set(key, block);
    main.touched.add(block);
  }

  // Joined paragraphs, last first so chains collapse correctly.
  for (const join of [...(args.joins ?? [])].sort((x, y) => y.from - x.from)) {
    const into = lastPiece(join.into);
    const from = firstPiece(join.from);
    if (!into || !from || into === from) throw new Error('Could not join two paragraphs. Nothing was saved.');
    main.touched.add(into).add(from);
    if (join.tracked) { markParagraphDeleted(doc, into, ctx, join.author); continue; }
    const fromPPr = children(from).find((c) => isW(c, 'pPr'));
    for (const child of children(from)) if (child !== fromPPr) into.appendChild(child);
    // The joined paragraph's section break (if any) now ends the combined one.
    const sect = fromPPr && children(fromPPr).find((c) => isW(c, 'sectPr'));
    if (sect) {
      let pPr = children(into).find((c) => isW(c, 'pPr'));
      if (!pPr) { pPr = doc.createElementNS(W, 'w:pPr'); into.insertBefore(pPr, into.firstChild); }
      setParagraphProperty(doc, pPr, 'sectPr', () => sect);
    }
    from.parentNode!.removeChild(from);
    const list = pieces.get(join.from);
    if (list && list.length > 1) pieces.set(join.into, [...(pieces.get(join.into) ?? [into]), ...list.slice(1)]);
  }

  // A figure replacement is an explicit block removal. Verify its full Word
  // structure before removing it so an unmatched table cell cannot disappear.
  const removed = new Set<Element>();
  const inside = (node: Node, ancestor: Element): boolean => {
    for (let current: Node | null = node; current; current = current.parentNode) if (current === ancestor) return true;
    return false;
  };
  for (const replacement of args.replacedBlocks ?? []) {
    if (!replacement.indexes.length || new Set(replacement.indexes).size !== replacement.indexes.length) throw new Error('Could not match the replaced figure. Nothing was saved.');
    const first = main.paragraphs[replacement.indexes[0]];
    if (!first) throw new Error('Could not match the replaced figure. Nothing was saved.');
    let block: Element | null = first;
    if (replacement.kind === 'table') {
      let ancestor: Node | null = first;
      while (ancestor && !(ancestor.nodeType === 1 && (ancestor as Element).namespaceURI === W && (ancestor as Element).localName === 'tbl')) ancestor = ancestor.parentNode;
      block = ancestor as Element | null;
    }
    if (!block || !isW(block, replacement.kind === 'table' ? 'tbl' : 'p') || !isW(block.parentNode, 'body') || removed.has(block)) throw new Error('Could not match the replaced figure. Nothing was saved.');
    const actual = main.paragraphs.flatMap((p, index) => inside(p, block) ? [index] : []);
    const claimed = new Set(replacement.indexes);
    if (replacement.indexes.some((index) => !actual.includes(index)) || actual.some((index) => !claimed.has(index) && (new ParagraphPatcher(doc, main.paragraphs[index], ctx).text().trim() || ['drawing', 'pict', 'object'].some((name) => main.paragraphs[index].getElementsByTagNameNS(W, name).length)))) throw new Error('The replaced figure contains content the editor could not match. Nothing was saved.');
    if (['sectPr', 'commentRangeStart', 'commentRangeEnd', 'commentReference', 'footnoteReference', 'endnoteReference'].some((name) => block.getElementsByTagNameNS(W, name).length)) throw new Error('This figure has section, comment or note markup that must be changed in Word. Nothing was saved.');
    for (const p of main.paragraphs) if (inside(p, block)) main.touched.add(p);
    block.parentNode.removeChild(block);
    removed.add(block);
  }

  // Removing a comment removes its anchors from the body and its text from comments.xml.
  for (const id of args.deleteComments ?? []) {
    for (const part of Object.keys(zip.files).filter((name) => /^word\/(header|footer)\d*\.xml$/.test(name) || (/^word\/(footnotes|endnotes)\.xml$/.test(name) && !parts.has(name)))) {
      if (new RegExp(`<w:comment(Reference|RangeStart)\\b[^>]*w:id="${id}"`).test(await zip.file(part)!.async('text'))) throw new Error('That comment is attached to a header, footer or footnote. Delete it in Word.');
    }
    for (const state of parts.values()) {
      for (const el of Array.from(state.doc.getElementsByTagNameNS(W, '*'))) {
        if (!['commentRangeStart', 'commentRangeEnd', 'commentReference'].includes(el.localName) || el.getAttributeNS(W, 'id') !== id) continue;
        let p: Node | null = el;
        while (p && !isW(p, 'p')) p = p.parentNode;
        if (p) state.touched.add(p);
        const parent = el.parentNode as Element;
        parent.removeChild(el);
        if (isW(parent, 'r') && !children(parent).some((c) => !isW(c, 'rPr'))) parent.parentNode?.removeChild(parent);
      }
    }
    const comment = commentsDoc && Array.from(commentsDoc.getElementsByTagNameNS(W, 'comment')).find((c) => c.getAttributeNS(W, 'id') === id);
    comment?.parentNode?.removeChild(comment);
  }

  // Every paragraph the page did not edit must be exactly as it was.
  let changedParagraphs = 0;
  for (const state of parts.values()) {
    changedParagraphs += state.touched.size;
    state.paragraphs.forEach((p, i) => {
      if (!state.touched.has(p) && xml(p) !== state.before[i]) throw new Error('Safety check failed: a paragraph you did not edit would have changed. Nothing was saved.');
    });
  }

  const changedParts = new Set<string>();
  for (const [name, state] of parts) { zip.file(name, xml(state.doc)); changedParts.add(name); }
  if (numbering.changed && numbering.doc) {
    if (!zip.file('word/numbering.xml')) {
      await addRelationship(zip, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', 'numbering.xml');
      await addContentType(zip, 'override', '/word/numbering.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml');
    }
    zip.file('word/numbering.xml', xml(numbering.doc));
    changedParts.add('word/numbering.xml').add('word/_rels/document.xml.rels').add('[Content_Types].xml');
  }
  for (const item of media) {
    zip.file(item.path, item.bytes);
    await addContentType(zip, 'default', item.ext, `image/${item.ext}`);
    changedParts.add(item.path).add('word/_rels/document.xml.rels').add('[Content_Types].xml');
  }
  if (args.newComments?.length || (args.deleteComments?.length && commentsDoc)) {
    let cdoc = commentsDoc;
    if (!cdoc) {
      cdoc = parse(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="${W}"/>`);
      await addRelationship(zip, REL_COMMENTS, 'comments.xml');
      await addContentType(zip, 'override', '/word/comments.xml', CT_COMMENTS);
      changedParts.add('word/_rels/document.xml.rels').add('[Content_Types].xml');
    }
    for (const c of args.newComments ?? []) {
      const el = cdoc.createElementNS(W, 'w:comment');
      el.setAttributeNS(W, 'w:id', wordIds.get(c.id)!);
      el.setAttributeNS(W, 'w:author', c.author || author);
      el.setAttributeNS(W, 'w:date', (c.date && !Number.isNaN(Date.parse(c.date)) ? new Date(c.date) : new Date()).toISOString().replace(/\.\d+Z$/, 'Z'));
      el.setAttributeNS(W, 'w:initials', (c.author || author).split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 3).toUpperCase());
      for (const line of c.text.split(/\r?\n/)) {
        const p = cdoc.createElementNS(W, 'w:p');
        const r = cdoc.createElementNS(W, 'w:r');
        const t = cdoc.createElementNS(W, 'w:t');
        t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        t.appendChild(cdoc.createTextNode(line));
        r.appendChild(t);
        p.appendChild(r);
        el.appendChild(p);
      }
      cdoc.documentElement.appendChild(el);
    }
    zip.file('word/comments.xml', xml(cdoc));
    changedParts.add('word/comments.xml');
  }

  const result = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const output = await JSZip.loadAsync(result);
  const original = await JSZip.loadAsync(bytes);
  for (const [name, part] of Object.entries(original.files)) {
    if (part.dir || changedParts.has(name)) continue;
    const out = output.file(name);
    if (!out || !(await part.async('nodebuffer')).equals(await out.async('nodebuffer'))) throw new Error(`Safety check failed: ${name} would have changed. Nothing was saved.`);
  }
  for (const name of changedParts) if (name.endsWith('.xml') || name.endsWith('.rels')) parse(await output.file(name)!.async('text'));
  if (sha(readFileSync(args.inputPath)) !== args.sourceHash) throw new Error('This document changed in another app while saving. Reopen it; your edits are still on the page.');
  writeFileSync(args.outputPath, result, { flag: 'wx' });
  return { outputPath: args.outputPath, changedParagraphs };
}

function markParagraphDeleted(doc: Document, p: Element, ctx: PatchContext, author?: string): void {
  let pPr = children(p).find((c) => isW(c, 'pPr'));
  if (!pPr) { pPr = doc.createElementNS(W, 'w:pPr'); p.insertBefore(pPr, p.firstChild); }
  let rPr = children(pPr).find((c) => isW(c, 'rPr'));
  if (!rPr) {
    rPr = doc.createElementNS(W, 'w:rPr');
    pPr.insertBefore(rPr, children(pPr).find((c) => isW(c, 'sectPr') || isW(c, 'pPrChange')) ?? null);
  }
  for (const old of children(rPr).filter((c) => c.localName === 'del')) rPr.removeChild(old);
  // Order in a paragraph mark's rPr: ins, then del.
  const ins = children(rPr).find((c) => c.localName === 'ins');
  rPr.insertBefore(ctx.revision('del', author), ins ? ins.nextSibling : rPr.firstChild);
}

function buildTable(doc: Document, rows: string[][], tracked: PatchContext | null): Element {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const width = Math.floor(9360 / cols);
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
  const cell = (text: string) => {
    const run = text ? `<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r>` : '';
    const mark = tracked ? '<w:pPr><w:rPr><w:ins w:id="0" w:author="" w:date=""/></w:rPr></w:pPr>' : '';
    return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p>${mark}${tracked && run ? `<w:ins w:id="0" w:author="" w:date="">${run}</w:ins>` : run}</w:p></w:tc>`;
  };
  const source = `<w:tbl xmlns:w="${W}"><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders><w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(cols)}</w:tblGrid>${rows.map((r) => `<w:tr>${Array.from({ length: cols }, (_, i) => cell(r[i] ?? '')).join('')}</w:tr>`).join('')}</w:tbl>`;
  const table = doc.importNode(parse(source).documentElement, true) as Element;
  table.removeAttribute('xmlns:w');
  if (tracked) {
    // Give each revision a real id, author and date.
    for (const el of Array.from(table.getElementsByTagNameNS(W, 'ins'))) {
      const fresh = tracked.revision('ins');
      for (const attr of ['id', 'author', 'date']) el.setAttributeNS(W, `w:${attr}`, fresh.getAttributeNS(W, attr) ?? '');
    }
  }
  return table;
}

function buildPicture(doc: Document, relId: string, docPrId: number, widthPx: number, heightPx: number): Element {
  const maxCx = 5486400; // 6 inches
  let cx = Math.max(1, Math.round(widthPx * 9525));
  let cy = Math.max(1, Math.round(heightPx * 9525));
  if (cx > maxCx) { cy = Math.round(cy * (maxCx / cx)); cx = maxCx; }
  const source = `<w:r xmlns:w="${W}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="Picture ${docPrId}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="Picture ${docPrId}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const run = doc.importNode(parse(source).documentElement, true) as Element;
  run.removeAttribute('xmlns:w');
  return run;
}

async function addRelationship(zip: JSZip, type: string, target: string): Promise<string> {
  const relsPath = 'word/_rels/document.xml.rels';
  const rels = parse(await zip.file(relsPath)?.async('text') ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
  const existing = Array.from(rels.getElementsByTagName('Relationship'));
  const same = existing.find((r) => r.getAttribute('Type') === type && r.getAttribute('Target') === target);
  if (same) return same.getAttribute('Id') ?? '';
  const used = new Set(existing.map((r) => r.getAttribute('Id')));
  let n = used.size + 1;
  while (used.has(`rId${n}`)) n++;
  const rel = rels.createElementNS(rels.documentElement.namespaceURI, 'Relationship');
  rel.setAttribute('Id', `rId${n}`);
  rel.setAttribute('Type', type);
  rel.setAttribute('Target', target);
  rels.documentElement.appendChild(rel);
  zip.file(relsPath, xml(rels));
  return `rId${n}`;
}

async function addContentType(zip: JSZip, kind: 'default' | 'override', key: string, contentType: string): Promise<void> {
  const types = parse(await zip.file('[Content_Types].xml')!.async('text'));
  const tag = kind === 'default' ? 'Default' : 'Override';
  const attr = kind === 'default' ? 'Extension' : 'PartName';
  if (Array.from(types.getElementsByTagName(tag)).some((el) => (el.getAttribute(attr) ?? '').toLowerCase() === key.toLowerCase())) return;
  const el = types.createElementNS(types.documentElement.namespaceURI, tag);
  el.setAttribute(attr, key);
  el.setAttribute('ContentType', contentType);
  types.documentElement.appendChild(el);
  zip.file('[Content_Types].xml', xml(types));
}
