import { FileView, WorkspaceLeaf, TFile, Notice, setIcon, FileSystemAdapter, Modal } from 'obsidian';
import { renderSaveBackButton } from './services/outsideCopies';
import { readFile, realpath } from 'fs/promises';
import { createHash, randomUUID } from 'crypto';
import path from 'path';
import type { ChatDocument } from './services/chatDocumentContext';
import os from 'os';
import { shell } from 'electron';
import type MarginaliaPlugin from './main';
import type { DocxReviewPreset } from './types';
import { VIEW_TYPE_MARGINALIA, type MarginaliaView } from './view';
import { scratchMkdtemp, cleanupVaultTemp } from './agent/vaultTemp';
import { resolveSkillAccess, skillSourcesFor, type SkillInfo } from './services/skillRegistry';
import { discoverAgentCapabilitiesForSettings } from './services/connectors';
import { runDocToolsForPlugin } from './services/docxToolsRunner';
import { saveEditorBytesAs } from './services/editorSaveAs';
import { saveEditorRecoveryDraft } from './services/editorRecoveryDraft';
import { readWordDraft, rememberWordDraft } from './services/wordDraftStore';
import { cacheDocumentSuggestions, showDocumentSuggestions, type DocumentSuggestion } from './services/documentReview';
import { announceCopy, fixingCopyFor, requestPassageFix } from './services/passageFix';
import { diffText } from './services/textDiff';
import { htmlVisualPng } from './services/htmlVisualExport';
import { documentVisualPrompt, tableVisualFromDelimited, type DocumentVisual } from './services/documentVisual';
import { DocumentVisualRequestModal, DocumentVisualPreviewModal, registerDocumentVisual } from './ui/documentVisualModal';
import { captionAfter, visualPlacements } from './services/visualPlacement';
import {
  REV_SELECTOR, alignParagraphs, findVisible, insertTracked, leafBlocks, makeRevision, markDeleted, newGroupId,
  overlaySourceRevisions, resolveGroup, revisionsInGroup, textSlices, textUnits, visibleText, wrapSlice,
  type RevisionMeta, type SourceParagraph,
} from './services/wordTracking';

import { t } from './i18n/t';
import { addHeaderExpandToggle, type ExpandToggle } from './ui/expandPane';
export const VIEW_TYPE_MARGINALIA_DOCX = 'marginalia-docx-editor';

interface RichRun {
  text?: string;
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  font?: string;
  sizePt?: number;
  color?: string;
  imageBase64?: string;
  imageFormat?: 'png' | 'jpg' | 'gif' | 'bmp';
  imageWidthPx?: number;
  imageHeightPx?: number;
  revision?: { type: 'ins' | 'del'; author: string; date: string };
  link?: string;
}

interface RichBlock {
  type: string;
  align?: string;
  lineSpacing?: number;
  runs: RichRun[];
  tableRows?: string[][];
  tableCellRuns?: RichRun[][][];
  commentIds?: number[];
}

interface WordComment {
  author: string;
  date: string;
  text: string;
  /** Set for notes from an AI review: the finding's category and rule. */
  category?: string;
  rule?: string;
}

interface ReviewMarkup {
  comments: { id: string; author: string; date: string; text: string; location: string }[];
  paragraphs?: SourceParagraph[];
  trackRevisions?: boolean;
}

/** A tracked formatting change already in the file (Word's "Formatted" balloon). */
interface FormatChange { author: string; date: string; text: string; kind: string; key: string }
const DOC_PART = 'word/document.xml';
const BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, td, th, div.marginalia-docx-textbox';
const paraKey = (part: string | undefined, index: number | string) => `${part || DOC_PART}|${index}`;

interface CharStyle { bold?: boolean; italics?: boolean; underline?: boolean; font?: string; sizePt?: number; color?: string }
interface TrackedEdit { type: 'del' | 'ins'; start: number; end?: number; text?: string; author?: string }
interface EditorState {
  html: string;
  caret: number;
  decisions: [string, boolean][];
  comments: [string, WordComment][];
  deletedComments: string[];
  replacedBlocks: { kind: 'table' | 'paragraph'; indexes: number[] }[];
  draftComment: string | null;
}

const AI_AUTHOR = 'Marginalia AI';
const elementOf = (node: Node): Element | null => (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement);

/**
 * A plain, familiar word-processor surface for .docx files opened straight
 * from the vault — Obsidian has no native editor for that extension, so
 * without this a click on one either does nothing or hands off to the OS.
 * Deliberately NOT a full Word clone: bold/italic/underline, font family,
 * size, color, bullet/numbered lists, line spacing, inline images, tables,
 * and a bordered "text box" paragraph cover what a "simple word doc app"
 * needs, saved back to a real .docx via doc-tools.cjs (see docTools.ts:
 * docx-to-html on load, docx-write-rich on save) — the same bundled,
 * dependency-free Node script the agent already uses, kept out of the
 * always-loaded browser bundle on purpose (see esbuild.config.mjs's
 * comment on why mammoth/docx/xlsx live there and not in main.js).
 *
 * Known, deliberate simplifications, not bugs:
 * - "Text box" is a bordered/shaded paragraph in normal document flow, not
 *   an independently positioned floating shape — real OOXML text boxes are
 *   a materially bigger feature (drag/resize/placement UI on this side,
 *   floating-shape XML on the write side).
 * - Numbered lists write a literal "1. "/"2. " text prefix rather than a
 *   real OOXML numbering definition (same convention docx-write's own
 *   markdown path already uses) — renumbering across an edit is this
 *   view's job, not Word's.
 * - A saved text box loses its border/shading if the file is later reopened
 *   and edited again — mammoth's HTML (the load path) drops direct
 *   paragraph borders/shading, same as it already drops it for content
 *   from any other source. Verified via doc-tools.cjs directly (docx-write-
 *   rich → docx-to-html round trip on a real .docx): bullet lists, a table,
 *   and an inline image all come back as real <ul>/<table>/<img
 *   src="data:...">, so this view's own load path renders them as live,
 *   re-editable content rather than flattened text — NOT separately
 *   verified against a running Obsidian instance, since that requires a
 *   real desktop session this environment doesn't have.
 *
 * Review works the way it does in Word: a Track Changes toggle records
 * typing and deleting as inline insertions/deletions (wordTracking.ts), and
 * the Comments and changes pane lists them with the document's comments so
 * each can be accepted or rejected. AI review suggestions arrive as tracked
 * changes by "Marginalia AI", with their reason and rule on the card.
 *
 * Saving an existing Word file never rebuilds it: the page's edits are sent
 * as a patch (docxPatch.ts) that changes only the edited runs, so footnotes,
 * citations, styles, headers and other reviewers' changes stay as they were.
 * Only a new draft made here (word-drafts store) is written by docx-write-rich,
 * which is also why lists, tables, images and text boxes are offered for
 * drafts only.
 */
export class MarginaliaDocxEditorView extends FileView {
  private plugin: MarginaliaPlugin;
  private editorEl!: HTMLDivElement;
  private statusEl!: HTMLSpanElement;
  private locationEl!: HTMLSpanElement;
  private revealBtn!: HTMLButtonElement;
  private copyPathBtn!: HTMLButtonElement;
  private boldBtn!: HTMLButtonElement;
  private italicBtn!: HTMLButtonElement;
  private underlineBtn!: HTMLButtonElement;
  private fontSelect!: HTMLSelectElement;
  private sizeSelect!: HTMLSelectElement;
  private colorInput!: HTMLInputElement;
  private lineSpacingSelect!: HTMLSelectElement;
  private imageFileInputEl!: HTMLInputElement;
  private toolbarEl!: HTMLElement;
  private expandToggle: ExpandToggle | null = null;
  private previewBarEl!: HTMLElement;
  private dirty = false;
  private loading = false;
  private loadVersion = 0;
  private loaded: Promise<void> = Promise.resolve();
  private workspaceEl!: HTMLElement;
  private paneEl!: HTMLElement;
  private previewNoteEl!: HTMLSpanElement;
  private trackBtn!: HTMLButtonElement;
  private paneBtn!: HTMLButtonElement;
  private trackChanges = false;
  private paneOpen = false;
  private comments = new Map<string, WordComment>();
  private draftComment: string | null = null;
  private isDraft = false;
  private saving = false;
  private sourceHash = '';
  /** Accept (true) / reject (false) decisions on revisions already in the file, by w:id. */
  private decisions = new Map<string, boolean>();
  /** Revision w:id -> the paragraph (part|index) it lives in. */
  private widPara = new Map<string, string>();
  private formatChanges = new Map<string, FormatChange>();
  /** Every document paragraph shown on the page, so none can silently vanish on save. */
  private loadedParas = new Set<string>();
  private deletedComments = new Set<string>();
  private replacedBlocks: { kind: 'table' | 'paragraph'; indexes: number[] }[] = [];
  private originalStyles = new Map<string, CharStyle[]>();
  private draftOnlyControls: HTMLElement[] = [];
  private undoStack: EditorState[] = [];
  private redoStack: EditorState[] = [];
  private lastSnapshot = { at: 0, kind: '' };
  private paneRefresh = 0;
  private lastDocumentInteraction = 0;
  private lastVisualAnchor: HTMLElement | null = null;

  /** Working copies of files outside the vault: Save back to original. */
  private saveBackControl?: { refresh: () => Promise<void> };
  constructor(leaf: WorkspaceLeaf, plugin: MarginaliaPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_MARGINALIA_DOCX;
  }

  getDisplayText(): string {
    return this.file?.basename ?? t('Word document');
  }

  getIcon(): string {
    return 'file-text';
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.loaded = this.loadDocument(file);
    await this.loaded;
    void this.saveBackControl?.refresh();
  }

  private async loadDocument(file: TFile, keepTracking = false): Promise<void> {
    const version = ++this.loadVersion;
    const tracking = this.trackChanges;
    this.dirty = false;
    this.loading = true;
    this.comments = new Map();
    this.draftComment = null;
    this.decisions = new Map();
    this.widPara = new Map();
    this.deletedComments = new Set();
    this.replacedBlocks = [];
    this.originalStyles = new Map();
    this.formatChanges = new Map();
    this.loadedParas = new Set();
    this.undoStack = [];
    this.redoStack = [];
    this.setStatus('Loading…');
    try {
      const absolutePath = this.absolutePathFor(file);
      // A file this editor saved reopens exactly as it was on the page;
      // anything else (or the same file changed in Word) goes through mammoth.
      const bytes = await readFile(absolutePath);
      this.sourceHash = createHash('sha256').update(bytes).digest('hex');
      const stored = await readWordDraft(this.vaultBasePath(), bytes).catch(() => null);
      this.isDraft = !!stored;
      const result = stored
        ? { html: stored.html, warnings: [] as string[] }
        : await this.runDocTools<{ html: string; warnings: string[] }>('docx-to-html', { inputPath: absolutePath, preserveEmptyParagraphs: true });
      const markup = await this.runDocTools<ReviewMarkup>('docx-review-markup', { inputPath: absolutePath })
        .catch((): ReviewMarkup => ({ comments: [] }));
      if (version !== this.loadVersion) return;
      this.editorEl.empty();
      this.populateEditor(result.html);
      this.loadReviewMarkup(markup, !!stored);
      if (keepTracking) this.setTrackChanges(tracking);
      this.updateFileLocation(file);
      const items = this.reviewCounts();
      if (!keepTracking) this.paneOpen = items.changes + items.comments > 0;
      this.renderPane();
      this.setStatus(result.warnings.length > 0 ? t("Loaded — {0} formatting note(s) dropped", result.warnings.length) : t('Loaded'));
    } catch (err) {
      if (version !== this.loadVersion) return;
      this.editorEl.empty();
      this.editorEl.createEl('p', { text: t("Could not open this file as a Word document: {0}", (err as Error).message) });
      this.setStatus(t('Failed to load'), true);
    } finally {
      if (version === this.loadVersion) this.loading = false;
    }
  }

  /**
   * Ties each page paragraph to its Word paragraph so Save can patch it in
   * place, and records what it looked like. A paragraph that could not be
   * matched is shown but locked, so no edit is ever silently dropped.
   */
  private tagExistingParagraphs(aligned: Map<number, HTMLElement>, part: string): void {
    for (const [index, block] of aligned) {
      block.dataset.para = String(index);
      if (part !== DOC_PART) block.dataset.part = part;
      else this.loadedParas.add(String(index));
      block.dataset.orig = visibleText(block);
      const styles: CharStyle[] = [];
      for (const unit of textUnits(block)) {
        if (unit.parentElement?.closest('del.marginalia-rev, [data-atom]')) continue;
        if (unit.nodeType !== Node.TEXT_NODE) { styles.push({}); continue; }
        const { bold, italics, underline } = this.computeRunStyle(unit as Text, block);
        for (let i = 0; i < (unit as Text).length; i++) styles.push({ bold, italics, underline });
      }
      this.originalStyles.set(paraKey(part, index), styles);
      for (const rev of Array.from(block.querySelectorAll<HTMLElement>('[data-wid]'))) this.widPara.set(rev.dataset.wid!, paraKey(part, index));
    }
  }

  private lockUnmatched(): void {
    for (const block of leafBlocks(this.editorEl)) {
      if (block.dataset.para !== undefined || block.closest('[data-atom]') || !visibleText(block).trim()) continue;
      block.addClass('marginalia-docx-locked');
      block.contentEditable = 'false';
      block.title = t('This part can’t be edited here. Open the file in Word to change it.');
    }
  }

  /** Puts the file's tracked changes and comments on the page where they belong. */
  private loadReviewMarkup(markup: ReviewMarkup, fromStoredPage: boolean): void {
    for (const rev of Array.from(this.editorEl.querySelectorAll<HTMLElement>(REV_SELECTOR))) delete rev.dataset.own;
    for (const el of Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-comment-ids]'))) delete el.dataset.commentIds;
    const paragraphs = markup.paragraphs ?? [];
    const notes = (prefix: string) => leafBlocks(this.editorEl).filter((b) => b.closest(`li[id^="${prefix}-"]`));
    const body = leafBlocks(this.editorEl).filter((b) => !b.closest('.marginalia-docx-notes'));
    const sets: [string, HTMLElement[]][] = [[DOC_PART, body], ['word/footnotes.xml', notes('footnote')], ['word/endnotes.xml', notes('endnote')]];
    let aligned = new Map<number, HTMLElement>();
    for (const [part, blocks] of sets) {
      const inPart = paragraphs.filter((x) => (x.part ?? DOC_PART) === part);
      const map = alignParagraphs(blocks, inPart);
      if (part === DOC_PART) aligned = map;
      for (const paragraph of inPart) {
        const block = map.get(paragraph.index);
        if (!block) continue;
        if (!fromStoredPage && paragraph.runs.some((run) => run.type)) overlaySourceRevisions(block, paragraph);
        if (!fromStoredPage && paragraph.mark) this.appendMark(block, paragraph.mark.type === 'del' ? 'del' : 'ins', { author: paragraph.mark.author, date: paragraph.mark.date, data: paragraph.mark.id ? { wid: paragraph.mark.id } : {} }, false);
        for (const change of paragraph.formats ?? []) {
          this.formatChanges.set(change.id ?? '', { author: change.author, date: change.date, text: change.text, kind: change.type, key: paraKey(part, paragraph.index) });
          if (change.id) this.widPara.set(change.id, paraKey(part, paragraph.index));
        }
      }
      if (!this.isDraft) this.tagExistingParagraphs(map, part);
    }
    if (!this.isDraft) this.lockUnmatched();
    for (const comment of markup.comments ?? []) {
      const id = `w${comment.id}`;
      this.comments.set(id, { author: comment.author, date: comment.date, text: comment.text });
      const index = /^document\.xml · Paragraph (\d+)$/.exec(comment.location)?.[1];
      const block = index ? aligned.get(Number(index) - 1) : undefined;
      if (block) this.anchorComment(block, id);
    }
    // As in Word, the file's own Track Changes setting decides; existing revisions do not.
    this.setTrackChanges(!!markup.trackRevisions);
  }

