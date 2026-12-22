import { t } from '../i18n/t';
/**
 * Word-style tracked changes on a contenteditable page.
 *
 * A revision is an <ins>/<del> carrying class `marginalia-rev` plus
 * data-author/data-date. The page DOM is the only source of truth: the
 * Review pane is rebuilt from it, and Save serializes it to real w:ins/w:del.
 * data-own="1" marks text typed in this session, so deleting your own
 * insertion simply removes it, as Word does. data-group ties the deletion and
 * insertion of one replacement together so they accept/reject as one change.
 */

export interface RevisionMeta {
  author: string;
  date: string;
  group?: string;
  /** Extra data-* fields, e.g. an AI suggestion's reason and rule. */
  data?: Record<string, string>;
}

export const REV_SELECTOR = 'ins.marginalia-rev, del.marginalia-rev';
const BLOCK_SELECTOR = 'p, h1, h2, h3, h4, h5, h6, li, td, th, div, blockquote';

let counter = 0;
export function newGroupId(prefix = 'c'): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`;
}

export function makeRevision(kind: 'ins' | 'del', meta: RevisionMeta, own: boolean): HTMLElement {
  const el = document.createElement(kind);
  el.className = 'marginalia-rev';
  el.dataset.author = meta.author;
  el.dataset.date = meta.date;
  el.dataset.group = meta.group ?? newGroupId();
  if (own) el.dataset.own = '1';
  for (const [key, value] of Object.entries(meta.data ?? {})) el.dataset[key] = value;
  el.title = `${kind === 'ins' ? t('Inserted') : t('Deleted')} by ${meta.author}`;
  return el;
}

function closestRev(node: Node | null, kind?: 'ins' | 'del'): HTMLElement | null {
  const el = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement;
  const rev = el?.closest(REV_SELECTOR) as HTMLElement | null;
  return rev && (!kind || rev.tagName.toLowerCase() === kind) ? rev : null;
}

function isOwnInsertBy(node: Node | null, author: string): HTMLElement | null {
  const ins = closestRev(node, 'ins');
  return ins && ins.dataset.own === '1' && ins.dataset.author === author ? ins : null;
}

/** Text nodes the range touches, with the touched offsets, collected before any mutation. */
export function textSlices(range: Range): { node: Text; start: number; end: number }[] {
  const slices: { node: Text; start: number; end: number }[] = [];
  const root = range.commonAncestorContainer;
  if (root.nodeType === Node.TEXT_NODE) {
    if (range.endOffset > range.startOffset) slices.push({ node: root as Text, start: range.startOffset, end: range.endOffset });
    return slices;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!range.intersectsNode(node)) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end > start) slices.push({ node, start, end });
  }
  return slices;
}

/** Wrap part of a text node in `wrapper`; returns the wrapper. */
export function wrapSlice(node: Text, start: number, end: number, wrapper: HTMLElement): HTMLElement {
  let middle = node;
  if (start > 0) middle = node.splitText(start);
  if (end - start < middle.length) middle.splitText(end - start);
  middle.replaceWith(wrapper);
  wrapper.append(middle);
  return wrapper;
}

function mergeWithNeighbour(el: HTMLElement): HTMLElement {
  const prev = el.previousSibling;
  if (prev instanceof HTMLElement && prev.tagName === el.tagName && prev.classList.contains('marginalia-rev')
    && prev.dataset.author === el.dataset.author && prev.dataset.own === el.dataset.own && !prev.dataset.suggestion && !el.dataset.suggestion) {
    prev.append(...Array.from(el.childNodes));
    el.remove();
    return prev;
  }
  return el;
}

/**
 * Marks the range as deleted. Your own uncommitted insertions are removed
 * outright; already-deleted text is skipped. Returns where the caret belongs.
 */
export function markDeleted(range: Range, meta: RevisionMeta, backward = true): Range {
  // Caret targets: before the first affected spot (Backspace) or after the last (Delete / typing over).
  let head: Range | null = null;
  let tail: Range | null = null;
  const at = (node: Node, offset: number) => { const r = document.createRange(); r.setStart(node, offset); r.collapse(true); return r; };
  const before = (node: Node) => { const r = document.createRange(); r.setStartBefore(node); r.collapse(true); return r; };
  const after = (node: Node) => { const r = document.createRange(); r.setStartAfter(node); r.collapse(true); return r; };
  for (const { node, start, end } of textSlices(range)) {
    if (node.parentElement?.closest('[data-atom]')) continue;
    const existing = closestRev(node, 'del');
    if (existing) { head ??= before(existing); tail = after(existing); continue; }
    const own = isOwnInsertBy(node, meta.author);
    if (own) {
      node.deleteData(start, end - start);
      if (!own.textContent) {
        const marker = document.createTextNode('');
        own.replaceWith(marker);
        head ??= at(marker, 0);
        tail = at(marker, 0);
      } else {
        head ??= at(node, start);
        tail = at(node, start);
      }
      continue;
    }
    const del = mergeWithNeighbour(wrapSlice(node, start, end, makeRevision('del', meta, true)));
    head ??= before(del);
    tail = after(del);
  }
  const caret = (backward ? head : tail) ?? at(range.startContainer, range.startOffset);
  caret.collapse(true);
  return caret;
}

/** Inserts text as a tracked insertion at a collapsed caret; returns the caret after it. */
export function insertTracked(caret: Range, text: string, meta: RevisionMeta): Range {
  let container = caret.startContainer;
  let offset = caret.startOffset;
  // Nobody types inside struck-through text: continue after it, as Word does.
  const del = closestRev(container, 'del');
  if (del) {
    const after = document.createRange();
    after.setStartAfter(del);
    container = after.startContainer;
    offset = after.startOffset;
  }
  const own = isOwnInsertBy(container, meta.author);
  const result = document.createRange();
  if (own && container.nodeType === Node.TEXT_NODE) {
    (container as Text).insertData(offset, text);
    result.setStart(container, offset + text.length);
    result.collapse(true);
    return result;
  }
  if (own && !own.dataset.suggestion) {
    // Caret between elements inside your own insertion (e.g. after a line break): continue it.
    const node = document.createTextNode(text);
    const at = document.createRange();
    at.setStart(container, offset);
    at.insertNode(node);
    result.setStart(node, text.length);
    result.collapse(true);
    return result;
  }
  // Directly after your own insertion: extend it rather than starting a new one.
  const before = container.nodeType === Node.TEXT_NODE
    ? (offset === 0 ? container.previousSibling : null)
    : container.childNodes[offset - 1] ?? null;
  const previousOwn = before instanceof HTMLElement && before.matches('ins.marginalia-rev') && before.dataset.own === '1' && before.dataset.author === meta.author && !before.dataset.suggestion ? before : null;
  if (previousOwn) {
    const tail = previousOwn.lastChild;
    if (tail?.nodeType === Node.TEXT_NODE) (tail as Text).appendData(text);
    else previousOwn.append(text);
    const node = previousOwn.lastChild as Text;
    result.setStart(node, node.length);
    result.collapse(true);
    return result;
  }
  const ins = makeRevision('ins', meta, true);
  ins.append(text);
  const at = document.createRange();
  at.setStart(container, offset);
  at.insertNode(ins);
  // Strip the <br> placeholder an empty paragraph carries once it has text.
  const block = ins.parentElement?.closest(BLOCK_SELECTOR);
  if (block) for (const br of Array.from(block.querySelectorAll(':scope > br'))) if (block.textContent) br.remove();
  result.setStart(ins.firstChild as Text, text.length);
  result.collapse(true);
  return result;
}

function unwrap(el: HTMLElement): void {
  el.replaceWith(...Array.from(el.childNodes));
}

export function revisionsInGroup(root: HTMLElement, group: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(REV_SELECTOR)).filter((el) => el.dataset.group === group);
}

/** Accept: keep inserted text, drop deleted text. Reject: the reverse. */
export function resolveGroup(root: HTMLElement, group: string, accept: boolean): number {
  const els = revisionsInGroup(root, group);
  for (const el of els) {
    const isIns = el.tagName.toLowerCase() === 'ins';
    if (isIns === accept) unwrap(el);
    else el.remove();
  }
  root.normalize();
  return els.length;
}

/** Note markers and other read-only atoms on the page are not document text. */
export function isSkipped(node: Node): boolean {
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return !!el?.closest('del.marginalia-rev, [data-atom]');
}

/**
 * A <br> inside a paragraph is a Word line break (w:br) and counts as "\n".
 * The browser's trailing placeholder <br> (an otherwise empty line's end)
 * is not text.
 */
export function isLineBreak(node: Node): boolean {
  if (node.nodeName !== 'BR') return false;
  const block = (node as Element).closest('p, h1, h2, h3, h4, h5, h6, li, td, th, div');
  if (!block) return false;
  const after = document.createRange();
  after.setStartAfter(node);
  after.setEnd(block, block.childNodes.length);
  return after.toString().length > 0 || !!after.cloneContents().querySelector?.('br');
}

/** Text nodes and line breaks in reading order, as the document's characters. */
export function textUnits(root: Node): (Text | HTMLBRElement)[] {
  const units: (Text | HTMLBRElement)[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === Node.TEXT_NODE) units.push(node as Text);
    else if (isLineBreak(node)) units.push(node as HTMLBRElement);
  }
  return units;
}

const unitText = (unit: Text | HTMLBRElement) => (unit.nodeType === Node.TEXT_NODE ? (unit as Text).data : '\n');

/** Visible text: what the document reads as with every change accepted (deleted text excluded). */
export function visibleText(el: Node): string {
  let out = '';
  for (const unit of textUnits(el)) if (!isSkipped(unit)) out += unitText(unit);
  return out;
}

/** Range over [start, end) of an element's visible text (deleted text skipped), or null. */
export function visibleRange(el: Node, start: number, end: number): Range | null {
  let offset = 0;
  const range = document.createRange();
  let started = false;
  const place = (unit: Text | HTMLBRElement, at: number, edge: 'start' | 'end') => {
    if (unit.nodeType === Node.TEXT_NODE) { if (edge === 'start') range.setStart(unit, at); else range.setEnd(unit, at); return; }
    if (edge === 'start') { if (at === 0) range.setStartBefore(unit); else range.setStartAfter(unit); }
    else if (at === 0) range.setEndBefore(unit); else range.setEndAfter(unit);
  };
  for (const unit of textUnits(el)) {
    if (isSkipped(unit)) continue;
    const length = unitText(unit).length;
    const next = offset + length;
    if (!started && start >= offset && start <= next && (start < next || start === end)) { place(unit, start - offset, 'start'); started = true; }
    if (started && end >= offset && end <= next) { place(unit, end - offset, 'end'); return range; }
    offset = next;
  }
  return null;
}

/** Ranges for every place `needle` occurs in the visible text of `root`. */
export function findVisible(root: HTMLElement, needle: string): Range[] {
  if (!needle) return [];
  const text = visibleText(root);
  const ranges: Range[] = [];
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const range = visibleRange(root, at, at + needle.length);
    if (range) ranges.push(range);
  }
  return ranges;
}

/** Leaf text blocks in reading order (a table cell's paragraph, not the cell). */
export function leafBlocks(root: HTMLElement): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6, li, td, th, div.marginalia-docx-textbox'));
  return all.filter((el) => !el.querySelector('p, h1, h2, h3, h4, h5, h6, li, div.marginalia-docx-textbox'));
}

export interface SourceRevision { type: string; author: string; date: string; id?: string }
export interface SourceParagraph {
  index: number;
  part?: string;
  runs: (SourceRevision & { text: string })[];
  mark?: SourceRevision;
  formats?: (SourceRevision & { text: string })[];
  media?: boolean;
}

/**
 * Aligns Word paragraphs to page blocks in reading order by exact visible
 * text, skipping blank paragraphs (the preview drops them). A paragraph with
 * no confident match is simply left unmapped.
 */
export function alignParagraphs(blocks: HTMLElement[], paragraphs: SourceParagraph[]): Map<number, HTMLElement> {
  const map = new Map<number, HTMLElement>();
  let cursor = 0;
  for (const paragraph of paragraphs) {
    const text = paragraph.runs.filter((r) => r.type !== 'del' && r.type !== 'moveFrom').map((r) => r.text).join('');
    if (!text.trim()) {
      // A picture paragraph, or an empty one the page also shows, matches the next empty block in place.
      const block = blocks[cursor];
      if (block && !visibleText(block).trim() && !!paragraph.media === !!block.querySelector('img')) { map.set(paragraph.index, block); cursor++; }
      continue;
    }
    for (let k = cursor; k < Math.min(blocks.length, cursor + 12); k++) {
      if (visibleText(blocks[k]) === text) { map.set(paragraph.index, blocks[k]); cursor = k + 1; break; }
    }
  }
  return map;
}

/** Puts a Word paragraph's existing tracked runs onto its page block, keeping the block's formatting. */
export function overlaySourceRevisions(block: HTMLElement, paragraph: SourceParagraph): void {
  let offset = 0;
  let group = '';
  let previousKey = '';
  paragraph.runs.forEach((run, runIndex) => {
    const kind = run.type === 'del' || run.type === 'moveFrom' ? 'del' : run.type === 'ins' || run.type === 'moveTo' ? 'ins' : '';
    // Consecutive runs of one author's change (a replacement's del+ins too) form one change.
    const key = kind ? `${run.author}|${run.date}` : '';
    if (!kind) { previousKey = ''; }
    else if (key !== previousKey) { group = `w${paragraph.index}-${runIndex}`; previousKey = key; }
    // data-wid ties the page element to the revision's w:id, so Accept/Reject can resolve it in the file.
    const meta: RevisionMeta = { author: run.author || t('Unknown author'), date: run.date, group, data: run.id ? { wid: run.id } : {} };
    if (kind === 'del') {
      const el = makeRevision('del', meta, false);
      el.textContent = run.text;
      const at = visibleRange(block, offset, offset);
      if (at) at.insertNode(el);
      else block.append(el);
      return;
    }
    if (kind === 'ins') {
      const range = visibleRange(block, offset, offset + run.text.length);
      if (range) {
        for (const slice of textSlices(range).reverse()) wrapSlice(slice.node, slice.start, slice.end, makeRevision('ins', meta, false));
      }
    }
    offset += run.text.length;
  });
  // Adjacent runs of one revision share a group, so they accept as one change.
  block.normalize();
}
