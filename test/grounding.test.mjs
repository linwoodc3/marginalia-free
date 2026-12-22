import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.grounding.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/agent/grounding.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const {
  checkCitation,
  checkCitations,
  summarizeGrounding,
  computeCitationUsage,
  mostChallengedIndex,
  extractJsonObject,
  quoteFoundInSource,
} = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
});

test('checkCitation: grounded when the quote is verbatim in the source', () => {
  const result = checkCitation({
    citationId: 'c1',
    claim: 'The policy changed in 2024.',
    quotedText: 'the policy changed in 2024',
    sourceText: 'According to the report, the policy changed in 2024 after review.',
  });
  assert.equal(result.grounded, true);
  assert.ok(result.matchedExcerpt.includes('policy changed'));
});

test('checkCitation: tolerates case and whitespace differences', () => {
  const result = checkCitation({
    citationId: 'c1',
    claim: 'x',
    quotedText: '  The   Policy  Changed  ',
    sourceText: 'the policy changed last year',
  });
  assert.equal(result.grounded, true);
});

test('checkCitation: ungrounded when the quote does not appear in the source', () => {
  const result = checkCitation({
    citationId: 'c1',
    claim: 'x',
    quotedText: 'the policy was reversed',
    sourceText: 'the policy changed in 2024',
  });
  assert.equal(result.grounded, false);
  assert.match(result.reason, /does not appear/);
});

test('checkCitation: ungrounded (not a crash) when source text is empty — missing/moved file', () => {
  const result = checkCitation({ citationId: 'c1', claim: 'x', quotedText: 'something', sourceText: '' });
  assert.equal(result.grounded, false);
  assert.match(result.reason, /could not be re-read/);
});

test('checkCitation: ungrounded when no quote was given at all', () => {
  const result = checkCitation({ citationId: 'c1', claim: 'x', quotedText: '', sourceText: 'plenty of text here' });
  assert.equal(result.grounded, false);
  assert.match(result.reason, /No quoted text/);
});

test('checkCitation: never trusts a model self-report — a quote NOT actually in the text stays ungrounded even if paraphrased closely', () => {
  // This is the whole point of the module: equilibrium/challenge.py's rule,
  // ported. A near-miss paraphrase must not round up to "grounded."
  const result = checkCitation({
    citationId: 'c1',
    claim: 'x',
    quotedText: 'inflation fell sharply last quarter',
    sourceText: 'inflation declined somewhat in the most recent quarter',
  });
  assert.equal(result.grounded, false);
});

test('summarizeGrounding: honest caveat on a clean run (never silently omitted)', () => {
  const results = [checkCitation({ citationId: 'c1', claim: 'x', quotedText: 'a', sourceText: 'a b c' })];
  const summary = summarizeGrounding(results);
  assert.equal(summary.ungrounded, 0);
  assert.match(summary.caveat, /All 1 citation/);
});

test('summarizeGrounding: states the exact ungrounded count', () => {
  const results = checkCitations([
    { citationId: 'c1', claim: 'x', quotedText: 'present text', sourceText: 'present text here' },
    { citationId: 'c2', claim: 'y', quotedText: 'absent text', sourceText: 'present text here' },
  ]);
  const summary = summarizeGrounding(results);
  assert.equal(summary.total, 2);
  assert.equal(summary.grounded, 1);
  assert.equal(summary.ungrounded, 1);
  assert.match(summary.caveat, /1 of 2/);
});

test('computeCitationUsage: counts occurrences per source id, sorted descending', () => {
  const usage = computeCitationUsage(['a', 'b', 'a', 'a', 'c', 'b']);
  assert.deepEqual(usage, [
    { sourceId: 'a', count: 3 },
    { sourceId: 'b', count: 2 },
    { sourceId: 'c', count: 1 },
  ]);
});

test('mostChallengedIndex: picks the sentence index with the most challenges, never asks the model', () => {
  assert.equal(mostChallengedIndex([0, 2, 2, 1, 2]), 2);
  assert.equal(mostChallengedIndex([]), null);
});

test('extractJsonObject: parses a plain JSON object', () => {
  const result = extractJsonObject('{"a": 1, "b": "two"}');
  assert.deepEqual(result, { a: 1, b: 'two' });
});

test('extractJsonObject: parses JSON wrapped in a markdown fence', () => {
  const result = extractJsonObject('Here you go:\n```json\n{"a": 1}\n```\nHope that helps.');
  assert.deepEqual(result, { a: 1 });
});

test('extractJsonObject: falls back to a best-effort brace slice when there is stray text around raw JSON', () => {
  const result = extractJsonObject('Sure, {"a": 1} is the answer.');
  assert.deepEqual(result, { a: 1 });
});

test('extractJsonObject: returns null (never throws) on unparseable text', () => {
  assert.equal(extractJsonObject('not json at all'), null);
});

test('quoteFoundInSource: empty needle never matches', () => {
  assert.equal(quoteFoundInSource('', 'anything').found, false);
});
