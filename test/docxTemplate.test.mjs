import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';
import JSZip from 'jszip';
import { AlignmentType, Document, Footer, Header, Packer, Paragraph, TextRun } from 'docx';

// Word output goes into the organization's own template (its styles, header,
// footer and logo kept exactly), or into a copy of someone's document as
// tracked changes they accept or reject. Neither the template nor the
// original is ever changed.
const dir = await mkdtemp(path.join(tmpdir(), 'docx-template-'));
const bundle = path.join(dir, 'doc-tools.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: bundle, logLevel: 'silent' });
test.after(() => rm(dir, { recursive: true, force: true }));

// The tool's own behaviour, not the agent's: an agent shell (MARGINALIA_KEEP_ORIGINALS,
// MARGINALIA_ORGANIZE_ROOT) would redirect outputs before the tool's own checks run.
const toolEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['MARGINALIA_KEEP_ORIGINALS', 'MARGINALIA_ORGANIZE_ROOT', 'MARGINALIA_MANAGED_WORD_TEMPLATE'].includes(k)));
async function run(subcommand, args, env = {}) {
  const argsPath = path.join(dir, `${subcommand}-${Math.random().toString(36).slice(2)}.json`);
  await writeFile(argsPath, JSON.stringify(args));
  try { return JSON.parse(execFileSync('node', [bundle, subcommand, argsPath], { encoding: 'utf8', env: { ...toolEnv, ...env } }).trim().split('\n').at(-1)); }
  catch (err) { return JSON.parse(String(err.stdout).trim().split('\n').at(-1)); }
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
const part = async (file, name) => (await JSZip.loadAsync(await readFile(file))).file(name)?.async('string');

// An organization template: its own heading and list styles, a header with the title, a fixed footer, a cover line and a body placeholder.
async function makeTemplate(file, { dotx = false } = {}) {
  const doc = new Document({
    styles: { paragraphStyles: [
      { id: 'AcmeHeading1', name: 'heading 1', basedOn: 'Normal', run: { font: 'Georgia', size: 36, color: '1F3864', bold: true } },
      { id: 'AcmeBullet', name: 'List Bullet', basedOn: 'Normal', paragraph: { indent: { left: 360 } } },
      { id: 'AcmeQuote', name: 'Quote', basedOn: 'Normal', run: { italics: true } },
    ] },
    sections: [{
      headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun('ACME · '), new TextRun('{{Title}}')] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun('ACME Confidential')] })] }) },
      children: [new Paragraph({ children: [new TextRun({ text: '{{Title}}', bold: true, size: 48 })] }), new Paragraph('Prepared by {{Author}} for {{Audience}}'), new Paragraph('{{body}}')],
    }],
  });
  let bytes = await Packer.toBuffer(doc);
  if (dotx) {
    const zip = await JSZip.loadAsync(bytes);
    const ct = await zip.file('[Content_Types].xml').async('string');
    zip.file('[Content_Types].xml', ct.replace('wordprocessingml.document.main+xml', 'wordprocessingml.template.main+xml'));
    bytes = await zip.generateAsync({ type: 'nodebuffer' });
  }
  await writeFile(file, bytes);
  return bytes;
}

const CONTENT = '# Recommendation\n\nApprove **two** contractor roles for Q4.\n\n- Spend is 12% under plan\n- Two roles can wait\n\n1. Approve\n2. Revisit in January\n\n> Hiring later costs more.\n\n| Role | Cost |\n| --- | --- |\n| Analyst | $40k |\n';

test('content goes into the template: its styles, header and footer kept, placeholders filled, template untouched', async () => {
  const template = path.join(dir, 'Acme memo.dotx');
  const original = await makeTemplate(template, { dotx: true });
  const out = path.join(dir, 'Q4 memo.docx');
  const r = await run('docx-template-fill', { templatePath: template, markdown: CONTENT, fields: { Title: 'Q4 contractors', Author: 'Pat' }, outputPath: out });
  assert.equal(r.ok, true, r.error);
  assert.match(r.insertedAt, /\{\{body\}\} placeholder/);
  assert.deepEqual(r.fieldsFilled.sort(), ['Author', 'Title']);
  assert.deepEqual(r.fieldsMissing, ['Audience'], 'an unfilled placeholder is reported and left visible, never guessed');
  assert.deepEqual(r.stylesMissing, ['numbered list', 'table'], 'styles the template lacks are reported, not invented');
  assert.match(await part(out, 'word/document.xml'), /<w:tblBorders>/, 'an unstyled table still gets plain borders');
  assert.equal(sha(await readFile(template)), sha(original), 'the template file is unchanged');
  const doc = await part(out, 'word/document.xml');
  assert.match(doc, /<w:pStyle w:val="AcmeHeading1"\/>.*Recommendation/s);
  assert.match(doc, /<w:pStyle w:val="AcmeBullet"\/>.*Spend is 12% under plan/s);
  assert.match(doc, /<w:pStyle w:val="AcmeQuote"\/>.*Hiring later costs more/s);
  assert.match(doc, /<w:tbl>.*Analyst/s);
  assert.doesNotMatch(doc, /\{\{body\}\}|\{\{Title\}\}/);
  assert.match(doc, /Audience/);
  const ct = await part(out, '[Content_Types].xml');
  assert.match(ct, /document\.main\+xml/, 'a .dotx becomes an ordinary document');
  const footers = Object.keys((await JSZip.loadAsync(await readFile(out))).files).filter((n) => /footer\d*\.xml$/.test(n));
  for (const f of footers) assert.equal(await part(out, f), await part(template, f), `${f} is byte-for-byte the template's`);
  assert.equal(await part(out, 'word/styles.xml'), await part(template, 'word/styles.xml'));
  assert.match(await part(out, footers.length ? 'word/header1.xml' : 'word/document.xml'), /Q4 contractors/);
  const read = await run('docx-read', { inputPath: out });
  assert.equal(read.ok, true, 'Word-compatible readers open the result');
});

