import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// Windows and air-gap readiness: OpenCode stays offline and away from the
// person's own Claude files, console windows stay hidden, the preview's
// saves never launch Obsidian as Node, and a note keeps all of its content
// when it is saved as Word.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-readiness-'));
const bridge = path.join(dir, 'bridge.cjs');
await esbuild.build({ stdin: { contents: "export * from './src/agent/openCodeBridge';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: bridge, logLevel: 'silent' });
const { openCodeConfigEnv } = createRequire(import.meta.url)(bridge);
const docTools = path.join(dir, 'doc-tools.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });

test.after(() => rm(dir, { recursive: true, force: true }));

test('every OpenCode launch is kept offline and ignores the person’s own ~/.claude files', () => {
  const env = openCodeConfigEnv('{}', dir);
  for (const name of ['MODELS_FETCH', 'DEFAULT_PLUGINS', 'AUTOUPDATE', 'LSP_DOWNLOAD', 'SHARE', 'CLAUDE_CODE', 'PROJECT_CONFIG']) {
    assert.equal(env[`OPENCODE_DISABLE_${name}`], '1', name);
  }
  const runtime = readFileSync('src/agent/openCodeRuntime.ts', 'utf8');
  const launches = runtime.match(/\.\.\.openCodeConfigEnv\(/g) ?? [];
  assert.equal(launches.length, 4, 'all four OpenCode launches take their env from openCodeConfigEnv');
});

test('OpenCode and other console programs start with their window hidden on Windows', () => {
  const runtime = readFileSync('src/agent/openCodeRuntime.ts', 'utf8');
  const spawns = [...runtime.matchAll(/spawn\((?:\[status\.executablePath|status\.executablePath|\[executablePath|executablePath),[\s\S]*?\}\)/g)];
  assert.equal(spawns.length, 8);
  for (const [call] of spawns) assert.match(call, /windowsHide: true/);
  for (const file of ['src/services/docxToolsRunner.ts', 'src/agent/gitAware.ts', 'src/agent/piRuntime.ts']) {
    assert.match(readFileSync(file, 'utf8'), /windowsHide: true/, file);
  }
});

test('the preview never runs doc tools through Obsidian’s own binary (its RunAsNode fuse is off)', () => {
  const preview = readFileSync('src/previewView.ts', 'utf8');
  assert.doesNotMatch(preview, /ELECTRON_RUN_AS_NODE: '1'/);
  assert.match(preview, /runDocToolsForPlugin(<[^>]*>)?\(this\.plugin, 'docx-write'/);
  assert.match(preview, /runDocToolsForPlugin\(this\.plugin, 'xlsx-write'/);
});

/** 2x1 red PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8Dwn4GB4T8ADfsC/qkyT+AAAAAASUVORK5CYII=', 'base64');

async function writeNote(markdown, extra = {}) {
  const note = path.join(dir, `note-${Math.random().toString(36).slice(2)}.md`);
  await writeFile(note, markdown, 'utf8');
  const outputPath = note.replace(/\.md$/, '.docx');
  const args = path.join(dir, `args-${path.basename(note)}.json`);
  await writeFile(args, JSON.stringify({ outputPath, inputPath: note, ...extra }));
  const result = JSON.parse(execFileSync(process.execPath, [docTools, 'docx-write', args], { encoding: 'utf8' }).trim().split('\n').pop());
  const zip = await JSZip.loadAsync(await readFile(outputPath));
  const xml = await zip.file('word/document.xml').async('string');
  const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([p]) => ({
    xml: p,
    text: [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(''),
    level: /<w:ilvl w:val="(\d+)"/.exec(p)?.[1],
  }));
  return { result, zip, xml, paragraphs };
}

test('Save as Word keeps nested list items at their level and leaves out front matter', async () => {
  const { paragraphs, result } = await writeNote('---\ntitle: Hidden\ntags: [a]\n---\n# Plan\n\n- one\n  - nested two\n    - deeper three\n- four\n\n1. first\n   - inside numbered\n2. second\n\n- [x] done task\n');
  assert.equal(result.ok, true);
  const text = paragraphs.map((p) => p.text);
  assert.ok(!text.some((t) => t.includes('title: Hidden')), 'front matter is not body text');
  assert.equal(paragraphs.find((p) => p.text === 'Plan')?.xml.includes('Heading1'), true);
  assert.equal(paragraphs.find((p) => p.text === 'nested two')?.level, '1');
  assert.equal(paragraphs.find((p) => p.text === 'deeper three')?.level, '2');
  assert.equal(paragraphs.find((p) => p.text === 'inside numbered')?.level, '1');
  assert.ok(text.includes('1. first') && text.includes('2. second') && text.includes('four'));
  assert.ok(text.includes('☒ done task'));
});

test('Save as Word carries links, strikethrough, footnotes, callouts and local images', async () => {
  await writeFile(path.join(dir, 'chart.png'), PNG);
  const { paragraphs, zip, result } = await writeNote([
    'See [the site](https://example.com) and ~~old~~ text and [[Other note|that note]].[^src]',
    '',
    '> [!warning] Check this',
    '> Body of the callout.',
    '',
    '![Chart](chart.png)',
    '',
    '![[chart.png]]',
    '',
    '![Web](https://example.com/a.png) ![Gone](missing.png)',
    '',
    '[^src]: Annual report, p. 4.',
  ].join('\n'));
  const lead = paragraphs[0];
  assert.match(lead.xml, /<w:hyperlink/);
  assert.match(lead.xml, /<w:strike\/>/);
  assert.match(lead.xml, /<w:footnoteReference w:id="1"\/>/);
  assert.match(lead.text, /that note/);
  assert.doesNotMatch(lead.text, /\[\[|\[\^/);
  const footnotes = await zip.file('word/footnotes.xml').async('string');
  assert.match(footnotes, /Annual report, p\. 4\./);
  const title = paragraphs.find((p) => p.text === 'Check this');
  assert.ok(title && /<w:b\/>/.test(title.xml), 'callout title is bold, [!warning] marker removed');
  assert.ok(!paragraphs.some((p) => p.text.includes('[!warning]')));
  assert.equal(paragraphs.filter((p) => p.xml.includes('<w:drawing>')).length, 2);
  assert.ok(Object.keys(zip.files).some((f) => f.startsWith('word/media/')));
  assert.deepEqual(result.warnings, ['Web image not embedded (no download): https://example.com/a.png', 'Image not found: missing.png']);
  assert.ok(paragraphs.some((p) => p.text.includes('[Image: Gone]')), 'a missing image stays visible as text');
});

test('plain Markdown without images or footnotes reports no warnings', async () => {
  const { result } = await writeNote('# Title\n\nJust text.');
  assert.equal(result.ok, true);
  assert.equal(result.warnings, undefined);
});
