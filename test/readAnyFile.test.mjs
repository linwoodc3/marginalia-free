import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { makeOutlookFixtures } from './fixtures/makeOutlookFixtures.mjs';
import JSZip from 'jszip';

// A person who allows a file to be read expects it read: every work format, no
// Python, no shell, at every access level, attachments included.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-read-any-'));
const vault = path.join(root, 'vault');
const plugin = path.join(vault, '.obsidian', 'plugins', 'marginalia');
const attachments = path.join(plugin, 'agent-sessions', 'attachments');
const files = path.join(vault, 'Files');
await mkdir(attachments, { recursive: true }); await mkdir(files, { recursive: true });
const docTools = path.join(plugin, 'doc-tools.cjs');
const server = path.join(plugin, 'marginalia-analysis-mcp.cjs');
const readerBundle = path.join(root, 'reader.cjs');
const loader = { '.py': 'text', '.txt': 'text', '.ttf': 'base64' };
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader, logLevel: 'silent' });
await esbuild.build({ entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: server, loader, logLevel: 'silent',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' }, banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' } });
await esbuild.build({ stdin: { contents: "export * from './src/agent/fileReader'; export { claudeToolRefusal } from './src/agent/claudeGuard'; export { subscriptionHostTools } from './src/agent/subscriptionHostTools';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: readerBundle, logLevel: 'silent', loader });
const { readFileText, FileReadError, claudeToolRefusal, subscriptionHostTools } = createRequire(import.meta.url)(readerBundle);
// pdf-read and pdf-write need these beside doc-tools.cjs, as in the installed plugin folder.
await copyFile(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'), path.join(plugin, 'pdf.worker.mjs'));
await mkdir(path.join(plugin, 'fonts', 'Roboto'), { recursive: true });
for (const f of ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Italic.ttf', 'Roboto-MediumItalic.ttf']) await copyFile(path.resolve('node_modules/pdfmake/fonts/Roboto', f), path.join(plugin, 'fonts', 'Roboto', f));
test.after(async () => { await rm(root, { recursive: true, force: true }); });

const make = async (command, args) => { const a = path.join(root, `${command}-args.json`); await writeFile(a, JSON.stringify(args)); execFileSync(process.execPath, [docTools, command, a]); };
await make('docx-write', { outputPath: path.join(files, 'proposal.docx'), markdown: '# Office move\n\nRiverside costs $468,000 a year.' });
await make('xlsx-write', { outputPath: path.join(files, 'budget.xlsx'), sheets: [{ name: 'Costs', rows: [['Option', 'Rent'], ['Riverside', 468000]] }] });
await make('xlsx-write', { outputPath: path.join(files, 'budget.ods'), sheets: [{ name: 'Costs', rows: [['Option', 'Rent'], ['Harbor', 412000]] }] });
await make('pptx-write', { outputPath: path.join(files, 'deck.pptx'), title: 'Deck', slides: [{ title: 'Decision', bullets: ['Approve by 15 March'], notes: 'speaker note' }] });
await make('pdf-write', { outputPath: path.join(files, 'memo.pdf'), title: 'Memo', paragraphs: ['Fit-out takes ten weeks.'] });
await make('eml-write', { outputPath: path.join(files, 'note.eml'), from: { email: 'dana@example.com' }, to: [{ email: 'sam@example.com' }], subject: 'Vendor reply', text: 'The vendor signed on Friday.' });
const outlook = makeOutlookFixtures(path.join(files, 'outlook'));
await writeFile(path.join(files, 'plain.txt'), 'Plain words.');
await writeFile(path.join(files, 'table.csv'), 'owner,due\nDana,Friday\n');
// 1x1 PNG
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await writeFile(path.join(files, 'chart.png'), png);
execFileSync('cp', [path.join(files, 'proposal.docx'), path.join(attachments, '1-Office_move_proposal.docx')]);
await writeFile(path.join(plugin, 'data.json'), '{"apiKey":"SECRET"}');
await writeFile(path.join(vault, '.obsidian', 'app.json'), '{}');

// Formats with no structured reader bundled, and the failures that must be named plainly.
const cfb = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
await writeFile(path.join(files, 'notes.rtf'), '{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\f0 Budget is \\b over\\b0  plan.\\par Caf\\\'e9 opens Monday.}');
await writeFile(path.join(files, 'old.doc'), Buffer.concat([cfb, Buffer.alloc(504), Buffer.from('Quarterly travel report for the board', 'utf16le'), Buffer.alloc(64)]));
const odt = new JSZip(); odt.file('content.xml', '<office:document-content><office:body><office:text><text:h>Plan</text:h><text:p>Hire two analysts &amp; one lead.</text:p></office:text></office:body></office:document-content>');
await writeFile(path.join(files, 'plan.odt'), await odt.generateAsync({ type: 'nodebuffer' }));
await writeFile(path.join(files, 'locked.docx'), Buffer.concat([cfb, Buffer.from('EncryptedPackage', 'utf16le')]));
await writeFile(path.join(files, 'broken.docx'), 'this is not a Word file');
await writeFile(path.join(files, 'scan.tiff'), Buffer.from([0x49, 0x49, 0x2a, 0]));
// A scanned page: an image and no text layer.
function scannedPdf() {
  const pixels = Buffer.alloc(40 * 40 * 3, 0x80);
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>',
    null, '<< /Length 31 >>\nstream\nq 200 0 0 200 0 0 cm /Im1 Do Q\nendstream'];
  const parts = [Buffer.from('%PDF-1.4\n')]; const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(parts.reduce((n, b) => n + b.length, 0));
    if (o) parts.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`));
    else parts.push(Buffer.from(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width 40 /Height 40 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${pixels.length} >>\nstream\n`), pixels, Buffer.from('\nendstream\nendobj\n'));
  });
  const xref = parts.reduce((n, b) => n + b.length, 0);
  parts.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return Buffer.concat(parts);
}
await writeFile(path.join(files, 'scan.pdf'), scannedPdf());

