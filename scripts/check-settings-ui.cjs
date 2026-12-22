/**
 * Renders the real settings tab (src/settings.ts) in Chromium with Obsidian's
 * own app.css, opens every section, and fails on anything that overlaps or
 * runs outside its container: text or graphics past the panel edge, a
 * setting's text under its controls, clipped words. Obsidian host APIs and
 * Node modules are adapted; no vault, provider or live app is touched.
 *
 *   MARGINALIA_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright \
 *   MARGINALIA_OBSIDIAN_CSS=/path/to/app.css node scripts/check-settings-ui.cjs
 *
 * app.css comes from the installed Obsidian (obsidian.asar); without it the
 * check still runs on Marginalia's own styles.css but says it is partial.
 */
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const outputDir = path.resolve(process.env.MARGINALIA_UI_QA_DIR || path.join(root, 'tmp-artifacts/settings-ui'));
fs.mkdirSync(outputDir, { recursive: true });
const obsidianCss = process.env.MARGINALIA_OBSIDIAN_CSS;
/** Window widths people use, from a small laptop window to an ultrawide (3440 x 1440). */
const SCREENS = [
  { name: 'small window', width: 900 }, { name: 'laptop', width: 1280 }, { name: 'regular', width: 1440 },
  { name: 'wide', width: 1920 }, { name: 'QHD', width: 2560 }, { name: 'ultrawide', width: 3440 },
];
/**
 * The width Obsidian gives a settings tab at a window width (app.css): the
 * modal is 90vw capped at 1100px, minus a 25% tab list held between 200 and
 * 250px, minus 48px padding on each side.
 */
function settingsWidth(windowWidth) {
  const modal = Math.min(0.9 * windowWidth, 1100);
  const tabs = Math.min(250, Math.max(200, 0.25 * modal));
  return Math.round(modal - tabs - 96);
}
const entry = path.join(outputDir, 'entry.ts');
fs.writeFileSync(entry, `export { MarginaliaSettingTab } from ${JSON.stringify(path.join(root, 'src/settings'))};\nexport { DEFAULT_SETTINGS } from ${JSON.stringify(path.join(root, 'src/types'))};\nexport { emptyHabits } from ${JSON.stringify(path.join(root, 'src/services/workHabits'))};\nexport { normalizePerformanceGoals } from ${JSON.stringify(path.join(root, 'src/services/performanceGoals'))};\nexport { normalizeWorkFocus } from ${JSON.stringify(path.join(root, 'src/services/emailCatchUp'))};\n`);
const bundlePath = path.join(outputDir, 'settings.js');

// About me is read from SQLite in the app; here it returns sample facts.
const aboutMeStub = {
  name: 'about-me-stub',
  setup(build) {
    build.onResolve({ filter: /\/aboutMe$/ }, (args) => ({ path: args.path, namespace: 'about-me-stub' }));
    build.onLoad({ filter: /.*/, namespace: 'about-me-stub' }, () => ({
      loader: 'ts',
      contents: `
        const at = '2026-10-14T12:00:00Z';
        const f = (key, category, value, status, source) => ({ key, category, value, status, source, created: at, updated: at });
        export const ABOUT_ME_FILE = 'Marginalia/About me.sqlite';
        export async function aboutMeRead() { return [
          f('archetype/primary', 'core_work', 'analyst_investigator', 'confirmed', 'you said so, Oct 14'),
          f('archetype/project_orchestrator', 'core_work', 'x', 'inferred', 'recurring milestone threads with partner offices, Oct 6 to 10'),
          f('core_work', 'core_work', 'Budget analysis and briefings for the deputy director, plus the quarterly spending review for every program office', 'confirmed', 'you said so, Oct 14'),
          f('schedule/hours', 'schedule', 'Works 7:00 to 15:30, Monday to Thursday', 'inferred', 'times of sent email, Oct 6 to 10'),
          f('misses/followups', 'misses', 'Follow-ups on vendor questions slip past a week', 'inferred', 'three unanswered vendor threads in September'),
        ]; }
        export async function aboutMeForget() { return { forgotten: true }; }
        export async function aboutMeClear() { return { cleared: 0 }; }
      `,
    }));
  },
};

