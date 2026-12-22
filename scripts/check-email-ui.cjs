/** Production email renderer and catch-up modal, with only Obsidian host APIs adapted. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const output = process.env.MARGINALIA_EMAIL_QA_DIR || path.join(os.tmpdir(), 'marginalia-email-ui');
fs.mkdirSync(output, { recursive: true });
const externals = ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', '@anthropic-ai/sandbox-runtime'];
for (const [name, source] of [['EmailPreviewQA', 'src/previewView.ts'], ['EmailModalQA', 'src/skills/emailCatchUpInputModal.ts']]) {
  esbuild.buildSync({ entryPoints: [path.join(root, source)], bundle: true, platform: 'browser', format: 'iife', globalName: name, outfile: path.join(output, name + '.js'), external: externals, loader: { '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
    await page.setContent('<body><main id="preview"></main><div id="modal"></div></body>');
    await page.addStyleTag({ path: path.join(root, 'styles.css') });
    await page.addStyleTag({ content: ':root{--text-normal:#222;--text-muted:#666;--font-ui-small:14px;--background-primary:#fff;--background-secondary:#eee;--background-modifier-border:#ccc;--interactive-accent:#8855aa}body{font:16px/1.5 system-ui;margin:24px;color:var(--text-normal);background:var(--background-primary)}body.theme-dark{--text-normal:#eee;--text-muted:#aaa;--background-primary:#191919;--background-secondary:#222;--background-modifier-border:#444}#preview{max-width:850px;margin:auto}#modal{max-width:660px;margin:auto}.setting-item{display:flex;justify-content:space-between;gap:16px;margin:12px 0}.setting-item-description{font-size:13px;color:var(--text-muted)}textarea{width:240px}button{padding:6px 12px}summary{cursor:pointer}' });
    await page.evaluate(() => {
      HTMLElement.prototype.createEl = function(tag, options = {}) { const el = document.createElement(tag); if (options.cls) el.className = options.cls; if (options.text) el.textContent = options.text; for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value); this.append(el); return el; };
      HTMLElement.prototype.createDiv = function(options) { return this.createEl('div', options); };
      HTMLElement.prototype.createSpan = function(options) { return this.createEl('span', options); };
      HTMLElement.prototype.setText = function(text) { this.textContent = text; };
      HTMLElement.prototype.empty = function() { this.replaceChildren(); };
      HTMLElement.prototype.addClass = function(...names) { this.classList.add(...names); };
      HTMLElement.prototype.removeClass = function(...names) { this.classList.remove(...names); };
      HTMLElement.prototype.hasClass = function(name) { return this.classList.contains(name); };
      HTMLElement.prototype.toggleClass = function(name, value) { this.classList.toggle(name, value); };
      HTMLElement.prototype.setAttr = function(key, value) { this.setAttribute(key, value); };
      HTMLElement.prototype.show = function() { this.style.display = ''; };
      HTMLElement.prototype.hide = function() { this.style.display = 'none'; };
      HTMLElement.prototype.toggle = function(show) { show ? this.show() : this.hide(); };
      class Mock {}
      class Modal { constructor(app) { this.app = app; this.contentEl = document.querySelector('#modal'); } close() { this.onClose(); } }
      class Setting {
        constructor(container) { this.settingEl = container.createDiv({ cls: 'setting-item' }); const info = this.settingEl.createDiv(); this.name = info.createDiv(); this.desc = info.createDiv({ cls: 'setting-item-description' }); this.controls = this.settingEl.createDiv(); }
        setName(text) { this.name.textContent = text; return this; }
        setDesc(text) { this.desc.textContent = text; return this; }
        control(tag, callback, type) { const el = this.controls.createEl(tag); if (type) el.type = type; const obj = { inputEl: el, setValue(value) { if (type === 'checkbox') el.checked = value; else el.value = value; return obj; }, setPlaceholder(text) { el.placeholder = text; return obj; }, onChange(fn) { el.addEventListener(tag === 'select' || type === 'checkbox' ? 'change' : 'input', () => fn(type === 'checkbox' ? el.checked : el.value)); return obj; }, addOption(value, text) { el.add(new Option(text, value)); return obj; } }; callback(obj); return this; }
        addText(callback) { return this.control('input', callback); }
        addTextArea(callback) { return this.control('textarea', callback); }
        addDropdown(callback) { return this.control('select', callback); }
        addToggle(callback) { return this.control('input', callback, 'checkbox'); }
        addButton(callback) { const el = this.controls.createEl('button'); const obj = { setButtonText(text) { el.textContent = text; return obj; }, setCta() { return obj; }, onClick(fn) { el.onclick = fn; return obj; } }; callback(obj); return this; }
      }
      const obsidian = new Proxy({ Modal, Setting, Notice: class { constructor(message) { window.lastNotice = message; } }, setIcon: () => {}, normalizePath: (p) => p }, { get: (obj, key) => obj[key] || Mock });
      window.require = (name) => name === 'obsidian' ? obsidian : name === 'util' ? { promisify: () => async () => ({ stdout: '' }) } : name === 'os' ? { tmpdir: () => '/tmp', homedir: () => '/tmp' } : name === 'path' ? { join: (...parts) => parts.join('/'), sep: '/' } : name === 'electron' ? { shell: {} } : {};
      window.process = { platform: 'darwin', env: {} };
    });
    await page.addScriptTag({ path: path.join(output, 'EmailPreviewQA.js') });
    await page.addScriptTag({ path: path.join(output, 'EmailModalQA.js') });
    await page.evaluate(() => {
      const view = Object.create(EmailPreviewQA.MarginaliaPreviewView.prototype);
      view.bodyEl = document.querySelector('#preview');
      view.current = { kind: 'email', title: 'message.msg', absolutePath: '/tmp/message.msg', source: 'From: Legal\nSubject: Review', sourceLabel: 'Show headers', email: { subject: 'Review needed before Friday', from: 'Legal <legal@example.com>', to: 'You <you@example.com>', cc: '', date: 'Mon, 05 Oct 2026 09:00:00 -0400', body: 'Please check the revised draft.\n\n<img src="https://tracker.example/pixel">', attachments: [{ name: 'Draft.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }] } };
      view.render();
    });
    assert.equal(await page.locator('.marginalia-email-preview h1').textContent(), 'Review needed before Friday');
    assert.equal(await page.locator('.marginalia-email-preview img').count(), 0);
    assert.equal(await page.locator('.marginalia-email-preview details[open]').count(), 0);
    await page.getByText('Attachments (1)', { exact: true }).click();
    assert(await page.getByText('Draft.docx · application/vnd.openxmlformats-officedocument.wordprocessingml.document', { exact: true }).isVisible());
    await page.getByText('Show headers', { exact: true }).click();
    assert(await page.locator('.marginalia-email-details pre').isVisible());
    for (const theme of ['light', 'dark']) {
      await page.evaluate((theme) => document.body.className = `theme-${theme}`, theme);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(output, `email-${theme}.png`) });
    }
    await page.evaluate(() => {
      document.querySelector('#preview').empty();
      window.modal = new EmailModalQA.EmailCatchUpInputModal({}, { responsibilities: '', priorities: '', people: '' }, (request, remember) => { window.submitted = { request, remember }; });
      window.modal.onOpen();
    });
    await page.getByRole('button', { name: 'Use in chat' }).click();
    assert.equal(await page.evaluate(() => window.submitted), undefined);
    assert.match(await page.evaluate(() => window.lastNotice), /start/);
    await page.locator('#modal select').selectOption('files');
    assert.equal(await page.locator('#modal input[type="checkbox"]').first().isVisible(), false);
    await page.locator('#modal input').first().fill('/tmp/saved-emails');
    await page.locator('#modal input[type="date"]').first().fill('2026-09-01');
    await page.locator('#modal input[type="date"]').last().fill('2026-10-05');
    await page.locator('#modal textarea').first().fill('Own the review cycle');
    await page.locator('#modal input[type="checkbox"]').last().check();
    await page.screenshot({ path: path.join(output, 'catch-up-form.png'), fullPage: true });
    await page.getByRole('button', { name: 'Use in chat' }).click();
    const submitted = await page.evaluate(() => window.submitted);
    assert.equal(submitted.request.source, 'files');
    assert.equal(submitted.request.start, '2026-09-01');
    assert.equal(submitted.request.focus.responsibilities, 'Own the review cycle');
    assert.equal(submitted.remember, true);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(`Email renderer and catch-up form passed at 1024×768, light/dark. Screenshots: ${output}`);
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
