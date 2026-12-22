import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Investigate, Debate and the saved paper-review report share the review
// report layout: status first, issues with evidence beside each decision.
const bundlePath = path.resolve('.skillReports.test.cjs');
const entryPath = path.resolve('.skillReports.entry.ts');
const electronStubPath = path.resolve('.skillReports-electron-stub.test.cjs');
const obsidianStubPath = path.resolve('.skillReports-obsidian-stub.test.cjs');
await writeFile(entryPath, [
  "export { buildInvestigateReport } from './src/skills/investigate';",
  "export { buildDebateReport } from './src/skills/debate';",
  "export { findingsToHtml } from './src/previewView';",
  "export { plainText } from './src/skills/skillReport';",
  "export { renderReportPage, setReportAccent } from './src/agent/viz/viz';",
].join('\n'));
await writeFile(electronStubPath, 'module.exports = { shell: { showItemInFolder() {}, openPath() {} } };\n');
await writeFile(obsidianStubPath, 'class C {}\nmodule.exports = { FileSystemAdapter: C, Modal: C, FuzzySuggestModal: C, Notice: C, TFile: C, ItemView: C, WorkspaceLeaf: C, MarkdownRenderer: {}, setIcon() {} };\n');
await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  alias: { electron: electronStubPath, obsidian: obsidianStubPath },
  external: ['../main', './main', 'sql.js'],
  loader: { '.ttf': 'base64' },
  outfile: bundlePath,
  logLevel: 'silent',
});
const require = createRequire(import.meta.url);
const { buildInvestigateReport, buildDebateReport, findingsToHtml, plainText, renderReportPage, setReportAccent } = require(bundlePath);

test.after(async () => {
  for (const file of [bundlePath, entryPath, electronStubPath, obsidianStubPath]) await rm(file, { force: true });
});

test('investigate report leads with status and puts each quote beside its claim and source', () => {
  const spec = buildInvestigateReport('Did the pilot reduce wait times?', 'test-model', {
    status: 'Partially confirmed after 2 rounds',
    verdict: 'partially_confirmed',
    answer: 'Wait times fell at two of three sites (notes/site-a.md).',
    roundsRun: 2,
    limits: ['Stopped after 2 round(s).'],
    evidence: [
      { sourcePath: 'notes/site-a.md', claim: 'Site A fell', quotedText: 'Median wait fell 20%', firstRound: 1, grounded: true },
      { sourcePath: 'notes/site-b.md', claim: 'Site B fell', quotedText: '<script>x</script>', firstRound: 2, grounded: false, reason: 'quote not found' },
    ],
    ranking: [],
  });
  assert.equal(spec.glance.find((g) => g.label === 'Quotes not found in source').tone, 'alert');
  assert.equal(spec.checks[0].level, 'check');
  const evidence = spec.blocks.find((b) => b.heading === 'Evidence by source');
  assert.equal(evidence.blocks[0].heading, 'notes/site-b.md', 'sources with missing quotes come first');
  assert.equal(evidence.blocks[0].open, true);
  const html = renderReportPage(spec);
  assert.match(html, /href="\.\.\/notes\/site-a\.md"/);
  assert.match(html, /Not found in source/);
  assert.match(html, /Supports: Site A fell/);
  assert.ok(!html.includes('<script>x</script>'));
  assert.match(html, /model-written/);
});

test('debate report labels the synthesis as a proposal and each disagreement as pending', () => {
  const html = renderReportPage(buildDebateReport('Is the forecast too optimistic?', 'Use the Q3 memo.', { primary: 'P/m1', challenger: 'C/m2', adjudicator: 'A/m3' }, false, {
    primaryAnswer: '**Yes**, because demand is flat.',
    challengerAnswer: 'No.',
    adjudication: {
      agreements: ['Demand is flat'], materialDisagreements: ['Whether churn rises in Q4'], bestSupportedElements: [],
      unsupportedElements: ['Price elasticity claim'], missingEvidence: [], remainingUncertainty: [], recommendedSynthesis: 'Somewhat optimistic.',
    },
    roles: {}, quotaExhausted: false, primaryFailed: false, challengerFailed: false, adjudicatorFailed: false,
  }));
  assert.match(html, /not a decision/);
  assert.match(html, /Whether churn rises in Q4/);
  assert.match(html, /Pending\. Decide which answer/);
  assert.match(html, /Not supported by the evidence/);
  assert.ok(!html.includes('**Yes**'), 'Markdown is not shown to readers');
});

test('paper review report shows passage, location, rule source and suggested revision', () => {
  const html = findingsToHtml([
    { id: 'a', testType: 'inquiry', standard: 'Sample size supports the claim', source: 'House convention — not independently sourced', status: 'fail', detail: 'n=12 cannot support a population claim.', blockRef: 'Our results generalize to all adults.', location: 'p. 6, §4.2', suggestion: 'Limit the claim to the sample studied.' },
    { id: 'b', testType: 'conformance', standard: 'Figures are labelled', source: 'Journal style guide §3', sourceExcerpt: 'Every figure needs axis labels.', status: 'pass', detail: 'All five figures are labelled.' },
  ], 'Review findings');
  assert.match(html, /What needs the author \(1\)/);
  assert.match(html, /Location: p\. 6, §4\.2/);
  assert.match(html, /Suggested revision/);
  assert.match(html, /Pending author decision on the suggested revision/);
  assert.match(html, /Rule not sourced/);
  assert.match(html, /Checks that passed \(1\)/);
  assert.match(html, /Every figure needs axis labels/);
});

test('plainText removes Markdown syntax but keeps line breaks', () => {
  assert.equal(plainText('## Answer\n**Bold** and `code`\n- item'), 'Answer\nBold and code\n• item');
});

test('reports take the Obsidian accent when one is set, and reject anything but a colour', () => {
  const spec = { title: 't', source: 's', blocks: [] };
  try {
    setReportAccent('rgb(124, 58, 237)');
    // Purple already reads on the light page; the dark page gets a lighter shade of it.
    const purple = renderReportPage(spec);
    assert.match(purple, /:root\{--focus:#7c3aed;/);
    assert.match(purple, /:root\[data-theme="dark"\]\{--focus:#[0-9a-f]{6};/);
    assert.ok(!/:root\[data-theme="dark"\]\{--focus:#7c3aed;/.test(purple), 'dark mode gets a readable shade, not the original');
    setReportAccent('red;}</style><script>alert(1)</script>');
    const html = renderReportPage(spec);
    assert.ok(!html.includes('alert(1)'));
    assert.ok(!/:root\{--focus:#/.test(html), 'falls back to the default red');
  } finally {
    setReportAccent(undefined);
  }
});
