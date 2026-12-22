import { readableAccent } from '../agent/viz/cssColor';
import { DARK_SURFACES, FONT_FACE, LIGHT_SURFACES } from '../agent/viz/viz';

/**
 * Knowledge-work suite templates (good-morning, review-overview, the
 * Author Workbench...) carry their own Georgia serif and fixed red. Opened
 * inside Marginalia they take the house look instead: the report font, the
 * report surfaces in light and dark, and the user's accent adjusted for
 * contrast. Only colour and font variables are overridden, so each
 * template's structure and behaviour are untouched; the files on disk (and
 * what other hosts see) don't change.
 */

const HOUSE_FONT = '"Marginalia Sans","Helvetica Neue",Helvetica,Arial,system-ui,sans-serif';

/** Follows Obsidian's theme (the parent window), not just the system setting. */
/** The theme-sync script's text, for the preview's list of Marginalia's own scripts. */
export function themeSyncScript(): string { return THEME_SYNC.slice('<script>'.length, -'</script>'.length); }
const THEME_SYNC = `<script>(function(){try{var b=window.parent&&window.parent!==window&&window.parent.document.body;if(b){document.documentElement.setAttribute('data-theme',b.classList.contains('theme-dark')?'dark':'light')}}catch(e){}})();</script>`;

export function isSuiteTemplatePath(filePath: string | undefined): boolean {
  return Boolean(filePath && /[\\/]templates[\\/][^\\/]+\.html?$/i.test(filePath));
}

/**
 * Returns the template with the house theme appended, or null when the
 * page isn't one of the suite's templates (recognised by its variables).
 */
export function themeSuiteTemplate(html: string, accent?: string): string | null {
  const base = accent ?? '#E3120B';
  const light = readableAccent(base, LIGHT_SURFACES) ?? '#E3120B';
  const dark = readableAccent(base, DARK_SURFACES) ?? '#FF4B3E';
  let css: string;
  if (/--accent:/.test(html) && /--serif:/.test(html)) {
    // The Author Workbench: its own light/dark variables; swap accent and fonts.
    const vars = (c: string, pct: number) => `--accent:${c};--accent-2:${c};--accent-soft:color-mix(in srgb,${c} ${pct}%,var(--bg))`;
    css =
      `:root{${vars(light, 14)};--serif:${HOUSE_FONT};--sans:${HOUSE_FONT}}` +
      `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${vars(dark, 22)}}}` +
      `:root[data-theme="dark"]{${vars(dark, 22)}}`;
  } else if (/--focus:/.test(html) && /--paper:/.test(html)) {
    css =
      `:root{--bg:#F5F4EF;--paper:#FFFFFF;--ink:#222222;--muted:#5F5F5F;--hair:#E2E0DA;--quiet:#E6EBEE;--focus:${light}}` +
      `:root[data-theme="dark"]{--bg:#16181B;--paper:#1D2024;--ink:#E8E6E1;--muted:#A6A6A6;--hair:#2F3237;--quiet:#262D31;--focus:${dark}}` +
      `body,body :not(code):not(pre):not(kbd):not(samp){font-family:${HOUSE_FONT}!important}`;
  } else {
    return null;
  }
  const injection = `<style id="marginalia-house-theme">${FONT_FACE}${css}</style>${THEME_SYNC}`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${injection}</body>`) : `${html}${injection}`;
}
