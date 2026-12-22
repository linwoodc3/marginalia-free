/**
 * Drive a running Obsidian (and the Marginalia plugin inside it) over the
 * Chrome DevTools Protocol, the way a person would use it: send a chat
 * message, read the cards it shows, click, reload the plugin, screenshot.
 *
 * Obsidian must be started with a debugging port (see SKILL.md):
 *   open -a Obsidian --args --remote-debugging-port=9333
 *
 *   node obsidian.cjs status
 *   node obsidian.cjs eval <file.js | -e "code"> [--shot out.png]
 *   node obsidian.cjs send "<prompt>" [--new] [--timeout 600] [--shot out.png]
 *   node obsidian.cjs cards [--shot out.png]
 *   node obsidian.cjs click "<button text or /regex/>" [--within ".css-selector"] [--nth 0]
 *   node obsidian.cjs page [--shot out.png]          text of the open preview page(s)
 *   node obsidian.cjs reload                          turn Marginalia off and on (loads a new build)
 *   node obsidian.cjs runtime [opencode|claude|codex]  show or change the chat engine (saved)
 *   node obsidian.cjs shot out.png
 *
 * Common flags: --port 9333. Never approves a permission card: if one appears,
 * `send` stops and prints it so the person decides.
 * Exit codes: 0 ok, 2 error, 3 a permission card is waiting, 4 timed out.
 */
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const flag = (name, fallback) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback; };
const has = (name) => argv.includes(name);
const port = flag('--port', process.env.OBSIDIAN_CDP_PORT || '9333');
const VIEW = 'marginalia-ai-partner';

/** Playwright from MARGINALIA_PLAYWRIGHT_MODULE, then a normal require, then known local installs. Never installs anything. */
function loadPlaywright() {
  const tries = [process.env.MARGINALIA_PLAYWRIGHT_MODULE, 'playwright', 'playwright-core'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch { /* next */ } }
  throw new Error('Playwright not found. Set MARGINALIA_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright (any existing install works; nothing is downloaded).');
}

async function connect() {
  const { chromium } = loadPlaywright();
  let browser;
  try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); }
  catch { throw new Error(`No Obsidian on port ${port}. Quit Obsidian, then: open -a Obsidian --args --remote-debugging-port=${port}`); }
  const windows = browser.contexts().flatMap((c) => c.pages()).filter((p) => p.url().startsWith('app://obsidian.md'));
  if (!windows.length) throw new Error('Connected, but no Obsidian window was found.');
  // Several vaults open: OBSIDIAN_VAULT picks the window whose title names that vault.
  const wanted = process.env.OBSIDIAN_VAULT;
  if (!wanted) return windows[0];
  for (const p of windows) if ((await p.title()).includes(wanted)) return p;
  throw new Error(`No open window for vault "${wanted}". Open windows: ${(await Promise.all(windows.map((p) => p.title()))).join(' | ')}`);
}

const shot = async (page) => { const out = flag('--shot'); if (out) { await page.screenshot({ path: out }); console.error(`screenshot: ${out}`); } };
const print = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));

/** Opens the Marginalia chat if it is closed; optionally starts a new conversation. */
async function chat(page, fresh) {
  await page.evaluate(async ([type, fresh]) => {
    let leaf = app.workspace.getLeavesOfType(type)[0];
    if (!leaf) { leaf = app.workspace.getRightLeaf(false); await leaf.setViewState({ type, active: true }); }
    app.workspace.revealLeaf(leaf);
    if (fresh) await leaf.view.startNewSession();
  }, [VIEW, fresh]);
  await page.waitForTimeout(800);
}

/** What the last reply shows: its text, every card with its fields, and the activity summary. */
const lastReply = (page) => page.evaluate(() => {
  const rows = document.querySelectorAll('.marginalia-chat-row-assistant'), last = rows[rows.length - 1];
  if (!last) return null;
  const card = (c) => ({
    text: c.innerText,
    fields: Object.fromEntries([...c.querySelectorAll('select, input, textarea')].map((el, i) => [el.getAttribute('aria-label') || `${el.tagName.toLowerCase()}${el.type ? `:${el.type}` : ''}#${i}`, el.type === 'checkbox' ? el.checked : el.value])),
    ...(c.dataset.yearNote ? { record: c.dataset.yearNote } : {}),
  });
  return {
    text: last.querySelector('.marginalia-chat-text')?.innerText ?? '',
    cards: [...last.querySelectorAll('.marginalia-team-card')].map(card),
    barButtons: [...last.querySelectorAll('.marginalia-team-cards > .marginalia-team-actions button')].map((b) => b.innerText),
    chips: [...last.querySelectorAll('.marginalia-artifact-chips *')].map((e) => e.innerText).filter(Boolean).slice(0, 4),
    activity: last.querySelector('.marginalia-chat-tool-disclosure')?.innerText?.slice(0, 1500) ?? '',
  };
});

