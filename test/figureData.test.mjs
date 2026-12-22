import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// A figure whose data doesn't fit its type used to be saved and drawn as
// "No parts to show." (seen 2026-12-18: a stacked chart sent as categories +
// series, the shape make_movie documents). make_report now rewrites that
// known twin shape and refuses any other figure with nothing to draw. The
// browser test keeps the check and the renderer in step for every type.
const root = await mkdtemp(path.join(tmpdir(), 'figure-data-'));
const bundle = path.join(root, 'viz.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/agent/viz/viz';", resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', outfile: bundle,
  loader: { '.txt': 'text', '.ttf': 'base64', '.woff2': 'base64', '.json': 'json' },
});
const { CHART_TYPES, FIGURE_DATA, figureDataProblem, normalizeFigureData, renderReportPage } = createRequire(import.meta.url)(bundle);
test.after(() => rm(root, { recursive: true, force: true }));

const rows = [{ label: 'A', value: 3 }, { label: 'B', value: 5 }];
const VALID = {
  hbar: { rows }, column: { rows }, dot: { rows }, lollipop: { rows }, treemap: { rows },
  waterfall: { rows: [{ label: 'Start', value: 10 }, { label: 'Change', value: -3 }, { label: 'End', total: true }] },
  bullet: { rows: [{ label: 'A', value: 3, target: 5 }] },
  grouped: { categories: ['A', 'B'], series: [{ name: 'x', values: [1, 2] }, { name: 'y', values: [3, 4] }] },
  stacked: { keys: ['x', 'y'], rows: [{ label: 'A', x: 1, y: 2 }] },
  line: { x: ['Jan', 'Feb', 'Mar'], series: [{ name: 's', values: [1, 2, 3] }] },
  area: { x: ['Jan', 'Feb', 'Mar'], series: [{ name: 's', values: [1, 2, 3] }] },
  slope: { rows: [{ label: 'A', from: 1, to: 2 }] },
  dumbbell: { rows: [{ label: 'A', from: 1, to: 2 }] },
  histogram: { bins: [{ x0: 0, x1: 1, n: 3 }, { x0: 1, x1: 2, n: 5 }] },
  box: { groups: [{ label: 'A', values: [1, 2, 3, 4] }] },
  strip: { values: [1, 2, 3] },
  scatter: { points: [{ label: 'a', x: 1, y: 2 }, { label: 'b', x: 2, y: 3 }, { label: 'c', x: 3, y: 5 }] },
  bubble: { points: [{ label: 'a', x: 1, y: 2, size: 1 }, { label: 'b', x: 2, y: 3, size: 2 }, { label: 'c', x: 3, y: 5, size: 3 }] },
  splom: { columns: ['a', 'b'], rows: [{ a: 1, b: 2 }, { a: 2, b: 3 }, { a: 3, b: 5 }] },
  heatmap: { rowLabels: ['r1', 'r2'], colLabels: ['c1', 'c2'], matrix: [[1, 2], [3, 4]] },
  waffle: { share: 0.4 },
  gantt: { rows: [{ label: 'T', start: '2026-01-01', end: '2026-02-01' }] },
  ban: { label: 'Total', value: 42 },
  text: { text: 'Hello **world**' },
  table: { columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] },
};
// Data that each renderer draws as an empty-figure message.
const EMPTY = {
  hbar: { rows: [] }, column: { rows: [{ label: 'A', value: '3' }] }, dot: { rows: [] }, lollipop: { rows: [] },
  treemap: { rows: [{ label: 'A', value: -1 }] }, waterfall: { rows: [{ label: 'Only', value: 1 }] }, bullet: { rows: [] },
  grouped: { categories: [], series: [] }, stacked: { keys: ['x'], rows: [{ label: 'A', x: null }] },
  line: { x: ['2026'], series: [{ name: 's', values: [3] }] }, area: { x: [], series: [] },
  slope: { rows: [{ label: 'A', from: 1 }] }, dumbbell: { rows: [] }, histogram: { bins: [] },
  box: { groups: [{ label: 'A', values: [1, 2] }] }, strip: { values: [] },
  scatter: { points: [{ x: 1, y: 2 }] }, bubble: { points: [] }, splom: { columns: ['a'], rows: [] },
  heatmap: { rowLabels: ['r'], colLabels: ['c'], matrix: [[null]] }, waffle: {},
  gantt: { rows: [{ label: 'T', start: 'not a date', end: '2026-02-01' }] },
  table: { columns: [], rows: [{ a: 1 }] },
};
// No empty-figure message in the renderer for these: refused as policy, not mirrored.
const POLICY_ONLY = { ban: { label: 'Total' }, text: { text: '  ' } };

