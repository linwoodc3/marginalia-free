import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-svg-export-'));
const bundle = path.join(dir, 'svg.cjs');
buildSync({ entryPoints: ['src/services/svgVisualExport.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { standaloneSvgStyleValue } = createRequire(import.meta.url)(bundle);
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('SVG export keeps local paint references and rejects external ones', () => {
  assert.equal(standaloneSvgStyleValue('url("#gradient")'), 'url(#gradient)');
  assert.equal(standaloneSvgStyleValue('url(data:image/png;base64,AAAA)'), 'url(data:image/png;base64,AAAA)');
  assert.throws(() => standaloneSvgStyleValue('url(https://example.org/pattern.svg#p)'), /external image, filter or pattern/);
  assert.throws(() => standaloneSvgStyleValue('url(file:///tmp/pattern.svg#p)'), /external image, filter or pattern/);
});
