/** A plain colour value (hex, rgb(), hsl()) that is safe to write into CSS. */
export function isSafeCssColor(value: string): boolean {
  return /^#[0-9a-f]{3,8}$/i.test(value) || /^(rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/+-]+\)$/i.test(value);
}

type Rgb = [number, number, number];

/** Parses #rgb, #rrggbb(aa), rgb()/rgba() and hsl()/hsla(); alpha is ignored. */
export function parseCssColor(value: string): Rgb | undefined {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(v);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16)) as Rgb;
    if (h.length === 6 || h.length === 8) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
    return undefined;
  }
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(v);
  if (!fn) return undefined;
  const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return undefined;
  if (fn[1].startsWith('rgb')) {
    const rgb = parts.slice(0, 3).map((p) => (p.endsWith('%') ? (parseFloat(p) * 255) / 100 : parseFloat(p)));
    return rgb.some((n) => !Number.isFinite(n)) ? undefined : (rgb.map((n) => Math.max(0, Math.min(255, n))) as Rgb);
  }
  const h = ((parseFloat(parts[0]) % 360) + 360) % 360;
  const s = parseFloat(parts[1]) / 100;
  const l = parseFloat(parts[2]) / 100;
  if (![h, s, l].every(Number.isFinite)) return undefined;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The accent marks what needs the reader, so it must be readable as text
 * on every surface it sits on. A pale accent in light mode (or a dark one
 * in dark mode) is moved toward black (or white) in small steps until it
 * reaches `target` against every surface; its hue is kept. Returns hex,
 * or undefined when the input can't be parsed.
 */
export function readableAccent(color: string, surfaces: string[], target = 4.5): string | undefined {
  const base = parseCssColor(color);
  const bgs = surfaces.map(parseCssColor).filter((c): c is Rgb => Boolean(c));
  if (!base || !bgs.length) return undefined;
  const meets = (c: Rgb) => bgs.every((bg) => contrastRatio(c, bg) >= target);
  if (meets(base)) return toHex(base);
  const darkSurfaces = bgs.every((bg) => luminance(bg) < 0.2);
  const toward: Rgb = darkSurfaces ? [255, 255, 255] : [0, 0, 0];
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const mixed = base.map((c, i) => c + (toward[i] - c) * t) as Rgb;
    if (meets(mixed)) return toHex(mixed);
  }
  return toHex(toward);
}
