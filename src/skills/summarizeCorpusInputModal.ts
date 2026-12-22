import { App, Modal, TFolder } from 'obsidian';

import { t } from '../i18n/t';
export interface CorpusSummarizeInput {
  folderPath: string;
  question: string;
}

/** Plain two-field prompt — folder path (vault-relative, autocompleted against real TFolders so a typo is caught before any model call runs) and the question to iterate the corpus against. */
export class CorpusSummarizeInputModal extends Modal {
  private folderPath = '';
  private question = '';

  constructor(
    app: App,
    private onSubmit: (input: CorpusSummarizeInput) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.createEl('h2', { text: t('Summarize a folder of documents') });

    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder)
      .map((f) => f.path)
      .filter(Boolean)
      .sort();

    this.contentEl.createEl('label', { text: t('Folder — a vault folder, or any full path on your computer') });
    this.contentEl.createEl('p', {
      cls: 'setting-item-description',
      text: t('Reads .md, .txt, .csv, .pdf, .docx, .pptx, .xlsx, and .xls files, including subfolders.'),
    });
    const folderInput = this.contentEl.createEl('input', {
      type: 'text',
      attr: { list: 'marginalia-folder-options', placeholder: process.platform === 'win32' ? t('e.g. sources/ or C:\\Users\\you\\Documents\\reports') : t('e.g. sources/ or /Users/you/Documents/reports') },
    });
    const datalist = this.contentEl.createEl('datalist', { attr: { id: 'marginalia-folder-options' } });
    for (const path of folders) datalist.createEl('option', { value: path });
    folderInput.addEventListener('input', () => (this.folderPath = folderInput.value));

    this.contentEl.createEl('label', { text: t('Question to ask of every document') });
    const questionInput = this.contentEl.createEl('textarea', { attr: { rows: '3', placeholder: t('e.g. Where do these documents contradict each other about the 2024 budget?') } });
    questionInput.addEventListener('input', () => (this.question = questionInput.value));

    const submitBtn = this.contentEl.createEl('button', { text: t('Summarize'), cls: 'mod-cta' });
    submitBtn.addEventListener('click', () => {
      if (!this.folderPath.trim() || !this.question.trim()) return;
      this.close();
      this.onSubmit({ folderPath: this.folderPath.trim(), question: this.question.trim() });
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
