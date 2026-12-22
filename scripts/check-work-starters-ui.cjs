/** Actual landing -> inline choices -> overlays, adapted Obsidian host, no account access. */
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const { installHost } = require('./qa/obsidian-host.cjs');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'tmp-artifacts/work-starters');
fs.mkdirSync(out, { recursive: true });
(async () => {
  await esbuild.build({ stdin: { contents: "export { MarginaliaView } from './src/view';", resolveDir: root }, bundle: true, platform: 'browser', format: 'iife', globalName: 'WorkQA', outfile: path.join(out, 'work.js'), define: { __MARGINALIA_EDITION__: '"personal"' }, external: ['obsidian', 'electron', 'fs', 'fs/promises', 'node:*', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', 'net', 'tls', 'readline', 'worker_threads', 'sql.js', '@anthropic-ai/sandbox-runtime'], loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.py': 'text' }, logLevel: 'error' });
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    for (const theme of ['theme-light', 'theme-dark']) for (const width of [320, 800, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      page.on('pageerror', e => errors.push(e.message));
      page.on('requestfailed', r => errors.push(r.url() + ': ' + r.failure()?.errorText));
      await page.setContent(`<body class="${theme}"><div id="host" class="marginalia-chat-root" style="width:100%;height:auto"></div></body>`);
      if (process.env.MARGINALIA_OBSIDIAN_CSS) await page.addStyleTag({ path: process.env.MARGINALIA_OBSIDIAN_CSS });
      await page.addStyleTag({ path: path.join(root, 'styles.css') });
      await page.addStyleTag({ content: 'body{overflow:auto!important;margin:0}.modal{position:fixed;inset:12px auto auto 50%;transform:translateX(-50%);max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);width:600px;padding:16px;box-sizing:border-box;background:var(--background-primary);overflow:auto;z-index:100}' });
      await page.evaluate(installHost);
      await page.evaluate(() => {
        HTMLElement.prototype.createSvg = SVGElement.prototype.createSvg = function (tag, options = {}) {
          const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
          for (const [key, value] of Object.entries(options.attr || {})) element.setAttribute(key, value);
          if (options.cls) element.setAttribute('class', options.cls);
          this.append(element); return element;
        };
        const api = window.require('obsidian');
        api.Modal = class {
          constructor(app) { this.app = app; this.modalEl = document.createElement('div'); this.modalEl.className = 'modal'; this.titleEl = this.modalEl.createDiv({ cls: 'modal-title' }); this.contentEl = this.modalEl.createDiv({ cls: 'modal-content' }); }
          open() { document.body.append(this.modalEl); this.onOpen?.(); }
          close() { this.onClose?.(); this.modalEl.remove(); }
        };
        const original = window.require;
        const entry = (name, folder) => ({ name, isDirectory: () => folder, isFile: () => !folder });
        const promises = { readdir: async dir => dir === '/vault' ? [entry('Research', true), entry('brief.docx', false)] : [], readFile: async () => { throw new Error('ENOENT'); } };
        window.require = name => {
          const normalized = name.replace(/^node:/, '');
          if (normalized === 'fs/promises') return promises;
          if (normalized === 'electron') return { ...original('electron'), remote: undefined };
          return original(normalized);
        };
      });
      await page.addScriptTag({ path: path.join(out, 'work.js') });
      await page.evaluate(() => {
        const v = Object.create(WorkQA.MarginaliaView.prototype);
        v.app = { vault: { adapter: { getBasePath: () => '/vault' } } };
        v.plugin = { activeSkillRun: null, settings: { preferredWorkFormat: 'docx', agentPluginFolders: [], connectors: [], disabledConnectorNames: [], ignoredAgentPluginKeys: [] }, saveSettings: async () => {} };
        v.inputEl = document.createElement('textarea'); v.outputEl = document.getElementById('host'); v.modelRegistry = { primary: () => ({}) };
        v.focusInputWithText = text => { window.prepared = text; };
        v.runSelectedSummary = async selection => { window.selected = selection; };
        window.view = v; v.renderConversationHero();
      });
      assert.equal(await page.locator('.marginalia-work-starters button:visible').count(), 3);
      assert.equal(await page.locator('.marginalia-work-card:visible').count(), 0);
      assert.equal(await page.locator('.marginalia-starter-art:visible').count(), 0);
      await page.screenshot({ path: path.join(out, `${theme}-${width}-landing.png`), fullPage: true });
      const expand = page.getByRole('button', { name: 'Create a file', exact: true });
      await expand.click();
      assert.equal(await expand.getAttribute('aria-expanded'), 'true');
      assert.equal(await page.locator('.marginalia-work-card:visible').count(), 6);
      assert.equal(await page.getByRole('button', { name: 'Dashboard Interactive HTML · key numbers and trends', exact: true }).isEnabled(), true);
      assert.equal(await page.getByRole('button', { name: 'Movie or animation Interactive HTML or MP4', exact: true }).isEnabled(), true);
      for (const [kind, part] of [['word', '.art-line'], ['slides', '.art-thumbnail-1'], ['sheet', '.art-cell-selection'], ['chart', '.art-bar'], ['dashboard', '.art-bar'], ['movie', '.art-playhead']]) {
        const target = page.locator(`.is-${kind} ${part}`).first();
        await page.mouse.move(0, 0);
        assert.equal(await target.evaluate(e => getComputedStyle(e).animationName), 'none');
        await target.locator('xpath=ancestor::button').hover();
        assert.notEqual(await target.evaluate(e => getComputedStyle(e).animationName), 'none');
        assert.equal(await target.evaluate(e => getComputedStyle(e).animationIterationCount), 'infinite');
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await page.locator('.is-movie .art-playhead').evaluate(e => getComputedStyle(e).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.mouse.move(0, 0);
      assert.equal(await page.locator('.marginalia-work-choices').evaluate(e => e.scrollWidth > e.clientWidth + 1), false);
      await page.screenshot({ path: path.join(out, `${theme}-${width}-expanded.png`), fullPage: true });
      for (const [label, format] of [['Word document .docx', 'docx'], ['Presentation PowerPoint · .pptx', 'pptx'], ['Spreadsheet Excel · .xlsx', 'xlsx'], ['Chart Interactive HTML or SVG', 'html']]) {
        await page.getByRole('button', { name: label, exact: true }).focus(); await page.keyboard.press('Enter');
        if (format !== 'html') {
          const options = page.locator('.modal .marginalia-document-options');
          assert.equal(await options.count(), 1);
          assert.equal(await options.evaluate(e => e.open), false, 'file and design options stay secondary');
          if (format === 'docx') await page.screenshot({ path: path.join(out, `${theme}-${width}-document.png`) });
          await options.locator('summary').click();
        }
        assert.equal(await page.getByRole('combobox', { name: 'File format' }).inputValue(), format);
        assert.equal((await page.locator('.modal .marginalia-design-tile[aria-checked="true"]').getAttribute('data-profile')), 'economist-inspired');
        // Five design tiles, each the same sample content in its own look.
        assert.equal(await page.locator('.modal .marginalia-design-tile').count(), 5);
        assert.equal(await page.locator('.modal .marginalia-starter-art.is-autoplay').count(), 1);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      }
      await page.getByRole('button', { name: 'Dashboard Interactive HTML · key numbers and trends', exact: true }).click();
      assert.equal(await page.locator('.modal h2').innerText(), 'Create a dashboard');
      assert.equal(await page.getByRole('combobox', { name: 'File format' }).count(), 0);
      // Keyboard: arrows move the choice like any radio group.
      await page.locator('.modal .marginalia-design-tile[data-profile="economist-inspired"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal((await page.locator('.modal .marginalia-design-tile[aria-checked="true"]').getAttribute('data-profile')), 'reuters-inspired');
      // Custom shows colour controls; a bad colour is shown as an error, not silently replaced.
      await page.locator('.modal .marginalia-design-tile[data-profile="custom"]').click();
      await page.getByRole('textbox', { name: 'Custom accent colour (hex)' }).fill('purple');
      assert.match(await page.locator('.modal .marginalia-design-error').innerText(), /hex colour/);
      await page.getByRole('textbox', { name: 'Custom accent colour (hex)' }).fill('#7A1FA2');
      assert.equal(await page.locator('.modal .marginalia-design-error').innerText(), '');
      await page.screenshot({ path: path.join(out, `${theme}-${width}-design-custom.png`), fullPage: true });
      await page.locator('.modal .marginalia-design-tile[data-profile="nyt-inspired"]').click();
      assert.equal(await page.locator('.modal .marginalia-design-custom').isVisible(), false);
      await page.locator('.modal textarea').fill('Weekly claims by region from the attached spreadsheet.');
      await page.screenshot({ path: path.join(out, `${theme}-${width}-dashboard.png`), fullPage: true });
      await page.getByRole('button', { name: 'Use in chat', exact: true }).click();
      // The chat shows one short line; the full instructions go to the agent with it.
      assert.equal(await page.evaluate(() => window.prepared), 'Create a dashboard, NYT-inspired: Weekly claims by region from the attached spreadsheet.');
      assert.match(await page.evaluate(() => window.view.pendingTaskInstructions), /spec\.layout "dashboard"/);
      assert.match(await page.evaluate(() => window.view.pendingTaskInstructions), /generic AI-made page look/);
      await page.evaluate(() => { window.view.pendingTaskInstructions = null; });
      assert.equal(await page.evaluate(() => window.view.plugin.settings.preferredVisualStyle), 'nyt');
      assert.equal(await page.evaluate(() => window.view.plugin.settings.preferredDesign.profile), 'nyt-inspired');
      await page.evaluate(() => { window.view.inputEl.value = ''; });
      await page.getByRole('button', { name: 'Movie or animation Interactive HTML or MP4', exact: true }).click();
      assert.equal((await page.locator('.modal .marginalia-design-tile[aria-checked="true"]').getAttribute('data-profile')), 'nyt-inspired', 'the movie dialog remembers the design');
      await page.locator('.modal .marginalia-design-tile[data-profile="reuters-inspired"]').click();
      await page.getByRole('textbox', { name: 'What should the movie or animation show?' }).fill('Show the key findings in the attached report.');
      await page.getByRole('combobox', { name: 'Movie output' }).selectOption('mp4');
      await page.getByRole('button', { name: 'Use in chat', exact: true }).click();
      assert.equal(await page.evaluate(() => window.prepared), 'Create an MP4 movie, Reuters-inspired: Show the key findings in the attached report.');
      assert.match(await page.evaluate(() => window.view.pendingTaskInstructions), /native make_movie tool/);
      assert.match(await page.evaluate(() => window.view.pendingTaskInstructions), /Also export MP4/);
      assert.match(await page.evaluate(() => window.view.pendingTaskInstructions), /profile":"reuters-inspired"/);
      assert.match(await page.evaluate(() => window.view.pendingTaskInstructions), /words about style, colour, imagery, and mood take priority/);
      await page.evaluate(() => { window.view.pendingTaskInstructions = null; });
      await page.evaluate(() => { window.view.plugin.settings.preferredVisualStyle = 'economist'; delete window.view.plugin.settings.preferredDesign; });
      assert.equal(await page.evaluate(() => window.view.plugin.settings.preferredWorkFormat), 'docx');
      await expand.click();
      assert.equal(await page.locator('.marginalia-work-card:visible').count(), 0);
      // Exercise the real summary button + openSummarySources method, not an override.
      await page.getByRole('button', { name: 'Summarize documents', exact: true }).click();
      assert.equal(await page.getByRole('combobox', { name: 'Summary report format' }).inputValue(), 'html');
      await page.getByRole('combobox', { name: 'Summary report format' }).selectOption('docx');
      await page.locator('summary').filter({ hasText: 'More ways to add' }).click();
      await page.locator('.marginalia-summary-local-entries').waitFor();
      const fileRow = page.locator('.marginalia-summary-local-entries .setting-item').filter({ has: page.getByText('brief.docx', { exact: true }) });
      await fileRow.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('button', { name: 'Add this folder', exact: true }).click();
      await page.screenshot({ path: path.join(out, `${theme}-${width}-sources.png`), fullPage: true });
      assert.equal(await page.locator('.modal').evaluate(e => e.scrollWidth > e.clientWidth + 1), false);
      await page.getByRole('button', { name: 'Summarize', exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.selected.filePaths), ['/vault/brief.docx']);
      assert.deepEqual(await page.evaluate(() => window.selected.folderPaths), ['/vault']);
      assert.equal(await page.evaluate(() => window.selected.reportFormat), 'docx');
      // The header's create button opens the same animated cards from any conversation.
      await page.evaluate(() => { window.view.inputEl.value = ''; window.view.openCreateChoices(); });
      const createModal = page.locator('.marginalia-create-modal');
      assert.equal(await createModal.locator('.modal-title').innerText(), 'Choose what to make');
      assert.equal(await createModal.locator('.marginalia-work-card:visible').count(), 6);
      assert.deepEqual(await createModal.locator('.marginalia-create-modal-extras button > span:last-child').allInnerTexts(), ['Summarize documents', 'Start a work task', 'Productivity report', 'Make a skill', 'Make a plugin from your skills']);
      const slidesPart = createModal.locator('.is-slides .art-thumbnail-1');
      await page.mouse.move(0, 0);
      await slidesPart.locator('xpath=ancestor::button').hover();
      assert.notEqual(await slidesPart.evaluate(e => getComputedStyle(e).animationName), 'none');
      assert.equal(await createModal.evaluate(e => e.scrollWidth > e.clientWidth + 1), false);
      await page.screenshot({ path: path.join(out, `${theme}-${width}-create-modal.png`) });
      await createModal.getByRole('button', { name: 'Presentation PowerPoint · .pptx', exact: true }).click();
      assert.equal(await page.locator('.marginalia-create-modal').count(), 0, 'picking a card closes the chooser');
      await page.locator('.modal .marginalia-document-options > summary').click();
      assert.equal(await page.getByRole('combobox', { name: 'File format' }).inputValue(), 'pptx');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS: compact landing, inline animated choices, hover loops/reduced motion, native-format overlays, enabled movie + MP4 request, real summary entry and file/folder selection, header create chooser with the same cards, short request line in chat with full instructions sent unseen; 320/800/1440 in both themes, no overflow or browser errors.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
