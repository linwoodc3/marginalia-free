import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.summarizeCorpusFiles.test.cjs');
// 'electron' only resolves inside a real Obsidian/Electron process — it
// has no node_modules entry at all under plain `node --test`. The three
// functions this test exercises never touch `shell` (summarizeCorpus.ts's
// only use of it is inside an onClick closure this test never calls), but
// the top-level `import { shell } from 'electron'` still runs at module
// load regardless — aliased to a harmless local stub so the module loads
// at all, same reasoning as externalizing 'obsidian'/'../main' below.
const electronStubPath = path.resolve('.electron-stub.test.cjs');
// 'obsidian' is a types-only npm package with no runtime entry, but
// docxToolsRunner.ts (pulled in transitively) imports FileSystemAdapter as
// a real value — same fix as electron: a minimal stub, never exercised by
// the three functions under test.
const obsidianStubPath = path.resolve('.obsidian-stub.test.cjs');
const fsp = await import('node:fs/promises');
await fsp.writeFile(electronStubPath, 'module.exports = { shell: { showItemInFolder() {}, openPath() {} } };\n', 'utf8');
await fsp.writeFile(obsidianStubPath, 'class FileSystemAdapter {}\nclass Modal {}\nclass Notice {}\nclass TFile {}\nmodule.exports = { FileSystemAdapter, Modal, FuzzySuggestModal: class {}, Notice, TFile, MarkdownRenderer: {}, ItemView: class {}, setIcon() {} };\n', 'utf8');

await esbuild.build({
  entryPoints: [path.resolve('src/skills/summarizeCorpus.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  alias: { electron: electronStubPath, obsidian: obsidianStubPath },
  external: ['../main', './main'],
  // previewView.ts renders saved review reports with the viz library, which embeds the report font.
  loader: { '.ttf': 'base64', '.py': 'text', '.txt': 'text', '.html': 'text' },
  outfile: bundlePath,
  logLevel: 'silent',
});

const require = createRequire(import.meta.url);
const { listCorpusFiles, describeCorpusFile, mapWithConcurrency, chunkCorpusText, corpusFingerprint, batchCorpusEvidence } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(electronStubPath, { force: true });
  await rm(obsidianStubPath, { force: true });
});

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-corpus-test-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('listCorpusFiles: finds files matching the extension set, recursively', async () => {
  await withTempDir(async (dir) => {
    await mkdir(path.join(dir, 'sub'), { recursive: true });
    await writeFile(path.join(dir, 'a.md'), 'x');
    await writeFile(path.join(dir, 'b.txt'), 'x');
    await writeFile(path.join(dir, 'sub', 'c.pdf'), 'x');
    await writeFile(path.join(dir, 'ignored.png'), 'x');

    const found = await listCorpusFiles(dir, new Set(['md', 'txt', 'pdf']));
    const names = found.map((f) => path.basename(f)).sort();
    assert.deepEqual(names, ['a.md', 'b.txt', 'c.pdf']);
  });
});

test('listCorpusFiles: skips hidden directories and known non-content directories', async () => {
  await withTempDir(async (dir) => {
    await mkdir(path.join(dir, '.obsidian'), { recursive: true });
    await mkdir(path.join(dir, '.git'), { recursive: true });
    await mkdir(path.join(dir, 'node_modules'), { recursive: true });
    await writeFile(path.join(dir, '.obsidian', 'hidden.md'), 'x');
    await writeFile(path.join(dir, '.git', 'also-hidden.md'), 'x');
    await writeFile(path.join(dir, 'node_modules', 'dep.md'), 'x');
    await writeFile(path.join(dir, 'real.md'), 'x');

    const found = await listCorpusFiles(dir, new Set(['md']));
    assert.deepEqual(found.map((f) => path.basename(f)), ['real.md']);
  });
});

test('listCorpusFiles: an unreadable subdirectory is skipped, not fatal to the whole scan', async () => {
  await withTempDir(async (dir) => {
    const lockedDir = path.join(dir, 'locked');
    await mkdir(lockedDir, { recursive: true });
    await writeFile(path.join(lockedDir, 'inside.md'), 'x');
    await writeFile(path.join(dir, 'visible.md'), 'x');

    const fs = await import('node:fs/promises');
    await fs.chmod(lockedDir, 0o000);
    try {
      const found = await listCorpusFiles(dir, new Set(['md']));
      // The locked directory's contents may or may not be reachable
      // depending on the running user's own privileges (root in some CI
      // environments bypasses chmod entirely) — the only invariant this
      // test actually requires is that the scan doesn't throw and the
      // definitely-visible file is always found.
      assert.ok(found.some((f) => path.basename(f) === 'visible.md'));
    } finally {
      await fs.chmod(lockedDir, 0o755);
    }
  });
});

