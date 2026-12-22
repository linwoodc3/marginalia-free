import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-chat-doc-'));
const bundle = path.join(dir, 'chatDoc.cjs');
await esbuild.build({ entryPoints: ['src/services/chatDocumentContext.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle });
const C = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

test('the open document is named so "review this" has a target', () => {
  const prompt = C.openDocumentPrompt({ name: 'Untitled document.docx', absolutePath: '/v/Marginalia/Documents/Untitled document.docx' });
  assert.match(prompt, /^Open document: Untitled document\.docx at \/v\/Marginalia\/Documents\/Untitled document\.docx/);
  assert.match(prompt, /"this"/);
  assert.match(prompt, /Read it from that path/);
});

test('unsaved on-screen content goes along when the file on disk is older', () => {
  const text = C.slidesAsText([{ title: 'Starting is hardest', bullets: ['Make it easier to start', ' '], notes: '' }]);
  assert.equal(text, 'Slide 1: Starting is hardest\n- Make it easier to start');
  const prompt = C.openDocumentPrompt({ name: 'Deck.pptx', absolutePath: '/v/Deck.pptx', unsavedText: text });
  assert.match(prompt, /unsaved edits/);
  assert.ok(prompt.includes('<<<ON SCREEN\nSlide 1: Starting is hardest'));
});

test('a failed save is admitted, not hidden', () => {
  assert.match(C.openDocumentPrompt({ name: 'a.docx', absolutePath: '/v/a.docx', saveError: 'saving failed' }), /could not be saved/);
  const prompt = C.openDocumentPrompt({ name: 'a.docx', absolutePath: '/v/a.docx', saveError: 'saving failed', unsavedText: 'New wording' });
  assert.match(prompt, /saving failed/);
  assert.match(prompt, /<<<ON SCREEN\nNew wording\nON SCREEN>>>/);
  assert.doesNotMatch(prompt, /Read it from that path before answering/);
});

test('sheets drop trailing blanks and long content is capped', () => {
  assert.equal(C.sheetsAsText([{ name: 'Sheet1', rows: [['a', 'b', ''], ['', '', ''], ['']] }]), 'Sheet "Sheet1":\na\tb');
  assert.equal(C.sheetsAsText([{ name: 'Empty', rows: [] }]), 'Sheet "Empty":\n(empty)');
  const long = C.sheetsAsText([{ name: 'Big', rows: Array.from({ length: 5000 }, () => ['0123456789']) }]);
  assert.ok(long.length < C.UNSAVED_TEXT_LIMIT + 100 && long.endsWith('characters)'));
});

// Guard: every editor that can hold unsaved edits must hand them to the chat,
// and the chat must ask for them before it sends.
test('every Office editor and the chat send path are wired', async () => {
  for (const file of ['src/docxEditorView.ts', 'src/spreadsheetEditorView.ts', 'src/presentationEditorView.ts']) {
    assert.match(await readFile(file, 'utf8'), /async prepareForChat\(\): Promise<ChatDocument \| null>/, file);
  }
  const view = await readFile('src/view.ts', 'utf8');
  assert.match(view, /'marginalia-docx-editor', 'marginalia-spreadsheet-editor', 'marginalia-presentation-editor'/);
  assert.match(view, /await this\.openDocumentContext\(\)/);
  assert.match(view, /view instanceof MarkdownView\) await view\.save\(\)/);
});

test('the animated Word, Presentation and Spreadsheet cards offer Start blank in their own form', async () => {
  const modal = await readFile('src/ui/workProductModal.ts', 'utf8');
  assert.match(modal, /BLANK_FORMATS = \['docx', 'xlsx', 'pptx', 'md'\]/);
  assert.match(modal, /cls: 'marginalia-start-blank', text: t\('startBlank'\)/);
  const blankAt = modal.indexOf("'marginalia-start-blank'");
  assert.ok(blankAt > modal.indexOf("'What do you need?'") && blankAt < modal.indexOf('addStyleSetting('), 'Start blank sits right under the request box');
  assert.match(modal, /this\.close\(\);\s*this\.onBlank\?\.\(format\)/, 'Start blank skips the rest of the form');
  const view = await readFile('src/view.ts', 'utf8');
  assert.match(view, /newBlankOfficeFile\(this\.plugin, format\)/);
  assert.match(view, /newBlankNote\(this\.plugin\)/);
  assert.doesNotMatch(view, /blankChoices|renderBlankRow/, 'no separate Start blank row');
});
