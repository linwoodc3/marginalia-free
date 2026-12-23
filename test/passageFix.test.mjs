import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// From a found problem to its fix: fixes go into an exact copy (never the
// original), and "Fix this passage" asks for a rewrite of only that passage.
const work = await mkdtemp(path.join(tmpdir(), 'marginalia-passage-fix-'));
const vault = path.join(work, 'vault');
await mkdir(path.join(vault, '.obsidian', 'plugins', 'marginalia'), { recursive: true });
const entry = path.resolve('.passageFix.entry.ts');
const bundle = path.join(work, 'passageFix.cjs');
await writeFile(entry, "export * from './src/services/passageFix';\nexport { FileSystemAdapter, TFile } from 'obsidian';\n");
await esbuild.build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent',
  plugins: [{ name: 'host', setup(build) {
    build.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'host' }));
    build.onResolve({ filter: /outsideCopyIndex$/ }, () => ({ path: 'outside', namespace: 'host' }));
    build.onLoad({ filter: /.*/, namespace: 'host' }, (args) => ({ contents: args.path === 'outside'
      ? 'export async function workingCopyFor(app, p) { globalThis.copiedOutside = p; return "Marginalia/Outside files/" + require("path").basename(p); } export async function originalOf() { return null; }'
      : 'export class FileSystemAdapter { constructor(b) { this.b = b; } getBasePath() { return this.b; } } export class TFile { constructor(p) { this.path = p; } } export class Notice { constructor(t) { (globalThis.notices ??= []).push(t); } }' }));
  } }],
});
const require = createRequire(import.meta.url);
const P = require(bundle);
test.after(async () => { await rm(entry, { force: true }); await rm(work, { recursive: true, force: true }); });

/** An Obsidian app over a real folder: every file on disk is a TFile. */
const app = { vault: { configDir: '.obsidian', adapter: new P.FileSystemAdapter(vault), getAbstractFileByPath: (p) => new P.TFile(p) } };
const sha = async (file) => createHash('sha256').update(await readFile(file)).digest('hex');

test('fixes go into an exact copy beside a vault original, reused until the original changes', async () => {
  await mkdir(path.join(vault, 'Docs'), { recursive: true });
  const original = path.join(vault, 'Docs', 'Report.docx');
  await writeFile(original, Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3, 0, 255]));
  const before = await sha(original);

  const look = await P.fixingCopyFor(app, 'Docs/Report.docx', { create: false });
  assert.deepEqual(look, { vaultPath: 'Docs/Report.docx', original: 'Docs/Report.docx', created: false, isCopy: false }, 'looking does not copy');

  const made = await P.fixingCopyFor(app, 'Docs/Report.docx', { create: true });
  assert.equal(made.vaultPath, 'Docs/Report (v2).docx');
  assert.equal(made.created, true);
  assert.equal(await sha(path.join(vault, made.vaultPath)), before, 'the copy is byte-for-byte the original');
  assert.equal(await sha(original), before, 'the original is untouched');

  const again = await P.fixingCopyFor(app, 'Docs/Report.docx', { create: true });
  assert.equal(again.vaultPath, 'Docs/Report (v2).docx');
  assert.equal(again.created, false, 'reused while the original is unchanged');
  const lookAgain = await P.fixingCopyFor(app, path.join(vault, 'Docs', 'Report.docx'), { create: false });
  assert.equal(lookAgain.vaultPath, 'Docs/Report (v2).docx', 'looking at the original opens the copy the fixes went into');

  const self = await P.fixingCopyFor(app, 'Docs/Report (v2).docx', { create: true });
  assert.deepEqual([self.vaultPath, self.original, self.created], ['Docs/Report (v2).docx', 'Docs/Report.docx', false], 'a copy is fixed in place, never copied again');

  await writeFile(original, Buffer.from('changed by someone else'));
  const fresh = await P.fixingCopyFor(app, 'Docs/Report.docx', { create: true });
  assert.equal(fresh.vaultPath, 'Docs/Report (v3).docx', 'a changed original gets a new copy');
});

