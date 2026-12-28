import { t } from '../i18n/t';
/**
 * One tooltip per button. Obsidian shows an element's aria-label at once, in its own style with a pointer.
 * The browser shows an element's title after a delay, as a plain box. A button that carries both shows two
 * hovers, so the title goes: the aria-label stays, and a button that only has a title gets it as its aria-label.
 * Only buttons (and elements with role="button") are changed; longer text on rows and cards keeps its title.
 */
export interface TooltipElement {
  tagName: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

const isButton = (el: TooltipElement) => el.tagName.toLowerCase() === 'button' || el.getAttribute('role') === 'button';

/** Returns true when the element was changed. */
export function useOneTooltip(el: TooltipElement): boolean {
  if (!isButton(el)) return false;
  const title = el.getAttribute('title');
  if (title === null) return false;
  const label = el.getAttribute('aria-label');
  if (!label?.trim() && title.trim()) el.setAttribute('aria-label', t(title));
  el.removeAttribute('title');
  return true;
}

/** Applies the rule to everything under root now, and to buttons added or retitled later. Returns a stopper. */
export function keepOneTooltip(root: HTMLElement): () => void {
  const sweep = (node: ParentNode) => node.querySelectorAll<HTMLElement>('button[title], [role="button"][title]').forEach((el) => useOneTooltip(el));
  sweep(root);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') { if (record.target instanceof HTMLElement) useOneTooltip(record.target); continue; }
      record.addedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        useOneTooltip(node);
        sweep(node);
      });
    }
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  return () => observer.disconnect();
}
