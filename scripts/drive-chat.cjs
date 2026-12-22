/**
 * Sends one prompt through Marginalia's real chat (and agent) in a running
 * Obsidian started with --remote-debugging-port, approves only approval
 * cards whose text matches --approve, and prints the reply. Any other
 * approval is left for the person and the script stops.
 *
 *   node scripts/drive-chat.cjs "<prompt>" [--approve "make_movie|image_info"] [--new] [--port 9333] [--timeout 900]
 */
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const prompt = process.argv[2];
const approve = new RegExp(arg('--approve', 'make_movie|image_info|Make movie|movie'), 'i');
const timeoutMs = Number(arg('--timeout', '900')) * 1000;
(async () => {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${arg('--port', '9333')}`);
  const page = browser.contexts()[0].pages().find((p) => p.url().startsWith('app://obsidian.md'));
  await page.evaluate(async (fresh) => {
    let leaf = app.workspace.getLeavesOfType('marginalia-ai-partner')[0];
    if (!leaf) { leaf = app.workspace.getRightLeaf(false); await leaf.setViewState({ type: 'marginalia-ai-partner', active: true }); }
    app.workspace.revealLeaf(leaf);
    if (fresh) await leaf.view.startNewSession();
  }, process.argv.includes('--new'));
  await page.waitForTimeout(800);
  const before = await page.evaluate(() => document.querySelectorAll('.marginalia-chat-row-assistant').length);
  await page.evaluate((text) => { const v = app.workspace.getLeavesOfType('marginalia-ai-partner')[0].view; v.setInputValue(text); v.submitInput(); }, prompt);
  const started = Date.now();
  const answered = new Set();
  for (;;) {
    await page.waitForTimeout(2000);
    const state = await page.evaluate(() => {
      const v = app.workspace.getLeavesOfType('marginalia-ai-partner')[0].view;
      const cards = [...document.querySelectorAll('.marginalia-permission-card')].map((c, i) => ({ i, text: c.innerText, open: !!c.querySelector('button.mod-cta:not([disabled])') }));
      return { busy: v.busy, cards };
    });
    for (const card of state.cards.filter((c) => c.open && !answered.has(c.i))) {
      if (approve.test(card.text)) {
        answered.add(card.i);
        console.log(`[approve] ${card.text.split('\n').slice(0, 3).join(' | ')}`);
        await page.locator('.marginalia-permission-card').nth(card.i).getByRole('button', { name: 'Allow once' }).click();
      } else {
        console.log(`[left for the person] ${card.text.split('\n').slice(0, 4).join(' | ')}`);
        process.exit(3);
      }
    }
    const rows = await page.evaluate(() => document.querySelectorAll('.marginalia-chat-row-assistant').length);
    if (!state.busy && rows > before) break;
    if (Date.now() - started > timeoutMs) { console.log('[timeout]'); process.exit(4); }
  }
  const reply = await page.evaluate(() => { const rows = document.querySelectorAll('.marginalia-chat-row-assistant'); const last = rows[rows.length - 1]; return { text: last.querySelector('.marginalia-chat-text')?.innerText ?? '', movieChips: [...last.querySelectorAll('[data-marginalia-movie]')].map((b) => b.getAttribute('data-marginalia-movie')), activity: last.querySelector('.marginalia-chat-tool-disclosure')?.innerText ?? '' }; });
  console.log(JSON.stringify({ seconds: Math.round((Date.now() - started) / 1000), ...reply }, null, 1));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
