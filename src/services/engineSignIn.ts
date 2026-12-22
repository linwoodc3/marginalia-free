import { claudeBrowserSignIn } from '../agent/claudeBrowserSignIn';
import { codexBrowserSignIn } from '../agent/codexBrowserSignIn';
import { subscriptionEnvironment, subscriptionSignedIn } from '../agent/subscriptionRuntime';

import { t } from '../i18n/t';
/**
 * One browser sign-in for each account engine, with no terminal:
 * Claude (through Claude Code) and ChatGPT (through Codex). Each program runs
 * its vendor's own sign-in and keeps its own credentials, so a sign-in here
 * is the same sign-in Marginalia's chats use.
 */
export type AccountEngine = 'claude' | 'codex';

export const accountName = (kind: AccountEngine): string => kind === 'claude' ? t('Claude') : 'ChatGPT';

export interface BrowserSignInUi {
  /** Where progress and errors are written. */
  status: HTMLElement;
  /** Disabled while signing in. */
  button?: { disabled: boolean } | { setDisabled(value: boolean): unknown };
  openUrl: (url: string) => unknown;
}

const signingIn = new Set<string>();

function setDisabled(button: BrowserSignInUi['button'], value: boolean): void {
  if (!button) return;
  if ('setDisabled' in button) button.setDisabled(value);
  else button.disabled = value;
}

/**
 * Signs in through the browser and reports progress in `ui.status`. When the
 * browser cannot hand the result back, shows "Open the sign-in page" and a box
 * for the code that page shows. Resolves true when the engine reports a sign-in.
 */
export async function browserSignIn(kind: AccountEngine, executable: string, ui: BrowserSignInUi): Promise<boolean> {
  if (signingIn.has(executable)) return false;
  signingIn.add(executable);
  const name = accountName(kind);
  const help = ui.status.parentElement?.createDiv({ cls: 'marginalia-sign-in-help' });
  setDisabled(ui.button, true);
  ui.status.setText(t("Opening {0} sign-in in your browser… Sign in there, then come back.", name));
  try {
    if (kind === 'codex') {
      await codexBrowserSignIn(executable, (url) => Promise.resolve(ui.openUrl(url)), subscriptionEnvironment('codex'));
    } else {
      await claudeBrowserSignIn(executable, subscriptionEnvironment('claude'), {
        onManualLink: (url, sendCode) => {
          if (!help) return;
          help.empty();
          help.createDiv({ text: t('Browser didn’t open, or sign-in seems stuck?') });
          help.createEl('button', { text: t('Open the sign-in page') }).onclick = () => { ui.openUrl(url); };
          const row = help.createDiv({ cls: 'marginalia-sign-in-code' });
          const input = row.createEl('input', { type: 'text', placeholder: t('Paste the code from the page') });
          row.createEl('button', { text: t('Finish sign-in') }).onclick = () => {
            if (!input.value.trim()) return;
            sendCode(input.value);
            input.value = '';
            ui.status.setText(t('Checking the code…'));
          };
        },
      });
    }
    if (!await subscriptionSignedIn(kind, executable)) throw Error(`${name} did not confirm the sign-in.`);
    ui.status.setText(t("{0} signed in. Ready to use.", name));
    return true;
  } catch (error) {
    ui.status.setText(t("{0} sign-in did not finish: {1} Select Sign in to try again.", name, (error as Error).message.replace(/^.*sign-in did not finish:\s*/i, '')));
    return false;
  } finally {
    help?.remove();
    setDisabled(ui.button, false);
    signingIn.delete(executable);
  }
}