test('a file outside the vault is fixed in its working copy', async () => {
  const outside = path.join(work, 'elsewhere', 'Memo.docx');
  const result = await P.fixingCopyFor(app, outside, { create: false });
  assert.equal(globalThis.copiedOutside, outside);
  assert.deepEqual([result.vaultPath, result.original, result.isCopy], ['Marginalia/Outside files/Memo.docx', outside, true]);
});

test('the fix request names one passage, keeps it exact, and asks for a tracked edit block', () => {
  const prompt = P.buildPassageFixPrompt({ documentPath: 'Docs/Report (v2).docx', passage: 'The  results was   significant.', problem: 'Subject-verb agreement.', rule: 'Grammar 3.1', anchorId: 'finding-7' });
  assert.match(prompt, /Change only this passage/);
  assert.match(prompt, /Passage \(exact text on the page\): "The results was significant\."/);
  assert.match(prompt, /Rule: Grammar 3\.1/);
  const block = prompt.match(/```marginalia-edits\n([\s\S]*?)```/)[1];
  const parsed = JSON.parse(block);
  assert.equal(parsed.documentPath, 'Docs/Report (v2).docx');
  assert.equal(parsed.suggestions[0].id, 'fix-finding-7', 'the fix replaces the comment it answers');
  assert.equal(parsed.suggestions[0].original, 'The results was significant.');
});

test('a batch joins passages that share words, so no two edits touch the same text', () => {
  const outer = 'Recent purchases point to near-term action, though available evidence leaves open whether treatment requires a full closure or a partial shift delay.';
  const groups = P.groupBatchFixes([
    { passage: 'Planned Pest Event Threatens to Shutter Post Office', problem: 'Euphemism.', rule: 'No jargon', anchorId: 'finding-a' },
    { passage: outer, problem: 'Hedged.', anchorId: 'finding-b' },
    { passage: 'leaves open whether   treatment requires', problem: 'Wordy and passive.', rule: 'Active voice', anchorId: 'finding-c' },
    { passage: 'the title says next week', problem: 'Dates disagree.', anchorId: 'finding-d' },
    { passage: 'says next week but the body says Wednesday', problem: 'Same date clash.', anchorId: 'finding-e' },
  ]);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups[1], { passage: outer, problems: [{ problem: 'Hedged.' }, { problem: 'Wordy and passive.', rule: 'Active voice' }], anchorIds: ['finding-b', 'finding-c'] });
  assert.equal(groups[2].passage, 'the title says next week but the body says Wednesday', 'partly overlapping passages are joined at their shared words');
  assert.equal(P.batchFixId(groups[1]), 'fix-finding-b~finding-c');
});

test('the batch request asks for one block with one change per passage, in order, and shows a short chat line', () => {
  const groups = P.groupBatchFixes([
    { passage: 'First passage here.', problem: 'Too vague.', rule: 'Be specific', anchorId: 'finding-1' },
    { passage: 'Second passage here.', problem: 'Passive.', anchorId: 'finding-2' },
    { passage: 'Second passage', problem: 'Also wordy.', anchorId: 'finding-3' },
  ]);
  const prompt = P.buildBatchPassageFixPrompt('Docs/Report (v2).docx', groups);
  assert.match(prompt, /^Fix 2 passages in the Word document "Docs\/Report \(v2\)\.docx"\. Change only these passages/);
  assert.match(prompt, /1\. Passage \(exact text on the page\): "First passage here\."\n   Problem: Too vague\. \(Rule: Be specific\)/);
  assert.match(prompt, /2\. Passage \(exact text on the page\): "Second passage here\."\n   Problem: Passive\.\n   Problem: Also wordy\./);
  const block = JSON.parse(/```marginalia-edits\n([\s\S]*?)```/.exec(prompt)[1]);
  assert.deepEqual(block.suggestions.map((s) => [s.id, s.original]), [['fix-finding-1', 'First passage here.'], ['fix-finding-2~finding-3', 'Second passage here.']]);
  assert.equal(P.batchFixLine('Docs/Report (v2).docx', 3, 2), 'Fix 3 passages in Report (v2).docx (2 edits; overlapping passages joined)');
  assert.equal(P.batchFixLine('Docs/Report.docx', 4, 4), 'Fix 4 passages in Report.docx');
});