const expected = {
  'proposal.docx': /Riverside costs \$468,000/, 'budget.xlsx': /Riverside\t468000/, 'budget.ods': /Harbor\t412000/, 'deck.pptx': /Approve by 15 March[\s\S]*speaker note/,
  'memo.pdf': /ten weeks/, 'note.eml': /vendor signed on Friday/, 'plain.txt': /Plain words/, 'table.csv': /Dana,Friday/,
};

test('every work format reads as text through the bundled Node readers', async () => {
  for (const [name, pattern] of Object.entries(expected)) assert.match((await readFileText(path.join(files, name), docTools)).text, pattern, name);
  assert.match((await readFileText(outlook.sent, docTools)).text, /Test mail/);
  assert.equal((await readFileText(path.join(files, 'notes.rtf'), docTools)).text, 'Budget is over plan.\nCafé opens Monday.');
  const doc = await readFileText(path.join(files, 'old.doc'), docTools);
  assert.match(doc.text, /Quarterly travel report for the board/); assert.match(doc.note, /older Office file/);
  assert.match((await readFileText(path.join(files, 'plan.odt'), docTools)).text, /Plan\nHire two analysts & one lead\./);
  const scan = await readFileText(path.join(files, 'scan.pdf'), docTools);
  assert.equal(scan.images.length, 1); assert.equal(scan.images[0].mimeType, 'image/png'); assert.match(scan.note, /scanned images/);
  assert.equal(Buffer.from(scan.images[0].data, 'base64').subarray(1, 4).toString(), 'PNG');
});

test('a read fails only when the file is missing, protected or damaged, and says which', async () => {
  const failure = async (name) => { try { await readFileText(path.join(files, name), docTools); } catch (err) { return err; } assert.fail(`${name} should not read`); };
  const missing = await failure('nope.docx'), locked = await failure('locked.docx'), broken = await failure('broken.docx'), tiff = await failure('scan.tiff');
  assert.ok(missing instanceof FileReadError);
  assert.equal(missing.kind, 'not_found'); assert.match(missing.message, /^Not found: .*nope\.docx does not exist/);
  assert.equal(locked.kind, 'protected'); assert.match(locked.message, /^Password-protected: locked\.docx/);
  assert.equal(broken.kind, 'damaged'); assert.match(broken.message, /^Damaged: broken\.docx could not be opened as a DOCX file/);
  assert.match(tiff.message, /TIFF image[\s\S]*PNG or JPEG copy/);
});

