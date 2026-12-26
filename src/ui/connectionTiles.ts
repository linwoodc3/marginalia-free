import { BRAND_LOGOS, type BrandLogo } from './brandLogos';

/**
 * Default tiles for connections without a logo: a colored, lit tile with a
 * detailed white glyph for the kind of service, or a monogram when the kind
 * is unknown. Pure strings, no network, so they work offline and in tests.
 */

export type TileKind =
  | 'mail' | 'calendar' | 'chat' | 'database' | 'files' | 'docs' | 'git'
  | 'web' | 'search' | 'terminal' | 'api' | 'tasks' | 'sheet' | 'design' | 'monogram';

/** Two stops per kind: lighter top, deeper bottom. Chosen to hold white text at 4.5:1 or better. */
const PALETTE: Record<TileKind, [string, string]> = {
  mail: ['#3b82d6', '#1f5fae'],
  calendar: ['#e0574a', '#b8382d'],
  chat: ['#8a63d2', '#6342a8'],
  database: ['#1f9488', '#136b62'],
  files: ['#d9962b', '#a86c12'],
  docs: ['#4a7fc1', '#2f5d99'],
  git: ['#e06a35', '#b44a1b'],
  web: ['#2f8fc9', '#1c6a9b'],
  search: ['#3d7fd9', '#2459a8'],
  terminal: ['#3c4654', '#1f262f'],
  api: ['#5a67d8', '#3c47a8'],
  tasks: ['#2f9e5b', '#1d7442'],
  sheet: ['#2e9a52', '#1c7036'],
  design: ['#c2508f', '#963468'],
  monogram: ['#6b7280', '#4b5260'],
};

