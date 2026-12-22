import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildHelp, helpData } from '../scripts/build-help.mjs';

const root = process.cwd();
const data = helpData(root);
const english = data.langs.en.pages;

test('every guide link and screenshot resolves inside the offline page', () => {
  for (const [code, { pages }] of Object.entries(data.langs)) {
    for (const [slug, page] of Object.entries(pages)) {
      for (const [, name] of page.html.matchAll(/data-image="([^"]+)"/g)) assert.ok(data.images[name], `${code}/${slug}: no screenshot ${name}; run scripts/help-images.py`);
      for (const [, target, anchor] of page.html.matchAll(/href="#\/([^"/]+)(?:\/([^"]+))?"/g)) {
        assert.ok(pages[target], `${code}/${slug}: no page ${target}`);
        if (anchor && code === 'en') assert.ok(english[target].html.includes(`id="${anchor}"`), `${slug}: no heading ${target}#${anchor}`);
      }
    }
  }
  assert.ok(english['chat-and-files'].html.includes('id="ask-it-to-show-its-basis"'), 'Show basis opens this heading');
});

test('compressed screenshots match the guide originals', () => {
  const record = JSON.parse(readFileSync('src/help/images/sources.json', 'utf8'));
  for (const [name, hash] of Object.entries(record)) {
    assert.equal(createHash('sha256').update(readFileSync(`docs/user/images/${name}`)).digest('hex'), hash, `${name} changed; run scripts/help-images.py`);
  }
});

test('the page needs no network: search, every topic and language work from the file', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright unavailable'); }
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('request', (request) => { if (/^https?:/.test(request.url())) problems.push(request.url()); });
  await page.setContent(buildHelp(root).replace('/*__START__*/', 'window.marginaliaStart={"lang":"en","page":"chat-and-files","anchor":"ask-it-to-show-its-basis"};'));
  assert.equal(await page.locator('#topics a').count(), Object.keys(english).length);
  assert.ok(await page.locator('#ask-it-to-show-its-basis').isVisible());
  for (const code of Object.keys(data.langs)) {
    await page.selectOption('#lang', code);
    for (const slug of Object.keys(english)) {
      await page.evaluate((s) => { location.hash = `#/${s}`; }, slug);
      await page.waitForFunction(() => [...document.images].every((img) => img.complete));
      assert.equal(await page.evaluate(() => [...document.images].filter((img) => !img.naturalWidth).length), 0, `${code}/${slug}: broken image`);
    }
  }
  await page.selectOption('#lang', 'en');
  await page.fill('#search', 'proxy');
  assert.ok(await page.locator('#topics a', { hasText: 'networks' }).count());
  await page.fill('#search', 'zzzqqq');
  assert.equal(await page.locator('#topics').textContent(), 'No matches');
  assert.deepEqual(problems, []);
});
