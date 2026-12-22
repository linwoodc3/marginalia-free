import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The Review findings panel: what its headline and subtitle say, and when a
// review counts as a new round to compare against.
const bundlePath = path.resolve('.findingsPanel.test.cjs');
const entryPath = path.resolve('.findingsPanel.entry.ts');
const electronStubPath = path.resolve('.findingsPanel-electron-stub.test.cjs');
const obsidianStubPath = path.resolve('.findingsPanel-obsidian-stub.test.cjs');
await writeFile(entryPath, "export { findingsHeadline, findingsSubtitle, summarizeFindings, sameFindingsRound, sameReviewedDocument, compareFindingsRound, findingGist } from './src/previewView';\n");
await writeFile(electronStubPath, 'module.exports = { shell: { showItemInFolder() {}, openPath() {} } };\n');
await writeFile(obsidianStubPath, 'class C {}\nmodule.exports = { FileSystemAdapter: C, Modal: C, FuzzySuggestModal: C, Notice: C, TFile: C, ItemView: C, WorkspaceLeaf: C, MarkdownRenderer: {}, setIcon() {} };\n');
await esbuild.build({
  entryPoints: [entryPath], bundle: true, platform: 'node', format: 'cjs', target: 'node20',
  alias: { electron: electronStubPath, obsidian: obsidianStubPath },
  external: ['../main', './main', 'sql.js'], loader: { '.ttf': 'base64' }, outfile: bundlePath, logLevel: 'silent',
});
const require = createRequire(import.meta.url);
const { findingsHeadline, findingsSubtitle, summarizeFindings, sameFindingsRound, sameReviewedDocument, compareFindingsRound, findingGist } = require(bundlePath);

test.after(async () => {
  for (const file of [bundlePath, entryPath, electronStubPath, obsidianStubPath]) await rm(file, { force: true });
});

const doc = '/vault/Outside files/Chiefs draft.docx';
const f = (id, testType, status, extra = {}) => ({ id, testType, status, standard: `Rule ${id}`, source: 'House convention', detail: `Detail ${id}.`, documentPath: doc, ...extra });
const round = [
  f('a', 'conformance', 'fail'), f('b', 'conformance', 'pass'),
  f('c', 'inquiry', 'fail'), f('d', 'inquiry', 'open'), f('e', 'execution', 'pass'),
];
const none = { fixed: 0, regressed: 0, stillFailing: 0, newChecks: 0 };

test('a first review says how many checks need the writer, not "No change"', () => {
  assert.equal(findingsHeadline(summarizeFindings(round), false, none), '3 of 5 checks need you');
});

test('the subtitle starts with the argument, then counts what is left', () => {
  assert.equal(findingsSubtitle(summarizeFindings(round), round), 'Start with the argument: 2 to fix, then 1 more.');
  const styleOnly = [f('a', 'conformance', 'fail'), f('c', 'inquiry', 'pass')];
  assert.equal(findingsSubtitle(summarizeFindings(styleOnly), styleOnly), 'Start with the house rules: 1 to fix.');
  const clean = [f('a', 'conformance', 'pass')];
  assert.equal(findingsSubtitle(summarizeFindings(clean), clean), '1 check, nothing to fix.');
});

test('reopening the same review is not a new round', () => {
  assert.equal(sameFindingsRound(round, [...round].reverse()), true);
  assert.equal(sameFindingsRound(round, round.map((x) => (x.id === 'a' ? { ...x, status: 'pass' } : x))), false);
});

test('a fixed copy (v2) of the same document is compared; a different document is not', () => {
  const v2 = round.map((x) => ({ ...x, documentPath: '/vault/Outside files/Chiefs draft (v2).docx' }));
  assert.equal(sameReviewedDocument(round, v2), true);
  const other = round.map((x) => ({ ...x, documentPath: '/vault/Other memo.docx' }));
  assert.equal(sameReviewedDocument(round, other), false);
});

test('a second round on the same document reports what was fixed', () => {
  const after = round.map((x) => (x.id === 'c' ? { ...x, status: 'pass' } : x));
  const cmp = compareFindingsRound(round, after);
  assert.equal(cmp.get('c'), 'fixed');
  assert.equal(findingsHeadline(summarizeFindings(after), true, { fixed: 1, regressed: 0, stillFailing: 2, newChecks: 0 }), '1 fixed, 2 still failing');
});

test('a closed row shows the problem, not the round status', () => {
  assert.equal(findingGist("Re-check: unchanged. 'That' still follows the note, and 'the fixes' refers to nothing."), "'That' still follows the note, and 'the fixes' refers to nothing.");
  assert.equal(findingGist('New. The two 3-point wins are W2 and W4.'), 'The two 3-point wins are W2 and W4.');
  assert.equal(findingGist('Re-check, partly fixed: the first four paragraphs now split their ideas.'), 'the first four paragraphs now split their ideas.');
  assert.equal(findingGist('The 70-yard cutoff was chosen to fit the record. More.'), 'The 70-yard cutoff was chosen to fit the record.');
});