  /** A paragraph mark shown as ¶ at the end of a block: an inserted break (a split) or a deleted one (a join). */
  private appendMark(block: HTMLElement, kind: 'ins' | 'del', meta: Omit<RevisionMeta, 'group'> & { group?: string }, own: boolean, join?: string): HTMLElement {
    const mark = makeRevision(kind, { group: newGroupId('m'), ...meta }, own);
    mark.addClass('marginalia-mark');
    mark.dataset.atom = 'mark';
    mark.contentEditable = 'false';
    mark.textContent = '¶';
    mark.title = kind === 'ins' ? t("New paragraph · {0}", meta.author) : t("Paragraphs joined · {0}", meta.author);
    if (join) mark.dataset.join = join;
    const trailing = block.lastChild;
    if (trailing?.nodeName === 'BR' && !visibleText(block).endsWith('\n')) block.insertBefore(mark, trailing);
    else block.append(mark);
    return mark;
  }

  async onUnloadFile(file: TFile): Promise<void> {
    if (this.dirty) await this.saveOnClose(file);
  }

  protected async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass('marginalia-docx-editor-root');
    // Expand lifts this tab over the chat until "Return to chat", like a preview.
    this.expandToggle?.dispose();
    this.expandToggle = addHeaderExpandToggle(this.containerEl, 'document');

    this.previewBarEl = root.createDiv({ cls: 'marginalia-docx-preview-bar' });
    this.previewNoteEl = this.previewBarEl.createSpan({ text: t('Quick preview') });
    const editBtn = this.previewBarEl.createEl('button', { text: t('Edit in Marginalia'), cls: 'mod-cta' });
    editBtn.onclick = () => this.startEditing();

    this.toolbarEl = root.createDiv({ cls: 'marginalia-docx-toolbar' });
    this.toolbarEl.hide();
    this.buildToolbar(this.toolbarEl);

