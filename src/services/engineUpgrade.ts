import path from 'path';
import { accountName, browserSignIn } from './engineSignIn';
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { journeyCopy, type JourneyKey } from './journeyCopy';
import { installRuntime } from './runtimeInstall';
import { isPersonalEdition } from '../license/gate';
import type { Language } from './language';

import { t as i18nT } from '../i18n/t';
/**
 * The built-in engine works with nothing installed; this is the steady,
 * plain-language nudge toward a full engine (commands, helper agents, and
 * the person's own Claude or ChatGPT plan). Shared by first-run setup, the
 * chat banner and Settings, so all three say and do the same thing.
 *
 * Install runs the vendor's own official installer in the background
 * (services/runtimeInstall.ts), the lightest native program, with progress
 * in the panel; if that fails it opens the vendor's page. Sign-in runs the
 * engine's own browser sign-in. Then it checks again.
 */

export type FullEngine = 'claude' | 'codex' | 'gemini' | 'opencode';

export interface EngineInfo { kind: FullEngine; name: string; url: string; signInArgs?: string[]; benefit?: JourneyKey; summary?: string; app: string }

export const FULL_ENGINES: readonly EngineInfo[] = [
  // Desktop-app downloads: no terminal. The Claude app includes Claude Code and the ChatGPT/Codex
  // app includes codex (agent/desktopAppEngines.ts); OpenCode Desktop will once its v2 engine ships.
  { kind: 'claude', name: 'Claude Code', url: 'https://claude.com/download', signInArgs: ['auth', 'login'], benefit: 'upgradeClaude', app: 'Claude' },
  { kind: 'codex', name: 'Codex', url: 'https://learn.chatgpt.com/codex/app', signInArgs: ['login'], benefit: 'upgradeCodex', app: 'ChatGPT' },
  { kind: 'gemini', name: 'Gemini CLI', url: 'https://geminicli.com/docs/get-started/installation/', signInArgs: [], summary: 'Gemini CLI — use your Google account and Marginalia’s guarded tools', app: 'Gemini CLI' },
  { kind: 'opencode', name: 'OpenCode', url: 'https://opencode.ai/docs/#desktop', benefit: 'upgradeOpenCode', app: 'OpenCode' },
];

/** On Windows and Linux, use the official CLI installer instructions. */
export function engineDownloadUrl(kind: FullEngine, platform: NodeJS.Platform = process.platform): string {
  if (platform !== 'darwin') {
    if (kind === 'claude') return 'https://code.claude.com/docs/en/overview';
    if (kind === 'codex') return 'https://github.com/openai/codex#quickstart';
  }
  return FULL_ENGINES.find((engine) => engine.kind === kind)!.url;
}

export interface EngineStatus { kind: FullEngine; installed: boolean; executablePath: string | null; signedIn: boolean }

/** Ready means usable now: Claude Code or Codex installed and signed in, or OpenCode installed. */
export function isReady(status: EngineStatus): boolean {
  return status.installed && (status.kind === 'opencode' || status.signedIn);
}

/** The engine to switch to, in the same order first run uses: the person's own plan first. */
export function bestReadyEngine(statuses: EngineStatus[]): FullEngine | null {
  for (const kind of ['claude', 'codex', 'gemini', 'opencode'] as const) {
    const status = statuses.find((s) => s.kind === kind);
    if (status && isReady(status)) return kind;
  }
  return null;
}

/** Days the chat banner stays away after "Remind me later". */
export const NUDGE_SNOOZE_DAYS = 7;

export function nudgeDue(snoozedUntil: number | undefined, now = Date.now()): boolean {
  return !snoozedUntil || now >= snoozedUntil;
}

