import { App, Modal, setIcon, getLanguage } from 'obsidian';
import { renderWorkStarterArt, type WorkStarterArt } from './workStarterArt';
import { interfaceLanguage, type LanguageSettings } from '../services/language';
import { coreText } from '../services/uiCore';

import { t } from '../i18n/t';
export interface CreateChoice {
  label: string;
  hint: string;
  art: WorkStarterArt;
  action: () => void;
}

export interface CreateExtra {
  label: string;
  icon: string;
  action: () => void;
}

/** The blank page's "Choose what to make" cards, reachable from any conversation through the header's create button. */
export class CreateChoicesModal extends Modal {
  constructor(app: App, private choices: CreateChoice[], private extras: CreateExtra[], private languages?: LanguageSettings, private onHelp?: () => void) { super(app); }

  onOpen(): void {
    this.modalEl.addClass('marginalia-create-modal');
    const locale = interfaceLanguage(this.languages ?? { interface: 'auto', reply: 'master', document: 'master' }, getLanguage());
    this.modalEl.setAttr('lang', locale);
    this.modalEl.setAttr('dir', locale === 'ar' ? 'rtl' : 'ltr');
    this.titleEl.setText(coreText(locale, 'Choose what to make'));
    const grid = this.contentEl.createDiv({ cls: 'marginalia-work-choices' });
    const pick = (action: () => void) => () => { this.close(); action(); };
    for (const choice of this.choices) {
      const button = grid.createEl('button', { cls: 'marginalia-work-card', attr: { type: 'button' } });
      renderWorkStarterArt(button, choice.art);
      button.createSpan({ cls: 'marginalia-work-card-label', text: t(choice.label) });
      button.createSpan({ cls: 'marginalia-work-card-hint', text: t(choice.hint) });
      button.onclick = pick(choice.action);
    }
    const row = this.contentEl.createDiv({ cls: 'marginalia-create-modal-extras' });
    for (const extra of this.extras) {
      const button = row.createEl('button', { attr: { type: 'button' } });
      setIcon(button.createSpan({ cls: 'marginalia-create-modal-extra-icon' }), extra.icon);
      button.createSpan({ text: t(extra.label) });
      button.onclick = pick(extra.action);
    }
    if (this.onHelp) {
      const help = this.contentEl.createEl('button', { cls: 'marginalia-create-modal-help', attr: { type: 'button', 'aria-label': t('Open the full help guide') } });
      setIcon(help.createSpan(), 'circle-help');
      help.createSpan({ text: t('Open the full help guide') });
      help.onclick = () => { this.close(); this.onHelp?.(); };
    }
    window.setTimeout(() => grid.querySelector<HTMLButtonElement>('button')?.focus(), 0);
  }

  onClose(): void { this.contentEl.empty(); }
}
