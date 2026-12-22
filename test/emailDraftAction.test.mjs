import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import PostalMime from 'postal-mime';

const bundle = path.join(tmpdir(), `marginalia-email-draft-action-${process.pid}.cjs`);
await esbuild.build({ entryPoints: [path.resolve('src/services/emailDraft.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const draft = createRequire(import.meta.url)(bundle);

// With a file to attach, the unsent .eml (a mail link cannot carry a file) opens in the email app; it is saved only when no app takes it.
for (const [openError, expectSaved] of [['', false], ['No application knows how to open this file', true]]) test(`preview draft with a file ${expectSaved ? 'is saved when no email app opens it' : 'opens in the email app'}, as UTF-8 MIME with recipients unset, and releases its button`, async () => {
  const source = await readFile('src/previewView.ts', 'utf8');
  const method = source.slice(source.indexOf('  private async createEmailDraft():'), source.indexOf('  private async saveCurrent():'));
  const code = ts.transpileModule(`class Actions { ${method} }; module.exports = Actions;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  const saved = [], written = [], opened = [];
  const fs = await import('node:fs/promises'), os = await import('node:os');
  new Function('module', 'saveEditorBytesAs', 'Notice', 'Buffer', 'path', 'readFile', 'markdownToEmail', 'plainTextToEmail', 'draftEml', 'attachmentType', 'OUTLOOK_ATTACHMENT_LIMIT_BYTES', 'shell', 'mkdtemp', 'writeFile', 'os', code)(
    module, async (...args) => { saved.push(args); return 'draft.eml'; }, class {}, Buffer, path, readFile,
    draft.markdownToEmail, draft.plainTextToEmail, draft.draftEml, draft.attachmentType, draft.OUTLOOK_ATTACHMENT_LIMIT_BYTES,
    { openPath: async (f) => { opened.push(f); return openError; } }, fs.mkdtemp, async (f, c) => { written.push(c); await fs.writeFile(f, c); }, os.default);
  const view = new module.exports();
  const attachment = path.join(tmpdir(), `marginalia-attach-${process.pid}.txt`);
  await fs.writeFile(attachment, 'notes');
  view.attachmentPathFor = () => attachment;
  view.mailRecipient = () => '';
  view.emailDraftBtn = { disabled: false };
  view.current = { kind: 'email', title: 'Message', email: { subject: 'Résumé\r\nBcc: injected', body: 'Hello, 世界\nNext paragraph.' } };
  await view.createEmailDraft();
  assert.equal(opened.length, 1);
  assert.match(opened[0], /\.eml$/);
  const mime = written[0];
  assert.match(mime, /X-Unsent: 1\r\n/);
  assert.doesNotMatch(mime, /^(To|Cc|Bcc|From):/m);
  const parsed = await PostalMime.parse(mime);
  assert.equal(parsed.subject, 'Résumé Bcc: injected');
  assert.equal(parsed.text.trim(), view.current.email.body);
  assert.match(parsed.html, /Hello, 世界<br>Next paragraph\./);
  assert.equal(parsed.attachments.length, 1);
  assert.equal(saved.length, expectSaved ? 1 : 0);
  if (expectSaved) assert.equal(saved[0][4], '.eml');
  assert.equal(view.emailDraftBtn.disabled, false);
});

test('without a file, Open in email launches the message in the email app, with the page reader filled in when known', async () => {
  const source = await readFile('src/previewView.ts', 'utf8');
  const method = source.slice(source.indexOf('  private async createEmailDraft():'), source.indexOf('  private async saveCurrent():'));
  const code = ts.transpileModule(`class Actions { ${method} }; module.exports = Actions;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'saveEditorBytesAs', 'Notice', 'Buffer', 'path', 'readFile', 'markdownToEmail', 'plainTextToEmail', 'draftEml', 'attachmentType', 'OUTLOOK_ATTACHMENT_LIMIT_BYTES', code)(
    module, async () => { throw new Error('should launch, not save'); }, class {}, Buffer, path, readFile, draft.markdownToEmail, draft.plainTextToEmail, draft.draftEml, draft.attachmentType, draft.OUTLOOK_ATTACHMENT_LIMIT_BYTES);
  const view = new module.exports();
  const opened = [];
  view.attachmentPathFor = () => null;
  view.mailRecipient = () => 'dana@example.org';
  view.openMailDraft = (d) => opened.push(d);
  view.markdownForExport = () => '# Morning roll-up\n\n- **Ship** on Oct 20';
  view.current = { kind: 'artifact', title: 'Morning roll-up, Oct 5' };
  await view.createEmailDraft();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].to, 'dana@example.org');
  assert.equal(opened[0].subject, 'Morning roll-up, Oct 5');
  assert.match(opened[0].body, /Ship on Oct 20/);
  assert.match(opened[0].html, /<strong>Ship<\/strong>/);
  view.markdownForExport = () => '  ';
  await view.createEmailDraft();
  assert.equal(opened.length, 1, 'nothing to send opens nothing');
});
