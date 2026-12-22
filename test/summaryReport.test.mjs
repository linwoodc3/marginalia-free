import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';
import { PAID_SKIP } from './helpers/edition.mjs';
const temp = await mkdtemp(path.join(tmpdir(), 'summary-report-'));
const bundle = path.join(temp, 'report.cjs');
await esbuild.build({ entryPoints: ['src/services/summaryReport.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const { saveSummaryReport } = createRequire(import.meta.url)(bundle);
const result = { skillName: 'Summary', statusLine: '2 of 3 documents read', caveat: 'Chart unreadable', executiveSummary: 'Overview <script>alert(1)</script>', keyPoints: ['A finding'], fullAnalysis: '### Agreements\n[Source](https://example.org/report)\n[Bad](javascript:alert)\n<img src=x onerror=alert(1)>\n### Contradictions\nUnresolved.', citations: [{ id: '1', label: 'File 1', claim: 'A finding' }] };
const base = { vaultPath: temp, format: 'html', result, planMarkdown: 'Read charts, then cross-review', runDocTools: async () => { throw Error('unexpected'); } };
test('writes a standalone native report preserving coverage and safe source links', async () => {
  const report = await saveSummaryReport(base);
  const html = await readFile(report.path, 'utf8');
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Coverage and limitations/);
  assert.match(html, /Chart unreadable/);
  assert.match(html, /Corpus assessment and reading plan/);
  assert.match(html, /href="https:\/\/example.org\/report"/);
  assert.doesNotMatch(html, /href="javascript:|<img src=x|<script>alert/);
  assert.match(html, /&lt;script&gt;/);
  const second = await saveSummaryReport(base);
  assert.notEqual(second.path, report.path);
});
test('dispatches DOCX to native writer with report markdown and verifies output', async () => {
  const report = await saveSummaryReport({ ...base, format: 'docx', runDocTools: async (command, args) => {
    assert.equal(command, 'docx-write');
    assert.match(args.markdown, /## Executive summary/);
    assert.match(args.markdown, /## Sources/);
    await writeFile(args.outputPath, 'writer fixture');
  } });
  assert.match(report.path, /\.docx$/);
  await assert.rejects(saveSummaryReport({ ...base, format: 'docx', runDocTools: async () => {} }));
});
test('rejects empty summaries', async () => {
  await assert.rejects(saveSummaryReport({ ...base, result: { skillName: 'Summary', statusLine: 'Failed' } }), /no summary content/);
});
const evidence = {
  schema: 'marginalia.evidence/1', id: 'run-9', title: 'Evidence explorer', question: 'How many lines?',
  sources: [{ id: '/v/a.md', label: 'a.md', path: '/v/a.md' }, { id: '/v/b.md', label: 'b.md', path: '/v/b.md' }, { id: '/v/c.md', label: 'c.md', path: '/v/c.md' }],
  conflicts: [{ issue_id: 'C1', claim_a: '2,900 replaced', source_a: { source_id: '/v/b.md', quote: '2,900 <b>lines</b>' }, claim_b: '4,200 replaced', source_b: { source_id: '/v/a.md', quote: '4,200 lines' }, classification: 'direct_contradiction', why: 'Same year.', significance: 'high', confidence: 'high', resolution_needed: 'Count completed lines.' }],
  dissents: [{ source_id: '/v/c.md', position: 'Orthophosphate', quote: 'orthophosphate', majority_source_ids: ['/v/a.md', '/v/b.md'], why: 'Logs.' }],
  dependencies: [{ source_ids: ['/v/a.md', '/v/b.md'], kind: 'near_copy', basis: 'computed', similarity: 0.91 }],
  themes: [{ id: 'theme-1', label: 'Replacement counts', source_ids: ['/v/a.md', '/v/b.md'], basis: 'model' }, { id: 'group-1', label: 'lead, lines', source_ids: ['/v/a.md', '/v/c.md'], basis: 'computed', terms: ['lead', 'lines'] }],
  limitations: ['Test.'],
};
test('adds disagreement, copy and theme-map sections and saves a linked evidence explorer', { skip: PAID_SKIP }, async () => {
  const report = await saveSummaryReport({ ...base, evidence });
  const html = await readFile(report.path, 'utf8');
  for (const heading of ['Where sources disagree', 'Sources that stand alone', 'Copies and shared origins', 'Theme map', 'Evidence explorer']) assert.match(html, new RegExp(heading));
  assert.match(html, /Direct contradiction/);
  assert.match(html, /near copies, 91% overlap/);
  assert.match(html, /lead, lines \(words\)/, 'computed groups are labelled in the matrix');
  assert.doesNotMatch(html, /<b>lines<\/b>/);
  assert.ok(report.explorerPath);
  const explorer = await readFile(report.explorerPath, 'utf8');
  assert.match(explorer, /name="marginalia-evidence" content="run-9"/);
  assert.match(html, new RegExp(`href="file://[^"]*${path.basename(report.explorerPath).replace(/ /g, '%20')}"`));
  assert.match(report.markdown, /## Theme map/);
});
test('a bad evidence bundle is reported in the summary, not fatal to it', async () => {
  const report = await saveSummaryReport({ ...base, evidence: { ...evidence, themes: [{ ...evidence.themes[0], source_ids: ['/nowhere.md'] }] } });
  assert.equal(report.explorerPath, undefined);
  assert.match(await readFile(report.path, 'utf8'), /evidence explorer could not be built/);
});
test.after(async () => rm(temp, { recursive: true, force: true }));
