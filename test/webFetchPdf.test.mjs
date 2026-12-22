import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// 2026-12-18: web_fetch refused a PDF ("This address is a file, not a page"), so the Swift
// tracker could only be opened with Codex's own web tool, which kept no copy to check quotes
// against. web_fetch now reads a PDF at a web address as text and keeps that copy.
const dir = await mkdtemp(path.join(tmpdir(), 'web-fetch-pdf-'));
await esbuild.build({ entryPoints: ['src/agent/webTools.ts'], bundle: true, platform: 'node', format: 'cjs', outdir: dir, outExtension: { '.js': '.cjs' }, external: ['obsidian'], logLevel: 'silent' });
const web = createRequire(import.meta.url)(path.join(dir, 'webTools.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

/** A minimal one-page PDF with real text, byte offsets computed. */
function pdfWith(text) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => { const at = body.length; body += `${i + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const URL_PDF = 'https://www.example.org/files/tracker.pdf';
const reply = (bytes, type, extra = {}) => new Response(bytes, { status: 200, headers: { 'content-type': type, 'x-marginalia-final-url': URL_PDF, ...extra } });

test('web_fetch reads a PDF at a web address with Marginalia\'s own reader, and keeps it for quote checks', async () => {
  const docTools = path.resolve('doc-tools.cjs');
  const result = await web.webFetchTool({ url: URL_PDF }, async () => reply(pdfWith('In October 2026 USD was 81.18 percent'), 'application/pdf'), {}, (bytes) => web.pdfTextFromBytes(bytes, docTools));
  assert.equal(result.isError, undefined, JSON.stringify(result.payload));
  assert.match(result.payload.text, /In October 2026 USD was 81\.18 percent/);
  assert.equal(result.payload.content_type, 'application/pdf');
  // The page copy is what check_sources compares quotes with.
  assert.equal(result.page.url, URL_PDF);
  assert.match(result.page.text, /81\.18 percent/);
});

test('a PDF is found by its header when the site labels it octet-stream or not at all', async () => {
  for (const type of ['application/octet-stream', '']) {
    const result = await web.webFetchTool({ url: URL_PDF }, async () => reply(pdfWith('x'), type), {}, async () => 'Read by the PDF reader');
    assert.equal(result.payload.text, 'Read by the PDF reader', type);
  }
  // A page that only mentions the header stays a page.
  const page = await web.webFetchTool({ url: URL_PDF }, async () => reply('<html><title>About PDFs</title><p>Files begin with %PDF-1.7</p></html>', 'text/html'), {}, async () => { throw new Error('not a PDF'); });
  assert.equal(page.payload.title, 'About PDFs');
  assert.match(page.payload.text, /%PDF-1\.7/);
});

test('a large PDF is fetched again whole; one past the limit, a scan or a damaged file is explained', async () => {
  const sizes = [];
  const growing = async (_url, options) => { sizes.push(options.maxBytes); return reply(pdfWith('x'), 'application/pdf', sizes.length === 1 ? { 'x-marginalia-truncated': '1' } : {}); };
  const whole = await web.webFetchTool({ url: URL_PDF }, growing, {}, async () => 'Whole text');
  assert.equal(whole.payload.text, 'Whole text');
  assert.equal(whole.payload.truncated, undefined);
  assert.deepEqual(sizes, [5 * 1024 * 1024, 40 * 1024 * 1024]);

  const huge = await web.webFetchTool({ url: URL_PDF }, async () => reply(pdfWith('x'), 'application/pdf', { 'x-marginalia-truncated': '1' }), {}, async () => 'never');
  assert.equal(huge.isError, true);
  assert.match(huge.payload.error, /larger than 40 MB/);

  const scan = await web.webFetchTool({ url: URL_PDF }, async () => reply(pdfWith('x'), 'application/pdf'), {}, async () => '   ');
  assert.match(scan.payload.error, /no text layer/);
  assert.equal(scan.page, undefined);

  const damaged = await web.webFetchTool({ url: URL_PDF }, async () => reply(Buffer.from('%PDF-1.4 broken'), 'application/pdf'), {}, async () => { throw new Error('Invalid PDF structure'); });
  assert.match(damaged.payload.error, /could not be read: Invalid PDF structure/);
});

test('Office files and images are still refused as files', async () => {
  for (const type of ['image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']) {
    const result = await web.webFetchTool({ url: URL_PDF }, async () => reply(Buffer.from('PK\u0003\u0004'), type), {}, async () => { throw new Error('not called'); });
    assert.match(result.payload.error, /a file, not a page/, type);
  }
});