/** Glyphs drawn on a 32-unit tile, white strokes and fills. */
const GLYPHS: Record<Exclude<TileKind, 'monogram'>, string> = {
  mail: `<rect x="7" y="10" width="18" height="13" rx="2.2" fill="#fff" fill-opacity=".18" stroke="#fff" stroke-width="1.6"/>
<path d="M7.8 11.2 16 17.4l8.2-6.2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
<path d="m7.8 22 6-5.2M24.2 22l-6-5.2" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/>`,
  calendar: `<rect x="7.5" y="9" width="17" height="15.5" rx="2.4" fill="#fff"/>
<path d="M7.5 11.4a2.4 2.4 0 0 1 2.4-2.4h12.2a2.4 2.4 0 0 1 2.4 2.4V14h-17z" fill="#fff" fill-opacity=".55"/>
<path d="M12 7.2v3.6M20 7.2v3.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
<g fill="currentColor"><rect x="10.4" y="16.2" width="2.4" height="2.2" rx=".5"/><rect x="14.8" y="16.2" width="2.4" height="2.2" rx=".5"/><rect x="19.2" y="16.2" width="2.4" height="2.2" rx=".5"/><rect x="10.4" y="20" width="2.4" height="2.2" rx=".5"/><rect x="14.8" y="20" width="2.4" height="2.2" rx=".5" opacity=".45"/></g>`,
  chat: `<path d="M8 10.5A2.5 2.5 0 0 1 10.5 8h9A2.5 2.5 0 0 1 22 10.5v5a2.5 2.5 0 0 1-2.5 2.5H13l-3.6 3v-3A2.5 2.5 0 0 1 8 15.5z" fill="#fff" fill-opacity=".9"/>
<path d="M24 13.5v6a2.4 2.4 0 0 1-2.4 2.4V25l-3.4-3h-4.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" stroke-opacity=".75"/>
<g fill="currentColor"><circle cx="12" cy="13" r="1.1"/><circle cx="15" cy="13" r="1.1"/><circle cx="18" cy="13" r="1.1"/></g>`,
  database: `<ellipse cx="16" cy="9.6" rx="7.5" ry="2.8" fill="#fff"/>
<path d="M8.5 9.6v12.6c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V9.6" fill="#fff" fill-opacity=".2" stroke="#fff" stroke-width="1.6"/>
<path d="M8.5 13.8c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8M8.5 18c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8" fill="none" stroke="#fff" stroke-width="1.6"/>`,
  files: `<path d="M7 11a2 2 0 0 1 2-2h4.2l2 2.2H23a2 2 0 0 1 2 2V22a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="#fff" fill-opacity=".35" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>
<rect x="11" y="12.6" width="10.5" height="8" rx="1" fill="#fff"/>
<path d="M7 14.4h18V22a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="#fff" fill-opacity=".85"/>`,
  docs: `<path d="M10 7.5h8.2l4.8 4.8V23a1.8 1.8 0 0 1-1.8 1.8H10A1.8 1.8 0 0 1 8.2 23V9.3A1.8 1.8 0 0 1 10 7.5z" fill="#fff"/>
<path d="M18.2 7.5v3.8a1 1 0 0 0 1 1H23" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.2"/>
<path d="M11.4 15.4h8.2M11.4 18.4h8.2M11.4 21.4h5.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`,
  git: `<path d="M12 9.5v13M12 16c0-3 8-1.5 8-5.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
<circle cx="12" cy="9" r="2.4" fill="#fff"/><circle cx="12" cy="23" r="2.4" fill="#fff"/><circle cx="20" cy="9.8" r="2.4" fill="#fff" fill-opacity=".85"/>`,
  web: `<circle cx="16" cy="16" r="8.4" fill="#fff" fill-opacity=".18" stroke="#fff" stroke-width="1.6"/>
<path d="M7.6 16h16.8M16 7.6c2.6 2.6 3.6 5.5 3.6 8.4s-1 5.8-3.6 8.4M16 7.6c-2.6 2.6-3.6 5.5-3.6 8.4s1 5.8 3.6 8.4" fill="none" stroke="#fff" stroke-width="1.4"/>
<path d="M9.2 11.6h13.6M9.2 20.4h13.6" stroke="#fff" stroke-opacity=".55" stroke-width="1.1"/>`,
  search: `<circle cx="14.3" cy="14.3" r="6" fill="#fff" fill-opacity=".22" stroke="#fff" stroke-width="2"/>
<path d="m18.8 18.8 5 5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
<path d="M11.6 12.6a3.4 3.4 0 0 1 2.4-1.6" stroke="#fff" stroke-opacity=".8" stroke-width="1.3" stroke-linecap="round" fill="none"/>`,
  terminal: `<rect x="6.5" y="8.5" width="19" height="15" rx="2.4" fill="#000" fill-opacity=".25" stroke="#fff" stroke-opacity=".85" stroke-width="1.4"/>
<path d="M6.5 11.4h19" stroke="#fff" stroke-opacity=".4" stroke-width="1"/>
<g fill="#fff" fill-opacity=".7"><circle cx="8.9" cy="10" r=".6"/><circle cx="10.7" cy="10" r=".6"/><circle cx="12.5" cy="10" r=".6"/></g>
<path d="m10 15 3 2.4-3 2.4" fill="none" stroke="#7ee2a8" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M15.2 20.2h5.6" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>`,
  api: `<path d="M16 10.5v4.2M16 14.7l-5.5 5.5M16 14.7l5.5 5.5" stroke="#fff" stroke-opacity=".7" stroke-width="1.6"/>
<circle cx="16" cy="9" r="2.8" fill="#fff"/><circle cx="10" cy="21.5" r="2.8" fill="#fff"/><circle cx="22" cy="21.5" r="2.8" fill="#fff"/>
<circle cx="16" cy="14.7" r="1.5" fill="#fff" fill-opacity=".85"/>`,
  tasks: `<rect x="7.5" y="7.5" width="17" height="17" rx="2.6" fill="#fff" fill-opacity=".2" stroke="#fff" stroke-width="1.5"/>
<path d="m10.4 12.4 1.6 1.6 2.8-3M10.4 19.2l1.6 1.6 2.8-3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M17 12.8h4.6M17 19.6h4.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`,
  sheet: `<rect x="7.5" y="7.5" width="17" height="17" rx="2.4" fill="#fff"/>
<path d="M7.5 12.6h17M7.5 17.6h17M13.4 7.5v17M19 7.5v17" stroke="currentColor" stroke-opacity=".45" stroke-width="1.1"/>
<rect x="7.5" y="7.5" width="17" height="5.1" rx="2.4" fill="currentColor" fill-opacity=".25"/>`,
  design: `<path d="M16 7.5 23 14l-7 10.5L9 14z" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
<circle cx="16" cy="16" r="2.2" fill="#fff"/><path d="M16 7.5v6.3" stroke="#fff" stroke-width="1.4"/>`,
};

/** Recognize the kind of service from its name and address, never from credentials. */
export function tileKindFor(name: string, url = ''): TileKind {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* local connectors have no URL */ }
  const label = `${name} ${host}`.toLowerCase().replace(/[_-]+/g, ' ');
  if (/github|gitlab|bitbucket|\bgit\b|svn|azure devops/.test(label)) return 'git';
  if (/calendar|caldav|scheduling/.test(label)) return 'calendar';
  if (/email|e mail|gmail|outlook|mailbox|\bmail\b|imap|smtp|exchange/.test(label)) return 'mail';
  if (/slack|\bteams\b|discord|messag|\bchat\b/.test(label)) return 'chat';
  if (/postgres|mysql|sqlite|database|mongo|\bsql\b|snowflake|redis|bigquery/.test(label)) return 'database';
  if (/spreadsheet|sheets|excel|airtable/.test(label)) return 'sheet';
  if (/drive|dropbox|onedrive|sharepoint|\bbox\b|filesystem|file system|storage|\bs3\b/.test(label)) return 'files';
  if (/jira|linear|asana|trello|clickup|issue|todo|task/.test(label)) return 'tasks';
  if (/notion|confluence|obsidian|notes|docs|document|wiki/.test(label)) return 'docs';
  if (/search|brave|tavily|exa\b|perplexity/.test(label)) return 'search';
  if (/browser|puppeteer|playwright|fetch|web/.test(label)) return 'web';
  if (/figma|design|canva/.test(label)) return 'design';
  if (/terminal|shell|command|repl|\bcli\b|computer use|\bcua\b/.test(label)) return 'terminal';
  if (/\bapi\b|http|webhook|rest|graphql/.test(label)) return 'api';
  return 'monogram';
}

