/** Exercise the production HTML exporter with Chromium adapting Electron's host API.
 * Uses an already installed Playwright module/browser; never downloads dependencies.
 */
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const esbuild = require('esbuild');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
(async () => {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-html-export-'));
  const browser = await chromium.launch({ headless: true });
  let destroyed = 0;
  globalThis.__qaElectron = { remote: { BrowserWindow: class {
    constructor(options) {
      assert.equal(options.webPreferences.nodeIntegration, false);
      assert.equal(options.webPreferences.sandbox, true);
      assert(!options.webPreferences.partition.startsWith('persist:'));
      this.page = browser.newPage({ viewport: { width: options.width, height: options.height } });
      this.webContents = {
        on() {}, session: { on() {} }, setWindowOpenHandler() {},
        executeJavaScript: async code => { await this.resize; return (await this.page).evaluate(code); },
        capturePage: async (rect, opts) => {
          assert.equal(opts.stayHidden, true);
          const buffer = await (await this.page).screenshot({ clip: rect });
          return { isEmpty: () => !buffer.length, toDataURL: () => `data:image/png;base64,${buffer.toString('base64')}` };
        },
      };
    }
    async loadURL(url) { await (await this.page).goto(url); }
    setContentSize(width, height) { this.resize = this.page.then(page => page.setViewportSize({ width, height })); }
    destroy() { destroyed++; void this.page.then(page => page.close()); }
  } } };
  try {
    const bundle = path.join(work, 'export.cjs');
    await esbuild.build({ entryPoints: [path.resolve(__dirname, '../src/services/htmlVisualExport.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.txt': 'text' }, plugins: [{ name: 'electron-host', setup(build) {
      build.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'host' }));
      build.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: 'export const remote = globalThis.__qaElectron.remote;' }));
    } }] });
    const { htmlVisualPng, renderHtmlVisualPng } = require(bundle);
    await fs.writeFile(path.join(work, 'visual.html'), '<!doctype html><style>#figure{width:640px;height:360px;background:#123456;color:white;padding:0}h1{margin:0}</style><section id="figure"><h1>Rendered HTML</h1><svg width="200" height="120"></svg></section><script>d3.select("svg").append("rect").attr("width",100).attr("height",80).attr("fill","red")</script>');
    const png = await htmlVisualPng(work, 'visual.html', '#figure');
    const bytes = Buffer.from(png.split(',')[1], 'base64');
    assert.equal(bytes.readUInt32BE(16), 640);
    assert.equal(bytes.readUInt32BE(20), 360);
    assert(bytes.length > 1000, 'real text and graphic pixels were captured');
    const output = process.env.MARGINALIA_UI_QA_DIR || '/private/tmp/marginalia-html-export-qa';
    await fs.mkdir(output, { recursive: true }); await fs.writeFile(path.join(output, 'html-figure.png'), bytes);
    await assert.rejects(htmlVisualPng(work, 'visual.html', '#missing'), /not found/);
    await fs.writeFile(path.join(work, 'large.html'), '<div style="width:9000px;height:100px"></div>');
    await assert.rejects(htmlVisualPng(work, 'large.html'), /8192/);
    await assert.rejects(htmlVisualPng(work, 'visual.html', '['), /selector|valid/i);
    assert.equal(destroyed, 4, 'export windows cleaned up on success and every rendering failure');
    if (process.env.MARGINALIA_HTML_QA_INPUT) {
      const source = await fs.readFile(process.env.MARGINALIA_HTML_QA_INPUT, 'utf8');
      const exported = await renderHtmlVisualPng(source, undefined, process.env.MARGINALIA_HTML_QA_SELECTOR || undefined);
      await fs.writeFile(path.join(output, 'timeline-draft.png'), Buffer.from(exported.split(',')[1], 'base64'));
      console.log(`Supplied HTML exported: ${output}/timeline-draft.png`);
    }
    const svgBundle = path.join(work, 'svg.js');
    await esbuild.build({ entryPoints: [path.resolve(__dirname, '../src/services/svgVisualExport.ts')], bundle: true, platform: 'browser', format: 'iife', globalName: 'SvgExportQA', outfile: svgBundle });
    const svgPage = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await svgPage.setContent('<style>svg{color:#222}rect{fill:rgb(217,95,2);rx:4px}text{font:22px Arial;fill:#333;text-transform:uppercase}</style><svg width="600" height="300" viewBox="0 0 600 300"><rect width="100" height="100" onclick="bad()"/><text x="10" y="150">Vector text</text></svg>');
    await svgPage.addScriptTag({ path: svgBundle });
    const vector = await svgPage.evaluate(() => SvgExportQA.serializeVisualSvg(document.querySelector('svg')));
    assert.match(vector, /fill: rgb\(217, 95, 2\)/);
    assert.match(vector, /font-family: Arial/);
    assert.match(vector, /rx: 4px/);
    assert.match(vector, /text-transform: uppercase/);
    assert.doesNotMatch(vector, /onclick|<image/);
    const valid = await svgPage.evaluate(svg => !new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror'), vector);
    assert(valid, 'serialized SVG is standalone valid XML');
    await svgPage.goto('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(vector));
    assert.equal(await svgPage.locator('text').textContent(), 'Vector text');
    if (process.env.MARGINALIA_HTML_QA_INPUT) {
      const source = await fs.readFile(process.env.MARGINALIA_HTML_QA_INPUT, 'utf8');
      const d3 = await fs.readFile(path.resolve(__dirname, '../assets/vendor/d3.v7.min.js.txt'), 'utf8');
      await svgPage.goto('about:blank');
      await svgPage.setContent('<script>' + d3 + '</script>' + source.replace(/<script\b[^>]*src=[^>]*>[\s\S]*?<\/script>/gi, ''));
      await svgPage.addScriptTag({ path: svgBundle });
      const svg = await svgPage.evaluate(() => SvgExportQA.serializeVisualSvg(document.querySelector('#chart svg')));
      await fs.writeFile(path.join(output, 'timeline-draft.svg'), svg);
      await svgPage.goto('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      assert(await svgPage.locator('text').count() > 5);
      await svgPage.screenshot({ path: path.join(output, 'timeline-svg-preview.png') });
      console.log(`Supplied HTML exported as vector SVG: ${output}/timeline-draft.svg`);
    }
    await svgPage.close();
    delete globalThis.__qaElectron.remote.BrowserWindow;
    await assert.rejects(htmlVisualPng(work, 'visual.html'), /do not install Chromium/);
    console.log(`HTML export checks passed. Actual HTML + D3 rendered to 640×360 PNG. Screenshot: ${output}/html-figure.png`);
  } finally { await browser.close(); await fs.rm(work, { recursive: true, force: true }); delete globalThis.__qaElectron; }
})().catch(error => { console.error(error); process.exit(1); });