test('every figure type has documented data and a valid example passes the check', () => {
  assert.deepEqual(Object.keys(FIGURE_DATA).sort(), [...CHART_TYPES].sort(), 'add FIGURE_DATA and a figureDataProblem rule for each new figure type');
  assert.deepEqual(Object.keys(VALID).sort(), [...CHART_TYPES].sort());
  for (const type of CHART_TYPES) assert.equal(figureDataProblem({ type, ...VALID[type] }), undefined, type);
});

test('a figure with nothing to draw is refused with the shape it needs', () => {
  for (const [type, data] of Object.entries({ ...EMPTY, ...POLICY_ONLY })) {
    const problem = figureDataProblem({ type, ...data });
    assert.ok(problem, `${type} should be refused`);
    assert.match(problem, new RegExp(`^${type} draws nothing: .+ It needs ${FIGURE_DATA[type].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.$`));
  }
  // Numbers sent as text draw nothing (the renderer takes numbers only).
  assert.match(figureDataProblem({ type: 'hbar', rows: [{ label: 'A', value: '84.6' }] }), /no row has a numeric value/);
  // An empty table is an honest "no rows" result, not a blank chart.
  assert.equal(figureDataProblem({ type: 'table', columns: [{ key: 'a', label: 'A' }], rows: [] }), undefined);
});

test('the shape make_movie documents (categories + series) is drawn, not refused', () => {
  // The exact figure from the 2026-12-18 incident.
  const yrs = [2017, 2019, 2026];
  const spec = { type: 'stacked', title: 'October shares', unit: '%', categories: yrs.map(String), series: [{ name: 'US dollar', values: [84.61, 86.31, 81.18] }, { name: 'Chinese yuan', values: [2.1, 1.63, 8.84] }] };
  normalizeFigureData(spec);
  assert.deepEqual(spec.keys, ['US dollar', 'Chinese yuan']);
  assert.deepEqual(spec.rows, [{ label: '2017', 'US dollar': 84.61, 'Chinese yuan': 2.1 }, { label: '2019', 'US dollar': 86.31, 'Chinese yuan': 1.63 }, { label: '2026', 'US dollar': 81.18, 'Chinese yuan': 8.84 }]);
  assert.equal(spec.categories, undefined);
  assert.equal(spec.series, undefined);
  assert.equal(figureDataProblem(spec), undefined);

  const line = { type: 'line', categories: ['a', 'b'], series: [{ name: 's', values: [1, 2] }] };
  normalizeFigureData(line);
  assert.deepEqual(line.x, ['a', 'b']);
  assert.equal(figureDataProblem(line), undefined);

  const grouped = { type: 'grouped', x: ['a', 'b'], series: [{ name: 's', values: [1, 2] }] };
  normalizeFigureData(grouped);
  assert.deepEqual(grouped.categories, ['a', 'b']);

  // Ambiguous: two series with one name would merge silently, so nothing is rewritten and the figure is refused.
  const twins = { type: 'stacked', categories: ['a'], series: [{ name: 's', values: [1] }, { name: 's', values: [2] }] };
  normalizeFigureData(twins);
  assert.equal(twins.keys, undefined);
  assert.match(figureDataProblem(twins), /keys is missing/);
  // A spec already in the drawn shape is left alone.
  const drawn = { type: 'stacked', keys: ['x'], rows: [{ label: 'A', x: 1 }], categories: ['ignored'], series: [] };
  normalizeFigureData(drawn);
  assert.deepEqual(drawn.rows, [{ label: 'A', x: 1 }]);
});

test('the check agrees with what the report renderer draws, for every figure type', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
    const draw = async (spec) => {
      await page.setContent(renderReportPage({ title: 'Figure check', source: 'Test', blocks: [{ kind: 'figure', wide: true, spec: { title: 'F', ...spec } }] }));
      await page.waitForTimeout(150);
      return page.evaluate(() => ({ empty: [...document.querySelectorAll('.mv-empty')].map((e) => e.textContent), marks: document.querySelectorAll('svg path, svg rect, svg circle, svg line, .mv-ban, .mv-text, table td').length }));
    };
    for (const type of CHART_TYPES) {
      const ok = await draw({ type, ...VALID[type] });
      assert.deepEqual(ok.empty, [], `${type}: the check passed data the renderer could not draw`);
      assert.ok(ok.marks > 0, `${type}: nothing drawn`);
      if (EMPTY[type]) {
        const blank = await draw({ type, ...EMPTY[type] });
        assert.equal(blank.empty.length, 1, `${type}: the check refused data the renderer can draw`);
      }
    }
    // The incident's spec, as saved before this fix: the renderer showed "No parts to show."
    const incident = await draw({ type: 'stacked', categories: ['2017'], series: [{ name: 'USD', values: [84.61] }] });
    assert.deepEqual(incident.empty, ['No parts to show.']);
  } finally { await browser.close(); }
});