/** Letters for a monogram: first letters of the first two words, else the first two letters. */
export function monogramFor(name: string): string {
  const words = name.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return letters.toUpperCase();
}

/** A stable hue per name, so the same connector always gets the same color. */
function monogramStops(name: string): [string, string] {
  let hash = 0;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  return [`hsl(${hue} 52% 50%)`, `hsl(${(hue + 18) % 360} 58% 36%)`];
}

let tileSeq = 0;

/** The full tile as an SVG string. `id` keeps gradient ids unique on one page. */
export function connectionTileSvg(name: string, kind: TileKind = tileKindFor(name), size = 30, id = `mtile${++tileSeq}`): string {
  const [top, bottom] = kind === 'monogram' ? monogramStops(name) : PALETTE[kind];
  const body = kind === 'monogram'
    ? `<text x="16" y="19.4" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif" font-size="${monogramFor(name).length > 1 ? 11 : 13.5}" font-weight="700" letter-spacing=".4" fill="#fff">${monogramFor(name)}</text>
<g transform="translate(25.4 25.4)"><circle r="4.4" fill="#fff" stroke="${bottom}" stroke-width="1"/><path d="M-1.3-2.3v1.4M1.3-2.3v1.4M-2.1-.9h4.2v.9a2.1 2.1 0 0 1-4.2 0zM0 1.3v1.3" fill="none" stroke="${bottom}" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/></g>`
    : GLYPHS[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" role="img" aria-hidden="true" style="color:${bottom}">
<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
<linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="${id}s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy=".6" stdDeviation=".5" flood-color="#000" flood-opacity=".22"/></filter></defs>
<rect x="1" y="1" width="30" height="30" rx="8" fill="url(#${id}g)"/>
<rect x="1" y="1" width="30" height="15" rx="8" fill="url(#${id}h)"/>
<rect x="1.5" y="1.5" width="29" height="29" rx="7.5" fill="none" stroke="#fff" stroke-opacity=".22"/>
<g filter="url(#${id}s)">${body}</g>
</svg>`;
}

// ---------- logos ----------

function labelFor(name: string, url = ''): string {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* local connectors have no URL */ }
  return `${name} ${host}`.toLowerCase().replace(/[_.-]+/g, ' ');
}

/** The bundled brand mark for a connector, by its name or address. */
export function brandFor(name: string, url = ''): BrandLogo | undefined {
  const label = labelFor(name, url);
  return BRAND_LOGOS.find((logo) => logo.match.test(label));
}

/**
 * A logo the person added to Marginalia/Logos, matched by file name: outlook.svg
 * fits "outlook", "ms-outlook" and outlook.office.com. Longest name wins, so
 * google-drive.svg beats google.svg.
 */
export function userLogoFor(fileNames: string[], name: string, url = ''): string | undefined {
  const label = ` ${labelFor(name, url)} `;
  return fileNames
    .map((file) => ({ file, word: file.replace(/\.svg$/i, '').toLowerCase().replace(/[_.-]+/g, ' ').trim() }))
    .filter(({ word }) => word && label.includes(` ${word} `) || word && label.replace(/ /g, '').includes(word.replace(/ /g, '')))
    .sort((a, b) => b.word.length - a.word.length)[0]?.file;
}

/** Relative luminance of a #rrggbb color, 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The mark's color on a dark chip: near-white for marks too dark to see there. */
export function darkInk(hex: string): string {
  return luminance(hex) < 0.08 ? '#f2f2f2' : `#${hex}`;
}

/**
 * A brand mark on a chip the size of a tile. Colors come from CSS variables,
 * so the chip follows Obsidian's light and dark themes (see styles.css,
 * .marginalia-brand-chip): white chip and brand color in light, a dark chip
 * and a readable brand color in dark.
 */
export function brandChipSvg(logo: BrandLogo, size = 30): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" class="marginalia-brand-chip" viewBox="0 0 32 32" width="${size}" height="${size}" role="img" aria-hidden="true" style="--brand-light:#${logo.hex};--brand-dark:${darkInk(logo.hex)}">
<rect class="marginalia-brand-chip-bg" x="1" y="1" width="30" height="30" rx="8"/>
<g transform="translate(7 7) scale(.75)"><path class="marginalia-brand-chip-mark" d="${logo.path}"/></g>
</svg>`;
}
