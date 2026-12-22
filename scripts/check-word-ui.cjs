/**
 * End-to-end check of the Word editor in Chromium against a real .docx.
 *
 * The production view runs with Obsidian host APIs adapted; doc-tools.cjs
 * runs for real (load, review markup, and the in-place patch on Save), so
 * the saved file is read back and checked: edits, tracked changes,
 * accept/reject, comments and AI suggestions are in it, and footnotes,
 * links, headers and untouched parts are exactly as they were.
 *
 *   MARGINALIA_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright node scripts/check-word-ui.cjs
 *   MARGINALIA_WORD_QA_INPUT=/path/to/real.docx   (optional: also open and save a real document)
 */
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const JSZip = require('jszip');
const docx = require('docx');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const outputDir = path.resolve(process.env.MARGINALIA_UI_QA_DIR || path.join(root, 'tmp-artifacts/word-ui'));
fs.mkdirSync(outputDir, { recursive: true });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'marginalia-word-ui-'));
const bundle = path.join(outputDir, 'docx-editor.js');
esbuild.buildSync({
  stdin: { contents: "export * from './src/docxEditorView'; export { MarginaliaPreviewView } from './src/previewView'; export { previewDocumentVisual } from './src/ui/documentVisualModal'; export { parseDocumentVisual, visualChatContext } from './src/services/documentVisual';", resolveDir: root, loader: 'ts' }, bundle: true, platform: 'browser', format: 'iife', globalName: 'MarginaliaDocxQA', outfile: bundle,
  external: ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', '@anthropic-ai/sandbox-runtime'],
  loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text' }, logLevel: 'warning',
});

function tool(command, args) {
  const argsPath = path.join(work, `${crypto.randomUUID()}.json`);
  fs.writeFileSync(argsPath, JSON.stringify(args));
  let out;
  try { out = execFileSync(process.execPath, [path.join(root, 'doc-tools.cjs'), command, argsPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
  catch (error) { out = error.stdout; }
  const result = JSON.parse(out);
  if (!result.ok) throw new Error(result.error);
  delete result.ok;
  return result;
}
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const partText = async (file, part) => (await (await JSZip.loadAsync(fs.readFileSync(file))).file(part)?.async('text')) ?? '';

async function buildFixture(file) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, FootnoteReferenceRun, InsertedTextRun, DeletedTextRun, ExternalHyperlink, CommentRangeStart, CommentRangeEnd, CommentReference, Header } = docx;
  const date = '2026-10-01T09:00:00Z';
  const doc = new Document({
    footnotes: { 1: { children: [new Paragraph('County assessor data, 2025.')] } },
    comments: { children: [{ id: 0, author: 'Lee', date: new Date(date), children: [new Paragraph('Source?')] }] },
    sections: [{
      headers: { default: new Header({ children: [new Paragraph('Policy brief')] }) },
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Property tax brief')] }),
        new Paragraph({ children: [new TextRun({ text: 'Taxes rose ', font: 'Georgia' }), new TextRun({ text: 'sharply', bold: true, font: 'Georgia' }), new TextRun({ text: ' in 2024.', font: 'Georgia' }), new FootnoteReferenceRun(1)] }),
        new Paragraph({ children: [new TextRun('Growth was '), new DeletedTextRun({ text: 'fast', id: 1, author: 'Ana', date }), new InsertedTextRun({ text: 'steady', id: 2, author: 'Ana', date }), new TextRun('.')] }),
        new Paragraph({ children: [new CommentRangeStart(0), new TextRun('Check this claim.'), new CommentRangeEnd(0), new TextRun({ children: [new CommentReference(0)] })] }),
        new Paragraph({ children: [new TextRun('See the '), new ExternalHyperlink({ link: 'https://example.org/county', children: [new TextRun({ text: 'county report', style: 'Hyperlink' })] }), new TextRun('.')] }),
        new Paragraph('Households spend more on housing than five years ago.'),
        new Paragraph('The policy has strong support.'),
        new Paragraph('A closing paragraph to split.'),
      ],
    }],
  });
  fs.writeFileSync(file, await Packer.toBuffer(doc));
}

