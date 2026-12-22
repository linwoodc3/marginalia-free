import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

import { I18N_GLOBALS_SCRIPT } from './helpers/i18nGlobals.mjs';
test('Ubuntu first-run setup installs Codex in one click, starts sign-in and notices when it completes', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); }
  catch { return t.skip('Playwright unavailable'); }
  const source = await readFile('src/services/setupQuestion.ts', 'utf8');
  const section = source.slice(source.indexOf('const CHOICES:')).replace('export function renderSetupQuestion', 'function renderSetupQuestion');
  const { code } = await esbuild.transform(`${section}\nreturn renderSetupQuestion;`, { loader: 'ts' });
  const { installHost } = createRequire(import.meta.url)('../scripts/qa/obsidian-host.cjs');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.evaluate(installHost);
    const result = await page.evaluate(async (sourceCode) => {
      const names = { optChatGPT: 'I pay for ChatGPT', signIn: 'Sign in', download: 'Download', waitingFor: 'Waiting', readyUsing: 'Ready', needsChatGPTPlan: 'ChatGPT plan', stepsApp: 'Install app', installEngine: 'Install {runtime}', installingEngine: 'Installing {runtime}', installedEngine: '{runtime} installed', installFailed: 'Failed {runtime}', getChatGPTApp: 'Get the ChatGPT app' };
      const engines = [{ kind: 'codex', name: 'Codex', url: 'https://wrong.example', signInArgs: ['login'] }];
      const opened = []; const logins = []; const used = [];
      let signedIn = false; let installed = false; const installs = [];
      const fakeInstall = async (kind, onLine) => { installs.push(kind); onLine('Downloading'); installed = true; };
      const render = new Function('process', 'FULL_ENGINES', 'engineDownloadUrl', 'isReady', 'openSignInTerminal', 'signInCommand', 'accountName', 'browserSignIn', 'journeyCopy', 'installRuntime', 'isPersonalEdition', sourceCode)({ platform: 'linux' }, engines, () => 'https://github.com/openai/codex#quickstart', (status) => status.installed && status.signedIn, () => { throw Error('Codex must not open a terminal'); }, () => 'codex login', (kind) => kind === 'claude' ? 'Claude' : 'ChatGPT', async (_kind, executable, ui) => { logins.push(executable); await ui.openUrl('https://auth.openai.com/test'); signedIn = true; return true; }, (_locale, key, value) => (names[key] || key).replace('{runtime}', value || ''), fakeInstall, () => true);
      const root = document.createElement('div'); document.body.replaceChildren(root);
      const { dispose } = render(root, { locale: 'en', statuses: async () => [{ kind: 'codex', installed, signedIn, executablePath: installed ? '/home/u/.local/bin/codex' : null }], openUrl: (url) => opened.push(url), openSettings: () => {}, use: async (kind) => used.push(kind), pollMs: 20 });
      [...root.querySelectorAll('button')].find((button) => button.textContent === 'I pay for ChatGPT').click();
      await new Promise((resolve) => setTimeout(resolve, 30));
      const install = [...root.querySelectorAll('button')].find((button) => button.textContent === 'Install Codex');
      const installVisibleBefore = getComputedStyle(install).display !== 'none';
      install.click();
      await new Promise((resolve) => setTimeout(resolve, 60));
      const installVisibleAfter = getComputedStyle(install).display !== 'none';
      await new Promise((resolve) => setTimeout(resolve, 50));
      dispose();
      return { opened, logins, used, installs, installVisibleBefore, installVisibleAfter };
    }, code);
    assert.deepEqual(result.installs, ['codex'], 'one click runs the Codex installer');
    assert.equal(result.installVisibleBefore, true);
    assert.equal(result.installVisibleAfter, false, 'Install hides once Codex is found');
    assert.deepEqual(result.opened, ['https://auth.openai.com/test'], 'no download page: the installer did it');
    assert.deepEqual(result.logins, ['/home/u/.local/bin/codex']);
    assert.deepEqual(result.used, ['codex']);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('Free setup opens the official Codex page without running an installer', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); }
  catch { return t.skip('Playwright unavailable'); }
  const source = await readFile('src/services/setupQuestion.ts', 'utf8');
  const section = source.slice(source.indexOf('const CHOICES:')).replace('export function renderSetupQuestion', 'function renderSetupQuestion');
  const { code } = await esbuild.transform(`${section}\nreturn renderSetupQuestion;`, { loader: 'ts' });
  const { installHost } = createRequire(import.meta.url)('../scripts/qa/obsidian-host.cjs');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await page.addInitScript(I18N_GLOBALS_SCRIPT);
    await page.evaluate(I18N_GLOBALS_SCRIPT);
    await page.evaluate(installHost);
    const result = await page.evaluate((sourceCode) => {
      const opened = []; const installs = [];
      const render = new Function('process', 'FULL_ENGINES', 'engineDownloadUrl', 'isReady', 'accountName', 'browserSignIn', 'journeyCopy', 'installRuntime', 'isPersonalEdition', sourceCode)(
        { platform: 'linux' }, [{ kind: 'codex', name: 'Codex' }], () => 'https://github.com/openai/codex#quickstart', () => false,
        () => 'ChatGPT', async () => false, (_locale, key, value) => key === 'optChatGPT' ? 'I pay for ChatGPT' : key.replace('{runtime}', value || ''),
        async (kind) => installs.push(kind), () => false);
      const root = document.createElement('div'); document.body.replaceChildren(root);
      const setup = render(root, { locale: 'en', statuses: async () => [{ kind: 'codex', installed: false }], openUrl: (url) => opened.push(url), openSettings: () => {}, use: async () => {}, pollMs: 20 });
      [...root.querySelectorAll('button')].find((button) => button.textContent === 'I pay for ChatGPT').click();
      const download = [...root.querySelectorAll('button')].find((button) => button.textContent === 'Download Codex');
      download.click();
      const guide = [...root.querySelectorAll('button')].find((button) => button.textContent === 'See all setup options');
      guide.click();
      setup.dispose();
      return { label: download.textContent, guide: guide.textContent, opened, installs };
    }, code);
    assert.equal(result.label, 'Download Codex');
    assert.equal(result.guide, 'See all setup options');
    assert.deepEqual(result.opened, ['https://github.com/openai/codex#quickstart', 'https://marginalia-plugin.com/install#runtime']);
    assert.deepEqual(result.installs, []);
  } finally { await browser.close(); }
});
