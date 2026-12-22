// Captures the help pages' screenshots in every interface language, with both
// Obsidian's and Marginalia's language set, and reports any interface text
// still shown in English.
//
// Needs a separate Obsidian (never the person's own) started with a debugging
// port and its own profile, holding a sample vault with this build installed:
//   open -n -a Obsidian --args --remote-debugging-port=9333 --user-data-dir=<profile>
// docs/ui-reference/MANIFEST.md describes the sample vault.
//
// node scripts/capture-help-shots.mjs [--langs ja,ko] [--shots chat,save-menu] [--port 9333]
//      [--out docs/user/images] [--dry]
// English goes to <out>/<name>.png, other languages to <out>/<lang>/<name>.png.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
// Priority languages; pass --langs for others.
const LANGS = ['en', 'de', 'ja', 'ko', 'fr'];
// Obsidian's own language codes, where they differ.
const OBSIDIAN = { 'zh-CN': 'zh' };
const langs = (arg('langs', LANGS.join(','))).split(',');
const only = arg('shots', '') ? arg('shots', '').split(',') : null;
const out = path.resolve(root, arg('out', 'docs/user/images'));
const dry = process.argv.includes('--dry');
const keys = JSON.parse(readFileSync(path.join(root, 'src/i18n/keys.json'), 'utf8'));
const catalog = (lang) => { const f = path.join(root, 'src/i18n/locales', `${lang}.json`); return lang === 'en' || !existsSync(f) ? {} : JSON.parse(readFileSync(f, 'utf8')); };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Pro screens need a license in the sample vault: the maker's own test key, read
// from MARGINALIA_TEST_LICENSE (a file path). It is never shown in a screenshot.
const LICENSE = process.env.MARGINALIA_TEST_LICENSE && existsSync(process.env.MARGINALIA_TEST_LICENSE) ? readFileSync(process.env.MARGINALIA_TEST_LICENSE, 'utf8').trim() : '';
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${arg('port', '9333')}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith('app://obsidian.md/index.html'));
if (!page) throw new Error('No Obsidian window on that port.');

async function plugin(fn, ...args) { return page.evaluate(fn, ...args); }

/** Close menus, pop-ups and notices; Settings too. */
async function reset() {
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
  await plugin(() => {
    app.setting?.close?.();
    document.querySelectorAll('.menu').forEach((m) => m.remove());
    document.querySelectorAll('.modal-container').forEach((m) => m.querySelector('.modal-close-button')?.click());
    document.querySelectorAll('.notice').forEach((n) => n.remove());
  });
  await sleep(300);
}
/** Notices never appear in a screenshot: some name this computer's network. */
async function hideNotices() {
  await page.addStyleTag({ content: '.notice-container{display:none!important}' }).catch(() => {});
}

