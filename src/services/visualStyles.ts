import { t as i18nT } from '../i18n/t';
/**
 * The looks a person can choose for anything Marginalia draws: report
 * and dashboard pages, charts, movies, slides, Word and PDF files. One
 * source of truth, so a "Reuters-inspired" deck and a "Reuters-inspired"
 * chart match. The choice itself (preset, Custom, Choose for me, and who
 * asked for what) is resolved in editorialDesign.ts.
 *
 * Each style is a visual idiom only (type, colour, rules, density), built
 * from system fonts so it works offline. The presets are inspired-by
 * editorial systems, not official templates: output never carries a
 * publication's name, logo, masthead or proprietary typeface.
 *
 * Colours: `palette` holds the person's supplied reference hex values
 * exactly (ground, ink, accent, supporting). The accent is used as given for
 * marks, rules, fills and highlights. Where it is too light to read as text
 * (Reuters orange, NYT saffron), text uses `accentText`, the same hue
 * darkened until it meets WCAG AA (4.5:1), or ink. test/visualStyles.test.mjs
 * checks each pair.
 */

export const VISUAL_STYLES = ['economist', 'reuters', 'nyt', 'clean'] as const;
export type VisualStyle = (typeof VISUAL_STYLES)[number];
export const DEFAULT_VISUAL_STYLE: VisualStyle = 'economist';

export const VISUAL_STYLE_LABELS: Record<VisualStyle, string> = {
  economist: 'Economist-inspired',
  reuters: 'Reuters-inspired',
  nyt: 'NYT-inspired',
  clean: 'Clean professional',
};

export const VISUAL_STYLE_HELP: Record<VisualStyle, string> = {
  economist: 'Argument-led headlines, red accent on the one finding, direct labels, dense sans-serif.',
  reuters: 'Evidence first: plain sans-serif, orange marks, precise annotations, source and chronology always visible.',
  nyt: 'Serif headlines, black and white with sparse saffron, generous space, step-by-step reveal.',
  clean: 'Warm white, ink rule, one deep green accent, system font. Fits any organization.',
};

export function isVisualStyle(value: unknown): value is VisualStyle {
  return typeof value === 'string' && (VISUAL_STYLES as readonly string[]).includes(value);
}

/** Accepts the names people and agents actually use ("NYT", "New York Times", "Economist-inspired", "clean"). */
export function normalizeVisualStyle(value: unknown): VisualStyle | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().replace(/^the\s+/, '').replace(/[^a-z]/g, '').replace(/(inspired|style)$/, '');
  if (!v) return null;
  if (v.startsWith('economist')) return 'economist';
  if (v.startsWith('reuters')) return 'reuters';
  if (v === 'nyt' || v.startsWith('newyork') || v === 'nytimes') return 'nyt';
  if (v.startsWith('clean') || v === 'professional' || v === 'plain' || v === 'neutral') return 'clean';
  return null;
}

const SANS = '"Helvetica Neue",Helvetica,Arial,system-ui,sans-serif';
const SYSTEM = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const SERIF = 'Georgia,"Times New Roman",Times,serif';

export interface PageTokens {
  bg: string; panel: string; ink: string; inkSoft: string; muted: string; grid: string; axis: string;
  /** Accent for text and lines (meets 3:1 on the page; 4.5:1 where it carries words). */
  focus: string; focusSoft: string; context: string; context2: string; quiet: string; wash: string;
  /** The supplied accent exactly, for fills, rules and marks. Defaults to focus. */
  mark?: string;
}

/** The person's reference colours for a preset, kept exactly as supplied. */
export interface StylePalette { ground: string; ink: string; accent: string; supporting: string[] }

export interface VisualStyleSpec {
  /** Body and heading font stacks for HTML pages. */
  font: string;
  headFont: string;
  palette: StylePalette;
  light: PageTokens;
  dark: PageTokens;
  /** Extra page rules: the masthead mark and heading treatment that make the style recognisable. */
  pageCss: string;
  /** Word, PowerPoint and PDF: fonts by name (Office substitutes if missing), colours as 6-digit hex without '#'. accent is for text; mark is the exact supplied accent for rules and fills. */
  office: { headFont: string; bodyFont: string; ink: string; muted: string; accent: string; mark: string; background: string; rule: string };
  /** Movie theme (see src/movie/spec.ts MovieTheme). accent is the exact mark colour; accentText is for words in the accent. */
  movie: { background: string; surface: string; text: string; muted: string; accent: string; accentText: string; context: string; font: 'sans' | 'serif' };
}

const DARK_BASE = {
  bg: '#16181B', panel: '#1D2024', ink: '#E8E6E1', inkSoft: '#C3CCD1', muted: '#A6A6A6', grid: '#2F3237', axis: '#C9C9C9',
  context: '#7F8F98', context2: '#5E6B73', quiet: '#3A4046', wash: '#262D31',
};

