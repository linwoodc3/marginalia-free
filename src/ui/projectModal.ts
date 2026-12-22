import { App, Modal, Notice, Setting, getLanguage } from 'obsidian';
import { createProject } from '../services/projects';
import { interfaceLanguage, normalizeLanguageSettings, type LanguageSettings } from '../services/language';
import { workspacePanelCopy } from '../services/workspacePanelCopy';

import { t as i18nT } from '../i18n/t';
/** New project: a name and what Marginalia should know. Creates Marginalia/Projects/<name>/. */
export class NewProjectModal extends Modal {
  constructor(app: App, private readonly onCreated: (name: string) => void, private readonly languageSettings?: LanguageSettings) {
    super(app);
  }

  onOpen(): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.languageSettings), getLanguage());
    const t = (key: Parameters<typeof workspacePanelCopy>[1]) => workspacePanelCopy(locale, key);
    this.modalEl.addClass('marginalia-panel-modal');
    this.titleEl.setText(t('New project'));
    const { contentEl } = this;
    contentEl.createEl('p', {
      cls: 'marginalia-panel-intro',
      text: t('A project keeps related chats and files together. New chats in it follow its instructions and save their files in its folder.'),
    });
    let name = '';
    let instructions = '';
    new Setting(contentEl).setName(t('Name')).addText((field) => {
      field.setPlaceholder(t('Quarterly report')).onChange((v) => { name = v; });
      window.setTimeout(() => field.inputEl.focus(), 0);
    });
    new Setting(contentEl).setName(t('What should Marginalia know?')).setDesc(t('Goal, audience, sources, style. You can change this later in the project folder.')).addTextArea((field) => {
      field.setPlaceholder(t('For the leadership team. Use the figures in this folder. Keep it to two pages.')).onChange((v) => { instructions = v; });
      field.inputEl.rows = 5;
    });
    new Setting(contentEl).addButton((b) => b.setButtonText(t('Create project')).setCta().onClick(async () => {
      try {
        const created = await createProject(this.app, name, instructions);
        this.close();
        this.onCreated(created);
      } catch (err) {
        new Notice(i18nT((err as Error).message));
      }
    }));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