test('a normal Word write uses the template in Marginalia/Templates/ without being asked', async () => {
  const vault = path.join(dir, 'vault');
  await mkdir(path.join(vault, 'Marginalia/Templates'), { recursive: true });
  await mkdir(path.join(vault, 'Marginalia/Documents'), { recursive: true });
  await makeTemplate(path.join(vault, 'Marginalia/Templates/Acme.dotx'));
  const r = await run('docx-write', { markdown: CONTENT, outputPath: path.join(vault, 'Marginalia/Documents/Memo.docx') });
  assert.equal(r.ok, true, r.error);
  assert.match(r.templateUsed, /Acme\.dotx$/);
  const withImage = await run('docx-write', { markdown: '# A\n\n![chart](missing.png)\n', outputPath: path.join(vault, 'Marginalia/Documents/Chart.docx') });
  assert.equal(withImage.ok, true);
  assert.match(withImage.templateSkipped, /does not take images yet/, 'falls back honestly instead of dropping the image');
  const plain = await run('docx-write', { markdown: '# A', template: false, outputPath: path.join(vault, 'Marginalia/Documents/Plain.docx') });
  assert.equal(plain.templateUsed, undefined);
});

test('stopping a default does not silently reselect its file; a missing selection does not choose another', async () => {
  const vault = path.join(dir, 'selection-vault');
  const templates = path.join(vault, 'Marginalia/Templates');
  const documents = path.join(vault, 'Marginalia/Documents');
  await mkdir(templates, { recursive: true });
  await mkdir(documents, { recursive: true });
  await makeTemplate(path.join(templates, 'Acme.dotx'));
  const pointer = path.join(templates, 'default-template.txt');
  await writeFile(pointer, '');
  const stopped = await run('docx-write', { markdown: '# Plain', outputPath: path.join(documents, 'Stopped.docx') });
  assert.equal(stopped.ok, true, stopped.error);
  assert.equal(stopped.templateUsed, undefined);

  await writeFile(pointer, 'Missing.dotx\n');
  const missing = await run('docx-write', { markdown: '# Plain', outputPath: path.join(documents, 'Missing.docx') });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /selected Word template.*Missing\.dotx.*missing/);
});

test('a managed template wins over a user choice and fails closed when unavailable', async () => {
  const vault = path.join(dir, 'managed-vault');
  const documents = path.join(vault, 'Marginalia/Documents');
  await mkdir(documents, { recursive: true });
  const managed = path.join(dir, 'Managed.dotx');
  await makeTemplate(managed);
  const env = { MARGINALIA_MANAGED_WORD_TEMPLATE: managed };
  const outputPath = path.join(documents, 'Managed.docx');
  const made = await run('docx-write', { markdown: '# Policy', template: false, outputPath }, env);
  assert.equal(made.ok, true, made.error);
  assert.equal(made.templateUsed, managed);
  const rich = await run('docx-write-rich', { outputPath: path.join(documents, 'Rich.docx'), blocks: [{ type: 'paragraph', runs: [{ text: 'x' }] }] }, env);
  assert.equal(rich.ok, false);
  assert.match(rich.error, /organization requires a Word template/);
  const missing = await run('docx-write', { markdown: '# Policy', outputPath: path.join(documents, 'Missing.docx') }, { MARGINALIA_MANAGED_WORD_TEMPLATE: path.join(dir, 'gone.dotx') });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /required Word template is unavailable/);
});

test('suggested edits land as tracked changes in a copy; the original is never touched', async () => {
  const original = path.join(dir, 'Policy.docx');
  await writeFile(original, await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('Records are kept for seven years.'), new Paragraph('Exceptions need a manager.')] }] })));
  const before = sha(await readFile(original));
  const r = await run('docx-track-revision', { originalPath: original, revisedMarkdown: 'Records are kept for three years.\n\nExceptions need a manager.', author: 'Marginalia (suggested)' });
  assert.equal(r.ok, true, r.error);
  assert.match(r.outputPath, /Policy \(v2\)\.docx$/);
  assert.equal(r.changedParagraphs, 1);
  assert.equal(sha(await readFile(original)), before);
  const doc = await part(r.outputPath, 'word/document.xml');
  assert.match(doc, /<w:del [^>]*w:author="Marginalia \(suggested\)"/);
  assert.match(doc, /<w:ins [^>]*w:author="Marginalia \(suggested\)"/);
  const refused = await run('docx-track-revision', { originalPath: original, outputPath: original, revisedMarkdown: 'x' });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /never overwritten/);
  // From an agent, the same request is redirected to a new version instead; the original still is not touched.
  const redirected = await run('docx-track-revision', { originalPath: original, outputPath: original, revisedMarkdown: 'x' }, { MARGINALIA_KEEP_ORIGINALS: '1' });
  assert.equal(redirected.ok, true, redirected.error);
  assert.notEqual(path.resolve(redirected.outputPath), path.resolve(original));
  assert.equal(sha(await readFile(original)), before);
});
