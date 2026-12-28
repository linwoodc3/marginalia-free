import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// Every forum page shown in Marginalia's preview must keep its links working.
// The preview frame is inline HTML with no scripts: a bare `#post` link there
// resolves against Obsidian's own address and blanks the frame, so the
// preview handles each kind of link itself (services/forumLinks.ts). These
// tests fail if a forum page adds a kind of link the preview doesn't handle.
const dir = await mkdtemp(path.join(tmpdir(), 'forum-links-'));
await esbuild.build({
  stdin: { contents: "export * from './src/agent/forumBrowser'; export * from './src/agent/forumReport'; export * from './src/agent/workForum'; export * from './src/services/forumLinks';", resolveDir: path.resolve('.'), loader: 'ts' },
  outfile: path.join(dir, 'forum.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', external: ['obsidian', 'electron'],
});
await esbuild.build({ entryPoints: [path.resolve('src/services/forumLinks.ts')], outfile: path.join(dir, 'links.js'), bundle: true, platform: 'browser', format: 'iife', globalName: 'ForumLinks', logLevel: 'silent' });
await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(dir, 'sql-wasm.wasm'));
const fb = createRequire(import.meta.url)(path.join(dir, 'forum.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const vault = path.join(dir, 'vault');
const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
await mkdir(pluginDir, { recursive: true });
await mkdir(path.join(vault, 'Notes'), { recursive: true });
await writeFile(path.join(vault, 'Notes', 'source.md'), 'Oil rose 4%.');
await writeFile(path.join(pluginDir, 'data.json'), '{"apiKey":"sk-never-embed"}');
const forum = path.join(vault, 'Marginalia', 'Agent forum.sqlite');
const claim = (await fb.forumPost(forum, { topic: 'Oil job', kind: 'finding', title: 'Oil rose 4%', author: 'advocate', body: 'See https://example.org/report and the mail.', refs: ['Notes/source.md', 'https://example.org/data', '.obsidian/plugins/marginalia/data.json'], conversation: 'conv_L' })).post;
await fb.forumPost(forum, { topic: 'Oil job', kind: 'challenge', title: 'Is 4% right?', author: 'skeptic', body: `Compare with ${claim.id}.`, replyTo: claim.id, conversation: 'conv_L' });
const slice = await fb.sliceForum(forum, { conversation: 'conv_L' });
const html = fb.renderForumReport(slice, await fb.collectForumAttachments(slice, vault, pluginDir));

test('every forum page carries the marker the preview recognizes it by, and older saved pages are still recognized', () => {
  assert.ok(fb.isForumPage(html));
  const saved = html.replace(fb.FORUM_PAGE_MARKER, '');
  assert.ok(fb.isForumPage(saved), 'a forum page saved before the marker');
  assert.equal(fb.isForumPage('<title>Quarterly report</title>'), false);
});

test('every link on a forum page is a kind the preview handles', () => {
  const links = [...html.matchAll(/<a\s([^>]*)>/g)].map((m) => m[1]);
  assert.ok(links.length >= 5, `expected in-page, web and attachment links, got ${links.length}`);
  for (const attrs of links) {
    const href = attrs.match(/href="([^"]*)"/)?.[1] ?? '';
    const handled = href.startsWith('#') || /^https?:\/\//i.test(href) || /data-vault-path="/.test(attrs);
    assert.ok(handled, `A forum link the preview does not handle: <a ${attrs.slice(0, 200)}>. Add a case to services/forumLinks.ts.`);
  }
  assert.match(html, /data-vault-path="Notes\/source.md"/);
});

test('Marginalia\'s settings are never embedded in a forum page', () => {
  assert.equal(html.includes('sk-never-embed'), false);
  assert.equal(Buffer.from(html).includes(Buffer.from('sk-never-embed').toString('base64')), false);
  assert.match(html, /Obsidian&#39;s settings folder is never included/);
});

test('in the preview\'s own frame, links jump, open the browser, or open the vault file; the page never blanks', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 500 } });
    await page.setContent('<body></body>');
    await page.addScriptTag({ content: await readFile(path.join(dir, 'links.js'), 'utf8') });
    // Exactly how previewView.ts shows a forum page.
    const mount = (wire) => page.evaluate(({ html, wire }) => new Promise((resolve) => {
      document.body.replaceChildren();
      window.opened = [];
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'width:880px;height:480px';
      iframe.setAttribute('sandbox', 'allow-same-origin allow-downloads');
      iframe.addEventListener('load', () => {
        if (wire) ForumLinks.wireForumLinks(iframe.contentDocument, { openUrl: (u) => window.opened.push(['url', u]), openVaultFile: (p) => window.opened.push(['file', p]) });
        resolve();
      }, { once: true });
      iframe.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">${html}`;
      document.body.append(iframe);
    }), { html, wire });
    const frame = () => page.frames()[1];
    const state = () => page.evaluate(() => { const f = document.querySelector('iframe'); return { url: f.contentWindow.location.href, text: f.contentDocument?.body?.innerText.length ?? 0, y: f.contentWindow.scrollY }; });

    // Without the handler, the in-page link leaves the page: this is the bug.
    await mount(false);
    await frame().locator('a[href^="#post-"]').first().click();
    await page.waitForTimeout(300);
    const broken = await state().catch(() => ({ url: 'navigated away', text: 0 }));
    assert.ok(broken.url !== 'about:srcdoc' || broken.text === 0, `expected the unhandled link to blank the frame, got ${JSON.stringify(broken)}`);

    await mount(true);
    await frame().locator('a[href^="#post-"]').last().click();
    // The highlight lasts 1.6 seconds, so look for it right after the click, before anything slow.
    let highlighted = false;
    for (let i = 0; i < 60 && !highlighted; i++) {
      highlighted = await page.evaluate(() => [...document.querySelector('iframe').contentDocument.querySelectorAll('article')].some((a) => a.style.outline));
      if (!highlighted) await page.waitForTimeout(50);
    }
    assert.equal(highlighted, true, 'the post it jumped to is highlighted');
    await page.waitForTimeout(600);
    let now = await state();
    assert.equal(now.url, 'about:srcdoc');
    assert.ok(now.text > 100, 'the page is still there');
    assert.ok(now.y > 0, 'it scrolled to the post');
    await frame().locator('a[href^="#topic-"]').first().click();
    await frame().locator('a[href^="https://example.org/report"]').click();
    await frame().locator('a[data-vault-path="Notes/source.md"]').click();
    now = await state();
    assert.equal(now.url, 'about:srcdoc');
    assert.deepEqual(await page.evaluate(() => window.opened), [['url', 'https://example.org/report'], ['file', 'Notes/source.md']]);
  } finally {
    await browser.close();
  }
});
