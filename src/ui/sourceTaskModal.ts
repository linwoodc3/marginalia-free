import { App, Modal, Notice, Setting, type ButtonComponent } from 'obsidian';
import { remote } from 'electron';
import { homedir } from 'os';
import { stat } from 'fs/promises';
import { listSummaryLocalDirectory, summaryLocalParent } from '../services/summaryLocalBrowser';

import { t as i18nT } from '../i18n/t';
/** Choose one local source, then explicitly start a task through the normal composer flow. */
export class SourceTaskModal extends Modal {
    private closed = false;
    private generation = 0;
    constructor(app: App, private vaultPath: string, private draft: string,
        private startTask: (request: string) => Promise<void>) { super(app); }

    onOpen(): void {
        this.closed = false;
        this.contentEl.addClass('marginalia-source-task-modal');
        this.contentEl.createEl('h2', { text: i18nT('Choose a folder or file') });
        this.contentEl.createEl('p', { text: i18nT('Choose what to work on, then describe the result you need. Your current access and approval settings still apply.') });
        let location = this.vaultPath || homedir();
        let selected: { path: string; folder: boolean } | undefined;
        let task = this.draft;
        let starting = false;
        let startButton: ButtonComponent;
        const selectedEl = this.contentEl.createEl('p', { text: i18nT('Nothing selected yet.'), attr: { 'aria-live': 'polite' } });
        const update = () => startButton?.setDisabled(starting || !selected || !task.trim());
        const choose = (source: { path: string; folder: boolean }) => {
            selected = source;
            selectedEl.setText(`${source.folder ? i18nT('Folder') : i18nT('File')}: ${source.path}`);
            update();
        };
        const native = async (folder: boolean) => {
            try {
                if (!remote?.dialog) { new Notice(i18nT('Use the folder browser below on this device.')); return; }
                const result = await remote.dialog.showOpenDialog({ title: folder ? i18nT('Choose a folder') : i18nT('Choose a file'), defaultPath: location, properties: [folder ? 'openDirectory' : 'openFile'] });
                if (!this.closed && !result.canceled && result.filePaths[0]) choose({ path: result.filePaths[0], folder });
            } catch (error) { new Notice(i18nT("Could not open the picker: {0}", (error as Error).message)); }
        };
        new Setting(this.contentEl).setName(i18nT('Browse this computer'))
            .addButton(b => b.setButtonText(i18nT('Browse folders…')).onClick(() => void native(true)))
            .addButton(b => b.setButtonText(i18nT('Browse files…')).onClick(() => void native(false)));
        const panel = this.contentEl.createDiv({ cls: 'marginalia-source-task-browser' });
        const browse = async (directory: string) => {
            const generation = ++this.generation;
            panel.empty();
            const status = panel.createEl('p', { text: i18nT('Loading folder…'), attr: { 'aria-live': 'polite' } });
            // Keep recovery navigation available even when a directory cannot be listed.
            new Setting(panel).setName(i18nT('Location'))
                .addButton(b => b.setButtonText(i18nT('Up')).setDisabled(summaryLocalParent(directory) === directory).onClick(() => void browse(summaryLocalParent(directory))))
                .addButton(b => b.setButtonText(i18nT('Home')).onClick(() => void browse(homedir())))
                .addButton(b => b.setButtonText(i18nT('Vault')).onClick(() => void browse(this.vaultPath)));
            try {
                const entries = (await listSummaryLocalDirectory(directory)).filter(entry => !entry.name.startsWith('.'));
                if (this.closed || generation !== this.generation) return;
                location = directory;
                status.setText(i18nT(directory));
                new Setting(panel).setName(i18nT('Current folder')).addButton(b => b.setButtonText(i18nT('Use this folder')).onClick(() => choose({ path: directory, folder: true })));
                const list = panel.createDiv({ cls: 'marginalia-source-task-entries' });
                if (!entries.length) list.createEl('p', { text: i18nT('This folder is empty. You can still select it.') });
                for (const entry of entries) {
                    const row = new Setting(list).setName(i18nT(entry.name)).setDesc(entry.folder ? i18nT('Folder') : i18nT('File'));
                    if (entry.folder) row.addButton(b => b.setButtonText(i18nT('Open folder')).onClick(() => void browse(entry.path)));
                    row.addButton(b => b.setButtonText(entry.folder ? i18nT('Use folder') : i18nT('Use file')).onClick(() => choose(entry)));
                }
            } catch (error) {
                if (!this.closed && generation === this.generation) status.setText(i18nT("Could not open this folder: {0}", (error as Error).message));
            }
        };
        let input!: HTMLTextAreaElement;
        new Setting(this.contentEl).setName(i18nT('What should Marginalia do?')).addTextArea(t => {
            input = t.inputEl; input.rows = 3; input.setAttribute('aria-label', i18nT('What should Marginalia do?'));
            t.setValue(task).setPlaceholder(i18nT('For example, compare the documents and draft a summary.')).onChange(value => { task = value; update(); });
        });
        new Setting(this.contentEl)
            .addButton(b => { startButton = b; b.setButtonText(i18nT('Start task')).setCta().setDisabled(true).onClick(async () => {
                if (starting || !selected || !task.trim()) return;
                starting = true; update();
                try {
                    const source = { ...selected };
                    const info = await stat(source.path);
                    if (this.closed) return;
                    if (source.folder ? !info.isDirectory() : !info.isFile()) throw new Error(i18nT('The selected location is no longer available. Choose it again.'));
                    await this.startTask(`Task:
${task.trim()}

Selected ${source.folder ? 'folder' : 'file'}: ${JSON.stringify(source.path)}
Use this location as the source for the task. Follow the current access settings and request any additional access needed.`);
                    this.close();
                } catch (error) { if (!this.closed) new Notice(i18nT("Could not start the task: {0}", (error as Error).message)); }
                finally { starting = false; update(); }
            }); })
            .addButton(b => b.setButtonText(i18nT('Cancel')).onClick(() => this.close()));
        void browse(location);
        input.focus();
    }
    onClose(): void { this.closed = true; this.generation++; this.contentEl.empty(); }
}
