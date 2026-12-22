import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Knowledge-work artifacts: the agent sends data, Marginalia owns the
// layout, and the honesty rules (plan section 12) are enforced in code.
const bundlePath = path.resolve('.artifacts.test.cjs');
const entryPath = path.resolve('.artifacts.entry.ts');
await writeFile(entryPath, [
  "export * from './src/agent/viz/artifacts';",
  "export { renderReportPage, setReportAccent, wordDiff, dueState } from './src/agent/viz/viz';",
  "export { contrastRatio, parseCssColor, readableAccent } from './src/agent/viz/cssColor';",
].join('\n'));
await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  loader: { '.ttf': 'base64', '.txt': 'text' },
  outfile: bundlePath,
  logLevel: 'silent',
});
const require = createRequire(import.meta.url);
const A = require(bundlePath);

test.after(async () => {
  for (const file of [bundlePath, entryPath]) await rm(file, { force: true });
});

const page = (env) => A.renderReportPage(A.buildArtifact(env).spec);

test('a claim marked verified without a source is rejected, naming the field', () => {
  assert.throws(
    () => A.buildArtifact({ artifact: 'evidence-ledger', data: { claims: [{ claim: 'Sales rose 4%', basis_classes: ['artifact'], verification_status: 'verified' }] } }),
    (err) => err instanceof A.ArtifactError && /data\.claims\[0\]\.source_refs/.test(err.message),
  );
});

test('a quote with no named source is rejected', () => {
  assert.throws(
    () => A.buildArtifact({ artifact: 'evidence-ledger', data: { claims: [{ claim: 'X', verification_status: 'unverified', quotes: [{ text: 'said so' }] }] } }),
    /quotes\[0\]\.cite/,
  );
});

