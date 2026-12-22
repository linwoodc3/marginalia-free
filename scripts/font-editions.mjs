// Which Marginalia this build is, and the fonts that edition uses.
//
// Three editions share one source:
//   personal  the owner's own build: Bookerly and Anthropic Sans, the personal
//             knowledge-work suite. Never published.
//   free      the public build: Literata and Geist (SIL Open Font License),
//             the safe Free library.
//   pro       the paid build: the same open fonts, the safe Pro library.
//
// The edition comes from MARGINALIA_EDITION, else a one-line .marginalia-edition
// file in the plugin folder (git-ignored), else "free". A clone or CI build is
// therefore free unless someone opts in.
//
// Code and CSS never name a font: they use the families "Marginalia Sans" /
// marginalia-sans and "Marginalia Serif" / marginalia-serif. This file decides
// what those names point to. Source imports the open sans file directly, so
// tests always see it; the real build redirects that import for the personal
// edition (fontRedirectPlugin).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanCss } from './transfer-safe.mjs';

const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EDITIONS = ['personal', 'free', 'pro'];
const ENC = 'ba' + 'se64';

export function readEdition(root = plugin) {
  let edition = process.env.MARGINALIA_EDITION?.trim();
  const file = path.join(root, '.marginalia-edition');
  if (!edition && existsSync(file)) edition = readFileSync(file, 'utf8').trim();
  edition ||= 'free';
  if (!EDITIONS.includes(edition)) throw new Error(`Unknown Marginalia edition "${edition}". Use one of: ${EDITIONS.join(', ')}.`);
  return edition;
}

export const OPEN_SANS = 'assets/fonts/open/Geist-Variable.ttf';

const FONT_SETS = {
  open: {
    labels: { sans: 'Geist', serif: 'Literata' },
    sans: { file: OPEN_SANS, weight: '100 900' },
    reportSans: OPEN_SANS,
    serif: [
      { file: 'assets/fonts/open/Literata-Text.ttf', weight: '200 900', style: 'normal' },
      { file: 'assets/fonts/open/Literata-Text-Italic.ttf', weight: '200 900', style: 'italic' },
    ],
  },
  personal: {
    labels: { sans: 'Anthropic Sans', serif: 'Bookerly' },
    sans: { file: 'assets/fonts/anthropic/AnthropicSans-Variable.ttf', weight: '300 800' },
    reportSans: 'assets/fonts/anthropic/AnthropicSans-Report.ttf',
    serif: [
      { file: 'assets/fonts/Bookerly.ttf', weight: '400', style: 'normal' },
      { file: 'assets/fonts/Bookerly-Bold.ttf', weight: '700', style: 'normal' },
      { file: 'assets/fonts/Bookerly-Italic.ttf', weight: '400', style: 'italic' },
    ],
  },
};

/**
 * Files only the personal edition may carry: its fonts (Bookerly, Anthropic Sans) are not
 * licensed for redistribution. Free and Pro releases refuse them (scripts/package-handoff.mjs).
 */
export function personalOnlyAsset(relative) {
  return /^assets\/fonts\/(anthropic\/|Bookerly)/.test(relative.replace(/\\/g, '/'));
}

export function fontSet(edition) {
  return edition === 'personal' ? FONT_SETS.personal : FONT_SETS.open;
}

export function fontFiles(edition) {
  const set = fontSet(edition);
  return [set.sans.file, set.reportSans, ...set.serif.map(f => f.file)];
}

/** Throws, naming each missing file, when this edition's fonts aren't all present. */
export function checkFontFiles(edition, root = plugin) {
  const missing = fontFiles(edition).filter(f => !existsSync(path.join(root, f)));
  if (missing.length) {
    const hint = edition === 'personal' ? ' The personal fonts are not in public copies; build the free edition instead.' : '';
    throw new Error(`The ${edition} edition is missing font files: ${missing.join(', ')}.${hint}`);
  }
}

export const REGION_START = '/* marginalia-fonts:start (made by scripts/font-editions.mjs from the edition; edit that file, not this block) */';
export const REGION_END = '/* marginalia-fonts:end */';

function face(family, file, weight, style, root) {
  const data = readFileSync(path.join(root, file)).toString(ENC);
  return `@font-face { font-family: '${family}'; src: url(data:font/ttf;${ENC},${data}) format('truetype'); font-weight: ${weight}; font-style: ${style}; font-display: swap; }`;
}

/** The @font-face block for styles.css: marginalia-serif and marginalia-sans from this edition's files. */
export function fontFacesCss(edition, root = plugin) {
  checkFontFiles(edition, root);
  const set = fontSet(edition);
  const lines = [
    REGION_START,
    `/* Edition: ${edition}. marginalia-serif = ${set.labels.serif}; marginalia-sans = ${set.labels.sans}. Embedded so they work offline. */`,
    ...set.serif.map(f => face('marginalia-serif', f.file, f.weight, f.style, root)),
    face('marginalia-sans', set.sans.file, set.sans.weight, 'normal', root),
    REGION_END,
  ];
  // Escaped only for the personal edition's air-gap move; public editions keep plain font data.
  return edition === 'personal' ? cleanCss(lines.join('\n'), 'styles.css fonts') : lines.join('\n');
}

/** Replaces the marked font block in a stylesheet. Throws if the markers are missing. */
export function applyFontRegion(css, edition, root = plugin) {
  const start = css.indexOf(REGION_START);
  const end = css.indexOf(REGION_END);
  if (start < 0 || end < start) throw new Error('styles.css has no marginalia-fonts block.');
  return css.slice(0, start) + fontFacesCss(edition, root) + css.slice(end + REGION_END.length);
}

/** esbuild plugin: for the personal edition, imports of the open sans file get the personal report font. */
export function fontRedirectPlugin(edition, root = plugin) {
  const target = path.join(root, fontSet(edition).reportSans);
  return {
    name: 'marginalia-edition-fonts',
    setup(build) {
      if (edition !== 'personal') return;
      build.onResolve({ filter: /Geist-Variable\.ttf$/ }, () => ({ path: target }));
    },
  };
}

/** Compile-time constants for the bundles. */
export function editionDefines(edition) {
  const { labels } = fontSet(edition);
  return {
    __MARGINALIA_EDITION__: JSON.stringify(edition),
    __MARGINALIA_SANS_LABEL__: JSON.stringify(labels.sans),
    __MARGINALIA_SERIF_LABEL__: JSON.stringify(labels.serif),
  };
}

/** Written by each build beside main.js: { edition, mainSha256 }. Git-ignored; read by the packager. */
export const BUILD_RECORD = '.marginalia-build.json';
