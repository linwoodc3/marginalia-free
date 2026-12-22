import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { Document, Packer, Paragraph } from 'docx';

test('Word editor preview keeps empty paragraphs without changing ordinary previews', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-docx-empty-'));
  try {
    const script = path.join(dir, 'doc-tools.cjs');
    buildSync({ entryPoints: ['src/docTools/docTools.ts'], outfile: script, bundle: true, platform: 'node', format: 'cjs',
      loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
      define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
      banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' }, logLevel: 'silent' });
    const inputPath = path.join(dir, 'blank.docx');
    writeFileSync(inputPath, await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('Before'), new Paragraph(''), new Paragraph('After')] }] })));
    const convert = (preserveEmptyParagraphs) => {
      const argsPath = path.join(dir, 'args.json');
      writeFileSync(argsPath, JSON.stringify({ inputPath, preserveEmptyParagraphs }));
      const output = execFileSync(process.execPath, [script, 'docx-to-html', argsPath], { encoding: 'utf8' });
      return JSON.parse(output.trim().split('\n').pop()).html;
    };
    assert.equal(convert(true), '<p>Before</p><p></p><p>After</p>');
    assert.equal(convert(false), '<p>Before</p><p>After</p>');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
