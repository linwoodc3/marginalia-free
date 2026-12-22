import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// One editorial design across every output: decks, Word, PDF and report
// pages take the same profiles as movies, keep Custom colours exactly,
// record the profile in file metadata, and report what a format cannot do
// (a document cannot type) instead of pretending.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-editorial-'));
const entry = path.join(dir, 'entry.ts');
await writeFile(entry, [
  `export * from ${JSON.stringify(path.resolve('src/services/editorialDesign.ts'))};`,
  `export * from ${JSON.stringify(path.resolve('src/services/designPreview.ts'))};`,
  `export { renderReportPage } from ${JSON.stringify(path.resolve('src/agent/viz/viz.ts'))};`,
  `export { workProductPrompt, workProductRequestLine } from ${JSON.stringify(path.resolve('src/services/workProducts.ts'))};`,
].join('\n'));
const bundle = path.join(dir, 'editorial.cjs');
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, loader: { '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
const docTools = path.resolve('.editorial.docTools.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
const E = createRequire(import.meta.url)(bundle);
test.after(async () => { await rm(dir, { recursive: true, force: true }); await rm(docTools, { force: true }); });

const run = async (sub, args) => {
  const file = path.join(dir, `${sub}-${Math.random().toString(36).slice(2)}.json`);
  await writeFile(file, JSON.stringify(args));
  return JSON.parse(execFileSync('node', [docTools, sub, file], { encoding: 'utf8' }).trim().split('\n').at(-1));
};

test('decks carry every profile: supplied marks, readable text, the profile in the file metadata', async () => {
  for (const [profile, mark, font] of [['economist-inspired', 'E3120B', 'Arial'], ['reuters-inspired', 'FF8000', 'Arial'], ['nyt-inspired', '000000', 'Georgia']]) {
    const outputPath = path.join(dir, `${profile}.pptx`);
    const result = await run('pptx-write', { outputPath, design: { profile }, title: 'Claims rose in three of four regions', slides: [{ title: 'North drove the rise', bullets: ['Up 30%'] }] });
    assert.equal(result.profile, profile);
    const zip = await JSZip.loadAsync(await readFile(outputPath));
    const slide = await zip.file('ppt/slides/slide1.xml').async('string');
    assert.match(slide, new RegExp(`srgbClr val="${mark}"`), `${profile}: mark colour`);
    assert.match(slide, new RegExp(`typeface="${font}"`));
    assert.match(await zip.file('docProps/core.xml').async('string'), new RegExp(`marginalia.editorial/1 profile=${profile}`));
  }
});

test('Custom keeps the person\'s colours exactly in Word and PowerPoint; a bad colour is refused, not replaced', async () => {
  const overrides = { accent: '#7A1FA2', ink: '#1A1A1A', font: 'serif' };
  const docx = path.join(dir, 'custom.docx');
  const d = await run('docx-write', { outputPath: docx, design: { profile: 'custom', overrides }, markdown: '# Claims rose\n\nNorth drove it.' });
  assert.equal(d.profile, 'custom');
  const zip = await JSZip.loadAsync(await readFile(docx));
  const styles = await zip.file('word/styles.xml').async('string');
  assert.match(styles, /w:ascii="Georgia"/);
  assert.match(styles, /w:val="1A1A1A"/);
  assert.match(await zip.file('docProps/core.xml').async('string'), /profile=custom/);
  const pptx = path.join(dir, 'custom.pptx');
  await run('pptx-write', { outputPath: pptx, design: { profile: 'custom', overrides: { ...overrides, base: 'economist' } }, title: 'T', slides: [{ title: 'S', bullets: ['b'] }] });
  assert.match(await (await JSZip.loadAsync(await readFile(pptx))).file('ppt/slides/slide1.xml').async('string'), /srgbClr val="7A1FA2"/);
  assert.throws(() => execFileSync('node', [docTools, 'pptx-write', path.join(dir, 'x.json')], { stdio: 'pipe' }));
  await assert.rejects(run('pptx-write', { outputPath: path.join(dir, 'bad.pptx'), design: { profile: 'custom', overrides: { accent: 'purple' } }, title: 'x' }));
});

test('choose-for-me says which and why; an existing style name still works', async () => {
  const r = await run('pptx-write', { outputPath: path.join(dir, 'auto.pptx'), style: 'choose for me', title: 'Timeline of the outage', slides: [{ title: 'What happened, step by step', bullets: ['09:12 alert', '09:40 rollback in 2026'] }] });
  assert.equal(r.profile, 'reuters-inspired');
  assert.match(r.designReason, /Chose Reuters-inspired because/);
  assert.equal((await run('pptx-write', { outputPath: path.join(dir, 'old.pptx'), style: 'nyt', title: 'x' })).style, 'nyt');
});

test('a document cannot type: the ledger fails it with a limitation; exact words are checked', async () => {
  const r = await run('docx-write', { outputPath: path.join(dir, 'ledger.docx'), design: { profile: 'nyt', requirements: [
    { id: 'typing', exactRequest: 'make the title type itself out', priority: 'hard', acceptanceTest: 'characters appear one by one' },
    { id: 'words', exactRequest: 'use the phrase "North drove it"', priority: 'hard', acceptanceTest: 'phrase appears verbatim' },
    { id: 'style', exactRequest: 'NYT style please', priority: 'hard', acceptanceTest: 'NYT-inspired profile' },
  ] }, markdown: '# Claims rose\n\nNorth drove it.' });
  const by = Object.fromEntries(r.requirements.map((x) => [x.id, x]));
  assert.equal(by.typing.status, 'failed');
  assert.match(by.typing.limitation, /DOCX cannot do "typing".*movie or MP4/);
  assert.equal(by.words.checks.semantic, 'passed');
  assert.equal(by.style.checks.semantic, 'passed');
  assert.match(r.ledger, /2\/3 explicit requirements met in the spec/);
  assert.match(r.ledger, /failed: typing/);
});

test('PDF carries the design and its metadata', async () => {
  const out = path.join(dir, 'brief.pdf');
  const r = await run('pdf-write', { outputPath: out, title: 'Claims rose', paragraphs: ['North drove it.'], design: { profile: 'reuters-inspired' } });
  assert.equal(r.profile, 'reuters-inspired');
  const pdf = (await readFile(out)).toString('latin1');
  assert.match(pdf, /marginalia\.editorial\/1 profile=reuters-inspired/);
});

test('report pages: a custom design replaces the colours; presets stay on their tuned tokens', () => {
  const resolved = E.resolveDesign([{ from: 'artifact', profile: 'custom', overrides: { accent: '#7A1FA2', background: '#FAF7F0' } }], { target: 'html' });
  const html = E.renderReportPage({ title: 'T', source: 'S', style: resolved.style, pageTokens: E.pageTokensFor(resolved), blocks: [] });
  assert.match(html, /--bg:#FAF7F0/);
  assert.match(html, /--mark:#7A1FA2/);
  const focus = /--focus:(#[0-9A-Fa-f]{6})/.exec(html)[1];
  assert.ok(focus, 'a readable text accent is derived');
});

test('the picker previews the same content in every design; only the look changes', () => {
  const texts = (p) => p.shapes.filter((s) => s.tag === 'text').map((s) => s.text).join('|');
  const previews = E.EDITORIAL_PROFILES.map((p) => E.designPreview(p, p === 'custom' ? { accent: '#7A1FA2' } : undefined));
  assert.equal(new Set(previews.map(texts)).size, 1, 'identical words and numbers');
  const fills = previews.slice(0, 4).map((p) => JSON.stringify(p.shapes.map((s) => s.attrs.fill)));
  assert.equal(new Set(fills).size, 4, 'four different looks');
  assert.ok(texts(previews[0]).includes('North drove the rise in claims'));
  const spanish = E.designPreview('economist-inspired', undefined, 'es');
  const arabic = E.designPreview('economist-inspired', undefined, 'ar');
  assert.match(texts(spanish), /El norte lidera/);
  assert.match(texts(arabic), /الشمال/);
  assert.equal(spanish.shapes.filter((s) => s.tag === 'rect').length, previews[0].shapes.filter((s) => s.tag === 'rect').length);
});

test('request lines name the design in plain words; prompts carry the shared design instruction and the honesty rule', () => {
  assert.equal(E.workProductRequestLine('document', 'Brief', 'pptx', '', '', { profile: 'choose-for-me' }), 'Create a PowerPoint presentation, Choose for me: Brief');
  const prompt = E.workProductPrompt('document', 'Brief', 'docx', '', '', { profile: 'custom', overrides: { accent: '#7A1FA2' } });
  assert.match(prompt, /Design: Custom/);
  assert.match(prompt, /"accent":"#7A1FA2"/);
  assert.match(prompt, /cannot type, animate or play a time-lapse/);
  assert.match(E.editorialInstruction('nyt-inspired'), /exactRequest/);
});
