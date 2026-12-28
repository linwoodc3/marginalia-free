import { App, Modal, Notice, Setting, SuggestModal, TFile, TFolder, getAllTags, normalizePath } from 'obsidian';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import type MarginaliaPlugin from './main';
import { ProviderClient } from './services/providerClient';
import { effectiveProviderApiType } from './providerPresets';
import type { ProviderConfig } from './types';
import { t, tn } from './i18n/t';
import {
  buildPlan, countSameNamePictures, mergeVaultPlans, parseRules, planFileMoves, planVaultMoves, previewSamples, readDocx, readEnex, readHtmlExport, readKeep, readMarkdownExport,
  type LayoutStyle, type Plan, type VaultFile, type PlanOptions, type ReadResult, type SourceFile, type VaultNote, type VaultPlan,
} from './services/noteMigration';
import { gatherSourceFiles, type PickedFile } from './services/noteMigrationFiles';
import { FOLDER_NAMES, IMPORTER_STEP, LAYOUT_STYLES, MIGRATION_SOURCES, SOURCE_GROUP_LABEL, SOURCE_GROUP_ORDER, STEPS_CHECKED_ON, detectSource, migrationSource, searchSources, type MigrationSource } from './services/noteMigrationCopy';
import {
  BACKUP_ROOT, STAGING_ROOT, addMapRun, listLogs, writeMapFiles, newMigrationId, organizeVault, placeImport, reportMarkdown, stageImport, startImport, undoRun, verifyImport, verifyOrganize,
  type CountCheck, type MigrationLog, type VaultIO,
} from './services/noteMigrationRun';
import { readDocxPreview } from './services/docxToolsRunner';
import { graphStats } from './services/noteMigrationGraph';
import { buildFolderTree, folderBaseContent, folderMapNotes, treemapTiles, type MapFile, type TreeNode } from './services/folderMap';
import { aiSort, isLocalEndpoint, snippetOf, type AiNote, type Complete } from './services/noteMigrationAi';
import { SOURCE_LOGOS } from './ui/noteSourceLogos';
import { openFileInWorkArea } from './ui/previewPlacement';


/** The layout's name and one-line explanation in the interface language. */
function layoutText(id: LayoutStyle): { name: string; blurb: string } {
  switch (id) {
    case 'keep': return { name: t('Keep my folders'), blurb: t('Same folders and notebooks as before.') };
    case 'simple': return { name: t('Simple'), blurb: t('One Notes folder, plus Journal for dated entries.') };
    case 'by-tag': return { name: t('By topic (tag)'), blurb: t("A folder for each note's first tag; untagged notes wait in Unsorted.") };
    case 'by-date': return { name: t('By year and month'), blurb: t('Folders like 2024/05, from when each note was written.') };
    case 'para': return { name: t('Projects, Areas, Resources, Archive'), blurb: t('Rough sorting by keywords in the title, folder and tags. What it cannot place waits in Inbox.') };
    case 'zettelkasten': return { name: t('Zettelkasten'), blurb: t('Fleeting, Literature, Permanent and Maps, sorted by keywords in the title, folder and tags. What it cannot place waits in 0 Inbox.') };
    case 'moc': return { name: t('Maps of Content'), blurb: t('Leaves every note where it is and adds a map note to each folder that links to its notes.') };
    case 'johnny-decimal': return { name: t('Johnny.Decimal areas'), blurb: t('Numbered areas such as 10-19 and 20-29, sorted by keywords. You add the numbered categories inside each area.') };
    case 'gtd': return { name: t('Getting Things Done'), blurb: t('Inbox, Next actions, Projects, Waiting for, Someday and Reference, sorted by keywords.') };
    case 'hybrid': return { name: t('Hybrid: PARA with maps and daily notes'), blurb: t('Inbox, Projects, Areas, Resources, Archives, Daily Notes and Maps of Content, numbered 00 to 07.') };
    case 'ai': return { name: t('Let an AI sort them'), blurb: t('An AI model, even one on your own computer, suggests folders and files each note. You see the result before anything moves.') };
  }
}

/** The vault as noteMigrationRun.ts sees it. Renames go through Obsidian so links are updated; trashing follows the person's own trash setting. */
export function obsidianVaultIO(app: App): VaultIO {
  const { vault, fileManager } = app;
  const adapter = vault.adapter;
  const hidden = (p: string) => p.split('/').some((s) => s.startsWith('.'));
  const parent = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')));
  const io: VaultIO = {
    exists: (p) => adapter.exists(normalizePath(p)),
    mkdirp: async (folder) => {
      let at = '';
      for (const part of folder.split('/').filter(Boolean)) {
        at = at ? `${at}/${part}` : part;
        if (!(await adapter.exists(at))) await adapter.mkdir(at);
      }
    },
    write: async (p, text) => { if (hidden(p)) await adapter.write(p, text); else await vault.create(normalizePath(p), text); },
    writeBinary: async (p, bytes) => {
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      if (hidden(p)) await adapter.writeBinary(p, data); else await vault.createBinary(normalizePath(p), data);
    },
    readBinary: async (p) => new Uint8Array(await adapter.readBinary(p)),
    stat: async (p) => { const s = await adapter.stat(p); return s && s.type === 'file' ? { size: s.size } : null; },
    rename: async (from, to) => {
      const file = vault.getAbstractFileByPath(from);
      if (file) { await io.mkdirp(parent(to)); await fileManager.renameFile(file, normalizePath(to)); } else await adapter.rename(from, to);
    },
    trash: async (p) => {
      const file = vault.getAbstractFileByPath(p);
      if (file) await fileManager.trashFile(file); else await adapter.remove(p);
    },
    remove: (p) => adapter.remove(p),
    listFiles: async (folder) => {
      const out: string[] = [];
      const walk = async (f: string): Promise<void> => {
        if (!(await adapter.exists(f))) return;
        const listing = await adapter.list(f);
        out.push(...listing.files);
        for (const sub of listing.folders) await walk(sub);
      };
      await walk(folder);
      return out;
    },
    removeFolderIfEmpty: async (folder) => {
      if (!(await adapter.exists(folder))) return true;
      const listing = await adapter.list(folder);
      if (listing.files.length || listing.folders.length) return false;
      await adapter.rmdir(folder, false);
      return true;
    },
  };
  return io;
}

type Mode = 'import' | 'organize';

export class NoteMoveModal extends Modal {
  private source: MigrationSource | null = null;
  private files: SourceFile[] = [];
  private read: ReadResult | null = null;
  private vaultNotes: VaultNote[] = [];
  private vaultFiles: VaultFile[] = [];
  private sortFiles = false;
  private folderScope = '';
  private style: LayoutStyle = 'keep';
  private root = '';
  private rulesText = '';
  private groupFolders: Record<string, string> = {};
  private excludedGroups = new Set<string>();
  private addProperties = true;
  private addBase = true;
  private addIndexNotes = false;
  private runId = '';
  private ownCopy = false;
  private plan: Plan | null = null;
  private vaultPlan: VaultPlan | null = null;
  private log: MigrationLog | null = null;
  private aiAssignments: Record<string, string> = {};
  private aiInstruction = '';
  private aiFoldersText = '';
  private aiModelKey = '';
  private aiAbort: AbortController | null = null;
  private aiNote = '';
  private before = { notes: 0, unresolved: 0 };
  private abort = false;
  private busy = false;
  private body!: HTMLElement;

  constructor(app: App, private plugin: MarginaliaPlugin, private presetSource?: string) { super(app); }

