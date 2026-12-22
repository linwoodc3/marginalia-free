import { FuzzySuggestModal, Modal, Notice, type App, type TFile } from 'obsidian';
import type { DocumentVisual } from '../services/documentVisual';

import { t } from '../i18n/t';
/** A request stays tied to one editor; chat replies cannot choose a document to modify. */
const pending = new Map<string, (visual: DocumentVisual) => Promise<void>>();
export function registerDocumentVisual(id: string, preview: (visual: DocumentVisual) => Promise<void>): () => void {
  pending.set(id, preview);
  return () => { pending.delete(id); };
}
export async function previewDocumentVisual(visual: DocumentVisual): Promise<void> {
  const preview = pending.get(visual.requestId);
  if (!preview) { new Notice(t('This design request is no longer open. Start a new design from the Word draft.')); return; }
  try { await preview(visual); } catch (error) { new Notice(t("Could not preview this design: {0}", (error as Error).message), 8000); }
}

const VISUAL_FILE = /\.(png|jpe?g|html?|svg|csv|tsv)$/i;

class VaultVisualPicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private choose: (file: TFile) => Promise<void>) { super(app); this.setPlaceholder(t('Find an image, HTML/SVG visual, or CSV/TSV table in this vault')); }
  getItems(): TFile[] { return this.app.vault.getFiles().filter(file => VISUAL_FILE.test(file.name)); }
  getItemText(file: TFile): string { return file.path; }
  onChooseItem(file: TFile): void { void this.choose(file); }
}

export class DocumentVisualRequestModal extends Modal {
  constructor(app: App, private submit: (brief: string) => Promise<void>, private existing: (file: File) => Promise<void>, private existingVault: (file: TFile) => Promise<void>) { super(app); }
  onOpen(): void {
    this.titleEl.setText(t('Design for this document'));
    const modeLabel = this.contentEl.createEl('label', { text: t('Start with') });
    const mode = modeLabel.createEl('select', { attr: { 'aria-label': t('Start with') } });
    for (const [value, text] of [['design', t('Design a chart, table or graphic')], ['ideas', t('Suggest visuals and data for this draft')], ['existing', t('Insert an existing chart, image or table')]]) {
      const option = mode.createEl('option', { text }); option.value = value;
    }
    const label = this.contentEl.createEl('label', { text: t('What would you like to show?') });
    const brief = label.createEl('textarea', { cls: 'marginalia-visual-full-width', attr: { rows: '6', placeholder: t('Describe a chart, table or graphic. Include the data, sources and style you want.') } });
    const fileLabel = this.contentEl.createEl('label', { text: t('Choose an image, HTML/SVG visual, or CSV/TSV table') });
    const file = fileLabel.createEl('input', { attr: { type: 'file', accept: 'image/png,image/jpeg,.html,.htm,.svg,.csv,.tsv' } });
    const vaultRow = this.contentEl.createDiv();
    const vaultButton = vaultRow.createEl('button', { text: t('Choose from this vault…'), type: 'button' });
    vaultButton.onclick = () => new VaultVisualPicker(this.app, async selected => {
      start.disabled = true;
      try { await this.existingVault(selected); this.close(); }
      catch (error) { status.setText(t((error as Error).message)); start.disabled = false; }
    }).open();
    fileLabel.hide(); vaultRow.hide();
    this.contentEl.createEl('p', { text: t('Work on the design with Marginalia and preview it. Then choose where it goes, or replace an existing figure.') });
    const status = this.contentEl.createEl('p', { attr: { role: 'status' } });
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container' });
    actions.createEl('button', { text: t('Cancel') }).onclick = () => this.close();
    const start = actions.createEl('button', { text: t('Design with Marginalia'), cls: 'mod-cta' });
    mode.onchange = () => {
      label.toggle(mode.value !== 'existing'); fileLabel.toggle(mode.value === 'existing'); vaultRow.toggle(mode.value === 'existing');
      start.setText(mode.value === 'existing' ? t('Preview file') : mode.value === 'ideas' ? t('Suggest visuals') : t('Design with Marginalia'));
    };
    start.onclick = async () => {
      if (mode.value === 'existing') {
        const image = file.files?.[0];
        if (!image) { status.setText(t('Choose a file first.')); return; }
        start.disabled = true;
        try { await this.existing(image); this.close(); } catch (error) { status.setText(t((error as Error).message)); start.disabled = false; }
        return;
      }
      if (mode.value === 'design' && !brief.value.trim()) { status.setText(t('Describe the visual first.')); brief.focus(); return; }
      start.disabled = true;
      try { await this.submit(mode.value === 'ideas' ? t("Read this draft and suggest which charts, tables or graphics would help the reader most, what data and sources each needs, and a complementary image if useful. Explain where each belongs. Ask me which to make before creating it. {0}", brief.value.trim()) : brief.value.trim()); this.close(); }
      catch (error) { status.setText(t((error as Error).message)); start.disabled = false; }
    };
    brief.focus();
  }
  onClose(): void { this.contentEl.empty(); }
}

