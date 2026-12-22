import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// Markdown → Word → back (src/services/wordRoundTrip.ts): proposals, never a silent overwrite.
const dir = await mkdtemp(path.join(tmpdir(), 'word-round-trip-'));
await writeFile(path.join(dir, 'entry.ts'), `export * from ${JSON.stringify(path.resolve('src/services/wordRoundTrip.ts'))};`);
await esbuild.build({ entryPoints: [path.join(dir, 'entry.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'w.cjs'), logLevel: 'silent', external: ['obsidian', 'electron'] });
const W = createRequire(import.meta.url)(path.join(dir, 'w.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const NOTE = `---
marginalia: brag-sheet
person: Jordan Lee
fiscal_year: FY2026
---
# Brag sheet FY2026 · Jordan Lee

## Goals
- **G1 Ship the Q4 planning model** — measure: board approves by Nov 14
- **G2 Grow as a briefer** — measure: lead three program briefs

## Entries
### 2026-10-03 · Delivered · G1
Got Legal and Finance to agree on the planning timeline in one meeting; the board date held.
Evidence: [email: "Timeline agreed"](https://mail.example/msg/abc)
Episode: ep:q4pl
<!-- brag:k3j2a1 -->

### 2026-09-28 · Praise · G2
Sam: "That brief was the clearest we've had all year." <!-- brag:m4n5b6 -->

| Week | Hours |
| --- | --- |
| Sep 29 | 41 |
`;

/** Rewrites Word's paragraphs as a person would: given the exported file, change, add or drop paragraphs. */
async function editDocx(bytes, edit) {
  const zip = await JSZip.loadAsync(bytes);
  let xml = await zip.file('word/document.xml').async('string');
  xml = edit(xml);
  zip.file('word/document.xml', xml);
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('a note sent to Word and brought back unchanged proposes nothing', async () => {
  const docx = await W.noteToDocx(NOTE);
  const word = await W.docxParagraphs(docx);
  assert.deepEqual(word, W.baseOf(NOTE));
  assert.deepEqual(W.proposeChanges(W.baseOf(NOTE), word), []);
});

test('edits in Word come back as proposals; only accepted ones are written; front matter, ids and tables stay', async () => {
  const docx = await W.noteToDocx(NOTE);
  const edited = await editDocx(docx, (xml) => xml
    .replace('the board date held.', 'the board date held and the model shipped on time.')
    .replace(/<w:p\b(?:(?!<w:p\b)[\s\S])*?Sam: (?:(?!<\/w:p>)[\s\S])*?<\/w:p>/, '')); // dropped the praise paragraph
  const base = W.baseOf(NOTE);
  const props = W.proposeChanges(base, await W.docxParagraphs(edited));
  assert.equal(W.applyChanges(NOTE, props, new Set()), NOTE, 'leaving every proposal unchecked preserves the note byte for byte');
  assert.equal(W.applyChanges(NOTE, [props[0]], new Set([props[0].id])), NOTE.replace('the board date held.', 'the board date held and the model shipped on time.'), 'one accepted edit changes only those words');
  assert.deepEqual(props.map((p) => p.kind), ['change', 'remove']);
  assert.match(props[0].text, /model shipped on time\./);
  const both = W.applyChanges(NOTE, props, new Set(props.map((p) => p.id)));
  assert.ok(both.startsWith('---\nmarginalia: brag-sheet\nperson: Jordan Lee\nfiscal_year: FY2026\n---\n'), 'front matter kept');
  assert.match(both, /the board date held and the model shipped on time\.\nEvidence: \[email: "Timeline agreed"\]\(https:\/\/mail\.example\/msg\/abc\)\nEpisode: ep:q4pl\n<!-- brag:k3j2a1 -->/, 'only the changed words move: the link, line breaks and hidden id stay');
  assert.match(both, /<!-- brag:m4n5b6 -->/, 'a removed paragraph never loses its id');
  assert.doesNotMatch(both, /clearest we've had/);
  assert.match(both, /\| Sep 29 \| 41 \|/, 'tables are left alone');
  const one = W.applyChanges(NOTE, props, new Set([props[1].id]));
  assert.doesNotMatch(one, /shipped on time/, 'a change left unaccepted is not written');
});

test('a paragraph added in Word, a heading and a list item edited, and tracked changes read as proposals', async () => {
  const docx = await W.noteToDocx(NOTE);
  const edited = await editDocx(docx, (xml) => xml
    .replace('Grow as a briefer', 'Grow as a senior briefer')
    .replace(/(<w:p\b(?:(?!<w:p\b)[\s\S])*?Entries<\/w:t>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>)/, '$1<w:p><w:r><w:t>Added in Word.</w:t></w:r></w:p>')
    .replace('in one meeting', '<w:del><w:r><w:delText>in one meeting</w:delText></w:r></w:del><w:ins><w:r><w:t>in two meetings</w:t></w:r></w:ins>'));
  const props = W.proposeChanges(W.baseOf(NOTE), await W.docxParagraphs(edited));
  const md = W.applyChanges(NOTE, props, new Set(props.map((p) => p.id)));
  assert.match(md, /^- \*\*G2 Grow as a senior briefer\*\* — measure: lead three program briefs$/m, 'a list item keeps its marker and emphasis');
  assert.match(md, /## Entries\n\nAdded in Word\.\n\n### 2026-10-03/);
  assert.match(md, /in two meetings/);
  assert.doesNotMatch(md, /in one meeting/);
});

test('Word text is read safely: entities decoded, not executed; not a Word file is refused', async () => {
  const docx = await W.noteToDocx('A & B <tag> "quote"\n');
  assert.deepEqual(await W.docxParagraphs(docx), ['A & B <tag> "quote"']);
  await assert.rejects(W.docxParagraphs(await new JSZip().file('x.txt', 'x').generateAsync({ type: 'nodebuffer' })), /not a Word document/);
});

test('Word copy can be reopened, reviewed and brought back with a backup', async () => {
  const source = path.join(dir, 'brag.md');
  const states = path.join(dir, 'states');
  const drafts = path.join(dir, 'drafts');
  await writeFile(source, NOTE);
  const draft = await W.openWordDraft(source, states, drafts, dir);
  assert.equal((await W.openWordDraft(source, states, drafts, dir)).wordPath, draft.wordPath, 'opening again never overwrites edits in Word');
  const changed = await editDocx(await readFile(draft.wordPath), xml => xml.replace('the board date held.', 'the board date held and the model shipped.'));
  await writeFile(draft.wordPath, changed);
  const review = await W.prepareWordImport(source, states, drafts);
  assert.equal(review.proposals.length, 1);
  const accepted = await W.acceptedWordChanges(review, new Set([review.proposals[0].id]), states, drafts);
  assert.equal(await readFile(accepted.backupPath, 'utf8'), NOTE);
  assert.match(accepted.markdown, /board date held and the model shipped\./);
  await writeFile(source, accepted.markdown);
  await W.markWordChangesSaved(review.state, accepted.markdown, states);
  assert.deepEqual((await W.prepareWordImport(source, states, drafts)).proposals, []);
});

test('changing the note or Word copy during review stops the import', async () => {
  const source = path.join(dir, 'stale.md');
  const states = path.join(dir, 'stale-states');
  const drafts = path.join(dir, 'stale-drafts');
  await writeFile(source, '# One\n');
  const draft = await W.openWordDraft(source, states, drafts, dir);
  const review = await W.prepareWordImport(source, states, drafts);
  await writeFile(source, '# Another\n');
  await assert.rejects(W.prepareWordImport(source, states, drafts), /note changed/);
  await assert.rejects(W.acceptedWordChanges(review, new Set(), states, drafts), /changed/);
  await writeFile(source, '# One\n');
  await writeFile(draft.wordPath, await W.noteToDocx('# Changed in Word\n'));
  await assert.rejects(W.acceptedWordChanges(review, new Set(), states, drafts), /changed/);
});

test('a note Word cannot bring back safely is refused before it makes a copy', async () => {
  const source = path.join(dir, 'code.md');
  const states = path.join(dir, 'code-states');
  const drafts = path.join(dir, 'code-drafts');
  await writeFile(source, '# Title\n\n```js\nconst x = 1;\n```\n');
  await assert.rejects(W.openWordDraft(source, states, drafts, dir), /cannot safely bring back/);
});
