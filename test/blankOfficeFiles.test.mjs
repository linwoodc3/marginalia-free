import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// New Word, Excel and PowerPoint files from scratch or from a template.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-blank-office-'));
const stub = path.join(dir, 'obsidian.cjs');
const electronStub = path.join(dir, 'electron.cjs');
await writeFile(stub, `class FuzzySuggestModal{constructor(app){this.app=app}setPlaceholder(){}open(){globalThis.__lastPicker=this}}
class Modal{constructor(app){this.app=app}}
class Setting{}
class TFile{} class TFolder{} class Notice{constructor(m){globalThis.__lastNotice=m}}
module.exports={FuzzySuggestModal,Modal,Setting,TFile,TFolder,Notice,getLanguage:()=> 'en',normalizePath:p=>p.replace(/\\/+/g,'/').replace(/^\\/|\\/$/g,'')};`);
await writeFile(electronStub, 'module.exports={shell:{openPath:async path=>{globalThis.__resolveOpen?.(path);return globalThis.__openError??\'\';}}};');
await esbuild.build({ entryPoints: ['src/services/blankOfficeFiles.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'api.cjs'), alias: { obsidian: stub, electron: electronStub }, logLevel: 'error' });
const N = createRequire(import.meta.url)(path.join(dir, 'api.cjs'));
const run = promisify(execFile);
test.after(() => rm(dir, { recursive: true, force: true }));

test('each kind and template type maps to the file it makes', () => {
  assert.equal(N.officeKindFor('dotx'), 'docx');
  assert.equal(N.officeKindFor('.XLTX'), 'xlsx');
  assert.equal(N.officeKindFor('potx'), 'pptx');
  assert.equal(N.officeKindFor('docm'), null, 'macro files are not offered');
  assert.equal(N.officeKindFor('md'), null);
  assert.equal(N.templateKindFor('odt'), 'odt');
  assert.equal(N.templateKindFor('.OTT'), 'odt');
  assert.equal(N.templateKindFor('ods'), null);
});

test('new files never overwrite: Untitled, then Untitled 2', () => {
  const taken = new Set(['Marginalia/Documents/Untitled document.docx']);
  assert.equal(N.availableName(p => taken.has(p), 'Marginalia/Documents', 'Untitled document', 'docx'), 'Marginalia/Documents/Untitled document 2.docx');
  assert.equal(N.availableName(() => false, '', 'Untitled workbook', 'xlsx'), 'Untitled workbook.xlsx');
});

test('a .dotx, .xltx or .potx copy becomes an ordinary document; an ordinary file is copied as is', async () => {
  for (const [part, from, to] of [
    ['wordprocessingml', 'wordprocessingml.template.main+xml', 'wordprocessingml.document.main+xml'],
    ['spreadsheetml', 'spreadsheetml.template.main+xml', 'spreadsheetml.sheet.main+xml'],
    ['presentationml', 'presentationml.template.main+xml', 'presentationml.presentation.main+xml'],
  ]) {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', `<Types><Override PartName="/x" ContentType="application/vnd.openxmlformats-officedocument.${from}"/></Types>`);
    zip.file('word/styles.xml', '<keep/>');
    const out = await JSZip.loadAsync(await N.templateAsDocument(await zip.generateAsync({ type: 'uint8array' })));
    const types = await out.file('[Content_Types].xml').async('string');
    assert.match(types, new RegExp(to.replace(/[.+]/g, '\\$&')), part);
    assert.doesNotMatch(types, /template\.main/, part);
    assert.equal(await out.file('word/styles.xml').async('string'), '<keep/>', 'the rest of the template is kept');
  }
  const plain = new JSZip(); plain.file('[Content_Types].xml', '<Types/>');
  const bytes = await plain.generateAsync({ type: 'uint8array' });
  assert.equal(await N.templateAsDocument(bytes), bytes);
  await assert.rejects(N.templateAsDocument(await new JSZip().generateAsync({ type: 'uint8array' })), /not a Word, Excel or PowerPoint file/);
});

test('an OTT becomes an ODT with a matching uncompressed MIME entry, while content and styles stay intact', async () => {
  const original = await readFile('test/fixtures/libreoffice/proposal.odt');
  const zip = await JSZip.loadAsync(original);
  const odtMime = 'application/vnd.oasis.opendocument.text';
  const ottMime = `${odtMime}-template`;
  zip.file('mimetype', ottMime, { compression: 'STORE' });
  zip.file('META-INF/manifest.xml', (await zip.file('META-INF/manifest.xml').async('string')).replace(odtMime, ottMime));
  const template = await zip.generateAsync({ type: 'uint8array' });
  const result = await N.openDocumentFromTemplate(template, 'ott');
  const output = await JSZip.loadAsync(result);
  assert.equal(await output.file('mimetype').async('string'), odtMime);
  assert.match(await output.file('META-INF/manifest.xml').async('string'), /manifest:full-path="\/"[^>]*manifest:media-type="application\/vnd\.oasis\.opendocument\.text"/);
  assert.equal(await output.file('content.xml').async('string'), await zip.file('content.xml').async('string'));
  assert.equal(await output.file('styles.xml').async('string'), await zip.file('styles.xml').async('string'));
  assert.equal(Buffer.from(result).readUInt16LE(8), 0, 'first ZIP entry is stored, not compressed');
  assert.equal(Buffer.from(result).subarray(30, 38).toString(), 'mimetype', 'mimetype is the first ZIP entry');
  assert.equal(await (await JSZip.loadAsync(template)).file('mimetype').async('string'), ottMime, 'the source template is unchanged');
  assert.equal(await N.openDocumentFromTemplate(original, 'odt'), original, 'an ordinary ODT is copied byte for byte');
  await assert.rejects(N.openDocumentFromTemplate(original, 'ott'), /wrong OpenDocument type/);
});

test('ODT and OTT templates make separate ODT files without overwriting a previous copy', async () => {
  const source = await readFile('test/fixtures/libreoffice/proposal.odt');
  const paths = new Set(['Marginalia/Documents/proposal.odt']);
  let saved = null;
  const plugin = { app: { vault: {
    getAbstractFileByPath: path => path === 'Marginalia/Documents' || paths.has(path),
    readBinary: async () => source,
    createBinary: async (path, bytes) => { saved = { path, bytes }; return { path, extension: 'odt' }; },
  } } };
  const template = { name: 'proposal.odt', basename: 'proposal', extension: 'odt' };
  await N.createFromTemplate(plugin, template);
  assert.equal(saved.path, 'Marginalia/Documents/proposal 2.odt');
  assert.deepEqual(Buffer.from(saved.bytes), source);
});

test('choosing an ODT template opens its new copy in the default app', async () => {
  const source = await readFile('test/fixtures/libreoffice/proposal.odt');
  const template = { name: 'proposal.odt', basename: 'proposal', extension: 'odt', path: 'Marginalia/Templates/proposal.odt' };
  const plugin = { settings: {}, app: {
    vault: {
      adapter: { getBasePath: () => '/vault' }, getFiles: () => [template],
      getAbstractFileByPath: path => path === 'Marginalia/Documents',
      readBinary: async () => source,
      createBinary: async (path) => ({ path, extension: 'odt' }),
    },
  } };
  const opened = new Promise(resolve => { globalThis.__resolveOpen = resolve; });
  N.officeFileFromTemplate(plugin, undefined, 'docx');
  globalThis.__lastPicker.onChooseItem(globalThis.__lastPicker.getItems()[0]);
  assert.equal(await opened, path.join('/vault', 'Marginalia', 'Documents', 'proposal.odt'));
  delete globalThis.__resolveOpen;
});

test('the blank workbook and deck the commands ask for are valid files', async () => {
  const xlsx = path.join(dir, 'blank.xlsx'); const pptx = path.join(dir, 'blank.pptx');
  await writeFile(path.join(dir, 'x.json'), JSON.stringify({ outputPath: xlsx, sheets: [{ name: 'Sheet1', rows: [[]] }] }));
  await writeFile(path.join(dir, 'p.json'), JSON.stringify({ outputPath: pptx, slides: [{ title: '' }] }));
  await run(process.execPath, [path.resolve('doc-tools.cjs'), 'xlsx-write', path.join(dir, 'x.json')]);
  await run(process.execPath, [path.resolve('doc-tools.cjs'), 'pptx-write', path.join(dir, 'p.json')]);
  assert.ok((await JSZip.loadAsync(await readFile(xlsx))).file('xl/workbook.xml'));
  const deck = await JSZip.loadAsync(await readFile(pptx));
  assert.equal(Object.keys(deck.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length, 1, 'one empty slide');
});

test('no templates yet: the person is told where to put one', () => {
  N.officeFileFromTemplate({ app: { vault: { getFiles: () => [] } } });
  assert.match(globalThis.__lastNotice, /Marginalia\/Templates/);
});

test('the create dialog offers templates matching its selected file format', () => {
  const files = ['brief.dotx', 'letter.odt', 'memo.ott', 'budget.xltx', 'slides.potx'].map(name => ({
    name, extension: name.split('.').at(-1), path: `Marginalia/Templates/${name}`,
  }));
  const plugin = { app: { vault: { getFiles: () => files } } };
  N.officeFileFromTemplate(plugin, undefined, 'docx');
  assert.deepEqual(globalThis.__lastPicker.getItems().map(file => file.name), ['brief.dotx', 'letter.odt', 'memo.ott']);
  N.officeFileFromTemplate(plugin, undefined, 'xlsx');
  assert.deepEqual(globalThis.__lastPicker.getItems().map(file => file.name), ['budget.xltx']);
  N.officeFileFromTemplate(plugin, undefined, 'pptx');
  assert.deepEqual(globalThis.__lastPicker.getItems().map(file => file.name), ['slides.potx']);
});

test('packaged Halcyon and Crownline examples appear in the template picker', async () => {
  const vault = path.join(dir, 'example-vault');
  const templates = path.join(vault, '.obsidian/plugins/marginalia/examples/house-style-lab/templates');
  await mkdir(templates, { recursive: true });
  await copyFile('examples/house-style-lab/templates/crownline-game-note.docx', path.join(templates, 'crownline-game-note.docx'));
  N.officeFileFromTemplate({ manifest: { id: 'marginalia' }, app: { vault: { adapter: { getBasePath: () => vault }, getFiles: () => [] } } });
  assert.match(globalThis.__lastPicker.getItemText(globalThis.__lastPicker.getItems()[0]), /Crownline Sports Research · Game Note/);
});

test('form fill creates a new safely named file without changing its template', async () => {
  const source = await readFile('examples/house-style-lab/templates/halcyon-decision-note.docx');
  let savedPath = '';
  const plugin = { app: { vault: {
    getAbstractFileByPath: path => path === 'Marginalia/Documents',
    createBinary: async (path, bytes) => { savedPath = path; return { path, bytes }; },
  } } };
  const result = await N.createFilledHouseStyleFile(plugin, {
    name: 'halcyon-decision-note.docx', extension: 'docx', readBinary: async () => source,
  }, { Title: 'Q4: decision / note', AuthoringOrg: 'Halcyon Policy & Analysis', Author: 'Pat', Date: '2026-11-21', Circulation: 'Manager Level', Status: 'Working Draft' });
  assert.equal(savedPath, 'Marginalia/Documents/Q4- decision - note.docx');
  assert.ok(result.bytes.byteLength > 0);
  assert.match(await (await JSZip.loadAsync(source)).file('word/document.xml').async('string'), /\{\{Title\}\}/);
});