  private get mode(): Mode { return this.source && (this.source.how === 'obsidian' || this.source.how === 'guide') ? 'organize' : 'import'; }
  private get io(): VaultIO { return obsidianVaultIO(this.app); }

  onOpen(): void {
    this.modalEl.addClass('marginalia-move-modal');
    this.body = this.contentEl.createDiv({ cls: 'marginalia-move' });
    const preset = this.presetSource ? migrationSource(this.presetSource) : undefined;
    if (preset) this.stepsScreen(preset); else this.sourceScreen('');
  }
  onClose(): void { this.abort = true; this.aiAbort?.abort(); this.contentEl.empty(); }

  /** The five stages, as shown in the bar at the top. */
  private static readonly STAGES = ['Source', 'Your notes', 'Design', 'Review', 'Done'];

  private screen(title: string, lead?: string, stage = -1): HTMLElement {
    this.body.empty();
    if (stage >= 0) {
      const bar = this.body.createEl('ol', { cls: 'marginalia-move-stages', attr: { 'aria-label': t('Progress') } });
      NoteMoveModal.STAGES.forEach((name, i) => {
        const li = bar.createEl('li', { cls: i < stage ? 'is-done' : i === stage ? 'is-current' : '' });
        if (i === stage) li.setAttribute('aria-current', 'step');
        li.createSpan({ cls: 'marginalia-move-stage-dot', text: i < stage ? '✓' : t(String(i + 1)) });
        li.createSpan({ cls: 'marginalia-move-stage-name', text: t(name) });
      });
    }
    this.body.createEl('h2', { text: t(title) });
    if (lead) this.body.createEl('p', { cls: 'marginalia-move-lead', text: t(lead) });
    return this.body;
  }

