/**
 * Renders the real chat view (src/view.ts: history list, header, messages,
 * composer) with Obsidian's app.css at the widths it gets on real screens,
 * from a narrow sidebar to an ultrawide (3440 x 1440), and fails when text or
 * controls overlap, run outside their containers, get squeezed into slivers,
 * or stretch into lines too long to read. Obsidian host APIs and Node modules
 * are adapted; no vault, provider or live app is touched.
 *
 *   MARGINALIA_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright \
 *   MARGINALIA_OBSIDIAN_CSS=/path/to/app.css node scripts/check-chat-layout.cjs
 */
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const { installHost, audit } = require('./qa/obsidian-host.cjs');

const root = path.resolve(__dirname, '..');
const outputDir = path.resolve(process.env.MARGINALIA_UI_QA_DIR || path.join(root, 'tmp-artifacts/chat-layout'));
fs.mkdirSync(outputDir, { recursive: true });
const obsidianCss = process.env.MARGINALIA_OBSIDIAN_CSS;
const bundlePath = path.join(outputDir, 'view.js');

/**
 * The chat pane's width on real screens: in the right sidebar (Obsidian's
 * default 300 to 450px), and as a main tab beside a 250px file list at each
 * window width people use, up to an ultrawide.
 */
const PANES = [
  { name: 'right sidebar, narrow', width: 320, height: 900, window: 1440 },
  { name: 'right sidebar, wide', width: 450, height: 900, window: 3440 },
  { name: 'tab, small window (900)', width: 650, height: 760 },
  { name: 'tab, laptop (1280)', width: 1030, height: 800 },
  { name: 'tab, regular (1440)', width: 1190, height: 900 },
  { name: 'tab, wide (1920)', width: 1670, height: 1080 },
  { name: 'tab, QHD (2560)', width: 2310, height: 1440 },
  { name: 'tab, ultrawide (3440)', width: 3190, height: 1440 },
  { name: 'tab, extra-wide (16:4)', width: 3590, height: 960 },
];
/** Longest line allowed, in this check's characters: keep the prose bounded independently of the wider workspace (house rule: 83ch). */
const MAX_LINE_CH = 96;

