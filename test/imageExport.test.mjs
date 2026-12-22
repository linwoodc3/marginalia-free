import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-image-export-'));
const bundle = path.join(dir, 'image.cjs');
buildSync({ entryPoints: ['src/services/imageExport.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { imageExtensionFromBytes } = createRequire(import.meta.url)(bundle);
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('an image export uses the real bytes instead of assuming a blob URL is PNG', () => {
  assert.equal(imageExtensionFromBytes(Uint8Array.of(255, 216, 255, 0)), 'jpg');
  assert.equal(imageExtensionFromBytes(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)), 'png');
  assert.equal(imageExtensionFromBytes(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), 'svg');
  assert.equal(imageExtensionFromBytes(new TextEncoder().encode('RIFFxxxxWEBP')), 'webp');
  assert.throws(() => imageExtensionFromBytes(Uint8Array.of(1, 2, 3)), /could not be identified/);
});
