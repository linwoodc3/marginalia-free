import { PROVIDER_WATERMARK_ART } from './providerWatermarkArt';
import type { WatermarkStyle } from './providerWatermark';
import { catalogEntry, lettermarkSvg } from './providerCatalog';
import { t } from '../i18n/t';
/**
 * Marginalia's mark: a plain lowercase m, set in Geist ExtraBold. It takes the
 * theme's text color in the ribbon, tabs and new-chat watermark.
 */

export const MARGINALIA_ICON = 'marginalia-m';

/** Marginalia Sans, bundled in styles.css as a variable font, so bold works offline. */
const M_FONT = "marginalia-sans, system-ui, 'Segoe UI', Helvetica, Arial, sans-serif";

const MARK_PATH = 'M16.23 74V27.73H29.52L29.99 38.71L28.82 38.09Q29.73 34.44 31.66 31.9Q33.6 29.37 36.33 28.03Q39.07 26.7 42.3 26.7Q48.03 26.7 51.53 30.07Q55.03 33.44 56.05 39.08L54.39 39.2Q55.22 35.11 57.17 32.33Q59.12 29.56 61.95 28.13Q64.77 26.7 68.21 26.7Q72.9 26.7 76.39 28.69Q79.88 30.67 81.85 34.58Q83.81 38.48 83.81 44.26V74H69.01V48.49Q69.01 43.33 67.6 40.78Q66.19 38.22 62.91 38.22Q60.83 38.22 59.43 39.43Q58.02 40.63 57.28 42.96Q56.54 45.29 56.54 48.6V74H43.4V48.6Q43.4 43.45 42.08 40.84Q40.75 38.22 37.4 38.22Q35.32 38.22 33.92 39.43Q32.52 40.63 31.77 42.97Q31.02 45.31 31.02 48.6V74Z';

/** Body for Obsidian's addIcon (100 × 100); currentColor supports light and dark themes. */
export const MARGINALIA_ICON_SVG = `<path d="${MARK_PATH}" style="fill: currentColor; stroke: none"/>`;

/** The provider's mark (bundled art, or a plain lettermark) with its wordmark underneath, as one SVG. */
export function providerLockupSvg(style: string): string | null {
  const entry = catalogEntry(style);
  if (!entry) return null;
  const art = entry.art ? (PROVIDER_WATERMARK_ART as Record<string, string>)[entry.art] : undefined;
  const mark = art ?? (entry.letters ? lettermarkSvg(entry.letters) : undefined);
  if (!mark) return null;
  // The mark sits in an 80 x 80 box; the name is set in Marginalia Sans below it (not the provider's lettering).
  const nested = mark.replace(/^<svg\b/, '<svg x="10" y="0" width="80" height="80"');
  const name = entry.id === 'local' ? t('Local') : entry.name;
  const size = Math.min(15, 150 / Math.max(name.length, 1));
  const text = name.replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 108">${nested}<text x="50" y="102" text-anchor="middle" font-size="${size.toFixed(1)}" font-weight="700" fill="currentColor" style="font-family: ${M_FONT.replace(/"/g, '&quot;')}">${text}</text></svg>`;
}

/** Bundled, offline watermark. Ink follows the theme. */
export function renderBrandMark(parent: HTMLElement, style: WatermarkStyle = 'marginalia'): HTMLElement {
  parent.querySelector('.marginalia-chat-empty-watermark')?.remove();
  const wrap = parent.createDiv({ cls: 'marginalia-chat-empty-watermark', attr: { 'aria-hidden': 'true' } });
  const lockup = style === 'marginalia' || style === 'hidden' ? null : providerLockupSvg(style);
  wrap.dataset.watermark = lockup ? style : style === 'hidden' ? 'hidden' : 'marginalia';
  if (style === 'hidden') { wrap.hidden = true; return wrap; }
  if (lockup) {
    const document = new DOMParser().parseFromString(lockup, 'image/svg+xml');
    const svg = document.documentElement;
    // Scope SVG reference ids to this pane so simultaneous chats cannot collide.
    const suffix = Math.random().toString(36).slice(2);
    svg.querySelectorAll('[id]').forEach(el => {
      const id = el.id; const next = `${id}-${suffix}`; el.id = next;
      svg.querySelectorAll('[clip-path], [filter], [mask], [fill]').forEach(target => {
        for (const attr of ['clip-path', 'filter', 'mask', 'fill']) if (target.getAttribute(attr) === `url(#${id})`) target.setAttribute(attr, `url(#${next})`);
      });
    });
    wrap.appendChild(parent.ownerDocument.importNode(svg, true));
    return wrap;
  }
  const svg = wrap.createSvg('svg', { attr: { viewBox: '0 0 100 100' } });
  svg.createSvg('path', { attr: { d: MARK_PATH, fill: 'currentColor' } });
  return wrap;
}