async function call(profile, calls) {
  const child = spawn(process.execPath, [server], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_READ_ONLY: profile === 'readOnly' ? '1' : '' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const replies = new Map(); let buffer = '';
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out: ${buffer}`)), 60_000);
    child.stdout.on('data', (chunk) => {
      buffer += chunk; let nl;
      while ((nl = buffer.indexOf('\n')) !== -1) { const m = JSON.parse(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); if (m.id) replies.set(m.id, m); }
      if (replies.size >= calls.length + 1) { clearTimeout(timer); resolve(); }
    });
  });
  const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  calls.forEach((args, i) => send({ jsonrpc: '2.0', id: i + 2, method: 'tools/call', params: { name: 'read_file', arguments: args } }));
  try { await done; } finally { child.kill(); }
  return calls.map((_, i) => replies.get(i + 2).result.content);
}

test('read_file works in Read Only for documents, email, images and attachments, and refuses private settings', async () => {
  const paths = [...Object.keys(expected).map((n) => `Files/${n}`), outlook.sent, 'Files/chart.png', path.join(attachments, '1-Office_move_proposal.docx'), path.join(plugin, 'data.json'), '.obsidian/app.json'];
  const results = await call('readOnly', paths.map((p) => ({ path: p })));
  const json = (content) => JSON.parse(content[0].text);
  Object.values(expected).forEach((pattern, i) => { const r = json(results[i]); assert.equal(r.ok, true, `${paths[i]}: ${r.reason}`); assert.match(r.text, pattern, paths[i]); });
  const n = Object.keys(expected).length;
  assert.match(json(results[n]).text, /Test mail/);
  assert.equal(results[n + 1][1].type, 'image'); assert.equal(results[n + 1][1].mimeType, 'image/png');
  assert.match(json(results[n + 2]).text, /Riverside costs/, 'attached file');
  assert.equal(json(results[n + 3]).ok, false); assert.equal(json(results[n + 3]).problem, 'not_allowed'); assert.match(json(results[n + 3]).reason, /^Not allowed: /); assert.doesNotMatch(results[n + 3][0].text, /SECRET/);
  assert.equal(json(results[n + 4]).ok, false);
});

test('long text comes in parts', async () => {
  await writeFile(path.join(files, 'long.txt'), 'x'.repeat(150));
  const [first, second] = await call('askFirst', [{ path: 'Files/long.txt', limit: 100 }, { path: 'Files/long.txt', offset: 100, limit: 100 }]);
  const a = JSON.parse(first[0].text), b = JSON.parse(second[0].text);
  assert.equal(a.text.length, 100); assert.equal(a.nextOffset, 100); assert.equal(b.text.length, 50); assert.equal(b.nextOffset, null);
});

test('Claude is sent to the reader that works, and Codex Read returns the document text', async () => {
  const config = { vaultPath: vault, sessionDir: path.join(plugin, 'agent-sessions'), analysisMcpServerPath: server };
  assert.match(claudeToolRefusal(config, 'readOnly', 'Read', { file_path: 'Files/proposal.docx' }, path.join(root, 'guard')), /marginalia_read_file/);
  assert.equal(claudeToolRefusal(config, 'readOnly', 'Read', { file_path: 'Files/memo.pdf' }, path.join(root, 'guard')), null);
  assert.equal(claudeToolRefusal(config, 'readOnly', 'Read', { file_path: 'Files/plain.txt' }, path.join(root, 'guard')), null);
  const host = subscriptionHostTools(config, process.env);
  const read = await host.invoke('Read', { file_path: 'Files/proposal.docx' });
  assert.match(read.content[0].text, /Riverside costs \$468,000/);
});