async function setLanguage(lang) {
  await plugin((code) => localStorage.setItem('language', code), OBSIDIAN[lang] || lang);
  await page.reload();
  await page.waitForFunction(() => window.app?.plugins?.plugins?.marginalia?.settings, null, { timeout: 60000 });
  await sleep(2500);
  await plugin(async ([l, key]) => {
    const p = app.plugins.plugins.marginalia;
    p.settings.language = { version: 2, interface: l, reply: 'master', document: 'master' };
    p.settings.learningIntroSeen = true;
    if (key) { p.settings.licenseKey = key; p.applyLicense?.(); }
    await p.saveSettings();
    window.dispatchEvent(new Event('marginalia-language-changed'));
  }, [lang, LICENSE]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await hideNotices();
}

async function runtime(kind) {
  await plugin(async (k) => {
    const p = app.plugins.plugins.marginalia;
    p.settings.agentRuntime = { ...p.settings.agentRuntime, selectedRuntime: k };
    await p.saveSettings();
  }, kind);
}

async function freshChat() {
  await plugin(async () => {
    const p = app.plugins.plugins.marginalia;
    const leaves = app.workspace.getLeavesOfType('marginalia-ai-partner');
    leaves.slice(1).forEach((l) => l.detach());
    if (!leaves.length) await p.activateView(); else app.workspace.revealLeaf(leaves[0]);
  });
  await sleep(800);
  await page.locator('.marginalia-history-new').first().click().catch(() => {});
  await sleep(1200);
  // The learning intro shows once per profile.
  const gotIt = page.locator('.modal button.mod-cta');
  if (await page.locator('.modal').count()) await page.keyboard.press('Escape');
  await sleep(300);
  await hideNotices();
  void gotIt;
}

/** Settings opens in its own window: returns that window at 1200 × 900. */
async function settingsWindow() {
  await plugin(() => { app.setting.open(); app.setting.openTabById('marginalia'); });
  await sleep(1500);
  const sp = browser.contexts().flatMap((c) => c.pages()).find((p) => p !== page && /Settings/.test(String(p.url()) + '') || (p !== page && p.url() === 'about:blank'));
  if (!sp) throw new Error('Settings window not found');
  await sp.setViewportSize({ width: 1200, height: 900 });
  await sp.addStyleTag({ content: '.notice-container{display:none!important}' }).catch(() => {});
  await sleep(500);
  return sp;
}

const click = async (selector, nth = 0) => { await page.locator(selector).nth(nth).click(); await sleep(450); };
const menuItem = async (index) => { await page.locator('.menu .menu-item').nth(index).click(); await sleep(600); };
const pad = async (selector, padding = 8) => {
  const box = await page.locator(selector).last().boundingBox();
  if (!box) throw new Error(`nothing to capture for ${selector}`);
  return { x: Math.max(0, box.x - padding), y: Math.max(0, box.y - padding), width: box.width + 2 * padding, height: box.height + 2 * padding };
};

// Each shot: how to get there, and what to capture (null = the whole window).
const SHOTS = {
  'chat': async () => { await runtime('claude'); await freshChat(); return null; },
  'save-menu': async () => { await freshChat(); await click('.marginalia-chat-header-icon-btn', 1); return pad('.menu'); },
  'add-menu': async () => { await freshChat(); await click('.marginalia-chat-plus-btn'); return null; },
  'chat-options': async () => { await freshChat(); await click('.marginalia-composer-strip-btn.is-icon'); return null; },
  'chat-options-manager': async () => { await freshChat(); await click('.marginalia-composer-strip-btn.is-icon'); return pad('.menu'); },
  'chat-preferences': async () => {
    await freshChat(); await click('.marginalia-composer-strip-btn.is-icon');
    await page.locator('.menu .menu-item').last().click(); await sleep(800);
    return pad('.menu');
  },
  'access-menu': async () => { await freshChat(); await click('.marginalia-composer-strip-btn.is-access'); return pad('.menu'); },
  'connections-panel': async () => {
    await freshChat(); await click('.marginalia-composer-strip-btn', 2);
    await page.locator('.modal [role="tab"], .modal .marginalia-plugins-tab').nth(1).click().catch(() => {});
    await sleep(800); return null;
  },
  'scheduled-job-form': async () => {
    await freshChat(); await click('.marginalia-composer-strip-btn.is-icon');
    await page.locator('.menu .menu-item:has(.lucide-calendar-clock), .menu .menu-item:has([data-icon="calendar-clock"])').first().click(); await sleep(800);
    await page.locator('.modal button.mod-cta').first().click(); await sleep(600);
    return null;
  },
  'settings': async () => {
    const sp = await settingsWindow();
    await sp.evaluate(() => { document.querySelectorAll('details.marginalia-settings-section').forEach((d) => { d.open = ['language', 'engine'].includes(d.dataset.sectionId); }); window.scrollTo(0, 0); document.querySelector('.vertical-tab-content')?.scrollTo(0, 0); });
    await sleep(500);
    return { target: sp };
  },
  'connectors-check': async () => {
    const sp = await settingsWindow();
    await sp.evaluate(() => { document.querySelectorAll('details.marginalia-settings-section').forEach((d) => { d.open = d.dataset.sectionId === 'connectors'; }); });
    await sleep(600);
    const section = sp.locator('details.marginalia-settings-section[data-section-id="connectors"]');
    // The Check connectors row sits just before the summary line. Never click a
    // Connect button: that starts a real browser sign-in.
    const clicked = await sp.evaluate(() => {
      const summary = document.querySelector('.marginalia-connector-summary');
      const btn = summary?.previousElementSibling?.querySelector('button');
      if (!btn) return false;
      btn.click();
      summary.previousElementSibling.scrollIntoView({ block: 'start' });
      return true;
    });
    if (!clicked) throw new Error('Check connectors button not found');
    await sleep(15000);
    await sp.evaluate(() => document.querySelector('.marginalia-connector-summary')?.previousElementSibling?.scrollIntoView({ block: 'start' }));
    return { target: sp };
  },
  'first-run': async () => { await runtime('builtin'); await freshChat(); await click('.marginalia-chat-header-icon-btn', 2); await menuItem(0); await sleep(800); return null; },
  'setup-free-key': async () => { await runtime('builtin'); await freshChat(); await click('.marginalia-chat-header-icon-btn', 2); await menuItem(0); await sleep(800); await page.locator('.modal button').nth(2).click(); await sleep(800); return pad('.modal', 0); },
  'setup-local-model': async () => { await runtime('builtin'); await freshChat(); await click('.marginalia-chat-header-icon-btn', 2); await menuItem(0); await sleep(800); await page.locator('.modal button').nth(3).click(); await sleep(2500); return pad('.modal', 0); },
};

/** Interface text on screen that is still English where the language has a translation. */
async function englishLeft(lang, clip, target = page) {
  if (lang === 'en') return [];
  const shown = await target.evaluate((c) => {
    const inClip = (r) => !c || (r.right > c.x && r.left < c.x + c.width && r.bottom > c.y && r.top < c.y + c.height);
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement; const s = n.nodeValue.trim();
      if (!s || !el || el.closest('.marginalia-chat-bubble-text, .markdown-rendered, .cm-editor, textarea, code, pre')) continue;
      const r = el.getBoundingClientRect(); const st = getComputedStyle(el);
      if (!r.width || st.visibility === 'hidden' || st.display === 'none' || !inClip(r)) continue;
      texts.push(s);
    }
    return [...new Set(texts)];
  }, clip);
  const cat = catalog(lang); const keySet = new Set(keys);
  return shown.filter((s) => keySet.has(s) && cat[s] && cat[s] !== s);
}

