/**
 * Links in the forum reading copy when it is shown in Marginalia's preview.
 * The page sits in a script-free sandboxed frame built from inline HTML, where
 * a `#post-…` link resolves against Obsidian's own address (the frame goes
 * blank), a web link tries to open a popup inside the sandbox, and an
 * attachment is an embedded copy. So the preview handles every click itself:
 * jump within the page, open web pages in the browser, and open the original
 * vault file. The same page saved on its own keeps its plain links.
 */
/**
 * Every forum reading copy carries this marker (forumReport.ts), so the
 * preview recognizes it however it was opened: fresh from the chat, or a
 * saved snapshot reopened later.
 */
export const FORUM_PAGE_MARKER = '<meta name="marginalia-page" content="agent-forum">';
/** Pages saved before the marker existed (before 2026-10-18) are known by the title every forum page has had. */
const LEGACY_FORUM_TITLE = '<title>Agent forum — how the work developed</title>';
export const isForumPage = (html: string): boolean => html.includes(FORUM_PAGE_MARKER) || html.includes(LEGACY_FORUM_TITLE);

const highlightTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** Scrolls to an in-page `#id` target, opening folded sections around it. False when there is none. */
export function jumpToAnchor(document: Document, href: string): boolean {
  let id = href.slice(1);
  try { id = decodeURIComponent(id); } catch { /* keep as written */ }
  const target = id ? document.getElementById(id) : null;
  if (!target) return false;
  for (let el: Element | null = target; el; el = el.parentElement) if (el.tagName === 'DETAILS') (el as HTMLDetailsElement).open = true;
  target.scrollIntoView({ block: 'start', behavior: 'smooth' });
  // The page lives in another frame, so its elements are not this window's HTMLElement: check for style instead.
  const style = (target as Partial<HTMLElement>).style;
  if (style) {
    // A second jump to the same post restarts its highlight rather than being cleared by the first one's timer.
    clearTimeout(highlightTimers.get(target));
    style.outline = '3px solid #096878';
    highlightTimers.set(target, setTimeout(() => { style.outline = ''; highlightTimers.delete(target); }, 1600));
  }
  return true;
}

export interface ForumLinkActions {
  openUrl: (url: string) => void;
  /** A vault-relative path, from the attachment's data-vault-path. */
  openVaultFile: (vaultPath: string) => void;
}

export function wireForumLinks(document: Document, actions: ForumLinkActions): void {
  document.addEventListener('click', (event) => {
    const anchor = (event.target as Element | null)?.closest?.('a[href]');
    if (!anchor) return;
    const href = anchor.getAttribute('href') ?? '';
    event.preventDefault();
    event.stopImmediatePropagation();
    if (href.startsWith('#')) { jumpToAnchor(document, href); return; }
    const vaultPath = anchor.getAttribute('data-vault-path');
    if (vaultPath) { actions.openVaultFile(vaultPath); return; }
    if (/^https?:\/\//i.test(href)) actions.openUrl(href);
    // Anything else (an embedded copy with no vault path) stays put rather than blanking the preview.
  }, true);
}
