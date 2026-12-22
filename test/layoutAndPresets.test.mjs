import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-layout-'));
await esbuild.build({ entryPoints: ['src/ui/previewPlacement.ts', 'src/providerPresets.ts'], bundle: true, platform: 'node', format: 'cjs', outdir: dir, outExtension: { '.js': '.cjs' }, external: ['obsidian'], logLevel: 'silent' });
const require = createRequire(import.meta.url);
const layout = require(path.join(dir, 'ui', 'previewPlacement.cjs'));
const presets = require(path.join(dir, 'providerPresets.cjs'));
test.after(async () => rm(dir, { recursive: true, force: true }));

/** A small stand-in for Obsidian's workspace: leaves in tab groups, splits and sidebars. */
function fakeWorkspace() {
  const rootSplit = { name: 'root' };
  const leftSplit = { name: 'left', collapsed: false, collapse() { this.collapsed = true; } };
  const rightSplit = { name: 'right', collapsed: false, collapse() { this.collapsed = true; } };
  const leaves = [];
  const calls = [];
  const group = (root) => ({ root, children: [] });
  const leaf = (parent) => {
    const l = {
      parent, type: undefined, view: {},
      getRoot: () => l.parent.root,
      async setViewState(state) { l.type = state.type; l.state = state; if (state.file) l.view = { file: state.file }; },
      getViewState: () => l.state ?? { type: l.type },
      async openFile(file) { l.type = 'document'; l.state = { type: 'document', file }; l.view = { file }; },
      detach() { leaves.splice(leaves.indexOf(l), 1); l.parent.children.splice(l.parent.children.indexOf(l), 1); calls.push('detach'); },
    };
    parent.children.push(l);
    leaves.push(l);
    return l;
  };
  let active = null;
  const mainGroup = group(rootSplit);
  const workspace = {
    rootSplit, leftSplit, rightSplit,
    getLeavesOfType: (type) => leaves.filter((l) => l.type === type),
    // Obsidian puts a new tab in the active tab group.
    getLeaf: (kind) => { calls.push(`getLeaf:${kind}`); return leaf(active?.getRoot() === rootSplit ? active.parent : mainGroup); },
    getLeftLeaf: () => { calls.push('getLeftLeaf'); return leaf(group(leftSplit)); },
    createLeafBySplit: (from, direction) => { calls.push(`split:${direction}:${from.type}`); return leaf(group(rootSplit)); },
    createLeafInParent: (parent) => { calls.push('inGroup'); return leaf(parent); },
    iterateRootLeaves: (cb) => leaves.filter((l) => l.getRoot() === rootSplit).forEach(cb),
    getMostRecentLeaf: () => active,
    revealLeaf: async (l) => { active = l; },
  };
  return { app: { workspace }, leaves, calls, leftSplit, rightSplit, open: (type) => { const l = workspace.getLeaf('tab'); l.type = type; active = l; return l; } };
}

test('full window is the default: the chat opens in the main area and the sidebars fold away', async () => {
  assert.equal(layout.DEFAULT_CHAT_PLACEMENT, 'full');
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'full');
  assert.deepEqual(w.calls, ['getLeaf:tab']);
  assert.equal(w.leftSplit.collapsed, true);
  assert.equal(w.rightSplit.collapsed, true);
});

test('a preview splits beside a full-window chat, and each new result opens as its own tab', async () => {
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'full');
  const chat = w.leaves.find((l) => l.type === 'chat');
  const first = await layout.previewLeaf(w.app, 'chat', 'preview');
  assert.ok(w.calls.includes('split:vertical:chat'));
  assert.notEqual(first.parent, chat.parent);
  const second = await layout.previewLeaf(w.app, 'chat', 'preview');
  assert.notEqual(second, first, 'a new result must not overwrite the open one');
  assert.equal(second.parent, first.parent, 'the new tab joins the preview group');
  assert.equal(w.calls.filter((c) => c.startsWith('split')).length, 1);
  assert.equal(w.leaves.filter((l) => l.type === 'preview').length, 2);
  // Reopening a result that is already in a tab brings that tab forward.
  const again = await layout.previewLeaf(w.app, 'chat', 'preview', (l) => l === first);
  assert.equal(again, first);
  assert.equal(chat.parent.children.length, 1, 'the chat group holds only the chat');
});

test('documents of every type open as tabs beside the chat, never in its group', async () => {
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'full');
  const chat = w.leaves.find((l) => l.type === 'chat');
  await w.app.workspace.revealLeaf(chat);
  const files = ['a.md', 'b.docx', 'c.xlsx', 'd.pptx', 'e.pdf', 'f.png'].map((path) => ({ path }));
  const opened = [];
  for (const file of files) opened.push(await layout.openFileInWorkArea(w.app, file, 'chat'));
  assert.equal(new Set(opened).size, files.length);
  assert.ok(opened.every((l) => l.parent === opened[0].parent && l.parent !== chat.parent));
  assert.equal(chat.parent.children.length, 1);
  // Opening one that is already open brings it forward instead of a duplicate.
  assert.equal(await layout.openFileInWorkArea(w.app, files[1], 'chat'), opened[1]);
});

