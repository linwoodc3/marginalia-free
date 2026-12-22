import { PROVIDER_WATERMARK_ART } from './providerWatermarkArt';
import type { WatermarkStyle } from './providerWatermark';
import { catalogEntry, lettermarkSvg } from './providerCatalog';
import { t } from '../i18n/t';
/**
 * Marginalia's selected m and margin stroke. The stroke follows Obsidian's
 * accent color in the ribbon, tabs and new-chat watermark.
 */

export const MARGINALIA_ICON = 'marginalia-m';

/** Marginalia Sans, bundled in styles.css as a variable font, so bold works offline. */
const M_FONT = "marginalia-sans, system-ui, 'Segoe UI', Helvetica, Arial, sans-serif";

const MARK_PATH = 'M5 81V47C5 29 15 18 28 18C39 18 46 23 50 32C55 23 62 18 72 18C84 18 88 29 88 47V81H72V47C72 39 69 34 63 34C56 34 52 40 52 49V81H37V47C37 39 34 34 28 34C21 34 19 40 19 49V81Z';

/** Body for Obsidian's addIcon (100 × 100); currentColor supports light and dark themes. */
export const MARGINALIA_ICON_SVG =
  `<g transform="translate(7.5 8) scale(.85)"><path d="${MARK_PATH}" style="fill: currentColor; stroke: none"/>` +
  '<rect x="91" y="19" width="9" height="62" rx="4.5" style="fill: var(--interactive-accent, #e0573f); stroke: none"/></g>';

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

/** Bundled, offline watermark. Ink follows the theme; the margin stroke follows its accent. */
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
  const group = svg.createSvg('g', { attr: { transform: 'translate(7.5 8) scale(.85)' } });
  group.createSvg('path', { attr: { d: MARK_PATH, fill: 'currentColor' } });
  group.createSvg('rect', { cls: 'marginalia-brand-mark-accent', attr: { x: 91, y: 19, width: 9, height: 62, rx: 4.5 } });
  return wrap;
}
