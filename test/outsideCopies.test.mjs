import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-save-back-'));
const bundle = path.join(dir, 'outside.cjs');
await build({ entryPoints: ['src/services/outsideCopies.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', plugins: [{
  name: 'save-back-host', setup(build) {
    build.onResolve({ filter: /^(obsidian|\.\.\/agent\/agentPaths|\.\/outsideCopyIndex|\.\.\/agent\/keepOriginals)$/ }, args => ({ path: args.path, namespace: 'host' }));
    build.onLoad({ filter: /.*/, namespace: 'host' }, args => ({ loader: 'js', contents: ({
      obsidian: 'class Base{};module.exports={Modal:Base,Notice:class{}}',
      '../agent/agentPaths': 'exports.resolveAgentPaths=app=>({vaultPath:app.vaultPath})',
      './outsideCopyIndex': 'exports.loadIndex=async()=>({});exports.saveIndex=async()=>{};exports.originalOf=async()=>null',
      '../agent/keepOriginals': 'exports.nextVersionPath=p=>p+"-2"',
    })[args.path] }));
  },
}] });
const { saveBack } = createRequire(import.meta.url)(bundle);
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('Save back copies the edited presentation or workbook, not its older working file', async () => {
  const vaultPath = path.join(dir, 'vault');
  const original = path.join(dir, 'original.pptx');
  mkdirSync(path.join(vaultPath, 'Working'), { recursive: true });
  mkdirSync(path.join(vaultPath, 'Edited'), { recursive: true });
  writeFileSync(original, 'original bytes');
  writeFileSync(path.join(vaultPath, 'Working', 'deck.pptx'), 'older working bytes');
  writeFileSync(path.join(vaultPath, 'Edited', 'deck.pptx'), 'new edited bytes');
  await saveBack({ vaultPath }, { path: 'Working/deck.pptx' }, { original }, 'Edited/deck.pptx');
  assert.equal(readFileSync(original, 'utf8'), 'new edited bytes');
  assert.equal(readFileSync(path.join(vaultPath, 'Working', 'deck.pptx'), 'utf8'), 'older working bytes');
});
