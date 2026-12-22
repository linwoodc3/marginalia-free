/**
 * The style picker's previews: the SAME sample content (one headline, four
 * bars with one finding, a source line) drawn in each design, so choices are
 * compared on identical content. Pure data; the UI turns it into SVG and the
 * tests check that only the look changes.
 */
import { previewSampleCopy } from './createPreviewCopy';
import type { Language } from './language';
import { EDITORIAL_LABELS, resolveDesign, type CustomDesign, type EditorialChoice } from './editorialDesign';
import { VISUAL_STYLE_SPECS } from './visualStyles';

import { t as i18nT } from '../i18n/t';
export const PREVIEW_SAMPLE = {
  headline: 'North drove the rise in claims',
  bars: [{ label: 'North', value: 42 }, { label: 'East', value: 28 }, { label: 'South', value: 24 }, { label: 'West', value: 19 }],
  focus: 'North',
  source: 'Source: weekly claims register',
};

export interface PreviewShape { tag: 'rect' | 'text' | 'line'; attrs: Record<string, string | number>; text?: string }

/** A 240x150 preview of the sample in one design. Choose for me shows the analytical default it starts from, labelled. */
export function designPreview(choice: EditorialChoice, custom?: CustomDesign, language: Language = 'en'): { background: string; shapes: PreviewShape[]; label: string } {
  const design = resolveDesign([{ from: 'artifact', profile: choice === 'choose-for-me' ? 'economist-inspired' : choice, overrides: choice === 'custom' ? custom : undefined }], { target: 'html' });
  const t = design.tokens;
  const s = VISUAL_STYLE_SPECS[design.style];
  const serif = t.font === 'serif' || s.headFont.startsWith('Georgia');
  const head = serif ? i18nT('Georgia, serif') : i18nT('Helvetica, Arial, sans-serif');
  const body = t.font === 'serif' ? i18nT('Georgia, serif') : i18nT('Helvetica, Arial, sans-serif');
  const [headline, north, east, south, west, source] = previewSampleCopy(language);
  const bars = PREVIEW_SAMPLE.bars.map((bar, index) => ({ ...bar, label: [north, east, south, west][index] }));
  const shapes: PreviewShape[] = [];
  const nyt = design.style === 'nyt';
  // The style's mark above the headline: a short accent bar, or a hairline rule.
  if (design.style === 'economist' || design.style === 'reuters') shapes.push({ tag: 'rect', attrs: { x: 14, y: 12, width: design.style === 'economist' ? 22 : 16, height: design.style === 'economist' ? 5 : 3, fill: t.accent } });
  else shapes.push({ tag: 'line', attrs: { x1: 14, y1: 14, x2: 226, y2: 14, stroke: t.ink, 'stroke-width': 1 } });
  shapes.push({ tag: 'text', attrs: { x: 14, y: 34, 'font-family': head, 'font-size': 13, 'font-weight': 700, fill: t.ink }, text: headline });
  const max = Math.max(...bars.map((b) => b.value));
  bars.forEach((b, i) => {
    const y = 48 + i * 19;
    const focus = i === 0;
    shapes.push({ tag: 'text', attrs: { x: 14, y: y + 10, 'font-family': body, 'font-size': 10, fill: t.muted }, text: b.label });
    const w = (b.value / max) * 140;
    shapes.push({ tag: 'rect', attrs: { x: 58, y: y + 1, width: w, height: 12, fill: focus ? t.accent : t.context, ...(focus && nyt ? { stroke: t.ink, 'stroke-width': 0.75 } : {}) } });
    shapes.push({ tag: 'text', attrs: { x: 62 + w, y: y + 10, 'font-family': body, 'font-size': 10, 'font-weight': focus ? 700 : 400, fill: focus ? t.accentText : t.muted }, text: String(b.value) });
  });
  shapes.push({ tag: 'text', attrs: { x: 14, y: 140, 'font-family': body, 'font-size': 9, fill: t.muted }, text: source });
  return { background: t.ground, shapes, label: EDITORIAL_LABELS[choice] };
}
