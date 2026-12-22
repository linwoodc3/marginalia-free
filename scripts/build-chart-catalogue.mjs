// Builds docs/report-design/marginalia-chart-catalogue.html: every chart type
// in Marginalia's viz library drawn with realistic data, then again with
// tiny, empty and awkward data. A design reference to open in a browser,
// and the page test/vizLibrary.test.mjs checks in a real browser.
//
//   node scripts/build-chart-catalogue.mjs [output.html]
import esbuild from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const out = process.argv[2] ?? path.join(root, 'docs/report-design/marginalia-chart-catalogue.html');
const dir = mkdtempSync(path.join(tmpdir(), 'mv-cat-'));
const bundle = path.join(dir, 'viz.cjs');
await esbuild.build({ entryPoints: [path.join(root, 'src/agent/viz/viz.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.txt': 'text', '.ttf': 'base64' }, logLevel: 'error' });
const { renderReportPage, chooseChart } = createRequire(import.meta.url)(bundle);
rmSync(dir, { recursive: true, force: true });

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const normal = (m, s) => m + s * Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

const fig = (spec) => ({ kind: 'figure', spec });
const realistic = [
  fig({ type: 'hbar', title: 'Legal is the only team below its response goal', subtitle: 'Share of response goal reached, %, by team', unit: '%', threshold: 100, thresholdLabel: 'goal', focus: ['Legal'],
    rows: [['Finance', 112], ['Operations', 104], ['Sales', 101], ['Engineering', 100], ['Legal', 63]].map(([label, value]) => ({ label, value })), source: 'Illustrative data' }),
  fig({ type: 'column', title: 'Most reviewers gave the draft a 4 or 5', subtitle: 'Number of reviewers by rating, 1 (poor) to 5 (excellent)', format: 'int',
    rows: [1, 2, 3, 4, 5].map((r, i) => ({ label: String(r), value: [2, 3, 7, 18, 21][i] })) }),
  fig({ type: 'grouped', title: 'Spending rose in every region; fastest in the West', subtitle: 'Spending, $m, by region', unit: '$', palette: 'categorical', categories: ['North', 'South', 'East', 'West'],
    series: [{ name: '2025', values: [42, 38, 30, 25] }, { name: '2026', values: [45, 40, 33, 36] }] }),
  fig({ type: 'stacked', title: 'Coal is still two fifths of Poland’s power', subtitle: 'Electricity by source, % of generation', percent: true, keys: ['Coal', 'Gas', 'Wind and solar', 'Other'], focus: ['Coal'],
    rows: [{ label: 'Poland', Coal: 40, Gas: 32, 'Wind and solar': 22, Other: 6 }, { label: 'Germany', Coal: 20, Gas: 25, 'Wind and solar': 40, Other: 15 }, { label: 'France', Coal: 2, Gas: 6, 'Wind and solar': 12, Other: 80 }] }),
  fig({ type: 'line', title: 'Spain’s unemployment fell but stays far above its peers', subtitle: 'Unemployment rate, %', unit: '%', focus: ['Spain'], x: ['2015', '2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023'],
    series: [{ name: 'Spain', values: [22.1, 19.6, 17.2, 15.3, 14.1, 15.5, 14.8, 12.9, 12.1] }, { name: 'US', values: [5.3, 4.9, 4.4, 3.9, 3.7, 8.1, 5.4, 3.6, 3.7] }, { name: 'Germany', values: [4.6, 4.1, 3.8, 3.4, 3.1, 4.2, 3.6, 3.0, 3.0] }] }),
  fig({ type: 'area', title: 'Case volume peaked in March and has eased since', subtitle: 'Cases opened per month, 2026', format: 'int', x: months.slice(0, 9), series: [{ name: 'Cases', values: [40, 52, 61, 55, 50, 47, 44, 42, 41] }] }),
  fig({ type: 'slope', title: 'Denmark gained the most renewable share', subtitle: 'Renewables, % of electricity, 2015 and 2023', unit: '%', fromLabel: '2015', toLabel: '2023', focus: ['Denmark'],
    rows: [['Germany', 30, 52], ['Denmark', 57, 84], ['Spain', 37, 60], ['France', 20, 30], ['Poland', 13, 36]].map(([label, from, to]) => ({ label, from, to })) }),
  fig({ type: 'dumbbell', title: 'Every office got faster; Lisbon improved most', subtitle: 'Days to close a case, 2025 and 2026', fromLabel: '2025', toLabel: '2026', focus: ['Lisbon'],
    rows: [['Lisbon', 31, 12], ['Austin', 22, 17], ['Leeds', 19, 15], ['Pune', 25, 20], ['Osaka', 18, 16]].map(([label, from, to]) => ({ label, from, to })) }),
  fig({ type: 'dot', title: 'Three teams score below the 70-point benchmark', subtitle: 'Engagement score, 0 to 100', benchmark: 70, focus: ['Eta', 'Theta', 'Zeta'],
    rows: [['Alpha', 82], ['Beta', 77], ['Gamma', 74], ['Delta', 71], ['Epsilon', 70], ['Zeta', 64], ['Eta', 58], ['Theta', 53]].map(([label, value]) => ({ label, value })) }),
  fig({ type: 'lollipop', title: 'Two suppliers account for most late deliveries', subtitle: 'Late deliveries, last 90 days', format: 'int', focus: ['Acme', 'Northwind'],
    rows: [['Acme', 41], ['Northwind', 36], ['Globex', 12], ['Initech', 9], ['Umbrella', 6]].map(([label, value]) => ({ label, value })) }),
  fig({ type: 'histogram', title: 'Most claims settle for under $2,000', subtitle: 'Settled claims by amount, $', unit: '$', mean: 1810, median: 1420,
    bins: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000].slice(0, -1).map((x0, i) => ({ x0, x1: x0 + 500, n: [12, 40, 58, 44, 25, 14, 8, 4][i] })) }),
  fig({ type: 'box', title: 'Region C has the widest spread and one very high score', subtitle: 'Customer score by region, 0 to 100', focus: ['C'],
    groups: [['A', 42, 46, 48, 50, 51, 54, 55, 56, 58], ['B', 38, 40, 44, 45, 47, 48, 50, 52, 53], ['C', 32, 36, 41, 45, 49, 55, 64, 70, 98], ['D', 46, 48, 49, 51, 52, 54, 55, 57, 60]].map(([label, ...values]) => ({ label, values })) }),
  fig({ type: 'strip', title: 'Twelve audit scores, one well below the rest', subtitle: 'Audit score, 0 to 100', values: [88, 91, 85, 79, 93, 90, 87, 41, 86, 89, 92, 84] }),
  fig({ type: 'scatter', title: 'Higher cost does not buy higher satisfaction', subtitle: 'Cost per case ($) against satisfaction (0 to 100), by office', xLabel: 'Cost per case', xUnit: '$', yLabel: 'Satisfaction', focus: ['Leeds'],
    points: Array.from({ length: 40 }, (_, i) => ({ label: `Office ${i + 1}`, x: 200 + i * 12 + normal(0, 40), y: 70 + normal(0, 8) })).concat([{ label: 'Leeds', x: 690, y: 42 }]) }),
  fig({ type: 'bubble', title: 'Large firms sit above the trend', subtitle: 'Revenue per employee ($k) against margin (%); size = employees', xLabel: 'Revenue per employee', yLabel: 'Margin', sizeLabel: 'Employees', focus: ['MegaCorp'],
    points: Array.from({ length: 18 }, (_, i) => ({ label: `Firm ${i + 1}`, x: 80 + i * 9, y: 8 + i * 0.6 + normal(0, 2), size: 50 + i * 30 })).concat([{ label: 'MegaCorp', x: 210, y: 31, size: 2400 }]) }),
  fig({ type: 'splom', title: 'Budget and headcount move together; score does not', columns: ['Budget', 'Headcount', 'Score'],
    rows: Array.from({ length: 60 }, () => { const b = normal(500, 120); return [b, b / 10 + normal(0, 5), normal(70, 10)]; }) }),
  fig({ type: 'heatmap', title: 'Weekend mornings are the quietest time for the help desk', subtitle: 'Tickets per hour, average', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], colLabels: ['8', '10', '12', '14', '16', '18'],
    matrix: [[30, 42, 38, 40, 36, 20], [32, 45, 41, 43, 37, 22], [31, 44, 40, 42, 35, 21], [29, 41, 39, 40, 34, 19], [25, 35, 33, 30, 26, 15], [5, 9, 12, 11, 8, 6], [3, 6, 9, 10, 7, 5]] }),
  fig({ type: 'waffle', title: '37 of every 100 new customers leave within a month', subtitle: 'Share of customers who cancel in the first 30 days', share: 0.37, shareLabel: 'cancel within 30 days' }),
  fig({ type: 'treemap', title: 'Enterprise and small business bring in nearly three quarters of revenue', subtitle: 'Revenue by segment, $m', unit: '$', focus: ['Enterprise', 'Small business'],
    rows: [['Enterprise', 42], ['Small business', 31], ['Government', 14], ['Education', 8], ['Other', 5]].map(([label, value]) => ({ label, value })) }),
  fig({ type: 'waterfall', title: 'Marketing is the biggest controllable drag on margin', subtitle: 'Revenue to profit, $m', unit: '$', focus: ['Marketing'],
    rows: [{ label: 'Revenue', value: 420 }, { label: 'Cost of sales', value: -160 }, { label: 'R&D', value: -45 }, { label: 'Marketing', value: -70 }, { label: 'Operations', value: -35 }, { label: 'Profit', total: true }] }),
  fig({ type: 'bullet', title: 'Retention is 13 points below target; the rest are on track', subtitle: 'Actual against target, %; within 2 points counts as on track', unit: '%', tolerance: 2,
    rows: [{ label: 'Activation', value: 82, target: 80 }, { label: 'Retention', value: 63, target: 76 }, { label: 'Expansion', value: 71, target: 72 }] }),
  fig({ type: 'gantt', title: 'Design and validation are the critical path', subtitle: 'Project phases, 2026', focus: ['Design', 'Validation'],
    rows: [['Research', '2026-01-05', '2026-02-01'], ['Design', '2026-01-20', '2026-03-10'], ['Build', '2026-03-01', '2026-05-01'], ['Validation', '2026-04-20', '2026-06-01'], ['Launch', '2026-06-01', '2026-06-15']].map(([label, start, end]) => ({ label, start, end })) }),
  { kind: 'row', blocks: [
    fig({ type: 'ban', title: 'Churn is 12 points above target', label: 'Customers who left in their first 30 days', value: 0.37, format: 'pct', alert: true, context: 'Target 25% · last quarter 29%' }),
    fig({ type: 'table', title: 'Every segment misses the target', columns: [{ key: 'seg', label: 'Segment' }, { key: 'v', label: 'Churn', format: 'pct' }], rows: [{ seg: 'North', v: 0.32 }, { seg: 'South', v: 0.41 }, { seg: 'East', v: 0.39 }, { seg: 'West', v: 0.35 }], focusRow: 'South' }),
  ] },
  fig({ type: 'text', title: 'Sometimes the finding is a sentence', text: 'Retention did not improve after the onboarding change. The **13-point gap to target** persisted in all four cohorts.' }),
  fig({ type: 'table', title: 'Response collection by department', subtitle: 'Sorted by clicking a column heading', barColumn: 'pct', focusRow: 'Legal',
    columns: [{ key: 'dept', label: 'Department' }, { key: 'goal', label: 'Goal', format: 'int' }, { key: 'done', label: 'Collected', format: 'int' }, { key: 'pct', label: 'Share of goal', format: 'pct' }],
    rows: ['Finance', 'Operations', 'Sales', 'Engineering', 'Legal', 'Marketing', 'HR', 'Facilities', 'Research', 'Support'].map((d, i) => ({ dept: d, goal: 200 + i * 10, done: 180 + i * 7 - (d === 'Legal' ? 90 : 0), pct: (180 + i * 7 - (d === 'Legal' ? 90 : 0)) / (200 + i * 10) })),
    foot: { dept: 'All departments', goal: 2450, done: 2025, pct: 0.83 } }),
];

