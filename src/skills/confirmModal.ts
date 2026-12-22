import { App, Modal } from 'obsidian';

import { t } from '../i18n/t';
/**
 * A plain yes/no gate before a skill fires N model calls at once — a user
 * who types a question and gets 26 model calls running with no warning,
 * no cost/time signal, and no way to back out has every reason to distrust
 * what just happened, even if the result turns out fine. This is the
 * minimum: say the real scope before spending it, let them say no.
 */
export function confirmBeforeRun(app: App, title: string, message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const modal = new Modal(app);
    modal.contentEl.createEl('h2', { text: t(title) });
    modal.contentEl.createEl('p', { text: t(message) });
    const actions = modal.contentEl.createDiv({ cls: 'marginalia-confirm-actions' });
    const cancelBtn = actions.createEl('button', { text: t('Cancel') });
    const confirmBtn = actions.createEl('button', { text: t('Run it'), cls: 'mod-cta' });
    let resolved = false;
    const finish = (value: boolean) => {
      if (resolved) return;
      resolved = true;
      resolve(value);
      modal.close();
    };
    cancelBtn.addEventListener('click', () => finish(false));
    confirmBtn.addEventListener('click', () => finish(true));
    modal.onClose = () => finish(false);
    modal.open();
  });
}
