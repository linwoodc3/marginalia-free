import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// Every common work file opens with nothing else installed: Word and
// PowerPoint 97-2003, Apple iWork, Visio, OpenDocument drawings and EPUB books.
// The .doc and .ppt fixtures were saved by an office suite once; Marginalia
// reads them with its own bundled code.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-legacy-formats-'));
const plugin = path.join(root, 'plugin');
const files = path.join(root, 'files');
await mkdir(plugin, { recursive: true }); await mkdir(files, { recursive: true });
const docTools = path.join(plugin, 'doc-tools.cjs');
const bundle = path.join(root, 'reader.cjs');
const loader = { '.py': 'text', '.txt': 'text', '.ttf': 'base64' };
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader, logLevel: 'silent' });
await esbuild.build({ stdin: { contents: "export * from './src/agent/fileReader'; export { snappyDecompress, iwaStrings } from './src/docTools/legacyFormats';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, logLevel: 'silent', loader });
const m = createRequire(import.meta.url)(bundle);
await copyFile(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'), path.join(plugin, 'pdf.worker.mjs'));
test.after(async () => { await rm(root, { recursive: true, force: true }); });
const fixture = (name) => path.resolve('test/fixtures/legacy-office', name);

test('a Word 97-2003 .doc is read from its own text table, tables kept as rows', async () => {
  const result = await m.readFileText(fixture('lease.doc'), docTools);
  assert.equal(result.format, 'doc');
  assert.equal(result.note, undefined, 'a structured read needs no recovery note');
  assert.match(result.text, /^Lease terms\nRiverside rent is \$468,000 a year — about 4% more than Harbor\./);
  assert.match(result.text, /Option\tRent\nRiverside\t468000\nHarbor\t412000/);
});

test('a PowerPoint 97-2003 .ppt gives each slide its text and its own notes', async () => {
  const result = await m.readFileText(fixture('board.ppt'), docTools);
  assert.equal(result.format, 'ppt');
  assert.match(result.text, /Slide 2\nDecision\nApprove the Riverside lease\nMove in by June\nNotes: Ask finance about deposits\./);
  assert.match(result.text, /Slide 3\nRisks\nFit-out takes ten weeks/);
  assert.doesNotMatch(result.text, /Slide 3[^]*Ask finance/, 'notes stay on their own slide');
  assert.doesNotMatch(result.text, /Click to edit|Notes: \*/, 'master placeholders are not slide text');
});

test('a damaged old Office file still gives its recoverable text', async () => {
  const file = path.join(files, 'scrap.doc');
  await writeFile(file, Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504), Buffer.from('Budget approved for the Harbor option in March', 'utf16le')]));
  const result = await m.readFileText(file, docTools);
  assert.match(result.text, /Budget approved for the Harbor option/);
  assert.match(result.note, /older Office file/);
});

test('an EPUB book is read in spine order without markup', async () => {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>');
  zip.file('OEBPS/content.opf', '<package><manifest><item id="c2" href="ch2.xhtml"/><item id="c1" href="text/ch1.xhtml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>');
  zip.file('OEBPS/text/ch1.xhtml', '<html><head><style>p{}</style></head><body><h1>Chapter&nbsp;one</h1><p>Rent rises 4&#37; a year.</p></body></html>');
  zip.file('OEBPS/ch2.xhtml', '<html><body><p>Chapter two &amp; the move.</p></body></html>');
  const file = path.join(files, 'book.epub');
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  const result = await m.readFileText(file, docTools);
  assert.match(result.text, /Chapter one\nRent rises 4% a year\.\s+Chapter two & the move\./);
  assert.doesNotMatch(result.text, /<|p\{\}/);
});

test('a Visio .vsdx gives shape text page by page', async () => {
  const zip = new JSZip();
  zip.file('visio/pages/pages.xml', '<Pages><Page ID="0" NameU="Process" Name="Process"/><Page ID="1" Name="Owners"/></Pages>');
  zip.file('visio/pages/page1.xml', '<PageContents><Shapes><Shape><Text>Receive <cp IX="0"/>request</Text></Shape><Shape><Text>Approve &amp; file</Text></Shape></Shapes></PageContents>');
  zip.file('visio/pages/page2.xml', '<PageContents><Shapes><Shape><Text>Finance team</Text></Shape></Shapes></PageContents>');
  const file = path.join(files, 'flow.vsdx');
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  const result = await m.readFileText(file, docTools);
  assert.equal(result.text, 'Page: Process\nReceive request\nApprove & file\n\nPage: Owners\nFinance team');
});

test('an OpenDocument drawing (.odg) is read like other OpenDocument files', async () => {
  const zip = new JSZip();
  zip.file('content.xml', '<office:document-content><draw:page><draw:frame><text:p>Org chart</text:p><text:p>Head of Finance</text:p></draw:frame></draw:page></office:document-content>');
  const file = path.join(files, 'org.odg');
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  const result = await m.readFileText(file, docTools);
  assert.match(result.text, /Org chart\nHead of Finance/);
});

// iWork 2013+ stores text in protobuf messages inside Snappy-compressed .iwa chunks.
const varint = (n) => { const out = []; while (n > 127) { out.push((n & 127) | 128); n >>>= 7; } out.push(n); return out; };
const field = (num, bytes) => [...varint((num << 3) | 2), ...varint(bytes.length), ...bytes];
const str = (num, s) => field(num, [...Buffer.from(s, 'utf8')]);
const literalSnappy = (bytes) => { const out = [...varint(bytes.length)]; for (let i = 0; i < bytes.length; i += 60) { const chunk = bytes.slice(i, i + 60); out.push((chunk.length - 1) << 2, ...chunk); } return out; };
const iwa = (payloads) => {
  const messageInfos = payloads.flatMap((p) => field(2, [8, 1, 24, ...varint(p.length)])); // type=1, length=p.length
  const info = [8, 1, ...messageInfos];
  const raw = [...varint(info.length), ...info, ...payloads.flat()];
  const compressed = literalSnappy(raw);
  return Buffer.from([0, compressed.length & 255, (compressed.length >> 8) & 255, compressed.length >> 16, ...compressed]);
};

test('Snappy blocks with copies decompress exactly', () => {
  // "abcd" literal, then copy 8 bytes from offset 4 (1-byte-offset form): abcdabcdabcd
  const block = Uint8Array.from([12, 3 << 2, 0x61, 0x62, 0x63, 0x64, 0x01 | ((8 - 4) << 2), 4]);
  assert.equal(Buffer.from(m.snappyDecompress(block)).toString(), 'abcdabcdabcd');
});

test('an Apple Pages file gives its body text without style names or internal identifiers', async () => {
  const body = [...field(1, [...str(3, 'Quarterly plan for the Riverside move Sign the lease by 15 March.')]), ...str(5, 'Body'), ...str(6, 'TSWP.StorageArchive'), ...str(7, 'HelveticaNeue')];
  const table = [...str(2, 'Owner: Dana in Finance')];
  const zip = new JSZip();
  zip.file('Index/Document.iwa', iwa([body]));
  zip.file('Index/Tables/DataList.iwa', iwa([table]));
  const file = path.join(files, 'plan.pages');
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  const result = await m.readFileText(file, docTools);
  assert.equal(result.format, 'pages');
  assert.match(result.text, /^Quarterly plan for the Riverside move\nSign the lease by 15 March\.\nOwner: Dana in Finance/);
  assert.doesNotMatch(result.text, /\bBody\b|TSWP|HelveticaNeue/);
});

test('every work format is advertised as readable and none is mistaken for plain text', () => {
  const readable = m.readableExtensions();
  for (const ext of ['.txt', '.md', '.csv', '.tsv', '.pdf', '.docx', '.doc', '.rtf', '.odt', '.pptx', '.ppt', '.odp', '.odg', '.xlsx', '.xls', '.xlsm', '.xlsb', '.xlt', '.ods', '.pages', '.numbers', '.key', '.vsdx', '.epub', '.msg', '.eml', '.ics', '.vcf', '.json', '.html']) {
    assert.ok(readable.includes(ext), `${ext} should be readable`);
  }
  for (const f of ['a.doc', 'a.ppt', 'a.pages', 'a.numbers', 'a.key', 'a.vsdx', 'a.epub', 'a.odg', 'a.xlt']) assert.equal(m.isPlainText(f), false, f);
});