(async () => {
  await esbuild.build({
    entryPoints: [path.join(root, 'src/view.ts')], bundle: true, platform: 'browser', format: 'iife', globalName: 'MarginaliaChatQA', outfile: bundlePath,
    external: ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', 'net', 'tls', 'readline', 'worker_threads', 'sql.js', '@anthropic-ai/sandbox-runtime'],
    loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.py': 'text', '.json': 'json' }, logLevel: 'error',
  });
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  try {
    for (const theme of ['theme-light', 'theme-dark']) {
      for (const pane of PANES.filter(p => !process.env.MARGINALIA_QA_PANE_WIDTH || p.width === Number(process.env.MARGINALIA_QA_PANE_WIDTH))) {
        // A sidebar pane sits in a normal-size window, so screen-width rules behave as they do for real.
        const page = await browser.newPage({ viewport: { width: Math.max(pane.width + 40, pane.window ?? 0), height: pane.height } });
        const errors = [];
        page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n').slice(1, 4).join(' | ')}`));
        await page.setContent(`<body class="${theme} mod-macos"><div class="workspace-leaf-content" style="width:${pane.width}px;height:${pane.height - 20}px"><div class="view-header"></div><div class="view-content" id="host" style="height:100%;padding:0"></div></div></body>`);
        if (obsidianCss) await page.addStyleTag({ path: obsidianCss });
        await page.addStyleTag({ path: path.join(root, 'styles.css') });
        await page.addStyleTag({ content: 'html,body{overflow:visible!important;height:auto!important;contain:none!important}' });
        await page.evaluate(installHost);
        await page.addScriptTag({ path: bundlePath });
        const steps = await page.evaluate(buildChat);
        await page.locator('.qa-output-card').focus();
        await page.keyboard.press('Enter');
        const outputControl = await page.evaluate(() => {
          const c = window.qaOutputControl;
          const ok = c.opened.length === 2 && c.opened.every(p => p === c.file);
          c.card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
          const menuOk = c.menus.length === 1 && c.menus[0] === c.file;
          c.card.remove();
          window.qaView.openFilesystemPath = c.originalOpen;
          window.qaView.showPathMenu = c.originalMenu;
          window.qaView.turnArtifactCards.clear();
          return ok && menuOk;
        });
        if (!outputControl) failures.push(`${theme}, ${pane.name}: artifact click, keyboard or context-menu target was incorrect`);
        if (process.env.QA_DEBUG) console.log(await page.evaluate(() => window.qaTextEl));
        await page.waitForTimeout(900);
        const planted = await page.evaluate((src) => {
          const probe = document.querySelector('#host .marginalia-chat-bubble-user') || document.querySelector('#host div');
          const wide = probe.appendChild(document.createElement('span')); wide.textContent = 'x'.repeat(500); wide.style.whiteSpace = 'nowrap'; wide.style.display = 'inline-block';
          const n = (0, eval)('(' + src + ')')().length; wide.remove(); return n;
        }, audit.toString());
        const found = [...await page.evaluate(audit), ...await page.evaluate(readability, MAX_LINE_CH)];
        if (process.env.QA_TOP) console.log(await page.evaluate(() => { const root = document.querySelector('#host .marginalia-chat-root').getBoundingClientRect(); return [...document.querySelectorAll('#host .marginalia-chat-header *, #host .marginalia-chat-brand-title')].filter((e) => e.getBoundingClientRect().height).map((e) => `${e.className} top=${Math.round(e.getBoundingClientRect().top - root.top)} h=${Math.round(e.getBoundingClientRect().height)}`).slice(0, 6).join(' | '); }));
        const at = `${theme}, ${pane.name} (${pane.width}px)`;
        if (pane.width <= 620) {
          // The coverage check must catch the list opened over the chat, the way it used to open.
          const caught = await page.evaluate((args) => { const side = document.querySelector('#host .marginalia-history-sidebar'); side.classList.remove('is-collapsed'); const n = (0, eval)('(' + args.src + ')')(args.max).filter((x) => x.startsWith('covers')).length; side.classList.add('is-collapsed'); return n; }, { src: readability.toString(), max: MAX_LINE_CH });
          if (!caught) failures.push(`${at}: the coverage check missed the open conversation list, so its result can't be trusted`);
        }
        if (!planted) failures.push(`${at}: the audit missed a planted overflow, so its result can't be trusted`);
        for (const s of steps.filter((x) => !x.ok)) failures.push(`${at}: could not render ${s.step}: ${s.error}`);
        for (const e of errors) failures.push(`${at}: page error: ${e}`);
        for (const f of found) failures.push(`${at}: ${f}`);
        await page.screenshot({ path: path.join(outputDir, `${theme}-${pane.width}.png`) });
        await page.evaluate(() => {
          const v = window.qaView;
          v.outputEl.empty();
          v.renderConversationHero();
          v.printSystemNote('Loading models…');
        });
        const welcome = await page.evaluate(audit);
        for (const f of welcome) failures.push(`${at}, welcome: ${f}`);
        await page.screenshot({ path: path.join(outputDir, `${theme}-${pane.width}-welcome.png`) });
        console.log(`${at}: ${found.length + welcome.length} layout problem(s)`);
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error(`FAIL: ${failures.length} problem(s)\n` + [...new Set(failures)].slice(0, 80).map((f) => `  ${f}`).join('\n'));
    process.exit(1);
  }
  console.log('PASS: the chat is readable and nothing overlaps or runs outside its container at any pane width.');
})().catch((err) => { console.error(err); process.exit(1); });

/** The real view's own render steps, on sample content. */
function buildChat() {
  const { MarginaliaView } = window.MarginaliaChatQA;
  const v = Object.create(MarginaliaView.prototype);
  const host = document.getElementById('host');
  const settings = { providers: [], skillFolders: [], agentPermissionProfile: 'askFirst', readingFont: 'default', ignoredSkillKeys: [], team: {}, analytics: {} };
  v.app = { vault: { adapter: new (window.require('obsidian').FileSystemAdapter)(), getName: () => 'QA vault', getAbstractFileByPath: () => null, on: () => ({}), getFiles: () => [] }, workspace: { on: () => ({}), getLeavesOfType: () => [], getActiveFile: () => null }, metadataCache: { on: () => ({}) } };
  v.plugin = new Proxy({ settings, habits: { enabled: true, notes: [] }, roleProfile: null, errorLog: { record: () => {} }, agentRuntime: { id: 'opencode' }, manifest: { id: 'marginalia', dir: '.obsidian/plugins/marginalia' }, connectionState: () => ({ state: 'checking', message: 'Loading models and checking the connection to your selected provider…' }) }, { get: (o, k) => (k in o ? o[k] : () => undefined) });
  v.agentSessionStore = { list: () => [
    { marginaliaSessionId: 'a', title: 'Quarterly spending review for every program office', updatedAt: '2026-10-14T10:00:00Z', transcript: [{ role: 'user', text: 'x' }], vaultPath: '/vault' },
    { marginaliaSessionId: 'b', title: 'Budget brief', updatedAt: '2026-10-13T10:00:00Z', transcript: [{ role: 'user', text: 'x' }], vaultPath: '/vault' },
  ], databasePath: () => '' };
  v.modelRegistry = { primary: () => null, update: () => {}, list: () => [] };
  v.containerEl = document.createElement('div'); v.containerEl.append(document.createElement('div'));
  const rootEl = document.createElement('div'); rootEl.className = 'marginalia-chat-root'; v.containerEl.append(rootEl); host.append(rootEl);
  v.pendingAttachments = []; v.activeTemporaryAttachments = []; v.artifactThreads = new Map(); v.pendingPermissionCards = new Map(); v.turnToolMeta = new Map();
  v.currentToolBlocks = new Map(); v.queuedMessages = []; v.turnToolCalls = 0; v.turnToolFailures = 0; v.turnFilesChanged = 0;
  v.errorLogContext = () => ({}); v.modelPickerRequest = 0; v.forumAvailable = false; v.planModeArmed = false; v.inputBaseHeightPx = 0; v.composerExpanded = false; v.busy = false; v.permissionProfile = 'askFirst'; v.proficiencyLevel = 'capable';
  const steps = [];
  const step = (name, fn) => { try { fn(); steps.push({ step: name, ok: true }); } catch (err) { steps.push({ step: name, ok: false, error: err.message + ' @ ' + (err.stack || '').split('\n').slice(1, 4).join(' | ') }); } };
  let main;
  step('history list', () => v.renderHistorySidebar(rootEl));
  step('chat column', () => { main = rootEl.createDiv({ cls: 'marginalia-chat-main' }); });
  step('header', () => v.renderHeader(main));
  step('messages area', () => { v.chatAreaEl = main.createDiv({ cls: 'marginalia-chat-area' }); v.outputEl = v.chatAreaEl.createDiv({ cls: 'marginalia-chat-messages' }); });
  step('composer', () => v.renderInputRow(main));
  step('conversation list', () => v.renderHistoryList());
  step('notice lifetime and connection dismissal', () => {
    const originalTimeout = window.setTimeout;
    const scheduled = [];
    window.setTimeout = (callback, ms) => { scheduled.push({ callback, ms }); return -1; };
    let transient, persistent;
    try {
      transient = v.printSystemNote('Now using the selected model.');
      persistent = v.printSystemNote('Error: reconnect to continue.', true);
    } finally { window.setTimeout = originalTimeout; }
    if (scheduled.length !== 1 || scheduled[0].ms !== 10000) throw Error('Routine notice must expire after ten seconds; errors must stay.');
    scheduled[0].callback();
    if (transient.isConnected || !persistent.isConnected) throw Error('Wrong notice removed.');
    persistent.remove();
    const error = v.outputEl.createDiv({ cls: 'marginalia-chat-system-note is-runtime-error', text: 'Previous runtime failed.' });
    v.currentAssistantBuffer = 'A successful reply.';
    v.hadRuntimeErrorThisTurn = false;
    v.userStoppedThisTurn = false;
    v.turnHadError = true;
    v.clearResolvedRuntimeNotices();
    if (!error.isConnected) throw Error('An enduring runtime error was cleared.');
    v.turnHadError = false;
    v.clearResolvedRuntimeNotices();
    if (error.isConnected) throw Error('A resolved runtime error stayed visible.');
    v.currentAssistantBuffer = '';
    const originalState = v.plugin.connectionState;
    try {
      v.plugin.connectionState = () => ({ state: 'ready', message: 'Connected with a different model.' });
      v.renderConnectionBanner();
      if (!v.connectionBannerEl.hasClass('is-hidden')) throw Error('Ready connection banner did not clear.');
      v.plugin.connectionState = () => ({ state: 'failed', message: 'Could not connect.' });
      v.renderConnectionBanner();
      const calls = [];
      const originalCheck = v.plugin.scheduleConnectionCheck;
      const originalSetting = v.app.setting;
      v.plugin.scheduleConnectionCheck = reason => calls.push(`check:${reason}`);
      v.app.setting = { open: () => calls.push('settings:open'), openTabById: id => calls.push(`settings:${id}`) };
      try {
        const button = label => [...v.connectionBannerEl.querySelectorAll('button')].find(b => b.textContent === label);
        button('Check again').click();
        button('Open Settings').click();
        if (calls.join('|') !== 'check:manual|settings:open|settings:marginalia') throw Error('Check or Open Settings did not reach its handler.');
      } finally { v.plugin.scheduleConnectionCheck = originalCheck; v.app.setting = originalSetting; }
      const dismiss = [...v.connectionBannerEl.querySelectorAll('button')].find(b => b.textContent === 'Dismiss');
      if (!dismiss) throw Error('Failed connection needs dismissal.');
      dismiss.click();
      if (!v.connectionBannerEl.hasClass('is-hidden')) throw Error('Dismiss did not hide banner.');
    } finally { v.plugin.connectionState = originalState; v.renderConnectionBanner(); }
  });
  step('consistent output control', () => {
    v.turnArtifactCards = new Map();
    const file = '/vault/Exports/Updated plan [review] #%.html';
    const c = { file, opened: [], menus: [], originalOpen: v.openFilesystemPath, originalMenu: v.showPathMenu };
    window.qaOutputControl = c;
    v.openFilesystemPath = async p => { c.opened.push(p); };
    v.showPathMenu = (_event, p) => { c.menus.push(p); };
    v.printArtifactNote('wrote', file);
    v.printArtifactNote('edited', file);
    const cards = v.outputEl.querySelectorAll('.marginalia-chat-artifact-card');
    if (cards.length !== 1 || !cards[0].textContent.includes('Updated · ')) throw Error('Repeated file events must update one artifact button.');
    c.card = cards[0]; c.card.addClass('qa-output-card');
    c.card.click();
  });
  step('model loading notice', () => v.printSystemNote('Loading models from https://models.example.test/' + 'provider-model-'.repeat(20)));
  step('a sent message', () => v.renderUserBubble('Can you pull the spending numbers for every program office this quarter and flag anything more than 10% over plan? Keep it to one page for the deputy director.', [], v.outputEl));
  step('a reply', () => {
    v.currentAssistantBubble = null;
    v.ensureAssistantBubble();
    v.currentAssistantBuffer = 'Three offices are more than 10% over plan this quarter: Facilities (14%), Field Operations (12%) and Training (11%). Facilities is over because the roof repair moved forward from next year; the other two are travel. Everything else is within plan. I put the full table in the one-page brief, with the three offices first and the reason for each.';
    const b = v.currentAssistantBubble; window.qaTextEl = [typeof b.textEl, b.textEl instanceof Node, Object.keys(b).join(',')].join(' '); v.typewriterPending = ''; v.typewriterIntervalId = null; void v.finalizeAssistantText(b.bubble, b.textEl);
  });
  window.qaView = v;
  return steps;
}

/** Lines too long to read comfortably: body text wider than maxCh characters. */
function readability(maxCh) {
  const out = [];
  // Shared column stays bounded on wide screens and aligned in split panes.
  const column = ['.marginalia-chat-header-hero', '.marginalia-chat-messages', '.marginalia-connection-banner', '.marginalia-chat-input-row']
    .map((selector) => document.querySelector('#host ' + selector)?.getBoundingClientRect());
  if (column.some((r) => !r || r.width > 1051)) out.push('chat column missing or wider than the 1050px maximum');
  if (column.every(Boolean) && column.some((r) => Math.abs(r.left - column[0].left) > 1 || Math.abs(r.right - column[0].right) > 1)) {
    out.push('conversation, toolbar, and composer edges do not align');
  }
  // Nothing may spill above the top of the pane, where the pane clips it.
  const paneTop = document.querySelector('#host .marginalia-chat-root')?.getBoundingClientRect().top ?? 0;
  for (const e of document.querySelectorAll('#host .marginalia-chat-main *')) {
    const r = e.getBoundingClientRect();
    // A conversation scrolled to the latest reply legitimately has older
    // messages above its viewport; those are not clipped header controls.
    const scroller = e.closest('.marginalia-chat-messages');
    if (scroller && scroller !== e && scroller.scrollTop > 0) continue;
    if (r.height && r.width && r.top < paneTop - 1 && getComputedStyle(e).position !== 'absolute') out.push(`cut off at the top of the pane by ${Math.round(paneTop - r.top)}px: <${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}>`);
  }
  // Nothing may sit over the conversation when the pane opens.
  const messages = document.querySelector('#host .marginalia-chat-messages')?.getBoundingClientRect();
  for (const e of document.querySelectorAll('#host *')) {
    const s = getComputedStyle(e);
    if (!messages || !['absolute', 'fixed'].includes(s.position) || s.display === 'none' || s.visibility === 'hidden' || s.pointerEvents === 'none') continue;
    const r = e.getBoundingClientRect();
    const over = Math.min(r.right, messages.right) - Math.max(r.left, messages.left);
    const tall = Math.min(r.bottom, messages.bottom) - Math.max(r.top, messages.top);
    if (over > 40 && tall > 120 && r.width * r.height > 20000) out.push(`covers the conversation on open (${Math.round(over)}px across): <${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}>`);
  }
  for (const e of document.querySelectorAll('#host .marginalia-chat-text, #host .marginalia-rendered-markdown p, #host .marginalia-chat-bubble-text')) {
    const r = e.getBoundingClientRect(); if (!r.width) continue;
    const ch = parseFloat(getComputedStyle(e).fontSize) * 0.5;
    if (r.width / ch > maxCh) out.push(`lines too long to read (${Math.round(r.width / ch)} characters wide): <${e.tagName.toLowerCase()}.${e.className.split(' ')[0]}>`);
  }
  return out;
}
