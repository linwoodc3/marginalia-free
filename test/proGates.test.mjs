import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { FREE_SOURCE, PAID_SKIP } from './helpers/edition.mjs';

// Paid features: the tool server refuses gated tools without the license, and the free edition
// gathers no Settings connectors without one (license/license.ts PRO_FEATURES, TEAM_ONLY_FEATURES).
const bundlePath = path.resolve('.proGates.test.cjs');
await esbuild.build({ stdin: { contents: "export { applyConnectorSettings } from './src/services/connectors';", resolveDir: path.resolve('.'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian', 'electron'], logLevel: 'silent' });
const m = createRequire(import.meta.url)(bundlePath);
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-pro-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(root, { recursive: true, force: true }); });

function call(env, name, args = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['marginalia-analysis-mcp.cjs'], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: root, ...env }, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('timeout')); }, 30_000);
    child.stdout.on('data', (c) => {
      buf += c; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const msg = JSON.parse(line);
        if (msg.id === 2) { clearTimeout(timer); child.kill(); resolve(msg.result); }
      }
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }) + '\n');
  });
}

test('gated tools say which license they need; licensed and unrestricted runs go through', { skip: PAID_SKIP }, async () => {
  const free = { MARGINALIA_LICENSE_FEATURES: '' };
  for (const [tool, words] of [['make_movie', /Marginalia Pro/], ['make_evidence_explorer', /Marginalia Pro/], ['team_journal', /Marginalia Team/], ['shared_files', /Marginalia Team/], ['generate_image', /Marginalia Pro/]]) {
    const result = await call(free, tool);
    assert.equal(result.isError, true, tool);
    assert.match(result.content[0].text, words, tool);
    assert.match(result.content[0].text, /pro_feature/, tool);
  }
  // Free tools still work without a license.
  const search = await call(free, 'web_archive', {});
  assert.doesNotMatch(search.content[0].text, /pro_feature/);
  // A Team key unlocks team tools; '*' (personal edition) unlocks everything.
  assert.doesNotMatch((await call({ MARGINALIA_LICENSE_FEATURES: 'team_journal' }, 'team_journal', { action: 'read' })).content[0].text, /pro_feature/);
  assert.doesNotMatch((await call({ MARGINALIA_LICENSE_FEATURES: '*' }, 'shared_files', {})).content[0].text, /pro_feature/);
});

test('without the connectors feature, Settings connectors are left out but GitHub and plugin connectors stay', () => {
  const capabilities = { mcpServers: { fromPlugin: { type: 'local', command: ['x'] } }, mcpServerSources: { fromPlugin: 'some-plugin' } };
  const settings = { connectors: [{ name: 'notes', transport: 'remote', command: '', url: 'https://example.com/mcp', headerName: 'Authorization', headerValue: 'Bearer k' }], disabledConnectorNames: [], githubConnections: [{ host: 'github.com', token: 't' }] };
  const licensed = m.applyConnectorSettings(capabilities, settings, '/usr/bin', true);
  const free = m.applyConnectorSettings(capabilities, settings, '/usr/bin', false);
  // The Free source has no Settings connectors at all, so a license does not add them there.
  if (FREE_SOURCE) assert.equal(licensed.mcpServers.notes, undefined);
  else assert.ok(licensed.mcpServers.notes);
  assert.equal(free.mcpServers.notes, undefined);
  assert.ok(free.mcpServers.fromPlugin);
  assert.ok(free.mcpServers.github, 'GitHub stays free');
});
