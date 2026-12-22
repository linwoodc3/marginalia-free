import { App, Modal, Notice, Setting } from 'obsidian';
import { soWhatPrompt, type SoWhatPractice } from '../services/soWhatCoach';

import { t as i18nT } from '../i18n/t';
export class SoWhatInputModal extends Modal {
  constructor(app: App, private onSubmit: (prompt: string) => void) { super(app); }

  onOpen(): void {
    this.contentEl.createEl('h2', { text: i18nT('Work out the “so what”') });
    this.contentEl.createEl('p', { text: i18nT('Bring a real work problem. Explore why it matters, try a sentence, and improve it with feedback.') });
    const input: SoWhatPractice = { event: '', audience: '', draft: '', evidence: '', mode: 'coach' };
    new Setting(this.contentEl).setName(i18nT('What happened or changed?')).addTextArea((t) => {
      t.inputEl.rows = 3;
      t.setPlaceholder(i18nT('Paste a short excerpt or describe a work problem.')).onChange((v) => input.event = v);
      window.setTimeout(() => t.inputEl.focus(), 0);
    });
    const context = this.contentEl.createEl('details');
    context.createEl('summary', { text: i18nT('Add context or a draft (optional)') });
    new Setting(context).setName(i18nT('Who needs to decide or act?')).addText((t) => t.setPlaceholder(i18nT('You, a client, your team…')).onChange((v) => input.audience = v));
    new Setting(context).setName(i18nT('Your “why it matters” sentence')).setDesc(i18nT('A rough attempt is enough.')).addTextArea((t) => t.onChange((v) => input.draft = v));
    new Setting(context).setName(i18nT('What supports it?')).setDesc(i18nT('Source, excerpt, or what you observed.')).addTextArea((t) => t.onChange((v) => input.evidence = v));
    new Setting(this.contentEl).setName(i18nT('How should we work?')).addDropdown((d) => d.addOption('coach', i18nT('Let me try, then give feedback')).addOption('show', i18nT('Show me a worked example')).onChange((v) => input.mode = v === 'show' ? 'show' : 'coach'));
    new Setting(this.contentEl).addButton((b) => b.setButtonText(i18nT('Use in chat')).setCta().onClick(() => {
      try { const prompt = soWhatPrompt(input); this.onSubmit(prompt); this.close(); }
      catch (error) { new Notice(error instanceof Error ? i18nT(error.message) : i18nT(String(error))); }
    }));
  }

  onClose(): void { this.contentEl.empty(); }
}
