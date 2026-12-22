import { FileView, FileSystemAdapter, Notice, TFile, WorkspaceLeaf, setIcon } from 'obsidian';
import { renderSaveBackButton } from './services/outsideCopies';
import { readFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import os from 'os';
import path from 'path';
import { shell } from 'electron';
import { slidesAsText, type ChatDocument } from './services/chatDocumentContext';
import type MarginaliaPlugin from './main';
import { VIEW_TYPE_MARGINALIA, type MarginaliaView } from './view';
import { cleanupVaultTemp, scratchMkdtemp } from './agent/vaultTemp';
import { runDocToolsForPlugin } from './services/docxToolsRunner';
import { saveEditorBytesAs } from './services/editorSaveAs';
import { saveEditorRecoveryDraft } from './services/editorRecoveryDraft';

import { renderDocumentReview, cachedDocumentSuggestions, type DocumentSuggestion, type DocumentComment, type DocumentChange } from './services/documentReview';

import { t } from './i18n/t';
import { addHeaderExpandToggle, type ExpandToggle } from './ui/expandPane';
export const VIEW_TYPE_MARGINALIA_PRESENTATION = 'marginalia-presentation-editor';

interface EditableSlide { title: string; bullets: string[]; notes: string }

export class PresentationEditorView extends FileView {
  private plugin: MarginaliaPlugin;
  private slides: EditableSlide[] = [];
  private dirty = false;
  private baselineSlides: EditableSlide[] = [];
  private reviewEl!: HTMLElement;
  private reviewSuggestions: DocumentSuggestion[] = [];
  private reviewComments: DocumentComment[] = [];
  private reviewWarnings: string[] = [];
  private editing = false;
  private loadVersion = 0;
  private savedCopyPath: string | null = null;
  private previewBarEl!: HTMLElement;
  private toolbarEl!: HTMLElement;
  private expandToggle: ExpandToggle | null = null;
  private slidesEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private locationEl!: HTMLElement;

  /** Working copies of files outside the vault: Save back to original. */
  private saveBackControl?: { refresh: () => Promise<void> };
  constructor(leaf: WorkspaceLeaf, plugin: MarginaliaPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string { return VIEW_TYPE_MARGINALIA_PRESENTATION; }
  getDisplayText(): string { return this.file?.basename ?? t('Presentation'); }
  getIcon(): string { return 'presentation'; }

  protected async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass('marginalia-presentation-editor-root');
    // Expand lifts this tab over the chat until "Return to chat", like a preview.
    this.expandToggle?.dispose();
    this.expandToggle = addHeaderExpandToggle(this.containerEl, 'presentation');
    this.previewBarEl = root.createDiv({ cls: 'marginalia-docx-preview-bar' });
    this.previewBarEl.createSpan({ text: t('Quick preview') });
    const edit = this.previewBarEl.createEl('button', { text: t('Edit in Marginalia'), cls: 'mod-cta' });
    edit.onclick = () => this.startEditing();
    this.previewBarEl.createEl('button', { text: t('Review with AI') }).onclick = () => void this.reviewWithAgent();
    this.reviewEl = root.createDiv({ cls: 'marginalia-document-review-host' });
    this.renderReviewPanel();
    this.toolbarEl = root.createDiv({ cls: 'marginalia-presentation-toolbar' });
    this.toolbarEl.hide();
    const add = this.toolbarEl.createEl('button');
    setIcon(add, 'plus');
    add.createSpan({ text: t('Add slide') });
    add.onclick = () => {
      this.slides.push({ title: '', bullets: [''], notes: '' });
      this.dirty = true;
      this.renderSlides();
      this.setStatus(t('Unsaved changes'));
    };
    const save = this.toolbarEl.createEl('button', { cls: 'mod-cta' });
    setIcon(save, 'save');
    save.createSpan({ text: t('Save') });
    save.onclick = () => void this.save();
    const saveAs = this.toolbarEl.createEl('button');
    setIcon(saveAs, 'save-all');
    saveAs.createSpan({ text: t('Save as…') });
    saveAs.setAttr('title', t('Save a copy in another location'));
    saveAs.onclick = () => void this.saveAsExternal();
    const review = this.toolbarEl.createEl('button');
    setIcon(review, 'scan-text');
    review.createSpan({ text: t('Review with AI') });
    review.onclick = () => void this.reviewWithAgent();
    this.slidesEl = root.createDiv({ cls: 'marginalia-presentation-slides' });
    const status = root.createDiv({ cls: 'marginalia-presentation-status-row' });
    this.statusEl = status.createSpan();
    this.locationEl = status.createSpan({ cls: 'marginalia-presentation-location' });
    const reveal = status.createEl('button', { text: t('Reveal in folder') });
    reveal.onclick = () => { const target = this.currentAbsolutePath(); if (target) shell.showItemInFolder(target); };
    this.saveBackControl = renderSaveBackButton(status, { app: this.app, file: () => this.file, save: () => this.save(), dirty: () => this.dirty, savedVaultPath: () => this.savedCopyPath, profile: () => this.plugin.settings.agentPermissionProfile, lossSummary: t('This editor keeps slide titles, bullet text, and speaker notes. Replacing the original will remove other layouts, images, charts, animations, and formatting.'), cls: '' });
    const copy = status.createEl('button');
    setIcon(copy, 'copy');
    copy.setAttr('aria-label', t('Copy full path'));
    copy.setAttr('title', t('Copy full path'));
    copy.onclick = () => {
      const target = this.currentAbsolutePath();
      if (!target) return;
      void navigator.clipboard.writeText(target);
      new Notice(t('Copied file path.'));
    };
  }

  async onLoadFile(file: TFile): Promise<void> {
    void this.saveBackControl?.refresh();
    const version = ++this.loadVersion;
    this.toolbarEl?.hide();this.previewBarEl?.show();
    this.dirty = false;
    this.editing = false;
    this.baselineSlides = [];
    this.reviewComments = [];this.reviewWarnings = [];this.reviewSuggestions = [];
    this.slides = [];
    this.renderReviewPanel();
    this.savedCopyPath = null;
    this.setStatus('Loading...');
    try {
      const result = await runDocToolsForPlugin<{ slides: { text: string; notes?: string; comments?: DocumentComment[] }[]; warnings?: string[] }>(
        this.plugin,
        'pptx-read',
        { inputPath: this.absolutePathFor(file) },
      );
      if (version !== this.loadVersion) return;
      this.slides = result.slides.map((slide) => {
        const lines = slide.text.split('\n').filter(Boolean);
        return { title: lines.shift() ?? '', bullets: lines, notes: slide.notes ?? '' };
      });
      this.baselineSlides = this.slides.map(s => ({ ...s, bullets: [...s.bullets] }));
      this.reviewComments = result.slides.flatMap(s => s.comments ?? []);
      this.reviewWarnings = result.warnings ?? [];
      this.reviewSuggestions = cachedDocumentSuggestions(this.absolutePathFor(file));
      this.renderReviewPanel();
      this.renderSlides();
      this.updateLocation(file);
      this.setStatus(t('Quick preview. Editing saves a simplified copy; the original presentation stays unchanged.'));
    } catch (err) {
      if (version !== this.loadVersion) return;
      this.slides = [];
      this.slidesEl.empty();
      this.slidesEl.createEl('p', { text: t("Could not open this presentation: {0}", (err as Error).message) });
      this.setStatus(t('Failed to load'));
    }
  }

  async onUnloadFile(file: TFile): Promise<void> { if (this.dirty) await this.saveOnClose(file); }
  protected async onClose(): Promise<void> { this.expandToggle?.dispose(); this.expandToggle?.button.remove(); this.expandToggle = null; if (this.dirty && this.file) await this.saveOnClose(this.file); }

  private async saveOnClose(file: TFile): Promise<void> {
    await this.save(file);
    if (this.dirty) await saveEditorRecoveryDraft(file.name, 'json', JSON.stringify(this.slides, null, 2));
  }

  private renderSlides(): void {
    if (!this.slidesEl) return;
    this.slidesEl.empty();
    this.renderReviewPanel();
    this.slides.forEach((slide, index) => {
      const card = this.slidesEl.createDiv({ cls: 'marginalia-presentation-slide-editor' });
      card.createDiv({ cls: 'marginalia-presentation-slide-index', text: t("Slide {0}", index + 1) });
      const title = card.createEl('input', { attr: { type: 'text', placeholder: t('Slide title'), 'aria-label': t("Slide {0} title", index + 1) } });
      title.value = slide.title;
      title.readOnly = !this.editing;
      const bullets = card.createEl('textarea', { attr: { placeholder: t('One bullet per line'), 'aria-label': t("Slide {0} bullets", index + 1) } });
      bullets.value = slide.bullets.join('\n');
      bullets.readOnly = !this.editing;
      const notes = card.createEl('textarea', { attr: { placeholder: t('Speaker notes'), 'aria-label': t("Slide {0} notes", index + 1) } });
      notes.value = slide.notes;
      notes.readOnly = !this.editing;
      const remove = card.createEl('button');
      setIcon(remove, 'trash-2');
      remove.setAttr('aria-label', t("Delete slide {0}", index + 1));
      remove.toggleClass('is-hidden', !this.editing || this.slides.length <= 1);
      remove.onclick = () => { this.slides.splice(index, 1); this.dirty = true; this.renderSlides(); };
      const update = () => {
        slide.title = title.value;
        slide.bullets = bullets.value.split('\n').map((line) => line.trim()).filter(Boolean);
        slide.notes = notes.value;
        this.dirty = true;
        this.setStatus(t('Unsaved changes'));
        this.renderReviewPanel();
      };
      title.oninput = update;
      bullets.oninput = update;
      notes.oninput = update;
    });
  }

  setReviewSuggestions(suggestions: DocumentSuggestion[]): void { this.reviewSuggestions = suggestions;this.renderReviewPanel(); }
  private renderReviewPanel(): void {
    if (!this.reviewEl) return;
    const changes: DocumentChange[] = [];
    const baseline = this.baselineSlides ?? [];
    for (let index = 0; index < Math.max(baseline.length, this.slides.length); index++) {
      const before = baseline[index], after = this.slides[index];
      const original = before ? [before.title, ...before.bullets, t('Speaker notes: ') + before.notes].join('\n') : '';
      const edited = after ? [after.title, ...after.bullets, t('Speaker notes: ') + after.notes].join('\n') : '';
      if (original === edited) continue;
      if (before) changes.push({ id: `before-${index}`, type: 'del', author: t('Marginalia session'), date: '', text: original, location: t("Slide {0} · Before", index + 1) });
      if (after) changes.push({ id: `after-${index}`, type: 'ins', author: t('Marginalia session'), date: '', text: edited, location: t("Slide {0} · After", index + 1) });
    }
    renderDocumentReview(this.reviewEl, { changes, comments: this.reviewComments ?? [], suggestions: this.reviewSuggestions ?? [], warnings: this.reviewWarnings ?? [], note: t('Slide edits below compare this session with the opened deck. These are Marginalia comparisons, not Word-style tracked changes. AI suggestions can be applied manually in the slide editor; saving creates a simplified copy.') });
  }

  /** The chat is about to send: unsaved slides go along as text (saving here would write a new copy). */
  async prepareForChat(): Promise<ChatDocument | null> {
    const file = this.file;
    if (!file) return null;
    const savedCopy = this.savedCopyPath && !this.dirty ? this.app.vault.getAbstractFileByPath(this.savedCopyPath) : null;
    const target = savedCopy instanceof TFile ? savedCopy : file;
    const doc: ChatDocument = { name: target.name, absolutePath: this.absolutePathFor(target) };
    if (this.dirty) doc.unsavedText = slidesAsText(this.slides);
    return doc;
  }

  private async save(file: TFile | null = this.file): Promise<void> {
    if (!file || this.slides.length === 0) return;
    this.setStatus('Saving...');
    const vaultBase = this.vaultBasePath();
    const scratch = scratchMkdtemp(vaultBase, this.plugin.settings.vaultOnlyTempFiles, 'marginalia-pptx-save-', os.tmpdir());
    const outputPath = path.join(scratch, `${randomUUID()}.pptx`);
    try {
      await runDocToolsForPlugin(this.plugin, 'pptx-write', { outputPath, slides: this.slides });
      const buffer = await readFile(outputPath);
      const bytes = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
      const targetVaultPath = this.savedCopyPath ?? this.uniqueEditedCopyPath(file);
      await this.app.vault.adapter.writeBinary(targetVaultPath, bytes);
      this.savedCopyPath = targetVaultPath;
      this.dirty = false;
      this.updateLocationPath(targetVaultPath);
      this.setStatus(t('Saved copy'));
      new Notice(t("Saved as \"{0}\". The original presentation was not changed.", targetVaultPath), 8000);
    } catch (err) {
      this.setStatus(t("Save failed: {0}", (err as Error).message));
      new Notice(t("Marginalia could not save this presentation: {0}", (err as Error).message), 8000);
    } finally {
      cleanupVaultTemp(scratch);
    }
  }

  private async saveAsExternal(): Promise<void> {
    if (!this.file || this.slides.length === 0) return;
    this.setStatus(t('Preparing copy...'));
    try {
      const bytes = await this.generatePresentationBytes(this.file);
      const savedName = await saveEditorBytesAs(
        bytes,
        `${this.file.basename}.pptx`,
        t('PowerPoint presentation'),
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        '.pptx',
      );
      this.setStatus(savedName ? t("Saved copy as {0}", savedName) : (this.dirty ? t('Unsaved changes') : t('Saved copy')));
    } catch (err) {
      this.setStatus(t("Save as failed: {0}", (err as Error).message));
      new Notice(t("Marginalia could not save the copy: {0}", (err as Error).message), 8000);
    }
  }

  private async generatePresentationBytes(file: TFile): Promise<Uint8Array> {
    const vaultBase = this.vaultBasePath();
    const scratch = scratchMkdtemp(vaultBase, this.plugin.settings.vaultOnlyTempFiles, 'marginalia-pptx-save-', os.tmpdir());
    const outputPath = path.join(scratch, `${randomUUID()}.pptx`);
    try {
      await runDocToolsForPlugin(this.plugin, 'pptx-write', { outputPath, slides: this.slides });
      return new Uint8Array(await readFile(outputPath));
    } finally {
      cleanupVaultTemp(scratch);
    }
  }

  startEditing(): void {
    this.editing = true;
    this.previewBarEl?.hide();
    this.toolbarEl?.show();
    this.renderSlides();
    this.slidesEl.querySelector<HTMLInputElement>('input')?.focus();
  }

  private async reviewWithAgent(): Promise<void> {
    if (!this.file) return;
    if (this.dirty) await this.save(this.file);
    if (this.dirty) return;
    const reviewPath = this.savedCopyPath ?? this.file.path;
    const prompt = t("Review the PowerPoint presentation at \"{0}\" using the bundled pptx-read document tool. ", reviewPath) +
      t('Propose specific slide-by-slide improvements. Return a fenced marginalia-edits JSON block with documentPath and suggestions. Each suggestion needs id, category (include the slide number), reason, original (an exact quote), and replacement. Do not edit the presentation. Suggestions appear beside the deck for manual review; do not claim native Word-style revision tracking.');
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

  private setStatus(text: string): void { this.statusEl?.setText(t(text)); }
  private updateLocation(file: TFile): void {
    const absolute = this.absolutePathFor(file);
    this.locationEl?.setText(t("Saved in {0}", path.dirname(absolute)));
    this.locationEl?.setAttr('title', t(absolute));
  }
  private updateLocationPath(vaultPath: string): void {
    const absolute = this.absolutePathForVaultPath(vaultPath);
    this.locationEl?.setText(t("Saved in {0}", path.dirname(absolute)));
    this.locationEl?.setAttr('title', t(absolute));
  }
  private uniqueEditedCopyPath(file: TFile): string {
    const dir = path.posix.dirname(file.path);
    const candidatePath = (name: string) => dir === '.' ? name : `${dir}/${name}`;
    let name = `${file.basename} (edited).pptx`;
    let suffix = 2;
    while (this.app.vault.getAbstractFileByPath(candidatePath(name))) {
      name = `${file.basename} (edited ${suffix}).pptx`;
      suffix += 1;
    }
    return candidatePath(name);
  }
  private currentAbsolutePath(): string | null {
    if (this.savedCopyPath) return this.absolutePathForVaultPath(this.savedCopyPath);
    return this.file ? this.absolutePathFor(this.file) : null;
  }
  private absolutePathForVaultPath(vaultPath: string): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The presentation editor requires the desktop app.'));
    return adapter.getFullPath(vaultPath);
  }
  private absolutePathFor(file: TFile): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The presentation editor requires the desktop app.'));
    return adapter.getFullPath(file.path);
  }
  private vaultBasePath(): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The presentation editor requires the desktop app.'));
    return adapter.getBasePath();
  }
}
