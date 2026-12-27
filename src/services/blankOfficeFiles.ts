import { FuzzySuggestModal, Notice, TFile, TFolder, getLanguage, normalizePath, type App } from 'obsidian';
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { shell } from 'electron';
import os from 'os';
import path from 'path';
import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import type MarginaliaPlugin from '../main';
import { runDocToolsForPlugin } from './docxToolsRunner';
import { createWordDraft } from './wordDraftStore';
import { scratchMkdtemp, cleanupVaultTemp } from '../agent/vaultTemp';
import { MARGINALIA_FOLDERS } from './vaultLayout';
import { fillHouseStyleMetadata, houseStyleProductFor, HOUSE_STYLE_PRODUCTS, type HouseStyleValues } from './houseStyleForms';
import { HouseStyleFormModal } from '../ui/houseStyleFormModal';
import { interfaceLanguage, normalizeLanguageSettings, type Language } from './language';
import { templateStartCopy } from './templateStartCopy';
import { activePolicy } from './adminPolicy';

import { t } from '../i18n/t';
import { openFileInWorkArea } from '../ui/previewPlacement';
function managedWordNotice(): boolean {
  const policy = activePolicy();
  if (!policy?.requiredWordTemplate && !policy?.invalidWordTemplate) return false;
  new Notice(policy.invalidWordTemplate
    ? t('The Word template path in your organization’s policy needs fixing. Ask IT for help.')
    : t('Your organization requires its Word template. Ask Marginalia to create a Word document from your content.'), 8000);
  return true;
}

/**
 * New Word, Excel and PowerPoint files made in Marginalia: blank, or a copy
 * of a template the person keeps in Marginalia/Templates. The template file
 * itself is never opened for editing.
 */
export type OfficeKind = 'docx' | 'xlsx' | 'pptx';
export type TemplateKind = OfficeKind | 'odt';

export const OFFICE_KINDS: Record<OfficeKind, { label: string; untitled: string; templateExts: string[] }> = {
  docx: { label: 'Word document', untitled: 'Untitled document', templateExts: ['docx', 'dotx'] },
  xlsx: { label: 'Excel workbook', untitled: 'Untitled workbook', templateExts: ['xlsx', 'xltx'] },
  pptx: { label: 'PowerPoint presentation', untitled: 'Untitled presentation', templateExts: ['pptx', 'potx'] },
};

export const TEMPLATES_FOLDER = 'Marginalia/Templates';

/** Which kind a template or document file makes, from its extension. */
export function officeKindFor(ext: string): OfficeKind | null {
  const e = ext.toLowerCase().replace(/^\./, '');
  return (Object.keys(OFFICE_KINDS) as OfficeKind[]).find(kind => OFFICE_KINDS[kind].templateExts.includes(e)) ?? null;
}

/** ODT/OTT are text documents, but only DOCX has an in-app editor. */
export function templateKindFor(ext: string): TemplateKind | null {
  const e = ext.toLowerCase().replace(/^\./, '');
  return e === 'odt' || e === 'ott' ? 'odt' : officeKindFor(e);
}

/** "Untitled document.docx", then "Untitled document 2.docx", and so on. */
export function availableName(exists: (vaultPath: string) => boolean, folder: string, base: string, ext: string): string {
  const join = (name: string) => normalizePath(folder ? `${folder}/${name}` : name);
  for (let n = 1; ; n++) {
    const candidate = join(`${base}${n === 1 ? '' : ` ${n}`}.${ext}`);
    if (!exists(candidate)) return candidate;
  }
}

/**
 * Word, Excel and PowerPoint template files (.dotx, .xltx, .potx) differ
 * from ordinary documents by one content type. Changing it makes the copy
 * an ordinary document that opens and saves normally.
 */
const TEMPLATE_TYPES: Array<[string, string]> = [
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'],
  ['application/vnd.openxmlformats-officedocument.presentationml.template.main+xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'],
];

export async function templateAsDocument(bytes: Uint8Array): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const entry = zip.file('[Content_Types].xml');
  if (!entry) throw new Error(t('This template is not a Word, Excel or PowerPoint file.'));
  const types = await entry.async('string');
  const changed = TEMPLATE_TYPES.reduce((xml, [from, to]) => xml.split(from).join(to), types);
  if (changed === types) return bytes;
  zip.file('[Content_Types].xml', changed);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

const ODF_MANIFEST_NS = 'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0';
const ODT_MIME = 'application/vnd.oasis.opendocument.text';
const OTT_MIME = 'application/vnd.oasis.opendocument.text-template';

