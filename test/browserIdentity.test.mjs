import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({ entryPoints: ['src/services/browserIdentity.ts'], bundle: true, write: false, format: 'cjs', platform: 'node' });
const { browserUserAgent } = { exports: {}, ...(() => { const m = { exports: {} }; new Function('module', 'exports', out.outputFiles[0].text)(m, m.exports); return m.exports; })() };

test('builds the Chrome identity Obsidian presents on each system', () => {
  const base = { obsidianVersion: '1.8.7', chromeVersion: '132.0.0.0', electronVersion: '34.2.0' };
  assert.equal(browserUserAgent({ ...base, isMacOS: true, isWin: false }), 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) obsidian/1.8.7 Chrome/132.0.0.0 Electron/34.2.0 Safari/537.36');
  assert.match(browserUserAgent({ ...base, isMacOS: false, isWin: true }), /Windows NT 10\.0; Win64; x64/);
  assert.match(browserUserAgent({ ...base, isMacOS: false, isWin: false }), /X11; Linux x86_64/);
});

test('without the runtime versions it sends nothing rather than a guess', () => {
  assert.equal(browserUserAgent({ isMacOS: true, isWin: false, obsidianVersion: '1.8.7' }), undefined);
});
