import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

const directory = await mkdtemp(path.join(tmpdir(), 'marginalia-source-browser-'));
await esbuild.build({ entryPoints: ['src/ui/summarySourceModal.ts', 'src/services/summaryLocalBrowser.ts'], bundle: true, platform: 'node', format: 'cjs', outdir: directory, plugins: [{ name: 'ui-host', setup(build) {
  build.onResolve({ filter: /^(obsidian|electron)$/ }, (args) => ({ path: args.path, namespace: 'host' }));
  build.onResolve({ filter: /workStarterArt$/ }, () => ({ path: 'art', namespace: 'host' }));
  build.onLoad({ filter: /.*/, namespace: 'host' }, (args) => ({ contents: args.path === 'electron' ? 'export const remote = undefined; export const webUtils = {};' : args.path === 'art' ? 'export function renderWorkStarterArt() {}' : `
class Element {
 constructor(text='') { this.text=text; this.children=[]; this.style={}; this.buttons=[]; }
 addClass() {} setAttribute() {} setText(text) { this.text=text; } remove() { this.removed=true; }
 empty() { this.children=[]; this.buttons=[]; }
 createEl(tag, options={}) { const child=new Element(options.text); this.children.push(child); return child; }
 createDiv() { return this.createEl('div'); }
 addEventListener(name, fn) { this[name]=fn; }
}
export class Modal { constructor(app) { this.app=app; this.contentEl=new Element(); } open(){this.onOpen();} close(){this.onClose();} }
export class Notice {}
class Control { constructor(){ this.inputEl=new Element(); this.selectEl=this.inputEl; this.buttonEl={ setAttr(){} }; } setButtonText(s){this.text=s;return this;} setDisabled(v){this.disabled=v;return this;} setCta(){this.cta=true;return this;} removeCta(){this.cta=false;return this;} onClick(f){this.click=f;return this;} addOptions(){return this;} addOption(){return this;} onChange(f){this.change=f;return this;} setPlaceholder(){return this;} setValue(){return this;} }
export class Setting { constructor(el){this.el=el.createDiv();} setName(name){this.el.children.push(new Element(name));return this;} setDesc(){return this;} addButton(fn){const b=new Control();this.el.buttons.push(b);fn(b);return this;} addDropdown(fn){fn(new Control());return this;} addText(fn){fn(new Control());return this;} addTextArea(fn){fn(new Control());return this;} }
` }));
} }] });
const require = createRequire(import.meta.url);
const { SummarySourceModal } = require(path.join(directory, 'ui/summarySourceModal.js'));
const { listSummaryLocalDirectory, summaryLocalParent } = require(path.join(directory, 'services/summaryLocalBrowser.js'));
function texts(el) { return [el.removed ? '' : el.text, ...el.children.flatMap(texts)].join(' '); }
function elements(el) { return [el, ...el.children.flatMap(elements)]; }
function buttons(el) { return [...el.buttons, ...el.children.flatMap(buttons)]; }
async function settle() { await new Promise((resolve) => setTimeout(resolve, 30)); }
/** "More ways to add" is closed at first; the folder browser loads when it opens. */
async function openMoreWays(modal) { const details = elements(modal.contentEl).find((el) => el.toggle); details.open = true; details.toggle(); await settle(); }
const app = { vault: { adapter: { getBasePath: () => directory } } };
test.after(async () => rm(directory, { recursive: true, force: true }));