test('model-only values are tagged and counted in the basis line; sourced and unbased values are not', () => {
  const built = A.buildArtifact({
    artifact: 'evidence-ledger',
    basis: { read: ['4 files you shared'] },
    data: {
      claims: [
        { claim: 'The rule took effect in 2021', basis_classes: ['model_knowledge'], verification_status: 'unverified', volatile: true },
        { claim: 'Q3 revenue was $4.1M', basis_classes: ['artifact'], verification_status: 'verified', source_refs: ['q3.xlsx'] },
      ],
    },
  });
  assert.equal(built.modelOnly, 1);
  assert.match(built.spec.basis, /Based on 4 files you shared\. 1 point comes from general knowledge and wasn't checked\./);
  const html = A.renderReportPage(built.spec);
  assert.match(html, /From general knowledge, not checked against a source\. May be out of date</);
  assert.equal((html.match(/From general knowledge/g) ?? []).length, 1, 'only the model-only claim is tagged');
});

test('inference is labelled with what it was inferred from', () => {
  assert.deepEqual(A.basisTag({ basis_classes: ['inference'], inference_from: ['rows 3 and 5'] }), { text: 'Inferred from rows 3 and 5' });
  assert.match(A.basisTag({ basis_classes: ['artifact', 'inference'] }).text, /Inferred/, 'a source must not hide the inference label');
});

test('"I don\'t know" renders as a result that names what would settle it', () => {
  const built = A.buildArtifact({
    artifact: 'evidence-ledger',
    outcome: { state: 'unknown', question: 'whether Legal reviewed version 3', would_settle: 'The Legal reply, or the tracked-changes file', can_get: false },
    data: {},
  });
  assert.equal(built.spec.lead, 'Not known: whether Legal reviewed version 3');
  assert.equal(built.spec.leadAlert, true);
  const html = A.renderReportPage(built.spec);
  assert.match(html, /What would settle it/);
  assert.match(html, /it has to come from you or someone else/);
});

test('an unknown claim shows "Not known" and stays on the page', () => {
  const html = page({ artifact: 'evidence-ledger', data: { claims: [{ claim: 'Who approved the budget', basis_classes: ['unknown'], verification_status: 'unknown' }] } });
  assert.match(html, /Who approved the budget/);
  assert.match(html, /Not known/);
});

test('an evidence ledger identifies agent support assessments without certifying claim truth', () => {
  const built = A.buildArtifact({
    artifact: 'evidence-ledger',
    data: { claims: [{ claim: 'A', basis_classes: ['artifact'], verification_status: 'verified', source_refs: ['a.pdf'] }] },
  });
  assert.equal(built.spec.lead, 'The agent marks this claim as supported. Inspect its evidence before relying on it.');
  assert.equal(built.spec.leadAlert, false);
});

test('a partial result says what was and wasn\'t done', () => {
  const built = A.buildArtifact({
    artifact: 'actions',
    outcome: { state: 'partial', done: ['read the minutes'], not_done: ['the March email'], why: 'The mailbox was not connected' },
    data: { items: [{ text: 'Send draft', owner: 'Ana', due: '2026-10-01' }], today: '2026-10-05' },
  });
  assert.match(built.spec.lead, /^Partly done\./);
  assert.match(A.renderReportPage(built.spec), /Not done: the March email/);
});

test('actions: overdue and due today lead and carry the accent; the clean state is plain', () => {
  const built = A.buildArtifact({
    artifact: 'actions',
    data: {
      today: '2026-10-05',
      items: [
        { text: 'Later thing', due: '2026-10-20' },
        { text: 'Reply to Legal', owner: 'Ana', due: '2026-10-01' },
        { text: 'Book room', due: '2026-10-05' },
        { text: 'Old', due: '2026-09-01', status: 'done' },
      ],
    },
  });
  assert.equal(built.spec.lead, '1 overdue and 1 due today. First: Reply to Legal (Ana).');
  const html = A.renderReportPage(built.spec);
  assert.ok(html.indexOf('Reply to Legal') < html.indexOf('Later thing'), 'overdue sorts first');
  assert.match(html, /Overdue since Oct 1/);
  assert.ok(!html.includes('<th>Status</th>'), 'no empty status column');
  const clean = A.buildArtifact({ artifact: 'actions', data: { today: '2026-10-05', items: [{ text: 'Done', status: 'done' }] } });
  assert.equal(clean.spec.lead, 'Nothing needs you: every item is done.');
  assert.throws(() => A.buildArtifact({ artifact: 'actions', data: { items: [{ text: 'x', due: 'next Tuesday' }] } }), /items\[0\]\.due/);
});

test('decision record: a proposal is never shown as decided; open records name who decides', () => {
  const built = A.buildArtifact({
    artifact: 'decision-record',
    data: { question: 'Ship v2 in October?', state: 'open', authority: { decision_owner: 'Dana' }, proposal: 'Ship on Oct 20' },
  });
  assert.equal(built.autoSave, true);
  assert.equal(built.spec.lead, 'Decision needed from Dana: Ship v2 in October?');
  const html = A.renderReportPage(built.spec);
  assert.match(html, /Proposed, not decided/);
  assert.ok(!/Decided:/.test(html), 'nothing reads as decided');
  assert.equal((html.match(/Ship v2 in October\?/g) ?? []).length, 1, 'the question appears once, in the lead');
  assert.throws(() => A.buildArtifact({ artifact: 'decision-record', data: { question: 'Q', state: 'decided' } }), /data\.decision/);
});

test('frame without a definition of done says so; loop state shows the stage', () => {
  const frame = A.buildArtifact({ artifact: 'frame', data: { purpose: 'Brief the board', audience: 'Board' } });
  assert.match(frame.spec.lead, /^Not known yet: what counts as done/);
  const loop = A.buildArtifact({ artifact: 'loop-state', data: { stage: 'test', next_action: 'Check the totals', open: ['Totals'], stale: ['Q2 figures'] } });
  assert.equal(loop.spec.lead, 'Next: Check the totals');
  assert.deepEqual(loop.spec.stage, { stages: ['Frame', 'Make', 'Test', 'Refine', 'Verify', 'Judge'], current: 'Test' });
  assert.throws(() => A.buildArtifact({ artifact: 'loop-state', data: { stage: 'later' } }), /data\.stage/);
});

test('unknown types fall back to a generic page and lose nothing', () => {
  const html = page({ artifact: 'glossary', data: { language: 'French', terms: [{ term: 'avis', meaning: 'opinion' }], notes: ['Check legal sense'] } });
  for (const text of ['French', 'avis', 'opinion', 'Check legal sense']) assert.match(html, new RegExp(text));
  assert.doesNotMatch(html, /Results are below\./);
});

test('section disclosure uses the page date for historical work', () => {
  const built = A.buildArtifact({ artifact: 'loop-state', data: { today: '2026-10-05', stage: 'test', open: ['Check the draft'], actions: [{ text: 'Send it', due: '2026-10-06' }] } });
  const sections = built.spec.blocks.filter((block) => block.kind === 'section');
  assert.equal(sections.find((block) => block.heading === 'Still open').fold.open, true);
  assert.equal(sections.find((block) => block.heading === 'Actions').fold.open, false);
});

test('a lead resting only on model knowledge says so in the line', () => {
  const built = A.buildArtifact({ artifact: 'actions', lead: 'Filing is due April 15', lead_basis: { basis_classes: ['model_knowledge'] }, data: { items: [] } });
  assert.match(built.spec.lead, /Filing is due April 15 \(From general knowledge, not checked against a source\.\)/);
});

test('page text is escaped and the Markdown export keeps the content', () => {
  const built = A.buildArtifact({ artifact: 'actions', data: { today: '2026-10-05', items: [{ text: '<script>x</script>', owner: 'A|B' }] } });
  const html = A.renderReportPage(built.spec);
  assert.ok(!html.includes('<script>x</script>'));
  const md = A.reportSpecToMarkdown(built.spec);
  assert.match(md, /^# What needs doing/);
  assert.match(md, /A\\\|B/);
});

test('word diff marks only changed words', () => {
  const { left, right } = A.wordDiff('the quick brown fox', 'the slow brown fox');
  assert.equal(left, 'the <del>quick</del> brown fox');
  assert.equal(right, 'the <ins>slow</ins> brown fox');
});

test('a pale accent is darkened to readable contrast in light mode and kept readable in dark mode', () => {
  const pale = '#f7e26b'; // pale yellow, about 1.3:1 on the light page
  const light = A.readableAccent(pale, ['#F5F4EF', '#FFFFFF']);
  const dark = A.readableAccent(pale, ['#16181B', '#1D2024']);
  for (const bg of ['#F5F4EF', '#FFFFFF']) assert.ok(A.contrastRatio(A.parseCssColor(light), A.parseCssColor(bg)) >= 4.5, `light ${light} on ${bg}`);
  for (const bg of ['#16181B', '#1D2024']) assert.ok(A.contrastRatio(A.parseCssColor(dark), A.parseCssColor(bg)) >= 4.5, `dark ${dark} on ${bg}`);
  assert.equal(A.readableAccent('#000000', ['#FFFFFF']), '#000000', 'an accent that already reads is unchanged');
  A.setReportAccent('rgb(247, 226, 107)');
  const html = A.renderReportPage({ title: 't', source: 's', blocks: [] });
  A.setReportAccent(undefined);
  assert.match(html, new RegExp(`:root\\{--focus:${light}`));
  assert.match(html, new RegExp(`:root\\[data-theme="dark"\\]\\{--focus:${dark}`));
});

test('dueState treats done and undated items as never late', () => {
  assert.equal(A.dueState('2026-01-01', '2026-10-05', true), '');
  assert.equal(A.dueState(undefined, '2026-10-05'), '');
  assert.equal(A.dueState('2026-10-05', '2026-10-05'), 'today');
});

test('suite templates take the house look inside Marginalia; other pages are left alone', async () => {
  const entry = path.resolve('.templateTheme.entry.ts');
  const out = path.resolve('.templateTheme.test.cjs');
  await writeFile(entry, "export * from './src/services/templateTheme';\n");
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', target: 'node20', loader: { '.ttf': 'base64', '.txt': 'text' }, outfile: out, logLevel: 'silent' });
  try {
    const T = require(out);
    const legacy = '<html><head><style>:root{--bg:#f3f1eb;--paper:#fffefb;--focus:#a42c28}body{font-family:Georgia,serif}</style></head><body><main>x</main></body></html>';
    const themed = T.themeSuiteTemplate(legacy, '#f7e26b');
    assert.ok(themed.indexOf('marginalia-house-theme') > themed.indexOf('font-family:Georgia'), 'injected after the template CSS so it wins');
    assert.match(themed, /:root\{--bg:#F5F4EF;[^}]*--focus:#[0-9a-f]{6}\}/);
    assert.ok(!/:root\{--bg:#F5F4EF;[^}]*--focus:#f7e26b\}/.test(themed), 'a pale accent is darkened for the light page');
    assert.match(themed, /\[data-theme="dark"\]\{[^}]*--focus:#f7e26b\}/, 'and kept where it already reads (dark)');
    const workbench = '<style>:root{--accent:#E3120B;--serif:Georgia}</style><body></body>';
    assert.match(T.themeSuiteTemplate(workbench, 'rgb(124, 58, 237)'), /--accent:#7c3aed;/);
    assert.equal(T.themeSuiteTemplate('<html><body>a user page</body></html>', '#000'), null);
    assert.equal(T.isSuiteTemplatePath('/vault/kw/review-coordination/templates/review-overview.html'), true);
    assert.equal(T.isSuiteTemplatePath('/vault/Reports/report.html'), false);
  } finally {
    await rm(entry, { force: true });
    await rm(out, { force: true });
  }
});


test('assumptions and model knowledge cannot claim verification, and support is separate from basis', () => {
  assert.throws(() => A.readBasis({basis_classes:['assumption']}, 'claim'), /assumption_rationale/);
  const b = A.readBasis({basis_classes:['assumption'],assumption_rationale:'Records are incomplete',assumption_sensitivity:'Missing cases could reverse the conclusion',support_status:'unverified'}, 'claim');
  assert.match(A.basisTag(b).text, /Assumption, not an established fact/);
  assert.match(A.basisTag(b).text, /could reverse/);
  for(const kind of ['assumption','model_knowledge','memory']) assert.throws(() => A.readBasis({basis_classes:[kind],verification_status:'verified',source_refs:['invented.pdf']}, 'claim'), /cannot be self-verified/);
  assert.throws(() => A.readBasis({basis_classes:['inference'],support_status:'directly_supported'}, 'claim'), /must not be marked directly/);
  assert.match(A.basisTag({basis_classes:['artifact','inference'],inference_from:['e1'],support_status:'contested'}).text, /Inferred from e1.*contested/);
});
