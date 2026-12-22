import { t } from '../i18n/t';
/** An exported SVG cannot depend on paint servers in the preview's page or on the network. */
export function standaloneSvgStyleValue(value: string): string {
  return value.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi, (match, doubleQuoted: string | undefined, singleQuoted: string | undefined, bare: string | undefined) => {
    const target = (doubleQuoted ?? singleQuoted ?? bare ?? '').trim();
    if (target.startsWith('#')) return `url(${target})`;
    if (/^data:/i.test(target)) return match;
    throw new Error(t('The SVG uses an external image, filter or pattern. Embed it before exporting, or use Export PNG.'));
  });
}

/** Preserve rendered SVG geometry and computed styles without rasterizing it. */
export function serializeVisualSvg(source: SVGSVGElement): string {
  const view = source.ownerDocument.defaultView;
  if (!view) throw new Error(t('The SVG preview is no longer open.'));
  const bounds = source.getBoundingClientRect();
  if (!bounds.width || !bounds.height) throw new Error(t('The SVG has no visible size.'));
  const clone = source.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(Math.ceil(bounds.width)));
  clone.setAttribute('height', String(Math.ceil(bounds.height)));
  const originals = [source, ...Array.from(source.querySelectorAll('*'))];
  const copies = [clone, ...Array.from(clone.querySelectorAll('*'))];
  const properties = ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'font-size', 'font-weight', 'font-family', 'font-style', 'text-anchor', 'dominant-baseline', 'color', 'visibility', 'display', 'paint-order', 'rx', 'ry', 'text-transform', 'letter-spacing', 'word-spacing', 'text-decoration', 'transform', 'transform-origin', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end'];
  originals.forEach((original, index) => {
    const copy = copies[index] as SVGElement;
    const style = view.getComputedStyle(original);
    for (const property of properties) {
      const value = standaloneSvgStyleValue(style.getPropertyValue(property));
      if (value) copy.style.setProperty(property, value);
    }
    for (const attr of Array.from(copy.attributes)) {
      if (/^on/i.test(attr.name) || (/href$/i.test(attr.name) && /^\s*javascript:/i.test(attr.value))) copy.removeAttribute(attr.name);
    }
    if (['image', 'use', 'feImage'].includes(copy.localName)) {
      const href = copy.getAttribute('href') ?? copy.getAttribute('xlink:href') ?? '';
      if (href && !href.startsWith('data:') && !href.startsWith('#')) throw new Error(t('Embed linked artwork before exporting SVG, or use Export PNG.'));
    }
  });
  clone.querySelectorAll('script').forEach(script => script.remove());
  // Copy already embedded font bytes, without adding a network dependency.
  let fonts = '';
  for (const sheet of Array.from(source.ownerDocument.styleSheets)) {
    try { for (const rule of Array.from(sheet.cssRules)) if (rule.type === 5 && /url\(["']?data:/i.test(rule.cssText)) fonts += rule.cssText; }
    catch { /* Cross-origin styles cannot be read; computed text styles are retained above. */ }
  }
  if (fonts) { const style = source.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style'); style.textContent = fonts; clone.prepend(style); }
  return new XMLSerializer().serializeToString(clone);
}
