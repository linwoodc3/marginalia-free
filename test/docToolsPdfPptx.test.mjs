import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';
import JSZip from 'jszip';

const bundlePath = path.resolve('.docTools.pdfpptx.test.cjs');
// pdf-read resolves its worker script relative to its OWN __dirname at
// runtime (see docTools.ts's pdfRead) — since this test's bundle lives at
// the repo root, same as the real doc-tools.cjs build, the worker file
// needs to sit there too. Copied directly here (not depending on a prior
// `npm run build` having already produced it) so this test is
// self-contained.
const workerPath = path.resolve('pdf.worker.mjs');

// Bundled the same way esbuild.config.mjs's docToolsConfig does (real Node
// CLI, not part of the browser bundle) — docTools.ts calls main() at
// module load against process.argv, so it has to run as a real subprocess
// the same way the agent's shell tool actually invokes doc-tools.cjs, not
// be `require()`d directly into this test process.
await esbuild.build({
  entryPoints: [path.resolve('src/docTools/docTools.ts')],
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: bundlePath,
});
// The committed worker is the transfer-safe build (scripts/transfer-safe.mjs); keep it.
if (!existsSync(workerPath)) copyFileSync(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'), workerPath);

test.after(async () => {
  await rm(bundlePath, { force: true });
});

function run(subcommand, args, cwd) {
  const argsPath = path.join(cwd, `${subcommand}-args.json`);
  return writeFile(argsPath, JSON.stringify(args), 'utf8').then(() => {
    const stdout = execFileSync('node', [bundlePath, subcommand, argsPath], { encoding: 'utf8' });
    return JSON.parse(stdout.trim().split('\n').at(-1));
  });
}

test('pdf-read extracts text from a real PDF via pdf.js', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-pdfread-'));
  try {
    // A hand-built, correctly cross-referenced minimal PDF (single page,
    // one BT/Tj text-showing operator, standard Helvetica — no embedded
    // font needed) rather than depending on an external converter being installed
    // on whatever machine runs this test.
    const pdfPath = path.join(dir, 'sample.pdf');
    await writeFile(pdfPath, buildMinimalPdf('Marginalia pdf-read test'), 'latin1');

    const result = await run('pdf-read', { inputPath: pdfPath }, dir);
    assert.equal(result.ok, true);
    assert.equal(result.pageCount, 1);
    assert.deepEqual(result.pages, ['Marginalia pdf-read test']);
    assert.equal(result.text, 'Marginalia pdf-read test');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pdf-read with outputPath writes full pages to disk and returns only a preview on stdout', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-pdfread-out-'));
  try {
    const pdfPath = path.join(dir, 'sample.pdf');
    await writeFile(pdfPath, buildMinimalPdf('Outfile test'), 'latin1');
    const outputPath = path.join(dir, 'pages.json');

    const result = await run('pdf-read', { inputPath: pdfPath, outputPath }, dir);
    assert.equal(result.ok, true);
    assert.equal(result.outputPath, outputPath);
    assert.equal(result.pageCount, 1);
    assert.ok(result.preview.includes('Outfile test'));
    assert.equal(result.pages, undefined);

    const { readFile } = await import('node:fs/promises');
    const written = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.deepEqual(written.pages, ['Outfile test']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pptx-read recovers slide text and speaker notes from a pptx-write round trip', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-pptxread-'));
  try {
    const pptxPath = path.join(dir, 'sample.pptx');
    const writeResult = await run(
      'pptx-write',
      {
        outputPath: pptxPath,
        title: 'Marginalia Test Deck',
        slides: [
          { title: 'Slide One', bullets: ['First bullet', 'Second bullet'], notes: 'speaker note one' },
          { title: 'Slide Two', bullets: ['Only bullet on slide two'] },
        ],
      },
      dir,
    );
    assert.equal(writeResult.ok, true);

    const readResult = await run('pptx-read', { inputPath: pptxPath }, dir);
    assert.equal(readResult.ok, true);
    assert.equal(readResult.slideCount, 3); // title slide + 2 content slides
    assert.equal(readResult.slides[0].text, 'Marginalia Test Deck');
    assert.equal(readResult.slides[1].text, 'Slide One\nFirst bullet\nSecond bullet');
    assert.ok(readResult.slides[1].notes.includes('speaker note one'));
    assert.equal(readResult.slides[2].text, 'Slide Two\nOnly bullet on slide two');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writing editor slides without a deck title keeps the visible slide count', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-pptx-editor-'));
  try {
    const outputPath = path.join(dir, 'edited.pptx');
    const slides = [{ title: 'First', bullets: ['One'] }, { title: 'Second', bullets: ['Two'] }];
    const written = await run('pptx-write', { outputPath, slides }, dir);
    assert.equal(written.slideCount, slides.length);
    const read = await run('pptx-read', { inputPath: outputPath }, dir);
    assert.deepEqual(read.slides.map((slide) => slide.text.split('\n')[0]), ['First', 'Second']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pptx-read follows the deck slide order and keeps notes with their slide', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-pptx-order-'));
  try {
    const outputPath = path.join(dir, 'reordered.pptx');
    await run('pptx-write', { outputPath, slides: [{ title: 'First', notes: 'First note' }, { title: 'Second', notes: 'Second note' }] }, dir);
    const zip = await JSZip.loadAsync(await readFile(outputPath));
    const presentation = await zip.file('ppt/presentation.xml').async('text');
    const list = /<p:sldIdLst>([\s\S]*?)<\/p:sldIdLst>/;
    const entries = [...presentation.match(list)[1].matchAll(/<p:sldId\b[^>]*\/>/g)].map((match) => match[0]);
    assert.equal(entries.length, 2);
    zip.file('ppt/presentation.xml', presentation.replace(list, `<p:sldIdLst>${entries.reverse().join('')}</p:sldIdLst>`));
    await writeFile(outputPath, await zip.generateAsync({ type: 'nodebuffer' }));
    const read = await run('pptx-read', { inputPath: outputPath }, dir);
    assert.deepEqual(read.slides.map((slide) => slide.text), ['Second', 'First']);
    assert.match(read.slides[0].notes, /Second note/);
    assert.match(read.slides[1].notes, /First note/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Minimal, correctly cross-referenced single-page PDF with one text-showing operator — enough for pdf.js to parse cleanly with no xref-recovery warnings. */
function buildMinimalPdf(text) {
  const objects = {};
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objects[3] = '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  const stream = `BT /F1 24 Tf 72 712 Td (${text}) Tj ET`;
  objects[5] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i <= 5; i++) {
    offsets[i] = Buffer.byteLength(pdf, 'latin1');
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 6\n0000000000 65535 f \n`;
  for (let i = 1; i <= 5; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}
