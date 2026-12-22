import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const folder = await mkdtemp(path.join(tmpdir(), 'marginalia-so-what-'));
const entry = path.join(folder, 'entry.ts');
await writeFile(entry, ['src/services/soWhatCoach', 'src/services/artifactPreview', 'src/agent/viz/soWhatArtifact'].map((p) => `export * from ${JSON.stringify(path.resolve(p))};`).join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(folder, 'bundle.cjs'), loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const C = createRequire(import.meta.url)(path.join(folder, 'bundle.cjs'));
test.after(() => rm(folder, { recursive: true, force: true }));

export const practice = { artifact: 'so-what-practice', id: 'review-delay', basis: { read: ['User’s account; no source checked'] }, data: {
  event: 'The review team now asks for two extra approvals.', audience: 'Me, preparing a client delivery', question: 'Will the extra approvals affect the delivery date?',
  options: [{ claim: 'Reviews could take longer', mechanism: 'Two more people must approve before delivery.', test: 'Check whether the approvals are sequential and how long they took.' }, { claim: 'The date may not change', mechanism: 'Approvals might run in parallel within the existing review window.', test: 'Check the workflow and remaining schedule slack.' }],
  draft: 'The new review process could delay my client delivery.', feedback: 'Explain how the added approvals affect the schedule.',
  evidence: ['User-reported: two extra approvals. No workflow or timing data supplied.'], unknowns: ['Sequential or parallel approvals?'], next_question: 'How would these approvals change the time needed before delivery?',
} };

test('quick start keeps coaching optional context and requested worked example distinct', () => {
  const input = { event: ' Review changed ', audience: '', draft: '', evidence: '', mode: 'coach' };
  assert.throws(() => C.soWhatPrompt({ ...input, event: '  ' }), /Add a change/);
  assert.match(C.soWhatPrompt(input), /before supplying a finished answer/);
  assert.match(C.soWhatPrompt({ ...input, mode: 'show' }), /worked example/);
  assert.match(C.SO_WHAT_GUIDANCE, /not infer or score the person/);
});

test('working hypotheses and unknowns stay visible; original wording is preserved and escaped', () => {
  const out = C.buildVersion({ value: practice });
  assert.equal(out.ok, true);
  assert.equal(out.version.problem, undefined);
  assert.equal(out.version.built.typeLabel, 'So-what practice');
  assert.equal(out.version.built.autoSave, false);
  assert.match(out.version.html, /Hypothesis/);
  assert.match(out.version.html, /No workflow or timing data/);
  const injection = C.buildVersion({ value: { ...practice, data: { ...practice.data, draft: '<img src=x onerror=alert(1)>' } } });
  assert.doesNotMatch(injection.version.html, /<img src=x/);
  assert.match(injection.version.html, /&lt;img/);
  const minimal = C.soWhatBuilder.build({ event: 'A change', question: 'Does it matter?' });
  assert.match(JSON.stringify(minimal), /No supporting evidence supplied/);
  assert.throws(() => C.soWhatBuilder.build({ ...practice.data, options: [{ claim: 'It matters', mechanism: 'Something changes' }] }), /test/);
});

test('revisions use existing preview versions and keep user attempt separate from coach suggestion', () => {
  const threads = new Map();
  const first = C.buildVersion({ value: practice }).version;
  const second = C.buildVersion({ value: { ...practice, data: { ...practice.data, revision: 'If approvals run sequentially, two extra reviews could reduce my delivery buffer; I need timing data before changing the client date.' } } }).version;
  C.addVersion(threads, 'review-delay', first);
  const revised = C.addVersion(threads, 'review-delay', second);
  assert.equal(revised.thread.versions.length, 2);
  assert.match(second.html, /Coach’s suggested revision/);
  assert.match(second.html, /The new review process could delay my client delivery/);
});
