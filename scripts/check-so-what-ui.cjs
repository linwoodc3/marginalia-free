/** Production email renderer and catch-up modal, with only Obsidian host APIs adapted. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const output = process.env.MARGINALIA_COACH_QA_DIR || path.join(os.tmpdir(), 'marginalia-so-what-ui');
fs.mkdirSync(output, { recursive: true });
const externals = ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', '@anthropic-ai/sandbox-runtime'];
esbuild.buildSync({ entryPoints: [path.join(root, 'src/skills/soWhatInputModal.ts')], bundle: true, platform: 'browser', format: 'iife', globalName: 'CoachModalQA', outfile: path.join(output, 'modal.js'), external: externals, logLevel: 'silent' });
esbuild.buildSync({ entryPoints: [path.join(root, 'src/services/artifactPreview.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(output, 'artifact.cjs'), loader: { '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
const P = require(path.join(output, 'artifact.cjs'));
const built = P.buildVersion({value:{artifact:'so-what-practice',id:'practice',basis:{read:['User report; timing not checked']},data:{event:'The review team now asks for two extra approvals.',audience:'Me, preparing a client delivery',question:'Will the added approvals affect the delivery date?',options:[{claim:'Reviews could take longer',mechanism:'Two more people must approve before delivery.',test:'Check whether approvals are sequential and how long they took.'},{claim:'The date may not change',mechanism:'Reviews might run in parallel within the current window.',test:'Check the workflow and schedule slack.'}],draft:'The new process could delay my client delivery.',feedback:'Explain how the added approvals affect the schedule.',evidence:['User-reported: two extra approvals.'],unknowns:['No workflow or timing data supplied.'],next_question:'How would the approvals change the time needed before delivery?'}}});
assert.equal(built.ok,true); assert.equal(built.version.problem,undefined);
fs.writeFileSync(path.join(output,'worksheet.html'),built.version.html);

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
    await page.addScriptTag({ path: path.join(output, 'modal.js') });
    await page.evaluate(() => { window.modal = new CoachModalQA.SoWhatInputModal({}, prompt => window.submitted=prompt); window.modal.onOpen(); });
    assert.equal(await page.locator('#modal details[open]').count(),0);
    await page.getByRole('button',{name:'Use in chat'}).click();
    assert.equal(await page.evaluate(()=>window.submitted),undefined);
    assert.match(await page.evaluate(()=>window.lastNotice),/Add a change/);
    await page.locator('#modal textarea').first().fill('The review team added two approvals.');
    await page.getByText('Add context or a draft (optional)',{exact:true}).click();
    await page.locator('#modal input').fill('Me, preparing a delivery');
    await page.locator('#modal textarea').nth(1).fill('It could delay delivery.');
    await page.locator('#modal select').selectOption('show');
    await page.getByRole('button',{name:'Use in chat'}).click();
    assert.match(await page.evaluate(()=>window.submitted),/worked example/);
    assert.match(await page.evaluate(()=>window.submitted),/It could delay delivery/);
    await page.evaluate(()=>window.modal.onOpen());
    for (const width of [1024,390]) {
      await page.setViewportSize({width,height:768});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.screenshot({path:path.join(output,`starter-${width}.png`),fullPage:true});
    }
    await page.goto('file://' + path.join(output,'worksheet.html'));
    await page.getByRole('heading',{name:'Possible implications',exact:true}).click();
    await page.getByText('Reviews could take longer',{exact:true}).click();
    assert(await page.getByText('Check whether approvals are sequential and how long they took.',{exact:true}).isVisible());
    for (const width of [1024,390]) {
      await page.setViewportSize({width,height:768});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.screenshot({path:path.join(output,`worksheet-${width}.png`),fullPage:true});
    }
    await page.getByRole('button',{name:'Switch between light and dark'}).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.screenshot({path:path.join(output,'worksheet-dark.png'),fullPage:true});
    assert.deepEqual(errors,[]);
    console.log(`Production coach starter and house-style worksheet passed at 1024 and 390px, with report light/dark checks. Screenshots: ${output}`);
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
