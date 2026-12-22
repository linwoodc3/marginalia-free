import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import esbuild from 'esbuild';

const temp = await mkdtemp(path.join(tmpdir(), 'marginalia-report-links-'));
const output = path.join(temp, 'links.cjs');
await esbuild.build({ entryPoints: ['src/services/reportLinks.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: output });
const { reportLinkPath, wireReportLinks } = createRequire(import.meta.url)(output);
test.after(() => rm(temp, { recursive: true, force: true }));

test('report links resolve encoded file and relative document paths without hijacking anchors or web links', () => {
  const report = path.join(temp, 'Reports', 'review.html');
  const source = path.join(temp, 'Responses', 'Résumé & review.docx');
  assert.equal(reportLinkPath(pathToFileURL(source).href, report), source);
  assert.equal(reportLinkPath('../Responses/R%C3%A9sum%C3%A9%20%26%20review.docx', report), source);
  assert.equal(reportLinkPath('C:\\Reviews\\Response notes.xlsx', report), 'C:\\Reviews\\Response notes.xlsx');
  assert.equal(reportLinkPath('\\\\server\\reviews\\Response notes.pptx', report), '\\\\server\\reviews\\Response notes.pptx');
  for (const href of ['#decision', 'https://example.com/review', 'javascript:alert(1)', 'mailto:reviewer@example.com', 'data:text/html,test']) assert.equal(reportLinkPath(href, report), null);
});

test('report click capture routes nested link targets into preview and prevents target blank navigation', () => {
  let listener;
  const opened = [];
  const document = { addEventListener(name, handler, capture) { assert.equal(name, 'click'); assert.equal(capture, true); listener = handler; } };
  wireReportLinks(document, path.join(temp, 'report.html'), (file) => opened.push(file));
  let prevented = 0;
  let stopped = 0;
  const click = (href) => listener({ target: { closest: () => ({ getAttribute: () => href, hasAttribute: () => false }) }, preventDefault() { prevented++; }, stopImmediatePropagation() { stopped++; } });
  click('response.docx');
  assert.deepEqual(opened, [path.join(temp, 'response.docx')]);
  assert.equal(prevented, 1); assert.equal(stopped, 1);
  click('#sources'); click('https://example.com');
  assert.equal(prevented, 1);
});

test('links marked as originals open in the default app while ordinary report links stay in preview', () => {
  let listener;
  const preview = [], originals = [];
  wireReportLinks({ addEventListener: (_name, fn) => { listener = fn; } }, path.join(temp, 'report.html'), file => preview.push(file), undefined, file => originals.push(file));
  const click = (href, original) => listener({ target: { closest: () => ({ getAttribute: () => href, hasAttribute: () => original }) }, preventDefault() {}, stopImmediatePropagation() {} });
  click('notes.docx', false);
  click('reply.eml', true);
  assert.deepEqual(preview, [path.join(temp, 'notes.docx')]);
  assert.deepEqual(originals, [path.join(temp, 'reply.eml')]);
});


test('report source links preserve network identity and encoded filename characters', () => {
  assert.equal(reportLinkPath('file://server/share/資料/a%23%25.pdf'), '\\\\server\\share\\資料\\a#%.pdf');
  assert.equal(reportLinkPath('/tmp/a%23%25.pdf'), '/tmp/a#%.pdf');
  assert.equal(reportLinkPath('location://team/資料/a%23.pdf'), 'location://team/資料/a%23.pdf');
});

test('report external links use the supplied host handler and unsafe schemes are blocked', () => {
  let listener;
  const opened = [];
  wireReportLinks({addEventListener: (_, fn) => { listener = fn; }}, undefined, () => assert.fail('not a file'), url => opened.push(url));
  let prevented = 0;
  for (const href of ['https://example.com/a', 'javascript:alert(1)', 'data:text/html,test']) {
    listener({target:{closest:()=>({getAttribute:()=>href})}, preventDefault:()=>prevented++, stopImmediatePropagation:()=>{}});
  }
  assert.equal(prevented, 3);
  assert.deepEqual(opened, ['https://example.com/a']);
});
