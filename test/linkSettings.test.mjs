import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import { createRequire, builtinModules } from 'node:module';
const require = createRequire(import.meta.url);
const { installHost } = require('../scripts/qa/obsidian-host.cjs');
const built = await esbuild.build({ entryPoints: ['src/ui/linkSettings.ts'], bundle: true, format: 'iife', globalName: 'LinkSettings', platform: 'browser', external: [...builtinModules, 'obsidian'], write: false });

test('mapping settings save locally, reject conflicts and fit narrow panes', async t => {
  let chromium;
  try { ({chromium} = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); }
  catch { return t.skip('Playwright unavailable; set MARGINALIA_PLAYWRIGHT_MODULE'); }
  const browser = await chromium.launch({headless: true});
  try {
    const page = await browser.newPage();
    const errors = [], failed = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', request => failed.push(request.url()));
    for (const theme of ['theme-light', 'theme-dark']) for (const width of [390, 700, 1280]) {
      await page.setViewportSize({width, height: 800});
      await page.setContent(`<body class="${theme}"><div id="host" style="max-width:650px;padding:12px"></div></body>`);
      await page.addStyleTag({path: 'styles.css'});
      await page.evaluate(installHost);
      await page.addScriptTag({content: built.outputFiles[0].text});
      await page.evaluate(() => {
        const values = {};
        window.mappingApp = {
          vault: {getName: () => 'QA vault'},
          loadLocalStorage: key => values[key],
          saveLocalStorage: (key, value) => { values[key] = JSON.parse(JSON.stringify(value)); },
        };
        window.LinkSettings.renderLinkSettings(document.querySelector('#host'), window.mappingApp);
      });
      await page.getByRole('button', {name: 'Add mapping', exact: true}).click();
      await page.getByRole('textbox', {name: 'Original folder 1', exact:true}).fill('Z:\\');
      await page.getByRole('textbox', {name: 'Local folder 1', exact:true}).fill('/Volumes/日本語 team');
      await page.getByRole('button', {name: 'Save mappings', exact:true}).click();
      assert.deepEqual(await page.evaluate(() => mappingApp.loadLocalStorage('marginalia-link-mappings')), [{source:'Z:\\', destination:'/Volumes/日本語 team'}]);
      await page.getByRole('button', {name: 'Add mapping', exact:true}).click();
      await page.getByRole('textbox', {name: 'Original folder 2', exact:true}).fill('z:\\');
      await page.getByRole('textbox', {name: 'Local folder 2', exact:true}).fill('/different');
      await page.getByRole('button', {name: 'Save mappings', exact:true}).click();
      assert.equal(await page.evaluate(() => mappingApp.loadLocalStorage('marginalia-link-mappings').length), 1);
      const overflow = await page.evaluate(() => [...document.querySelectorAll('.marginalia-link-mappings input')].some(input => input.getBoundingClientRect().right > innerWidth));
      assert.equal(overflow, false);
      await page.getByRole('button', {name:'Remove', exact:true}).nth(1).click();
      await page.getByRole('button', {name:'Remove', exact:true}).click();
      await page.getByRole('button', {name:'Save mappings', exact:true}).click();
      assert.deepEqual(await page.evaluate(() => mappingApp.loadLocalStorage('marginalia-link-mappings')), []);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
  } finally { await browser.close(); }
});
