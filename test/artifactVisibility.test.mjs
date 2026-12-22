import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.artifactVisibility.test.cjs');
await esbuild.build({
  entryPoints: [path.resolve('src/services/artifactVisibility.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: bundlePath,
});
const require = createRequire(import.meta.url);
const { isDocumentToolArgsFile, shouldShowArtifact } = require(bundlePath);
test.after(async () => rm(bundlePath, { force: true }));

test('hides OpenCode argument files and other scratch output under the OS temp root', () => {
  const tempRoot = path.resolve('/private/tmp');
  assert.equal(shouldShowArtifact(path.join(tempRoot, 'opencode', 'read_docx_args.json'), tempRoot), false);
  assert.equal(shouldShowArtifact(path.join(tempRoot, 'marginalia-docx', 'draft.docx'), tempRoot), false);
});

test('keeps requested JSON and document outputs outside runtime scratch visible', () => {
  const tempRoot = path.resolve('/private/tmp');
  assert.equal(shouldShowArtifact(path.resolve('/vault/Exports/summary.json'), tempRoot), true);
  assert.equal(shouldShowArtifact(path.resolve('/vault/Exports/meeting-summary.docx'), tempRoot), true);
});

test('hides document-tool argument JSON written into the vault by an agent', () => {
  const tempRoot = path.resolve('/private/tmp');
  for (const name of ['pptx_args.json', 'read_docx_args.json', 'xlsx-write-rich-args.json', 'pdf-read-args.json']) {
    assert.equal(shouldShowArtifact(path.resolve('/vault', name), tempRoot), false, name);
    assert.equal(isDocumentToolArgsFile(name), true, name);
  }
});

test('does not hide ordinary requested JSON artifacts', () => {
  for (const name of ['summary.json', 'presentation_outline.json', 'pptx_results.json', 'args.json']) {
    assert.equal(isDocumentToolArgsFile(name), false, name);
  }
});

test('does not hide paths that merely share the temp directory prefix', () => {
  const tempRoot = path.resolve('/private/tmp');
  assert.equal(shouldShowArtifact(path.resolve('/private/tmp-output/report.json'), tempRoot), true);
});