/** Turn an OTT into an ordinary ODT without changing its content, styles or images. */
export async function openDocumentFromTemplate(bytes: Uint8Array, extension: 'odt' | 'ott'): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const mimeEntry = zip.file('mimetype');
  const manifestEntry = zip.file('META-INF/manifest.xml');
  if (!mimeEntry || !manifestEntry) throw new Error(t('This is not a complete OpenDocument file.'));
  const expected = extension === 'ott' ? OTT_MIME : ODT_MIME;
  if ((await mimeEntry.async('string')).trim() !== expected) throw new Error(t("This .{0} file has the wrong OpenDocument type.", extension));
  const fail = (message: string) => { throw new Error(t("Invalid OpenDocument manifest: {0}", message)); };
  const doc = new DOMParser({ errorHandler: { warning: () => {}, error: fail, fatalError: fail } })
    .parseFromString(await manifestEntry.async('string'), 'application/xml');
  const rootEntry = Array.from(doc.getElementsByTagNameNS(ODF_MANIFEST_NS, 'file-entry'))
    .find(entry => entry.getAttributeNS(ODF_MANIFEST_NS, 'full-path') === '/');
  if (!rootEntry || rootEntry.getAttributeNS(ODF_MANIFEST_NS, 'media-type') !== expected) {
    throw new Error(t('This OpenDocument file has a missing or mismatched root type.'));
  }
  if (extension === 'odt') return bytes;
  if (['META-INF/documentsignatures.xml', 'META-INF/macrosignatures.xml', 'META-INF/packagesignatures.xml'].some(name => zip.file(name))) {
    throw new Error(t('A signed template cannot be copied as ODT without invalidating its signature.'));
  }
  rootEntry.setAttributeNS(ODF_MANIFEST_NS, 'manifest:media-type', ODT_MIME);
  const manifest = new XMLSerializer().serializeToString(doc);
  const output = new JSZip();
  output.file('mimetype', ODT_MIME, { compression: 'STORE', createFolders: false });
  for (const entry of Object.values(zip.files)) {
    if (entry.name === 'mimetype') continue;
    const content = entry.name === 'META-INF/manifest.xml' ? manifest : entry.dir ? '' : await entry.async('uint8array');
    output.file(entry.name, content, { dir: entry.dir, date: entry.date, comment: entry.comment, compression: entry.dir ? 'STORE' : 'DEFLATE', createFolders: false });
  }
  return output.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

async function ensureFolder(app: App, folder: string): Promise<void> {
  if (!folder || app.vault.getAbstractFileByPath(folder)) return;
  await app.vault.createFolder(folder);
}

function vaultBase(plugin: MarginaliaPlugin): string {
  const adapter = plugin.app.vault.adapter as { getBasePath?: () => string };
  if (!adapter.getBasePath) throw new Error(t('New files need the desktop app.'));
  return adapter.getBasePath();
}

const toArrayBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

/** A blank file of this kind in the folder (default: Marginalia/Documents). */
export async function createBlankOfficeFile(plugin: MarginaliaPlugin, kind: OfficeKind, folder: string = MARGINALIA_FOLDERS.documents): Promise<TFile> {
  const app = plugin.app;
  const vault = vaultBase(plugin);
  await ensureFolder(app, folder);
  const target = availableName(p => !!app.vault.getAbstractFileByPath(p) || pendingNames.has(p), folder, OFFICE_KINDS[kind].untitled, kind);
  // The file is built asynchronously; hold the name so a second click made meanwhile takes the next one.
  pendingNames.add(target);
  try { return await buildBlankOfficeFile(plugin, kind, vault, target); } finally { pendingNames.delete(target); }
}

const pendingNames = new Set<string>();

async function buildBlankOfficeFile(plugin: MarginaliaPlugin, kind: OfficeKind, vault: string, target: string): Promise<TFile> {
  const app = plugin.app;
  // A blank Word file goes through the editable draft path, so the Word editor can change it straight away.
  if (kind === 'docx') return createWordDraft(plugin, vault, target);
  const scratch = scratchMkdtemp(vault, plugin.settings.vaultOnlyTempFiles, 'marginalia-new-file-', os.tmpdir());
  try {
    const outputPath = path.join(scratch, `blank.${kind}`);
    if (kind === 'xlsx') await runDocToolsForPlugin(plugin, 'xlsx-write', { outputPath, sheets: [{ name: 'Sheet1', rows: [[]] }] });
    else await runDocToolsForPlugin(plugin, 'pptx-write', { outputPath, slides: [{ title: '' }] });
    return await app.vault.createBinary(target, toArrayBuffer(await readFile(outputPath)));
  } finally { cleanupVaultTemp(scratch); }
}