export const VISUAL_STYLE_SPECS: Record<VisualStyle, VisualStyleSpec> = {
  economist: {
    font: `"Marginalia Sans",${SANS}`,
    headFont: `"Marginalia Sans",${SANS}`,
    palette: { ground: '#FFFFFF', ink: '#0D0D0D', accent: '#E3120B', supporting: ['#141F52', '#2E45B8', '#169C7F', '#F9C31F', '#D9D9D9'] },
    light: {
      bg: '#FFFFFF', panel: '#F2F2F2', ink: '#0D0D0D', inkSoft: '#333333', muted: '#595959', grid: '#D9D9D9', axis: '#333333',
      focus: '#E3120B', focusSoft: '#FEE7E7', context: '#7E8D96', context2: '#A9B4BA', quiet: '#CDD3D6', wash: '#EBEDFA', mark: '#E3120B',
    },
    dark: { ...DARK_BASE, focus: '#FF4B3E', focusSoft: '#3A1715' },
    pageCss: '',
    office: { headFont: 'Arial', bodyFont: 'Arial', ink: '0D0D0D', muted: '595959', accent: 'E3120B', mark: 'E3120B', background: 'FFFFFF', rule: 'E3120B' },
    movie: { background: '#FFFFFF', surface: '#F2F2F2', text: '#0D0D0D', muted: '#595959', accent: '#E3120B', accentText: '#E3120B', context: '#DCDCDC', font: 'sans' },
  },
  reuters: {
    font: SANS,
    headFont: SANS,
    palette: { ground: '#F7F7F7', ink: '#212223', accent: '#FF8000', supporting: ['#CB643C', '#4E75AD', '#ADADAD', '#CCCCCC'] },
    light: {
      bg: '#F7F7F7', panel: '#FFFFFF', ink: '#212223', inkSoft: '#444444', muted: '#555555', grid: '#CCCCCC', axis: '#444444',
      focus: '#B84700', focusSoft: '#FFEBDD', context: '#7A7A7A', context2: '#ADADAD', quiet: '#CCCCCC', wash: '#E9E9E9', mark: '#FF8000',
    },
    dark: { ...DARK_BASE, bg: '#141414', panel: '#1E1E1E', focus: '#FF8000', focusSoft: '#3A2010' },
    pageCss: '.bar{width:28px;height:3px}h1{font-weight:600;letter-spacing:0}h2{font-weight:600}',
    office: { headFont: 'Arial', bodyFont: 'Arial', ink: '212223', muted: '555555', accent: 'B84700', mark: 'FF8000', background: 'FFFFFF', rule: 'FF8000' },
    movie: { background: '#F7F7F7', surface: '#FFFFFF', text: '#212223', muted: '#555555', accent: '#FF8000', accentText: '#B84700', context: '#DADADA', font: 'sans' },
  },
  nyt: {
    font: SERIF,
    headFont: SERIF,
    // Black and white foundation; the user-supplied saffron is sparse emphasis, never a text colour on white.
    palette: { ground: '#FFFFFF', ink: '#000000', accent: '#F6CB2F', supporting: ['#333333', '#B3B3B3', '#D9D9D9'] },
    light: {
      bg: '#FFFFFF', panel: '#FAFAF8', ink: '#000000', inkSoft: '#333333', muted: '#595959', grid: '#D9D9D9', axis: '#000000',
      focus: '#000000', focusSoft: '#FDF3CF', context: '#8C8C8C', context2: '#B3B3B3', quiet: '#D9D9D9', wash: '#F2F2F0', mark: '#F6CB2F',
    },
    dark: { ...DARK_BASE, bg: '#121212', panel: '#1B1B1B', ink: '#ECECEC', focus: '#F6CB2F', focusSoft: '#3A3212' },
    pageCss: '.bar{display:none}.masthead{border-top:1px solid var(--ink);padding-top:14px}h1{font-weight:700;font-size:36px;letter-spacing:-.005em}h2{font-weight:700}.stat .num{font-family:var(--head-font)}',
    office: { headFont: 'Georgia', bodyFont: 'Georgia', ink: '000000', muted: '595959', accent: '000000', mark: 'F6CB2F', background: 'FFFFFF', rule: '000000' },
    movie: { background: '#FFFFFF', surface: '#F5F5F3', text: '#000000', muted: '#595959', accent: '#F6CB2F', accentText: '#000000', context: '#DCDCDC', font: 'serif' },
  },
  clean: {
    font: SYSTEM,
    headFont: SYSTEM,
    palette: { ground: '#FBFAF7', ink: '#1B1D1F', accent: '#0B6E4F', supporting: ['#8A8E92', '#B8BBBE', '#D8D8D4'] },
    // Deliberately not blue and not boxed: an ink rule, one deep green
    // accent, hairlines. See NO_GENERIC_AI_LOOK.
    light: {
      bg: '#FBFAF7', panel: '#FFFFFF', ink: '#1B1D1F', inkSoft: '#3C4043', muted: '#5B5F63', grid: '#E4E2DD', axis: '#3C4043',
      focus: '#0B6E4F', focusSoft: '#E2F1EA', context: '#8A8E92', context2: '#B8BBBE', quiet: '#D8D8D4', wash: '#F0EFEB',
    },
    dark: { ...DARK_BASE, focus: '#5CC79D', focusSoft: '#12302A' },
    pageCss: '.bar{display:none}.masthead{border-top:1px solid var(--ink);padding-top:14px}h1{font-weight:650;letter-spacing:-.01em}h2{font-weight:600}',
    office: { headFont: 'Calibri', bodyFont: 'Calibri', ink: '1B1D1F', muted: '5B5F63', accent: '0B6E4F', mark: '0B6E4F', background: 'FFFFFF', rule: '1B1D1F' },
    movie: { background: '#FBFAF7', surface: '#FFFFFF', text: '#1B1D1F', muted: '#5B5F63', accent: '#0B6E4F', accentText: '#0B6E4F', context: '#DDDEDF', font: 'sans' },
  },
};

