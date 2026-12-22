/**
 * Browser entry for the shared job jar (jobJar.ts), bundled by
 * scripts/build-calendar.mjs as the global `KWJobJar` for the knowledge-work
 * suite's fallback pages:
 *
 *   KWJobJar.mount(element, {slices, notSeen, goals, title});
 */
import { JOBJAR_CSS, goalTime, jarRows, renderJobJar, type JobJarBlock } from './jobJar';
import { jobJarWire } from './jobJarWire';

export { JOBJAR_CSS, goalTime, jarRows, renderJobJar };

export function injectStyles(doc: Document = document): void {
  if (doc.getElementById('kw-jobjar-css')) return;
  const style = doc.createElement('style');
  style.id = 'kw-jobjar-css';
  style.textContent = JOBJAR_CSS;
  doc.head.appendChild(style);
}

/** Draws one jar into `el` and wires it. */
export function mount(el: HTMLElement, block: Omit<JobJarBlock, 'kind'> & { kind?: 'jar' }): void {
  injectStyles(el.ownerDocument);
  el.replaceChildren(parseMarkup(el.ownerDocument, renderJobJar({ ...block, kind: 'jar' })));
  wire(el);
}

export function wire(root: ParentNode = document): void {
  jobJarWire(root);
}

/** Parses Marginalia's own escaped markup without running it. */
function parseMarkup(doc: Document, html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const fragment = doc.createDocumentFragment();
  fragment.append(...Array.from(parsed.body.childNodes).map((node) => doc.importNode(node, true)));
  return fragment;
}