test('listCorpusFiles: empty directory returns an empty list, not an error', async () => {
  await withTempDir(async (dir) => {
    const found = await listCorpusFiles(dir, new Set(['md']));
    assert.deepEqual(found, []);
  });
});

test('listCorpusFiles: a nonexistent directory returns an empty list rather than throwing', async () => {
  const found = await listCorpusFiles('/definitely/does/not/exist/anywhere', new Set(['md']));
  assert.deepEqual(found, []);
});

test('describeCorpusFile: a file inside the vault gets a vault-relative label and path', async () => {
  await withTempDir(async (vaultDir) => {
    const absolutePath = path.join(vaultDir, 'sources', 'report.md');
    const result = describeCorpusFile(vaultDir, absolutePath);
    assert.equal(result.vaultRelativePath, 'sources/report.md');
    assert.equal(result.label, 'sources/report.md');
    assert.equal(result.extension, 'md');
  });
});

test('describeCorpusFile: a file OUTSIDE the vault gets vaultRelativePath null and the absolute path as its label', async () => {
  await withTempDir(async (vaultDir) => {
    await withTempDir(async (otherDir) => {
      const absolutePath = path.join(otherDir, 'report.pdf');
      const result = describeCorpusFile(vaultDir, absolutePath);
      assert.equal(result.vaultRelativePath, null);
      assert.equal(result.label, path.resolve(absolutePath));
    });
  });
});

test('describeCorpusFile: a sibling directory that merely starts with the same string as the vault path is NOT misclassified as inside it', async () => {
  await withTempDir(async (parent) => {
    const vaultDir = path.join(parent, 'vault');
    const lookalikeDir = path.join(parent, 'vault-other'); // starts with "vault" but is a different directory
    await mkdir(vaultDir, { recursive: true });
    await mkdir(lookalikeDir, { recursive: true });
    const absolutePath = path.join(lookalikeDir, 'file.md');
    const result = describeCorpusFile(vaultDir, absolutePath);
    assert.equal(result.vaultRelativePath, null, 'a lookalike sibling path must not be treated as inside the vault');
  });
});

test('mapWithConcurrency: runs every item exactly once and preserves result order regardless of completion order', async () => {
  const items = [50, 10, 30, 5, 40];
  const results = await mapWithConcurrency(items, 2, async (ms) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return ms * 2;
  });
  assert.deepEqual(results, [100, 20, 60, 10, 80]);
});

test('mapWithConcurrency: never runs more than the given limit at once', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const items = Array.from({ length: 10 }, (_, i) => i);
  await mapWithConcurrency(items, 3, async () => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 10));
    inFlight--;
  });
  assert.ok(maxInFlight <= 3, `expected at most 3 concurrent, saw ${maxInFlight}`);
});

test('mapWithConcurrency: an empty item list resolves immediately with an empty result', async () => {
  const results = await mapWithConcurrency([], 4, async () => 1);
  assert.deepEqual(results, []);
});


test('chunkCorpusText: long documents are covered completely within the budget', () => {
  const text = 'a'.repeat(150001) + ' final finding';
  const chunks = chunkCorpusText(text);
  assert.equal(chunks.join(''), text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 12000));
  assert.deepEqual(chunkCorpusText(''), []);
  assert.throws(() => chunkCorpusText('a', 0));
});

test('corpusFingerprint: source identity and contents invalidate stale checkpoints', () => {
  const original = [{label: 'a.md', text: 'original'}];
  assert.equal(corpusFingerprint(original), corpusFingerprint(original));
  assert.notEqual(corpusFingerprint(original), corpusFingerprint([{label: 'a.md', text: 'updated'}]));
  assert.notEqual(corpusFingerprint(original), corpusFingerprint([{label: 'b.md', text: 'original'}]));
});

test('batchCorpusEvidence: bounds reduce inputs without dropping evidence', () => {
  const blocks = Array.from({length: 17}, (_, i) => `${i}:` + 'x'.repeat(4000));
  const batches = batchCorpusEvidence(blocks);
  assert.deepEqual(batches.flat(), blocks);
  assert.ok(batches.every((batch) => batch.join('').length <= 24000));
  assert.throws(() => batchCorpusEvidence(['x'.repeat(24001)]));
});
