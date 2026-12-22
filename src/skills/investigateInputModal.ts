import { hasProFeature } from '../license/gate';
import { App, Modal } from 'obsidian';

import { t } from '../i18n/t';
export class InvestigateInputModal extends Modal {
  private question = '';

  constructor(
    app: App,
    private onSubmit: (question: string) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.createEl('h2', { text: t('Investigate a question') });
    this.contentEl.createEl('p', { text: hasProFeature('research_deep') ? t('Runs up to 4 rounds against this vault, stopping early once two rounds in a row add no new evidence.') : t('Runs one round against this vault. Marginalia Pro runs up to 4 rounds, stopping early once two rounds in a row add no new evidence.') });
    const input = this.contentEl.createEl('textarea', { attr: { rows: '3', placeholder: t('What do you want to investigate?') } });
    input.addEventListener('input', () => (this.question = input.value));
    const submitBtn = this.contentEl.createEl('button', { text: t('Investigate'), cls: 'mod-cta' });
    submitBtn.addEventListener('click', () => {
      if (!this.question.trim()) return;
      this.close();
      this.onSubmit(this.question.trim());
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