export function tokenCss(t: PageTokens): string {
  return `--bg:${t.bg};--panel:${t.panel};--ink:${t.ink};--ink-soft:${t.inkSoft};--muted:${t.muted};--grid:${t.grid};--axis:${t.axis};` +
    `--focus:${t.focus};--focus-soft:${t.focusSoft};--context:${t.context};--context-2:${t.context2};--quiet:${t.quiet};--wash:${t.wash};--mark:${t.mark ?? t.focus}`;
}

/**
 * CSS appended after the base page CSS. With no style chosen it returns only
 * the heading-font hook, so existing pages are unchanged; a chosen style
 * (the default one included) carries its full tokens.
 */
export function visualStylePageCss(style?: VisualStyle, tokens?: { light: PageTokens; dark: PageTokens }): string {
  const s = VISUAL_STYLE_SPECS[style ?? DEFAULT_VISUAL_STYLE];
  const fonts = `:root{--font:${s.font};--head-font:${s.headFont}}h1,h2,h3,.stat .num{font-family:var(--head-font)}`;
  if (!style && !tokens) return fonts;
  const t = tokens ?? s;
  return `${fonts}:root{${tokenCss(t.light)}}:root[data-theme="dark"]{${tokenCss(t.dark)}}${s.pageCss}`;
}

/**
 * Storytelling with Data, as rules every Marginalia output follows (pages,
 * charts, decks, documents, movies). The renderers enforce what they can
 * (grey context, one accent, direct labels, matching annotation colour,
 * contrast edges); the tools warn on the rest (no focus, topic titles).
 */
export const SWD_RULES = 'Storytelling with Data, every time: (1) The title states the conclusion in plain words ("Exports take half as long"), never a topic ("Export times"). (2) Grey for context; the accent only on the one thing the viewer must see, and the words about it in the same colour. (3) Label data directly beside it; no legends, no keys to decode. (4) Remove clutter: no gridlines, borders, 3D, shadows or decoration that carry no information; whitespace instead of boxes. (5) Maximum purposeful contrast: dark ink on a plain ground, the accent kept for meaning. (6) Annotate the point: say what to notice right at it. (7) One idea per view; respect the person\'s time: the first second should tell them what it means.';

/** The sentence agents get: which parameter carries the style in each tool. */
export function visualStyleInstruction(style: VisualStyle): string {
  return `Visual style: ${VISUAL_STYLE_LABELS[style]} (${VISUAL_STYLE_HELP[style]}) Apply it with style:"${style}": in marginalia_make_report's spec, in marginalia_make_movie's design ({"profile":"${style}"}), and in the doc-tools args for docx-write, docx-write-rich, pptx-write and pdf-write. Excel files can't carry it: the workbook writer doesn't style cells. The style is an inspired-by visual idiom only: never put a publication's name, logo or masthead in the output. ${SWD_RULES} ${NO_GENERIC_AI_LOOK}`;
}

/**
 * The look people recognise as "an AI made this page", which every
 * Marginalia page, chart, deck and movie avoids. Given to agents wherever
 * they write HTML or choose colours; test/visualStyles.test.mjs scans the
 * rendered pages for the CSS half of it.
 */
export const NO_GENERIC_AI_LOOK = 'Never use the generic AI-made page look: no coloured or gradient header bar across the top, no blue/indigo/purple gradients, no rounded cards with drop shadows as the main layout, no emoji or icon bullets, no pill badges, no centred hero banner, no Inter or Poppins, no glassmorphism, no "Key insights" boxes. Use the chosen style instead: a left-aligned headline that states the finding, hairline rules, ink on a plain page, and the accent only on the one thing that needs the reader.';
