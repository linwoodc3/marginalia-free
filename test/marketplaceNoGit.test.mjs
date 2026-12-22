import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// No Git on the computer: GitHub marketplaces and plugins still install, as a
// ZIP over HTTPS. Settings reads the result through overview().
const dir = await mkdtemp(path.join(os.tmpdir(), 'mkt-nogit-'));
await esbuild.build({ entryPoints: ['src/services/managedPlugins.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'mp.cjs'), logLevel: 'silent' });
const { ManagedPluginManager, githubRepo } = createRequire(import.meta.url)(path.join(dir, 'mp.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

async function githubZip() {
  const zip = new JSZip();
  const top = 'team-market-HEAD/';
  zip.file(`${top}.claude-plugin/marketplace.json`, JSON.stringify({ name: 'team', plugins: [{ name: 'writer', description: 'Drafts memos', category: 'writing', source: './plugins/writer' }] }));
  zip.file(`${top}plugins/writer/.claude-plugin/plugin.json`, JSON.stringify({ name: 'writer', version: '1.2.0', description: 'Drafts memos' }));
  zip.file(`${top}plugins/writer/skills/memo/SKILL.md`, '---\nname: memo\ndescription: Draft a memo\n---\nWrite it.');
  return zip.generateAsync({ type: 'uint8array' });
}

test('GitHub addresses are recognized', () => {
  assert.deepEqual(githubRepo('https://github.com/team/market.git'), { owner: 'team', repo: 'market' });
  assert.deepEqual(githubRepo('git@github.com:team/market.git'), { owner: 'team', repo: 'market' });
  assert.equal(githubRepo('https://gitlab.com/team/market.git'), null);
});

test('without Git, a GitHub marketplace connects and installs from its ZIP, and Settings sees it', async () => {
  const root = await mkdtemp(path.join(dir, 'store-'));
  const urls = [];
  const bytes = await githubZip();
  const manager = new ManagedPluginManager(root, {
    storage: { claude: path.join(root, 'claude'), codex: path.join(root, 'codex') },
    git: async () => { throw Object.assign(new Error('missing'), { code: 'GIT_MISSING' }); },
    download: async (url) => { urls.push(url); return bytes; },
  });
  assert.match((await manager.execute('/plugin marketplace add team/market')).message, /Added team/);
  assert.match((await manager.execute('/plugin install writer@team')).message, /Installed writer@team/);
  assert.ok(urls.every((url) => url === 'https://codeload.github.com/team/market/zip/HEAD'), urls.join(', '));
  const [market] = await manager.overview();
  assert.equal(market.name, 'team');
  assert.deepEqual(market.plugins.map((p) => [p.id, p.installed, p.category]), [['writer@team', true, 'writing']]);
});

test('a private or missing GitHub repository explains what to do', async () => {
  const root = await mkdtemp(path.join(dir, 'store-'));
  const manager = new ManagedPluginManager(root, {
    storage: { claude: path.join(root, 'claude'), codex: path.join(root, 'codex') },
    git: async () => { throw Object.assign(new Error('missing'), { code: 'GIT_MISSING' }); },
    download: async () => { throw new Error('Marketplace download returned HTTP 404.'); },
  });
  await assert.rejects(manager.execute('/plugin marketplace add team/private'), /If it is private, install Git and sign in/);
  await assert.rejects(manager.execute('/plugin marketplace add https://gitlab.com/team/market.git'), /needs Git, which is not installed/);
});
