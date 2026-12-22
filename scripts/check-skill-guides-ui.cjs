// Run after build-artifact-catalogue.mjs. Checks the actual house renderer and gallery links.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const catalogue = path.resolve(process.argv[2] || '/tmp/marginalia-artifact-catalogue');
const guides = JSON.parse(fs.readFileSync(path.join(root, 'src/services/skillArtifactGuides.json'), 'utf8'));
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('file://' + path.join(catalogue, 'index.html'));
    await page.getByRole('link', { name: 'Skill artifact guides', exact: true }).click();
    await page.getByRole('heading', { name: 'Skill artifact guides', exact: true }).waitFor();
    assert.equal(await page.locator('details.mv-section[open]').count(), 1);
    const evidence = page.locator('details.mv-section').filter({ has: page.getByRole('heading', { name: 'evidence', exact: true }) });
    await evidence.locator('summary').click();
    assert.match(await evidence.textContent(), /verification_status/);
    assert.match(await evidence.textContent(), /evidence-ledger/);
    const links = await page.locator('a[href*="visual-gallery.html#"]').evaluateAll(els => els.map(el => el.getAttribute('href')));
    assert.equal(links.length, Object.values(guides.families).reduce((n, g) => n + g.gallery.length, 0));
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 768 });
      await page.screenshot({ path: path.join(catalogue, `skill-guides-${width}.png`) });
      const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth).slice(0, 8).map(el => ({tag:el.tagName, cls:el.className, text:el.textContent.slice(0,160)})));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),JSON.stringify({overflow, sizes:await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,inner:innerWidth,body:document.body.scrollWidth}))}));
    }
    await page.getByRole('button', { name: 'Switch between light and dark' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.screenshot({ path: path.join(catalogue, 'skill-guides-dark.png') });
    await evidence.getByRole('link', { name: 'table', exact: true }).click();
    await page.locator('#table').waitFor();
    assert.equal(new URL(page.url()).hash, '#table');
    assert.deepEqual(errors, []);
    console.log('House-style guide page, progressive disclosure, gallery navigation, 1024/390px and light/dark checks passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