/** One place a visual can go: after a block, or in place of an existing figure or table. */
export interface VisualPlacement { label: string; }

export class DocumentVisualPreviewModal extends Modal {
  constructor(
    app: App,
    private visual: DocumentVisual,
    private imageUrl: string | null,
    private insert: (placementIndex: number) => Promise<void>,
    private refine: (text: string) => Promise<void>,
    private placements: VisualPlacement[] = [],
    private defaultPlacement = 0,
  ) { super(app); }
  onOpen(): void {
    this.titleEl.setText(t(this.visual.title));
    this.modalEl.classList.add('marginalia-visual-preview-modal');
    const preview = this.contentEl.createDiv({ cls: 'marginalia-visual-preview' });
    if ((this.visual.kind === 'image' || this.visual.kind === 'html') && this.imageUrl) {
      preview.createEl('img', { attr: { src: this.imageUrl, alt: this.visual.title } });
    } else if (this.visual.kind === 'table') {
      const table = preview.createEl('table');
      const header = table.createEl('thead').createEl('tr');
      for (const column of this.visual.columns) header.createEl('th', { text: t(column) });
      const body = table.createEl('tbody');
      for (const row of this.visual.rows) { const tr = body.createEl('tr'); for (const cell of row) tr.createEl('td', { text: t(cell) }); }
    }
    if (this.visual.caption) preview.createEl('p', { text: t(this.visual.caption) });
    // Where it goes: after any paragraph, or in place of an existing figure or
    // table. Replacing swaps the visual and its caption in one undoable step.
    let where: HTMLSelectElement | null = null;
    if (this.placements.length > 1) {
      const whereLabel = this.contentEl.createEl('label', { cls: 'marginalia-visual-placement', text: t('Place it') });
      where = whereLabel.createEl('select', { attr: { 'aria-label': t('Place it') } });
      this.placements.forEach((placement, index) => {
        const option = where!.createEl('option', { text: t(placement.label) });
        option.value = String(index);
      });
      where.value = String(Math.min(Math.max(this.defaultPlacement, 0), this.placements.length - 1));
    }
    const label = this.contentEl.createEl('label', { text: t('Changes to the design') });
    const changes = label.createEl('textarea', { cls: 'marginalia-visual-full-width', attr: { rows: '2', placeholder: t('Describe what to change before inserting.') } });
    const status = this.contentEl.createEl('p', { attr: { role: 'status' } });
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container' });
    actions.createEl('button', { text: t('Close') }).onclick = () => this.close();
    const refine = actions.createEl('button', { text: t('Refine with Marginalia') });
    const insert = actions.createEl('button', { text: t('Insert into draft'), cls: 'mod-cta' });
    const syncInsertLabel = () => insert.setText(where && /^Replace /.test(this.placements[Number(where.value)]?.label ?? '') ? t('Replace in draft') : t('Insert into draft'));
    syncInsertLabel();
    if (where) where.onchange = syncInsertLabel;
    const run = async (fn: () => Promise<void>) => {
      insert.disabled = refine.disabled = true;
      try { await fn(); this.close(); } catch (error) { status.setText(t((error as Error).message)); insert.disabled = refine.disabled = false; }
    };
    refine.onclick = () => {
      if (!changes.value.trim()) { status.setText(t('Describe the changes first.')); changes.focus(); return; }
      void run(() => this.refine(changes.value.trim()));
    };
    insert.onclick = () => void run(() => this.insert(where ? Number(where.value) : this.defaultPlacement));
  }
  onClose(): void { this.contentEl.empty(); }
}
