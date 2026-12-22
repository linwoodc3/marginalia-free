import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Marginalia can come connected to marketplaces: each listed source is added
// once, its plugins installed, and a source the person removed stays removed.
const dir = await mkdtemp(path.join(os.tmpdir(), 'shipped-mkt-'));
await esbuild.build({ entryPoints: ['src/services/shippedMarketplaces.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'm.cjs'), logLevel: 'silent' });
const M = createRequire(import.meta.url)(path.join(dir, 'm.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('reads plugins/marketplaces.json and ignores malformed entries', async () => {
  const plugin = path.join(dir, 'plugin');
  await mkdir(path.join(plugin, 'plugins'), { recursive: true });
  await writeFile(path.join(plugin, 'plugins', 'marketplaces.json'), JSON.stringify({ marketplaces: [{ source: 'acme/skills', install: ['writer@acme', 'bad id', 7] }, { source: '' }, 'nope'] }));
  assert.deepEqual(M.readShippedMarketplaces(plugin), [{ source: 'acme/skills', install: ['writer@acme'] }]);
  assert.deepEqual(M.readShippedMarketplaces(path.join(dir, 'missing')), []);
});

test('adds each marketplace once, installs its plugins, and keeps going after a failure', async () => {
  const commands = [];
  const run = async (command) => {
    commands.push(command);
    if (command.includes('broken/repo')) throw new Error('HTTP 404');
    if (command.includes('team/repo')) throw new Error('Marketplace team is already added.');
    return { message: 'ok' };
  };
  const entries = [{ source: 'acme/skills', install: ['writer@acme'] }, { source: 'broken/repo', install: [] }, { source: 'team/repo', install: [] }, { source: 'old/repo', install: [] }];
  const result = await M.applyShippedMarketplaces(entries, ['old/repo'], run);
  assert.deepEqual(result.applied, ['old/repo', 'acme/skills', 'team/repo'], 'removed-by-person and failed sources are not re-added; already-added counts');
  assert.deepEqual(commands, ['/plugin marketplace add "acme/skills"', '/plugin install writer@acme', '/plugin marketplace add "broken/repo"', '/plugin marketplace add "team/repo"']);
  assert.ok(result.messages.some((m) => /Could not connect to broken\/repo/.test(m)));
});