// Same types with tiny, empty and awkward data: each must say so plainly
// or draw sensibly, never show a broken chart.
const awkward = [
  fig({ type: 'hbar', title: 'Empty', rows: [] }),
  fig({ type: 'hbar', title: 'One bar', rows: [{ label: 'Only one', value: 5 }] }),
  fig({ type: 'hbar', title: 'Negative and positive', rows: [['Gain', 120], ['Loss', -340], ['Flat', 0]].map(([label, value]) => ({ label, value })), unit: '$' }),
  fig({ type: 'hbar', title: 'Very long labels', rows: Array.from({ length: 14 }, (_, i) => ({ label: `The regional office responsible for procurement coordination and oversight number ${i + 1}`, value: 100 - i * 6 })) }),
  fig({ type: 'column', title: 'All missing', rows: [{ label: 'A', value: null }, { label: 'B', value: null }] }),
  fig({ type: 'column', title: 'Trillions', rows: [{ label: 'US', value: 25.5e12 }, { label: 'China', value: 18e12 }], unit: '$' }),
  fig({ type: 'line', title: 'One point in time', x: ['2026'], series: [{ name: 'A', values: [3] }] }),
  fig({ type: 'line', title: 'Gaps in a series', x: months, series: [{ name: 'A', values: [3, 4, null, 6, 5, null, null, 7, 8, 6, 7, 9] }] }),
  fig({ type: 'line', title: 'Twenty-four months, two series', palette: 'categorical', x: Array.from({ length: 24 }, (_, i) => `2025-${String((i % 12) + 1).padStart(2, '0')}`), series: [{ name: 'Backlog', values: Array.from({ length: 24 }, (_, i) => 400 - i * 9) }, { name: 'Closed', values: Array.from({ length: 24 }, (_, i) => -50 + i * 9) }] }),
  fig({ type: 'slope', title: 'No pairs', rows: [{ label: 'A', from: 1 }] }),
  fig({ type: 'histogram', title: 'No bins', bins: [] }),
  fig({ type: 'box', title: 'Too few values per group', groups: [{ label: 'A', values: [1, 2] }] }),
  fig({ type: 'scatter', title: 'Two points only', points: [{ x: 1, y: 2 }, { x: 2, y: 3 }] }),
  fig({ type: 'splom', title: 'One column', columns: ['A'], rows: [[1], [2], [3]] }),
  fig({ type: 'heatmap', title: 'Holes in the grid', rowLabels: ['A', 'B'], colLabels: ['x', 'y', 'z'], matrix: [[1, null, 3], [null, 5, 6]] }),
  fig({ type: 'waffle', title: 'No share' }),
  fig({ type: 'treemap', title: 'Zeros only', rows: [{ label: 'A', value: 0 }] }),
  fig({ type: 'waterfall', title: 'One step', rows: [{ label: 'A', value: 5 }] }),
  fig({ type: 'bullet', title: 'No target', rows: [{ label: 'A', value: 50 }] }),
  fig({ type: 'gantt', title: 'Bad dates', rows: [{ label: 'A', start: 'soon', end: 'later' }] }),
  fig({ type: 'stacked', title: 'Nothing to stack', keys: ['a'], rows: [{ label: 'x', a: null }] }),
  fig({ type: 'grouped', title: 'One series falls back to columns', categories: ['A', 'B'], series: [{ name: 'Only', values: [3, 5] }] }),
  fig({ type: 'table', title: 'No rows', columns: [{ key: 'a', label: 'A' }], rows: [] }),
  fig({ type: 'table', title: 'Hostile text', columns: [{ key: 'a', label: '<img src=x onerror=alert(1)>' }], rows: [{ a: '<script>alert(2)</script>' }] }),
];

