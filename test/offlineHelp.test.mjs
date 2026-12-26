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
  assert.ok(await page.locator('#ask-it-to-show-its-basis').isVisible());
  assert.ok(await page.locator('.help-layout .help-sidebar').isVisible(), 'article uses the website help layout');
  assert.ok(await page.locator('.help-prose .help-key').isVisible(), 'key point uses the website callout');
  for (const code of Object.keys(data.langs)) {
    await page.locator('.help-lang button', { hasText: data.langs[code].name }).first().click();
    for (const slug of Object.keys(english)) {
      await page.evaluate((s) => { location.hash = `#/${s}`; }, slug);
      await page.waitForFunction(() => [...document.images].every((img) => img.complete));
      assert.equal(await page.evaluate(() => [...document.images].filter((img) => !img.naturalWidth).length), 0, `${code}/${slug}: broken image`);
    }
  }
  await page.locator('.help-lang button', { hasText: 'English' }).first().click();
  await page.evaluate(() => { location.hash = '#/'; });
  assert.equal(await page.locator('.help-start a').count(), 3, 'index has the website start cards');
  assert.equal(await page.locator('.marginalia-filters button').count(), 4, 'index has plan filters');
  assert.equal(await page.locator('#topics .help-list a').count(), Object.keys(english).length);
  await page.locator('.marginalia-filters button', { hasText: 'Free' }).click();
  assert.ok(await page.locator('#topics .help-list a').count() < Object.keys(english).length);
  await page.locator('.marginalia-filters button', { hasText: 'All plans' }).click();
  await page.fill('#search', 'proxy');
  assert.ok(await page.locator('#topics a', { hasText: 'networks' }).count());
  await page.fill('#search', 'financial analysis');
  const financial = page.locator('#topics a[href^="#/workflows/financial-analyst"]');
  assert.equal(await financial.count(), 1, 'search links to the matching workflow example');
  await financial.click();
  const example = page.locator('h3#financial-analyst-compare-three-public-companies-free-to-read-pro-to-calculate + details');
  await example.waitFor({ state: 'visible' });
  assert.equal(await example.getAttribute('open'), null, 'long example starts collapsed');
  await example.locator(':scope > summary').click();
  assert.notEqual(await example.getAttribute('open'), null, 'the example can be expanded');
  await page.evaluate(() => { location.hash = '#/'; });
  await page.fill('#search', 'zzzqqq');
  assert.match(await page.locator('#topics').textContent(), /No pages found/);
  await page.locator('#theme-toggle').click();
  await page.locator('#theme-toggle').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  assert.equal(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(21, 20, 15)');
  await page.setViewportSize({ width: 390, height: 800 });
  assert.equal(await page.locator('.help-start').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1, 'start cards stack on a narrow window');
  assert.deepEqual(problems, []);
});
