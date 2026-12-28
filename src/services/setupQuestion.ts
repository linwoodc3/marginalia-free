import { journeyCopy, type JourneyKey } from './journeyCopy';
import { FULL_ENGINES, engineDownloadUrl, isReady, type EngineStatus, type FullEngine } from './engineUpgrade';
import { accountName, browserSignIn } from './engineSignIn';
import { installRuntime } from './runtimeInstall';
import { isPersonalEdition } from '../license/gate';
import type { Language } from './language';
import { GEMINI_FREE, OLLAMA_DOWNLOAD_URL, type LocalServer } from './quickConnect';

import { t as i18nT } from '../i18n/t';
/**
 * First-run setup as one plain question: "How do you use AI today?"
 * For a first-time, non-technical person: no "engine" or "API key" decision
 * up front. Each answer leads to one next step:
 *
 * - I pay for Claude  → Install Claude Code (one click, vendor's installer, in the background), sign in.
 * - I pay for ChatGPT → Install Codex the same way, sign in. The vendor's app stays as a second choice.
 *   For both, Marginalia checks every few seconds and switches over by itself.
 * - My organization gave me access / I have a key → Settings, API providers.
 * - I don't pay for AI → Google's free Gemini key: get it, paste it, Connect. Built-in engine, nothing to install.
 * - AI runs on this computer → finds Ollama / LM Studio and their models; one click uses one. Keeps checking if none yet.
 *
 * Plan requirements are said up front (checked 2026-12-02): Claude Code needs
 * Pro or higher (claude.com/pricing); Codex is included with ChatGPT Plus and
 * higher, with a limited trial on Free and Go (chatgpt.com/codex/pricing).
 */

export type SetupChoice = 'claude' | 'chatgpt' | 'free' | 'local' | 'org' | 'key';

export interface SetupHooks {
  locale: Language;
  statuses: () => Promise<EngineStatus[]>;
  openUrl: (url: string) => void;
  openSettings: () => void;
  use: (kind: FullEngine) => Promise<void>;
  /** Called once the person's own plan is connected. */
  onReady?: (kind: FullEngine) => void;
  /** Save an AI service, pick a working model and use the built-in engine; resolves with the model's name. */
  connect?: (input: { displayName: string; baseUrl: string; apiKey: string; apiType: import('../types').AgentApiType; model?: string }) => Promise<string>;
  /** Model servers running on this computer, with their models. */
  findLocal?: () => Promise<LocalServer[]>;
  /** Milliseconds between checks while waiting for the app (default 4 s). */
  pollMs?: number;
}

const CHOICES: [SetupChoice, JourneyKey][] = [
  ['claude', 'optClaude'], ['chatgpt', 'optChatGPT'], ['free', 'optFree'], ['local', 'optLocal'], ['org', 'optOrg'], ['key', 'optKey'],
];
const APP: Record<'claude' | 'chatgpt', { engine: FullEngine; app: string; get: JourneyKey; needs: JourneyKey }> = {
  claude: { engine: 'claude', app: 'Claude', get: 'getClaudeApp', needs: 'needsClaudePlan' },
  chatgpt: { engine: 'codex', app: 'ChatGPT', get: 'getChatGPTApp', needs: 'needsChatGPTPlan' },
};
const WATCH_LIMIT_MS = 30 * 60_000;