  /** A square tile with the service's mark, or its first letter when there is no mark to show. */
  private logoTile(source: MigrationSource, size: 'sm' | 'lg'): HTMLElement {
    const tile = createDiv({ cls: `marginalia-move-logo marginalia-move-logo-${size}` });
    const logo = SOURCE_LOGOS[source.id];
    let color: string;
    if (logo) {
      const n = parseInt(logo.hex, 16);
      const luminance = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
      color = luminance < 0.25 ? 'var(--text-normal)' : `#${logo.hex}`;
      const svg = tile.createSvg('svg', { attr: { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' } });
      svg.createSvg('path', { attr: { d: logo.path } });
    } else {
      let h = 0;
      for (const c of source.name) h = (h * 31 + c.charCodeAt(0)) % 360;
      color = `hsl(${h} 50% 45%)`;
      tile.createSpan({ cls: 'marginalia-move-monogram', text: t((source.name.match(/\p{L}|\p{N}/u)?.[0] ?? '?').toUpperCase()) });
    }
    tile.setCssProps({ '--marginalia-logo': color });
    return tile;
  }

  /** How far to trust a source's steps, and a way to open the app's own export help. */
  private trustLine(el: HTMLElement, source: MigrationSource): void {
    const row = el.createDiv({ cls: 'marginalia-move-trust' });
    const c = source.check;
    const checkedOn = new Date(`${STEPS_CHECKED_ON}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const level = c ? c.level : 'none';
    row.addClass(`is-${level}`);
    row.createSpan({ cls: 'marginalia-move-trust-dot', attr: { 'aria-hidden': 'true' } });
    const text = c?.level === 'official' ? t("Steps checked against the app's own help on {0}.", checkedOn)
      : c?.level === 'community' ? t('Steps checked against community posts on {0}, not the app\'s own manual.', checkedOn)
        : t('Steps not checked: they come from general knowledge and may be out of date.');
    row.createSpan({ text });
    if (c?.note) row.createSpan({ cls: 'marginalia-move-fine', text: t(c.note) });
    if (c) {
      const open = row.createEl('button', { cls: 'clickable-icon marginalia-move-open', text: t('Open the help page'), attr: { type: 'button' } });
      open.addEventListener('click', () => { window.open(c.url); });
    }
  }
  private nav(el: HTMLElement, back: (() => void) | null, next?: { label: string; run: () => void; disabled?: boolean }): void {
    const row = el.createDiv({ cls: 'marginalia-move-nav' });
    if (back) row.createEl('button', { text: t('Back') }).addEventListener('click', back);
    if (next) {
      const b = row.createEl('button', { cls: 'mod-cta', text: t(next.label) });
      b.disabled = !!next.disabled;
      b.addEventListener('click', next.run);
    }
  }

  // ---- 1. where are your notes now ----
  private sourceScreen(query: string): void {
    const el = this.screen(t('Bring your notes into Obsidian'), t('Pick where your notes are now, or choose your own vault to tidy it. Nothing changes until you say so, and a checked backup is made first.'), 0);
    const field = el.createDiv({ cls: 'marginalia-move-search' });
    const input = field.createEl('input', { attr: { type: 'search', placeholder: t('Notion, Evernote, Apple Notes, my vault…'), 'aria-label': t('Search') } });
    input.value = query;
    input.addEventListener('input', () => this.sourceList(list, input.value));
    window.setTimeout(() => input.focus(), 0);
    const list = el.createDiv({ cls: 'marginalia-move-list' });
    this.sourceList(list, query);
  }
  private sourceList(list: HTMLElement, query: string): void {
    list.empty();
    const found = searchSources(query);
    list.createEl('p', { cls: 'marginalia-move-fine marginalia-move-credit', text: t('Logos belong to their owners and appear only to identify each service.') });
    if (!found.length) { list.createEl('p', { text: t('Nothing matches. If your app can export Markdown, text or HTML files, choose "Any folder of Markdown or text files".') }); return; }
    for (const group of SOURCE_GROUP_ORDER) {
      const items = found.filter((s) => s.group === group);
      if (!items.length) continue;
      list.createEl('h4', { text: t(SOURCE_GROUP_LABEL[group]) });
      const grid = list.createDiv({ cls: 'marginalia-move-grid' });
      for (const source of items) {
        const b = grid.createEl('button', { cls: 'marginalia-move-source', attr: { type: 'button' } });
        b.appendChild(this.logoTile(source, 'sm'));
        const label = b.createDiv({ cls: 'marginalia-move-source-text' });
        label.createDiv({ cls: 'marginalia-move-source-name', text: t(source.name) });
        if (source.how === 'guide') label.createDiv({ cls: 'marginalia-move-source-tag', text: t('Guided') });
        b.addEventListener('click', () => this.stepsScreen(source));
      }
    }
  }

  // ---- 2. how to get the notes out, and pick them ----
  private stepsScreen(source: MigrationSource): void {
    this.source = source; this.runId = newMigrationId(source.name); this.files = []; this.read = null; this.plan = null; this.vaultPlan = null;
    let el = this.screen('', undefined, 1);
    el.querySelector('h2')?.remove();
    const head = el.createDiv({ cls: 'marginalia-move-head' });
    head.appendChild(this.logoTile(source, 'lg'));
    const titles = head.createDiv();
    titles.createEl('h2', { text: t(source.name) });
    titles.createDiv({ cls: 'marginalia-move-fine', text: t(source.how === 'guide' ? 'Guided with the Importer plugin, then organized here' : source.how === 'obsidian' ? 'Read from this vault' : 'Read by Marginalia') });
    const cols = el.createDiv({ cls: 'marginalia-move-cols' });
    const left = cols.createDiv({ cls: 'marginalia-move-panel' });
    left.createEl('h4', { text: t('Get your notes out') });
    const ol = left.createEl('ol', { cls: 'marginalia-move-steps' });
    for (const step of source.steps) ol.createEl('li', { text: step === IMPORTER_STEP ? t('Install the Importer plugin from Obsidian\'s community plugins, open it, choose this app, and import into a new folder.') : t(step) });
    if (source.how !== 'obsidian') this.trustLine(left, source);
    const right = cols.createDiv({ cls: 'marginalia-move-panel marginalia-move-losses' });
    right.createEl('h4', { text: t('What will not carry over') });
    const ul = right.createEl('ul');
    for (const loss of source.losses) ul.createEl('li', { text: t(loss) });
    const choose = el.createDiv({ cls: 'marginalia-move-choose' });
    choose.createEl('h4', { text: t('Choose your notes') });
    choose.createEl('p', { cls: 'marginalia-move-fine', text: t('Choosing only reads them. A copy is made before anything is added to your vault.') });
    el = choose;
    if (this.mode === 'organize') this.vaultPicker(el); else this.filePicker(el, source);
  }

  private vaultPicker(el: HTMLElement): void {
    const folders = this.app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder && !f.path.startsWith('.') && f.path !== '/' && !f.path.startsWith(STAGING_ROOT)).map((f) => f.path).sort();
    new Setting(el).setName(t('Which notes?')).setDesc(t('Choose the whole vault, or one folder.')).addDropdown((d) => {
      d.addOption('', t('The whole vault'));
      for (const f of folders) d.addOption(f, f);
      d.setValue(this.folderScope).onChange((v) => { this.folderScope = v; });
    });
    this.nav(el, () => this.sourceScreen(''), { label: t('Look at these notes'), run: () => { void this.readVault(); } });
  }

  private filePicker(el: HTMLElement, source: MigrationSource): void {
    const row = el.createDiv({ cls: 'marginalia-move-pick' });
    const status = el.createEl('p', { cls: 'marginalia-move-fine' });
    const folderInput = row.createEl('input', { attr: { type: 'file', webkitdirectory: '', multiple: '' } });
    const fileInput = row.createEl('input', { attr: { type: 'file', multiple: '', accept: source.how === 'enex' ? '.enex' : source.how === 'docx' ? '.docx,.zip' : '.zip,.md,.markdown,.txt,.html,.htm,.json,.csv' } });
    folderInput.addClass('marginalia-move-hidden'); fileInput.addClass('marginalia-move-hidden');
    const choose = async (input: HTMLInputElement) => {
      const list = Array.from(input.files ?? []);
      if (!list.length) return;
      status.setText(t('Opening…'));
      const picked: PickedFile[] = list.map((f) => ({ name: f.name, size: f.size, lastModified: f.lastModified, relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || '', arrayBuffer: () => f.arrayBuffer() }));
      const result = await gatherSourceFiles(picked);
      if (!result.ok) { status.setText(t(result.reason)); return; }
      this.files = result.files;
      const guess = detectSource(this.files.map((f) => f.path));
      const mismatch = guess && guess !== source.id && migrationSource(guess) && migrationSource(guess)!.how === source.how ? migrationSource(guess)! : null;
      status.setText(tn(this.files.length, '{0} file chosen.', '{0} files chosen.', this.files.length) + (mismatch ? ' ' + t('These look like {0} files. That is fine if you chose {1} on purpose.', mismatch.name, source.name) : ''));
      go.disabled = false;
    };
    row.createEl('button', { text: t('Choose a folder') }).addEventListener('click', () => folderInput.click());
    row.createEl('button', { text: t('Choose files or a zip') }).addEventListener('click', () => fileInput.click());
    folderInput.addEventListener('change', () => { void choose(folderInput); });
    fileInput.addEventListener('change', () => { void choose(fileInput); });
    const navRow = el.createDiv({ cls: 'marginalia-move-nav' });
    navRow.createEl('button', { text: t('Back') }).addEventListener('click', () => this.sourceScreen(''));
    const go = navRow.createEl('button', { cls: 'mod-cta', text: t('Look at these notes') });
    go.disabled = true;
    go.addEventListener('click', () => { void this.readFiles(); });
  }

  // ---- 3. read (no changes) ----
  private async readFiles(): Promise<void> {
    const source = this.source!;
    const el = this.screen(t('Reading your notes'), t('Nothing is being changed. This only looks.'), 1);
    const note = el.createEl('p', { text: t('Reading {0} files…', this.files.length) });
    try {
      const o = { sourceId: source.id, sourceName: source.name };
      switch (source.how) {
        case 'enex': this.read = await readEnex(this.files); break;
        case 'html': this.read = await readHtmlExport(this.files, o); break;
        case 'keep': this.read = await readKeep(this.files); break;
        case 'docx': this.read = await readDocx(this.files, (bytes) => this.convertDocx(bytes), o); break;
        default: this.read = await readMarkdownExport(this.files, o);
      }
    } catch (error) {
      note.setText(t('These files could not be read: {0}', error instanceof Error ? error.message : String(error)));
      this.nav(el, () => this.stepsScreen(source));
      return;
    }
    if (!this.read.items.length) {
      note.setText(t('No notes were found in what you chose. Check that you picked the export itself, then try again.'));
      for (const w of this.read.warnings) el.createEl('p', { cls: 'marginalia-move-fine', text: t(w) });
      this.nav(el, () => this.stepsScreen(source));
      return;
    }
    this.style = 'keep';
    this.designScreen();
  }

  private async convertDocx(bytes: Uint8Array): Promise<{ html: string; messages: string[] }> {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-move-'));
    try {
      const file = path.join(dir, 'in.docx');
      await writeFile(file, bytes);
      const r = await readDocxPreview(this.plugin, file);
      return { html: r.html, messages: r.warnings };
    } finally { await rm(dir, { recursive: true, force: true }); }
  }

  private async readVault(): Promise<void> {
    const el = this.screen(t('Reading your vault'), t('Nothing is being changed. This only looks.'), 1);
    const files = this.app.vault.getMarkdownFiles().filter((f: TFile) => !f.path.startsWith(STAGING_ROOT) && !f.path.startsWith(BACKUP_ROOT));
    this.vaultNotes = files.map((f) => {
      const cache = this.app.metadataCache.getFileCache(f);
      const tags = (cache ? getAllTags(cache) ?? [] : []).map((x) => x.replace(/^#/, ''));
      return { path: f.path, basename: f.basename, created: f.stat.ctime, updated: f.stat.mtime, tags, size: f.stat.size };
    });
    if (this.folderScope) this.vaultNotes = this.vaultNotes.filter((n) => n.path === this.folderScope || n.path.startsWith(`${this.folderScope}/`));
    this.vaultFiles = this.app.vault.getFiles()
      .filter((f: TFile) => f.extension !== 'md' && !f.path.startsWith(STAGING_ROOT) && !f.path.startsWith(BACKUP_ROOT))
      .map((f: TFile) => ({ path: f.path, name: f.name, ext: f.extension, size: f.stat.size, created: f.stat.ctime, updated: f.stat.mtime }));
    if (this.folderScope) this.vaultFiles = this.vaultFiles.filter((n) => n.path.startsWith(`${this.folderScope}/`));
    if (!this.vaultNotes.length) { el.createEl('p', { text: t('No notes were found there.') }); this.nav(el, () => this.stepsScreen(this.source!)); return; }
    this.style = 'keep';
    this.designScreen();
  }

  // ---- 4. design ----
  /** The folder the person's own Obsidian settings send new attachments to, when it is a plain folder name. */
  private vaultAttachmentFolder(): string {
    try {
      const configured = (this.app.vault as unknown as { getConfig?: (key: string) => unknown }).getConfig?.('attachmentFolderPath');
      if (typeof configured === 'string') {
        const folder = configured.trim().replace(/^\/+|\/+$/g, '');
        if (folder && !folder.startsWith('.') && folder !== '/') return folder;
      }
    } catch { /* an older or changed Obsidian: use the default */ }
    return FOLDER_NAMES.attachments;
  }

  private options(): PlanOptions {
    const existingPaths = new Set<string>();
    const existingBasenames = new Set<string>();
    const existingFileNames = new Set<string>();
    for (const f of this.app.vault.getFiles()) {
      existingPaths.add(f.path.toLowerCase());
      existingFileNames.add(f.name.toLowerCase());
      if (f.extension === 'md') existingBasenames.add(f.basename.toLowerCase());
    }
    return {
      style: this.style, root: this.root, groupFolders: this.groupFolders, rules: parseRules(this.rulesText).rules, aiAssignments: this.aiAssignments,
      excludedGroups: [...this.excludedGroups], excludedIds: [], attachmentsFolder: this.vaultAttachmentFolder(), existingPaths, existingBasenames, existingFileNames,
      sourceName: this.source!.name, today: new Date().toISOString().slice(0, 10), addProperties: this.addProperties,
      addBase: this.addBase, addIndexNotes: this.addIndexNotes, runId: this.runId,
    };
  }

  private designScreen(): void {
    const source = this.source!;
    const importing = this.mode === 'import';
    const el = this.screen(importing ? t('Design how your notes will be organized') : t('Choose how your notes should be organized'), t('Nothing has been added or moved yet. Change anything below and the preview updates.'), 2);
    el.createEl('h4', { text: t('Layout') });
    const layouts = el.createDiv({ cls: 'marginalia-move-layouts', attr: { role: 'radiogroup', 'aria-label': t('Layout') } });
    // Three choices up front; the named methods sit behind one disclosure so the screen stays quiet.
    const upFront: LayoutStyle[] = ['keep', 'simple', 'ai'];
    const more = el.createEl('details', { cls: 'marginalia-move-more' });
    more.createEl('summary', { text: t('More ways to organize') });
    const moreLayouts = more.createDiv({ cls: 'marginalia-move-layouts', attr: { role: 'radiogroup', 'aria-label': t('More ways to organize') } });
    if (!upFront.includes(this.style)) more.open = true;
    for (const layout of LAYOUT_STYLES) {
      const card = (upFront.includes(layout.id) ? layouts : moreLayouts).createEl('button', { cls: 'marginalia-move-layout', attr: { type: 'button', role: 'radio', 'aria-checked': String(layout.id === this.style) } });
      if (layout.id === this.style) card.addClass('is-selected');
      card.createDiv({ cls: 'marginalia-move-layout-name', text: t(layoutText(layout.id).name) });
      card.createDiv({ cls: 'marginalia-move-layout-blurb', text: t(layoutText(layout.id).blurb) });
      card.addEventListener('click', () => { if (this.style === layout.id) return; this.style = layout.id; if (layout.id === 'moc') this.addIndexNotes = true; this.groupFolders = {}; this.excludedGroups.clear(); this.designScreen(); });
    }
    // Move the disclosure after the three up-front cards.
    layouts.after(more);
    const aiHost = this.style === 'ai' ? el.createDiv({ cls: 'marginalia-move-ai' }) : null;
    el.createEl('h4', { text: t('Options') });
    const settings = el.createDiv({ cls: 'marginalia-move-options' });
    new Setting(settings).setName(t('Put everything inside this folder')).setDesc(t('Leave empty to use the top of your vault.')).addText((tx) => tx.setPlaceholder(importing ? t(FOLDER_NAMES.imported) : '').setValue(this.root).onChange((v) => { this.root = v.trim(); this.refreshPreview(preview); }));
    if (importing) new Setting(settings).setName(t('Add properties to each note')).setDesc(t('Dates, tags and where it came from, at the top of each note.')).addToggle((tg) => tg.setValue(this.addProperties).onChange((v) => { this.addProperties = v; this.refreshPreview(preview); }));
    if (!importing) {
      new Setting(settings).setName(t('Also sort other files by type')).setDesc(t('PDFs, spreadsheets, images and other files that are not notes go into Files folders by type. Your own rules can name them too, like: ext:csv -> Data.')).addToggle((tg) => tg.setValue(this.sortFiles).onChange((v) => { this.sortFiles = v; this.refreshPreview(preview); }));
      new Setting(settings).setName(t('Add a table of the organized notes')).setDesc(t('A file for Obsidian Bases that lists them by folder, date and type. Turn on Bases under Core plugins to open it.')).addToggle((tg) => tg.setValue(this.addBase).onChange((v) => { this.addBase = v; }));
      new Setting(settings).setName(t('Add a map note to each folder')).setDesc(t('Each one links to its notes and subfolders, so Graph view draws your folder tree.')).addToggle((tg) => tg.setValue(this.addIndexNotes).onChange((v) => { this.addIndexNotes = v; }));
    }
    if (importing) {
      new Setting(settings).setName(t('Add a table of the imported notes')).setDesc(t('A file for Obsidian Bases that lists them by date, tag and folder. Turn on Bases under Core plugins to open it.')).addToggle((tg) => tg.setValue(this.addBase).onChange((v) => { this.addBase = v; this.refreshPreview(preview); }));
      new Setting(settings).setName(t('Add an index note to each folder')).setDesc(t('Each one links to every note in its folder, so Graph view shows clusters instead of loose dots.')).addToggle((tg) => tg.setValue(this.addIndexNotes).onChange((v) => { this.addIndexNotes = v; this.refreshPreview(preview); }));
    }
    const rules = new Setting(settings).setName(t('Your own rules')).setDesc(t('One per line, like: invoice -> Finance, or tag:work -> Projects/Work. The first rule that matches wins.'));
    rules.settingEl.addClass('marginalia-move-rules');
    const errors = el.createEl('p', { cls: 'marginalia-move-fine marginalia-move-errors' });
    rules.addTextArea((ta) => { ta.setValue(this.rulesText).onChange((v) => { this.rulesText = v; errors.setText(t(parseRules(v).errors.join(' '))); this.refreshPreview(preview); }); ta.inputEl.rows = 3; });
    const preview = el.createDiv({ cls: 'marginalia-move-preview' });
    if (aiHost) this.aiPanel(aiHost, preview);
    this.refreshPreview(preview);
    this.nav(el, () => this.stepsScreen(source), { label: t('Next: review and back up'), run: () => this.confirmScreen(), disabled: false });
  }

  // ---- AI sorting ----
  /** Every model on an API service the person has connected, with the one in use first. */
  private aiModels(): Array<{ key: string; label: string; provider: ProviderConfig; model: string; local: boolean }> {
    const out: Array<{ key: string; label: string; provider: ProviderConfig; model: string; local: boolean }> = [];
    const { providers, primaryProviderId, primaryModel } = this.plugin.settings;
    for (const provider of providers) {
      if (provider.runtime || !provider.baseUrl) continue;
      const local = isLocalEndpoint(provider.baseUrl);
      for (const model of provider.models) out.push({ key: `${provider.id}::${model}`, label: `${provider.displayName || provider.id}: ${model}${local ? ' ' + t('(on this computer)') : ''}`, provider, model, local });
    }
    const first = `${primaryProviderId}::${primaryModel}`;
    return out.sort((a, b) => Number(b.key === first) - Number(a.key === first));
  }

  private aiNotes(): Promise<AiNote[]> {
    if (this.mode === 'import') return Promise.resolve(this.read!.items.map((i) => ({ id: i.id, title: i.title, folders: i.folders, tags: i.tags, snippet: snippetOf(i.body) })));
    return Promise.all(this.vaultNotes.map(async (n) => {
      const file = this.app.vault.getAbstractFileByPath(n.path);
      const body = file instanceof TFile ? (await this.app.vault.cachedRead(file)).slice(0, 1500) : '';
      return { id: n.path, title: n.basename, folders: n.path.split('/').slice(0, -1), tags: n.tags, snippet: snippetOf(body) };
    }));
  }

  private aiPanel(host: HTMLElement, preview: HTMLElement): void {
    host.empty();
    host.createEl('h4', { text: t('AI sorting') });
    const models = this.aiModels();
    if (!models.length) {
      host.createEl('p', { text: t('Connect an AI model first. A model running on your own computer, such as one in Ollama or LM Studio, works well. Then come back here.') });
      return;
    }
    if (!models.some((m) => m.key === this.aiModelKey)) this.aiModelKey = models[0].key;
    const chosen = () => models.find((m) => m.key === this.aiModelKey)!;
    const privacy = host.createEl('p', { cls: 'marginalia-move-fine' });
    const showPrivacy = () => privacy.setText(chosen().local
      ? t('This model runs on this computer, so your notes stay here.')
      : t('This model is online. For each note, its title, folder, tags and first few lines are sent to {0}. Nothing else is.', chosen().provider.displayName || chosen().provider.id));
    new Setting(host).setName(t('Model')).addDropdown((d) => {
      for (const m of models) d.addOption(m.key, m.label);
      d.setValue(this.aiModelKey).onChange((v) => { this.aiModelKey = v; showPrivacy(); });
    });
    showPrivacy();
    new Setting(host).setName(t('What you want')).setDesc(t('Optional, in your own words. For example: keep work and personal apart.')).addText((tx) => tx.setValue(this.aiInstruction).onChange((v) => { this.aiInstruction = v; }));
    new Setting(host).setName(t('Folders to use')).setDesc(t('Optional. Names separated by commas. Leave empty and the AI suggests them.')).addText((tx) => tx.setValue(this.aiFoldersText).onChange((v) => { this.aiFoldersText = v; }));
    const status = host.createEl('p', { cls: 'marginalia-move-fine', text: t(this.aiNote) });
    const row = host.createDiv({ cls: 'marginalia-move-nav' });
    const go = row.createEl('button', { cls: 'mod-cta', text: Object.keys(this.aiAssignments).length ? t('Sort again') : t('Sort with AI') });
    const stop = row.createEl('button', { text: t('Stop') });
    stop.hide();
    stop.addEventListener('click', () => this.aiAbort?.abort());
    go.addEventListener('click', () => {
      void (async () => {
        const m = chosen();
        const notes = await this.aiNotes();
        if (!notes.length) return;
        const folders = this.aiFoldersText.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
        this.aiAbort = new AbortController();
        go.disabled = true; stop.show();
        const client = new ProviderClient();
        const complete: Complete = (prompt, signal) => {
          const timed = signal ? AbortSignal.any([signal, AbortSignal.timeout(240_000)]) : AbortSignal.timeout(240_000);
          return effectiveProviderApiType(m.provider) === 'openai-completions'
            ? client.chat({ provider: m.provider, model: m.model, messages: [{ role: 'user', content: prompt }], signal: timed })
            : client.conversationHandoff(m.provider, m.model, prompt, timed);
        };
        try {
          const result = await aiSort(notes, {
            complete, instruction: this.aiInstruction, folders: folders.length ? folders : undefined, signal: this.aiAbort.signal,
            onProgress: (done, total, what) => status.setText(what === 'folders' ? t('Choosing folders…') : t('Sorting… {0} of {1} groups of notes', done, total)),
          });
          this.aiAssignments = result.assignments;
          const sorted = Object.keys(result.assignments).length;
          this.aiNote = result.stopped ? t('Stopped. {0} of {1} notes were sorted; the rest wait in "Unsorted".', sorted, notes.length)
            : result.failed ? t('Done, but the model did not answer well for {0} notes. They wait in "Unsorted". A larger model, or fewer folders, may do better.', result.failed)
            : t('Done. {0} notes sorted into {1} folders. Rename or turn off any folder below.', sorted - result.unsorted, result.folders.length);
        } catch (error) {
          this.aiNote = error instanceof Error && error.message === 'NO_FOLDERS'
            ? t('The model did not suggest folders. Type the folders you want in the box above, then try again.')
            : t('The model could not be reached: {0}', error instanceof Error ? error.message : String(error));
        } finally {
          this.aiAbort = null;
          this.groupFolders = {}; this.excludedGroups.clear();
          if (this.contentEl.isConnected) this.aiPanel(host, preview);
          if (preview.isConnected) this.refreshPreview(preview);
        }
      })();
    });
  }

  private refreshPreview(host: HTMLElement): void {
    host.empty();
    const opts = this.options();
    const importing = this.mode === 'import';
    if (importing) { this.plan = buildPlan(this.read!, opts); this.vaultPlan = null; }
    else {
      const notesPlan = planVaultMoves(this.vaultNotes, { ...opts, skipFolders: [FOLDER_NAMES.templates], onlyFolder: this.folderScope });
      const filesPlan = planFileMoves(this.vaultFiles, { rules: opts.rules, root: opts.root, skipFolders: [FOLDER_NAMES.templates, opts.attachmentsFolder], onlyFolder: this.folderScope, existingPaths: new Set([...opts.existingPaths, ...notesPlan.moves.map((m) => m.to.toLowerCase())]), excludedGroups: opts.excludedGroups, groupFolders: opts.groupFolders, sortByType: this.sortFiles });
      this.vaultPlan = mergeVaultPlans(notesPlan, filesPlan);
      this.plan = null;
    }
    const groups = (importing ? this.plan!.groups : this.vaultPlan!.groups);
    if (importing) {
      const p = this.plan!;
      const stats = host.createDiv({ cls: 'marginalia-move-stats' });
      const stat = (n: number, label: string) => { const c = stats.createDiv({ cls: 'marginalia-move-stat' }); c.createDiv({ cls: 'marginalia-move-stat-n', text: t(String(n)) }); c.createDiv({ cls: 'marginalia-move-stat-l', text: t(label) }); };
      stat(p.notes.length, 'notes');
      stat(p.attachments.length, 'files');
      stat(new Set(p.notes.map((n) => n.folder)).size, 'folders');
      if (p.excluded) stat(p.excluded, 'left out');
      host.createEl('p', { cls: 'marginalia-move-summary', text: t('{0} notes and {1} files will be added in {2} folders.', p.notes.length, p.attachments.length, new Set(p.notes.map((n) => n.folder)).size) + (p.excluded ? ' ' + t('{0} left out.', p.excluded) : '') });
    } else {
      const v = this.vaultPlan!;
      const stats = host.createDiv({ cls: 'marginalia-move-stats' });
      const stat = (n: number, label: string) => { const c = stats.createDiv({ cls: 'marginalia-move-stat' }); c.createDiv({ cls: 'marginalia-move-stat-n', text: t(String(n)) }); c.createDiv({ cls: 'marginalia-move-stat-l', text: t(label) }); };
      stat(v.total, 'notes read');
      stat(v.moves.length, 'would move');
      stat(v.alreadyFit, 'already fit');
      host.createEl('p', { cls: 'marginalia-move-summary', text: t('{0} of {1} notes would move. {2} already fit.', v.moves.length, v.total, v.alreadyFit) });
      const otherFiles = v.moves.filter((m) => !m.to.toLowerCase().endsWith('.md')).length;
      if (otherFiles) host.createEl('p', { cls: 'marginalia-move-fine', text: t('{0} of these are files that are not notes.', otherFiles) });
      if (v.skipped.length) host.createEl('p', { cls: 'marginalia-move-fine', text: t('{0} would be left where they are because a note with that name is already in the destination.', v.skipped.length) });
    }
    if (importing) {
      const p = this.plan!;
      const g = graphStats(p.notes);
      if (p.extras.length) host.createEl('p', { cls: 'marginalia-move-fine', text: tn(p.extras.length, '{0} extra file will be added: the table or an index note.', '{0} extra files will be added: the table and index notes.', p.extras.length) });
      host.createEl('p', { cls: 'marginalia-move-fine', text: t('In Graph view, {0} of {1} notes will be connected to another note. {2} will start as loose dots.', g.connected, g.notes, g.orphans.length) });
      if (!this.addProperties) host.createEl('p', { cls: 'marginalia-move-fine', text: t('Properties are off, so Bases cannot sort or filter these notes by date or tag.') });
    }
    if (groups.length) this.renderFolderMaps(host, importing);
    host.createEl('h4', { text: t('Folders') });
    const table = host.createDiv({ cls: 'marginalia-move-groups' });
    for (const g of groups.slice(0, 60)) {
      const row = table.createDiv({ cls: 'marginalia-move-group' });
      const cb = row.createEl('input', { attr: { type: 'checkbox', 'aria-label': t('Include {0}', g.group) } });
      cb.checked = !this.excludedGroups.has(g.group);
      cb.addEventListener('change', () => { if (cb.checked) this.excludedGroups.delete(g.group); else this.excludedGroups.add(g.group); this.refreshPreview(host); });
      const input = row.createEl('input', { cls: 'marginalia-move-folder', attr: { type: 'text', 'aria-label': t('Folder for {0}', g.group) } });
      input.value = this.groupFolders[g.group] ?? g.group;
      input.addEventListener('change', () => { const v = input.value.trim(); if (v && v !== g.group) this.groupFolders[g.group] = v; else delete this.groupFolders[g.group]; this.refreshPreview(host); });
      row.createSpan({ cls: 'marginalia-move-count', text: t(String(g.count)) });
      row.createSpan({ cls: 'marginalia-move-examples', text: t(g.examples.join(', ')) });
    }
    if (groups.length > 60) host.createEl('p', { cls: 'marginalia-move-fine', text: t('{0} more folders are not shown. They will still be made.', groups.length - 60) });
    if (importing) {
      host.createEl('h4', { text: t('A few notes, before and after') });
      for (const s of previewSamples(this.plan!, 4)) {
        const card = host.createDiv({ cls: 'marginalia-move-sample' });
        card.createEl('strong', { text: t(s.title) });
        card.createDiv({ cls: 'marginalia-move-fine', text: `${s.from}  →  ${s.to}` });
        card.createDiv({ cls: 'marginalia-move-fine', text: t(s.reason) });
        if (s.snippet) card.createEl('pre', { text: t(s.snippet) });
      }
    } else {
      host.createEl('h4', { text: t('A few notes that would move') });
      for (const m of this.vaultPlan!.moves.slice(0, 5)) { const c = host.createDiv({ cls: 'marginalia-move-sample' }); c.createDiv({ text: `${m.from}  →  ${m.to}` }); c.createDiv({ cls: 'marginalia-move-fine', text: t(m.reason) }); }
      if (!this.vaultPlan!.moves.length) host.createEl('p', { text: t('Nothing would move with this layout. You can still add rules above.') });
    }
    const warns = importing ? this.plan!.warnings : [];
    if (warns.length) { host.createEl('h4', { text: t('Heads up') }); const ul = host.createEl('ul'); for (const w of warns) ul.createEl('li', { text: t(w) }); }
  }

  // ---- 5. confirm ----
  private confirmScreen(): void {
    const importing = this.mode === 'import';
    const count = importing ? this.plan!.notes.length + this.plan!.extras.length + this.plan!.attachments.length : this.vaultPlan!.moves.length;
    const el = this.screen(t('Ready to back up and begin'), importing ? t('This is the last look before anything is written.') : t('This is the last look before any note is moved.'), 3);
    if (!count) { el.createEl('p', { text: t('There is nothing to do with these choices. Go back and change the layout or add a rule.') }); this.nav(el, () => this.designScreen()); return; }
    const ul = el.createEl('ul');
    ul.createEl('li', { text: t('First, a copy of {0} is saved in a hidden backup folder in your vault and read back to check it is complete. If the check fails, nothing else happens.', importing ? t('your original export') : t('the notes about to move')) });
    ul.createEl('li', { text: importing ? t('Then {0} files are added to a holding folder called "{1}". Your existing notes are not touched.', count, STAGING_ROOT) : t('Then {0} notes are moved. Obsidian updates the links that point to them.', count) });
    if (importing) ul.createEl('li', { text: t('You look around the holding folder, then choose to place them in the layout above, or undo it all.') });
    ul.createEl('li', { text: t('You can undo from the command "Undo a Marginalia move". Notes you edit after the move are never undone over your edits.') });
    new Setting(el).setName(t('I already made my own copy')).setDesc(t('Only needed for more than 1 GB, which is too big to back up inside the vault.')).addToggle((tg) => tg.setValue(this.ownCopy).onChange((v) => { this.ownCopy = v; }));
    this.nav(el, () => this.designScreen(), { label: importing ? t('Back up and add to holding folder') : t('Back up and move notes'), run: () => { void this.run(); } });
  }

  // ---- 6. run ----
  private async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true; this.abort = false;
    const importing = this.mode === 'import';
    const el = this.screen(importing ? t('Adding your notes') : t('Moving your notes'), t('Please keep Obsidian open. You can stop at any time and undo what was done.'), 3);
    const progress = el.createEl('progress', { attr: { max: '100', value: '0' } });
    const what = el.createEl('p', { cls: 'marginalia-move-fine', text: t('Backing up…') });
    el.createEl('button', { text: t('Stop') }).addEventListener('click', () => { this.abort = true; });
    const hooks = { aborted: () => this.abort, onProgress: (d: number, total: number, label: string) => { progress.value = total ? Math.round((d / total) * 100) : 0; what.setText(label === 'backup' ? t('Backing up… {0} of {1}', d, total) : t(label)); } };
    const id = this.runId || newMigrationId(this.source!.name);
    this.before = { notes: this.countVaultNotes(), unresolved: this.countUnresolved() };
    try {
      if (importing) {
        const original = this.files.map((f) => ({ path: f.path, size: f.size, read: f.read }));
        const started = await startImport(this.io, { id, source: this.source!.name, original, ownCopyConfirmed: this.ownCopy }, hooks);
        if (!started.ok) { this.fail(started.reason); return; }
        this.log = await stageImport(this.io, started.log, this.plan!, hooks);
        this.busy = false;
        this.reviewScreen();
      } else {
        const r = await organizeVault(this.io, { id, source: this.source!.name, plan: this.vaultPlan!, ownCopyConfirmed: this.ownCopy }, hooks);
        if (!r.ok) { this.fail(r.reason); return; }
        this.log = r.log;
        await this.addOrganizeExtras(this.log);
        this.busy = false;
        await this.doneScreen();
      }
    } catch (error) {
      this.fail(t('Something went wrong: {0}. Anything already done is listed in the log, and you can undo it.', error instanceof Error ? error.message : String(error)));
    }
  }

  /** Base and map files for the folders notes were moved into. Nothing existing is changed. */
  private async addOrganizeExtras(log: MigrationLog): Promise<void> {
    if (!this.addBase && !this.addIndexNotes) return;
    try {
      const tops = this.topFolders(log.moves.map((m) => m.to.includes('/') ? m.to.slice(0, m.to.lastIndexOf('/')) : ''));
      if (!tops.length) return;
      const today = new Date().toISOString().slice(0, 10);
      const paths = this.app.vault.getFiles().map((f) => f.path);
      const files: MapFile[] = [];
      if (this.addIndexNotes) for (const top of tops) files.push(...folderMapNotes(paths, { root: top, rootLabel: top, today }));
      if (this.addBase) files.push({ path: `${this.root ? `${this.root.replace(/\/+$/, '')}/` : ''}${t('Organized notes')} ${today}.base`, content: folderBaseContent({ title: t('Organized notes'), folders: tops }), kind: 'base' });
      await writeMapFiles(this.io, log, files);
    } catch { /* the move itself is done and logged; the extras are optional */ }
  }

  /** The outermost folders in a list, so a Base or map does not repeat folders nested inside another. */
  private topFolders(folders: string[]): string[] {
    const set = [...new Set(folders.filter(Boolean))].sort((a, b) => a.length - b.length);
    return set.filter((f, i) => !set.slice(0, i).some((o) => f === o || f.startsWith(`${o}/`)));
  }

  /** The folders as boxes sized by how many notes each holds: now, and as planned. */
  private renderFolderMaps(host: HTMLElement, importing: boolean): void {
    const after = new Map<string, number>();
    const dir = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
    let before: Map<string, number> | null = null;
    if (importing) for (const n of this.plan!.notes) after.set(n.folder, (after.get(n.folder) ?? 0) + 1);
    else {
      before = new Map();
      const moved = new Map(this.vaultPlan!.moves.map((m) => [m.from, m.to]));
      for (const n of this.vaultNotes) {
        before.set(dir(n.path), (before.get(dir(n.path)) ?? 0) + 1);
        const d = dir(moved.get(n.path) ?? n.path);
        after.set(d, (after.get(d) ?? 0) + 1);
      }
    }
    host.createEl('h4', { text: t('How your folders look') });
    host.createEl('p', { cls: 'marginalia-move-fine', text: t('Each box is a folder. A bigger box holds more notes.') });
    const grid = host.createDiv({ cls: 'marginalia-treemap-grid' });
    const draw = (label: string, counts: Map<string, number>) => {
      const cell = grid.createDiv({ cls: 'marginalia-treemap-cell' });
      cell.createDiv({ cls: 'marginalia-move-fine', text: t(label) });
      this.drawTreemap(cell, buildFolderTree(counts, t('Vault')), label);
    };
    if (before) draw(t('Now'), before);
    draw(before ? t('After') : t('Planned'), after);
  }

  private drawTreemap(host: HTMLElement, tree: TreeNode, label: string): void {
    const W = 420, H = 240;
    const svg = host.createSvg('svg', { cls: 'marginalia-treemap', attr: { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('Folder map: {0}', label) } });
    for (const tile of treemapTiles(tree, W, H)) {
      if (tile.w < 2 || tile.h < 2) continue;
      const g = svg.createSvg('g');
      g.createSvg('title').textContent = `${tile.name}: ${tile.count}`;
      g.createSvg('rect', { cls: `marginalia-treemap-tile marginalia-treemap-d${Math.min(tile.depth, 2)} marginalia-treemap-c${tile.top % 8}`, attr: { x: tile.x, y: tile.y, width: tile.w, height: tile.h, rx: 3 } });
      const room = Math.floor((tile.w - 8) / 6.2);
      if (room >= 4 && tile.h >= 16) {
        const name = tile.name.length > room ? `${tile.name.slice(0, Math.max(1, room - 1))}…` : tile.name;
        g.createSvg('text', { cls: 'marginalia-treemap-label', attr: { x: tile.x + 5, y: tile.y + 13 } }).textContent = `${name} · ${tile.count}`;
      }
    }
  }

  private countVaultNotes(): number {
    return this.app.vault.getMarkdownFiles().filter((f: TFile) => !f.path.startsWith(STAGING_ROOT) && !f.path.startsWith(BACKUP_ROOT)).length;
  }
  private countUnresolved(): number {
    let n = 0;
    for (const links of Object.values(this.app.metadataCache.unresolvedLinks)) for (const c of Object.values(links)) n += c;
    return n;
  }

  /** Counts the export, the plan and the vault against each other. A failure here is reported, never thrown. */
  private async countCheck(): Promise<CountCheck | null> {
    try {
      const log = this.log!;
      if (log.kind === 'import' && this.plan && this.read) {
        const known = new Set<string>();
        for (const f of this.app.vault.getFiles()) { known.add(f.name.toLowerCase()); if (f.extension === 'md') known.add(f.basename.toLowerCase()); }
        return await verifyImport(this.io, log, this.plan, { items: this.read.items.length, attachments: this.read.attachments.length, sameNamePictures: countSameNamePictures(this.read) }, known);
      }
      if (log.kind === 'organize' && this.vaultPlan) {
        await new Promise((r) => window.setTimeout(r, 1500)); // Obsidian re-reads links after a move
        return await verifyOrganize(this.io, log, { planned: this.vaultPlan.moves.length, notesBefore: this.before.notes, notesAfter: this.countVaultNotes(), unresolvedBefore: this.before.unresolved, unresolvedAfter: this.countUnresolved() });
      }
    } catch { /* the check could not run; the report says nothing rather than something wrong */ }
    return null;
  }

  private fail(reason: string): void {
    this.busy = false;
    const el = this.screen(t('Stopped. Nothing was lost.'));
    el.createEl('p', { text: t(reason) });
    if (this.log) el.createEl('p', { text: t('Run the command "Undo a Marginalia move" to take back anything that was already done.') });
    this.nav(el, () => this.confirmScreen());
  }

  // ---- 7. look around, then place ----
  private reviewScreen(): void {
    const log = this.log!;
    const el = this.screen(t('Look around, then choose'), log.status === 'stopped' ? t('You stopped early. What was added is in the holding folder.') : t('Your notes are in the holding folder. Nothing is in its final place yet.'), 3);
    el.createEl('p', { text: t('{0} files are in "{1}/{2}". Open it in the file list to look.', log.created.length, STAGING_ROOT, log.id) });
    if (log.notPlaced.length) { el.createEl('p', { text: t('{0} files could not be added:', log.notPlaced.length) }); const ul = el.createEl('ul'); for (const n of log.notPlaced.slice(0, 20)) ul.createEl('li', { text: `${n.path}: ${n.why}` }); }
    const row = el.createDiv({ cls: 'marginalia-move-nav' });
    row.createEl('button', { text: t('Undo everything') }).addEventListener('click', () => { void this.undo(); });
    row.createEl('button', { cls: 'mod-cta', text: t('Place them in the layout I chose') }).addEventListener('click', () => { void this.place(); });
  }

  private async place(): Promise<void> {
    if (this.busy) return;
    this.busy = true; this.abort = false;
    const el = this.screen(t('Placing your notes'), undefined, 3);
    const progress = el.createEl('progress', { attr: { max: '100', value: '0' } });
    el.createEl('button', { text: t('Stop') }).addEventListener('click', () => { this.abort = true; });
    try {
      this.log = await placeImport(this.io, this.log!, { aborted: () => this.abort, onProgress: (d, total) => { progress.value = total ? Math.round((d / total) * 100) : 0; } });
      this.busy = false;
      await this.doneScreen();
    } catch (error) { this.fail(t('Something went wrong: {0}. Anything already done is listed in the log, and you can undo it.', error instanceof Error ? error.message : String(error))); }
  }

  private async undo(): Promise<void> {
    if (!this.log) return;
    const el = this.screen(t('Undoing'));
    el.createEl('p', { text: t('Putting things back…') });
    try {
      this.log = await undoRun(this.io, this.log);
      const done = this.screen(t('Undone'));
      const u = this.log.undone!;
      done.createEl('p', { text: this.log.kind === 'organize' ? t('{0} notes were moved back.', u.restored) : t('{0} files were moved to your vault\'s trash.', u.trashed) });
      if (u.skipped.length) { done.createEl('p', { text: t('{0} were left alone:', u.skipped.length) }); const ul = done.createEl('ul'); for (const s of u.skipped.slice(0, 20)) ul.createEl('li', { text: `${s.path}: ${s.why}` }); }
      this.nav(done, null, { label: t('Close'), run: () => this.close() });
    } catch (error) { this.fail(error instanceof Error ? error.message : String(error)); }
  }

  // ---- 8. done + report ----
  private async doneScreen(): Promise<void> {
    const log = this.log!;
    const today = new Date().toISOString().slice(0, 10);
    let reportPath = '';
    const check = await this.countCheck();
    try {
      const md = reportMarkdown({ log, sourceName: this.source!.name, plan: this.plan ?? undefined, vaultPlan: this.vaultPlan ?? undefined, warnings: this.plan?.warnings ?? [], today, check: check ?? undefined });
      await this.io.mkdirp(FOLDER_NAMES.reports);
      reportPath = `${FOLDER_NAMES.reports}/${today} ${this.source!.name.replace(/[\\/:*?"<>|#^[\]]/g, ' ')}.md`;
      let n = 2; const base = reportPath.slice(0, -3);
      while (await this.io.exists(reportPath)) reportPath = `${base} ${n++}.md`;
      await this.io.write(reportPath, md);
    } catch { reportPath = ''; }
    const el = this.screen('Done', undefined, 4);
    el.createEl('p', { text: log.kind === 'organize' ? t('{0} notes were moved.', log.moves.length) : t('{0} files are in place.', log.moves.length) });
    if (log.notPlaced.length) el.createEl('p', { text: t('{0} were left where they were. The report lists them.', log.notPlaced.length) });
    if (check) {
      el.createEl('h4', { text: check.ok ? t('Count check: every count matches') : t('Count check: something does not match') });
      const table = el.createEl('table', { cls: 'marginalia-move-check' });
      const head = table.createEl('tr');
      for (const h of [t('Check'), t('Expected'), t('Found')]) head.createEl('th', { text: t(h) });
      for (const r of check.rows) {
        const tr = table.createEl('tr', { cls: r.ok ? '' : 'is-off' });
        tr.createEl('td', { text: t(r.label) });
        tr.createEl('td', { text: t(String(r.expected)) });
        tr.createEl('td', { text: `${r.found} ${r.ok ? '✓' : '✗'}` });
      }
      for (const p of check.problems.slice(0, 5)) el.createEl('p', { cls: 'marginalia-move-fine', text: t(p) });
      if (check.problems.length > 5) el.createEl('p', { cls: 'marginalia-move-fine', text: t('More are listed in the report.') });
    }
    if (reportPath) el.createEl('p', { cls: 'marginalia-move-fine', text: t('A report is saved as "{0}".', reportPath) });
    const row = el.createDiv({ cls: 'marginalia-move-nav' });
    row.createEl('button', { text: t('Undo this') }).addEventListener('click', () => { void this.undo(); });
    if (reportPath) row.createEl('button', { text: t('Open the report') }).addEventListener('click', () => { const f = this.app.vault.getAbstractFileByPath(reportPath); if (f instanceof TFile) void openFileInWorkArea(this.app, f); this.close(); });
    row.createEl('button', { cls: 'mod-cta', text: t('Close') }).addEventListener('click', () => this.close());
  }
}

/** The runs on record that can still be undone, for the "Undo a Marginalia move" command. */
export class UndoMoveModal extends Modal {
  constructor(app: App) { super(app); }
  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.createEl('h2', { text: t('Undo a Marginalia move') });
    const logs = (await listLogs(obsidianVaultIO(this.app))).filter((l) => l.status !== 'undone');
    if (!logs.length) { el.createEl('p', { text: t('There is nothing to undo.') }); return; }
    el.createEl('p', { text: t('Choose a run. Notes you changed since are kept, and listed.') });
    for (const log of logs.slice(0, 20)) {
      new Setting(el).setName(`${log.source} · ${log.startedAt.slice(0, 16).replace('T', ' ')}`)
        .setDesc(log.kind === 'organize' ? t('{0} notes moved', log.moves.length) : t('{0} files added', log.created.length))
        .addButton((b) => b.setButtonText(t('Undo')).onClick(async () => {
          b.setDisabled(true);
          try { const r = await undoRun(obsidianVaultIO(this.app), log); new Notice(r.undone?.skipped.length ? t('Undone, except {0} files you changed.', r.undone.skipped.length) : t('Undone.')); this.close(); }
          catch (error) { new Notice(t('Could not undo: {0}', error instanceof Error ? error.message : String(error))); b.setDisabled(false); }
        }));
    }
  }
  onClose(): void { this.contentEl.empty(); }
}

export const MOVE_SOURCE_COUNT = MIGRATION_SOURCES.length;


/** Pick a folder, then add a Base and map notes for it. Nothing that is already there is changed or moved. */
export class MapFolderModal extends SuggestModal<string> {
  constructor(app: App, private readonly onDone?: () => void) {
    super(app);
    this.setPlaceholder(t('Choose a folder to map, or the whole vault'));
  }
  getSuggestions(query: string): string[] {
    const q = query.toLowerCase();
    const folders = this.app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder && !f.isRoot() && !f.path.split('/').some((s) => s.startsWith('.')) && !f.path.startsWith(STAGING_ROOT)).map((f) => f.path).sort();
    return ['', ...folders].filter((f) => f.toLowerCase().includes(q) || (!f && t('Whole vault').toLowerCase().includes(q)));
  }
  renderSuggestion(folder: string, el: HTMLElement): void { el.setText(folder || t('Whole vault')); }
  onChooseSuggestion(folder: string): void {
    void (async () => {
      const io = obsidianVaultIO(this.app);
      const today = new Date().toISOString().slice(0, 10);
      const label = folder ? folder.slice(folder.lastIndexOf('/') + 1) : t('Vault');
      const paths = this.app.vault.getFiles().filter((f) => !f.path.startsWith(STAGING_ROOT)).map((f) => f.path);
      const files: MapFile[] = [
        ...folderMapNotes(paths, { root: folder, rootLabel: label, today }),
        { path: `${folder ? `${folder}/` : ''}${label} table.base`, content: folderBaseContent({ title: label, folders: folder ? [folder] : [] }), kind: 'base' },
      ];
      const log = await addMapRun(io, { id: newMigrationId(`map ${label}`), source: label, files });
      new Notice(t('Added {0} files for {1}: a table for Bases and a map note in each folder. Nothing that was there changed. "Undo a Marginalia move" removes them.', log.created.length, label), 12000);
      this.onDone?.();
    })().catch((error) => new Notice(t('Something went wrong: {0}. Anything already done is listed in the log, and you can undo it.', error instanceof Error ? error.message : String(error))));
  }
}
