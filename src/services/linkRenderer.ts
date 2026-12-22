import { linkLabel, parseLink, parseLinkHref, scanLinks, type LinkTarget } from './linkTarget';

import { t } from '../i18n/t';
export interface LinkActions {
  open(target: LinkTarget, element: HTMLElement): void;
  menu(target: LinkTarget, event: MouseEvent): void;
}

/** DOM-only rendering: no disk/network probes. Existing links and repeated passes stay intact. */
export function renderTargetLinks(root: HTMLElement, actions: LinkActions): void {
  const wire = (element: HTMLElement, target: LinkTarget) => {
    element.dataset.marginaliaLink = 'true';
    element.dataset.originalLink = target.original;
    element.title = target.original;
    element.classList.add('marginalia-isolated-link');
    element.setAttribute('dir', 'auto');
    element.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      actions.open(target, element);
    });
    element.addEventListener('contextmenu', event => {
      event.preventDefault(); event.stopPropagation(); actions.menu(target, event);
    });
  };
  const anchor = (target: LinkTarget, label = linkLabel(target)) => {
    const element = document.createElement('a');
    element.href = target.href;
    element.className = target.kind === 'path' ? 'marginalia-filesystem-path-link' : 'marginalia-external-link';
    element.textContent = label;
    wire(element, target);
    return element;
  };
  for (const element of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]:not([data-marginalia-link])'))) {
    const raw = element.getAttribute('data-href') ?? element.getAttribute('href') ?? '';
    // Vault-relative links retain Obsidian's document context and native handling.
    const target = element.classList.contains('internal-link') ? parseLink(raw) : parseLinkHref(raw, !raw.startsWith('#'));
    const displayTarget = target ?? (element.classList.contains('internal-link') ? parseLinkHref(raw, true) : null);
    if (displayTarget?.kind === 'path') {
      element.classList.add('marginalia-filesystem-path-link');
      element.title = displayTarget.original;
      const label = element.textContent?.trim() ?? '';
      // Preserve names such as "Ultrawide"; shorten only empty or path-shaped labels.
      if (!element.querySelector('img') && (!label || [raw, displayTarget.original, displayTarget.value, displayTarget.href].includes(label))) {
        element.textContent = linkLabel(displayTarget);
      }
    }
    if (target) { element.href = target.href; wire(element, target); }
    else if (/^[a-z][\w+.-]*:/i.test(raw)) {
      // Unsupported or malformed schemes must not fall through to native navigation.
      element.removeAttribute('href');
      element.setAttribute('aria-disabled', 'true');
      element.title = t("Unsupported link: {0}", raw);
    }
  }
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('code'))) {
    if (element.closest('pre, a, button, [data-marginalia-link]')) continue;
    const target = parseLink(element.textContent ?? '');
    if (target) element.replaceWith(anchor(target));
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest('a, button, code, pre, textarea, input, select, [contenteditable="true"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const text = node.textContent ?? '';
    const matches = scanLinks(text);
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of matches) {
      fragment.append(text.slice(last, match.start), anchor(match.target));
      last = match.end;
    }
    fragment.append(text.slice(last));
    node.replaceWith(fragment);
  }
}