test('lists real folders and documents without recursively reading folder contents', async () => {
  await mkdir(path.join(directory, 'Folder'));
  await writeFile(path.join(directory, 'report.txt'), 'source');
  const entries = await listSummaryLocalDirectory(directory);
  assert.equal(entries[0].name, 'Folder');
  assert.equal(entries[0].folder, true);
  assert.ok(entries.some((e) => e.name === 'report.txt' && !e.folder));
  assert.equal(summaryLocalParent(path.join(directory, 'Folder')), directory);
  await assert.rejects(listSummaryLocalDirectory(path.join(directory, 'missing')), /ENOENT/);
});
test('opens local browser while connector discovery is pending and adds real file/folder selections', async () => {
  let resolve;
  const connectors = new Promise((r) => resolve = r);
  let selection;
  const modal = new SummarySourceModal(app, () => connectors, (input) => selection = input);
  modal.open();
  assert.match(texts(modal.contentEl), /Choose documents/);
  assert.match(texts(modal.contentEl), /More ways to add/);
  assert.match(texts(modal.contentEl), /Loading Drive connections/);
  await settle();
  assert.doesNotMatch(texts(modal.contentEl), /report.txt/, 'the folder browser waits until it is opened');
  await openMoreWays(modal);
  assert.match(texts(modal.contentEl), /report.txt/);
  buttons(modal.contentEl).find((b) => b.text === 'Add this folder').click();
  const reportRow = elements(modal.contentEl).find((el) => el.children.some((child) => child.text === 'report.txt'));
  buttons(reportRow).find((b) => b.text === 'Add').click();
  await buttons(modal.contentEl).find((b) => b.text === 'Summarize').click();
  assert.ok(selection.folderPaths.includes(directory));
  assert.deepEqual(selection.filePaths, [path.join(directory, 'report.txt')]);
  resolve({}); await settle();
  assert.equal(modal.contentEl.children.length, 0, 'late discovery must not reopen closed UI');
});
test('failed connector discovery is visible and retry can recover without losing local selections', async () => {
  let calls = 0;
  const modal = new SummarySourceModal(app, async () => { if (!calls++) throw new Error('offline'); return {}; }, () => {});
  modal.open(); await settle();
  assert.match(texts(modal.contentEl), /Could not load Drive connections: offline/);
  elements(modal.contentEl).find((el) => el.text === 'Retry Drive connections').click(); await settle();
  assert.match(texts(modal.contentEl), /Add a Google Drive connector/);
  assert.doesNotMatch(texts(modal.contentEl), /Could not load Drive/);
  modal.close();
});
test('opens a local folder and can select it while empty, without Electron remote', async () => {
  let selection;
  const modal = new SummarySourceModal(app, {}, (input) => selection = input);
  modal.open(); await settle();
  await openMoreWays(modal);
  const folderRow = elements(modal.contentEl).find((el) => el.children.some((child) => child.text === 'Folder'));
  buttons(folderRow).find((b) => b.text === 'Open folder').click(); await settle();
  assert.match(texts(modal.contentEl), /This folder is empty/);
  buttons(modal.contentEl).find((b) => b.text === 'Add this folder').click();
  await buttons(modal.contentEl).find((b) => b.text === 'Summarize').click();
  assert.deepEqual(selection.folderPaths, [path.join(directory, 'Folder')]);
});
test('one accent at a time: Choose documents until something is picked, then Summarize; hidden folders are not listed', async () => {
  await mkdir(path.join(directory, '.hidden-system'), { recursive: true });
  const modal = new SummarySourceModal(app, {}, () => {});
  modal.open(); await settle();
  const choose = buttons(modal.contentEl).find((b) => b.text === 'Choose documents');
  const summarize = buttons(modal.contentEl).find((b) => b.text === 'Summarize');
  assert.equal(choose.cta, true);
  assert.notEqual(summarize.cta, true);
  assert.equal(summarize.disabled, true);
  buttons(modal.contentEl).find((b) => b.text === 'Whole vault').click();
  assert.equal(choose.cta, false);
  assert.equal(summarize.cta, true);
  assert.equal(summarize.disabled, false);
  assert.match(texts(modal.contentEl), /Selected \(1\)/);
  await openMoreWays(modal);
  assert.doesNotMatch(texts(modal.contentEl), /\.hidden-system/);
  buttons(modal.contentEl).find((b) => b.text === 'Remove').click();
  assert.equal(choose.cta, true);
  assert.equal(summarize.disabled, true);
  modal.close();
});