(async () => {
  const docPath = path.join(work, 'Brief.docx');
  await buildFixture(docPath);
  const before = fs.readFileSync(docPath);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('requestfailed', request => errors.push(`Request failed: ${request.url()} ${request.failure()?.errorText}`));
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.exposeFunction('nodeTool', (command, args) => tool(command, args));
  await page.exposeFunction('nodeRead', (p) => fs.readFileSync(p).toString('base64'));
  await page.exposeFunction('nodeWrite', (p, b64) => fs.writeFileSync(p, Buffer.from(b64, 'base64')));
  await page.exposeFunction('nodeHash', (p) => sha(p));
  await page.exposeFunction('nodePatch', (args) => {
    const outputPath = path.join(work, `${crypto.randomUUID()}.docx`);
    tool('docx-patch', { ...args, outputPath });
    return fs.readFileSync(outputPath).toString('base64');
  });
  await page.setContent('<body class="theme-light"></body>');
  await page.addStyleTag({ path: path.join(root, 'styles.css') });
  await page.addStyleTag({ content: 'body{margin:0;font:15px Arial;background:var(--background-primary);color:var(--text-normal)}.modal{position:fixed;inset:5vh auto auto 50%;transform:translateX(-50%);box-sizing:border-box;width:min(650px,95vw);max-height:90vh;overflow:auto;padding:20px;background:var(--background-primary);border:1px solid var(--background-modifier-border)}.modal label{display:block;margin:12px 0}.modal select{display:block;max-width:100%}.modal-button-container{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}' });
  await setTheme(page, 'theme-light');
  await page.evaluate(() => {
    window.qaNotices = [];
    window.Buffer = { byteLength: value => new TextEncoder().encode(value).length, from: value => typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value), isBuffer: () => false };
    const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    window.bytesToB64 = (buf) => { const bytes = new Uint8Array(buf); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
    class Base { register() {} registerDomEvent(el, type, fn) { el.addEventListener(type, fn); } }
    const obsidian = new Proxy({
      FileView: Base, ItemView: Base, Modal: class {
        constructor(app) { this.app = app; this.modalEl = document.body.createDiv({ cls: 'modal' }); this.modalEl.setAttribute('role', 'dialog'); this.titleEl = this.modalEl.createEl('h2'); this.contentEl = this.modalEl.createDiv(); }
        open() { this.onOpen?.(); } close() { this.onClose?.(); this.modalEl.remove(); }
      }, FileSystemAdapter: class {},
      Notice: class { constructor(text) { window.qaNotices.push(text); } },
      setIcon: (el, name) => { el.textContent = ''; el.dataset.icon = name; },
    }, { get: (o, k) => o[k] || class {} });
    const pathMod = { isAbsolute: p => p.startsWith('/'), sep: '/', join: (...p) => p.join('/'), dirname: (p) => p.split('/').slice(0, -1).join('/'), basename: (p) => p.split('/').pop(), resolve: (...p) => p.join('/'), relative: (a, b) => b.slice(a.length + 1) };
    window.require = (name) => ({
      obsidian,
      'fs/promises': {
        realpath: async p => p,
        readFile: async (p) => { if (/\.(png|jpe?g)$/.test(p)) { const b64 = await window.nodeRead(p); const bytes = b64ToBytes(b64); bytes.toString = () => b64; return bytes; } if (!/\.docx$/.test(p)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return b64ToBytes(await window.nodeRead(p)); },
        writeFile: async () => {}, mkdir: async () => {}, rename: async () => {},
      },
      buffer: { Buffer: window.Buffer },
      path: pathMod,
      os: { tmpdir: () => '/tmp', homedir: () => '/tmp', userInfo: () => ({ username: 'pat' }) },
      crypto: { randomUUID: () => 'qa-' + Math.random().toString(16).slice(2), createHash: () => ({ update() { return this; }, digest: () => window.currentHash }) },
      electron: { shell: { showItemInFolder() {}, openPath() {} }, webUtils: {} },
      util: { promisify: () => async () => ({ stdout: '', stderr: '' }) },
      child_process: { execFile() {}, spawn() {} },
      fs: { existsSync: () => false, readFileSync: () => '', mkdirSync() {}, mkdtempSync: (p) => p + 'x', rmSync() {}, statSync: () => ({ isFile: () => false }) },
    })[name] ?? {};
    window.process = { platform: 'darwin', env: {} };
    const P = HTMLElement.prototype;
    P.createEl = function (tag, o = {}) { const e = document.createElement(tag); if (o.cls) e.className = o.cls; if (o.text) e.textContent = o.text; for (const [k, v] of Object.entries(o.attr || {})) e.setAttribute(k, v); this.append(e); return e; };
    P.createDiv = function (o) { return this.createEl('div', o); };
    P.createSpan = function (o) { return this.createEl('span', o); };
    P.hide = function () { this.style.display = 'none'; }; P.show = function () { this.style.display = ''; };
    P.toggle = function (on) { this.style.display = on ? '' : 'none'; }; P.isShown = function () { return this.style.display !== 'none'; };
    P.setText = function (t) { this.textContent = t; }; P.empty = function () { this.replaceChildren(); };
    P.addClass = function (c) { this.classList.add(c); }; P.removeClass = function (c) { this.classList.remove(c); };
    P.hasClass = function (c) { return this.classList.contains(c); }; P.toggleClass = function (c, v) { this.classList.toggle(c, v); };
    P.getAttr = function (k) { return this.getAttribute(k); };
    P.getCssPropertyValue = function (k) { return getComputedStyle(this).getPropertyValue(k); };
    P.setAttr = function (k, v) { this.setAttribute(k, v); };
    window.createEl = (tag, o) => { const holder = document.createElement('div'); return holder.createEl(tag, o); };
  });
  await page.addScriptTag({ path: bundle });
  if (errors.length) throw new Error('Bundle failed: ' + errors.join(' | '));

  async function open(file) {
    await page.evaluate(async (abs) => {
      document.body.replaceChildren();
      window.currentHash = await window.nodeHash(abs);
      const view = Object.create(MarginaliaDocxQA.MarginaliaDocxEditorView.prototype);
      window.word = view;
      Object.assign(view, {
        loadVersion: 0, loaded: Promise.resolve(), trackChanges: false, paneOpen: false, comments: new Map(), draftComment: null,
        decisions: new Map(), widPara: new Map(), deletedComments: new Set(), originalStyles: new Map(), draftOnlyControls: [],
        undoStack: [], redoStack: [], lastSnapshot: { at: 0, kind: '' }, paneRefresh: 0, dirty: false, saving: false, loading: false, isDraft: false,
      });
      view.contentEl = document.body.createDiv();
      view.contentEl.style.height = '100vh';
      view.file = { path: abs.split('/').pop(), name: abs.split('/').pop(), basename: abs.split('/').pop().replace(/\.docx$/, '') };
      view.plugin = { settings: { vaultOnlyTempFiles: false } };
      view.absolutePathFor = () => abs;
      view.vaultBasePath = () => '/vault';
      view.app = { vault: { adapter: { writeBinary: async (_p, buf) => { await window.nodeWrite(abs, window.bytesToB64(buf)); window.currentHash = await window.nodeHash(abs); } } }, workspace: {} };
      view.runDocTools = (command, args) => window.nodeTool(command, args);
      // Same as producedBytes for an existing file, minus the scratch folder.
      view.producedBytes = async function () {
        const patch = this.buildPatch();
        window.lastPatch = patch;
        if (patch.empty) return null;
        const b64 = await window.nodePatch({ inputPath: abs, sourceHash: this.sourceHash, author: this.authorName(), track: this.trackChanges, paragraphs: patch.paragraphs, newParagraphs: patch.newParagraphs, newComments: patch.newComments, deleteComments: patch.deleteComments, joins: patch.joins });
        return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      };
      await view.onOpen();
      await view.onLoadFile(view.file);
    }, file);
  }
  const body = () => page.locator('.marginalia-docx-editor-body');
  const para = (text) => body().locator('p, h1, h2, h3, li').filter({ hasText: text }).first();
  const status = () => page.locator('.marginalia-docx-status').textContent();
  const select = (text, nth = 0) => page.evaluate(([t, n]) => {
    const walker = document.createTreeWalker(document.querySelector('.marginalia-docx-editor-body'), NodeFilter.SHOW_TEXT);
    let seen = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode; const at = node.data.indexOf(t);
      if (at >= 0 && node.parentElement.closest('del') == null) {
        if (seen++ < n) continue;
        const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + t.length);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); return true;
      }
    }
    return false;
  }, [text, nth]);
  const caretAfter = async (text) => { assert(await select(text), `text not found: ${text}`); await page.evaluate(() => getSelection().collapseToEnd()); };
  const caretAtEnd = (start) => page.evaluate((t) => {
    const block = [...document.querySelectorAll('.marginalia-docx-editor-body p, .marginalia-docx-editor-body h1')].find((x) => x.textContent.startsWith(t));
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let last = null;
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('[data-atom]')) last = walker.currentNode;
    const r = document.createRange(); r.setStart(last, last.length); r.collapse(true);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  }, start);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

  // ---- 1. Opens as the familiar quick preview, with the review already visible.
  await open(docPath);
  assert.equal(await page.locator('.marginalia-docx-preview-bar').isVisible(), true);
  assert.match(await page.locator('.marginalia-docx-preview-bar span').textContent(), /Quick preview · 1 tracked change · 1 comment/);
  assert.equal(await page.locator('.marginalia-docx-toolbar').isVisible(), false);
  assert.equal(await page.locator('.marginalia-docx-review-pane').isVisible(), true, 'the pane opens when the file has review items');
  assert.equal(await body().locator('del.marginalia-rev').first().textContent(), 'fast');
  assert.equal(await body().locator('ins.marginalia-rev').first().textContent(), 'steady');
  assert.match(await page.locator('.marginalia-docx-card').filter({ hasText: 'Ana' }).textContent(), /Replaced.*fast.*steady/s);
  assert.match(await page.locator('.marginalia-docx-card.is-comment').textContent(), /Lee.*Source\?/s);
  assert.equal(await body().locator('sup[data-atom="note"]').count(), 1, 'footnote marker shown, read-only');
  assert.equal(await body().locator('.marginalia-docx-notes [data-part="word/footnotes.xml"]').count(), 1, 'footnote text is tied to footnotes.xml');
  await page.screenshot({ path: path.join(outputDir, 'word-preview-light-1440.png') });

  // ---- 2. Edit in Marginalia: the same toolbar as before; draft-only tools hidden for an existing file.
  await page.getByRole('button', { name: 'Edit in Marginalia' }).click();
  assert.equal(await page.locator('.marginalia-docx-toolbar').isVisible(), true);
  for (const name of ['Bold (Ctrl/Cmd+B)', 'Italic (Ctrl/Cmd+I)', 'Underline (Ctrl/Cmd+U)', 'Save', 'New comment']) assert(await page.getByRole('button', { name, exact: true }).isVisible(), name);
  assert(await page.getByRole('combobox', { name: 'Font', exact: true }).isVisible());
  for (const name of ['Bulleted list', 'Numbered list', 'Insert image', 'Insert table', 'Insert text box']) assert(await page.getByRole('button', { name, exact: true }).isVisible(), `${name} is available for existing documents`);
  assert(await page.getByRole('combobox', { name: 'Line spacing' }).isVisible());
  await page.getByRole('button', { name: /Track changes/ }).click();
  assert.equal(await page.getByRole('button', { name: /Track changes/ }).getAttribute('aria-pressed'), 'true');

  // ---- 3. Tracked typing, replacing a selection, Backspace inside your own insertion, undo.
  await caretAfter('in 2024.');
  await page.keyboard.type(' Today');
  assert.equal(await body().locator('ins.marginalia-rev[data-own="1"]').last().textContent(), ' Today');
  await page.keyboard.press('Backspace');
  assert.equal(await body().locator('ins.marginalia-rev[data-own="1"]').last().textContent(), ' Toda', 'deleting your own insertion removes it');
  await page.keyboard.type('y.');
  await select('rose');
  await page.keyboard.type('climbed');
  assert.equal(await para('Taxes').locator('del.marginalia-rev').first().textContent(), 'rose');
  assert.equal(await para('Taxes').locator('ins.marginalia-rev').first().textContent(), 'climbed');
  await page.keyboard.press(`${mod}+z`);
  assert.equal(await para('Taxes').locator('del.marginalia-rev').count(), 0, 'undo removes the replacement');
  await page.keyboard.press(`${mod}+Shift+z`);
  assert.equal(await para('Taxes').locator('ins.marginalia-rev').first().textContent(), 'climbed', 'redo restores it');
  await select('Households');
  await page.keyboard.press('Backspace');
  assert.equal(await para('spend more').locator('del.marginalia-rev').first().textContent(), 'Households');

  // ---- 4. Join two paragraphs (tracked): a struck ¶ and a card; Reject splits them again.
  await page.evaluate(() => { const p = [...document.querySelectorAll('.marginalia-docx-editor-body p')].find((x) => x.textContent.startsWith('A closing')); const r = document.createRange(); r.setStart(p.firstChild, 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await page.keyboard.press('Backspace');
  assert.match(await para('The policy has strong support.').textContent(), /support\.¶A closing paragraph/);
  const joinCard = page.locator('.marginalia-docx-card').filter({ hasText: 'Paragraphs joined' });
  await joinCard.getByRole('button', { name: 'Reject' }).click();
  assert.equal(await para('A closing').textContent(), 'A closing paragraph to split.', 'Reject puts the paragraph back');
  // Shift+Enter: a tracked line break inside the paragraph.
  await caretAtEnd('See the');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Updated yearly.');
  assert.match(await para('See the').evaluate((el) => el.innerText), /county report\.\nUpdated yearly\./);
  assert.equal(await para('See the').locator('br').count() >= 1, true);
  // ---- 5. Accept another reviewer's change; delete their comment; add our own comment; bold a word.
  await page.locator('.marginalia-docx-card').filter({ hasText: 'Ana' }).getByRole('button', { name: 'Accept' }).click();
  assert.equal(await para('Growth').textContent(), 'Growth was steady.');
  await page.locator('.marginalia-docx-card.is-comment').filter({ hasText: 'Lee' }).getByRole('button', { name: 'Delete' }).click();
  await select('county report');
  await page.getByRole('button', { name: 'New comment', exact: true }).click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Link the 2025 edition.');
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  assert.match(await page.locator('.marginalia-docx-card.is-comment').textContent(), /Pat.*Link the 2025 edition\./s);
  await select('Check');
  await page.getByRole('button', { name: 'Bold (Ctrl/Cmd+B)' }).click();

  // ---- 6. AI review: a rewrite becomes a tracked change; a judgment call becomes a comment; a stale quote is listed.
  await page.evaluate(() => window.word.setReviewSuggestions([
    { id: 'r1', category: 'Plain language', rule: 'Style guide §2: prefer plain words', reason: 'Shorter and plainer.', original: 'A closing paragraph to split.', replacement: 'A final paragraph to split.' },
    { id: 'r2', category: 'Needs judgment', rule: 'Evidence policy', reason: 'Name the poll behind this claim.', original: 'The policy has strong support.', replacement: 'The policy has strong support.' },
    { id: 'r3', category: 'Tone', reason: 'Gone already.', original: 'Text that is not in the document', replacement: 'x' },
  ]));
  const aiCard = page.locator('.marginalia-docx-card.is-ai').filter({ hasText: 'Plain language' });
  assert.match(await aiCard.textContent(), /Marginalia AI.*Shorter and plainer\..*Rule: Style guide §2/s);
  assert.equal(await body().locator('[data-suggestion="r1"]').count(), 2);
  assert.match(await page.locator('.marginalia-docx-card.is-ai').filter({ hasText: 'Name the poll' }).textContent(), /Rule: Evidence policy/);
  assert.match(await page.locator('.marginalia-docx-card.is-ai').filter({ hasText: 'Gone already' }).textContent(), /Could not find this passage/);
  await aiCard.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: 'Suggested text' }).fill('A last paragraph to split.');
  await page.getByRole('button', { name: 'Use this text' }).click();
  assert.equal(await body().locator('ins[data-suggestion="r1"]').textContent(), 'A last paragraph to split.');
  // Clicking AI text in the page brings up its card.
  await body().locator('ins[data-suggestion="r1"]').click();
  await page.locator('.marginalia-docx-card.is-flash').waitFor();
  await page.locator('.marginalia-docx-card.is-ai').filter({ hasText: 'Gone already' }).getByRole('button', { name: 'Dismiss' }).click();

  // ---- 6b. Old toolbar tools on an existing document: list, spacing, table, picture, text box.
  await caretAfter('spend more');
  await page.getByRole('button', { name: 'Bulleted list', exact: true }).click();
  assert.equal(await para('spend more').getAttribute('data-list'), 'bullet');
  await page.getByRole('combobox', { name: 'Line spacing' }).selectOption('1.5');
  assert.equal(await para('spend more').evaluate((el) => el.style.lineHeight), '1.5');
  await page.getByRole('button', { name: 'Insert table', exact: true }).click();
  await page.keyboard.type('Year');
  assert.equal(await body().locator('table[data-new] td').first().textContent(), 'Year');
  await caretAfter('Updated yearly.');
  await page.getByRole('button', { name: 'Insert text box', exact: true }).click();
  await page.keyboard.type('Key point');
  assert.equal(await body().locator('div.marginalia-docx-textbox').textContent(), 'Key point');
  await page.evaluate(async () => {
    const png = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')).blob();
    await window.word.insertImageFile(new File([png], 'dot.png', { type: 'image/png' }));
  });
  assert.equal(await body().locator('p[data-new] img').count(), 1);
  // Footnote text is editable in place.
  await caretAfter('County assessor data, 2025');
  await page.keyboard.type(', table 3');

  // ---- 7. Enter splits a paragraph in place.
  await caretAfter('Growth was');
  await page.keyboard.press('Enter');
  await page.keyboard.type('New line');
  assert(await para('New line').count() === 1);

  for (const [theme, width] of [['theme-light', 1440], ['theme-dark', 1440], ['theme-light', 1024], ['theme-dark', 390], ['theme-light', 390]]) {
    await setTheme(page, theme);
    await page.setViewportSize({ width, height: 1000 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no horizontal scroll at ${width}`);
    await page.screenshot({ path: path.join(outputDir, `word-review-${theme}-${width}.png`) });
  }
  await setTheme(page, 'theme-light');
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ---- 8. Save writes into the original file; the page reloads from it.
  await page.keyboard.press(`${mod}+s`);
  await page.waitForFunction(() => document.querySelector('.marginalia-docx-status')?.textContent === 'Saved' || /Not saved/.test(document.querySelector('.marginalia-docx-status')?.textContent ?? ''));
  assert.equal(await status(), 'Saved', `save failed: ${await status()} ${JSON.stringify(await page.evaluate(() => window.lastPatch))}`);
  const markup = tool('docx-review-markup', { inputPath: docPath });
  const docXml = await partText(docPath, 'word/document.xml');
  const docParas = markup.paragraphs.filter((p) => p.part === 'word/document.xml');
  const visible = (i) => docParas[i].runs.filter((r) => r.type !== 'del').map((r) => r.text).join('');
  const texts = docParas.map((_, i) => visible(i));
  assert(texts.includes('Taxes climbed sharply in 2024. Today.'), texts.join(' | '));
  assert(texts.includes('See the county report.\nUpdated yearly.'), 'line break saved as w:br');
  assert(texts.includes('A closing paragraph to split.') || texts.includes('A last paragraph to split.'), 'rejected join leaves paragraphs apart');
  assert(texts.includes('Growth was'), 'split first half');
  assert(texts.some((t) => t.startsWith('New line')), 'split second half');
  const authors = new Set(markup.changes.map((c) => c.author));
  assert(authors.has('Pat') && authors.has('Marginalia AI') && !authors.has('Ana'), [...authors].join(','));
  assert.deepEqual(markup.comments.map((c) => [c.author, c.text]).sort(), [['Marginalia AI', 'Name the poll behind this claim.\nRule: Evidence policy'], ['Pat', 'Link the 2025 edition.']].sort());
  assert.match(docXml, /<w:footnoteReference w:id="1"\/>/);
  assert.match(docXml, /<w:b\/>[\s\S]{0,200}<w:t[^>]*>Check<\/w:t>/, 'bold applied to the selected word');
  assert.match(docXml, /<w:hyperlink [^>]*>[\s\S]*county report/);
  assert.match(docXml, /Georgia/);
  assert.match(docXml, /<w:numPr>[\s\S]{0,400}Households/, 'bulleted in the original');
  assert.match(docXml, /<w:spacing [^>]*w:line="360"/);
  assert.match(docXml, /<w:tbl>[\s\S]*Year[\s\S]*<\/w:tbl>/);
  assert.match(docXml, /<w:pBdr>[\s\S]*Key point/);
  assert.match(docXml, /<a:blip r:embed="rId\d+"\/>/);
  const notesXml = await partText(docPath, 'word/footnotes.xml');
  assert.match(notesXml, /County assessor data, 2025<\/w:t><\/w:r><w:ins [^>]*w:author="Pat"[^>]*><w:r><w:t>, table 3<\/w:t>/, 'footnote edit tracked in footnotes.xml');
  // After saving with Track changes on, the bold change and the split come back as cards.
  assert(await page.locator('.marginalia-docx-card').filter({ hasText: 'Formatted text' }).count() >= 1, 'formatting change card');
  assert(await page.locator('.marginalia-docx-card').filter({ hasText: 'New paragraph' }).count() >= 1, 'paragraph split card');
  assert.equal(await body().locator('p:has(img) .marginalia-mark').count(), 1, 'the new picture paragraph has its own Accept/Reject');
  const zipBefore = await JSZip.loadAsync(before);
  const zipAfter = await JSZip.loadAsync(fs.readFileSync(docPath));
  for (const [name, part] of Object.entries(zipBefore.files)) {
    if (part.dir || ['word/document.xml', 'word/comments.xml', 'word/footnotes.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml'].includes(name)) continue;
    assert((await part.async('nodebuffer')).equals(await zipAfter.file(name).async('nodebuffer')), `${name} must be unchanged`);
  }
  // After reload: what you see is the saved file.
  assert.match(await page.locator('.marginalia-docx-preview-bar span').textContent(), /Quick preview · \d+ tracked changes · 2 comments/);
  // Reject the new-paragraph card: the two halves join again, and that saves.
  await page.locator('.marginalia-docx-card').filter({ hasText: 'New paragraph' }).first().getByRole('button', { name: 'Reject' }).click();
  await page.keyboard.press(`${mod}+s`);
  await page.waitForFunction(() => /^(Saved|Not saved)/.test(document.querySelector('.marginalia-docx-status')?.textContent ?? ''), null, { timeout: 15000 }).catch(async () => { throw new Error(`Second save did not finish: ${await status()} / notices: ${await page.evaluate(() => JSON.stringify(window.qaNotices))}`); });
  assert.equal(await status(), 'Saved', await status());
  const rejoined = tool('docx-review-markup', { inputPath: docPath }).paragraphs.filter((p) => p.part === 'word/document.xml').map((p) => p.runs.filter((r) => r.type !== 'del').map((r) => r.text).join(''));
  assert(rejoined.some((t) => t.startsWith('Growth was') && t.includes('New line')), rejoined.join(' | '));
  assert.equal(await page.locator('.marginalia-docx-toolbar').isVisible(), true, 'still editing after save');
  await page.screenshot({ path: path.join(outputDir, 'word-after-save.png') });

  // ---- 9. A file changed in Word meanwhile is never overwritten.
  await caretAfter('Today.');
  await page.keyboard.type(' More');
  const sneaky = fs.readFileSync(docPath);
  fs.writeFileSync(docPath, Buffer.concat([sneaky]));
  await page.evaluate(() => { window.currentHash = 'changed-elsewhere'; window.word.sourceHash = 'stale'; });
  await page.keyboard.press(`${mod}+s`);
  await page.waitForFunction(() => /Not saved/.test(document.querySelector('.marginalia-docx-status')?.textContent ?? ''));
  assert.match(await status(), /changed in another app/);
  assert.equal(sha(docPath), crypto.createHash('sha256').update(sneaky).digest('hex'));

  // ---- 10. Optional: a real document opens, is editable, and saves in place.
  if (process.env.MARGINALIA_WORD_QA_INPUT) {
    const real = path.join(work, 'real.docx');
    fs.copyFileSync(process.env.MARGINALIA_WORD_QA_INPUT, real);
    await open(real);
    const counts = await page.evaluate(() => ({ editable: document.querySelectorAll('.marginalia-docx-editor-body [data-para]').length, locked: document.querySelectorAll('.marginalia-docx-locked').length }));
    console.log(`Real document: ${counts.editable} paragraphs editable in place, ${counts.locked} locked.`);
    assert(counts.editable > 0);
    await page.getByRole('button', { name: 'Edit in Marginalia' }).click();
    const target = await page.evaluate(() => document.querySelector('.marginalia-docx-editor-body p[data-para]:not(:empty)')?.textContent?.slice(0, 20));
    await caretAfter(target);
    await page.keyboard.type(' (edited)');
    await page.keyboard.press(`${mod}+s`);
    await page.waitForFunction(() => /^(Saved|Not saved)/.test(document.querySelector('.marginalia-docx-status')?.textContent ?? ''));
    assert.equal(await status(), 'Saved', await status());
    const original = await JSZip.loadAsync(fs.readFileSync(process.env.MARGINALIA_WORD_QA_INPUT));
    const saved = await JSZip.loadAsync(fs.readFileSync(real));
    for (const [name, part] of Object.entries(original.files)) {
      if (part.dir || name === 'word/document.xml') continue;
      assert((await part.async('nodebuffer')).equals(await saved.file(name).async('nodebuffer')), `${name} must be unchanged`);
    }
    await page.screenshot({ path: path.join(outputDir, 'word-real-document.png') });
  }

  const visualDoc = path.join(work, 'Visual.docx');
  await buildFixture(visualDoc);
  await open(visualDoc);
  await page.evaluate((base) => {
    window.word.vaultBasePath = () => base;
    window.word.app.workspace.revealLeaf = async () => {};
    window.word.openAgentWithPrompt = async prompt => { window.designPrompt = prompt; };
    window.word.app.vault.adapter.exists = async () => true;
    window.word.app.vault.createBinary = async (name, bytes) => { await window.nodeWrite(`${base}/${name}`, window.bytesToB64(bytes)); };
  }, work);
  await page.getByRole('button', { name: 'Edit in Marginalia' }).click();
  await caretAfter('The policy has strong support.');
  await page.getByRole('button', { name: 'Design chart, table or graphic', exact: true }).click();
  assert.deepEqual(errors, [], 'design request opens without browser errors');
  await page.getByRole('combobox', { name: 'Start with' }).selectOption('ideas');
  await page.getByRole('button', { name: 'Suggest visuals', exact: true }).click();
  const prompt = await page.evaluate(() => window.designPrompt);
  assert.match(prompt, /what data and sources each needs/);
  assert.match(prompt, /complementary image/);
  assert.match(prompt, /Current draft text:.*Property tax brief/s);
  const requestId = JSON.parse(/```marginalia-document-visual\n([^`]+)```/.exec(prompt)[1]).requestId;
  const visual = { requestId, title: 'Evidence table', kind: 'table', columns: ['Source', 'Year'], rows: [['County <report>', '2025']], caption: 'Source: county report.' };
  await page.evaluate(async visual => {
    const parsed = MarginaliaDocxQA.parseDocumentVisual('Design ready.\n```marginalia-document-visual\n' + JSON.stringify(visual) + '\n```');
    await MarginaliaDocxQA.previewDocumentVisual(parsed.visual);
  }, visual);
  assert.equal(await body().locator('table').count(), 0, 'preview does not edit document');
  assert.equal(await page.getByRole('dialog').locator('table td').first().textContent(), 'County <report>');
  await page.getByRole('dialog').locator('textarea').fill('Include the survey too');
  await page.getByRole('button', { name: 'Refine with Marginalia', exact: true }).click();
  assert.match(await page.evaluate(() => window.designPrompt), /Include the survey too/);
  await page.evaluate(v => MarginaliaDocxQA.previewDocumentVisual(v), visual);
  await page.getByRole('button', { name: 'Insert into draft', exact: true }).click();
  assert.equal(await body().locator('table').count(), 1);
  await page.evaluate(v => MarginaliaDocxQA.previewDocumentVisual(v), visual);
  assert.equal(await page.getByRole('dialog').count(), 0, 'an already inserted reply cannot insert again');
  assert.equal(await body().locator('table').evaluate(el => el.previousElementSibling.textContent), 'The policy has strong support.');
  assert.equal(await body().locator('table').evaluate(el => el.nextElementSibling.textContent), visual.caption);
  assert.equal(await body().locator('table img').count(), 0);
  await page.keyboard.press(`${mod}+z`);
  assert.equal(await body().locator('table').count(), 0, 'one undo removes visual and caption');
  await page.keyboard.press(`${mod}+Shift+z`);
  assert.equal(await body().locator('table').count(), 1);
  const imagePath = path.join(work, 'Existing.png');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 540;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = '#222'; ctx.font = 'bold 32px Arial'; ctx.fillText('Example chart for insertion testing', 40, 65);
    for (const [i, value] of [120, 250, 180].entries()) { ctx.fillStyle = i === 1 ? '#aa2222' : '#888'; ctx.fillRect(90 + i * 250, 430 - value, 120, value); }
    ctx.fillStyle = '#555'; ctx.font = '20px Arial'; ctx.fillText('Illustrative QA data', 40, 505);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  fs.writeFileSync(imagePath, process.env.MARGINALIA_WORD_QA_IMAGE ? fs.readFileSync(process.env.MARGINALIA_WORD_QA_IMAGE) : Buffer.from(png, 'base64'));
  fs.mkdirSync(path.join(work, 'Marginalia/Designs'), { recursive: true });
  await caretAfter('A closing paragraph to split.');
  await page.getByRole('button', { name: 'Design chart, table or graphic', exact: true }).click();
  await page.getByRole('combobox', { name: 'Start with' }).selectOption('existing');
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles(imagePath);
  await page.getByRole('button', { name: 'Preview file', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[role=dialog] img') || document.querySelector('[role=dialog] [role=status]')?.textContent);
  assert.equal(await page.getByRole('button', { name: 'Insert into draft', exact: true }).count(), 1, await page.getByRole('dialog').textContent());
  for (const [width, theme] of [[800, 'theme-dark'], [1440, 'theme-light'], [390, 'theme-dark']]) {
    await page.setViewportSize({ width, height: 1000 }); await setTheme(page, theme);
    assert(await page.getByRole('button', { name: 'Insert into draft', exact: true }).isVisible());
    await page.screenshot({ path: path.join(outputDir, `visual-preview-${width}-${theme}.png`) });
  }
  await page.getByRole('button', { name: 'Insert into draft', exact: true }).click();
  assert.equal(await body().locator('img').count(), 1);
  await page.keyboard.press(`${mod}+s`);
  await page.waitForFunction(() => /^(Saved|Not saved)/.test(document.querySelector('.marginalia-docx-status')?.textContent ?? ''));
  assert.equal(await status(), 'Saved');
  const visualZip = await JSZip.loadAsync(fs.readFileSync(visualDoc));
  assert.match(await visualZip.file('word/document.xml').async('string'), /County &lt;report&gt;/);
  assert(Object.keys(visualZip.files).some(name => name.startsWith('word/media/')));
  assert.equal(await body().locator('table').count(), 1, 'editable table survives save and reload');
  assert.equal(await body().locator('img').count(), 1, 'embedded image survives save and reload');
  await caretAfter('The policy has strong support.');
  await page.getByRole('button', { name: 'Design chart, table or graphic', exact: true }).click();
  await page.getByRole('combobox', { name: 'Start with' }).selectOption('existing');
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'Evidence.csv', mimeType: 'text/csv', buffer: Buffer.from('Source,Note\n"County, east","Literal <text>"\n') });
  await page.getByRole('button', { name: 'Preview file', exact: true }).click();
  await page.getByRole('button', { name: 'Insert into draft', exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').locator('td').first().textContent(), 'County, east');
  await page.getByRole('button', { name: 'Insert into draft', exact: true }).click();
  assert.equal(await body().locator('table').count(), 2, 'existing CSV becomes another editable table');
  await page.keyboard.press(`${mod}+s`);
  await page.waitForFunction(() => /^(Saved|Not saved)/.test(document.querySelector('.marginalia-docx-status')?.textContent ?? ''));
  assert.equal(await status(), 'Saved');
  assert.equal(await body().locator('table').count(), 2);


  // A natural chat request remembers the last editor paragraph without opening the request form.
  await para('The policy has strong support.').click();
  await page.keyboard.press('End');
  const naturalPrompt = await page.evaluate(() => {
    const chat = document.body.createEl('textarea'); chat.focus();
    return MarginaliaDocxQA.visualChatContext('Now I want to think of an image to complement the analysis', [window.word]);
  });
  assert.match(naturalPrompt, /discussion before creation/);
  assert.equal(await page.getByRole('dialog').count(), 0, 'chat does not force the Add visual form');
  const naturalId = JSON.parse(/```marginalia-document-visual\n([^`]+)```/.exec(naturalPrompt)[1]).requestId;
  await page.evaluate(id => MarginaliaDocxQA.previewDocumentVisual({ requestId: id, title: 'Chosen visual concept', kind: 'table', columns: ['Concept'], rows: [['Complement the analysis']] }), naturalId);
  await page.getByRole('button', { name: 'Insert into draft', exact: true }).click();
  assert.equal(await body().locator('table').filter({ hasText: 'Complement the analysis' }).evaluate(el => el.previousElementSibling.textContent), 'The policy has strong support.');

  // Every HTML preview has a visible image export, independent of chart-specific controls.
  await page.evaluate(async () => {
    document.body.replaceChildren();
    const container = document.body.createDiv(); container.createDiv(); container.createDiv();
    const preview = Object.create(MarginaliaDocxQA.MarginaliaPreviewView.prototype);
    window.preview = preview; preview.containerEl = container;
    preview.current = { kind: 'html', title: 'timeline_draft_v6.html', absolutePath: '/vault/timeline_draft_v6.html', html: '<h1>Timeline graphic</h1><svg width="600" height="300"><rect width="600" height="300" fill="#ccc"/></svg>' };
    preview.app = {}; preview.leaf = { detach() {} };
    await preview.onOpen();
  });
  for (const [width, theme] of [[390, 'theme-dark'], [800, 'theme-light'], [1440, 'theme-light']]) {
    await page.setViewportSize({ width, height: 900 }); await setTheme(page, theme);
    assert(await page.getByRole('button', { name: 'Export PNG', exact: true }).isVisible());
    assert(await page.getByRole('button', { name: 'Export SVG', exact: true }).isVisible());
    const bounds = await page.getByRole('button', { name: 'Export PNG', exact: true }).boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= width, 'image export stays within the viewport');
    await page.screenshot({ path: path.join(outputDir, `html-preview-export-${width}-${theme}.png`) });
  }
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click();
  await page.waitForFunction(() => window.qaNotices.some(text => /does not expose its Electron export window/.test(text)));
  assert(await page.getByRole('button', { name: 'Export PNG', exact: true }).isEnabled(), 'a missing Electron host restores the export button');
  await page.evaluate(() => { window.preview.current = { kind: 'table', title: 'Data', rows: [['A'], ['B']] }; window.preview.render(); });
  assert.equal(await page.getByRole('button', { name: 'Export PNG', exact: true }).isVisible(), false, 'HTML export is not offered for a data-only table');
  assert.equal(await page.getByRole('button', { name: 'Export SVG', exact: true }).isVisible(), false);

  assert.deepEqual(errors, []);
  await browser.close();
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`Word editor checks passed. Screenshots: ${outputDir}`);
})().catch(async (error) => {
  console.error(error);
  process.exit(1);
});

async function setTheme(page, theme) {
  await page.evaluate((theme) => {
    document.body.className = theme;
    const dark = theme === 'theme-dark';
    const values = { '--background-primary': dark ? '#1e1e1e' : '#ffffff', '--background-secondary': dark ? '#262626' : '#f3f3f3', '--text-normal': dark ? '#dddddd' : '#222222', '--text-muted': dark ? '#a0a0a0' : '#5c5c5c', '--text-faint': dark ? '#808080' : '#8a8a8a', '--background-modifier-border': dark ? '#3a3a3a' : '#d6d6d6', '--background-modifier-hover': dark ? '#2c2c2c' : '#ececec', '--interactive-accent': '#7b6cd9', '--text-on-accent': '#ffffff', '--text-error': dark ? '#ff8a80' : '#c62828', '--font-text': 'Georgia, serif' };
    for (const [k, v] of Object.entries(values)) document.documentElement.style.setProperty(k, v);
  }, theme);
}