const choices = [
  ['single', {}], ['exact', {}], ['trend', { points: 2 }], ['trend', { points: 12, series: 1 }], ['trend', { points: 12, series: 4 }], ['distribution', { values: 12 }], ['distribution', { values: 400 }],
  ['distribution', { values: 400, groups: 4 }], ['relationship', {}], ['relationship', { hasSize: true }], ['relationship', { numericColumns: 5 }], ['composition', { parts: 1 }], ['composition', { parts: 4 }],
  ['composition', { parts: 12 }], ['change', { items: 5 }], ['change', { items: 20 }], ['target', {}], ['contribution', {}], ['matrix', {}], ['schedule', {}], ['compare', { items: 1 }], ['compare', { items: 9 }], ['compare', { items: 40 }],
].map(([intent, shape]) => ({ intent, shape: JSON.stringify(shape), ...chooseChart({ intent, ...shape }) }));

const html = renderReportPage({
  title: 'Marginalia chart catalogue: 25 forms, one set of rules',
  subtitle: 'Every chart type in the viz library with realistic data, then the same types fed tiny, empty and awkward data. Red marks only what needs attention.',
  glance: [{ label: 'Chart types', value: 25 }, { label: 'Edge cases', value: awkward.length }, { label: 'Themes', value: 'Light and dark' }],
  blocks: [
    { kind: 'section', heading: 'Each form with realistic data', lede: 'Headlines state the finding; subtitles say what is measured. Open “Show the numbers” under any chart for its table.', blocks: realistic },
    { kind: 'section', heading: 'Which form the library picks, and why', blocks: [fig({ type: 'table', columns: [{ key: 'intent', label: 'Question' }, { key: 'shape', label: 'Data shape' }, { key: 'type', label: 'Chosen form' }, { key: 'why', label: 'Why' }], rows: choices, sortable: false })] },
    { kind: 'section', heading: 'Tiny, empty and awkward data', lede: 'Each should either draw sensibly or say plainly why it does not.', blocks: [{ kind: 'row', blocks: awkward }] },
  ],
  source: 'Illustrative data',
  tool: 'viz library',
});
writeFileSync(out, html);
console.log(`wrote ${out} (${Math.round(html.length / 1024)} KB)`);