/** Supported document and template files in Marginalia/Templates, by name. */
export function officeTemplates(app: App): TFile[] {
  const prefix = `${TEMPLATES_FOLDER}/`;
  return app.vault.getFiles()
    .filter(f => f.path.startsWith(prefix) && !f.name.startsWith('~$') && templateKindFor(f.extension))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A new document copied from the template, in the folder (default: Marginalia/Documents). */
export async function createFromTemplate(plugin: MarginaliaPlugin, template: TFile, folder: string = MARGINALIA_FOLDERS.documents): Promise<TFile> {
  const kind = templateKindFor(template.extension);
  if (!kind) throw new Error(`${template.name} is not a supported document template.`);
  const app = plugin.app;
  await ensureFolder(app, folder);
  const source = new Uint8Array(await app.vault.readBinary(template));
  const bytes = kind === 'odt' ? await openDocumentFromTemplate(source, template.extension.toLowerCase() as 'odt' | 'ott') : await templateAsDocument(source);
  const base = template.basename.replace(/\s*\btemplate\b\s*/i, ' ').trim() || (kind === 'odt' ? t('Untitled document') : OFFICE_KINDS[kind].untitled);
  const target = availableName(p => !!app.vault.getAbstractFileByPath(p), folder, base, kind);
  return app.vault.createBinary(target, toArrayBuffer(bytes));
}

/** Fill the metadata fields in one of the Halcyon or Crownline Word/PowerPoint examples. */
interface TemplateChoice { name: string; extension: string; file?: TFile; readBinary: () => Promise<Uint8Array> }

export async function createFilledHouseStyleFile(plugin: MarginaliaPlugin, template: TemplateChoice, values: HouseStyleValues,
  folder: string = MARGINALIA_FOLDERS.documents): Promise<TFile> {
  const product = houseStyleProductFor(template.name);
  const kind = officeKindFor(template.extension);
  if (!product || (kind !== 'docx' && kind !== 'pptx')) throw new Error(t('Choose a Halcyon or Crownline Word or PowerPoint template.'));
  const app = plugin.app;
  await ensureFolder(app, folder);
  const bytes = await fillHouseStyleMetadata(await template.readBinary(), kind, values);
  const base = values.Title.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').replace(/[. ]+$/, '') || product.label;
  const target = availableName(p => !!app.vault.getAbstractFileByPath(p), folder, base, kind);
  return app.vault.createBinary(target, toArrayBuffer(bytes));
}

class TemplatePicker extends FuzzySuggestModal<TemplateChoice> {
  constructor(app: App, private templates: TemplateChoice[], private choose: (file: TemplateChoice) => void, language: Language) {
    super(app);
    this.setPlaceholder(templateStartCopy(language, 'picker'));
  }
  getItems(): TemplateChoice[] { return this.templates; }
  getItemText(file: TemplateChoice): string {
    const product = houseStyleProductFor(file.name);
    const kind = templateKindFor(file.extension);
    return product ? `${product.org} · ${product.label} (${file.extension.toUpperCase()})` : kind === 'odt'
      ? `${path.parse(file.name).name} (${file.extension.toUpperCase()})`
      : `${path.parse(file.name).name} (${OFFICE_KINDS[kind!].label})`;
  }
  onChooseItem(file: TemplateChoice): void { this.choose(file); }
}

function bundledHouseStyleTemplates(plugin: MarginaliaPlugin): TemplateChoice[] {
  const base = (plugin.app.vault.adapter as { getBasePath?: () => string } | undefined)?.getBasePath?.();
  const pluginId = plugin.manifest?.id;
  if (!base || !pluginId) return [];
  const folder = path.join(base, '.obsidian', 'plugins', pluginId, 'examples', 'house-style-lab', 'templates');
  return HOUSE_STYLE_PRODUCTS.flatMap(product => (['docx', 'pptx'] as const).flatMap(extension => {
    const name = `${product.id}.${extension}`;
    const source = path.join(folder, name);
    return existsSync(source) ? [{ name, extension, readBinary: async () => new Uint8Array(await readFile(source)) }] : [];
  }));
}

async function openNew(plugin: MarginaliaPlugin, make: () => Promise<TFile>, label: string,
  copy?: { created: (path: string) => string; failed: (error: string) => string }): Promise<void> {
  try {
    const file = await make();
    if (file.extension === 'odt') {
      const locale = interfaceLanguage(normalizeLanguageSettings(plugin.settings?.language), getLanguage());
      let error = '';
      try { error = await shell.openPath(path.join(vaultBase(plugin), file.path)); }
      catch (cause) { error = (cause as Error).message; }
      new Notice(error ? templateStartCopy(locale, 'openFailed', { path: file.path, error }) : templateStartCopy(locale, 'created', { path: file.path }), error ? 8000 : 5000);
      return;
    }
    await openFileInWorkArea(plugin.app, file);
    new Notice(copy?.created(file.path) ?? t("Created {0}", file.path));
  } catch (error) {
    new Notice(copy?.failed((error as Error).message) ?? t("Could not create the {0}: {1}", label, (error as Error).message), 8000);
  }
}

export function newBlankOfficeFile(plugin: MarginaliaPlugin, kind: OfficeKind, folder?: string): void {
  if (kind === 'docx' && managedWordNotice()) return;
  void openNew(plugin, () => createBlankOfficeFile(plugin, kind, folder), OFFICE_KINDS[kind].label.toLowerCase());
}

/** A blank Markdown note in Marginalia/Documents (or the folder), opened in a new tab. */
export function newBlankNote(plugin: MarginaliaPlugin, folder: string = MARGINALIA_FOLDERS.documents): void {
  const app = plugin.app;
  void openNew(plugin, async () => {
    await ensureFolder(app, folder);
    return app.vault.create(availableName(p => !!app.vault.getAbstractFileByPath(p), folder, t('Untitled note'), 'md'), '');
  }, 'note');
}

export function officeFileFromTemplate(plugin: MarginaliaPlugin, folder?: string, kind?: OfficeKind): void {
  if (kind === 'docx' && managedWordNotice()) return;
  const locale = interfaceLanguage(normalizeLanguageSettings(plugin.settings?.language), getLanguage());
  const templates: TemplateChoice[] = officeTemplates(plugin.app).filter(file => !kind || templateKindFor(file.extension) === kind || (kind === 'docx' && templateKindFor(file.extension) === 'odt')).map(file => ({
    name: file.name, extension: file.extension, file, readBinary: async () => new Uint8Array(await plugin.app.vault.readBinary(file)),
  }));
  const names = new Set(templates.map(file => file.name.toLowerCase()));
  for (const bundled of bundledHouseStyleTemplates(plugin)) if ((!kind || officeKindFor(bundled.extension) === kind) && !names.has(bundled.name.toLowerCase())) templates.push(bundled);
  templates.sort((a, b) => a.name.localeCompare(b.name));
  if (!templates.length) {
    new Notice(kind
      ? templateStartCopy(locale, 'none', { formats: kind === 'docx' ? '.docx / .dotx / .odt / .ott' : `.${kind} / .${OFFICE_KINDS[kind].templateExts[1]}`, folder: TEMPLATES_FOLDER })
      : templateStartCopy(locale, 'noneAll', { folder: TEMPLATES_FOLDER }), 10000);
    return;
  }
  new TemplatePicker(plugin.app, templates, file => {
    if (officeKindFor(file.extension) === 'docx' && managedWordNotice()) return;
    const product = houseStyleProductFor(file.name);
    if (product && ['docx', 'pptx'].includes(file.extension.toLowerCase())) {
      new HouseStyleFormModal(plugin.app, file, product, {
        authorName: plugin.settings.documentAuthorName || plugin.settings.reviewAuthorName,
        authoringOrg: plugin.settings.documentAuthoringOrg,
      }, async values => {
        const made = await createFilledHouseStyleFile(plugin, file, values, folder);
        await openFileInWorkArea(plugin.app, made);
        new Notice(t("Created {0}", made.path));
      }).open();
      return;
    }
    if (file.file) void openNew(plugin, () => createFromTemplate(plugin, file.file!, folder), 'file', {
      created: path => templateStartCopy(locale, 'created', { path }),
      failed: error => templateStartCopy(locale, 'createFailed', { error }),
    });
  }, locale).open();
}

/** The folder a file-menu click means: the folder itself, or the file's folder. */
export function folderFor(file: TFile | TFolder): string {
  return file instanceof TFolder ? file.path : file.parent?.path ?? '';
}
