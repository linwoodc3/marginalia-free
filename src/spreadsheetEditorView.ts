import { FileView, WorkspaceLeaf, TFile, Notice, setIcon, FileSystemAdapter } from 'obsidian';
import { readFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import path from 'path';
import os from 'os';
import { shell } from 'electron';
import { sheetsAsText, type ChatDocument } from './services/chatDocumentContext';
import type MarginaliaPlugin from './main';
import { VIEW_TYPE_MARGINALIA, type MarginaliaView } from './view';
import { scratchMkdtemp, cleanupVaultTemp } from './agent/vaultTemp';
import { runDocToolsForPlugin } from './services/docxToolsRunner';
import { saveEditorBytesAs } from './services/editorSaveAs';
import { saveEditorRecoveryDraft } from './services/editorRecoveryDraft';
import {
  type WorkbookState,
  type SheetState,
  type CellState,
  workbookFromRichRead,
  workbookToRichWrite,
  addRow,
  removeRow,
  addColumn,
  removeColumn,
  addSheet,
  removeSheet,
  renameSheet,
  setCell,
  replaceSheet,
  columnLabel,
  displayTextFor,
  cellFromInputText,
  emptyCell,
} from './spreadsheetState';

import { t } from './i18n/t';
import { addHeaderExpandToggle, type ExpandToggle } from './ui/expandPane';
export const VIEW_TYPE_MARGINALIA_SPREADSHEET = 'marginalia-spreadsheet-editor';

/**
 * A real, editable spreadsheet surface for .xlsx/.xls files — Obsidian has
 * no native handler for these, so without this a click either does nothing
 * or hands off to the OS. Backed entirely by SheetJS (already a dependency,
 * see agent/xlsxPreview.ts) plus two new doc-tools.cjs subcommands,
 * xlsx-read-rich/xlsx-write-rich (src/docTools/docTools.ts) — the existing
 * xlsx-read/xlsx-write subcommands the agent already relies on are left
 * untouched; those flatten every formula to its last-computed value
 * (documented, pre-existing behavior, see formatRegistry.ts), which is
 * exactly the data-loss bug the *-rich pair exists to avoid for this
 * editor's own load/save path.
 *
 * Deliberately NOT a formula-recalculation engine: a formula cell's display
 * text is whatever SheetJS's own cached `.w`/`.v` last computed (via Excel,
 * or whatever tool last saved the file) — editing other cells never
 * live-recalculates a formula elsewhere in the sheet. Building a real
 * calculation engine is a materially bigger feature than "preserve the
 * formula text on round trip," which is the actual, scoped bug this fixes.
 *
 * Mirrors docxEditorView.ts's shape on purpose: FileView subclass,
 * onLoadFile/onUnloadFile for load/dirty-flush, onOpen/onClose for DOM
 * setup/final-save, save() to a new copy via scratch dir + doc-tools.cjs subprocess +
 * app.vault.adapter.writeBinary with the same Buffer->ArrayBuffer slice
 * pattern (see docxEditorView.ts:495's own comment on why the slice
 * matters).
 */
export class SpreadsheetEditorView extends FileView {
  private plugin: MarginaliaPlugin;
  private workbook: WorkbookState | null = null;
  private dirty = false;
  private savedCopyPath: string | null = null;
  private selected: { row: number; col: number } | null = null;
  private editing = false;

  private toolbarEl!: HTMLElement;
  private expandToggle: ExpandToggle | null = null;
  private previewBarEl!: HTMLElement;
  private warningsEl!: HTMLElement;
  private formulaBarAddressEl!: HTMLSpanElement;
  private formulaBarInput!: HTMLInputElement;
  private gridWrapEl!: HTMLDivElement;
  private tabsEl!: HTMLElement;
  private statusEl!: HTMLSpanElement;
  private locationEl!: HTMLSpanElement;

  constructor(leaf: WorkspaceLeaf, plugin: MarginaliaPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_MARGINALIA_SPREADSHEET;
  }

  getDisplayText(): string {
    return this.file?.basename ?? t('Spreadsheet');
  }

  getIcon(): string {
    return 'file-spreadsheet';
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.dirty = false;
    this.savedCopyPath = null;
    this.setStatus('Loading…');
    try {
      const absolutePath = this.absolutePathFor(file);
      const result = await this.runDocTools<{ sheets: { name: string; rows: (CellState | null)[][] }[]; unsupportedFeatures: string[] }>(
        'xlsx-read-rich',
        { inputPath: absolutePath },
      );
      this.workbook = workbookFromRichRead(result);
      this.selected = { row: 0, col: 0 };
      this.renderWorkbook();
      this.updateFileLocation(file);
      this.setStatus(
        this.workbook.unsupportedFeatures.length > 0 ? t("Loaded — {0} feature note(s), see below", this.workbook.unsupportedFeatures.length) : t('Loaded'),
      );
    } catch (err) {
      this.workbook = null;
      this.gridWrapEl?.empty();
      this.gridWrapEl?.createEl('p', { text: t("Could not open this file as a spreadsheet: {0}", (err as Error).message) });
      this.tabsEl?.empty();
      this.warningsEl?.hide();
      this.setStatus(t('Failed to load'), true);
    }
  }

  async onUnloadFile(file: TFile): Promise<void> {
    if (this.dirty) await this.saveOnClose(file);
  }

  protected async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass('marginalia-spreadsheet-editor-root');
    // Expand lifts this tab over the chat until "Return to chat", like a preview.
    this.expandToggle?.dispose();
    this.expandToggle = addHeaderExpandToggle(this.containerEl, 'spreadsheet');

    this.previewBarEl = root.createDiv({ cls: 'marginalia-docx-preview-bar' });
    this.previewBarEl.createSpan({ text: t('Quick preview') });
    const editBtn = this.previewBarEl.createEl('button', { text: t('Edit in Marginalia'), cls: 'mod-cta' });
    editBtn.onclick = () => this.startEditing();

    this.toolbarEl = root.createDiv({ cls: 'marginalia-spreadsheet-toolbar' });
    this.toolbarEl.hide();
    this.buildToolbar(this.toolbarEl);

    this.warningsEl = root.createDiv({ cls: 'marginalia-spreadsheet-warnings' });
    this.warningsEl.hide();

    const formulaBar = root.createDiv({ cls: 'marginalia-spreadsheet-formula-bar' });
    this.formulaBarAddressEl = formulaBar.createSpan({ cls: 'marginalia-spreadsheet-formula-address' });
    this.formulaBarInput = formulaBar.createEl('input', {
      cls: 'marginalia-spreadsheet-formula-input',
      attr: { type: 'text', placeholder: t('Cell value or =formula') },
    });
    this.formulaBarInput.disabled = true;
    this.formulaBarInput.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        this.commitFormulaBar();
      }
    });
    this.formulaBarInput.addEventListener('blur', () => this.commitFormulaBar());

    this.gridWrapEl = root.createDiv({ cls: 'marginalia-spreadsheet-grid-wrap' });
    this.tabsEl = root.createDiv({ cls: 'marginalia-spreadsheet-tabs' });

    const statusRow = root.createDiv({ cls: 'marginalia-spreadsheet-status-row' });
    this.statusEl = statusRow.createSpan({ cls: 'marginalia-spreadsheet-status' });
    this.locationEl = statusRow.createSpan({ cls: 'marginalia-spreadsheet-location' });
    const revealBtn = statusRow.createEl('button', { cls: 'marginalia-spreadsheet-status-btn', text: t('Reveal in folder') });
    revealBtn.onclick = () => {
      if (this.file) shell.showItemInFolder(this.absolutePathFor(this.file));
    };
    const copyPathBtn = statusRow.createEl('button', { cls: 'marginalia-spreadsheet-status-icon-btn' });
    copyPathBtn.setAttr('aria-label', t('Copy full path'));
    copyPathBtn.setAttr('title', t('Copy full path'));
    setIcon(copyPathBtn, 'copy');
    copyPathBtn.onclick = () => {
      if (!this.file) return;
      void navigator.clipboard.writeText(this.absolutePathFor(this.file));
      new Notice(t('Copied file path.'));
    };
    this.updateFileLocation();
  }

  protected async onClose(): Promise<void> {
    this.expandToggle?.dispose();
    this.expandToggle?.button.remove();
    this.expandToggle = null;
    if (this.dirty && this.file) await this.saveOnClose(this.file);
  }

  private async saveOnClose(file: TFile): Promise<void> {
    await this.save(file);
    if (this.dirty && this.workbook) await saveEditorRecoveryDraft(file.name, 'json', JSON.stringify(this.workbook, null, 2));
  }

  private buildToolbar(toolbar: HTMLElement): void {
    this.toolbarButton(toolbar, 'rows-3', t('Insert row below selection')).onclick = () => this.insertRow();
    this.toolbarButton(toolbar, 'minus-square', t('Delete selected row')).onclick = () => this.deleteRow();
    toolbar.createDiv({ cls: 'marginalia-spreadsheet-toolbar-sep' });
    this.toolbarButton(toolbar, 'columns-3', t('Insert column right of selection')).onclick = () => this.insertColumn();
    this.toolbarButton(toolbar, 'minus-square', t('Delete selected column')).onclick = () => this.deleteColumn();
    toolbar.createDiv({ cls: 'marginalia-spreadsheet-toolbar-sep' });
    this.toolbarButton(toolbar, 'plus', t('Add sheet')).onclick = () => this.insertSheet();
    toolbar.createDiv({ cls: 'marginalia-spreadsheet-toolbar-sep' });

    const saveBtn = this.toolbarButton(toolbar, 'save', t('Save'));
    saveBtn.addClass('marginalia-spreadsheet-toolbar-save');
    saveBtn.onclick = () => void this.save();
    const saveAsBtn = toolbar.createEl('button', { cls: 'marginalia-spreadsheet-ai-btn' });
    setIcon(saveAsBtn, 'save-all');
    saveAsBtn.createSpan({ text: t('Save as…') });
    saveAsBtn.setAttr('title', t('Save a copy in another location'));
    saveAsBtn.onclick = () => void this.saveAsExternal();

    const aiBtn = toolbar.createEl('button', { cls: 'marginalia-spreadsheet-ai-btn' });
    setIcon(aiBtn, 'scan-text');
    aiBtn.createSpan({ text: t('Review with AI') });
    aiBtn.setAttr('title', t('Ask AI to review or propose changes. Nothing is written until you approve.'));
    aiBtn.onclick = () => void this.reviewWithAgent();
  }

  private toolbarButton(parent: HTMLElement, icon: string, label: string): HTMLButtonElement {
    const btn = parent.createEl('button', { cls: 'marginalia-spreadsheet-toolbar-btn' });
    setIcon(btn, icon);
    btn.setAttr('aria-label', t(label));
    btn.setAttr('title', t(label));
    return btn;
  }

  private activeSheet(): SheetState | null {
    if (!this.workbook) return null;
    return this.workbook.sheets.find((s) => s.id === this.workbook!.activeSheetId) ?? null;
  }

  private markDirty(): void {
    this.dirty = true;
    this.setStatus(t('Unsaved changes'));
  }

  // ---- rendering ----

  private renderWorkbook(): void {
    this.renderTabs();
    this.renderGrid();
    this.renderWarnings();
  }

  private renderWarnings(): void {
    this.warningsEl.empty();
    const features = this.workbook?.unsupportedFeatures ?? [];
    if (features.length === 0) {
      this.warningsEl.hide();
      return;
    }
    this.warningsEl.show();
    this.warningsEl.createSpan({ text: t('Not shown here. Saving makes a new copy without these features; the original stays unchanged: ') });
    this.warningsEl.createSpan({ text: t(features.join(' ')) });
  }

  private renderTabs(): void {
    this.tabsEl.empty();
    const workbook = this.workbook;
    if (!workbook) return;
    for (const sheet of workbook.sheets) {
      const tab = this.tabsEl.createDiv({ cls: 'marginalia-spreadsheet-tab' });
      tab.toggleClass('is-active', sheet.id === workbook.activeSheetId);
      tab.createSpan({ text: t(sheet.name) });
      tab.onclick = () => {
        if (!this.workbook) return;
        this.workbook.activeSheetId = sheet.id;
        this.selected = { row: 0, col: 0 };
        this.renderWorkbook();
      };
      tab.ondblclick = (evt) => {
        evt.stopPropagation();
        const name = window.prompt(t('Rename sheet'), sheet.name);
        if (name?.trim() && this.workbook) {
          this.workbook = renameSheet(this.workbook, sheet.id, name.trim());
          this.markDirty();
          this.renderTabs();
        }
      };
      if (workbook.sheets.length > 1) {
        const closeBtn = tab.createSpan({ cls: 'marginalia-spreadsheet-tab-close' });
        setIcon(closeBtn, 'x');
        closeBtn.setAttr('aria-label', t("Delete sheet \"{0}\"", sheet.name));
        closeBtn.onclick = (evt) => {
          evt.stopPropagation();
          if (!this.workbook) return;
          if (!window.confirm(t("Delete sheet \"{0}\"? This takes effect on next save.", sheet.name))) return;
          this.workbook = removeSheet(this.workbook, sheet.id);
          this.selected = { row: 0, col: 0 };
          this.markDirty();
          this.renderWorkbook();
        };
      }
    }
  }

  private renderGrid(): void {
    this.gridWrapEl.empty();
    const sheet = this.activeSheet();
    if (!sheet) return;
    const table = this.gridWrapEl.createEl('table', { cls: 'marginalia-spreadsheet-grid' });
    const colCount = sheet.rows[0]?.length ?? 0;

    const headRow = table.createEl('tr');
    headRow.createEl('th', { cls: 'marginalia-spreadsheet-corner' });
    for (let c = 0; c < colCount; c++) headRow.createEl('th', { text: t(columnLabel(c)) });

    sheet.rows.forEach((row, r) => {
      const tr = table.createEl('tr');
      tr.createEl('th', { text: t(String(r + 1)) });
      row.forEach((cell, c) => {
        const td = tr.createEl('td');
        if (cell.formula) td.addClass('has-formula');
        const input = td.createEl('input', { attr: { type: 'text' } });
        input.readOnly = !this.editing;
        input.value = displayTextFor(cell);
        if (this.selected && this.selected.row === r && this.selected.col === c) input.addClass('is-selected');
        input.addEventListener('focus', () => {
          this.selected = { row: r, col: c };
          table.querySelectorAll('input.is-selected').forEach((el) => el.removeClass('is-selected'));
          input.addClass('is-selected');
          this.formulaBarAddressEl.setText(`${columnLabel(c)}${r + 1}`);
          this.updateFormulaBar();
        });
        input.addEventListener('keydown', (evt) => this.handleCellKeydown(evt, r, c));
        input.addEventListener('change', () => this.commitCellInput(r, c, input.value));
      });
    });
  }

  private focusCell(row: number, col: number): void {
    const target = this.gridWrapEl.querySelector<HTMLInputElement>(`table tr:nth-child(${row + 2}) td:nth-child(${col + 2}) input`);
    target?.focus();
    target?.select();
  }

  private handleCellKeydown(evt: KeyboardEvent, r: number, c: number): void {
    const sheet = this.activeSheet();
    if (!sheet) return;
    const input = evt.target as HTMLInputElement;
    const cols = sheet.rows[0]?.length ?? 1;
    if (evt.key === 'Enter') {
      evt.preventDefault();
      input.blur();
      this.focusCell(Math.min(r + 1, sheet.rows.length - 1), c);
    } else if (evt.key === 'Tab') {
      evt.preventDefault();
      input.blur();
      this.focusCell(r, Math.min(c + 1, cols - 1));
    } else if (evt.key === 'ArrowDown' && !evt.shiftKey) {
      evt.preventDefault();
      this.focusCell(Math.min(r + 1, sheet.rows.length - 1), c);
    } else if (evt.key === 'ArrowUp') {
      evt.preventDefault();
      this.focusCell(Math.max(r - 1, 0), c);
    } else if (evt.key === 'ArrowRight' && input.selectionStart === input.value.length && c + 1 < cols) {
      evt.preventDefault();
      this.focusCell(r, c + 1);
    } else if (evt.key === 'ArrowLeft' && input.selectionStart === 0 && c - 1 >= 0) {
      evt.preventDefault();
      this.focusCell(r, c - 1);
    }
  }

  private commitCellInput(row: number, col: number, text: string): void {
    if (!this.editing) return;
    if (!this.workbook) return;
    const sheet = this.activeSheet();
    if (!sheet) return;
    const cell = cellFromInputText(text);
    this.workbook = replaceSheet(this.workbook, sheet.id, setCell(sheet, row, col, cell));
    this.markDirty();
  }

  private updateFormulaBar(): void {
    const sheet = this.activeSheet();
    if (!sheet || !this.selected) {
      this.formulaBarInput.value = '';
      return;
    }
    const cell = sheet.rows[this.selected.row]?.[this.selected.col] ?? emptyCell();
    this.formulaBarInput.value = cell.formula ? `=${cell.formula}` : cell.value === null ? '' : String(cell.value);
  }

  private commitFormulaBar(): void {
    if (!this.editing) return;
    if (!this.selected) return;
    this.commitCellInput(this.selected.row, this.selected.col, this.formulaBarInput.value);
    this.renderGrid();
  }

  // ---- structural edits ----

  private insertRow(): void {
    if (!this.workbook) return;
    const sheet = this.activeSheet();
    if (!sheet) return;
    const at = (this.selected?.row ?? sheet.rows.length - 1) + 1;
    this.workbook = replaceSheet(this.workbook, sheet.id, addRow(sheet, at));
    this.markDirty();
    this.renderGrid();
  }

  private deleteRow(): void {
    if (!this.workbook || !this.selected) return;
    const sheet = this.activeSheet();
    if (!sheet) return;
    this.workbook = replaceSheet(this.workbook, sheet.id, removeRow(sheet, this.selected.row));
    this.selected = { row: Math.max(0, this.selected.row - 1), col: this.selected.col };
    this.markDirty();
    this.renderGrid();
  }

  private insertColumn(): void {
    if (!this.workbook) return;
    const sheet = this.activeSheet();
    if (!sheet) return;
    const at = (this.selected?.col ?? (sheet.rows[0]?.length ?? 1) - 1) + 1;
    this.workbook = replaceSheet(this.workbook, sheet.id, addColumn(sheet, at));
    this.markDirty();
    this.renderGrid();
  }

  private deleteColumn(): void {
    if (!this.workbook || !this.selected) return;
    const sheet = this.activeSheet();
    if (!sheet) return;
    this.workbook = replaceSheet(this.workbook, sheet.id, removeColumn(sheet, this.selected.col));
    this.selected = { row: this.selected.row, col: Math.max(0, this.selected.col - 1) };
    this.markDirty();
    this.renderGrid();
  }

  private insertSheet(): void {
    if (!this.workbook) return;
    const name = window.prompt(t('New sheet name'), t("Sheet{0}", this.workbook.sheets.length + 1));
    if (!name?.trim()) return;
    this.workbook = addSheet(this.workbook, name.trim());
    this.selected = { row: 0, col: 0 };
    this.markDirty();
    this.renderWorkbook();
  }

  // ---- AI handoff ----

  /** Saves first (same precedent as docxEditorView.ts's reviewWithAgent), then hands a plain-language instruction plus a tab-separated preview of the active sheet to the AI Partner chat pane — which already has run_python/analyze_data tools via analysisMcpServer.ts, so no new execution pipeline is needed here. The agent is told explicitly to show the result before writing, keeping "preview before applying" true for this path too. */
  private async reviewWithAgent(): Promise<void> {
    if (!this.file || !this.workbook) return;
    if (this.dirty) await this.save(this.file);
    if (this.dirty) {
      new Notice(t('Save your changes before asking AI to review this spreadsheet.'), 8000);
      return;
    }
    const instructions = window.prompt(t('What should AI review or improve in this spreadsheet?'));
    if (!instructions?.trim()) return;
    const sheet = this.activeSheet();
    const preview = sheet ? sheet.rows.slice(0, 8).map((row) => row.map((cell) => displayTextFor(cell)).join('\t')).join('\n') : '';
    const prompt =
      t("Review the spreadsheet at \"{0}\" (sheet \"{1}\") using the bundled xlsx-read-rich document tool. ", this.savedCopyPath ?? this.file.path, sheet?.name ?? '') +
      `Focus on this request: ${instructions.trim()}

` +
      `First rows of the active sheet, tab-separated, for reference:
${preview}

` +
      t(`Propose specific changes and show the result before writing the file. Write only after I confirm.`);
    await this.openAgentWithPrompt(prompt);
  }

  private async openAgentWithPrompt(prompt: string): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0];
    if (!leaf) {
      const newLeaf = this.app.workspace.getLeftLeaf(false);
      if (!newLeaf) return;
      await newLeaf.setViewState({ type: VIEW_TYPE_MARGINALIA, active: true });
      leaf = newLeaf;
    }
    await this.app.workspace.revealLeaf(leaf);
    await (leaf.view as MarginaliaView).sendText(prompt);
  }

  // ---- save ----

  /** The chat is about to send: unsaved cells go along as text. */
  async prepareForChat(): Promise<ChatDocument | null> {
    const file = this.file;
    if (!file) return null;
    const savedPath = this.savedCopyPath && !this.dirty ? this.savedCopyPath : file.path;
    const doc: ChatDocument = { name: path.basename(savedPath), absolutePath: path.join(this.vaultBasePath(), savedPath) };
    if (this.dirty && this.workbook) doc.unsavedText = sheetsAsText(this.workbook.sheets.map(sheet => ({ name: sheet.name, rows: sheet.rows.map(row => row.map(cell => (cell.formula ? `=${cell.formula}` : displayTextFor(cell)))) })));
    return doc;
  }

  private async save(file: TFile | null = this.file): Promise<void> {
    if (!file || !this.workbook) return;
    // This editor rebuilds workbooks from visible cells, so never replace the source.
    await this.saveAsCopy(file);
  }

  private async saveAsCopy(file: TFile): Promise<void> {
    const dir = path.dirname(file.path);
    const sourceExt = path.extname(file.path);
    const base = path.basename(file.path, sourceExt);
    const suffixLabel = file.extension.toLowerCase() === 'xls' ? 'converted' : 'copy';
    let candidateName = `${base} (${suffixLabel}).xlsx`;
    let suffix = 2;
    const candidatePath = (name: string) => (dir === '.' ? name : `${dir}/${name}`);
    while (this.app.vault.getAbstractFileByPath(candidatePath(candidateName))) {
      candidateName = `${base} (${suffixLabel} ${suffix}).xlsx`;
      suffix += 1;
    }
    const targetVaultPath = candidatePath(candidateName);
    const outcome = await this.writeWorkbookTo(targetVaultPath);
    if (outcome.ok) {
      this.dirty = false;
      this.savedCopyPath = targetVaultPath;
      this.setStatus(t('Saved a simplified copy'));
      new Notice(t("Saved as \"{0}\". The original was not changed.", targetVaultPath), 8000);
    }
  }

  private async writeWorkbookTo(vaultPath: string): Promise<{ ok: boolean }> {
    if (!this.workbook) return { ok: false };
    this.setStatus('Saving…');
    try {
      const vaultBase = this.vaultBasePath();
      const scratchDir = scratchMkdtemp(vaultBase, this.plugin.settings.vaultOnlyTempFiles, 'marginalia-xlsx-save-', os.tmpdir());
      const outputPath = path.join(scratchDir, `${randomUUID()}.xlsx`);
      try {
        await this.runDocTools('xlsx-write-rich', { outputPath, ...workbookToRichWrite(this.workbook) });
        const buffer = await readFile(outputPath);
        const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
        await this.app.vault.adapter.writeBinary(vaultPath, arrayBuffer);
      } finally {
        cleanupVaultTemp(scratchDir);
      }
      this.setStatus(t('Saved'));
      return { ok: true };
    } catch (err) {
      this.setStatus(t("Save failed: {0}", (err as Error).message), true);
      new Notice(t("Marginalia: could not save \"{0}\" — {1}", path.basename(vaultPath), (err as Error).message));
      return { ok: false };
    }
  }

  private async saveAsExternal(): Promise<void> {
    if (!this.file || !this.workbook) return;
    this.setStatus(t('Preparing copy…'));
    try {
      const bytes = await this.generateWorkbookBytes();
      const savedName = await saveEditorBytesAs(
        bytes,
        `${this.file.basename}.xlsx`,
        t('Excel workbook'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.xlsx',
      );
      this.setStatus(savedName ? t("Saved copy as {0}", savedName) : (this.dirty ? t('Unsaved changes') : t('Saved')));
    } catch (err) {
      this.setStatus(t("Save as failed: {0}", (err as Error).message), true);
      new Notice(t("Marginalia could not save the copy: {0}", (err as Error).message), 8000);
    }
  }

  private async generateWorkbookBytes(): Promise<Uint8Array> {
    if (!this.workbook) throw new Error(t('No workbook is open.'));
    const vaultBase = this.vaultBasePath();
    const scratchDir = scratchMkdtemp(vaultBase, this.plugin.settings.vaultOnlyTempFiles, 'marginalia-xlsx-save-', os.tmpdir());
    const outputPath = path.join(scratchDir, `${randomUUID()}.xlsx`);
    try {
      await this.runDocTools('xlsx-write-rich', { outputPath, ...workbookToRichWrite(this.workbook) });
      return new Uint8Array(await readFile(outputPath));
    } finally {
      cleanupVaultTemp(scratchDir);
    }
  }

  private setStatus(text: string, isError = false): void {
    if (!this.statusEl) return;
    this.statusEl.setText(t(text));
    this.statusEl.toggleClass('marginalia-spreadsheet-status-error', isError);
  }

  private updateFileLocation(file: TFile | null = this.file): void {
    if (!this.locationEl || !file) return;
    const absolutePath = this.absolutePathFor(file);
    this.locationEl.setText(t("Saved in {0}", path.dirname(absolutePath)));
    this.locationEl.setAttr('title', t(absolutePath));
  }

  private absolutePathFor(file: TFile): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The spreadsheet editor requires the desktop app (local filesystem vault).'));
    return adapter.getFullPath(file.path);
  }

  private vaultBasePath(): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The spreadsheet editor requires the desktop app (local filesystem vault).'));
    return adapter.getBasePath();
  }

  private runDocTools<T = Record<string, unknown>>(subcommand: string, args: Record<string, unknown>): Promise<T> {
    return runDocToolsForPlugin<T>(this.plugin, subcommand, args);
  }

  startEditing(): void {
    this.editing = true;
    this.previewBarEl?.hide();
    this.toolbarEl?.show();
    this.formulaBarInput.disabled = false;
    this.renderGrid();
    this.formulaBarInput.focus();
  }
}
