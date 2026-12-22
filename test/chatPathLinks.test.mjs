import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
const renderer = await esbuild.build({ entryPoints: ['src/services/linkRenderer.ts'], bundle: true, platform: 'browser', format: 'iife', globalName: 'Links', external: ['path'], write: false });
const code = renderer.outputFiles[0].text;

test('real browser renders offline, network and Unicode links accessibly and idempotently', async t => {
  let chromium;
  try { ({chromium} = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); }
  catch { return t.skip('Playwright unavailable; set MARGINALIA_PLAYWRIGHT_MODULE'); }
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    const network = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', request => network.push(request.url()));
    for (const theme of ['theme-light', 'theme-dark']) for (const width of [390, 1280, 1920]) {
      await page.setViewportSize({width, height: 800});
      await page.setContent(`<body class="${theme}"><main></main></body>`);
      await page.addStyleTag({path: 'styles.css'});
      // Parser/rendering must never access host path resolution or the filesystem.
      // Resolver behavior is tested separately with real Node path implementations.
      await page.evaluate(() => { window.require = name => { if (name !== 'path') throw Error(name); return {}; }; });
      await page.addScriptTag({content: code});
      const result = await page.evaluate(() => {
        const root = document.querySelector('main');
        root.style.cssText = 'width:100%;overflow-wrap:anywhere';
        root.innerHTML = '<p>Movies/movie.json 資料/movie.json Scratch/*.jpg</p><p>/tmp/missing/movie.json</p><code>Z:\\Team Docs\\日本語 تقرير #%.pdf</code><pre><code>/tmp/example.txt</code></pre><a href="https://example.com/a_(b)">Existing web link</a><a href="javascript:alert(1)">Unsafe</a><a class="internal-link" data-href="Notes/report.md" href="Notes/report.md">Vault note</a><p>https://example.com/a_(b).</p>';
        const opened = [], menus = [];
        const actions = { open: target => opened.push(target.original), menu: target => menus.push(target.original) };
        Links.renderTargetLinks(root, actions);
        const first = root.innerHTML;
        Links.renderTargetLinks(root, actions);
        const stable = first === root.innerHTML;
        const links = [...root.querySelectorAll('a[data-marginalia-link]')];
        links.forEach(link => { link.click(); link.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true})); });
        return {
          stable, opened, menus, nested: root.querySelectorAll('a a').length,
          titles: links.map(link => link.title), hrefs: links.map(link => link.getAttribute('href')),
          unsafe: root.querySelector('[aria-disabled="true"]')?.hasAttribute('href'),
          codeBlock: root.querySelector('pre').textContent,
          vault: root.querySelector('.internal-link').hasAttribute('data-marginalia-link'),
          isolated: links.every(link => getComputedStyle(link).unicodeBidi === 'isolate' && link.getAttribute('dir') === 'auto'),
          overflow: root.scrollWidth > root.clientWidth,
        };
      });
      assert.equal(result.stable, true);
      assert.equal(result.nested, 0);
      assert.equal(result.titles.length, 4);
      assert.deepEqual(result.opened, result.titles);
      assert.deepEqual(result.menus, result.titles);
      assert.equal(result.unsafe, false);
      assert.equal(result.vault, false);
      assert.equal(result.codeBlock, '/tmp/example.txt');
      assert.equal(result.isolated, true);
      assert.equal(result.overflow, false);
      assert.ok(result.hrefs.some(h => h.includes('%23%25.pdf')));
      // The generated inline-code link participates in native keyboard navigation.
      await page.locator('a[data-original-link^="Z:"]').focus();
      await page.keyboard.press('Enter');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
  } finally { await browser.close(); }
});

test('chat rendering uses one shared pass without synchronous availability checks', async () => {
  const source = await readFile('src/view.ts', 'utf8');
  const method = source.slice(source.indexOf('  private linkifyFilesystemPaths('), source.indexOf('  private async openVaultLinkInPreview('));
  assert.match(method, /renderTargetLinks/);
  assert.doesNotMatch(method, /existsSync|statSync|linkifyExternalUrls/);
});

test('file links show artifact names while preserving destinations and friendly labels', async t => {
  let chromium;
  try { ({chromium} = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); }
  catch { return t.skip('Playwright unavailable; set MARGINALIA_PLAYWRIGHT_MODULE'); }
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage();
    await page.setContent('<main></main>');
    await page.evaluate(() => { window.require = () => ({}); });
    await page.addScriptTag({content:code});
    const result = await page.evaluate(() => {
      const root=document.querySelector('main');
      const definitions = [
        ['/vault/Screens/ultrawide.png','Ultrawide',false],
        ['/vault/Reports/Quarterly brief.docx','/vault/Reports/Quarterly brief.docx',false],
        ['file:///vault/Reports/Plan%20%23%25.pdf','file:///vault/Reports/Plan%20%23%25.pdf',false],
        ['Notes/report.md','Notes/report.md',true],
        ['Notes/report.md','My report',true],
      ];
      for(const [href,label,internal] of definitions){const a=root.appendChild(document.createElement('a'));a.href=href;a.textContent=label;if(internal)a.className='internal-link';}
      const opened=[];Links.renderTargetLinks(root,{open:t=>opened.push(t.original),menu:()=>{}});
      const first=root.innerHTML;Links.renderTargetLinks(root,{open:()=>{},menu:()=>{}});
      const anchors=[...root.querySelectorAll('a')];anchors[1].click();
      return {labels:anchors.map(a=>a.textContent),styled:anchors.map(a=>a.classList.contains('marginalia-filesystem-path-link')),title:anchors[1].title,href:anchors[1].getAttribute('href'),opened,stable:first===root.innerHTML,native:!anchors[3].hasAttribute('data-marginalia-link')};
    });
    assert.deepEqual(result.labels,['Ultrawide','Quarterly brief.docx','Plan #%.pdf','report.md','My report']);
    assert.deepEqual(result.styled,[true,true,true,true,true]);
    assert.equal(result.title,'/vault/Reports/Quarterly brief.docx');
    assert.equal(result.href,'file:///vault/Reports/Quarterly%20brief.docx');
    assert.deepEqual(result.opened,['/vault/Reports/Quarterly brief.docx']);
    assert.equal(result.stable,true);assert.equal(result.native,true);
  } finally { await browser.close(); }
});
