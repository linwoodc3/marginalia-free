import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';
import { FREE_SOURCE, PAID_SKIP } from './helpers/edition.mjs';

// The four looks (economist, reuters, nyt, clean) are shared by report and
// dashboard pages, movies and the Word/PowerPoint/PDF writers. These checks
// keep them readable, keep them off the generic AI-made look, and prove
// each output actually carries the chosen style.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-styles-'));
const entry = path.join(dir, 'entry.ts');
await writeFile(entry, [
  `export * from ${JSON.stringify(path.resolve('src/services/visualStyles.ts'))};`,
  `export { renderReportPage } from ${JSON.stringify(path.resolve('src/agent/viz/viz.ts'))};`,
  // Movies are Pro: the Free source has no movie code.
  ...(FREE_SOURCE ? [] : [`export { validateMovieSpec } from ${JSON.stringify(path.resolve('src/movie/spec.ts'))};`]),
].join('\n'));
const bundle = path.join(dir, 'styles.cjs');
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, loader: { '.txt': 'text', '.ttf': 'base64' } });
const docTools = path.resolve('.visualStyles.docTools.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' } });
const S = createRequire(import.meta.url)(bundle);

test.after(async () => {
  await rm(dir, { recursive: true, force: true });
  await rm(docTools, { force: true });
});

const luminance = (hex) => {
  const c = [0, 2, 4].map((i) => parseInt(hex.replace('#', '').slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every style keeps text readable and the accent visible in light and dark', () => {
  for (const style of S.VISUAL_STYLES) {
    const spec = S.VISUAL_STYLE_SPECS[style];
    for (const theme of ['light', 'dark']) {
      const t = spec[theme];
      for (const surface of [t.bg, t.panel]) {
        assert.ok(contrast(t.ink, surface) >= 7, `${style} ${theme} ink`);
        assert.ok(contrast(t.muted, surface) >= 4.5, `${style} ${theme} muted`);
        assert.ok(contrast(t.focus, surface) >= 3, `${style} ${theme} accent`);
      }
    }
    const m = spec.movie;
    // The accent is the supplied mark colour exactly (it may be too light for words, like NYT saffron); words use accentText.
    assert.ok(contrast(m.text, m.background) >= 7 && contrast(m.muted, m.background) >= 4.5 && contrast(m.accentText, m.background) >= 4.5, `${style} movie`);
    assert.equal(m.accent, spec.palette.accent, `${style} movie accent is the supplied palette accent`);
    assert.equal(m.background, spec.palette.ground, `${style} movie ground is the supplied palette ground`);
    assert.equal(m.text, spec.palette.ink, `${style} movie ink is the supplied palette ink`);
  }
});

test('style names people use map to the four looks; anything else is refused', () => {
  assert.equal(S.normalizeVisualStyle('NYT'), 'nyt');
  assert.equal(S.normalizeVisualStyle('New York Times style'), 'nyt');
  assert.equal(S.normalizeVisualStyle('The Economist'), 'economist');
  assert.equal(S.normalizeVisualStyle('Reuters'), 'reuters');
  assert.equal(S.normalizeVisualStyle('clean professional'), 'clean');
  assert.equal(S.normalizeVisualStyle('vaporwave'), null);
});

const page = (extra) => S.renderReportPage({
  title: 'Claims rose in three of four regions', source: 'Weekly claims register', lead: 'North is the one to watch.',
  glance: [{ label: 'Claims per day', value: '412', change: '+12%', compare: 'vs previous 30 days', base: '12,360 claims', tone: 'alert' }],
  blocks: [{ kind: 'figure', spec: { type: 'line', title: 'Claims rose after March', series: [{ name: 'Claims', points: [{ x: '2026-01', y: 3 }, { x: '2026-02', y: 4 }] }] } }],
  ...extra,
});

test('pages never use the generic AI-made look, in any style or layout', () => {
  for (const style of [undefined, ...S.VISUAL_STYLES]) {
    for (const layout of ['page', 'dashboard']) {
      const html = page({ style, layout });
      // .mv-ramp is a heatmap's colour-scale legend: the gradient is the data encoding.
      // The calendar's diagonal hatch marks copied or optional items: also an encoding (calendar.ts HATCH).
      const css = html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/@font-face\{[^}]*\}/g, '').replace(/\.mv-ramp\{[^}]*\}/g, '')
        .replace(/repeating-linear-gradient\(135deg,var\(--panel\) 0 4px,var\(--wash\) 4px 8px\)/g, '');
      assert.doesNotMatch(css, /(linear|radial)-gradient\(/, `${style}/${layout}: gradient`);
      assert.doesNotMatch(css.replace(/\.theme\{[^}]*\}/g, ''), /border-radius:999px/, `${style}/${layout}: pill shapes`);
      // Inset accent rules are marks, and the floating tooltip needs its lift; card drop shadows are the generic look.
      assert.doesNotMatch(css.replace(/\.mv-tip\{[^}]*\}/g, ''), /box-shadow:(?!none|inset)/, `${style}/${layout}: drop shadow`);
      assert.doesNotMatch(css, /font-family:[^;}]*\b(Inter|Poppins)\b/, `${style}/${layout}: generic font`);
      assert.doesNotMatch(css, /#(6366F1|4F46E5|8B5CF6|3B82F6|2563EB)\b/i, `${style}/${layout}: stock indigo/blue`);
      assert.doesNotMatch(html, /[\u{1F300}-\u{1FAFF}]/u, `${style}/${layout}: emoji`);
    }
  }
});