const commands = {
  async status(page) {
    print(await page.evaluate(() => {
      const p = app.plugins.plugins.marginalia;
      return { obsidian: document.title, marginalia: p ? p.manifest.version : 'not loaded', engine: p?.settings.agentRuntime.selectedRuntime,
        busy: app.workspace.getLeavesOfType('marginalia-ai-partner')[0]?.view.busy ?? null, vault: app.vault.adapter.basePath };
    }));
  },
  async eval(page) {
    const i = argv.indexOf('-e');
    const code = i >= 0 ? argv[i + 1] : fs.readFileSync(argv[1], 'utf8');
    print(await page.evaluate(`(async () => { ${code} })()`));
    await shot(page);
  },
  async send(page) {
    const prompt = argv[1];
    if (!prompt) throw new Error('send needs the message text.');
    await chat(page, has('--new'));
    const before = await page.evaluate(() => document.querySelectorAll('.marginalia-chat-row-assistant').length);
    await page.evaluate(([type, text]) => { const v = app.workspace.getLeavesOfType(type)[0].view; v.setInputValue(text); v.submitInput(); }, [VIEW, prompt]);
    const started = Date.now(), limit = Number(flag('--timeout', '600')) * 1000;
    for (;;) {
      await page.waitForTimeout(2500);
      const s = await page.evaluate((type) => ({ busy: app.workspace.getLeavesOfType(type)[0].view.busy, rows: document.querySelectorAll('.marginalia-chat-row-assistant').length,
        waiting: [...document.querySelectorAll('.marginalia-permission-card')].filter((c) => c.querySelector('button.mod-cta:not([disabled])')).map((c) => c.innerText.slice(0, 400)) }), VIEW);
      if (s.waiting.length) { print({ permission_card_waiting: s.waiting }); await shot(page); process.exit(3); }
      if (!s.busy && s.rows > before) break;
      if (Date.now() - started > limit) { print({ timeout_seconds: limit / 1000 }); await shot(page); process.exit(4); }
    }
    print({ seconds: Math.round((Date.now() - started) / 1000), ...(await lastReply(page)) });
    await shot(page);
  },
  async cards(page) { print(await lastReply(page)); await shot(page); },
  async click(page) {
    const want = argv[1];
    const name = /^\/.*\/$/.test(want) ? new RegExp(want.slice(1, -1)) : want;
    const scope = flag('--within') ? page.locator(flag('--within')).last() : page.locator('.marginalia-chat-row-assistant').last();
    await scope.getByRole('button', { name }).nth(Number(flag('--nth', '0'))).click();
    await page.waitForTimeout(2000);
    print(await lastReply(page));
    await shot(page);
  },
  async page(page) {
    await page.waitForTimeout(1500);
    print(await page.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.contentDocument?.body?.innerText).filter(Boolean)));
    await shot(page);
  },
  async reload(page) {
    print(await page.evaluate(async () => {
      document.querySelectorAll('.modal-close-button').forEach((b) => b.click());
      await app.plugins.disablePlugin('marginalia'); await app.plugins.enablePlugin('marginalia');
      await new Promise((r) => setTimeout(r, 2500));
      return { reloaded: true, version: app.plugins.plugins.marginalia?.manifest.version };
    }));
  },
  async runtime(page) {
    const kind = argv[1];
    print(await page.evaluate(async (kind) => {
      const p = app.plugins.plugins.marginalia;
      if (kind) await p.changeChatRuntime(kind);
      return { engine: p.settings.agentRuntime.selectedRuntime, codexModel: p.settings.agentRuntime.codexModel, claudeModel: p.settings.agentRuntime.claudeModel, opencodeModel: p.settings.primaryModel };
    }, kind));
  },
  async shot(page) { const out = argv[1] || 'obsidian.png'; await page.screenshot({ path: out }); print({ screenshot: out }); },
};

(async () => {
  const cmd = argv[0];
  if (!commands[cmd]) { console.error(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(2); }
  const page = await connect();
  await commands[cmd](page);
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(2); });
