/**
 * Makes an HTML page one self-contained file: any d3 it loads from a
 * sibling file (vendor/d3.v7.min.js, the .js.txt copy) or a CDN is replaced
 * by Marginalia's embedded d3 (assets/vendor/d3.v7.min.js.txt, the one
 * canonical copy), and anything else still reaching outside the file is
 * listed so it can be fixed rather than shipped. Pure: the d3 source is
 * passed in, so callers that already embed it don't carry a second copy.
 *
 * Every page Marginalia or its agents hand to a person should pass through
 * this: a page that needs a vendor/ folder beside it breaks the moment it is
 * emailed or moved, and a CDN script fails on an air-gapped network.
 */

const D3_SCRIPT = /<script\b[^>]*\bsrc\s*=\s*["']([^"']*\bd3(?:\.v\d+)?(?:\.min)?\.js(?:\.txt)?(?:\?[^"']*)?|https?:\/\/[^"']*\/d3(?:@[\d.]+)?(?:\/dist\/d3(?:\.min)?\.js)?(?:\?[^"']*)?)["'][^>]*>\s*<\/script>/gi;

export interface StandaloneResult {
  html: string;
  /** How many d3 script tags were replaced by the embedded copy. */
  inlinedD3: number;
  /** Scripts, styles, images or fonts that still load from outside the file. */
  external: string[];
}

export function makeStandaloneHtml(html: string, d3Source: string): StandaloneResult {
  let inlinedD3 = 0;
  const safe = d3Source.replace(/<\/script/gi, '<\\/script');
  // One inline copy is enough: later d3 tags are removed, not duplicated.
  const out = html.replace(D3_SCRIPT, () => (inlinedD3++ === 0 ? `<script data-marginalia-d3="7.9.0">${safe}</script>` : ''));
  const external: string[] = [];
  const ref = /<(script|link|img|source|iframe)\b[^>]*\b(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const m of out.matchAll(ref)) {
    const [tag, kind, url] = m;
    if (kind.toLowerCase() === 'link' && !/rel\s*=\s*["']?(stylesheet|icon|preload|modulepreload)/i.test(tag)) continue;
    if (/^(data:|blob:|#)/i.test(url)) continue;
    external.push(url);
  }
  for (const m of out.matchAll(/url\(\s*["']?((?:https?:)?\/\/[^"')]+)["']?\s*\)/gi)) external.push(m[1]);
  for (const m of out.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/gi)) external.push(m[1]);
  return { html: out, inlinedD3, external: [...new Set(external)] };
}
