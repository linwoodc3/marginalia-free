import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-work-products-'));
const require = createRequire(import.meta.url);
await esbuild.build({ entryPoints: ['src/services/workProducts.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'products.cjs') });
await esbuild.build({ entryPoints: ['src/services/skillRegistry.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'skills.cjs') });
await esbuild.build({ entryPoints: ['src/services/delimitedText.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'delimited.cjs') });
await esbuild.build({ entryPoints: ['src/docxEditorView.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'editor.cjs'), loader: { '.ttf': 'base64', '.txt': 'text', '.html': 'text' }, external: ['@anthropic-ai/sandbox-runtime'], plugins: [{
  name: 'obsidian-host', setup(build) {
    build.onResolve({ filter: /^(obsidian|electron)$/ }, (args) => ({ path: args.path, namespace: 'host' }));
    build.onLoad({ filter: /.*/, namespace: 'host' }, (args) => ({ contents: args.path === 'electron' ? 'module.exports={shell:{},webUtils:{}}' : 'class Base{};module.exports=new Proxy({FileView:Base,ItemView:Base,Modal:Base,FuzzySuggestModal:Base,SuggestModal:Base,Menu:Base,Setting:Base,Component:Base,Notice:class{},normalizePath:p=>p},{get:(o,k)=>o[k]||Base})', loader: 'js' }));
  },
}] });
const { WORK_FORMATS, workProductPrompt, skillDraftPrompt, visibleWorkProductRequest } = require(path.join(dir, 'products.cjs'));
const { skillSourcesFor, resolveSkillAccess } = require(path.join(dir, 'skills.cjs'));
const { parseDelimitedRows } = require(path.join(dir, 'delimited.cjs'));
const { MarginaliaDocxEditorView } = require(path.join(dir, 'editor.cjs'));
await esbuild.build({ entryPoints: ['src/agent/officeConvert.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'office.cjs') });
const { convertMarkdownToDocx } = require(path.join(dir, 'office.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('every offered format requests an actual file, preserves templates and verifies output', () => {
  for (const [format, label] of Object.entries(WORK_FORMATS)) {
    const prompt = workProductPrompt('document', 'Meeting brief', format);
    assert(prompt.includes(label));
    assert.match(prompt, /without overwriting/);
    assert.match(prompt, /Check the saved result/);
    assert.match(prompt, /unsupported feature before changing it/);
    assert.match(prompt, /keep the chat reply short: link the file, say what was made, and give the one useful next action/);
  }
  assert.throws(() => workProductPrompt('document', '', 'docx'), /Describe/);
  assert.throws(() => workProductPrompt('report', 'Weekly update', 'invalid'), /format/);
});

test('report request retains period/audience and prohibits unsupported productivity claims', () => {
  const prompt = workProductPrompt('report', 'Our weekly update', 'docx', 'October 5–9', 'Project team');
  assert.match(prompt, /Reporting period: October 5–9/);
  assert.match(prompt, /Audience: Project team/);
  assert.match(prompt, /Do not infer productivity.*from AI usage/);
  assert.match(prompt, /Cite source files beside claims/);
  assert.match(prompt, /completed work, work in progress, blockers and next commitments/);
  assert.match(prompt, /preview supplements rather than replaces/);
});

test('skill authoring asks for review before saving or activating, and uses a vault path', () => {
  const prompt = skillDraftPrompt('Review a meeting brief');
  assert.match(prompt, /Do not save or activate it until I approve/);
  assert.match(prompt, /two realistic examples/);
  assert.match(prompt, /Marginalia Skills/);
  assert.throws(() => skillDraftPrompt('  '), /Describe/);
});

test('vault-authored skill is discovered and can be disabled using existing skill controls', async () => {
  const vault = path.join(dir, 'vault');
  const skillDir = path.join(vault, 'Marginalia Skills', 'brief-review');
  await mkdir(skillDir, { recursive: true });
  await writeFile(path.join(skillDir, 'SKILL.md'), '---\nname: brief-review\ndescription: Review our project briefs against the project charter\n---\n\nCheck evidence.');
  const sources = skillSourcesFor(path.join(vault, '.obsidian', 'plugins', 'marginalia'), { skillFolders: [] }, [], vault);
  const access = await resolveSkillAccess(sources, []);
  const skill = access.skills.find((s) => s.name === 'brief-review');
  assert(skill);
  const disabled = await resolveSkillAccess(sources, [skill.key]);
  assert(!disabled.skills.some((s) => s.name === 'brief-review'));
  assert(disabled.blockedSkillDirs.some((d) => d.endsWith('brief-review')));
});

test('CSV preview preserves quoted commas, multiline cells, escaped quotes, BOM and empty trailing cells', () => {
  assert.deepEqual(parseDelimitedRows('\uFEFFName,Notes,Status\r\n"Smith, Jo","First line\r\nSecond ""quoted"" line",\r\n', ','), [
    ['Name', 'Notes', 'Status'], ['Smith, Jo', 'First line\r\nSecond "quoted" line', ''],
  ]);
  assert.deepEqual(parseDelimitedRows('Name\tNotes\nJo\t"Two\tcolumns"', '\t'), [['Name', 'Notes'], ['Jo', 'Two\tcolumns']]);
  assert.deepEqual(parseDelimitedRows('', ','), []);
  assert.deepEqual(parseDelimitedRows('Name\n""\n ', ','), [['Name'], [''], [' ']]);
  assert.throws(() => parseDelimitedRows('Name,Notes\nJo,"unfinished', ','), /closing quote/);
});

function wordView(isDraft) {
  const view = Object.create(MarginaliaDocxEditorView.prototype);
  const file = { path: 'Meeting.docx', basename: 'Meeting', name: 'Meeting.docx', extension: 'docx' };
  Object.assign(view, {
    file, isDraft, dirty: true, saving: false, sourceHash: 'source-hash', trackChanges: true, comments: new Map(), draftComment: null,
    plugin: { settings: { vaultOnlyTempFiles: false } }, vaultBasePath: () => dir, absolutePathFor: () => path.join(dir, file.path),
    editorEl: { innerHTML: '<p>Draft</p>', scrollTop: 0 }, toolbarEl: { isShown: () => false },
    setStatus: (text) => { view.lastStatus = text; }, updateFileLocation: () => {}, loadDocument: async () => { view.reloaded = true; },
  });
  view.written = [];
  view.app = { vault: { adapter: { writeBinary: async (p, bytes) => view.written.push({ p, size: bytes.byteLength }) } } };
  return view;
}

test('saving an existing Word document patches the original in place and never rebuilds it', async () => {
  const view = wordView(false);
  view.buildPatch = () => ({ paragraphs: [{ index: 0, original: 'Brief', base: 'Brief', final: 'Edited brief', tracked: [{ type: 'ins', start: 0, text: 'Edited ' }] }], newParagraphs: [], replacedBlocks: [{ kind: 'table', indexes: [1, 2] }], newComments: [], deleteComments: [], empty: false });
  const commands = [];
  let fail = true;
  view.runDocTools = async (command, args) => {
    commands.push(command);
    assert.equal(args.sourceHash, 'source-hash');assert.equal(args.track, true);assert.equal(args.inputPath, path.join(dir, 'Meeting.docx'));
    assert.deepEqual(args.replacedBlocks, [{ kind: 'table', indexes: [1, 2] }]);
    if (fail) throw new Error('This document changed in another app after you opened it.');
    await writeFile(args.outputPath, 'Patched package');
  };
  assert.equal(await view.save(), false);
  assert.equal(view.written.length, 0, 'a failed patch writes nothing');
  assert(view.dirty, 'edits stay on the page');assert.match(view.lastStatus, /changed in another app/);
  fail = false;
  assert.equal(await view.save(), true);
  assert.deepEqual(commands, ['docx-patch', 'docx-patch']);
  assert.deepEqual(view.written.map((w) => w.p), ['Meeting.docx']);
  assert(!view.dirty);assert(view.reloaded, 'the page reloads from the saved file');
  view.buildPatch = () => ({ paragraphs: [], newParagraphs: [], newComments: [], deleteComments: [], empty: true });
  view.dirty = true;assert.equal(await view.save(), true);assert.equal(view.written.length, 1, 'no change, no write');
});

test('only a draft made in Marginalia is written by the full Word writer', async () => {
  const view = wordView(true);
  view.serializeEditor = () => [{ type: 'paragraph', runs: [{ text: 'Draft' }], commentIds: ['n1'] }];
  view.comments = new Map([['n1', { author: 'Pat', date: '', text: 'Check' }]]);
  let call;
  view.runDocTools = async (command, args) => { call = { command, args };await writeFile(args.outputPath, 'Draft package'); };
  assert.equal(await view.save(), true);
  assert.equal(call.command, 'docx-write-rich');
  assert.deepEqual(call.args.blocks[0].commentIds, [0]);
  assert.deepEqual(call.args.comments.map((c) => [c.id, c.text]), [[0, 'Check']]);
  assert.equal(call.args.trackRevisions, true);
});

test('Word conversation export always uses Marginalia\'s own writer and separate paths for successive exports', async () => {
  const written = [];
  const nativeWriter = async (markdown, outputPath) => { assert.equal(markdown, '# Meeting brief'); written.push(outputPath); await writeFile(outputPath, 'Word package'); };
  const first = await convertMarkdownToDocx('# Meeting brief', dir, 'meeting', nativeWriter);
  const second = await convertMarkdownToDocx('# Meeting brief', dir, 'meeting', nativeWriter);
  assert.deepEqual(written, [first, second]);
  assert.notEqual(first, second);
  assert.match(first, /meeting-[a-f0-9]{8}\.docx$/);
  await assert.rejects(convertMarkdownToDocx('# Brief', dir, 'brief', async () => { throw new Error('Writer unavailable'); }), /Writer unavailable/);
});


test('creation chat shows the request and format without generated instructions', () => {
  for (const format of ['docx', 'xlsx', 'pptx', 'pdf', 'html', 'svg', 'csv', 'md', 'txt']) {
    if (!WORK_FORMATS[format]) continue;
    const prompt = workProductPrompt('document', 'Blank sheet with three headers', format);
    assert.equal(visibleWorkProductRequest(prompt), `Blank sheet with three headers\n\nFormat: ${WORK_FORMATS[format]}`);
    assert.match(prompt, /Check the saved result/);
  }
  for (const task of ['chart', 'report', 'dashboard']) {
    const prompt = workProductPrompt(task, 'Show the monthly trend', 'html', 'October', 'Team');
    assert.match(visibleWorkProductRequest(prompt), /^Show the monthly trend/);
    assert.match(visibleWorkProductRequest(prompt), /Reporting period: October/);
    assert.doesNotMatch(visibleWorkProductRequest(prompt), /Save a new file/);
  }
  const ordinary = 'Explain how to create a document.\n\nRequest: keep this text';
  assert.equal(visibleWorkProductRequest(ordinary), ordinary);
});
