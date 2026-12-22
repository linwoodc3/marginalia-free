/** Production subscription settings renderer in Chromium; adapted Obsidian host, no account access. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const { installHost, audit } = require('./qa/obsidian-host.cjs');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'tmp-artifacts/subscription-settings');
fs.mkdirSync(out, { recursive: true });
(async () => {
  await esbuild.build({ stdin: { contents: "export { MarginaliaSettingTab } from './src/settings'; export { MarginaliaView } from './src/view';", resolveDir: root }, bundle: true, platform: 'browser', format: 'iife', globalName: 'RuntimeQA', outfile: path.join(out, 'settings.js'), external: ['obsidian', 'electron', 'fs', 'fs/promises', 'node:*', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', 'net', 'tls', 'readline', 'worker_threads', 'sql.js', '@anthropic-ai/sandbox-runtime'], loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.py': 'text' }, logLevel: 'error' });
  const browser = await chromium.launch(); const errors = []; let checks = 0;
  try {
    for (const kind of ['claude', 'codex']) for (const theme of ['theme-light', 'theme-dark']) for (const width of [390, 754]) {
      const page = await browser.newPage({ viewport: { width: width + 64, height: 900 } });
      page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('requestfailed', r => errors.push(r.url()));
      await page.setContent(`<body class="${theme}"><div class="vertical-tab-content-container"><div class="vertical-tab-content" id="host" style="width:${width}px;margin:24px"></div></div></body>`);
      if (process.env.MARGINALIA_OBSIDIAN_CSS) await page.addStyleTag({ path: process.env.MARGINALIA_OBSIDIAN_CSS });
      await page.addStyleTag({ path: path.join(root, 'styles.css') });
      await page.addStyleTag({ content: 'html,body{overflow:visible!important;height:auto!important;min-height:0!important;contain:none!important}.vertical-tab-content-container{overflow:visible!important;height:auto!important}.vertical-tab-content{height:auto!important;overflow:visible!important;padding:0!important}' });
      await page.evaluate(installHost); await page.addScriptTag({ path: path.join(out, 'settings.js') });
      await page.evaluate(kind => {
        const tab = Object.create(RuntimeQA.MarginaliaSettingTab.prototype);
        window.saved = 0; window.settings = { agentRuntime: { selectedRuntime: kind } };
        tab.plugin = { settings, saveSettings: async () => saved++, changeChatRuntime: async value => { settings.agentRuntime.selectedRuntime = value; window.changed = value; }, scheduleConnectionCheck: reason => { window.checkReason = reason; } };
        tab.display = () => {};
        tab.renderAgentRuntime(document.getElementById('host'), ready => { window.ready = ready; });
      }, kind);
      const refused = await page.evaluate(async kind => {
        const view = Object.create(RuntimeQA.MarginaliaView.prototype);
        view.plugin = { agentRuntime: { id: kind } };
        view.printSystemNote = text => { window.historyNote = text; };
        return await view.registerStoredSession({ runtimeId: 'opencode', marginaliaSessionId: 'old-opencode' }, '/vault');
      }, kind);
      assert.equal(refused, false);
      assert.match(await page.evaluate(() => window.historyNote), /belongs to opencode/); checks += 2;
      const row = label => page.locator('.setting-item').filter({ has: page.locator('.setting-item-name', { hasText: new RegExp(`^${label}$`) }) });
      assert.equal(await row('Chat runtime').locator('select').inputValue(), kind); checks++;
      assert.match(await page.locator('#host').innerText(), kind === 'codex' ? /read-only/ : /file guards/i); checks++;
      await row('Program location').locator('input').fill('/test/cli');
      await row('Custom model').locator('input').fill('account-model');
      await row('Reasoning effort').locator('select').selectOption('high');
      await row('Reasoning effort').locator('select').dispatchEvent('input');
      const selected = await page.evaluate(() => settings.agentRuntime);
      assert.equal(selected[kind + 'PathOverride'], '/test/cli'); assert.equal(selected[kind + 'Model'], 'account-model'); assert.equal(selected[kind + 'Effort'], 'high'); checks += 3;
      await page.getByRole('button', { name: 'Check again', exact: true }).click();
      await page.getByRole('button', { name: 'Test connection', exact: true }).click();
      assert.equal(await page.evaluate(() => window.checkReason), 'manual'); checks++;
      const problems = await page.evaluate(audit); assert.deepEqual(problems, []); checks++;
      await page.screenshot({ path: path.join(out, `${kind}-${theme}-${width}.png`), fullPage: true });
      await row('Chat runtime').locator('select').selectOption('opencode');
      await row('Chat runtime').locator('select').dispatchEvent('input');
      assert.equal(await page.evaluate(() => window.changed), 'opencode'); checks++;
      await page.close();
    }
    assert.deepEqual(errors, []); console.log(JSON.stringify({ checks, errors, scope: 'Production runtime settings; adapted Obsidian host, light/dark, narrow/wide panes; artifacts kept local.' }));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