export function renderSetupQuestion(container: HTMLElement, hooks: SetupHooks): { dispose: () => void } {
  const t = (key: JourneyKey, runtime = '') => journeyCopy(hooks.locale, key, runtime);
  const root = container.createDiv({ cls: 'marginalia-setup-question' });
  root.createDiv({ cls: 'marginalia-setup-question-title', text: t('setupQuestion') });
  const options = root.createDiv({ cls: 'marginalia-setup-question-options' });
  const detail = root.createDiv({ cls: 'marginalia-setup-question-detail' });
  let timer: number | null = null;
  let started = 0;
  let done = false;
  let watchGeneration = 0;

  const stop = () => { watchGeneration++; if (timer !== null) window.clearInterval(timer); timer = null; };
  const watch = (choice: 'claude' | 'chatgpt', status: HTMLElement, signInButton: HTMLButtonElement, installButton?: HTMLButtonElement) => {
    stop();
    const generation = watchGeneration;
    started = Date.now();
    const { engine, app } = APP[choice];
    const check = async () => {
      if (done) return;
      if (Date.now() - started > WATCH_LIMIT_MS) { stop(); return; }
      const found = (await hooks.statuses()).find((s) => s.kind === engine);
      if (generation !== watchGeneration || done) return;
      signInButton.dataset.executable = found?.executablePath || '';
      signInButton.toggle(Boolean(found?.installed && !found.signedIn && found.executablePath));
      installButton?.toggle(!found?.installed);
      if (!found || !isReady(found) || done) return;
      done = true;
      stop();
      await hooks.use(engine);
      status.setText(t('readyUsing', app));
      status.addClass('is-ready');
      hooks.onReady?.(engine);
    };
    status.setText(t('waitingFor', app));
    void check();
    timer = window.setInterval(() => void check(), hooks.pollMs ?? 4000);
  };

  const show = (choice: SetupChoice) => {
    stop();
    detail.empty();
    options.querySelectorAll('button').forEach((b) => b.toggleClass('is-selected', b.dataset.choice === choice));
    if (choice === 'claude' || choice === 'chatgpt') {
      const { app, get, needs } = APP[choice];
      const info = FULL_ENGINES.find((e) => e.kind === APP[choice].engine)!;
      detail.createDiv({ cls: 'marginalia-setup-question-needs', text: t(needs) });
      // The lightest route on every system: the vendor's own installer, run for the person in the background.
      const installButton = detail.createEl('button', { cls: 'mod-cta', text: isPersonalEdition() ? t('installEngine', info.name) : i18nT('Download {0}', info.name) });
      const status = detail.createDiv({ cls: 'marginalia-setup-question-status' });
      installButton.onclick = () => {
        if (!isPersonalEdition()) { hooks.openUrl(engineDownloadUrl(info.kind)); watch(choice, status, signInButton, installButton); return; }
        stop();
        installButton.disabled = true;
        status.setText(t('installingEngine', info.name));
        void (async () => {
          try {
            let found = (await hooks.statuses()).find((s) => s.kind === info.kind);
            if (!found?.installed) {
              await installRuntime(choice === 'claude' ? 'claude' : 'codex', (line) => status.setText(`${t('installingEngine', info.name)} ${line}`));
              found = (await hooks.statuses()).find((s) => s.kind === info.kind);
            }
            if (!found?.installed || !found.executablePath) throw new Error(`${info.name} was not found after installation.`);
            if (!found.signedIn) {
              const signedIn = await browserSignIn(choice === 'claude' ? 'claude' : 'codex', found.executablePath, { status, button: signInButton, openUrl: hooks.openUrl });
              if (!signedIn) { watch(choice, status, signInButton, installButton); return; }
            }
            await hooks.use(info.kind);
            done = true;
            stop();
            installButton.hide();
            signInButton.hide();
            status.setText(t('readyUsing', app));
            status.addClass('is-ready');
            hooks.onReady?.(info.kind);
          } catch (error) {
            status.setText(`${t('installFailed', info.name)} ${(error as Error).message}`);
            hooks.openUrl(engineDownloadUrl(info.kind));
            watch(choice, status, signInButton, installButton);
          } finally { installButton.disabled = false; }
        })();
      };
      const appLink = detail.createEl('button', { cls: 'marginalia-setup-question-app', text: t(get) });
      appLink.title = t('stepsApp', app);
      appLink.onclick = () => { hooks.openUrl(engineDownloadUrl(info.kind)); watch(choice, status, signInButton, installButton); };
      const signInButton = detail.createEl('button', { cls: 'mod-cta', text: i18nT("Sign in to {0}", accountName(choice === 'claude' ? 'claude' : 'codex')) });
      signInButton.hide();
      signInButton.onclick = () => {
        const executable = signInButton.dataset.executable;
        if (!executable) return;
        void browserSignIn(choice === 'claude' ? 'claude' : 'codex', executable, { status, button: signInButton, openUrl: (url) => hooks.openUrl(url) });
      };
      // Already installed and signed in: connect now, no download needed.
      watch(choice, status, signInButton, installButton);
    } else if (choice === 'org' || choice === 'key') {
      detail.createDiv({ text: t(choice === 'org' ? 'orgSteps' : 'keySteps') });
      detail.createEl('button', { cls: 'mod-cta', text: t('openSettings') }).onclick = () => hooks.openSettings();
      // A key runs through OpenCode (the full engine for API providers): install it for them too.
      void hooks.statuses().then((all) => {
        if (all.find((s) => s.kind === 'opencode')?.installed || !detail.isConnected) return;
        const button = detail.createEl('button', { text: isPersonalEdition() ? t('installEngine', 'OpenCode') : i18nT('Download OpenCode') });
        const status = detail.createDiv({ cls: 'marginalia-setup-question-status' });
        button.onclick = () => {
          if (!isPersonalEdition()) { hooks.openUrl(engineDownloadUrl('opencode')); return; }
          button.disabled = true;
          status.setText(t('installingEngine', 'OpenCode'));
          void (async () => {
            try {
              const found = (await hooks.statuses()).find((s) => s.kind === 'opencode');
              if (!found?.installed) await installRuntime('opencode', (line) => status.setText(`${t('installingEngine', 'OpenCode')} ${line}`));
              const ready = (await hooks.statuses()).find((s) => s.kind === 'opencode');
              if (!ready?.installed || !ready.executablePath) throw new Error(i18nT('OpenCode was not found after installation.'));
              await hooks.use('opencode');
              button.hide();
              hooks.openSettings();
            } catch (error) {
              status.setText(`${t('installFailed', 'OpenCode')} ${(error as Error).message}`);
              hooks.openUrl(engineDownloadUrl('opencode'));
            } finally { button.disabled = false; }
          })();
        };
      }, () => {});
    } else if (choice === 'free') {
      detail.createDiv({ text: t('freeSteps') });
      detail.createDiv({ cls: 'marginalia-setup-question-note', text: t('freePrivacy') });
      detail.createEl('button', { text: t('getFreeKey') }).onclick = () => hooks.openUrl(GEMINI_FREE.keyPageUrl);
      const row = detail.createDiv({ cls: 'marginalia-setup-question-key' });
      const input = row.createEl('input', { type: 'password', attr: { placeholder: t('pasteKey'), 'aria-label': t('pasteKey'), autocomplete: 'off', spellcheck: 'false' } });
      const connectButton = row.createEl('button', { cls: 'mod-cta', text: t('connectNow') });
      const status = detail.createDiv({ cls: 'marginalia-setup-question-status' });
      const connect = async () => {
        const key = input.value.trim();
        if (!key) { input.focus(); return; }
        if (!hooks.connect) { hooks.openSettings(); return; }
        connectButton.disabled = true; input.disabled = true;
        status.setText(t('connectingNow'));
        try {
          const model = await hooks.connect({ displayName: GEMINI_FREE.displayName, baseUrl: GEMINI_FREE.baseUrl, apiKey: key, apiType: GEMINI_FREE.apiType });
          status.setText(t('readyModel', model));
          input.value = '';
          row.hide();
          done = true;
          hooks.onReady?.('opencode');
        } catch (error) {
          status.setText(t('connectFailedNow', (error as Error).message));
        } finally { connectButton.disabled = false; input.disabled = false; }
      };
      connectButton.onclick = () => void connect();
      input.onkeydown = (event) => { if (event.key === 'Enter') void connect(); };
    } else if (choice === 'local') {
      const status = detail.createDiv({ cls: 'marginalia-setup-question-status', text: t('localLooking') });
      const list = detail.createDiv({ cls: 'marginalia-setup-question-local' });
      const actions = detail.createDiv({ cls: 'marginalia-setup-question-actions' });
      const generation = ++watchGeneration;
      let checks = 0;
      const look = async () => {
        if (generation !== watchGeneration || !detail.isConnected || done) return;
        const servers = (await hooks.findLocal?.().catch(() => [])) ?? [];
        if (generation !== watchGeneration || !detail.isConnected || done) return;
        list.empty(); actions.empty();
        const ready = servers.filter((s) => s.models.length);
        if (ready.length) {
          status.setText('');
          for (const server of ready) for (const model of server.models.slice(0, 8)) {
            const use = list.createEl('button', { text: `${t('useEngine', model)} · ${server.name}` });
            use.onclick = async () => {
              if (!hooks.connect) { hooks.openSettings(); return; }
              list.querySelectorAll('button').forEach((b) => { b.disabled = true; });
              status.setText(t('connectingNow'));
              try {
                const chosen = await hooks.connect({ displayName: server.name, baseUrl: server.baseUrl, apiKey: 'local', apiType: 'openai-completions', model });
                status.setText(t('readyModel', chosen));
                list.empty();
                done = true;
                hooks.onReady?.('opencode');
              } catch (error) {
                status.setText(t('connectFailedNow', (error as Error).message));
                list.querySelectorAll('button').forEach((b) => { b.disabled = false; });
              }
            };
          }
          return;
        }
        status.setText(servers.length ? t('localNoModels', servers[0].name) : t('localNone'));
        if (!servers.length) actions.createEl('button', { cls: 'mod-cta', text: t('getOllama') }).onclick = () => hooks.openUrl(OLLAMA_DOWNLOAD_URL);
        actions.createEl('button', { text: t('checkAgain') }).onclick = () => { status.setText(t('localLooking')); void look(); };
        // Keep checking while the person installs or downloads a model (about 30 minutes at most).
        if (++checks < 360) window.setTimeout(() => void look(), hooks.pollMs ?? 5000);
      };
      void look();
    }
    if (!isPersonalEdition() && choice !== 'free') {
      detail.createEl('button', { cls: 'marginalia-setup-question-app', text: i18nT('See all setup options') })
        .onclick = () => hooks.openUrl('https://marginalia-plugin.com/install#runtime');
    }
  };

  for (const [choice, label] of CHOICES) {
    const button = options.createEl('button', { text: t(label) });
    button.dataset.choice = choice;
    button.onclick = () => show(choice);
  }
  return { dispose: stop };
}
