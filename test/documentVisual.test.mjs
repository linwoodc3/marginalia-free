import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
const folder = await mkdtemp(path.join(os.tmpdir(), 'document-visual-'));
await esbuild.build({ entryPoints: ['src/services/documentVisual.ts'], bundle: true, platform: 'node', format: 'esm', outfile: path.join(folder, 'visual.mjs') });
const { parseDocumentVisual, documentVisualPrompt, tableVisualFromDelimited, visualChatContext } = await import(pathToFileURL(path.join(folder, 'visual.mjs')).href);
test.after(() => rm(folder, { recursive: true, force: true }));
const fence = v => 'Explanation\n```marginalia-document-visual\n' + JSON.stringify(v) + '\n```';
const table = { requestId: 'request-1', title: 'Evidence', kind: 'table', columns: ['Source', 'Year'], rows: [['A', '2025']] };
test('design replies preserve text cells and strip only valid structured designs', () => {
  const result = parseDocumentVisual(fence(table));
  assert.deepEqual(result.visual, table);
  assert.match(result.stripped, /Explanation/);
  assert.doesNotMatch(result.stripped, /request-1/);
  assert.equal(parseDocumentVisual('```marginalia-document-visual\ninvalid\n```'), null);
  assert.equal(parseDocumentVisual(fence({ ...table, rows: [['missing column']] })), null);
  assert.equal(parseDocumentVisual(fence({ ...table, columns: [], rows: [] })), null);
  assert.equal(parseDocumentVisual(fence({ ...table, requestId: '' })), null);
  assert.equal(parseDocumentVisual(fence({ ...table, caption: { html: 'unsafe' } })), null);
  const html = '<img src=x onerror=alert(1)>';
  assert.equal(parseDocumentVisual(fence({ ...table, rows: [[html, '2025']] })).visual.rows[0][0], html);
});
test('only embeddable image formats are accepted; arbitrary HTML and interactive files stay out', () => {
  const image = { requestId: 'request-2', title: 'Chart', kind: 'image', path: 'Designs/chart.png' };
  assert.deepEqual(parseDocumentVisual(fence(image)).visual, image);
  for (const extension of ['svg', 'html', 'exe']) assert.equal(parseDocumentVisual(fence({ ...image, path: `file.${extension}` })), null);
});
test('design guidance keeps the current draft as context and returns a scoped preview instead of editing the file', () => {
  const prompt = documentVisualPrompt('request-3', 'Draft.docx', 'Suggest useful charts', 'Unsaved text');
  assert.match(prompt, /Unsaved text/);
  assert.match(prompt, /never invent measurements/);
  assert.match(prompt, /Do not edit, overwrite or insert/);
  assert.match(prompt, /"requestId":"request-3"/);
  assert.match(prompt, /Keep the editable source/);
  assert.match(prompt, /Do not install Chromium/);
  assert.match(prompt, /Electron engine/);
});

test('existing CSV and TSV tables keep quoted separators, line breaks and literal text', () => {
  const table = tableVisualFromDelimited('r', 'Imported', '\uFEFFSource,Note\r\n"County, east","Line 1\nLine 2"\r\n"A ""quote""",<b>text</b>\r\n');
  assert.deepEqual(table.columns, ['Source', 'Note']);
  assert.deepEqual(table.rows, [['County, east', 'Line 1\nLine 2'], ['A "quote"', '<b>text</b>']]);
  assert.deepEqual(tableVisualFromDelimited('r', 'TSV', 'Year\tValue\n2025\t10', '\t').rows, [['2025', '10']]);
  for (const input of ['A,B\n1', 'A\n"unfinished', 'A', 'A\n"x"bad']) assert.throws(() => tableVisualFromDelimited('r', 'bad', input));
});

test('ordinary visual chat uses the most recently edited document without hijacking unrelated requests', () => {
  const calls = [];
  const document = (file, at) => ({ file: { path: file }, visualChatPriority: at, prepareVisualFromChat: message => { calls.push([file, message]); return 'Scoped design context'; } });
  const a = document('A.docx', 1), b = document('B.docx', 2);
  const message = 'Now I want to think of an image to complement the analysis';
  assert.match(visualChatContext(message, [a, b]), /discussion before creation/);
  assert.deepEqual(calls, [['B.docx', message]]);
  assert.equal(visualChatContext('Shorten the conclusion', [a]), null);
  assert.equal(visualChatContext(message, []), null);
  assert.equal(visualChatContext(message, [a, document('C.docx', 1)]), null);
  assert.equal(visualChatContext('Existing design\n```marginalia-document-visual\n{}', [a]), null);
  assert.match(documentVisualPrompt('r', 'Draft.docx', message, 'Analysis'), /Do not create an image merely because/);
});

test('HTML designs preserve their capture selector for the host renderer', () => {
  const html = { requestId: 'r', title: 'Figure', kind: 'html', path: 'Designs/figure.html', selector: '#figure' };
  assert.deepEqual(parseDocumentVisual(fence(html)).visual, html);
  assert.equal(parseDocumentVisual(fence({ ...html, selector: {} })), null);
  assert.equal(parseDocumentVisual(fence({ ...html, path: 'run.exe' })), null);
});
