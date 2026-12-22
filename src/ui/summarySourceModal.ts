import { toText } from '../services/toText';
import { App, ButtonComponent, Modal, Notice, Setting } from 'obsidian';
import { remote, webUtils } from 'electron';
import { homedir } from 'os';
import { listSummaryLocalDirectory, summaryLocalParent } from '../services/summaryLocalBrowser';
import { renderWorkStarterArt } from './workStarterArt';
import { DriveSummaryBrowser, type DriveSummarySource, type SummaryConnectors } from '../services/summarySources';

import { t as i18nT } from '../i18n/t';
export interface SummarySourceSelection {
  filePaths: string[]; folderPaths: string[]; driveSources: DriveSummarySource[]; question: string; reportFormat: 'html' | 'docx';
}

export class SummarySourceModal extends Modal {
  // Not `selection`: Obsidian's Modal uses that name to save and restore the
  // editor's text selection, and overwrites it when the modal opens.
  private chosen: SummarySourceSelection = { filePaths: [], folderPaths: [], driveSources: [], question: '', reportFormat: 'html' };
  private browser?: DriveSummaryBrowser;
  private closed = false;
  private connectors: SummaryConnectors = {};
  private driveGeneration = 0;
  constructor(app: App, private connectorSource: SummaryConnectors | Promise<SummaryConnectors> | (() => Promise<SummaryConnectors>), private onSubmit: (input: SummarySourceSelection, connectors: SummaryConnectors) => Promise<void> | void) { super(app); }
  onOpen(): void {
    this.closed = false;
    this.contentEl.addClass('marginalia-summary-source-modal');
    const art = this.contentEl.createDiv({ cls: 'marginalia-starter-animation' });
    renderWorkStarterArt(art, 'summary', { autoplay: true });
    this.contentEl.createEl('h2', { text: i18nT('Summarize documents') });
    this.contentEl.createEl('p', { text: i18nT('Pick the documents to summarize. The summary says which ones it could read.') });

    // One accent at a time: Choose documents until something is picked, then Summarize.
    let chooseButton: ButtonComponent | undefined;
    let summarizeButton: ButtonComponent | undefined;
    let selected: HTMLElement | undefined;
    const count = () => this.chosen.filePaths.length + this.chosen.folderPaths.length + this.chosen.driveSources.length;
    const render = () => {
      const picked = count() > 0;
      if (chooseButton) { if (picked) chooseButton.removeCta(); else chooseButton.setCta(); }
      if (summarizeButton) {
        if (picked) summarizeButton.setCta(); else summarizeButton.removeCta();
        summarizeButton.setDisabled(!picked);
        summarizeButton.buttonEl.setAttr('title', picked ? '' : i18nT('Choose at least one document, folder or Drive file first.'));
      }
      if (!selected) return;
      selected.empty();
      selected.createEl('h3', { text: picked ? i18nT("Selected ({0})", count()) : i18nT('Selected') });
      const entries: { label: string; remove: () => void }[] = [
        ...this.chosen.filePaths.map((p) => ({ label: p, remove: () => { this.chosen.filePaths = this.chosen.filePaths.filter((f) => f !== p); } })),
        ...this.chosen.folderPaths.map((p) => ({ label: i18nT("Folder: {0}", p || 'Entire vault'), remove: () => { this.chosen.folderPaths = this.chosen.folderPaths.filter((f) => f !== p); } })),
        ...this.chosen.driveSources.map((p) => ({ label: i18nT("Drive: {0}", p.name), remove: () => { this.chosen.driveSources = this.chosen.driveSources.filter((f) => f !== p); } })),
      ];
      if (!entries.length) selected.createEl('p', { text: i18nT('Nothing yet. Choose documents above.'), cls: 'setting-item-description' });
      for (const entry of entries) new Setting(selected).setName(i18nT(entry.label)).addButton((b) => b.setButtonText(i18nT('Remove')).onClick(() => { entry.remove(); render(); }));
    };

    const adapter = this.app.vault.adapter as typeof this.app.vault.adapter & { getBasePath?: () => string };
    const vaultPath = adapter.getBasePath?.();
    // Other ways to add (browse here, type a path) stay closed: most people use their system picker.
    let moreWays!: HTMLDetailsElement;
    let localPanel!: HTMLElement;
    let location = vaultPath || homedir(), localGeneration = 0, browsed = false;
    const browse = async (directory: string) => {
      browsed = true;
      const generation = ++localGeneration;
      localPanel.empty();
      const status = localPanel.createEl('p', { text: i18nT('Loading folder…'), attr: { 'aria-live': 'polite' } });
      try {
        // Hidden and system folders (.obsidian, .git) are left out; they are rarely what anyone means to summarize.
        const entries = (await listSummaryLocalDirectory(directory)).filter((entry) => !entry.name.startsWith('.'));
        if (this.closed || generation !== localGeneration) return;
        location = directory;
        status.setText(i18nT(directory));
        const navigation = new Setting(localPanel).setName(i18nT('Current folder'));
        navigation.addButton((b) => b.setButtonText(i18nT('Up')).setDisabled(summaryLocalParent(directory) === directory).onClick(() => void browse(summaryLocalParent(directory))));
        navigation.addButton((b) => b.setButtonText(i18nT('Home')).onClick(() => void browse(homedir())));
        if (vaultPath) navigation.addButton((b) => b.setButtonText(i18nT('Vault')).onClick(() => void browse(vaultPath)));
        navigation.addButton((b) => b.setButtonText(i18nT('Add this folder')).onClick(() => { if (!this.chosen.folderPaths.includes(directory)) this.chosen.folderPaths.push(directory); render(); }));
        if (!entries.length) localPanel.createEl('p', { text: i18nT('This folder is empty. You can still add the folder.') });
        const list = localPanel.createDiv({ cls: 'marginalia-summary-local-entries' });
        for (const entry of entries) {
          const row = new Setting(list).setName(i18nT(entry.name)).setDesc(entry.folder ? i18nT('Folder') : i18nT('Document'));
          if (entry.folder) row.addButton((b) => b.setButtonText(i18nT('Open folder')).onClick(() => void browse(entry.path)));
          row.addButton((b) => b.setButtonText(i18nT('Add')).onClick(() => {
            const key = entry.folder ? 'folderPaths' : 'filePaths';
            if (!this.chosen[key].includes(entry.path)) this.chosen[key].push(entry.path);
            render(); b.setButtonText(i18nT('Added')).setDisabled(true);
          }));
        }
      } catch (err) {
        if (this.closed || generation !== localGeneration) return;
        status.setText(i18nT("Could not browse this folder: {0}", (err as Error).message));
        new Setting(localPanel).addButton((b) => b.setButtonText(i18nT('Back')).onClick(() => void browse(location)))
          .addButton((b) => b.setButtonText(i18nT('Home')).onClick(() => void browse(homedir())));
      }
    };
    const showBrowser = () => { moreWays.open = true; if (!browsed) void browse(location); };
    const addPaths = async (folder: boolean) => {
      try {
        if (remote?.dialog) {
          const result = await remote.dialog.showOpenDialog({ title: folder ? i18nT('Choose folders') : i18nT('Choose documents'), properties: [folder ? 'openDirectory' : 'openFile', 'multiSelections'] });
          if (!result.canceled && !this.closed) {
            const key = folder ? 'folderPaths' : 'filePaths';
            this.chosen[key] = [...new Set([...this.chosen[key], ...result.filePaths])]; render();
          }
        } else if (!folder) {
          const picker = document.createElement('input'); picker.type = 'file'; picker.multiple = true;
          picker.addEventListener('change', () => {
            try {
              const paths = Array.from(picker.files ?? []).map((f) => (f as File & { path?: string }).path || webUtils.getPathForFile(f));
              if (paths.some((p) => !p)) throw new Error(i18nT('The file picker could not provide a local path. Enter its full path instead.'));
              if (!this.closed) { this.chosen.filePaths = [...new Set([...this.chosen.filePaths, ...paths])]; render(); }
            } catch (err) { new Notice(i18nT((err as Error).message)); }
          }, { once: true }); picker.click();
        } else showBrowser();
      } catch (err) { new Notice(i18nT("Could not open the picker: {0}", (err as Error).message)); }
    };
    new Setting(this.contentEl).setName(i18nT('From this computer'))
      .addButton((b) => { chooseButton = b; b.setButtonText(i18nT('Choose documents')).setCta().onClick(() => void addPaths(false)); })
      .addButton((b) => b.setButtonText(i18nT('Choose folders')).onClick(() => void addPaths(true)))
      .addButton((b) => b.setButtonText(i18nT('Whole vault')).onClick(() => { if (!this.chosen.folderPaths.includes('')) this.chosen.folderPaths.push(''); render(); }));

    moreWays = this.contentEl.createEl('details', { cls: 'marginalia-summary-path-entry' });
    moreWays.createEl('summary', { text: i18nT('More ways to add: browse here or type a path') });
    // The folder list loads only when someone opens this section.
    moreWays.addEventListener('toggle', () => { if (moreWays.open && !browsed) void browse(location); });
    localPanel = moreWays.createDiv({ cls: 'marginalia-summary-local-browser' });
    let localPath = '', kind = 'folder';
    new Setting(moreWays).setName(i18nT('Folder or document path')).setDesc(i18nT('A vault-relative folder or a full path on your computer.')).addDropdown((d) => d.addOptions({ folder: i18nT('Folder'), file: i18nT('Document') }).onChange((v) => kind = v))
      .addText((t) => { t.inputEl.setAttribute('aria-label', i18nT('Folder or document path')); t.setPlaceholder(i18nT('Folder or document path')).onChange((v) => localPath = v); })
      .addButton((b) => b.setButtonText(i18nT('Add')).onClick(() => { const p = localPath.trim(); if (!p) return; const key = kind === 'folder' ? 'folderPaths' : 'filePaths'; if (!this.chosen[key].includes(p)) this.chosen[key].push(p); render(); }));

    const drivePanel = this.contentEl.createDiv();
    const loadDrive = async () => {
      const generation = ++this.driveGeneration;
      drivePanel.empty();
      drivePanel.createEl('h3', { text: i18nT('Google Drive') });
      const status = drivePanel.createEl('p', { text: i18nT('Loading Drive connections…'), attr: { 'aria-live': 'polite' } });
      try {
        const source = typeof this.connectorSource === 'function' ? this.connectorSource() : this.connectorSource;
        const connectors = await source;
        if (this.closed || generation !== this.driveGeneration) return;
        this.connectors = connectors;
        status.remove();
        this.renderDrive(drivePanel, render);
      } catch (err) {
        if (this.closed || generation !== this.driveGeneration) return;
        status.setText(i18nT("Could not load Drive connections: {0}", (err as Error).message));
        const retry = drivePanel.createEl('button', { text: i18nT('Retry Drive connections') });
        retry.addEventListener('click', () => void loadDrive());
      }
    };
    void loadDrive();

    selected = this.contentEl.createDiv({ cls: 'marginalia-summary-selected' });
    new Setting(this.contentEl).setName(i18nT('What should the summary focus on?')).setDesc(i18nT('Optional. Leave blank for an overview, key findings, contradictions, and gaps.')).addTextArea((t) => { t.inputEl.maxLength = 4000; t.inputEl.setAttribute('aria-label', i18nT('Summary focus (optional)')); t.onChange((v) => this.chosen.question = v); });
    new Setting(this.contentEl).setName(i18nT('Report format')).setDesc(i18nT('The corpus is assessed before reading. Large or complex selections use an agent forum. Visual coverage and any gaps are included in the report.')).addDropdown((d) => {
      d.selectEl.setAttribute('aria-label', i18nT('Summary report format'));
      d.addOptions({ html: i18nT('HTML report — opens in preview'), docx: i18nT('Word document (.docx)') }).setValue('html').onChange((value) => this.chosen.reportFormat = value as 'html' | 'docx');
    });
    new Setting(this.contentEl).addButton((b) => b.setButtonText(i18nT('Cancel')).onClick(() => this.close())).addButton((b) => { summarizeButton = b; b.setButtonText(i18nT('Summarize')).onClick(async () => {
      if (!count()) { new Notice(i18nT('Choose at least one source.')); return; }
      b.setDisabled(true);
      try { await this.onSubmit(this.chosen, this.connectors); this.close(); }
      catch (err) { new Notice(i18nT((err as Error).message)); b.setDisabled(false); }
    }); });
    render();
  }
  private renderDrive(container: HTMLElement, render: () => void): void {
    const names = Object.keys(this.connectors).filter((name) => /drive|google|workspace/i.test(`${name} ${toText(toText(this.connectors[name].url ?? ''))} ${JSON.stringify(this.connectors[name].command ?? '')}`) && this.connectors[name].enabled !== false);
    if (!names.length) container.createEl('p', { text: i18nT('Add a Google Drive connector in Settings → Connectors to browse Drive files here.'), cls: 'setting-item-description' });
    else {
      let connector = names[0], query = '', busy = false, generation = 0;
      const status = container.createEl('p', { cls: 'setting-item-description', attr: { 'aria-live': 'polite' } });
      const results = container.createDiv();
      const search = async (more = false) => {
        if (busy) return;
        busy = true; status.setText(i18nT('Loading Drive files…'));
        const currentGeneration = generation;
        try {
          if (!this.browser) this.browser = new DriveSummaryBrowser(connector, this.connectors[connector]);
          const page = await this.browser.search(query, more);
          if (this.closed || currentGeneration !== generation) return;
          if (!more) results.empty();
          status.setText(page.files.length ? i18nT('Select documents to include. Folders can be selected to include their contents.') : i18nT('No matching files.'));
          for (const file of page.files) new Setting(results).setName(i18nT(file.name)).setDesc(file.mimeType === 'application/vnd.google-apps.folder' ? i18nT('Drive folder') : i18nT('Drive document')).addButton((b) => b.setButtonText(i18nT('Add')).onClick(() => {
            if (!this.chosen.driveSources.some((s) => s.connectorName === file.connectorName && s.id === file.id)) this.chosen.driveSources.push(file);
            render(); b.setButtonText(i18nT('Added')).setDisabled(true);
          }));
          if (page.hasMore) { const next = results.createEl('button', { text: i18nT('Load more') }); next.addEventListener('click', () => { next.remove(); void search(true); }); }
        } catch (err) { if (!this.closed && currentGeneration === generation) status.setText(i18nT((err as Error).message)); }
        finally { busy = false; }
      };
      new Setting(container).setName(i18nT('Drive connection')).addDropdown((d) => { for (const n of names) d.addOption(n, n); d.onChange((v) => { generation++; connector = v; void this.browser?.close(); this.browser = undefined; results.empty(); status.setText(i18nT('Search this connection to browse files.')); }); });
      new Setting(container).setName(i18nT('Entire Drive')).setDesc(i18nT('Includes files and folders in the connected account’s My Drive. Large selections may need smaller folders.')).addButton((b) => b.setButtonText(i18nT('Add My Drive')).onClick(() => {
        if (!this.chosen.driveSources.some((s) => s.connectorName === connector && s.id === 'root')) this.chosen.driveSources.push({ connectorName: connector, id: 'root', name: i18nT('My Drive'), mimeType: 'application/vnd.google-apps.folder', url: 'https://drive.google.com/drive/my-drive' });
        render();
      }));
      new Setting(container).setName(i18nT('Find files or folders')).addText((t) => t.setPlaceholder(i18nT('Leave blank to browse')).onChange((v) => query = v)).addButton((b) => b.setButtonText(i18nT('Search Drive')).onClick(() => void search()));
    }
  }
  onClose(): void { this.closed = true; this.driveGeneration++; void this.browser?.close(); this.browser = undefined; this.contentEl.empty(); }
}