const report = {};
try {
  for (const lang of langs) {
    await setLanguage(lang);
    report[lang] = {};
    for (const [name, go] of Object.entries(SHOTS)) {
      if (only && !only.includes(name)) continue;
      await reset(); await page.setViewportSize({ width: 1440, height: 900 }); await hideNotices();
      let clip; let target = page;
      try { const r = await go(); if (r && r.target) { target = r.target; clip = r.clip; } else clip = r; } catch (e) { report[lang][name] = `failed: ${e.message.split('\n')[0]}`; continue; }
      await sleep(400);
      const left = await englishLeft(lang, clip, target);
      const file = lang === 'en' ? path.join(out, `${name}.png`) : path.join(out, lang, `${name}.png`);
      if (!dry) { mkdirSync(path.dirname(file), { recursive: true }); await target.screenshot({ path: file, ...(clip ? { clip } : {}) }); }
      report[lang][name] = left.length ? { english: left } : 'ok';
    }
  }
} finally {
  await reset().catch(() => {});
  await runtime('claude').catch(() => {});
  writeFileSync(path.join(root, 'docs/ui-reference/capture-report.json'), JSON.stringify(report, null, 1) + '\n');
  console.log(JSON.stringify(report, null, 1));
  await browser.close().catch(() => {});
}
