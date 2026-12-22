import { t } from '../i18n/t';
/**
 * Where a designed visual can go in a Word draft: after any paragraph, at the
 * start, or in place of an existing figure or table. Pure core
 * (`planPlacements`) plus a thin DOM adapter (`visualPlacements`), so the
 * choice of options and the default are testable without a browser.
 */

export interface BlockInfo {
  /** Lower-case tag name of the top-level block. */
  tag: string;
  text: string;
  /** The block holds a picture (an <img>). */
  image: boolean;
  /** Alt text of the picture, when there is one. */
  alt?: string;
  /** Text of the caption paragraph right after it, when there is one. */
  caption?: string;
}

export interface PlannedPlacement {
  label: string;
  mode: 'after' | 'replace' | 'start';
  /** Index of the block it refers to (-1 for "at the start"). */
  block: number;
}

const CAPTION = /^(figure|fig\.|table|chart|exhibit|graphic|map)\s*\d*[.:]?\s/i;

function shorten(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** A paragraph that reads as a caption ("Figure 1. …", "Table 2: …"). */
export function looksLikeCaption(text: string): boolean {
  return CAPTION.test(text.trim());
}

/**
 * The options, in document order, and which one is the default. Figures and
 * tables get both "Replace …" and "After …"; a caption paragraph is not
 * offered on its own (it travels with its figure). The default replaces the
 * figure the writer started from, otherwise goes after the selected block,
 * otherwise after the last block.
 */
export function planPlacements(blocks: BlockInfo[], anchor: number): { placements: PlannedPlacement[]; defaultIndex: number } {
  const placements: PlannedPlacement[] = [{ label: t('At the start of the document'), mode: 'start', block: -1 }];
  let defaultIndex = -1;
  blocks.forEach((block, i) => {
    const previous = blocks[i - 1];
    // A caption is part of the figure above it, not a place of its own.
    if (i > 0 && ((previous.image && !previous.text.trim()) || previous.tag === 'table') && looksLikeCaption(block.text)) return;
    const figure = (block.image && !block.text.trim()) || block.tag === 'table';
    if (figure) {
      const what = block.tag === 'table' ? 'table' : 'figure';
      const name = shorten(block.caption || block.alt || block.text || `${what} ${i + 1}`);
      placements.push({ label: t("Replace {0}: {1}", what, name), mode: 'replace', block: i });
      if (i === anchor) defaultIndex = placements.length - 1;
      placements.push({ label: t("After {0}: {1}", what, name), mode: 'after', block: i });
      return;
    }
    if (!block.text.trim()) return;
    const heading = /^h[1-6]$/.test(block.tag);
    placements.push({ label: t("After {0}: {1}", heading ? 'heading' : 'paragraph', shorten(block.text)), mode: 'after', block: i });
    if (i === anchor) defaultIndex = placements.length - 1;
  });
  if (defaultIndex === -1) {
    const lastAfter = placements.map((p, i) => ({ p, i })).filter(({ p }) => p.mode === 'after').pop();
    defaultIndex = lastAfter ? lastAfter.i : 0;
  }
  return { placements, defaultIndex };
}

const SKIP = '[data-atom], .marginalia-docx-notes, .marginalia-docx-notes-label';

/** The caption paragraph right after a figure or table, if there is one. */
export function captionAfter(el: Element): Element | null {
  const next = el.nextElementSibling;
  return next && next.tagName.toLowerCase() === 'p' && !next.querySelector('img') && looksLikeCaption(next.textContent ?? '') ? next : null;
}

/** DOM adapter: the editor's top-level blocks, mapped to placement options with their target elements. */
export function visualPlacements(editor: HTMLElement, anchor: Element | null): {
  placements: Array<{ label: string; mode: PlannedPlacement['mode']; target: Element | null }>;
  defaultIndex: number;
} {
  const elements = Array.from(editor.children).filter((el) => !el.matches(SKIP));
  const blocks: BlockInfo[] = elements.map((el) => {
    const img = el.querySelector('img');
    const cap = captionAfter(el);
    return {
      tag: el.tagName.toLowerCase(),
      text: el.textContent ?? '',
      image: !!img,
      alt: img?.getAttribute('alt') ?? undefined,
      caption: cap?.textContent ?? undefined,
    };
  });
  const anchorIndex = anchor ? elements.findIndex((el) => el === anchor || el.contains(anchor)) : -1;
  const { placements, defaultIndex } = planPlacements(blocks, anchorIndex);
  return {
    placements: placements.map((p) => ({ label: p.label, mode: p.mode, target: p.block >= 0 ? elements[p.block] : null })),
    defaultIndex,
  };
}
