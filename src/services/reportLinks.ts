import { fileURLToPath, pathToFileURL } from 'url';
import { parseLink, parseLinkHref } from './linkTarget';
import { jumpToAnchor } from './forumLinks';

/** Resolve local source links against the report file, not Obsidian's app origin. */
export function reportLinkPath(href: string, reportPath?: string): string | null {
  const value = href;
  if (!value || value.startsWith('#')) return null;
  const target = parseLinkHref(value);
  if (target?.kind === 'path') return target.style === 'location' || /^smb:/i.test(value) ? target.original : target.value;
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return null;
  try {
    if (!reportPath) return null;
    // An HTML relative href uses URI encoding; decode once through the file URL API.
    return fileURLToPath(new URL(value.replace(/\\/g, '/'), pathToFileURL(reportPath)));
  } catch { return null; }
}

/** Captures target=_blank too; fragment jumps and web links keep their normal behavior. */
export function wireReportLinks(document: Document, reportPath: string | undefined, open: (file: string) => void, openExternal?: (url: string) => void, openOriginal?: (file: string) => void): void {
  document.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    const anchor = target?.closest?.('a[href]');
    if (!anchor) return;
    const raw = anchor.getAttribute('href') ?? '';
    const link = parseLink(raw);
    if (link?.kind === 'external' && !/^mailto:/i.test(raw)) {
      if (openExternal) { event.preventDefault(); event.stopImmediatePropagation(); openExternal(link.href); }
      return;
    }
    if (/^[a-z][\w+.-]*:/i.test(raw) && !link) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    const file = reportLinkPath(raw, reportPath);
    if (!file) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (anchor.hasAttribute('data-kw-open') && openOriginal && !/^location:\/\//i.test(file)) openOriginal(file);
    else open(file);
  }, true);
}

/**
 * In any page shown in the preview (an inline-HTML frame), a plain `#id` link
 * resolves against Obsidian's own address and blanks the frame. Runs after
 * the page's own handlers, so a page script that handles its links keeps them.
 */
export function wireInPageAnchors(document: Document): void {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const anchor = (event.target as Element | null)?.closest?.('a[href^="#"]');
    if (!anchor) return;
    event.preventDefault();
    jumpToAnchor(document, anchor.getAttribute('href') ?? '#');
  });
}

/** The parts of a mailto: link (RFC 6068). */
export function parseMailto(href: string): { to: string; cc: string; subject: string; body: string } | null {
  if (!/^mailto:/i.test(href)) return null;
  const [addr, query = ''] = href.slice(7).split('?');
  const dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, '%20')); } catch { return s; } };
  const params = new Map(query.split('&').filter(Boolean).map((p) => { const i = p.indexOf('='); return [dec(i < 0 ? p : p.slice(0, i)).toLowerCase(), dec(i < 0 ? '' : p.slice(i + 1))] as [string, string]; }));
  return { to: [dec(addr), params.get('to') ?? ''].filter(Boolean).join(','), cc: params.get('cc') ?? '', subject: params.get('subject') ?? '', body: (params.get('body') ?? '').replace(/\r\n/g, '\n') };
}

/**
 * Every "open in my email" link on a page shown in the preview (a work page, the review workbench, any
 * suite template) goes to Marginalia's mail launcher (services/mailLaunch.ts): the person's default email
 * app, an unsent Outlook draft on Windows when the message is too long for a link. Runs after the page's
 * own handlers, because some pages (the review workbench) write the link only when it is clicked.
 */
export function wireMailLinks(document: Document, open: (draft: { to: string; cc: string; subject: string; body: string }) => void): void {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const anchor = (event.target as Element | null)?.closest?.('a[href]');
    const draft = anchor ? parseMailto(anchor.getAttribute('href') ?? '') : null;
    if (!draft) return;
    event.preventDefault();
    open(draft);
  });
}