(async () => {
  await esbuild.build({
    entryPoints: [entry], bundle: true, platform: 'browser', format: 'iife', globalName: 'MarginaliaSettingsQA', outfile: bundlePath,
    external: ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', 'net', 'tls', 'readline', 'worker_threads', 'sql.js', '@anthropic-ai/sandbox-runtime'],
    loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.py': 'text', '.json': 'json' }, logLevel: 'error', plugins: [aboutMeStub],
  });

  const browser = await chromium.launch({ headless: true });
  const failures = [];
  try {
    for (const theme of ['theme-light', 'theme-dark']) {
      for (const screen of SCREENS) {
        const width = settingsWidth(screen.width);
        const page = await browser.newPage({ viewport: { width: width + 120, height: 900 } });
        const errors = [];
        page.on('pageerror', (e) => errors.push(`${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ')}`));
        await page.setContent(`<body class="${theme} mod-macos"><div class="vertical-tab-content-container"><div class="vertical-tab-content" id="host" style="width:${width}px;overflow:visible;max-height:none;height:auto"></div></div></body>`);
        if (obsidianCss) await page.addStyleTag({ path: obsidianCss });
        await page.addStyleTag({ path: path.join(root, 'styles.css') });
        await page.addStyleTag({ content: 'html,body{overflow:visible!important;height:auto!important;min-height:0!important;contain:none!important}.modal{transform:none!important;overflow:visible!important}.vertical-tab-content-container{overflow:visible!important;height:auto!important}' });
        await page.evaluate(installHost);
        await page.addScriptTag({ path: bundlePath });
        await page.evaluate(() => {
          const { MarginaliaSettingTab, DEFAULT_SETTINGS, emptyHabits, normalizePerformanceGoals, normalizeWorkFocus } = window.MarginaliaSettingsQA;
          const settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
          const plugin = new Proxy({
            settings,
            habits: { ...emptyHabits(), enabled: true, introShown: true, notes: ['Keep explanations short and send long results as Word files'] },
            roleProfile: { derived_role: 'manager', management_level: 'L1', management_layers: 1, user_confirmed: true, updated_at: '2026-10-14' },
            workFocus: normalizeWorkFocus({}), performanceGoals: normalizePerformanceGoals({}), manifest: { dir: '.obsidian/plugins/marginalia', version: '0.0.0' },
            aboutMeFile: () => '/vault/Marginalia/About me.sqlite',
            policyLoad: { policy: null, problems: [] }, policyEffect: { changed: [] },
            saveSettings: async () => {}, saveHabits: () => {}, clearAboutMe: async () => 0, marketplaceOverview: async () => [],
          }, { get: (o, k) => (k in o ? o[k] : (() => undefined)) });
          const app = { vault: { adapter: new (window.require('obsidian').FileSystemAdapter)(), getName: () => 'QA vault', getAbstractFileByPath: () => null, getFiles: () => [], getMarkdownFiles: () => [], on: () => ({}) }, workspace: { on: () => ({}), getLeavesOfType: () => [] }, setting: {}, plugins: { plugins: {}, enabledPlugins: new Set(), manifests: {} } };
          const tab = new MarginaliaSettingTab(app, plugin);
          document.getElementById('host').append(tab.containerEl);
          tab.display();
          const plans = tab.containerEl.querySelector('.marginalia-plan-comparison');
          if (!plans || plans.open || plans.querySelectorAll('tbody tr').length !== 12 || !plans.textContent.includes('Connect email, calendars, cloud files and work apps')) throw new Error('The collapsed Free, Pro and Team comparison is missing or incomplete');
          for (const d of tab.containerEl.querySelectorAll('details')) { d.open = true; d.dispatchEvent(new Event('toggle')); }
        });
        await page.waitForTimeout(1500);
        await page.evaluate(() => { for (const d of document.querySelectorAll('#host details')) d.open = true; });
        await page.waitForTimeout(500);
        // The audit must catch a planted problem before its clean result counts.
        const planted = await page.evaluate((src) => {
          const probe = document.querySelector('#host .setting-item-description');
          const wide = probe.createEl('span', { text: 'x'.repeat(400) }); wide.style.whiteSpace = 'nowrap'; wide.style.display = 'inline-block';
          const result = (0, eval)('(' + src + ')')(); wide.remove(); return result.length;
        }, audit.toString());
        if (!planted) failures.push(`${theme} ${screen.name}: the audit missed a planted overflow, so its result can't be trusted`);
        if (process.env.QA_DEBUG) console.log(await page.evaluate(() => { const h = document.querySelector('#host h2'); const r = h.getBoundingClientRect(); const top = document.elementFromPoint(r.left + 5, r.top + 5); const s = getComputedStyle(h); return JSON.stringify({ html: ['overflow','height','position','contain','display'].map((k) => getComputedStyle(document.documentElement)[k]), body: ['overflow','height','position','contain','display','zoom','transform','pointerEvents'].map((k) => getComputedStyle(document.body)[k]), hostPE: getComputedStyle(document.getElementById('host')).pointerEvents, rect: r, top: top && (top.tagName + '.' + top.className), color: s.color, opacity: s.opacity, docH: document.documentElement.scrollHeight, bodyH: document.body.scrollHeight, hostH: document.getElementById('host').getBoundingClientRect().height }); }));
        const found = await page.evaluate(audit);
        const profileTop = await page.evaluate(() => { const h = [...document.querySelectorAll('#host h4')].find((x) => x.textContent.includes('thinks about you')); return h ? h.getBoundingClientRect().top + window.scrollY : -1; });
        const shot = path.join(outputDir, `${theme}-${screen.name}.png`);
        await page.screenshot({ path: shot, fullPage: true });
        console.log(`profile at y=${Math.round(profileTop)}`);
        if (profileTop >= 0) await page.screenshot({ path: path.join(outputDir, `${theme}-${screen.name}-profile.png`), fullPage: true, clip: { x: 0, y: Math.max(0, profileTop - 40), width: width + 120, height: 640 } });
        const at = `${theme}, ${screen.name} screen (${screen.width}px wide, settings pane ${width}px)`;
        for (const e of errors) failures.push(`${at}: page error: ${e}`);
        for (const f of found) failures.push(`${at}: ${f}`);
        console.log(`${at}: ${found.length} layout problem(s)`);
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  if (!obsidianCss) console.log('Note: MARGINALIA_OBSIDIAN_CSS not set; checked with Marginalia styles only (partial).');
  if (failures.length) {
    console.error(`FAIL: ${failures.length} problem(s)\n` + [...new Set(failures)].slice(0, 80).map((f) => `  ${f}`).join('\n'));
    process.exit(1);
  }
  console.log('PASS: no text or graphics overlap or run outside their containers in any section.');
})().catch((err) => { console.error(err); process.exit(1); });

const { installHost, audit } = require('./qa/obsidian-host.cjs');
