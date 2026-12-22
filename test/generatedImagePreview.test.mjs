import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { transform } from 'esbuild';

// Exercise the actual completion handler method with a vault and preview boundary.
const source = readFileSync('src/view.ts', 'utf8');
const method = source.slice(source.indexOf('  private async previewGeneratedImage('), source.indexOf('  private async openPathInPreview('));
const { code } = await transform(`class Handler { ${method} }; return Handler;`, { loader: 'ts', target: 'es2022' });
const notices = [];
const Handler = new Function('path', 'existsSync', 'IMAGE_EXTENSIONS', 'Notice', code)(path, existsSync, new Set(['png']), class { constructor(message) { notices.push(message); } });

test('generated image opens from tool output without an assistant embed', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'image-preview-'));
  try {
    await writeFile(path.join(root, 'saved.png'), Buffer.from('image'));
    const opened = [], remembered = [];
    const handler = new Handler();
    handler.turnGeneratedImages = [];
    handler.vaultBasePath = () => root;
    handler.browserSrcForPath = file => `app://${file}`;
    handler.rememberDeliverable = file => remembered.push(file);
    handler.openPreview = async content => opened.push(content);
    const payload = { ok: true, savedFiles: ['saved.png'] };
    await handler.previewGeneratedImage(JSON.stringify(payload));
    await handler.previewGeneratedImage(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(payload) }] }));
    assert.equal(opened.length, 2);
    assert.equal(opened[0].absolutePath, path.join(root, 'saved.png'));
    assert.equal(remembered.length, 2);
    await handler.previewGeneratedImage(JSON.stringify({ ok: false, savedFiles: ['saved.png'] }));
    assert.equal(opened.length, 2);
    for (const file of ['missing.png', '../outside.png']) {
      await handler.previewGeneratedImage(JSON.stringify({ ok: true, savedFiles: [file] }));
    }
    assert.equal(opened.length, 2);
    assert.equal(notices.length, 2);
    assert.match(notices[0], /could not be found inside the vault/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Preview reports load success and failure from image events', () => {
  const source = readFileSync('src/previewView.ts', 'utf8');
  const start = source.indexOf("    if (this.current.kind === 'image') {", source.indexOf('this.renderMovie(this.current)'));
  const end = source.indexOf("    if (this.current.kind === 'pdf')", start);
  const render = new Function(source.slice(start, end));
  let message = '';
  const img = {};
  render.call({ current: { kind: 'image', src: 'app://saved.png', title: 'Saved image' }, bodyEl: {
    addClass: () => {},
    createEl: () => img,
    createDiv: ({ text }) => { message = text; return { setText: text => { message = text; } }; },
  } });
  assert.equal(message, 'Loading image…');
  img.onload(); assert.equal(message, 'Image loaded in Preview.');
  img.onerror(); assert.match(message, /could not load/);
});

test('inline image bytes are saved in the vault before opening Preview', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'inline-image-preview-'));
  try {
    const start = source.indexOf("      case 'generatedImage': {") + "      case 'generatedImage': {".length;
    const end = source.indexOf("      case 'toolCompleted': {", start);
    const body = source.slice(start, end).replace(/\}\s*$/, '').replace('this.pendingImageSaves.push(save);', 'return save;');
    const { code } = await transform(body, { loader: 'ts', target: 'es2022' });
    const fs = await import('node:fs/promises');
    const opened=[];
    const handler={turnGeneratedImages:[],vaultBasePath:()=>root,rememberDeliverable:()=>{},openPathInPreview:async file=>opened.push(file)};
    const bytes=Buffer.from('iVBORw0KGgo=', 'base64');
    await new Function('event','path','mkdir','writeFile','Notice',code).call(handler,{imageUrl:`data:image/png;base64,${bytes.toString('base64')}`},path,fs.mkdir,fs.writeFile,class {constructor(message){throw Error(message);}});
    assert.equal(opened.length,1);
    assert.equal(path.dirname(opened[0]),path.join(root,'Marginalia','Images'));
    assert.deepEqual(await fs.readFile(opened[0]),bytes);
  } finally { await rm(root,{recursive:true,force:true}); }
});