test('anything opened into the chat group by something else moves beside the chat', async () => {
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'full');
  const chat = w.leaves.find((l) => l.type === 'chat');
  await w.app.workspace.revealLeaf(chat);
  const stray = w.open('markdown');
  stray.state = { type: 'markdown', state: { file: 'note.md' } };
  assert.equal(stray.parent, chat.parent);
  assert.equal(await layout.keepChatGroupClear(w.app, 'chat'), 1);
  assert.deepEqual(chat.parent.children, [chat]);
  const moved = w.leaves.find((l) => l.type === 'markdown');
  assert.notEqual(moved.parent, chat.parent);
  assert.deepEqual(moved.state.state, { file: 'note.md' });
  assert.equal(await layout.keepChatGroupClear(w.app, 'chat'), 0);
});

test('the sidebar layout is left alone by the chat-group guard', async () => {
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'sidebar');
  w.open('markdown');
  assert.equal(await layout.keepChatGroupClear(w.app, 'chat'), 0);
});

test('the sidebar layout keeps the chat in the sidebar and previews as tabs', async () => {
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'sidebar');
  await layout.previewLeaf(w.app, 'chat', 'preview');
  assert.deepEqual(w.calls, ['getLeftLeaf', 'getLeaf:tab']);
  assert.equal(w.leftSplit.collapsed, false);
});

test('a chat left in the sidebar by an older layout moves to the main area once', async () => {
  const w = fakeWorkspace();
  await layout.openChatLeaf(w.app, 'chat', 'sidebar');
  assert.equal(await layout.moveChatToMainArea(w.app, 'chat'), true);
  assert.equal(w.leaves.filter((l) => l.type === 'chat').length, 1);
  assert.equal(w.leaves.find((l) => l.type === 'chat').getRoot(), w.app.workspace.rootSplit);
  assert.equal(await layout.moveChatToMainArea(w.app, 'chat'), false);
});

test('every preview path uses the shared placement, so a new one cannot open a stray tab', async () => {
  for (const file of ['src/view.ts', 'src/previewView.ts']) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /getLeaf\('tab'\);\s*\n\s*await leaf\.setViewState\(\{ type: VIEW_TYPE_MARGINALIA_PREVIEW/, `${file} opens a preview without previewLeaf()`);
  }
  const main = await readFile('src/main.ts', 'utf8');
  assert.match(main, /openChatLeaf\(this\.app, VIEW_TYPE_MARGINALIA/);
  assert.match(main, /workspace\.on\('layout-change'[^\n]*keepClear/);
  const view = await readFile('src/view.ts', 'utf8');
  assert.match(view, new RegExp(`VIEW_TYPE_MARGINALIA = '${layout.CHAT_VIEW_TYPE}'`), 'previewPlacement.CHAT_VIEW_TYPE must match the chat view type');
  assert.doesNotMatch(main, /hasProFeature\([^)]*\)[^\n]*chatPlacement/);
});

test('presets cover enterprise clouds, Mistral and key-free local servers', () => {
  const names = presets.PROVIDER_PRESETS.map((p) => p.displayName);
  for (const name of ['Azure OpenAI', 'Amazon Bedrock', 'Mistral', 'Ollama', 'LM Studio', 'llama.cpp']) assert.ok(names.includes(name), name);
  assert.ok(presets.PROVIDER_PRESETS.filter((p) => p.local).every((p) => p.baseUrl.startsWith('http://localhost:')));
  assert.equal(presets.presetForBaseUrl('https://contoso-ai.openai.azure.com/openai/v1/')?.displayName, 'Azure OpenAI');
  assert.equal(presets.presetForBaseUrl('https://bedrock-mantle.eu-west-1.api.aws/v1')?.displayName, 'Amazon Bedrock');
  assert.equal(presets.presetForBaseUrl('https://evil.example/openai.azure.com/openai/v1'), undefined);
  assert.equal(presets.effectiveProviderApiType({ baseUrl: 'https://api.mistral.ai/v1' }), 'openai-completions');
});

test('no code opens a document or page as a loose tab: everything goes through the work area', async () => {
  const { readdir } = await import('node:fs/promises');
  const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))).flat();
  const offenders = [];
  for (const file of (await walk('src')).filter((f) => f.endsWith('.ts') && !f.endsWith(path.join('ui', 'previewPlacement.ts')))) {
    const source = await readFile(file, 'utf8');
    if (/workspace\.getLeaf\((?:'tab'|"tab"|true)\)|workspace\.openLinkText\(/.test(source)) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'use openFileInWorkArea() or previewLeaf() from src/ui/previewPlacement.ts');
});

test('Word, Excel and PowerPoint tabs each have Expand, like a preview', async () => {
  for (const file of ['src/docxEditorView.ts', 'src/spreadsheetEditorView.ts', 'src/presentationEditorView.ts']) {
    const source = await readFile(file, 'utf8');
    assert.match(source, /addHeaderExpandToggle\(this\.containerEl,/, `${file} has no Expand button`);
    assert.match(source, /onClose\(\)[^]*?this\.expandToggle\?\.dispose\(\)/, `${file} leaves the tab lifted when it closes`);
  }
});