    this.workspaceEl = root.createDiv({ cls: 'marginalia-docx-workspace' });
    this.editorEl = this.workspaceEl.createDiv({ cls: 'marginalia-docx-editor-body' });
    this.paneEl = this.workspaceEl.createEl('aside', { cls: 'marginalia-docx-review-pane', attr: { 'aria-label': t('Comments and changes') } });
    this.paneEl.hide();
    this.editorEl.contentEditable = 'false';
    this.editorEl.spellcheck = true;
    this.editorEl.tabIndex = 0;
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {
      // Non-Chromium fallback would just mean Enter creates <div>s instead
      // of <p>s — serializeEditor() treats any direct block child the
      // same way, so this is a nicety, not a requirement.
    }
    this.editorEl.addEventListener('input', () => {
      if (this.loading) return;
      this.markEdited();
    });
    this.editorEl.addEventListener('beforeinput', (evt) => this.onBeforeInput(evt));
    this.editorEl.addEventListener('click', (evt) => this.focusCardFor(evt.target as Node));
    // Save and Undo work anywhere in the view (page, toolbar or pane), as in Word;
    // inside a text field (a comment being typed) they belong to that field.
    this.registerDomEvent(root, 'keydown', (evt: KeyboardEvent) => {
      const mod = evt.metaKey || evt.ctrlKey;
      const key = evt.key.toLowerCase();
      const inField = (evt.target as Element | null)?.closest?.('textarea, input, select');
      if (inField && key !== 's') return;
      if (mod && key === 's') {
        evt.preventDefault();
        void this.save();
      } else if (mod && (key === 'y' || (key === 'z' && evt.shiftKey))) {
        evt.preventDefault();
        this.redo();
      } else if (mod && key === 'z') {
        evt.preventDefault();
        this.undo();
      }
    });
    // A real word processor shows what's true of the cursor's current
    // position, not just what the last click did — selectionchange is the
    // one event that fires for every way the caret can move (typing,
    // arrow keys, mouse click, Cmd+A) without hand-wiring each of those
    // separately. Scoped to this editor: selectionchange is document-wide,
    // and would otherwise fire (and misreport) while some other pane has
    // the actual selection.
    this.registerDomEvent(document, 'selectionchange', () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && this.editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        this.updateToolbarState();
        this.rememberVisualPosition();
      }
    });

    this.registerDomEvent(this.editorEl, 'focusout', () => this.rememberVisualPosition());

    const statusRow = root.createDiv({ cls: 'marginalia-docx-status-row' });
    this.statusEl = statusRow.createSpan({ cls: 'marginalia-docx-status' });
    this.locationEl = statusRow.createSpan({ cls: 'marginalia-docx-location' });
    this.revealBtn = statusRow.createEl('button', { cls: 'marginalia-docx-status-btn', text: t('Reveal in folder') });
    this.revealBtn.onclick = () => {
      if (!this.file) return;
      shell.showItemInFolder(this.absolutePathFor(this.file));
    };
    this.saveBackControl = renderSaveBackButton(statusRow, { app: this.app, file: () => this.file, save: () => this.save(), dirty: () => this.dirty, profile: () => this.plugin.settings.agentPermissionProfile, cls: 'marginalia-docx-status-btn' });
    this.copyPathBtn = statusRow.createEl('button', { cls: 'marginalia-docx-status-icon-btn' });
    this.copyPathBtn.setAttr('aria-label', t('Copy full path'));
    this.copyPathBtn.setAttr('title', t('Copy full path'));
    setIcon(this.copyPathBtn, 'copy');
    this.copyPathBtn.onclick = () => {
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

  private buildToolbar(toolbar: HTMLElement): void {
    this.boldBtn = this.toolbarButton(toolbar, 'bold', t('Bold (Ctrl/Cmd+B)'));
    this.boldBtn.onclick = () => this.execAndFocus('bold');
    this.italicBtn = this.toolbarButton(toolbar, 'italic', t('Italic (Ctrl/Cmd+I)'));
    this.italicBtn.onclick = () => this.execAndFocus('italic');
    this.underlineBtn = this.toolbarButton(toolbar, 'underline', t('Underline (Ctrl/Cmd+U)'));
    this.underlineBtn.onclick = () => this.execAndFocus('underline');

    toolbar.createDiv({ cls: 'marginalia-docx-toolbar-sep' });

    this.fontSelect = toolbar.createEl('select', { cls: 'marginalia-docx-toolbar-select', attr: { 'aria-label': t('Font') } });
    for (const font of ['Default', t('Arial'), t('Calibri'), 'Georgia', t('Times New Roman'), t('Courier New')]) {
      this.fontSelect.createEl('option', { text: t(font) }).value = font === 'Default' ? '' : font;
    }
    this.fontSelect.onchange = () => {
      if (this.fontSelect.value) this.wrapSelectionWithStyle('fontFamily', this.fontSelect.value);
      this.editorEl.focus();
    };

    this.sizeSelect = toolbar.createEl('select', { cls: 'marginalia-docx-toolbar-select', attr: { 'aria-label': t('Font size') } });
    for (const size of [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36]) {
      this.sizeSelect.createEl('option', { text: t(String(size)) }).value = String(size);
    }
    this.sizeSelect.value = '11';
    this.sizeSelect.onchange = () => {
      this.wrapSelectionWithStyle('fontSize', `${this.sizeSelect.value}pt`);
      this.editorEl.focus();
    };

    this.colorInput = toolbar.createEl('input', {
      cls: 'marginalia-docx-toolbar-color',
      attr: { type: 'color', 'aria-label': t('Text color'), title: t('Text color') },
    });
    this.colorInput.value = '#000000';
    this.colorInput.oninput = () => {
      this.wrapSelectionWithStyle('color', this.colorInput.value);
      this.editorEl.focus();
    };

    toolbar.createDiv({ cls: 'marginalia-docx-toolbar-sep' });

    const draftOnly = toolbar.createDiv({ cls: 'marginalia-docx-toolbar-group' });
    this.draftOnlyControls.push(draftOnly);
    this.toolbarButton(draftOnly, 'list', t('Bulleted list')).onclick = () => this.execAndFocus('insertUnorderedList');
    this.toolbarButton(draftOnly, 'list-ordered', t('Numbered list')).onclick = () => this.execAndFocus('insertOrderedList');

    this.lineSpacingSelect = draftOnly.createEl('select', { cls: 'marginalia-docx-toolbar-select', attr: { 'aria-label': t('Line spacing') } });
    const spacings: [string, string][] = [[t('Single'), '1'], ['1.15', '1.15'], ['1.5', '1.5'], [t('Double'), '2']];
    for (const [label, value] of spacings) this.lineSpacingSelect.createEl('option', { text: t(label) }).value = value;
    this.lineSpacingSelect.value = '1';
    this.lineSpacingSelect.onchange = () => {
      this.applyLineSpacing(parseFloat(this.lineSpacingSelect.value));
      this.editorEl.focus();
    };

    draftOnly.createDiv({ cls: 'marginalia-docx-toolbar-sep' });

    const design = draftOnly.createEl('button', { cls: 'marginalia-docx-review-btn', text: t('Add visual…') });
    design.setAttr('aria-label', t('Design chart, table or graphic'));
    design.setAttr('title', t('Design, get ideas, or insert an existing visual'));
    design.addEventListener('mousedown', event => event.preventDefault());
    design.onclick = () => this.designVisual();
    this.toolbarButton(draftOnly, 'image', t('Insert image')).onclick = () => this.imageFileInputEl.click();
    this.toolbarButton(draftOnly, 'table', t('Insert table')).onclick = () => this.insertTable();
    this.toolbarButton(draftOnly, 'square', t('Insert text box')).onclick = () => this.insertTextBox();

    this.imageFileInputEl = toolbar.createEl('input', { attr: { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/bmp' } });
    this.imageFileInputEl.classList.add('marginalia-hidden');
    this.imageFileInputEl.onchange = () => {
      const file = this.imageFileInputEl.files?.[0] ?? null;
      this.imageFileInputEl.value = '';
      if (file) void this.insertImageFile(file);
    };

    toolbar.createDiv({ cls: 'marginalia-docx-toolbar-sep' });

    const saveBtn = this.toolbarButton(toolbar, 'save', t('Save'));
    saveBtn.addClass('marginalia-docx-toolbar-save');
    saveBtn.onclick = () => void this.save();
    const saveAsBtn = toolbar.createEl('button', { cls: 'marginalia-docx-review-btn' });
    setIcon(saveAsBtn, 'save-all');
    saveAsBtn.createSpan({ text: t('Save as…') });
    saveAsBtn.setAttr('title', t('Save a copy in another location'));
    saveAsBtn.onclick = () => void this.saveAs();

    const reviewBtn = toolbar.createEl('button', { cls: 'marginalia-docx-review-btn' });
    setIcon(reviewBtn, 'scan-text');
    reviewBtn.createSpan({ text: t('Review with AI') });
    reviewBtn.setAttr('title', t('Choose what to review and see proposed changes before applying them'));
    reviewBtn.onclick = () => void this.reviewWithAgent();

    toolbar.createDiv({ cls: 'marginalia-docx-toolbar-sep' });

    this.trackBtn = toolbar.createEl('button', { cls: 'marginalia-docx-review-btn marginalia-docx-track-btn' });
    setIcon(this.trackBtn, 'file-pen-line');
    this.trackBtn.createSpan({ text: t('Track changes') });
    this.trackBtn.setAttr('title', t('Mark your edits as insertions and deletions others can accept or reject'));
    this.trackBtn.onclick = () => {
      this.setTrackChanges(!this.trackChanges);
      this.setStatus(this.trackChanges ? t('Track changes is on. Your edits are marked.') : t('Track changes is off.'));
      this.editorEl.focus();
    };
    this.toolbarButton(toolbar, 'message-square-plus', t('New comment')).onclick = () => this.startComment();
    this.paneBtn = this.toolbarButton(toolbar, 'panel-right', t('Show comments and changes'));
    this.paneBtn.onclick = () => {
      this.paneOpen = !this.paneOpen;
      this.renderPane();
    };
  }

  private toolbarButton(parent: HTMLElement, icon: string, label: string): HTMLButtonElement {
    const btn = parent.createEl('button', { cls: 'marginalia-docx-toolbar-btn' });
    setIcon(btn, icon);
    // Keep the document's selection when a toolbar button is clicked.
    btn.addEventListener('mousedown', (evt) => evt.preventDefault());
    btn.setAttr('aria-label', t(label));
    btn.setAttr('title', t(label));
    return btn;
  }

  private execAndFocus(command: string): void {
    if (!this.isDraft && (command === 'insertUnorderedList' || command === 'insertOrderedList')) {
      this.toggleList(command === 'insertUnorderedList' ? 'bullet' : 'number');
      return;
    }
    this.snapshot(true);
    document.execCommand(command);
    this.editorEl.focus();
    this.markEdited();
    this.updateToolbarState();
  }

  /**
   * Reflects the caret's actual current formatting back onto the toolbar —
   * Bold/Italic/Underline highlighted when the cursor sits in text with
   * that property, and the font/size/color controls showing what that
   * text is actually set to, not just what they were last set to. Without
   * this the toolbar is a set of one-shot commands with no memory, which
   * reads as broken the first time someone clicks into already-bold text
   * and the Bold button doesn't notice.
   */
  private updateToolbarState(): void {
    this.boldBtn.toggleClass('is-active', document.queryCommandState('bold'));
    this.italicBtn.toggleClass('is-active', document.queryCommandState('italic'));
    this.underlineBtn.toggleClass('is-active', document.queryCommandState('underline'));

    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    if (!anchor) return;
    const anchorEl = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
    if (!anchorEl || !this.editorEl.contains(anchorEl)) return;
    const block = anchorEl.closest<HTMLElement>('p, h1, h2, h3, h4, h5, h6');
    if (!block) return;

    const textNode = anchor.nodeType === Node.TEXT_NODE ? (anchor as Text) : this.firstTextNodeIn(block);
    if (!textNode) return;
    const style = this.computeRunStyle(textNode, block);

    this.fontSelect.value = style.font && Array.from(this.fontSelect.options).some((o) => o.value === style.font) ? style.font : '';
    if (style.sizePt !== undefined) this.sizeSelect.value = String(Math.round(style.sizePt));
    this.colorInput.value = style.color ? `#${style.color.toLowerCase()}` : '#000000';
  }

  private firstTextNodeIn(block: HTMLElement): Text | null {
    return document.createTreeWalker(block, NodeFilter.SHOW_TEXT).nextNode() as Text | null;
  }

  /**
   * Bold/italic/underline go through execCommand (Chromium reliably
   * produces b/i/u tags, no toggle-state tracking of our own needed).
   * Font/size/color don't — execCommand's output for those is
   * inconsistent across engines, especially font size — so a selection is
   * instead wrapped in a fresh <span style="..."> that serializeEditor()
   * reads back directly as CSS, matching exactly what it just wrote.
   */
  private wrapSelectionWithStyle(cssProp: string, value: string): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      new Notice(t('Select some text first.'));
      return;
    }
    const range = sel.getRangeAt(0);
    if (!this.editorEl.contains(range.commonAncestorContainer)) return;

    this.snapshot(true);
    const span = document.createElement('span');
    // style.setProperty needs CSS names (font-family), not DOM names (fontFamily).
    span.style.setProperty(cssProp.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), value);
    try {
      range.surroundContents(span);
    } catch {
      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
    }
    sel.removeAllRanges();
    const newRange = document.createRange();
    newRange.selectNodeContents(span);
    sel.addRange(newRange);

    this.markEdited();
    this.updateToolbarState();
  }

  /** Applies to every block-level element (p/h1-h6/li) the current selection touches, not just a single one — selecting three paragraphs and picking "Double" should double-space all three, same as any real word processor. */
  private applyLineSpacing(multiplier: number): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      new Notice(t('Click into a paragraph first.'));
      return;
    }
    const range = sel.getRangeAt(0);
    if (!this.editorEl.contains(range.commonAncestorContainer)) return;

    const blocks = new Set<HTMLElement>();
    for (const el of Array.from(this.editorEl.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li'))) {
      if (range.intersectsNode(el)) blocks.add(el as HTMLElement);
    }
    if (blocks.size === 0) {
      const single = (range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest(
        'p, h1, h2, h3, h4, h5, h6, li',
      );
      if (single) blocks.add(single as HTMLElement);
    }
    this.snapshot(true);
    for (const block of blocks) block.style.lineHeight = String(multiplier);
    this.markEdited();
  }

  /** insertHTML (not manual DOM insertion) so the browser places it exactly at the caret, same as typing would — and because a table/text-box's cells need to inherit editability from the already-contentEditable root, not carry their own contentEditable attribute (which risks nested-editable-region quirks). */
  private insertTable(): void {
    if (!this.isDraft) {
      const table = createEl('table');
      for (let r = 0; r < 3; r++) { const tr = table.createEl('tr'); for (let c = 0; c < 3; c++) tr.createEl('td').append(createEl('br')); }
      this.insertBlockAfterCaret(table, table.querySelector('td'));
      return;
    }
    const rows = 3;
    const cols = 3;
    const cells = '<td>&nbsp;</td>'.repeat(cols);
    const tableHtml = `<table>${`<tr>${cells}</tr>`.repeat(rows)}</table><p><br></p>`;
    this.insertHtmlAtCursor(tableHtml);
  }

  private insertTextBox(): void {
    if (!this.isDraft) {
      const box = createEl('div', { cls: 'marginalia-docx-textbox' });
      box.dataset.placeholder = t('Text box');
      box.append(createEl('br'));
      this.insertBlockAfterCaret(box, box);
      return;
    }
    this.insertHtmlAtCursor('<div class="marginalia-docx-textbox">Text box</div><p><br></p>');
  }

  /** Keep the destination in this editor while the design is refined in chat. */
  private rememberVisualPosition(): void {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!this.editorEl.contains(range.commonAncestorContainer)) return;
    const block = this.blockOf(range.startContainer);
    if (!block || block.closest('[data-atom], .marginalia-docx-notes')) return;
    this.lastDocumentInteraction = Date.now();
    this.lastVisualAnchor = block.closest('table') ?? block;
  }

  get visualChatPriority(): number { return this.lastDocumentInteraction; }

  /** Prepare an insertion destination for a normal chat request without opening another form. */
  prepareVisualFromChat(brief: string): string | null { return this.designVisual(brief); }

  private designVisual(chatBrief?: string): string | null {
    const file = this.file;
    if (!file || !this.editorEl?.isConnected || this.loading) return null;
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const inside = range && this.editorEl.contains(range.commonAncestorContainer);
    const block = inside ? this.blockOf(range.startContainer) : null;
    // A visual goes after the containing table, never into one of its cells.
    const anchor = block?.closest('table') ?? block ?? (this.lastVisualAnchor && this.editorEl.contains(this.lastVisualAnchor) ? this.lastVisualAnchor : null) ?? Array.from(this.editorEl.children).filter(el => !el.matches('[data-atom], .marginalia-docx-notes, .marginalia-docx-notes-label')).slice(-1)[0] ?? null;
    const context = `${inside ? `Selected passage: ${selection!.toString()}

` : ''}Current draft text: ${visibleText(this.editorEl)}`.slice(0, 30000);
    const editor = this.editorEl;
    const id = randomUUID();
    let active = true;
    const check = () => {
      if (!active || this.file?.path !== file.path || this.editorEl !== editor || !editor.isConnected ||
        (anchor && !editor.contains(anchor))) throw new Error(t('The insertion paragraph is no longer available. Start a new design from the draft.'));
    };
    let prompt = documentVisualPrompt(id, file.path, chatBrief ?? t('Design or refine a visual for this draft.'), context);
    const preview = async (visual: DocumentVisual) => {
      check();
      let imageUrl: string | null = null;
      if (visual.kind === 'html') imageUrl = await htmlVisualPng(this.vaultBasePath(), visual.path, visual.selector);
      else if (visual.kind === 'image') {
        const base = await realpath(this.vaultBasePath());
        const absolute = await realpath(path.resolve(base, visual.path));
        const relative = path.relative(base, absolute);
        if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(t('Save the design image inside the vault first.'));
        const bytes = await readFile(absolute);
        if (bytes.length > 20 * 1024 * 1024) throw new Error(t('Export an image smaller than 20 MB.'));
        const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
        const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        if (!png && !jpeg) throw new Error(t('The design must be a PNG or JPEG image.'));
        imageUrl = `data:image/${png ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`;
        const image = new Image();
        image.src = imageUrl;
        await image.decode();
      }
      check();
      // Places are read from the document as it is now, so a figure added or
      // moved since the design started is offered too.
      const { placements, defaultIndex } = visualPlacements(editor, anchor);
      new DocumentVisualPreviewModal(this.app, visual, imageUrl, async (placementIndex) => {
        check();
        const place = placements[placementIndex] ?? placements[defaultIndex];
        if (place?.target && !editor.contains(place.target)) throw new Error(t('That part of the document has changed. Close this preview and open the design again.'));
        this.startEditing();
        const element = document.createElement(visual.kind === 'table' ? 'table' : 'p');
        if (visual.kind === 'table') {
          const header = element.createEl('tr');
          for (const column of visual.columns) header.createEl('th', { text: t(column) });
          for (const row of visual.rows) { const tr = element.createEl('tr'); for (const cell of row) tr.createEl('td', { text: t(cell) }); }
        } else element.createEl('img', { attr: { src: imageUrl!, alt: visual.title } });
        const caption = visual.caption ? createEl('p', { text: t(visual.caption) }) : null;
        this.snapshot(true);
        element.dataset.new = '1';
        if (caption) caption.dataset.new = '1';
        if (place?.mode === 'replace' && place.target) {
          // Swap the figure in place. Its caption goes too when a new one
          // comes with the design; otherwise the old caption stays.
          const oldCaption = captionAfter(place.target);
          const keepCitedCaption = !!oldCaption?.querySelector('[data-atom], a[href^="#footnote-"], a[href^="#endnote-"]');
          if (!this.isDraft) {
            const replaced: { kind: 'table' | 'paragraph'; indexes: number[] }[] = [];
            const record = (target: Element) => {
              const paragraphs = target.matches('[data-para]') ? [target] : Array.from(target.querySelectorAll('[data-para]'));
              const indexes = paragraphs.map((p) => Number((p as HTMLElement).dataset.para));
              if (paragraphs.length && indexes.every(Number.isInteger)) replaced.push({ kind: target.tagName === 'TABLE' ? 'table' : 'paragraph', indexes });
              else if (!target.hasAttribute('data-new')) throw new Error(t('This figure cannot be matched to the Word file. Reopen the document before replacing it.'));
            };
            record(place.target);
            if (caption && oldCaption && !keepCitedCaption) record(oldCaption);
            this.replacedBlocks.push(...replaced);
          }
          place.target.replaceWith(element);
          if (caption && oldCaption && !keepCitedCaption) oldCaption.replaceWith(caption);
          else if (caption) element.after(caption);
          if (keepCitedCaption && caption) new Notice(t('The original cited source line was kept below the new caption.'));
        } else if (place?.mode === 'start') {
          editor.prepend(element);
          if (caption) element.after(caption);
        } else {
          const after = place?.target ?? anchor;
          if (after) after.after(element); else editor.append(element);
          if (caption) element.after(caption);
        }
        const caret = document.createRange();
        caret.selectNodeContents(caption ?? element);
        caret.collapse(false);
        this.place(caret);
        this.markEdited();
        active = false;
        unregister();
        await this.app.workspace.revealLeaf(this.leaf);
      }, async (changes) => {
        check();
        await this.openAgentWithPrompt(`${prompt}\n\nRefine the latest design: ${changes}\nPrevious design: ${JSON.stringify(visual)}`, true);
      }, placements, defaultIndex).open();
    };
    const unregister = registerDocumentVisual(id, preview);
    this.register(() => { active = false; unregister(); });
    if (chatBrief !== undefined) return prompt;
    new DocumentVisualRequestModal(this.app, async (brief) => {
      check();
      prompt = documentVisualPrompt(id, file.path, brief, context);
      await this.openAgentWithPrompt(prompt, true);
    }, async (imageFile) => {
      check();
      if (imageFile.size > 20 * 1024 * 1024) throw new Error(t('Choose an image smaller than 20 MB.'));
      if (/\.(csv|tsv)$/i.test(imageFile.name)) {
        await preview(tableVisualFromDelimited(id, imageFile.name, await imageFile.text(), /\.tsv$/i.test(imageFile.name) ? '\t' : ','));
        return;
      }
      const extension = /\.(png|jpe?g|html?|svg)$/i.exec(imageFile.name)?.[1]?.toLowerCase();
      if (!extension) throw new Error(t('Choose a PNG, JPEG, HTML, SVG, CSV or TSV file.'));
      const folder = 'Marginalia/Designs';
      for (const dir of [t('Marginalia'), folder]) {
        if (!(await this.app.vault.adapter.exists(dir))) await this.app.vault.createFolder(dir);
      }
      const imagePath = `${folder}/${id}.${extension}`;
      await this.app.vault.createBinary(imagePath, await imageFile.arrayBuffer());
      await preview({ requestId: id, title: imageFile.name, kind: /^(html?|svg)$/.test(extension) ? 'html' : 'image', path: imagePath });
    }, async (vaultFile) => {
      check();
      if (vaultFile.stat.size > 20 * 1024 * 1024) throw new Error(t('Choose an image smaller than 20 MB.'));
      if (/\.(csv|tsv)$/i.test(vaultFile.name)) {
        await preview(tableVisualFromDelimited(id, vaultFile.name, await this.app.vault.read(vaultFile), /\.tsv$/i.test(vaultFile.name) ? '\t' : ','));
        return;
      }
      const extension = /\.(png|jpe?g|html?|svg)$/i.exec(vaultFile.name)?.[1]?.toLowerCase();
      if (!extension) throw new Error(t('Choose a PNG, JPEG, HTML, SVG, CSV or TSV file.'));
      await preview({ requestId: id, title: vaultFile.name, kind: /^(html?|svg)$/.test(extension) ? 'html' : 'image', path: vaultFile.path });
    }).open();
    return null;
  }

  private async insertImageFile(file: File): Promise<void> {
    if (!/^image\/(png|jpeg|gif|bmp)$/.test(file.type)) { new Notice(t('Choose a PNG, JPEG, GIF or BMP image.')); return; }
    this.snapshot(true);
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error ?? new Error(t('Could not read image file.')));
      reader.readAsDataURL(file);
    });
    this.editorEl.focus();
    if (!this.isDraft) {
      // In an existing document a picture goes in its own new paragraph, after the one you are in.
      const p = createEl('p');
      p.createEl('img', { attr: { src: dataUrl, alt: file.name } });
      this.insertBlockAfterCaret(p, null);
      return;
    }
    if (!document.execCommand('insertImage', false, dataUrl)) {
      new Notice(t('Could not insert image — click into the document first.'));
      return;
    }
    this.markEdited();
  }

  private insertHtmlAtCursor(html: string): void {
    this.editorEl.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !this.editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      // No cursor in the editor yet (toolbar clicked before ever focusing
      // the body) — put it at the very end rather than silently no-oping.
      const range = document.createRange();
      range.selectNodeContents(this.editorEl);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    this.snapshot(true);
    if (!document.execCommand('insertHTML', false, html)) {
      new Notice(t('Could not insert content here.'));
      return;
    }
    this.markEdited();
  }

  private populateEditor(html: string): void {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const blocks = Array.from(parsed.body.children);
    if (blocks.length === 0) {
      this.editorEl.createEl('p');
      return;
    }
    for (const block of blocks) this.appendNormalizedBlock(block);
    this.markNotes();
  }

  /**
   * Footnote/endnote markers and the notes mammoth lists at the end live in
   * separate parts of the Word file. They are shown, kept read-only, and
   * never counted as paragraph text, so editing around them cannot move them.
   */
  private markNotes(): void {
    for (const link of Array.from(this.editorEl.querySelectorAll<HTMLElement>('a[href^="#footnote-"], a[href^="#endnote-"]'))) {
      if (link.closest('li[id^="footnote-"], li[id^="endnote-"]')) continue;
      const host = link.closest<HTMLElement>('sup') ?? link;
      host.dataset.atom = 'note';
      host.contentEditable = 'false';
      host.title = t('Footnote marker');
    }
    // The "↑" link back to the marker, and the space mammoth puts before it, are not note text.
    for (const back of Array.from(this.editorEl.querySelectorAll<HTMLElement>('a[href^="#footnote-ref-"], a[href^="#endnote-ref-"]'))) {
      const before = back.previousSibling;
      if (before?.nodeType === Node.TEXT_NODE && /\s$/.test((before as Text).data)) {
        const text = before as Text;
        const space = text.splitText(text.data.length - 1);
        const wrap = createEl('span');
        wrap.dataset.atom = 'note';
        space.replaceWith(wrap);
        wrap.append(space);
      }
      back.dataset.atom = 'note';
      back.contentEditable = 'false';
    }
    const lists = new Set(Array.from(this.editorEl.querySelectorAll('li[id^="footnote-"], li[id^="endnote-"]')).map((li) => li.closest('ol, ul')).filter((x): x is HTMLElement => !!x));
    for (const list of lists) {
      list.addClass('marginalia-docx-notes');
      const label = createEl('p', { cls: 'marginalia-docx-notes-label', text: t('Notes') });
      label.dataset.atom = 'notes';
      label.contentEditable = 'false';
      list.before(label);
    }
  }

  /**
   * Mammoth's output is already semantic HTML — headings, paragraphs,
   * lists, tables, and inline images (mammoth inlines these as b64
   * <img src="data:..."> by default, verified live) all pass through as
   * real, live, re-editable elements rather than being flattened to text.
   * That match matters: this view's toolbar creates exactly these same
   * tags (execCommand('insertUnorderedList') produces <ul>/<li>,
   * insertTable() produces a plain <table>), so serializeEditor() only
   * has to understand one shape per feature, not "however it got there."
   */
  private appendNormalizedBlock(block: Element): void {
    const tag = block.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol' || tag === 'table' || /^h[1-6]$/.test(tag) || tag === 'p' || (tag === 'div' && block.classList.contains('marginalia-docx-textbox'))) {
      this.editorEl.appendChild(block.cloneNode(true));
      return;
    }
    const p = document.createElement('p');
    p.textContent = block.textContent ?? '';
    this.editorEl.appendChild(p);
  }

  /**
   * Save: an existing Word file is patched in place (docxPatch.ts), a draft
   * made here is written fresh. Afterwards the page reloads from the saved
   * file, so what you see is exactly what Word will open.
   */
  private async save(file: TFile | null = this.file): Promise<boolean> {
    if (!file || this.saving) return false;
    if (this.draftComment) { new Notice(t('Finish or cancel your comment first.')); return false; }
    this.saving = true;
    this.setStatus('Saving…');
    try {
      const bytes = await this.producedBytes(file);
      if (!bytes) { this.dirty = false; this.setStatus(t('No changes to save')); return true; }
      await this.app.vault.adapter.writeBinary(file.path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      if (this.isDraft) await rememberWordDraft(this.vaultBasePath(), bytes, this.editorEl.innerHTML);
      this.dirty = false;
      if (this.file === file) {
        const scroll = this.editorEl.scrollTop;
        this.saving = false;
        await this.loadDocument(file, true);
        this.editorEl.scrollTop = scroll;
        if (this.toolbarEl.isShown()) this.editorEl.contentEditable = 'true';
      }
      this.updateFileLocation(file);
      this.setStatus(t('Saved'));
      return true;
    } catch (err) {
      this.setStatus(t("Not saved: {0}", (err as Error).message), true);
      new Notice(t("Marginalia could not save \"{0}\". {1}", file.name, (err as Error).message), 10000);
      return false;
    } finally {
      this.saving = false;
    }
  }

  /** Closing with unsaved edits saves them, as before; a failure is reported rather than lost silently. */
  private async saveOnClose(file: TFile): Promise<void> {
    if (!(await this.save(file)) && this.dirty) await saveEditorRecoveryDraft(file.name, 'html', this.editorEl.innerHTML);
  }

  private async saveAs(): Promise<void> {
    const file = this.file;
    if (!file) return;
    this.setStatus(t('Preparing copy…'));
    try {
      const bytes = (await this.producedBytes(file)) ?? new Uint8Array(await readFile(this.absolutePathFor(file)));
      const savedName = await saveEditorBytesAs(
        bytes,
        `${file.basename}.docx`,
        t('Word document'),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.docx',
      );
      this.setStatus(savedName ? t("Saved copy as {0}", savedName) : (this.dirty ? t('Unsaved changes') : t('Saved')));
    } catch (err) {
      this.setStatus(t("Save as failed: {0}", (err as Error).message), true);
      new Notice(t("Marginalia could not save the copy: {0}", (err as Error).message), 8000);
    }
  }

  /** The Word file the page now describes, or null when there is nothing to change. */
  private async producedBytes(file: TFile): Promise<Uint8Array | null> {
    const scratchDir = scratchMkdtemp(this.vaultBasePath(), this.plugin.settings.vaultOnlyTempFiles, 'marginalia-docx-save-', os.tmpdir());
    const outputPath = path.join(scratchDir, `${randomUUID()}.docx`);
    try {
      if (this.isDraft) {
        const blocks = this.serializeEditor();
        const comments = [...this.comments].filter(([, c]) => c.text).map(([id, c], n) => ({ key: id, id: n, author: c.author, date: c.date, text: c.text }));
        const ids = new Map(comments.map((c) => [c.key, c.id]));
        for (const block of blocks) block.commentIds = (block.commentIds as unknown as string[] | undefined)?.map((key) => ids.get(key)).filter((id): id is number => id !== undefined);
        await this.runDocTools('docx-write-rich', { outputPath, blocks: blocks.length ? blocks : [{ type: 'paragraph', runs: [] }], comments, trackRevisions: this.trackChanges });
      } else {
        const patch = this.buildPatch();
        if (patch.empty) return null;
        await this.runDocTools('docx-patch', {
          inputPath: this.absolutePathFor(file),
          outputPath,
          sourceHash: this.sourceHash,
          author: this.authorName(),
          track: this.trackChanges,
          paragraphs: patch.paragraphs,
          newParagraphs: patch.newParagraphs,
          replacedBlocks: patch.replacedBlocks,
          newComments: patch.newComments,
          deleteComments: patch.deleteComments,
          joins: patch.joins,
        });
      }
      return new Uint8Array(await readFile(outputPath));
    } finally {
      cleanupVaultTemp(scratchDir);
    }
  }

  /**
   * Serializes each direct block child of the editable root into the block
   * shapes docx-write-rich expects: <ul>/<ol> expand to one 'bullet'/
   * 'number' block per <li>, <table> becomes a 'table' block (cell text
   * only — same flattened fidelity docx-write's own markdown table
   * conversion already has), a text-box div becomes a 'textbox' block, and
   * everything else (p/h1-h6) becomes 'paragraph'/'headingN'. A run's
   * formatting comes from walking its text node up to the block boundary
   * (computeRunStyle), collecting the first bold/italic/underline/font/
   * size/color found at any ancestor level — exactly the properties this
   * view's own toolbar ever applies, so nothing here has to handle
   * formatting it didn't itself produce. An <img> inside a block becomes
   * an image run instead of a text run, in DOM order alongside any text.
   */
  private serializeEditor(): RichBlock[] {
    const blocks: RichBlock[] = [];
    for (const el of Array.from(this.editorEl.children)) {
      if (!(el instanceof HTMLElement)) continue;
      const tag = el.tagName.toLowerCase();

      if (tag === 'ul' || tag === 'ol') {
        for (const li of Array.from(el.querySelectorAll(':scope > li'))) {
          blocks.push({ type: tag === 'ol' ? 'number' : 'bullet', runs: this.runsForBlock(li as HTMLElement), commentIds: this.commentKeys(li as HTMLElement) as unknown as number[] });
        }
        continue;
      }
      if (tag === 'table') {
        const tableRows = Array.from(el.querySelectorAll('tr')).map((tr) =>
          Array.from(tr.querySelectorAll('td, th')).map((cell) => cell.textContent?.trim() ?? ''),
        );
        const tableCellRuns = Array.from(el.querySelectorAll('tr')).map((tr) => Array.from(tr.querySelectorAll('td, th')).map((cell) => this.runsForBlock(cell as HTMLElement)));
        blocks.push({ type: 'table', runs: [], tableRows, tableCellRuns });
        continue;
      }
      const type = el.hasClass('marginalia-docx-textbox')
        ? 'textbox'
        : /^h[1-6]$/.test(tag)
          ? `heading${tag[1]}`
          : 'paragraph';
      const align = el.style.textAlign || undefined;
      const lineSpacing = el.style.lineHeight ? parseFloat(el.style.lineHeight) || undefined : undefined;
      blocks.push({ type, align, lineSpacing, runs: this.runsForBlock(el), commentIds: this.commentKeys(el) as unknown as number[] });
    }
    return blocks;
  }

  /** Comment ids anchored in a block (mapped to numbers by producedBytes). */
  private commentKeys(block: HTMLElement): string[] {
    const keys = new Set((block.dataset.commentIds ?? '').split(' ').filter(Boolean));
    for (const span of Array.from(block.querySelectorAll<HTMLElement>('span.marginalia-comment'))) if (span.dataset.commentId) keys.add(span.dataset.commentId);
    return [...keys].filter((key) => this.comments.get(key)?.text);
  }

  private runsForBlock(block: HTMLElement): RichRun[] {
    const runs: RichRun[] = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => (node.nodeType === Node.TEXT_NODE || (node as Element).tagName === 'IMG' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent ?? '';
        const parent = (node as Text).parentElement;
        if (text.length > 0 && !parent?.closest('[data-atom]')) {
          const rev = parent?.closest<HTMLElement>(REV_SELECTOR);
          const link = parent?.closest<HTMLAnchorElement>('a[href]')?.getAttribute('href') ?? undefined;
          runs.push({
            text,
            ...this.computeRunStyle(node as Text, block),
            revision: rev ? { type: rev.tagName === 'DEL' ? 'del' : 'ins', author: rev.dataset.author ?? t('Unknown author'), date: rev.dataset.date ?? '' } : undefined,
            link: link && /^(https?:|mailto:)/i.test(link) ? link : undefined,
          });
        }
      } else {
        const imageRun = this.imageRunFor(node as HTMLImageElement);
        if (imageRun) runs.push(imageRun);
      }
      node = walker.nextNode();
    }
    return runs;
  }

  private imageRunFor(img: HTMLImageElement): RichRun | null {
    const match = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/.exec(img.src);
    if (!match) return null;
    const format = match[1] === 'jpeg' ? 'jpg' : (match[1] as 'png' | 'jpg' | 'gif' | 'bmp');
    return {
      imageBase64: match[2],
      imageFormat: format,
      imageWidthPx: img.naturalWidth || img.width || 300,
      imageHeightPx: img.naturalHeight || img.height || 200,
    };
  }

  private computeRunStyle(textNode: Text, block: HTMLElement): Omit<RichRun, 'text'> {
    let bold = false;
    let italics = false;
    let underline = false;
    let font: string | undefined;
    let sizePt: number | undefined;
    let color: string | undefined;

    let el: HTMLElement | null = textNode.parentElement;
    while (el && el !== block.parentElement) {
      const style = el.style;
      if (!bold && (el.tagName === 'B' || el.tagName === 'STRONG' || parseInt(style.fontWeight || '400', 10) >= 600)) bold = true;
      if (!italics && (el.tagName === 'I' || el.tagName === 'EM' || style.fontStyle === 'italic')) italics = true;
      if (!underline && (el.tagName === 'U' || (style.textDecorationLine || style.textDecoration || '').includes('underline'))) underline = true;
      if (!font && style.fontFamily) font = style.fontFamily.replace(/['"]/g, '').split(',')[0].trim();
      if (sizePt === undefined && style.fontSize) sizePt = this.cssSizeToPt(style.fontSize);
      if (!color && style.color) color = this.cssColorToHex(style.color);
      if (el === block) break;
      el = el.parentElement;
    }
    return { bold, italics, underline, font, sizePt, color };
  }

  private cssSizeToPt(value: string): number | undefined {
    const match = /^([\d.]+)(pt|px)$/.exec(value.trim());
    if (!match) return undefined;
    const n = parseFloat(match[1]);
    return match[2] === 'pt' ? n : (n * 72) / 96;
  }

  private cssColorToHex(value: string): string | undefined {
    const match = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(value.trim());
    if (!match) return undefined;
    const toHex = (n: string) => Math.max(0, Math.min(255, Math.round(parseFloat(n)))).toString(16).padStart(2, '0');
    return `${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`.toUpperCase();
  }

  /** Saves unsaved edits, then opens the review setup. Start review is the explicit send decision. */
  private async reviewWithAgent(): Promise<void> {
    if (!this.file) return;
    if (this.dirty && !(await this.save(this.file))) return;
    const selectionText = window.getSelection()?.toString().trim() ?? '';
    const capabilities = await discoverAgentCapabilitiesForSettings(this.plugin.settings);
    const { skills } = await resolveSkillAccess(skillSourcesFor(path.join(this.vaultBasePath(), '.obsidian', 'plugins', 'marginalia'), capabilities, this.plugin.settings.skillFolders, this.vaultBasePath()), this.plugin.settings.ignoredSkillKeys);
    new DocxReviewModal(this.plugin, this.file, selectionText, skills, (prompt) => void this.openAgentWithPrompt(prompt)).open();
  }

  /**
   * The chat panel is about to send a message while this document is open.
   * Unsaved edits are saved first (as Start review does), so the agent reads
   * what is on screen rather than the last saved copy.
   */
  async prepareForChat(): Promise<ChatDocument | null> {
    const file = this.file;
    if (!file) return null;
    await this.loaded;
    let saveError: string | undefined;
    if (this.dirty) {
      if (this.draftComment) saveError = 'a comment is still being written';
      else if (!(await this.save(file))) saveError = 'saving failed';
    }
    return { name: file.name, absolutePath: path.join(this.vaultBasePath(), file.path), saveError,
      unsavedText: saveError ? this.editorEl.innerText : undefined };
  }

  private async openAgentWithPrompt(prompt: string, queueIfBusy = false): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0];
    if (!leaf) {
      const newLeaf = this.app.workspace.getLeftLeaf(false);
      if (!newLeaf) return;
      await newLeaf.setViewState({ type: VIEW_TYPE_MARGINALIA, active: true });
      leaf = newLeaf;
    }
    await this.app.workspace.revealLeaf(leaf);
    if (queueIfBusy) (leaf.view as MarginaliaView).sendFixRequest(prompt);
    else await (leaf.view as MarginaliaView).sendText(prompt);
  }

  startEditing(): void {
    this.lastDocumentInteraction = Date.now();
    this.previewBarEl?.hide();
    this.toolbarEl?.show();
    this.editorEl.contentEditable = 'true';
    this.editorEl.focus();
  }

  /** Accept from the review panel: accepts the matching suggestion in the document, then saves. */
  async applyReviewSuggestions(suggestions: DocumentSuggestion[]): Promise<{ applied: string[]; skipped: string[] }> {
    await this.loaded;
    const applied: string[] = [];
    const skipped: string[] = [];
    for (const suggestion of suggestions) {
      if (!this.suggestionPresent(suggestion.id)) this.placeSuggestion(suggestion);
      const group = `s-${suggestion.id}`;
      if (revisionsInGroup(this.editorEl, group).length) {
        this.resolveChange(group, true);
        applied.push(suggestion.id);
      } else skipped.push(suggestion.id);
    }
    if (applied.length > 0) await this.save();
    return { applied, skipped };
  }

  // ---- Editing: Track Changes, undo ---------------------------------

  private authorName(): string {
    const chosen = this.plugin?.settings?.reviewAuthorName?.trim();
    if (chosen) return chosen;
    try {
      const name = os.userInfo().username;
      if (name) return name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      // Fall through to a neutral name.
    }
    return t('Marginalia user');
  }

  private meta(group?: string): RevisionMeta {
    return { author: this.authorName(), date: new Date().toISOString(), group: group ?? newGroupId() };
  }

  private setTrackChanges(on: boolean): void {
    this.trackChanges = on;
    this.trackBtn?.toggleClass('is-active', on);
    this.trackBtn?.setAttr('aria-pressed', String(on));
  }

  private blockOf(node: Node | null): HTMLElement | null {
    const el = node ? elementOf(node) : null;
    const block = el?.closest<HTMLElement>(BLOCK) ?? null;
    return block && this.editorEl.contains(block) ? block : null;
  }

  private neighbourBlock(block: HTMLElement, direction: 1 | -1): HTMLElement | null {
    const blocks = leafBlocks(this.editorEl).filter((b) => !b.closest('[data-atom], .marginalia-docx-locked'));
    return blocks[blocks.indexOf(block) + direction] ?? null;
  }

  private onBeforeInput(evt: InputEvent): void {
    if (this.loading || this.saving || this.editorEl.contentEditable !== 'true') return;
    const type = evt.inputType;
    if (type === 'historyUndo') { evt.preventDefault(); this.undo(); return; }
    if (type === 'historyRedo') { evt.preventDefault(); this.redo(); return; }
    if (type.startsWith('format')) { this.snapshot(true); return; }
    this.snapshot(false, type.startsWith('delete') ? 'delete' : 'insert');
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    // Deletions use the browser's target (it knows what Backspace covers);
    // insertions use the caret itself, which stays put after a line break.
    const current = sel.getRangeAt(0);
    const target = type.startsWith('delete') || !current.collapsed ? evt.getTargetRanges?.()[0] : undefined;
    const range = document.createRange();
    range.setStart(target?.startContainer ?? current.startContainer, target?.startOffset ?? current.startOffset);
    range.setEnd(target?.endContainer ?? current.endContainer, target?.endOffset ?? current.endOffset);
    // Existing Word files are edited inside their structure: every split,
    // join and line break is done here so Save can describe it exactly.
    const existing = !this.isDraft;

    if (type === 'insertLineBreak' && existing) {
      evt.preventDefault();
      const caret = range.collapsed ? range : this.removeRange(range, false);
      this.place(this.insertLineBreak(caret));
      this.markEdited();
      return;
    }
    if (type === 'insertParagraph') {
      if (!existing) return;
      evt.preventDefault();
      const caret = range.collapsed ? range : this.removeRange(range, false);
      const next = this.splitBlock(caret);
      if (next) this.place(next);
      this.markEdited();
      return;
    }
    if (type === 'insertFromDrop' || type === 'deleteByDrag') {
      if (existing) { evt.preventDefault(); this.setStatus(t('To move text, cut and paste it.')); }
      return;
    }
    if (/^insert(Text|ReplacementText|FromPaste|FromYank)$/.test(type)) {
      const text = (evt.data ?? evt.dataTransfer?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
      const inDeletion = !!elementOf(range.startContainer)?.closest('del.marginalia-rev');
      if (!this.trackChanges && range.collapsed && !inDeletion && type === 'insertText') return;
      if (!this.trackChanges && !existing && type === 'insertFromPaste') return;
      evt.preventDefault();
      const group = newGroupId();
      let caret = range.collapsed ? range : this.removeRange(range, false, group);
      text.split('\n').forEach((line, i) => {
        if (i > 0) {
          const next = existing ? this.splitBlock(caret) : null;
          if (next) caret = next;
          else { this.place(caret); document.execCommand('insertParagraph'); caret = sel.getRangeAt(0).cloneRange(); }
        }
        if (line) caret = this.trackChanges ? insertTracked(caret, line, this.meta(group)) : this.insertPlain(caret, line);
      });
      this.place(caret);
      this.markEdited();
      return;
    }
    if (type.startsWith('delete')) {
      if (range.collapsed) return;
      if (!this.trackChanges && !existing) return;
      const backward = /Backward/.test(type);
      const hasBreak = !!range.cloneContents().querySelector('br');
      if (range.toString() === '' && !hasBreak && !range.cloneContents().querySelector('img')) {
        // Only a paragraph boundary is selected: join the two paragraphs, as Word does.
        if (!existing) return;
        evt.preventDefault();
        const start = this.blockOf(range.startContainer);
        const end = this.blockOf(range.endContainer);
        const a = start && end && start !== end ? start : backward ? this.neighbourBlock(end ?? start!, -1) : start;
        const b = start && end && start !== end ? end : backward ? (end ?? start) : start && this.neighbourBlock(start, 1);
        if (a && b) { const caret = this.joinBlocks(a, b, this.trackChanges); if (caret) this.place(caret); }
        this.markEdited();
        return;
      }
      evt.preventDefault();
      this.place(this.removeRange(range, backward));
      this.markEdited();
    }
  }

  /** Deletes a range: struck through when tracking, removed otherwise. Paragraphs it spans are joined, as in Word. */
  private removeRange(range: Range, backward: boolean, group?: string): Range {
    const first = this.blockOf(range.startContainer);
    const last = this.blockOf(range.endContainer);
    const spanned = first && last && first !== last ? leafBlocks(this.editorEl).filter((b) => range.intersectsNode(b) && b !== first) : [];
    const breaks = Array.from(range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ? (range.commonAncestorContainer as Element).querySelectorAll('br') : []).filter((br) => range.intersectsNode(br) && !br.closest('[data-atom]'));
    let caret: Range;
    if (this.trackChanges) caret = markDeleted(range, this.meta(group), backward);
    else {
      caret = range.cloneRange();
      for (const { node, start, end } of textSlices(range)) {
        if (node.parentElement?.closest('[data-atom], del.marginalia-rev')) continue;
        node.deleteData(start, end - start);
      }
      caret.collapse(true);
    }
    for (const br of breaks) {
      if (!br.isConnected || br.closest('del.marginalia-rev')) continue;
      const own = br.closest<HTMLElement>('ins.marginalia-rev[data-own="1"]');
      if (!this.trackChanges || own) { br.remove(); if (own && !own.childNodes.length) own.remove(); continue; }
      const del = makeRevision('del', this.meta(group), true);
      br.replaceWith(del);
      del.append(br);
    }
    if (first && this.editorEl.contains(first)) {
      for (const block of spanned) if (block.isConnected && this.editorEl.contains(block)) this.joinBlocks(first, block, this.trackChanges);
    }
    return caret;
  }

  /** Shift+Enter: a line break inside the paragraph (w:br). */
  private insertLineBreak(caret: Range): Range {
    const br = createEl('br');
    const at = caret.cloneRange();
    const del = elementOf(at.startContainer)?.closest('del.marginalia-rev');
    if (del) { at.setStartAfter(del); at.collapse(true); }
    if (this.trackChanges) {
      const ins = makeRevision('ins', this.meta(), true);
      ins.append(br);
      at.insertNode(ins);
    } else at.insertNode(br);
    const block = this.blockOf(br);
    // A break at the very end needs a placeholder after it to show the new line.
    if (block && (block.lastChild === br || block.lastChild === br.parentElement)) block.append(createEl('br'));
    // Keep the caret right after the break (inside a tracked insertion), so typing continues on the new line.
    const result = document.createRange();
    result.setStartAfter(br);
    result.collapse(true);
    return result;
  }

  /** Enter: splits the paragraph at the caret, keeping it tied to its Word paragraph. */
  private splitBlock(caret: Range): Range | null {
    const block = this.blockOf(caret.startContainer);
    if (!block) return null;
    if (block.dataset.part) { this.setStatus(t('A footnote stays one paragraph here. To add paragraphs to it, use Word.')); return null; }
    if (block.matches('td, th')) { this.setStatus(t('To add a paragraph inside a table cell, use Word.')); return null; }
    const tail = document.createRange();
    tail.setStart(caret.startContainer, caret.startOffset);
    tail.setEnd(block, block.childNodes.length);
    const atEnd = !tail.toString().replace('¶', '') && !tail.cloneContents().querySelector('img');
    // Like Word: Enter at the end of a heading starts a normal paragraph.
    const fresh = atEnd && /^H[1-6]$/.test(block.tagName);
    const next = createEl((fresh ? 'p' : block.tagName.toLowerCase()) as keyof HTMLElementTagNameMap);
    if (fresh) next.dataset.newParagraph = '1';
    if (!fresh) for (const attr of Array.from(block.attributes)) if (!['data-comment-ids', 'title', 'contenteditable'].includes(attr.name)) next.setAttribute(attr.name, attr.value);
    if (!fresh && block.dataset.para === undefined) delete next.dataset.para;
    next.append(tail.extractContents());
    for (const el of [block, next]) if (!visibleText(el) && !el.querySelector('br, img')) el.append(createEl('br'));
    block.after(next);
    if (this.trackChanges) this.appendMark(block, 'ins', this.meta(), true);
    const result = document.createRange();
    result.setStart(next, 0);
    result.collapse(true);
    return result;
  }

  /**
   * Backspace at a paragraph's start (or Delete at its end): B continues A.
   * Pieces of one Word paragraph simply rejoin; two different Word paragraphs
   * get a join marker so Save can merge them (or, tracked, mark A's
   * paragraph mark deleted).
   */
  private joinBlocks(a: HTMLElement, b: HTMLElement, tracked: boolean): Range | null {
    if (a.closest('.marginalia-docx-notes') || b.closest('.marginalia-docx-notes')) { this.setStatus(t('Footnotes stay separate paragraphs. To join them, use Word.')); return null; }
    if (a.closest('td, th') !== b.closest('td, th')) { this.setStatus(t('Paragraphs in different table cells can’t be joined.')); return null; }
    if (a.closest('.marginalia-docx-locked') || b.closest('.marginalia-docx-locked')) return null;
    const point = document.createRange();
    const trailingBr = a.lastChild?.nodeName === 'BR' ? a.lastChild : null;
    if (trailingBr && !visibleText(a).endsWith('\n')) trailingBr.remove();
    for (const br of Array.from(b.childNodes).filter((n) => n.nodeName === 'BR' && n === b.lastChild && !visibleText(b))) br.remove();
    const ownSplit = Array.from(a.querySelectorAll<HTMLElement>(':scope > ins.marginalia-mark[data-own="1"]')).pop();
    const ia = a.dataset.para;
    const ib = b.dataset.para;
    if (ib === undefined || ia === ib) {
      // A new paragraph, or the other half of a split: its text simply continues A.
      ownSplit?.remove();
      point.selectNodeContents(a);
      point.collapse(false);
      a.append(...Array.from(b.childNodes));
      b.remove();
    } else if (ia === undefined) {
      point.setStart(b, 0);
      b.prepend(...Array.from(a.childNodes));
      point.setStart(b, a.childNodes.length);
      a.remove();
      point.selectNodeContents(b);
      point.collapse(true);
    } else {
      const restore = JSON.stringify({ tag: b.tagName.toLowerCase(), attrs: Array.from(b.attributes).map((x) => [x.name, x.value]) });
      const marker = tracked
        ? this.appendMark(a, 'del', this.meta(), true, ib)
        : a.createSpan({ cls: 'marginalia-join' });
      marker.dataset.join = ib;
      marker.dataset.restore = restore;
      if (!tracked) { marker.dataset.atom = 'join'; marker.contentEditable = 'false'; }
      point.setStartAfter(marker);
      point.collapse(true);
      marker.after(...Array.from(b.childNodes));
      b.remove();
    }
    if (!a.isConnected && !b.isConnected) return null;
    return point;
  }

  /** Undoes a join: the text after the marker becomes its own paragraph again. */
  private splitAtMarker(marker: HTMLElement): void {
    const block = this.blockOf(marker);
    if (!block) return;
    const { tag, attrs } = JSON.parse(marker.dataset.restore ?? '{"tag":"p","attrs":[]}') as { tag: string; attrs: [string, string][] };
    const next = createEl(tag as keyof HTMLElementTagNameMap);
    for (const [name, value] of attrs) next.setAttribute(name, value);
    const tail = document.createRange();
    tail.setStartAfter(marker);
    tail.setEnd(block, block.childNodes.length);
    next.append(tail.extractContents());
    marker.remove();
    block.after(next);
  }

  /** Lists in an existing document: a block's list setting, written as Word numbering on Save. */
  private toggleList(kind: 'bullet' | 'number'): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const blocks = leafBlocks(this.editorEl).filter((b) => range.intersectsNode(b) && !b.closest('[data-atom], .marginalia-docx-locked, td, th'));
    if (!blocks.length) { new Notice(t('Click into a paragraph first.')); return; }
    this.snapshot(true);
    const originalOf = (b: HTMLElement) => (b.tagName === 'LI' ? (b.parentElement?.tagName === 'OL' ? 'number' : 'bullet') : 'none');
    const current = (b: HTMLElement) => b.dataset.list ?? originalOf(b);
    const turnOff = blocks.every((b) => current(b) === kind);
    for (const b of blocks) {
      const want = turnOff ? 'none' : kind;
      if (want === originalOf(b)) delete b.dataset.list;
      else b.dataset.list = want;
    }
    this.editorEl.focus();
    this.markEdited();
  }

  /** Puts a new table, text box or picture after the paragraph you are in (existing documents). */
  private insertBlockAfterCaret(el: HTMLElement, focus: HTMLElement | null): void {
    const sel = window.getSelection();
    const anchorBlock = sel && sel.rangeCount ? this.blockOf(sel.getRangeAt(0).startContainer) : null;
    const anchor = anchorBlock?.closest('td, th') && !anchorBlock.matches('td, th') ? anchorBlock : (anchorBlock?.closest('table') as HTMLElement | null) ?? anchorBlock;
    this.snapshot(true);
    el.dataset.new = '1';
    if (anchor) anchor.after(el);
    else this.editorEl.append(el);
    const range = document.createRange();
    range.selectNodeContents(focus ?? el);
    range.collapse(!!focus);
    this.place(range);
    this.editorEl.focus();
    this.markEdited();
  }

  private insertPlain(caret: Range, text: string): Range {
    const at = caret.cloneRange();
    const del = elementOf(at.startContainer)?.closest('del.marginalia-rev');
    if (del) { at.setStartAfter(del); at.collapse(true); }
    const result = document.createRange();
    if (at.startContainer.nodeType === Node.TEXT_NODE) {
      (at.startContainer as Text).insertData(at.startOffset, text);
      result.setStart(at.startContainer, at.startOffset + text.length);
    } else {
      const node = document.createTextNode(text);
      at.insertNode(node);
      result.setStart(node, text.length);
    }
    result.collapse(true);
    return result;
  }

  private place(range: Range): void {
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  private markEdited(): void {
    this.dirty = true;
    this.setStatus(t('Unsaved changes'));
    window.clearTimeout(this.paneRefresh);
    this.paneRefresh = window.setTimeout(() => this.renderPane(), 200);
  }

  private snapshot(force: boolean, kind = 'edit'): void {
    const now = Date.now();
    if (!force && kind === this.lastSnapshot.kind && now - this.lastSnapshot.at < 1200) { this.lastSnapshot.at = now; return; }
    this.lastSnapshot = { at: now, kind: force ? '' : kind };
    this.undoStack.push(this.captureState());
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
  }

  private captureState(): EditorState {
    return {
      html: this.editorEl.innerHTML,
      caret: this.caretOffset(),
      decisions: [...this.decisions],
      comments: [...this.comments].map(([id, c]) => [id, { ...c }] as [string, WordComment]),
      deletedComments: [...this.deletedComments],
      replacedBlocks: this.replacedBlocks.map((block) => ({ kind: block.kind, indexes: [...block.indexes] })),
      draftComment: this.draftComment,
    };
  }

  private restoreState(state: EditorState): void {
    // Snapshots can hold pasted content: parse inertly and drop anything that could run (scripts, frames, on* handlers, javascript: links).
    this.editorEl.replaceChildren(inertFragment(state.html));
    this.decisions = new Map(state.decisions);
    this.comments = new Map(state.comments);
    this.deletedComments = new Set(state.deletedComments);
    this.replacedBlocks = state.replacedBlocks.map((block) => ({ kind: block.kind, indexes: [...block.indexes] }));
    this.draftComment = state.draftComment;
    this.setCaretOffset(state.caret);
    this.lastSnapshot = { at: 0, kind: '' };
    this.markEdited();
    this.renderPane();
  }

  private undo(): void {
    const previous = this.undoStack.pop();
    if (!previous) return;
    this.redoStack.push(this.captureState());
    this.restoreState(previous);
  }

  private redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.captureState());
    this.restoreState(next);
  }

  private caretOffset(): number {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !this.editorEl.contains(sel.getRangeAt(0).startContainer)) return -1;
    const range = document.createRange();
    range.setStart(this.editorEl, 0);
    range.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset);
    return range.toString().length;
  }

  private setCaretOffset(offset: number): void {
    if (offset < 0) return;
    let remaining = offset;
    const walker = document.createTreeWalker(this.editorEl, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (remaining <= node.length) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        this.place(range);
        return;
      }
      remaining -= node.length;
    }
  }

  // ---- Comments and changes pane ------------------------------------

  private reviewCounts(): { changes: number; comments: number } {
    const groups = new Set(Array.from(this.editorEl?.querySelectorAll<HTMLElement>(REV_SELECTOR) ?? []).map((el) => el.dataset.group));
    const formats = [...this.formatChanges.keys()].filter((id) => !this.decisions.has(id)).length;
    return { changes: groups.size + formats, comments: Array.from(this.comments.keys()).filter((id) => id !== this.draftComment).length };
  }

  private commentAnchor(id: string): HTMLElement | null {
    return Array.from(this.editorEl.querySelectorAll<HTMLElement>('span.marginalia-comment')).find((el) => el.dataset.commentId === id)
      ?? Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-comment-ids]')).find((el) => (el.dataset.commentIds ?? '').split(' ').includes(id)) ?? null;
  }

  private anchorComment(block: HTMLElement, id: string): void {
    const ids = new Set((block.dataset.commentIds ?? '').split(' ').filter(Boolean));
    ids.add(id);
    block.dataset.commentIds = [...ids].join(' ');
  }

  /** Wraps a range (clamped to its first paragraph) as a comment's highlighted text. */
  private wrapCommentRange(range: Range, id: string): boolean {
    const block = elementOf(range.startContainer)?.closest('p, h1, h2, h3, h4, h5, h6, li, td, th');
    if (!block || !this.editorEl.contains(block)) return false;
    const clamped = range.cloneRange();
    if (!block.contains(clamped.endContainer)) clamped.setEnd(block, block.childNodes.length);
    const slices = textSlices(clamped).filter(({ node }) => !node.parentElement?.closest('[data-atom]'));
    for (const { node, start, end } of slices.reverse()) {
      const span = document.createElement('span');
      span.className = 'marginalia-comment';
      span.dataset.commentId = id;
      wrapSlice(node, start, end, span);
    }
    return slices.length > 0;
  }

  private startComment(): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !this.editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      new Notice(t('Select the text you want to comment on.'));
      return;
    }
    if (sel.isCollapsed) {
      // Like Word: a comment at the cursor covers the word there.
      sel.modify('move', 'backward', 'word');
      sel.modify('extend', 'forward', 'word');
    }
    this.snapshot(true);
    const id = `n${newGroupId()}`;
    if (!this.wrapCommentRange(sel.getRangeAt(0), id)) { new Notice(t('Select some text to comment on.')); return; }
    this.comments.set(id, { author: this.authorName(), date: new Date().toISOString(), text: '' });
    this.draftComment = id;
    this.paneOpen = true;
    if (this.editorEl.contentEditable !== 'true') this.startEditing();
    this.renderPane();
  }

  private removeComment(id: string): void {
    this.snapshot(true);
    for (const span of Array.from(this.editorEl.querySelectorAll<HTMLElement>('span.marginalia-comment'))) {
      if (span.dataset.commentId === id) span.replaceWith(...Array.from(span.childNodes));
    }
    for (const el of Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-comment-ids]'))) {
      const ids = (el.dataset.commentIds ?? '').split(' ').filter((x) => x && x !== id);
      if (ids.length) el.dataset.commentIds = ids.join(' ');
      else delete el.dataset.commentIds;
    }
    this.editorEl.normalize();
    if (id.startsWith('w')) this.deletedComments.add(id.slice(1));
    const wasDraft = this.draftComment === id;
    this.comments.delete(id);
    if (wasDraft) this.draftComment = null;
    if (!wasDraft) this.markEdited();
    this.renderPane();
  }

  private resolveChange(group: string, accept: boolean): void {
    if (this.editorEl.contentEditable !== 'true') this.startEditing();
    this.snapshot(true);
    this.resolveGroupNow(group, accept);
    this.markEdited();
    this.renderPane();
  }

  private resolveGroupNow(group: string, accept: boolean): void {
    for (const mark of revisionsInGroup(this.editorEl, group).filter((el) => el.classList.contains('marginalia-mark'))) {
      const block = this.blockOf(mark);
      const next = block ? this.neighbourBlock(block, 1) : null;
      if (mark.dataset.wid) this.decisions.set(mark.dataset.wid, accept);
      const isIns = mark.tagName === 'INS';
      if (mark.dataset.join && mark.dataset.own) {
        // Your own tracked join: Accept keeps it joined; Reject splits the paragraphs again.
        if (accept) {
          const plain = createEl('span', { cls: 'marginalia-join' });
          plain.dataset.join = mark.dataset.join;
          plain.dataset.restore = mark.dataset.restore ?? '';
          plain.dataset.atom = 'join';
          plain.contentEditable = 'false';
          mark.replaceWith(plain);
        } else this.splitAtMarker(mark);
        continue;
      }
      mark.remove();
      // Rejecting an inserted break, or accepting a deleted one, joins the paragraphs.
      if (block && next && isIns !== accept) this.joinBlocks(block, next, false);
    }
    for (const el of revisionsInGroup(this.editorEl, group)) if (el.dataset.wid) this.decisions.set(el.dataset.wid, accept);
    resolveGroup(this.editorEl, group, accept);
  }

  private resolveFormat(id: string, accept: boolean): void {
    if (this.editorEl.contentEditable !== 'true') this.startEditing();
    this.snapshot(true);
    this.decisions.set(id, accept);
    this.markEdited();
    this.renderPane();
    this.setStatus(accept ? t('Formatting kept.') : t('Formatting change rejected. The original formatting returns when you save.'));
  }

  private resolveAll(accept: boolean): void {
    const groups = new Set(Array.from(this.editorEl.querySelectorAll<HTMLElement>(REV_SELECTOR)).map((el) => el.dataset.group ?? ''));
    const formats = [...this.formatChanges.keys()].filter((id) => !this.decisions.has(id));
    if (!groups.size && !formats.length) return;
    if (this.editorEl.contentEditable !== 'true') this.startEditing();
    this.snapshot(true);
    for (const group of groups) if (revisionsInGroup(this.editorEl, group).length) this.resolveGroupNow(group, accept);
    for (const id of formats) this.decisions.set(id, accept);
    this.markEdited();
    this.renderPane();
    this.setStatus(accept ? t('Accepted all changes.') : t('Rejected all changes.'));
  }

  private reveal(el: Element | null): void {
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.addClass('is-flash');
    window.setTimeout(() => el.removeClass('is-flash'), 1400);
  }

  /** Clicking marked text in the document brings up its card, as Word's balloons do. */
  private focusCardFor(node: Node | null): void {
    const el = node ? elementOf(node) : null;
    if (!el || !this.paneEl) return;
    const rev = el.closest<HTMLElement>(REV_SELECTOR);
    const comment = el.closest<HTMLElement>('span.marginalia-comment')?.dataset.commentId
      ?? el.closest<HTMLElement>('[data-comment-ids]')?.dataset.commentIds?.split(' ')[0];
    const key = rev ? `g:${rev.dataset.group}` : comment ? `c:${comment}` : '';
    if (!key) {
      // A paragraph with a formatting change brings up its card.
      const block = el.closest<HTMLElement>('[data-para]');
      const match = block && [...this.formatChanges].find(([id, f]) => !this.decisions.has(id) && f.key === paraKey(block.dataset.part, block.dataset.para!));
      if (match && this.paneOpen) {
        const card = Array.from(this.paneEl.querySelectorAll<HTMLElement>('.marginalia-docx-card')).find((c) => c.dataset.key === `f:${match[0]}`);
        if (card) { card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); this.reveal(card); }
      }
      return;
    }
    if (!this.paneOpen) { this.paneOpen = true; this.renderPane(); }
    const card = Array.from(this.paneEl.querySelectorAll<HTMLElement>('.marginalia-docx-card')).find((c) => c.dataset.key === key);
    if (card) { card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); this.reveal(card); }
  }

  private renderPane(): void {
    if (!this.paneEl || !this.editorEl) return;
    const counts = this.reviewCounts();
    const summary = [counts.changes ? `${counts.changes} tracked change${counts.changes === 1 ? '' : 's'}` : '', counts.comments ? `${counts.comments} comment${counts.comments === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
    this.previewNoteEl?.setText(summary ? t("Quick preview · {0}", summary) : t('Quick preview'));
    this.paneBtn?.toggleClass('is-active', this.paneOpen);
    this.paneBtn?.setAttr('aria-pressed', String(this.paneOpen));
    this.paneEl.toggle(this.paneOpen);
    if (!this.paneOpen) return;
    const scroll = this.paneEl.scrollTop;
    // Redrawing removes the button that was just clicked; keep the keyboard in the document, as Word does.
    const hadFocus = this.paneEl.contains(document.activeElement) && !document.activeElement?.matches('textarea');
    this.paneEl.empty();
    const head = this.paneEl.createDiv({ cls: 'marginalia-docx-pane-head' });
    head.createEl('h3', { text: t('Comments and changes') });
    const close = head.createEl('button', { cls: 'marginalia-docx-status-icon-btn', attr: { 'aria-label': t('Close comments and changes'), title: t('Close') } });
    setIcon(close, 'x');
    close.onclick = () => { this.paneOpen = false; this.renderPane(); };
    if (counts.changes) {
      const all = this.paneEl.createDiv({ cls: 'marginalia-docx-pane-actions' });
      all.createEl('button', { text: t('Accept all') }).onclick = () => this.resolveAll(true);
      all.createEl('button', { text: t('Reject all') }).onclick = () => this.resolveAll(false);
    }

    type Item = { anchor: Element | null; render: (card: HTMLElement) => void; key: string };
    const items: Item[] = [];
    const groups = new Map<string, HTMLElement[]>();
    for (const el of Array.from(this.editorEl.querySelectorAll<HTMLElement>(REV_SELECTOR))) {
      const group = el.dataset.group ?? '';
      groups.set(group, [...(groups.get(group) ?? []), el]);
    }
    for (const [group, els] of groups) items.push({ anchor: els[0], key: `g:${group}`, render: (card) => this.renderChangeCard(card, group, els) });
    for (const [id, change] of this.formatChanges) {
      if (this.decisions.has(id)) continue;
      const [part, index] = change.key.split('|');
      const anchor = Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-para]')).find((b) => b.dataset.para === index && (b.dataset.part ?? DOC_PART) === part) ?? null;
      items.push({ anchor, key: `f:${id}`, render: (card) => this.renderFormatCard(card, id, change) });
    }
    for (const [id, comment] of this.comments) items.push({ anchor: this.commentAnchor(id), key: `c:${id}`, render: (card) => this.renderCommentCard(card, id, comment) });
    items.sort((a, b) => {
      if (!a.anchor || !b.anchor) return a.anchor ? -1 : b.anchor ? 1 : 0;
      if (a.anchor === b.anchor) return 0;
      return a.anchor.compareDocumentPosition(b.anchor) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    if (!items.length) this.paneEl.createEl('p', { cls: 'marginalia-docx-pane-empty', text: t('No comments or tracked changes. Turn on Track changes to mark your edits, or select text and add a comment.') });
    for (const item of items) {
      const card = this.paneEl.createDiv({ cls: 'marginalia-docx-card' });
      card.dataset.key = item.key;
      card.tabIndex = 0;
      card.onclick = (evt) => { if (!(evt.target as Element).closest('button, textarea')) this.reveal(item.anchor); };
      item.render(card);
    }
    this.paneEl.scrollTop = scroll;
    if (hadFocus && !this.paneEl.querySelector('textarea')) this.editorEl.focus({ preventScroll: true });
  }

  private cardHead(card: HTMLElement, author: string, date: string): void {
    const head = card.createDiv({ cls: 'marginalia-docx-card-head' });
    head.createEl('strong', { text: t(author) });
    const when = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    if (when) head.createSpan({ cls: 'marginalia-docx-card-date', text: t(when) });
  }

  private renderChangeCard(card: HTMLElement, group: string, els: HTMLElement[]): void {
    const first = els[0];
    const ai = first.dataset.suggestion;
    if (ai) card.addClass('is-ai');
    this.cardHead(card, first.dataset.author ?? t('Unknown author'), first.dataset.date ?? '');
    if (first.classList.contains('marginalia-mark')) {
      card.createDiv({ cls: 'marginalia-docx-card-kind', text: first.tagName === 'INS' ? t('New paragraph') : t('Paragraphs joined') });
      const actions = card.createDiv({ cls: 'marginalia-docx-card-actions' });
      actions.createEl('button', { text: t('Accept'), cls: 'mod-cta' }).onclick = () => this.resolveChange(group, true);
      actions.createEl('button', { text: t('Reject') }).onclick = () => this.resolveChange(group, false);
      return;
    }
    const deleted = els.filter((el) => el.tagName === 'DEL').map((el) => el.textContent).join('');
    const inserted = els.filter((el) => el.tagName === 'INS').map((el) => el.textContent).join('');
    if (ai) {
      if (first.dataset.category) card.createDiv({ cls: 'marginalia-docx-card-kind', text: t(first.dataset.category) });
      if (first.dataset.reason) card.createEl('p', { text: t(first.dataset.reason) });
      if (first.dataset.rule) card.createEl('p', { cls: 'marginalia-docx-card-rule', text: t("Rule: {0}", first.dataset.rule) });
    } else {
      card.createDiv({ cls: 'marginalia-docx-card-kind', text: deleted && inserted ? t('Replaced') : inserted ? t('Inserted') : t('Deleted') });
    }
    const body = card.createDiv({ cls: 'marginalia-docx-card-text' });
    if (deleted) body.createEl('del', { text: t(deleted) });
    if (inserted) body.createEl('ins', { text: t(inserted) });
    const actions = card.createDiv({ cls: 'marginalia-docx-card-actions' });
    actions.createEl('button', { text: t('Accept'), cls: 'mod-cta' }).onclick = () => this.resolveChange(group, true);
    actions.createEl('button', { text: t('Reject') }).onclick = () => this.resolveChange(group, false);
    if (ai) {
      actions.createEl('button', { text: t('Edit') }).onclick = () => {
        body.empty();
        if (deleted) body.createEl('del', { text: t(deleted) });
        const input = body.createEl('textarea', { attr: { 'aria-label': t('Suggested text'), rows: '3' } });
        input.value = inserted;
        actions.empty();
        actions.createEl('button', { text: t('Use this text'), cls: 'mod-cta' }).onclick = () => this.editSuggestion(group, els, input.value);
        actions.createEl('button', { text: t('Cancel') }).onclick = () => this.renderPane();
        input.focus();
      };
    }
  }

  private renderFormatCard(card: HTMLElement, id: string, change: FormatChange): void {
    this.cardHead(card, change.author, change.date);
    card.createDiv({ cls: 'marginalia-docx-card-kind', text: change.kind === 'paragraph' ? t('Formatted paragraph') : t('Formatted text') });
    if (change.text.trim()) card.createDiv({ cls: 'marginalia-docx-card-quote', text: t("On: “{0}”", change.text.length > 80 ? `${change.text.slice(0, 80)}…` : change.text) });
    const actions = card.createDiv({ cls: 'marginalia-docx-card-actions' });
    actions.createEl('button', { text: t('Accept'), cls: 'mod-cta' }).onclick = () => this.resolveFormat(id, true);
    actions.createEl('button', { text: t('Reject') }).onclick = () => this.resolveFormat(id, false);
  }

  private editSuggestion(group: string, els: HTMLElement[], text: string): void {
    this.snapshot(true);
    const ins = els.filter((el) => el.tagName === 'INS');
    if (ins.length) {
      ins[0].textContent = text;
      for (const extra of ins.slice(1)) extra.remove();
      if (!text) ins[0].remove();
    } else if (text) {
      const last = els[els.length - 1];
      const el = makeRevision('ins', { author: last.dataset.author ?? AI_AUTHOR, date: new Date().toISOString(), group, data: { suggestion: last.dataset.suggestion ?? '', reason: last.dataset.reason ?? '', rule: last.dataset.rule ?? '', category: last.dataset.category ?? '' } }, true);
      el.textContent = text;
      last.after(el);
    }
    this.markEdited();
    this.renderPane();
  }

  private renderCommentCard(card: HTMLElement, id: string, comment: WordComment): void {
    card.addClass('is-comment');
    if (comment.author === AI_AUTHOR) card.addClass('is-ai');
    this.cardHead(card, comment.author, comment.date);
    if (comment.category) card.createDiv({ cls: 'marginalia-docx-card-kind', text: t(comment.category) });
    if (this.draftComment === id) {
      const input = card.createEl('textarea', { attr: { 'aria-label': t('Comment'), rows: '3', placeholder: t('Add a comment') } });
      input.value = comment.text;
      const actions = card.createDiv({ cls: 'marginalia-docx-card-actions' });
      const post = actions.createEl('button', { text: t('Comment'), cls: 'mod-cta' });
      post.onclick = () => {
        if (!input.value.trim()) { this.removeComment(id); return; }
        comment.text = input.value.trim();
        this.draftComment = null;
        this.markEdited();
        this.renderPane();
      };
      actions.createEl('button', { text: t('Cancel') }).onclick = () => this.removeComment(id);
      input.addEventListener('keydown', (evt) => { if ((evt.metaKey || evt.ctrlKey) && evt.key === 'Enter') post.click(); });
      window.setTimeout(() => input.focus(), 0);
      return;
    }
    const anchor = this.commentAnchor(id);
    const quoted = anchor ? (anchor.matches('span.marginalia-comment')
      ? Array.from(this.editorEl.querySelectorAll<HTMLElement>('span.marginalia-comment')).filter((el) => el.dataset.commentId === id).map((el) => el.textContent).join('')
      : visibleText(anchor)).trim() : '';
    if (quoted) card.createDiv({ cls: 'marginalia-docx-card-quote', text: t("On: “{0}”", quoted.length > 80 ? `${quoted.slice(0, 80)}…` : quoted) });
    card.createEl('p', { cls: 'marginalia-docx-card-comment', text: t(comment.text) });
    if (comment.rule) card.createEl('p', { cls: 'marginalia-docx-card-rule', text: t("Rule: {0}", comment.rule) });
    if (!anchor) card.createEl('p', { cls: 'marginalia-docx-card-note', text: comment.author === AI_AUTHOR ? t('Could not find this passage on the page.') : t('Attached to a part of the document not shown here.') });
    const actions = card.createDiv({ cls: 'marginalia-docx-card-actions' });
    if (comment.author === AI_AUTHOR && quoted && this.file) {
      // From the problem straight to its fix: only this passage is rewritten, and it comes back as a tracked change here.
      const fix = actions.createEl('button', { text: t('Fix this passage'), cls: 'mod-cta' });
      fix.setAttr('title', t('Rewrites only this passage, as a change you accept or reject.'));
      fix.onclick = () => void this.fixCommentedPassage(id, comment, quoted, fix);
    }
    actions.createEl('button', { text: comment.author === AI_AUTHOR ? t('Dismiss') : t('Delete') }).onclick = () => this.removeComment(id);
  }

  /** Saves first so the agent reads what is on the page, then asks for a rewrite of only this passage. */
  private async fixCommentedPassage(id: string, comment: WordComment, passage: string, button: HTMLButtonElement): Promise<void> {
    const file = this.file;
    if (!file) return;
    button.disabled = true;
    try {
      const copy = await fixingCopyFor(this.app, file.path, { create: false });
      if (copy && !copy.isCopy) {
        // An original opened directly: the fix goes into an exact copy instead (keep originals).
        if (this.dirty) { new Notice(t('Save or undo your edits first; the fix is made in a copy of the saved file.'), 8000); return; }
        const made = await fixingCopyFor(this.app, file.path, { create: true });
        if (!made) return;
        announceCopy(made);
        await showDocumentSuggestions(this.app, made.vaultPath, [{ id: id.replace(/^s/, ''), category: comment.category ?? t('Needs judgment'), reason: comment.text, rule: comment.rule, original: passage, replacement: passage }]);
        await requestPassageFix(this.app, { documentPath: made.vaultPath, passage, problem: comment.text, rule: comment.rule, anchorId: id.replace(/^s/, '') });
        return;
      }
      if (this.dirty && !(await this.save(file))) return;
      await requestPassageFix(this.app, { documentPath: file.path, passage, problem: comment.text, rule: comment.rule, anchorId: id.replace(/^s/, '') });
      this.setStatus(t('Asked Marginalia for a fix to this passage. It will appear here as a change to accept or reject.'));
    } finally {
      button.disabled = false;
    }
  }

  // ---- AI review suggestions and rule findings ----------------------

  /** Shows AI suggestions as tracked changes by "Marginalia AI"; findings needing judgment become comments. */
  async setReviewSuggestions(suggestions: DocumentSuggestion[]): Promise<void> {
    await this.loaded;
    if (!this.editorEl) return;
    if (this.editorEl.contentEditable !== 'true') this.startEditing();
    this.snapshot(true);
    let placed = 0;
    let missing = 0;
    for (const suggestion of suggestions) {
      if (this.suggestionPresent(suggestion.id)) continue;
      if (this.placeSuggestion(suggestion)) {
        placed++;
        // A fix answers judgment comments ("fix-<id>" for comment "s<id>"; a batch fix of overlapping passages is "fix-<id>~<id>"): the change replaces them.
        const answered = suggestion.id.startsWith('fix-') ? suggestion.id.slice(4).split('~').map((id) => `s${id}`) : [];
        for (const id of answered) if (this.comments.has(id)) this.removeComment(id);
      }
      else missing++;
    }
    if (this.file) cacheDocumentSuggestions(this.absolutePathFor(this.file), []);
    if (placed) this.markEdited();
    this.paneOpen = true;
    this.renderPane();
    this.setStatus(`${placed} suggestion${placed === 1 ? '' : 's'} from Marginalia AI marked in the document.${missing ? ` ${missing} couldn’t be matched to the text and are listed in the pane.` : ''} Accept or reject each one.`);
    this.reveal(this.editorEl.querySelector('[data-suggestion], span.marginalia-comment[data-comment-id^="s"]'));
  }

  /** Opens a suggestion's place in the document (used when a report finding is clicked). */
  revealSuggestion(id: string): boolean {
    const el = Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-suggestion]')).find((x) => x.dataset.suggestion === id) ?? this.commentAnchor(`s${id}`);
    this.paneOpen = true;
    this.renderPane();
    if (!el) return this.comments.has(`s${id}`);
    this.reveal(el);
    this.focusCardFor(el);
    return true;
  }

  /** Finds a quoted passage on the page and brings it into view. */
  async revealPassage(text: string): Promise<boolean> {
    await this.loaded;
    const quote = text.trim();
    const range = findVisible(this.editorEl, quote)[0] ?? findVisible(this.editorEl, quote.slice(0, 80))[0];
    if (!range) return false;
    const block = elementOf(range.startContainer)?.closest('p, h1, h2, h3, h4, h5, h6, li, td, th') ?? null;
    this.place(range);
    this.reveal(block);
    return true;
  }

  private suggestionPresent(id: string): boolean {
    return Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-suggestion]')).some((x) => x.dataset.suggestion === id) || this.comments.has(`s${id}`);
  }

  private placeSuggestion(suggestion: DocumentSuggestion): boolean {
    const blockOf = (node: Node) => elementOf(node)?.closest('p, h1, h2, h3, h4, h5, h6, li, td, th');
    const ranges = findVisible(this.editorEl, suggestion.original).filter((range) => {
      const start = blockOf(range.startContainer);
      return !!start && start === blockOf(range.endContainer) && !start.closest('[data-atom], .marginalia-docx-locked');
    });
    const needsJudgment = !suggestion.replacement || suggestion.replacement === suggestion.original;
    if (ranges.length !== 1 || needsJudgment) {
      const id = `s${suggestion.id}`;
      const extra = ranges.length === 1 || needsJudgment ? '' : `
Suggested: “${suggestion.original}” → “${suggestion.replacement}”`;
      this.comments.set(id, { author: AI_AUTHOR, date: new Date().toISOString(), text: `${suggestion.reason}${extra}`, category: suggestion.category, rule: suggestion.rule });
      if (ranges.length === 1) this.wrapCommentRange(ranges[0], id);
      return ranges.length === 1;
    }
    const meta: RevisionMeta = {
      author: AI_AUTHOR,
      date: new Date().toISOString(),
      group: `s-${suggestion.id}`,
      data: { suggestion: suggestion.id, reason: suggestion.reason ?? '', rule: suggestion.rule ?? '', category: suggestion.category ?? '' },
    };
    const caret = markDeleted(ranges[0], meta, false);
    insertTracked(caret, suggestion.replacement, meta);
    return true;
  }

  // ---- Saving into the original file --------------------------------

  /**
   * A block's text by Word paragraph. Usually one segment; a join marker
   * starts a new segment that belongs to the joined paragraph.
   */
  private segmentsOf(block: HTMLElement): { para?: string; part: string; units: (Text | HTMLBRElement)[]; join?: HTMLElement }[] {
    const segments: { para?: string; part: string; units: (Text | HTMLBRElement)[]; join?: HTMLElement }[] = [{ para: block.dataset.para, part: block.dataset.part ?? DOC_PART, units: [] }];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const units = new Set(textUnits(block));
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeType === Node.ELEMENT_NODE && (node as Element).matches('[data-join]')) {
        segments.push({ para: (node as HTMLElement).dataset.join, part: DOC_PART, units: [], join: node as HTMLElement });
        continue;
      }
      if (units.has(node as Text)) segments[segments.length - 1].units.push(node as Text | HTMLBRElement);
    }
    return segments;
  }

  /** Describes the page's edits as a patch to the original Word file (see docxPatch.ts). */
  private buildPatch() {
    type Piece = { block: HTMLElement; read: ReturnType<MarginaliaDocxEditorView['readPiece']>; startsBlock: boolean; spans: Map<string, { start: number; end: number }> };
    const pieces = new Map<string, Piece[]>();
    const joins: { into: number; from: number; tracked: boolean; author?: string }[] = [];
    const newParagraphs: Record<string, unknown>[] = [];
    let last: { index: number; piece: number } = { index: -1, piece: 0 };
    const doneTables = new Set<Element>();
    const imageOf = (img: HTMLImageElement) => this.imageRunFor(img);
    for (const block of leafBlocks(this.editorEl)) {
      if (block.closest('[data-atom], .marginalia-docx-locked')) continue;
      const table = block.closest('table');
      if (table && !table.querySelector('[data-para]')) {
        // A new table: written whole, as plain cell text.
        if (!doneTables.has(table)) {
          doneTables.add(table);
          const rows = Array.from(table.querySelectorAll('tr')).map((tr) => Array.from(tr.querySelectorAll('td, th')).map((cell) => visibleText(cell).trim()));
          newParagraphs.push({ after: last.index, afterPiece: last.piece, bodyBlock: true, text: '', table: rows });
        }
        continue;
      }
      const segments = this.segmentsOf(block);
      segments.forEach((segment, i) => {
        const spans = new Map<string, { start: number; end: number }>();
        const read = this.readPiece(segment.units, block, spans);
        if (segment.para === undefined) {
          if (i > 0) return;
          const tag = block.tagName.toLowerCase();
          const tracked = this.trackChanges || !!block.previousElementSibling?.querySelector(':scope > ins.marginalia-mark[data-own="1"]');
          if (read.final.trim() || spans.size || block.dataset.newParagraph === '1') {
            newParagraphs.push({
              after: last.index, afterPiece: last.piece, bodyBlock: true, text: read.final, tracked,
              heading: /^h[1-6]$/.test(tag) ? Number(tag[1]) : undefined,
              listItem: tag === 'li',
              props: this.blockProps(block, true),
              formats: this.formatDelta('', '', read.final, read.styles),
              comments: [...spans].filter(([id]) => this.isNewComment(id)).map(([id, span]) => ({ id, ...span })),
            });
          }
          for (const img of Array.from(block.querySelectorAll<HTMLImageElement>('img'))) {
            const image = imageOf(img);
            if (image) newParagraphs.push({ after: last.index, afterPiece: last.piece, bodyBlock: true, text: '', tracked, image: { base64: image.imageBase64, format: image.imageFormat, widthPx: image.imageWidthPx, heightPx: image.imageHeightPx } });
          }
          return;
        }
        const key = paraKey(segment.part, segment.para);
        const list = pieces.get(key) ?? [];
        if (segment.join && i > 0) {
          const into = segments[i - 1].para;
          if (into === undefined || segments[i - 1].part !== DOC_PART) throw new Error(t('Two paragraphs were joined in a way that can’t be saved. Undo the join and try again.'));
          joins.push({ into: Number(into), from: Number(segment.para), tracked: segment.join.matches('del.marginalia-rev'), author: segment.join.dataset.author });
        }
        list.push({ block, read, startsBlock: i === 0, spans });
        pieces.set(key, list);
        if (segment.part === DOC_PART) last = { index: Number(segment.para), piece: list.length - 1 };
      });
    }
    const missing = [...this.loadedParas].filter((index) => !pieces.has(paraKey(DOC_PART, index)));
    const replaced = new Set(this.replacedBlocks.flatMap((block) => block.indexes.map(String)));
    if (missing.some((index) => !replaced.has(index)) || [...replaced].some((index) => !missing.includes(index))) throw new Error(t('A paragraph was removed in a way that can’t be saved. Use Undo to bring it back, then delete its text instead.'));

    const paragraphs = [];
    for (const [key, list] of pieces) {
      const [part, indexText] = key.split('|');
      const index = Number(indexText);
      const original = list[0].block.dataset.para === indexText && (list[0].block.dataset.part ?? DOC_PART) === part
        ? list[0].block.dataset.orig ?? ''
        : (Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-join]')).find((m) => m.dataset.join === indexText) ? (JSON.parse(this.joinRestore(indexText)) as { orig?: string }).orig ?? '' : '');
      let base = '';
      let final = '';
      const tracked: TrackedEdit[] = [];
      const styles: CharStyle[] = [];
      const splits: { at: number; tracked: boolean }[] = [];
      const comments: { id: string; start: number; end: number }[] = [];
      const pieceProps: (Record<string, unknown> | null)[] = [];
      list.forEach((piece, i) => {
        if (i > 0) splits.push({ at: final.length, tracked: !!list[i - 1].block.querySelector(':scope > ins.marginalia-mark[data-own="1"]') });
        for (const op of piece.read.tracked) tracked.push({ ...op, start: op.start + base.length, end: op.end === undefined ? undefined : op.end + base.length });
        for (const [id, span] of piece.spans) if (this.isNewComment(id)) comments.push({ id, start: span.start + final.length, end: span.end + final.length });
        base += piece.read.base;
        final += piece.read.final;
        styles.push(...piece.read.styles);
        pieceProps.push(piece.startsBlock ? this.blockProps(piece.block, false) : null);
      });
      const decisions = [...this.decisions].filter(([wid]) => this.widPara.get(wid) === key).map(([id, accept]) => ({ id, accept }));
      const formats = this.formatDelta(key, original, final, styles);
      const hasProps = pieceProps.some((x) => x && Object.keys(x).length);
      const joined = joins.some((j) => j.into === index || j.from === index) && part === DOC_PART;
      if (base === original && final === original && !tracked.length && !decisions.length && !formats.length && !comments.length && !splits.length && !hasProps && !joined) continue;
      paragraphs.push({ part, index, original, decisions, base, tracked, final, formats, comments, splits, pieceProps: hasProps ? pieceProps : undefined });
    }
    const newComments = [...this.comments].filter(([id]) => this.isNewComment(id) && this.commentAnchor(id)).map(([id, c]) => ({
      id,
      author: c.author,
      date: c.date,
      text: c.author === AI_AUTHOR && c.rule ? `${c.text}\nRule: ${c.rule}` : c.text,
    }));
    const deleteComments = [...this.deletedComments];
    const replacedBlocks = this.replacedBlocks.map((block) => ({ kind: block.kind, indexes: [...block.indexes] }));
    const empty = !paragraphs.length && !newParagraphs.length && !newComments.length && !deleteComments.length && !joins.length && !replacedBlocks.length;
    return { paragraphs, newParagraphs, replacedBlocks, newComments, deleteComments, joins, empty };
  }

  private joinRestore(index: string): string {
    const marker = Array.from(this.editorEl.querySelectorAll<HTMLElement>('[data-join]')).find((m) => m.dataset.join === index);
    const restore = JSON.parse(marker?.dataset.restore || '{"attrs":[]}') as { attrs: [string, string][] };
    return JSON.stringify({ orig: restore.attrs.find(([name]) => name === 'data-orig')?.[1] ?? '' });
  }

  /** Paragraph properties the page changed: line spacing, list, text box. */
  private blockProps(block: HTMLElement, isNew: boolean): Record<string, unknown> {
    const props: Record<string, unknown> = {};
    if (block.style.lineHeight) props.lineSpacing = parseFloat(block.style.lineHeight) || null;
    if (block.dataset.list) props.list = block.dataset.list;
    if (isNew && block.matches('div.marginalia-docx-textbox')) props.textbox = true;
    return props;
  }

  private isNewComment(id: string): boolean {
    const c = this.comments.get(id);
    return !id.startsWith('w') && !!c?.text && this.draftComment !== id;
  }

  /** Reads one segment: its text before/after tracked edits, the tracked edits, and each character's style. */
  private readPiece(units: (Text | HTMLBRElement)[], block: HTMLElement, spans: Map<string, { start: number; end: number }>) {
    let base = '';
    let final = '';
    const tracked: TrackedEdit[] = [];
    const styles: CharStyle[] = [];
    for (const unit of units) {
      if (unit.parentElement?.closest('[data-atom]')) continue;
      const isText = unit.nodeType === Node.TEXT_NODE;
      const text = isText ? (unit as Text).data : '\n';
      if (!text) continue;
      const rev = (isText ? unit.parentElement : (unit as Element))?.closest<HTMLElement>(REV_SELECTOR);
      const own = rev && block.contains(rev) && rev.dataset.own === '1' ? rev : null;
      if (rev && rev.tagName === 'DEL') {
        if (!own) continue; // someone else's deletion is not visible text
        const prev = tracked[tracked.length - 1];
        const start = base.length;
        if (prev && prev.type === 'del' && prev.end === start && prev.author === own.dataset.author) prev.end = start + text.length;
        else tracked.push({ type: 'del', start, end: start + text.length, author: own.dataset.author });
        base += text;
        continue;
      }
      const commentId = unit.parentElement?.closest<HTMLElement>('span.marginalia-comment')?.dataset.commentId;
      if (commentId) {
        const span = spans.get(commentId);
        spans.set(commentId, { start: span ? span.start : final.length, end: final.length + text.length });
      }
      const style = isText ? this.computeRunStyle(unit as Text, block) : {};
      for (let i = 0; i < text.length; i++) styles.push(style);
      if (own) {
        const prev = tracked[tracked.length - 1];
        const at = base.length;
        if (prev && prev.type === 'ins' && prev.start === at && prev.author === own.dataset.author) prev.text = (prev.text ?? '') + text;
        else tracked.push({ type: 'ins', start: at, text, author: own.dataset.author });
      } else base += text;
      final += text;
    }
    return { base, final, tracked, styles };
  }

  /** Formatting the person changed, as spans over the final text. Untouched text yields nothing. */
  private formatDelta(key: string, original: string, final: string, styles: CharStyle[]) {
    const before = this.originalStyles.get(key) ?? [];
    const wanted: string[] = new Array<string>(final.length).fill('');
    const compare = (page: CharStyle, was: CharStyle | undefined) => {
      const change: Record<string, unknown> = {};
      if (!!page.bold !== !!was?.bold) change.bold = !!page.bold;
      if (!!page.italics !== !!was?.italics) change.italics = !!page.italics;
      if (!!page.underline !== !!was?.underline) change.underline = !!page.underline;
      if (page.font) change.font = page.font;
      if (page.sizePt) change.sizePt = page.sizePt;
      if (page.color) change.color = page.color;
      return Object.keys(change).length ? JSON.stringify(change) : '';
    };
    let o = 0;
    let f = 0;
    for (const op of diffText(original, final)) {
      if (op.type === 'delete') { o += op.text.length; continue; }
      for (let k = 0; k < op.text.length; k++, f++) {
        // New text inherits the formatting of the text before it, as typing in Word does.
        const was = op.type === 'equal' ? before[o + k] : before[o - 1] ?? before[o];
        if (styles[f]) wanted[f] = compare(styles[f], was);
      }
      if (op.type === 'equal') o += op.text.length;
    }
    const spans: ({ start: number; end: number } & Partial<CharStyle>)[] = [];
    for (let i = 0; i < wanted.length;) {
      if (!wanted[i]) { i++; continue; }
      let j = i;
      while (j < wanted.length && wanted[j] === wanted[i]) j++;
      spans.push({ start: i, end: j, ...(JSON.parse(wanted[i]) as Record<string, unknown>) });
      i = j;
    }
    return spans;
  }

  private setStatus(text: string, isError = false): void {
    if (!this.statusEl) return;
    this.statusEl.setText(t(text));
    this.statusEl.toggleClass('marginalia-docx-status-error', isError);
  }

  private updateFileLocation(file: TFile | null = this.file): void {
    if (!this.locationEl || !file) return;
    const absolutePath = this.absolutePathFor(file);
    this.locationEl.setText(t("Saved in {0}", path.dirname(absolutePath)));
    this.locationEl.setAttr('title', t(absolutePath));
  }

  private absolutePathFor(file: TFile): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The Word document editor requires the desktop app (local filesystem vault).'));
    return adapter.getFullPath(file.path);
  }

  private vaultBasePath(): string {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error(t('The Word document editor requires the desktop app (local filesystem vault).'));
    return adapter.getBasePath();
  }

  /**
   * Runs doc-tools.cjs through runDocToolsForPlugin: in an Electron utility
   * process (Obsidian's own Node, docToolsUtility.ts), so no Node.js install
   * is needed; an installed Node is the fallback outside Obsidian's window.
   * Spawning Obsidian's binary with ELECTRON_RUN_AS_NODE does not work: its
   * RunAsNode fuse is off (verified live on macOS).
   */
  private runDocTools<T = Record<string, unknown>>(subcommand: string, args: Record<string, unknown>): Promise<T> {
    return runDocToolsForPlugin<T>(this.plugin, subcommand, args);
  }
}

const REVIEW_CHECKS = [
  ['clarity', 'Make unclear passages easier to understand'],
  ['meeting-readiness', 'Make the document ready to use in a meeting'],
  ['actions', 'Find missing owners, decisions, and next steps'],
  ['claims', 'Flag vague or unsupported claims'],
  ['rules', 'Check against supplied style guides, templates, policies and rules'],
  ['tone', 'Tighten tone and remove unnecessary words'],
] as const;

class DocxReviewModal extends Modal {
  private checks = new Set<string>();
  private selectedSkillPaths = new Set<string>();
  private customInstructions = '';
  private presetSelect!: HTMLSelectElement;
  private optionsEl!: HTMLElement;

  constructor(
    private plugin: MarginaliaPlugin,
    private file: TFile,
    private selectionText: string,
    private skills: SkillInfo[],
    private onReview: (prompt: string) => void,
  ) {
    super(plugin.app);
    const presets = plugin.settings.docxReviewPresets ?? [];
    const preferred = presets.find((preset) => preset.isDefault) ?? presets[0];
    if (preferred) this.loadPreset(preferred);
    else REVIEW_CHECKS.forEach(([id]) => this.checks.add(id));
  }

  onOpen(): void {
    this.modalEl.addClass('marginalia-docx-review-modal');
    this.titleEl.setText(t('Review this document'));
    this.contentEl.createEl('p', {
      cls: 'marginalia-docx-review-intro',
      text: t('Choose what matters. AI will propose before-and-after edits; you decide which changes to keep.'),
    });

    const presets = this.plugin.settings.docxReviewPresets ?? [];
    if (presets.length > 0) {
      const presetRow = this.contentEl.createDiv({ cls: 'marginalia-docx-review-preset-row' });
      presetRow.createEl('label', { text: t('Saved setup') });
      this.presetSelect = presetRow.createEl('select');
      this.presetSelect.createEl('option', { text: t('Choose a saved setup'), value: '' });
      for (const preset of presets) this.presetSelect.createEl('option', { text: t(preset.name), value: preset.id });
      this.presetSelect.onchange = () => {
        const preset = presets.find((item) => item.id === this.presetSelect.value);
        if (preset) {
          this.loadPreset(preset);
          this.renderOptions();
        }
      };
    }

    this.optionsEl = this.contentEl.createDiv();
    this.renderOptions();
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container marginalia-docx-review-actions' });
    const saveBtn = actions.createEl('button', { text: t('Save setup') });
    saveBtn.onclick = () => void this.savePreset();
    const cancelBtn = actions.createEl('button', { text: t('Cancel') });
    cancelBtn.onclick = () => this.close();
    const reviewBtn = actions.createEl('button', { text: t('Start review'), cls: 'mod-cta' });
    reviewBtn.onclick = () => {
      if (this.checks.size === 0 && this.selectedSkillPaths.size === 0 && !this.customInstructions.trim()) {
        new Notice(t('Choose at least one review goal, skill, or instruction.'));
        return;
      }
      this.onReview(this.buildPrompt());
      this.close();
    };
  }

  private renderOptions(): void {
    this.optionsEl.empty();
    this.optionsEl.createEl('h3', { text: t('What should AI review?') });
    const checks = this.optionsEl.createDiv({ cls: 'marginalia-docx-review-checks' });
    for (const [id, label] of REVIEW_CHECKS) {
      const row = checks.createEl('label');
      const input = row.createEl('input', { attr: { type: 'checkbox' } });
      input.checked = this.checks.has(id);
      input.onchange = () => input.checked ? this.checks.add(id) : this.checks.delete(id);
      row.createSpan({ text: t(label) });
    }

    const advanced = this.optionsEl.createEl('details', { cls: 'marginalia-docx-review-customize' });
    advanced.createEl('summary', { text: t('Customize with saved skills') });
    advanced.createEl('p', { text: t('Apply your organization’s rules or another saved playbook to this review.') });
    if (this.skills.length === 0) {
      advanced.createDiv({ cls: 'marginalia-docx-review-empty', text: t('No saved skills found. Add skill folders in Marginalia settings.') });
    } else {
      const skillsEl = advanced.createDiv({ cls: 'marginalia-docx-review-skills' });
      for (const skill of this.skills) {
        const row = skillsEl.createEl('label');
        const input = row.createEl('input', { attr: { type: 'checkbox' } });
        input.checked = this.selectedSkillPaths.has(skill.path);
        input.onchange = () => input.checked ? this.selectedSkillPaths.add(skill.path) : this.selectedSkillPaths.delete(skill.path);
        const text = row.createDiv();
        text.createEl('strong', { text: t(skill.name) });
        text.createDiv({ text: t(skill.description) });
      }
    }
    const instructionLabel = advanced.createEl('label', { cls: 'marginalia-docx-review-instructions' });
    instructionLabel.createSpan({ text: t('Extra instructions') });
    const textarea = instructionLabel.createEl('textarea', { attr: { rows: '3', placeholder: t('Example: Keep the summary under 300 words.') } });
    textarea.value = this.customInstructions;
    textarea.oninput = () => { this.customInstructions = textarea.value; };
  }

  private loadPreset(preset: DocxReviewPreset): void {
    this.checks = new Set(preset.checks);
    this.selectedSkillPaths = new Set(preset.skillPaths);
    this.customInstructions = preset.customInstructions;
  }

  private async savePreset(): Promise<void> {
    const name = window.prompt(t('Name this review setup'));
    if (!name?.trim()) return;
    const presets = this.plugin.settings.docxReviewPresets ??= [];
    presets.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim(),
      checks: [...this.checks],
      skillPaths: [...this.selectedSkillPaths],
      customInstructions: this.customInstructions.trim(),
      isDefault: presets.length === 0,
    });
    await this.plugin.saveSettings();
    new Notice(t("Saved review setup “{0}”. You can start this review now.", name.trim()));
  }

  private buildPrompt(): string {
    const selectedChecks = REVIEW_CHECKS.filter(([id]) => this.checks.has(id)).map(([, label]) => `- ${label}`).join('\n');
    const selectedSkills = this.skills.filter((skill) => this.selectedSkillPaths.has(skill.path));
    const skillLines = selectedSkills.map((skill) => `- ${skill.name}: read and follow ${skill.path}`).join('\n');
    const target = this.selectionText
      ? `Review only this selected excerpt from "${this.file.name}":

${this.selectionText}`
      : `Review the Word document at "${this.file.path}".`;
    return `${target}\n\nReview goals:\n${selectedChecks || '- Use only the selected saved skills and extra instructions.'}` +
      `${skillLines ? `

Saved skills to apply:
${skillLines}` : ''}` +
      `${this.customInstructions.trim() ? `

Extra instructions:
${this.customInstructions.trim()}` : ''}` +
      `\n\nReturn a short summary, then one fenced \`\`\`marginalia-edits block containing a JSON object with "documentPath" and "suggestions". Each suggestion must have: "id", "category", "reason", "original" (an exact, unchanged quote from the document, short enough to occur only once), and "replacement". For a rule or style-guide finding, also include "rule" naming the requirement and cite its source in "reason". Do not invent requirements. For a finding that needs the author's judgment rather than a specific rewrite, set "replacement" equal to "original"; it will appear as a comment on that passage. Do not edit the file yourself. Do not include a suggestion unless the original text occurs exactly once. The review panel will let me accept or reject each change.`;
  }
}

/** Parses HTML without running it and removes active content, keeping the editor's own markup (classes, data-*, contenteditable). */
export function inertFragment(html: string): DocumentFragment {
  // DOMParser documents never run scripts or load resources.
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const content = document.createDocumentFragment();
  content.append(...Array.from(parsed.body.childNodes).map((node) => document.importNode(node, true)));
  content.querySelectorAll('script, iframe, frame, object, embed, link, meta, base, form').forEach((el) => el.remove());
  content.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = Array.from(attr.value).filter((ch) => ch.charCodeAt(0) > 32).join('').toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action' || name === 'formaction') && /^(javascript|vbscript|data:text\/html)/.test(value))) el.removeAttribute(attr.name);
    }
  });
  return content;
}