test('a chosen style changes the page; the default page is unchanged apart from the heading-font hook', () => {
  const nyt = page({ style: 'nyt' });
  assert.match(nyt, /data-style="nyt"/);
  assert.match(nyt, /--head-font:Georgia/);
  assert.match(nyt, /--focus:#000000/);
  assert.match(nyt, /--mark:#F6CB2F/, 'the supplied saffron marks; black carries the words');
  const plain = page({});
  assert.doesNotMatch(plain, /data-style=/);
  assert.doesNotMatch(plain, /:root\{--bg:#FBFAF7/);
});

test('a dashboard shows key-number tiles with change and base numbers, label first', () => {
  const html = page({ layout: 'dashboard', style: 'reuters' });
  assert.match(html, /<body class="dash" data-style="reuters">/);
  assert.match(html, /<div class="stat alert"><div class="label">Claims per day<\/div><div class="num">412<\/div><div class="change"><b>\+12%<\/b> vs previous 30 days<\/div><div class="base">12,360 claims<\/div>/);
});

test('a movie theme starts from the chosen style; explicit colours still win', { skip: PAID_SKIP }, () => {
  const base = { title: 'Quarter in review', scenes: [{ id: 'a', type: 'title', duration: 3, headline: 'Up 12%', alt: 'Headline: up 12%' }] };
  const { spec } = S.validateMovieSpec({ ...base, theme: { style: 'NYT' } });
  assert.equal(spec.theme.style, 'nyt');
  assert.equal(spec.theme.font, 'serif');
  assert.equal(spec.theme.accent, '#F6CB2F');
  assert.equal(spec.theme.accentText, '#000000');
  const custom = S.validateMovieSpec({ ...base, theme: { style: 'clean', accent: '#123456' } }).spec;
  assert.equal(custom.theme.accent, '#123456');
  assert.equal(custom.theme.background, S.VISUAL_STYLE_SPECS.clean.movie.background);
  assert.throws(() => S.validateMovieSpec({ ...base, theme: { style: 'vaporwave' } }), /theme\.style/);
});

function runDocTools(subcommand, args) {
  const argsPath = path.join(dir, `${subcommand}-${Date.now()}.json`);
  return writeFile(argsPath, JSON.stringify(args)).then(() => JSON.parse(execFileSync('node', [docTools, subcommand, argsPath], { encoding: 'utf8' }).trim().split('\n').at(-1)));
}

test('slides carry the style: left-aligned headline, its fonts and accent; default deck is styled too', async () => {
  const outputPath = path.join(dir, 'deck.pptx');
  const result = await runDocTools('pptx-write', { outputPath, style: 'nyt', title: 'Claims rose in three of four regions', subtitle: 'Weekly review', slides: [{ title: 'North drove the rise', bullets: ['Up 30%'] }] });
  assert.equal(result.ok, true);
  assert.equal(result.style, 'nyt');
  const zip = await JSZip.loadAsync(await readFile(outputPath));
  const slide1 = await zip.file('ppt/slides/slide1.xml').async('string');
  assert.match(slide1, /typeface="Georgia"/);
  assert.match(slide1, /algn="l"/);
  assert.doesNotMatch(slide1, /algn="ctr"/);
  const plain = await runDocTools('pptx-write', { outputPath: path.join(dir, 'plain.pptx'), title: 'Plain' });
  assert.equal(plain.style, 'economist');
  await assert.rejects(runDocTools('pptx-write', { outputPath: path.join(dir, 'bad.pptx'), title: 'x', style: 'vaporwave' }));
});

test('Word files carry the style in their heading and body styles', async () => {
  const outputPath = path.join(dir, 'brief.docx');
  const result = await runDocTools('docx-write', { outputPath, style: 'clean', markdown: '# Claims rose\n\nNorth drove it.' });
  assert.equal(result.ok, true);
  const styles = await (await JSZip.loadAsync(await readFile(outputPath))).file('word/styles.xml').async('string');
  assert.match(styles, /w:ascii="Calibri"/);
  assert.match(styles, /w:val="1B1D1F"/);
});

test('dashboards offer both orientations and print; an odd figure count keeps the grid balanced', () => {
  const fig = (title) => ({ kind: 'figure', spec: { type: 'hbar', title, rows: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }] } });
  const html = S.renderReportPage({ layout: 'dashboard', orientation: 'portrait', title: 'T', source: 'S',
    glance: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }, { label: 'C', value: 3 }], blocks: [fig('one'), fig('two'), fig('three')] });
  assert.match(html, /<body class="dash portrait">/);
  assert.match(html, /data-orient="landscape" aria-pressed="false">Landscape<\/button><button type="button" data-orient="portrait" aria-pressed="true">Portrait<\/button><button type="button" class="dash-print">Print<\/button>/);
  assert.match(html, /<section class="glance n3 odd">/);
  // Three half-width figures: the last takes the full row instead of leaving an empty slot.
  assert.equal((html.match(/<figure class="mv-figure wide"/g) ?? []).length, 1);
  assert.match(html, /The preview panel can.*t print/);
  const page = S.renderReportPage({ title: 'T', source: 'S', blocks: [fig('one')] });
  assert.doesNotMatch(page, /<nav class="dash-tools"|<body class="dash/);
});
