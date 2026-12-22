import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

const bundlePath = path.resolve('.pluginMarketplace.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/services/pluginMarketplace.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { loadClaudeCodeMarketplaceArchive, loadClaudeCodeMarketplace, customClaudeMarketplace, resolveClaudeMarketplaceUrl } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
});

test('loads a Claude plugin marketplace registry from a downloaded ZIP', async () => {
  const zip = new JSZip();
  zip.file('catalog/.claude-plugin/marketplace.json', JSON.stringify({
    name: 'local-catalog',
    plugins: [{
      name: 'policy-reviewer',
      description: 'Policy review skills and MCP tools',
      repository: 'https://example.test/policy-reviewer',
    }],
  }));
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const file = new File([bytes], 'team-marketplace.zip', { type: 'application/zip' });
  const plugins = await loadClaudeCodeMarketplaceArchive(file);

  assert.equal(plugins.length, 1);
  assert.equal(plugins[0].name, 'policy-reviewer');
  assert.equal(plugins[0].marketplaceId, 'local-catalog');
  assert.equal(plugins[0].marketplaceName, 'team-marketplace');
});

test('rejects a ZIP with no marketplace registry', async () => {
  const zip = new JSZip();
  zip.file('README.md', 'No registry here.');
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const file = new File([bytes], 'not-a-marketplace.zip', { type: 'application/zip' });
  await assert.rejects(() => loadClaudeCodeMarketplaceArchive(file), /does not contain \.claude-plugin\/marketplace\.json/);
});


test('reads a local marketplace with skill, plugin and MCP listings', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marketplace-folder-'));
  try {
    await mkdir(path.join(root, '.claude-plugin'));
    await writeFile(path.join(root, '.claude-plugin', 'marketplace.json'), JSON.stringify({
      name: 'mixed-catalog', plugins: [
        { name: 'skill', source: './plugins/skill' },
        { name: 'plugin', source: './plugins/plugin' },
        { name: 'mcp', source: './plugins/mcp' },
      ],
    }));
    const entries = await loadClaudeCodeMarketplace(customClaudeMarketplace(root));
    assert.deepEqual(entries.map(item => item.name), ['mcp', 'plugin', 'skill']);
    assert.ok(entries.every(item => !item.installed && !item.enabled));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('reads registry files and file URLs; reports missing and malformed sources', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marketplace-'));
  try {
    const file = path.join(root, 'registry with spaces.json');
    await writeFile(file, JSON.stringify({ name: 'empty', plugins: [] }));
    for (const source of [file, pathToFileURL(file).href]) {
      assert.deepEqual(await loadClaudeCodeMarketplace(customClaudeMarketplace(source)), []);
    }
    await writeFile(file, '{');
    await assert.rejects(loadClaudeCodeMarketplace(customClaudeMarketplace(file)), SyntaxError);
    await assert.rejects(loadClaudeCodeMarketplace(customClaudeMarketplace(root)), /ENOENT/);
    await writeFile(file, JSON.stringify({ skills: [] }));
    await assert.rejects(loadClaudeCodeMarketplace(customClaudeMarketplace(file)), /plugin registry/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('preserves explicit GitHub branches and paths', () => {
  assert.equal(resolveClaudeMarketplaceUrl('https://github.com/team/repo/blob/release/catalog/.claude-plugin/marketplace.json'),
    'https://raw.githubusercontent.com/team/repo/release/catalog/.claude-plugin/marketplace.json');
  assert.equal(resolveClaudeMarketplaceUrl('https://github.com/team/repo/tree/master/catalog'),
    'https://raw.githubusercontent.com/team/repo/master/catalog/.claude-plugin/marketplace.json');
  assert.equal(resolveClaudeMarketplaceUrl('team/repo'),
    'https://raw.githubusercontent.com/team/repo/main/.claude-plugin/marketplace.json');
  assert.throws(() => resolveClaudeMarketplaceUrl(''), /empty/);
});

test('rejects ambiguous ZIP registries', async () => {
  const zip = new JSZip();
  for (const folder of ['a', 'b']) zip.file(`${folder}/.claude-plugin/marketplace.json`, '{"plugins":[]}');
  const file = new File([await zip.generateAsync({ type: 'uint8array' })], 'multiple.zip');
  await assert.rejects(loadClaudeCodeMarketplaceArchive(file), /multiple marketplace registries/);
});

test('HTTP sources report failures and validate the response', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, options) => {
      assert.ok(options.signal instanceof AbortSignal);
      return new Response('{"name":"remote","plugins":[{"name":"remote-skill"}]}');
    };
    const entries = await loadClaudeCodeMarketplace(customClaudeMarketplace('https://example.test/marketplace.json'));
    assert.equal(entries[0].name, 'remote-skill');
    globalThis.fetch = async () => new Response('', { status: 403 });
    await assert.rejects(loadClaudeCodeMarketplace(customClaudeMarketplace('https://example.test/marketplace.json')), /HTTP 403/);
    globalThis.fetch = async () => new Response('{"plugins":null}');
    await assert.rejects(loadClaudeCodeMarketplace(customClaudeMarketplace('https://example.test/marketplace.json')), /plugin registry/);
  } finally { globalThis.fetch = original; }
});


test('connects to an HTTP marketplace and reads its registry', async () => {
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ name: 'connected', plugins: [{ name: 'skill-and-mcp-bundle' }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const entries = await loadClaudeCodeMarketplace(customClaudeMarketplace(`http://127.0.0.1:${server.address().port}/marketplace.json`));
    assert.equal(entries[0].name, 'skill-and-mcp-bundle');
    assert.equal(entries[0].marketplaceId, 'connected');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
