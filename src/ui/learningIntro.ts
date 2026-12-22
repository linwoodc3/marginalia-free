import { Modal, type App } from 'obsidian';

import { t } from '../i18n/t';
/**
 * Shown once, on the first start with "Learn from how I work" on (new
 * installs and upgrades alike), so nobody finds out about it by accident.
 * It informs; it doesn't ask, because nothing is shared. The off switch is
 * one click away.
 */
export class LearningIntroModal extends Modal {
  constructor(app: App, private readonly onDone: (openSettings: boolean) => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.addClass('marginalia-learning-intro');
    contentEl.createEl('h2', { text: t('Marginalia learns how you like to work') });
    contentEl.createEl('p', { text: t('It notices things like which formats you use and which previews you open, so it can set things up the way you like. It never keeps what you write.') });
    contentEl.createEl('p', { text: t("It's kept on this computer. The AI you chat with uses it to help you, the same AI your messages already go to. It's never shared with anyone else.") });
    contentEl.createEl('p', { text: t('You can see, correct or clear everything in Settings → How I work, or turn it off there.') });
    const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
    const show = buttons.createEl('button', { text: t('Show me what it learns') });
    show.onclick = () => { this.onDone(true); this.close(); };
    const ok = buttons.createEl('button', { cls: 'mod-cta', text: t('Got it') });
    ok.onclick = () => { this.onDone(false); this.close(); };
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