function quote(value: string): string {
  return process.platform === 'win32' ? `"${value.replace(/"/g, '""')}"` : `'${value.replace(/'/g, `'\\''`)}'`;
}

/** The exact sign-in command, for the clipboard fallback. */
export function signInCommand(executable: string, args: string[]): string {
  return [quote(executable), ...args].join(' ');
}

/**
 * Opens a visible terminal running the vendor's own sign-in command, so the
 * person signs in exactly as the vendor intends. Returns false when no
 * terminal could be opened (the caller then copies the command instead).
 * On Linux, pass the environment Marginalia runs the engine with (same HOME),
 * so the sign-in is saved where Marginalia's engine will look for it.
 */
export function openSignInTerminal(executable: string, args: string[], env?: NodeJS.ProcessEnv): boolean {
  const command = signInCommand(executable, args);
  try {
    if (process.platform === 'darwin') {
      const script = command.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      spawn('/usr/bin/osascript', ['-e', `tell application "Terminal" to do script "${script}"`, '-e', 'tell application "Terminal" to activate'], { detached: true, stdio: 'ignore' }).unref();
      return true;
    }
    if (process.platform === 'win32') {
      const cmd = process.env.ComSpec || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
      spawn(cmd, ['/c', 'start', i18nT('"Marginalia sign-in"'), cmd, '/k', command], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
      return true;
    }
    const terminals: [string, string[]][] = [
      ['/usr/bin/x-terminal-emulator', ['-e']], ['/usr/bin/gnome-terminal', ['--']], ['/usr/bin/konsole', ['-e']],
      ['/usr/bin/xfce4-terminal', ['-x']], ['/usr/bin/xterm', ['-e']],
    ];
    const found = terminals.find(([file]) => existsSync(file));
    if (!found) return false;
    spawn(found[0], [...found[1], executable, ...args], { detached: true, stdio: 'ignore', env }).unref();
    return true;
  } catch {
    return false;
  }
}

export interface EnginePanelHooks {
  locale: Language;
  statuses: () => Promise<EngineStatus[]>;
  openUrl: (url: string) => void;
  /** Opens a desktop app (sign-in happens there, no terminal). */
  openApp?: (appPath: string) => void;
  use: (kind: FullEngine) => Promise<void>;
  /** Shown when the panel is in the chat banner. */
  remindLater?: () => void;
  /** Chat banner: one line of buttons named for the engines, the reason as a tooltip. */
  compact?: boolean;
}

/**
 * The recommendation panel: why, three engines with Download / Sign in /
 * Use, and "I've installed one. Check again".
 */
export function renderEnginePanel(container: HTMLElement, hooks: EnginePanelHooks): { refresh: () => Promise<void> } {
  const t = (key: JourneyKey, runtime = '') => journeyCopy(hooks.locale, key, runtime);
  const root = container.createDiv({ cls: 'marginalia-engine-upgrade' });
  root.createDiv({ cls: 'marginalia-engine-upgrade-title', text: t('upgradeTitle') });
  root.createDiv({ cls: 'marginalia-engine-upgrade-why', text: t('upgradeWhy') });
  const list = root.createDiv({ cls: 'marginalia-engine-upgrade-list' });
  const note = root.createDiv({ cls: 'marginalia-engine-upgrade-note' });
  const benefit = (info: EngineInfo) => info.summary ? i18nT(info.summary) : t(info.benefit!);
  const actions = root.createDiv({ cls: 'marginalia-engine-upgrade-actions' });
  const again = actions.createEl('button', { text: t('checkInstalled') });
  if (hooks.remindLater) actions.createEl('button', { text: t('remindLater') }).onclick = () => hooks.remindLater!();

  let current: EngineStatus[] = [];
  let checked = false;
  // After a Download click: check every few seconds and switch by itself when that app is ready.
  let watching: FullEngine | null = null;
  let watchTimer: number | null = null;
  const startWatching = (kind: FullEngine) => {
    watching = kind;
    if (watchTimer !== null) return;
    const started = Date.now();
    watchTimer = window.setInterval(() => {
      if (!root.isConnected || Date.now() - started > 30 * 60_000) { window.clearInterval(watchTimer!); watchTimer = null; return; }
      void refresh();
    }, 4000);
  };
  // Browser sign-in through the engine itself: no terminal, no desktop app needed.
  const signIn = async (info: EngineInfo, status: EngineStatus) => {
    if (info.kind === 'opencode') return;
    if (info.kind === 'gemini') {
      note.setText(openSignInTerminal(status.executablePath!, []) ? i18nT('Complete Google sign-in in the Gemini CLI terminal, then select Check again.') : i18nT('Open a terminal, run gemini, complete Google sign-in, then select Check again.'));
      return;
    }
    if (await browserSignIn(info.kind, status.executablePath!, { status: note, openUrl: hooks.openUrl })) {
      await hooks.use(info.kind);
      await refresh();
      note.setText(t('readyUsing', info.app));
    }
  };
  // One click: the vendor's installer runs in the background; the panel shows its progress.
  const install = (info: EngineInfo, button?: HTMLButtonElement) => {
    if (info.kind === 'gemini') { hooks.openUrl(engineDownloadUrl('gemini')); startWatching('gemini'); return; }
    const installable = info.kind;
    if (!isPersonalEdition()) { hooks.openUrl(engineDownloadUrl(info.kind)); startWatching(info.kind); return; }
    if (button) button.disabled = true;
    note.setText(t('installingEngine', info.name));
    void (async () => {
      try {
        let status = (await hooks.statuses()).find((s) => s.kind === info.kind);
        if (!status?.installed) {
          await installRuntime(installable, (line) => note.setText(`${t('installingEngine', info.name)} ${line}`));
          status = (await hooks.statuses()).find((s) => s.kind === info.kind);
        }
        if (!status?.installed || !status.executablePath) throw new Error(`${info.name} was not found after installation.`);
        if (installable !== 'opencode' && !status.signedIn) {
          if (!await browserSignIn(installable, status.executablePath, { status: note, openUrl: hooks.openUrl })) return;
        }
        await hooks.use(info.kind);
        await refresh();
        note.setText(t('readyUsing', info.app));
      } catch (error) {
        note.setText(`${t('installFailed', info.name)} ${(error as Error).message}`);
        hooks.openUrl(engineDownloadUrl(info.kind));
        startWatching(info.kind);
      } finally { if (button) button.disabled = false; }
    })();
  };
  const drawCompact = () => {
    list.empty();
    const row = list.createDiv({ cls: 'marginalia-engine-upgrade-buttons' });
    for (const info of FULL_ENGINES) {
      const status = current.find((s) => s.kind === info.kind);
      const ready = status && isReady(status);
      const needsSignIn = !ready && status?.installed && info.signInArgs && status.executablePath;
      const setupLabel = isPersonalEdition() ? t('installEngine', info.name) : i18nT('Download {0}', info.name);
      const button = row.createEl('button', { cls: ready || needsSignIn ? 'mod-cta' : '', text: ready ? t('useEngine', info.name) : needsSignIn ? i18nT("Sign in to {0}", info.kind === 'gemini' ? 'Google' : accountName(info.kind === 'claude' ? 'claude' : 'codex')) : i18nT(setupLabel) });
      button.title = `${benefit(info)} · ${ready ? t('useEngine', info.name) : needsSignIn ? t('signIn') : setupLabel}`;
      button.onclick = () => ready ? void hooks.use(info.kind) : needsSignIn ? void signIn(info, status) : install(info, button);
    }
  };
  const draw = () => {
    if (hooks.compact) return drawCompact();
    list.empty();
    for (const info of FULL_ENGINES) {
      const status = current.find((s) => s.kind === info.kind);
      const row = list.createDiv({ cls: 'marginalia-engine-upgrade-row' });
      row.createSpan({ cls: 'marginalia-engine-upgrade-name', text: benefit(info) });
      const buttons = row.createSpan({ cls: 'marginalia-engine-upgrade-buttons' });
      if (status && isReady(status)) {
        buttons.createEl('button', { cls: 'mod-cta', text: t('useEngine', info.name) }).onclick = () => void hooks.use(info.kind);
      } else if (status?.installed && info.signInArgs && status.executablePath) {
        buttons.createEl('button', { cls: 'mod-cta', text: t('signIn') }).onclick = () => { void signIn(info, status); };
      } else {
        const installButton = buttons.createEl('button', { cls: 'mod-cta', text: isPersonalEdition() ? t('installEngine', info.name) : i18nT('Download {0}', info.name) });
        installButton.onclick = () => install(info, installButton);
        if (isPersonalEdition()) buttons.createEl('button', { text: t('getAppInstead', info.app) }).onclick = () => { hooks.openUrl(engineDownloadUrl(info.kind)); startWatching(info.kind); };
      }
    }
  };
  const refresh = async () => {
    again.disabled = true;
    try {
      current = await hooks.statuses();
      draw();
      const watched = watching ? current.find((s) => s.kind === watching) : undefined;
      if (watched && isReady(watched)) {
        const name = FULL_ENGINES.find((e) => e.kind === watched.kind)!;
        watching = null;
        if (watchTimer !== null) { window.clearInterval(watchTimer); watchTimer = null; }
        await hooks.use(watched.kind);
        note.setText(t('readyUsing', name.app));
        return;
      }
      const best = bestReadyEngine(current);
      // Compact: say nothing until there is news or the person asked to check.
      note.setText(best ? t('foundEngine', FULL_ENGINES.find((e) => e.kind === best)!.name) : hooks.compact && !checked ? '' : t('noEngineYet'));
    } finally {
      again.disabled = false;
    }
  };
  again.onclick = () => { checked = true; void refresh(); };
  draw();
  void refresh();
  return { refresh };
}
