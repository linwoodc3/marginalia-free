import { App, Modal, Notice, Setting } from 'obsidian';
import { EMAIL_ROLLUP_LEVELS, type EmailRollupLevel, normalizeWorkFocus, validateCatchUpRequest, type CatchUpRequest, type WorkFocus } from '../services/emailCatchUp';

import { t as i18nT } from '../i18n/t';
export class EmailCatchUpInputModal extends Modal {
  constructor(app: App, private savedFocus: WorkFocus, private onSubmit: (request: CatchUpRequest, remember: boolean) => void) { super(app); }

  onOpen(): void {
    this.contentEl.createEl('h2', { text: i18nT('Catch up on email') });
    this.contentEl.createEl('p', { text: i18nT('Find what changed, what needs you, and which emails to read.') });
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const request: CatchUpRequest = { source: 'mailbox', location: '', start: '', end: today, useOutOfOffice: false, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, focus: { ...normalizeWorkFocus(this.savedFocus) } };
    let remember = false;
    let locationLabel: Setting;
    let startSetting: Setting;
    new Setting(this.contentEl).setName(i18nT('Email source')).addDropdown((d) => d.addOption('mailbox', i18nT('Connected mailbox')).addOption('files', i18nT('Saved email folder')).onChange((value) => {
      request.source = value === 'files' ? 'files' : 'mailbox';
      locationLabel.setName(request.source === 'files' ? i18nT('Email folder') : i18nT('Mailbox or folder (optional)'));
      if (request.source === 'files') { request.useOutOfOffice = false; outOfOffice.setValue(false); startSetting.settingEl.show(); }
      outOfOfficeSetting.settingEl.toggle(request.source === 'mailbox');
    }));
    locationLabel = new Setting(this.contentEl).setName(i18nT('Mailbox or folder (optional)')).setDesc(i18nT('Mailbox access needs an email connector in Settings → Connectors. Saved emails need no connector.')).addText((t) => t.setPlaceholder(i18nT('Mailbox name or full folder path')).onChange((value) => request.location = value));
    let outOfOffice: import('obsidian').ToggleComponent;
    const outOfOfficeSetting = new Setting(this.contentEl).setName(i18nT('Use my out-of-office start date')).setDesc(i18nT('If the mailbox cannot provide it, Marginalia will ask you.')).addToggle((t) => {
      outOfOffice = t;
      t.onChange((value) => { request.useOutOfOffice = value; startSetting.settingEl.toggle(!value); });
    });
    startSetting = new Setting(this.contentEl).setName(i18nT('Start from')).addText((t) => { t.inputEl.type = 'date'; t.onChange((value) => request.start = value); });
    new Setting(this.contentEl).setName(i18nT('Through')).addText((t) => { t.inputEl.type = 'date'; t.setValue(today).onChange((value) => request.end = value); });
    new Setting(this.contentEl).setName(i18nT('Work level (optional)')).setDesc(i18nT('Helps prioritize what needs your attention.')).addDropdown((dropdown) => {
      dropdown.addOption('', i18nT('Use my work focus'));
      for (const level of Object.keys(EMAIL_ROLLUP_LEVELS)) dropdown.addOption(level, level);
      dropdown.onChange((value) => { request.level = value ? value as EmailRollupLevel : undefined; });
    });
    const focus = this.contentEl.createEl('details');
    focus.open = !Object.values(request.focus).some(Boolean);
    focus.createEl('summary', { text: Object.values(request.focus).some(Boolean) ? i18nT('Using your saved work focus · Review or change') : i18nT('What matters to you (optional)') });
    for (const [key, label, example] of [
      ['responsibilities', i18nT('What are you responsible for?'), i18nT('Projects, decisions or work you own')],
      ['priorities', i18nT('What needs attention now?'), i18nT('Current priorities or deadlines')],
      ['people', i18nT('Who should we watch for?'), i18nT('People or teams')],
    ] as const) {
      new Setting(focus).setName(i18nT(label)).addTextArea((t) => t.setValue(request.focus[key]).setPlaceholder(i18nT(example)).onChange((value) => request.focus[key] = value));
    }
    new Setting(focus).setName(i18nT('Remember my work focus')).setDesc(i18nT('Saved on this device. Edit or clear it in Settings → How I work. These answers are included in catch-up requests sent to your AI service.')).addToggle((t) => t.onChange((value) => remember = value));
    new Setting(this.contentEl).addButton((b) => b.setButtonText(i18nT('Use in chat')).setCta().onClick(() => {
      const error = validateCatchUpRequest(request);
      if (error) { new Notice(i18nT(error)); return; }
      this.onSubmit(request, remember);
      this.close();
    }));
  }

  onClose(): void { this.contentEl.empty(); }
}
