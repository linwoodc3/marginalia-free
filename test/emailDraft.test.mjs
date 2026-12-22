import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import PostalMime from 'postal-mime';

// Create email draft: Outlook shows formatting, never Markdown symbols, and
// a previewed Office/PDF file travels as an attachment.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-email-draft-'));
const bundle = path.join(dir, 'emailDraft.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/emailDraft.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const { markdownToEmail, plainTextToEmail, draftEml, attachmentType } = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

const NOTE = [
  '---', 'tags: [draft]', '---',
  '## Bottom line', '',
  'The **post office** closes *Wednesday*; see [the notice](https://example.com/n) and [[Facility plan|the plan]].', '',
  '- Bought spray', '  - two weeks ago', '- Booked Terminix', '',
  '| Item | Cost |', '|---|--:|', '| Spray | 12 |', '',
  'Thanks,', 'Linwood',
].join('\n');

test('Markdown becomes Outlook HTML with inline styles and plain text without Markdown symbols', () => {
  const { html, text } = markdownToEmail(NOTE);
  assert.match(html, /<h2 style="[^"]*font-weight:bold/);
  assert.match(html, /<strong>post office<\/strong>/);
  assert.match(html, /<a href="https:\/\/example\.com\/n" style="/);
  assert.match(html, /<table border="1" cellpadding="4" cellspacing="0" style="/);
  assert.match(html, /<td style="[^"]*text-align:right;">12<\/td>/);
  assert.match(html, /<ul style="[^"]*">[\s\S]*<ul style=/, 'nested list stays nested');
  assert.match(html, /Thanks,<br>/, 'line breaks are kept as written');
  assert.doesNotMatch(html, /<style|class=|tags: \[draft\]|\[\[/);
  assert.doesNotMatch(text, /\*\*|##|\[\[|tags:|\|---/);
  assert.match(text, /^Bottom line\n\nThe post office closes Wednesday; see the notice \(https:\/\/example\.com\/n\) and the plan\./);
  assert.match(text, /• Bought spray\n    • two weeks ago\n• Booked Terminix/);
  assert.match(text, /Thanks,\nLinwood\n$/);
});

test('an existing plain-text email keeps its lines and escapes HTML characters', () => {
  const { html, text } = plainTextToEmail('Hi <team>,\n\nLine one\nLine two & more');
  assert.match(html, /Hi &lt;team&gt;,<\/p><p style="[^"]*">Line one<br>Line two &amp; more<\/p>/);
  assert.equal(text, 'Hi <team>,\n\nLine one\nLine two & more\n');
});

test('the draft opens unsent in Outlook with HTML, a text fallback, and the attachment', async () => {
  const bytes = Buffer.from('PK\u0003\u0004 fake docx bytes');
  const eml = draftEml('Pest event — assessment', markdownToEmail(NOTE), [{ name: 'Planned Pest Assessment.docx', mime: attachmentType('x.docx'), bytes }], 'seed');
  assert.match(eml, /^Subject: =\?UTF-8\?B\?[^\r\n]+\r\nX-Unsent: 1\r\nMIME-Version: 1\.0\r\nContent-Type: multipart\/mixed/);
  assert.doesNotMatch(eml.replace(/\r\n/g, ''), /\n/, 'CRLF line endings only');
  const parsed = await PostalMime.parse(eml);
  assert.equal(parsed.subject, 'Pest event — assessment');
  assert.match(parsed.html, /<strong>post office<\/strong>/);
  assert.match(parsed.text, /• Bought spray/);
  assert.equal(parsed.attachments.length, 1);
  assert.equal(parsed.attachments[0].filename, 'Planned Pest Assessment.docx');
  assert.equal(parsed.attachments[0].mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(Buffer.from(parsed.attachments[0].content).toString(), bytes.toString());
});

test('a draft without a file is multipart/alternative, and non-ASCII file names are encoded', async () => {
  assert.match(draftEml('Hi', markdownToEmail('Hello')), /Content-Type: multipart\/alternative/);
  const parsed = await PostalMime.parse(draftEml('Hi', plainTextToEmail(''), [{ name: 'Résumé 2026.pdf', mime: attachmentType('a.PDF'), bytes: Buffer.from('%PDF') }]));
  assert.equal(parsed.attachments[0].filename, 'Résumé 2026.pdf');
  assert.equal(parsed.attachments[0].mimeType, 'application/pdf');
  assert.equal(attachmentType('deck.pptx'), 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.equal(attachmentType('model.xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
