import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

// The shipped updater (skills/marginalia-obsidian-sync/scripts/sync.mjs) must not quietly replace
// Pro or Team with the Free download; Free → paid is the normal upgrade after buying.
function run(installed, release, extra = []) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'mg-edition-'));
  const plugin = path.join(root, 'vault/.obsidian/plugins/marginalia'), source = path.join(root, 'release');
  mkdirSync(plugin, { recursive: true }); mkdirSync(source);
  writeFileSync(path.join(plugin, 'manifest.json'), JSON.stringify({ id: 'marginalia', name: 'Marginalia', version: installed.version }));
  if (installed.edition) writeFileSync(path.join(plugin, 'RELEASE_MANIFEST.json'), JSON.stringify({ schema: 1, edition: installed.edition, platform: `${process.platform}-${process.arch}`, version: installed.version, files: {} }));
  writeFileSync(path.join(source, 'manifest.json'), JSON.stringify({ id: 'marginalia', name: 'Marginalia', version: release.version }));
  if (release.edition) writeFileSync(path.join(source, 'RELEASE_MANIFEST.json'), JSON.stringify({ schema: 1, edition: release.edition, platform: `${process.platform}-${process.arch}`, version: release.version, files: {} }));
  const r = spawnSync(process.execPath, ['skills/marginalia-obsidian-sync/scripts/sync.mjs', '--release', '--dry-run', '--source', source, '--vault', path.join(root, 'vault'), ...extra], { encoding: 'utf8' });
  rmSync(root, { recursive: true, force: true });
  return `${r.stdout}${r.stderr}`;
}

test('installing the Free download over Pro stops and explains', () => {
  assert.match(run({ version: '1.0.0', edition: 'pro' }, { version: '0.3.19' }), /This is the Free download, and this vault has Marginalia Pro or Team/);
  // Without a release manifest, the version line still tells the editions apart.
  assert.match(run({ version: '1.2.0' }, { version: '0.4.0' }), /This is the Free download/);
});

test('an explicit --allow-edition-change lets a person switch to Free', () => {
  const out = run({ version: '1.0.0', edition: 'pro' }, { version: '0.3.19' }, ['--allow-edition-change']);
  assert.match(out, /Edition: Pro\/Team → Free, as requested/);
  assert.doesNotMatch(out, /older than the installed plugin/);
});

test('Free to Pro is the normal upgrade and reminds about the key', () => {
  const out = run({ version: '0.3.19' }, { version: '1.0.0', edition: 'pro' });
  assert.match(out, /Edition: Free → Pro\/Team/);
  assert.doesNotMatch(out, /This is the Free download/);
});
