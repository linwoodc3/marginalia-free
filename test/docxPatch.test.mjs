import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import JSZip from 'jszip';
import { Document, Packer, Paragraph } from 'docx';

const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-patch-test-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
for (const [entry, out] of [['src/docTools/docxPatch.ts', 'patch.cjs'], ['src/docTools/wordReviewMarkup.ts', 'markup.cjs']]) {
  buildSync({ entryPoints: [entry], outfile: path.join(dir, out), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
}
const { patchDocx } = (await import(pathToFileURL(path.join(dir, 'patch.cjs')).href)).default;
const { readWordReviewMarkup } = (await import(pathToFileURL(path.join(dir, 'markup.cjs')).href)).default;
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// 0 mixed formatting, 1 footnote + link, 2 someone else's tracked replacement,
// 3 commented paragraph, 4 citation field, 5 list item with section break.
const body = [
  '<w:p><w:pPr><w:pStyle w:val="BodyText"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia"/></w:rPr><w:t xml:space="preserve">Taxes rose </w:t></w:r><w:r><w:rPr><w:rFonts w:ascii="Georgia"/><w:b/></w:rPr><w:t>sharply</w:t></w:r><w:r><w:rPr><w:rFonts w:ascii="Georgia"/></w:rPr><w:t xml:space="preserve"> in 2024.</w:t></w:r></w:p>',
  '<w:p><w:r><w:t xml:space="preserve">See the </w:t></w:r><w:hyperlink r:id="rId99" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t>county report</w:t></w:r></w:hyperlink><w:r><w:t>.</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p>',
  '<w:p><w:r><w:t xml:space="preserve">Growth was </w:t></w:r><w:del w:id="40" w:author="Ana" w:date="2026-10-01T00:00:00Z"><w:r><w:delText>fast</w:delText></w:r></w:del><w:ins w:id="41" w:author="Ana" w:date="2026-10-01T00:00:00Z"><w:r><w:t>steady</w:t></w:r></w:ins><w:r><w:t>.</w:t></w:r></w:p>',
  '<w:p><w:commentRangeStart w:id="3"/><w:r><w:t>Check this claim.</w:t></w:r><w:commentRangeEnd w:id="3"/><w:r><w:commentReference w:id="3"/></w:r></w:p>',
  '<w:p><w:r><w:t xml:space="preserve">As noted </w:t></w:r><w:fldSimple w:instr=" CITATION Smith26 "><w:r><w:t>(Smith 2026)</w:t></w:r></w:fldSimple><w:r><w:t>.</w:t></w:r></w:p>',
  '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:sectPr/></w:pPr><w:r><w:t>First item</w:t></w:r></w:p>',
].join('');

async function fixture(name) {
  const zip = await JSZip.loadAsync(await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('x')] }] })));
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${body}<w:sectPr/></w:body></w:document>`);
  zip.file('word/comments.xml', `<w:comments xmlns:w="${W}"><w:comment w:id="3" w:author="Lee" w:date="2026-10-02T00:00:00Z"><w:p><w:r><w:t>Source?</w:t></w:r></w:p></w:comment></w:comments>`);
  zip.file('word/footnotes.xml', `<w:footnotes xmlns:w="${W}"><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> County data, 2025.</w:t></w:r></w:p></w:footnote></w:footnotes>`);
  zip.file('word/header1.xml', `<w:hdr xmlns:w="${W}"><w:p><w:r><w:t>Policy brief</w:t></w:r></w:p></w:hdr>`);
  const file = path.join(dir, name);
  writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));
  return file;
}
const docParas = (markup) => markup.paragraphs.filter((p) => p.part === 'word/document.xml');
const visible = (markup, i) => docParas(markup)[i].runs.filter((r) => r.type !== 'del').map((r) => r.text).join('');
const original = ['Taxes rose sharply in 2024.', 'See the county report.', 'Growth was steady.', 'Check this claim.', 'As noted (Smith 2026).', 'First item'];

async function patch(name, args) {
  const inputPath = await fixture(name);
  const outputPath = inputPath.replace('.docx', '-out.docx');
  await patchDocx({ inputPath, outputPath, sourceHash: sha(inputPath), author: 'Pat', track: false, ...args });
  const docXml = await (await JSZip.loadAsync(readFileSync(outputPath))).file('word/document.xml').async('text');
  return { inputPath, outputPath, docXml, markup: await readWordReviewMarkup(outputPath) };
}

async function sameParts(a, b, except) {
  const za = await JSZip.loadAsync(readFileSync(a)); const zb = await JSZip.loadAsync(readFileSync(b));
  for (const [name, part] of Object.entries(za.files)) {
    if (part.dir || except.includes(name)) continue;
    assert((await part.async('nodebuffer')).equals(await zb.file(name).async('nodebuffer')), `${name} changed`);
  }
}

test('reader sees the same visible text the editor aligns to', async () => {
  const markup = await readWordReviewMarkup(await fixture('read.docx'));
  assert.deepEqual(docParas(markup).map((_, i) => visible(markup, i)), original);
  assert.equal(docParas(markup)[2].runs.find((r) => r.type === 'ins').id, '41');
  assert.deepEqual(markup.dropsOnSave.sort(), ['fields such as citations, page numbers and tables of contents', 'footnotes'].sort());
});

test('untracked edit keeps each run’s formatting and leaves the rest of the file byte-identical', async () => {
  const { inputPath, outputPath, docXml, markup } = await patch('plain.docx', {
    paragraphs: [{ index: 0, original: original[0], base: 'Taxes rose very sharply in 2025.', final: 'Taxes rose very sharply in 2025.' }],
  });
  assert.equal(visible(markup, 0), 'Taxes rose very sharply in 2025.');
  assert.match(docXml, /<w:b\/><\/w:rPr><w:t>sharply<\/w:t>/);
  assert.match(docXml, /BodyText/);
  assert.doesNotMatch(docXml, /w:author="Pat"/);
  for (let i = 1; i < original.length; i++) assert.equal(visible(markup, i), original[i]);
  await sameParts(inputPath, outputPath, ['word/document.xml']);
});

test('tracked edits become real Word revisions next to an existing reviewer’s', async () => {
  // Replace "rose" with "climbed" and insert "local " before "Taxes" — tracked.
  const base = 'Taxes rose sharply in 2024.';
  const { docXml, markup } = await patch('tracked.docx', {
    track: true,
    paragraphs: [{ index: 0, original: original[0], base, final: 'local Taxes climbed sharply in 2024.', tracked: [{ type: 'ins', start: 0, text: 'local ' }, { type: 'del', start: 6, end: 10 }, { type: 'ins', start: 10, text: 'climbed' }] }],
  });
  assert.equal(visible(markup, 0), 'local Taxes climbed sharply in 2024.');
  const runs = docParas(markup)[0].runs;
  assert.deepEqual(runs.filter((r) => r.type).map((r) => [r.type, r.text, r.author]), [['ins', 'local ', 'Pat'], ['del', 'rose', 'Pat'], ['ins', 'climbed', 'Pat']]);
  assert.match(docXml, /<w:del [^>]*w:author="Pat"[^>]*><w:r><w:rPr><w:rFonts w:ascii="Georgia"\/><\/w:rPr><w:delText xml:space="preserve">rose<\/w:delText>/);
  assert.match(docXml, /w:author="Ana"/, 'the other reviewer’s revisions stay');
});

test('accepting and rejecting someone else’s change resolves it in place', async () => {
  const accepted = await patch('accept.docx', { paragraphs: [{ index: 2, original: original[2], decisions: [{ id: '40', accept: true }, { id: '41', accept: true }], base: 'Growth was steady.', final: 'Growth was steady.' }] });
  assert.doesNotMatch(accepted.docXml, /w:author="Ana"/);
  assert.equal(visible(accepted.markup, 2), 'Growth was steady.');
  const rejected = await patch('reject.docx', { paragraphs: [{ index: 2, original: original[2], decisions: [{ id: '40', accept: false }, { id: '41', accept: false }], base: 'Growth was fast.', final: 'Growth was fast.' }] });
  assert.equal(visible(rejected.markup, 2), 'Growth was fast.');
  assert.doesNotMatch(rejected.docXml, /delText/);
});

test('editing around a footnote, link and citation keeps them', async () => {
  const { inputPath, outputPath, docXml, markup } = await patch('notes.docx', {
    paragraphs: [
      { index: 1, original: original[1], base: 'Read the county report now.', final: 'Read the county report now.' },
      { index: 4, original: original[4], base: 'As shown (Smith 2026).', final: 'As shown (Smith 2026).' },
    ],
  });
  assert.equal(visible(markup, 1), 'Read the county report now.');
  assert.match(docXml, /<w:footnoteReference w:id="2"\/>/);
  assert.match(docXml, /<w:hyperlink [^>]*><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t>county report<\/w:t>/);
  assert.match(docXml, /w:instr=" CITATION Smith26 "/);
  await sameParts(inputPath, outputPath, ['word/document.xml']);
});

test('formatting, comments, Enter and new paragraphs are written into the original structure', async () => {
  const { docXml, markup } = await patch('structure.docx', {
    track: true,
    paragraphs: [
      { index: 0, original: original[0], base: original[0], final: original[0], formats: [{ start: 0, end: 5, italics: true, color: 'C00000' }], comments: [{ id: 'n1', start: 11, end: 18 }], splits: [11] },
    ],
    newParagraphs: [{ after: 5, text: 'Second item', listItem: true }],
    newComments: [{ id: 'n1', author: 'Pat', text: 'Cite the county data.' }],
    deleteComments: ['3'],
  });
  assert.equal(visible(markup, 0), 'Taxes rose ');
  assert.equal(visible(markup, 1), 'sharply in 2024.');
  assert.match(docXml, /<w:rFonts w:ascii="Georgia"\/><w:i\/><w:iCs\/><w:color w:val="C00000"\/><w:rPrChange [^>]*w:author="Pat"[^>]*><w:rPr><w:rFonts w:ascii="Georgia"\/><\/w:rPr><\/w:rPrChange><\/w:rPr><w:t[^>]*>Taxes<\/w:t>/, 'tracked formatting keeps the old properties');
  assert.match(docXml, /<w:p><w:pPr><w:pStyle w:val="BodyText"\/><\/w:pPr><w:commentRangeStart w:id="(\d+)"\/><w:r><w:rPr><w:rFonts w:ascii="Georgia"\/><w:b\/><\/w:rPr><w:t>sharply<\/w:t><\/w:r><w:commentRangeEnd w:id="\1"\/>/, 'the comment wraps exactly the word it was added to');
  assert.equal((docXml.match(/BodyText/g) ?? []).length, 2, 'the split keeps the paragraph style');
  assert.equal((docXml.match(/<w:numId w:val="1"\/>/g) ?? []).length, 2, 'the new list item stays in the list');
  assert.equal((docXml.match(/<w:sectPr\/>/g) ?? []).length, 2, 'the section break is not duplicated');
  assert.doesNotMatch(docXml, /w:id="3"/);
  assert.deepEqual(markup.comments.map((c) => [c.author, c.text]), [['Pat', 'Cite the county data.']]);
  assert.match(markup.comments[0].location, /Paragraph 2/);
});

test('a document changed elsewhere, or edits that do not match, save nothing', async () => {
  const inputPath = await fixture('stale.docx');
  const outputPath = inputPath.replace('.docx', '-out.docx');
  await assert.rejects(patchDocx({ inputPath, outputPath, sourceHash: 'old', author: 'Pat', track: false, paragraphs: [] }), /changed in another app/);
  await assert.rejects(patchDocx({ inputPath, outputPath, sourceHash: sha(inputPath), author: 'Pat', track: false, paragraphs: [{ index: 0, original: 'Something else', base: 'x', final: 'x' }] }), /Could not match/);
});

test('joining paragraphs: untracked merges in place, tracked marks the paragraph mark deleted', async () => {
  const merged = await patch('join.docx', { joins: [{ into: 3, from: 4 }] });
  assert.equal(visible(merged.markup, 3), 'Check this claim.As noted (Smith 2026).');
  assert.equal(docParas(merged.markup).length, original.length - 1);
  assert.match(merged.docXml, /w:instr=" CITATION Smith26 "/, 'the joined paragraph keeps its field');
  const tracked = await patch('join-tracked.docx', { joins: [{ into: 3, from: 4, tracked: true }] });
  assert.equal(docParas(tracked.markup).length, original.length);
  assert.equal(docParas(tracked.markup)[3].mark.type, 'del');
  assert.equal(docParas(tracked.markup)[3].mark.author, 'Pat');
});

test('line breaks and tracked formatting are real Word markup', async () => {
  const { docXml, markup } = await patch('breaks.docx', {
    track: true,
    paragraphs: [{ index: 0, original: original[0], base: original[0], final: 'Taxes rose sharply\nin 2024.', tracked: [{ type: 'del', start: 18, end: 19 }, { type: 'ins', start: 19, text: '\n' }], formats: [{ start: 0, end: 5, bold: true }] }],
  });
  assert.equal(visible(markup, 0), 'Taxes rose sharply\nin 2024.');
  assert.match(docXml, /<w:ins [^>]*><w:r>(<w:rPr>[\s\S]*?<\/w:rPr>)?<w:br\/><\/w:r><\/w:ins>/);
  assert.match(docXml, /<w:b\/><w:bCs\/><w:rPrChange [^>]*w:author="Pat"[^>]*><w:rPr><w:rFonts w:ascii="Georgia"\/><\/w:rPr><\/w:rPrChange>/);
  assert.equal(docParas(markup)[0].formats[0].author, 'Pat');
});

test('accepting or rejecting formatting and paragraph-mark revisions', async () => {
  const first = await patch('fmt.docx', { track: true, paragraphs: [{ index: 0, original: original[0], base: original[0], final: original[0], formats: [{ start: 0, end: 5, italics: true }], splits: [{ at: 11, tracked: true }] }] });
  writeFileSync(path.join(dir, 'fmt2.docx'), readFileSync(first.outputPath));
  const ids = { format: docParas(first.markup)[0].formats[0].id, mark: docParas(first.markup)[0].mark.id };
  const input = path.join(dir, 'fmt2.docx');
  const out = path.join(dir, 'fmt2-out.docx');
  // Reject the italics, accept the split.
  await patchDocx({ inputPath: input, outputPath: out, sourceHash: sha(input), author: 'Pat', track: false, paragraphs: [{ index: 0, original: 'Taxes rose ', decisions: [{ id: ids.format, accept: false }, { id: ids.mark, accept: true }], base: 'Taxes rose ', final: 'Taxes rose ' }] });
  const xmlOut = await (await JSZip.loadAsync(readFileSync(out))).file('word/document.xml').async('text');
  assert.doesNotMatch(xmlOut, /<w:i\/>|rPrChange|w:author="Pat"|<w:rPr\/>/);
  const m = await readWordReviewMarkup(out);
  assert.equal(visible(m, 0), 'Taxes rose ');
  assert.equal(visible(m, 1), 'sharply in 2024.');
});

test('footnote text is edited in footnotes.xml; the body is untouched', async () => {
  const { inputPath, outputPath, markup } = await patch('note.docx', { paragraphs: [{ part: 'word/footnotes.xml', index: 0, original: ' County data, 2025.', base: ' County data, 2025, table 3.', final: ' County data, 2025, table 3.' }] });
  const note = markup.paragraphs.find((p) => p.part === 'word/footnotes.xml');
  assert.equal(note.runs.map((r) => r.text).join(''), ' County data, 2025, table 3.');
  await sameParts(inputPath, outputPath, ['word/footnotes.xml']);
});

test('lists, spacing, text boxes, tables and pictures are added to the original document', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const { inputPath, outputPath, docXml } = await patch('blocks.docx', {
    paragraphs: [{ index: 3, original: original[3], base: original[3], final: original[3], pieceProps: [{ list: 'bullet', lineSpacing: 1.5 }] }],
    newParagraphs: [
      { after: 3, text: 'Boxed note', props: { textbox: true } },
      { after: 3, text: '', table: [['Year', 'Tax'], ['2024', '$4,640']] },
      { after: 3, text: '', image: { base64: png, format: 'png', widthPx: 120, heightPx: 80 } },
    ],
  });
  assert.match(docXml, /<w:p><w:pPr><w:numPr><w:ilvl w:val="0"\/><w:numId w:val="\d+"\/><\/w:numPr><w:spacing w:line="360" w:lineRule="auto"\/><\/w:pPr><w:commentRangeStart/);
  assert.match(docXml, /<w:pBdr>[\s\S]*<w:shd [^>]*w:fill="F2F2F2"\/>[\s\S]*Boxed note/);
  assert.match(docXml, /Boxed note[\s\S]*<w:tbl>[\s\S]*\$4,640[\s\S]*<\/w:tbl>[\s\S]*<a:blip r:embed="rId\d+"\/>/, 'new blocks keep page order');
  const zip = await JSZip.loadAsync(readFileSync(outputPath));
  assert(Object.keys(zip.files).some((n) => /^word\/media\/marginalia-.*\.png$/.test(n)));
  assert.match(await zip.file('[Content_Types].xml').async('text'), /Extension="png"/);
  assert.match(await zip.file('word/numbering.xml').async('text'), /w:val="bullet"/);
  await sameParts(inputPath, outputPath, ['word/document.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml']);
});

test('replacing a table and caption with a picture saves the new figure in place', async () => {
  const inputPath = await fixture('replace-table.docx');
  const zip = await JSZip.loadAsync(readFileSync(inputPath));
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Before</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Old row one</w:t></w:r></w:p><w:p/></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Old row two</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Table 1. Old caption</w:t></w:r></w:p><w:p><w:r><w:t>After</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`);
  writeFileSync(inputPath, await zip.generateAsync({ type: 'nodebuffer' }));
  const image = { base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', format: 'png', widthPx: 120, heightPx: 80 };
  const outputPath = inputPath.replace('.docx', '-out.docx');
  await patchDocx({ inputPath, outputPath, sourceHash: sha(inputPath), author: 'Pat', track: true,
    newParagraphs: [{ after: 0, text: '', image }, { after: 0, text: 'Figure 1. New caption' }],
    replacedBlocks: [{ kind: 'table', indexes: [1, 3] }, { kind: 'paragraph', indexes: [4] }],
  });
  const result = await JSZip.loadAsync(readFileSync(outputPath));
  const docXml = await result.file('word/document.xml').async('text');
  assert.match(docXml, /Before[\s\S]*<a:blip r:embed="rId\d+"\/>[\s\S]*Figure 1\. New caption[\s\S]*After/);
  assert.doesNotMatch(docXml, /Old row|Old caption|<w:tbl>/);
  await sameParts(inputPath, outputPath, ['word/document.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml']);
  await assert.rejects(patchDocx({ inputPath, outputPath: inputPath.replace('.docx', '-bad.docx'), sourceHash: sha(inputPath), author: 'Pat', track: true,
    replacedBlocks: [{ kind: 'table', indexes: [1] }],
  }), /contains content the editor could not match/);
});

test('a new figure after an existing table stays in the document body', async () => {
  const inputPath = await fixture('after-table.docx');
  const zip = await JSZip.loadAsync(readFileSync(inputPath));
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Old table</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>After</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`);
  writeFileSync(inputPath, await zip.generateAsync({ type: 'nodebuffer' }));
  const outputPath = inputPath.replace('.docx', '-out.docx');
  await patchDocx({ inputPath, outputPath, sourceHash: sha(inputPath), author: 'Pat', track: false,
    newParagraphs: [{ after: 0, text: 'New figure', bodyBlock: true }],
  });
  const docXml = await (await JSZip.loadAsync(readFileSync(outputPath))).file('word/document.xml').async('text');
  assert.match(docXml, /<\/w:tbl><w:p>[^]*New figure[^]*<w:p><w:r><w:t>After/);
});
