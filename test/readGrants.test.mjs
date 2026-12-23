import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Approved outside folders, shared with the analysis tools: the same
// wildcard rule as OpenCode, read approvals only, never a home folder,
// drive or sign-in key folder.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-grants-'));
const bundle = path.join(dir, 'grants.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/readGrants.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle });
const G = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

// A full path in this system's spelling: grantCovers resolves the file it checks, which adds a drive letter on Windows.
const abs = (p) => path.resolve(p);

test('a folder grant covers everything under it and the folder itself, nothing beside it', () => {
  const grant = [abs('/Users/me/Downloads/sim/*')];
  assert.equal(G.grantCovers(grant, '/Users/me/Downloads/sim/03_ground_truth/register.csv'), true);
  assert.equal(G.grantCovers(grant, '/Users/me/Downloads/sim'), true);
  assert.equal(G.grantCovers(grant, '/Users/me/Downloads/sim-other/x.csv'), false);
  assert.equal(G.grantCovers(grant, '/Users/me/Downloads/x.csv'), false);
  assert.equal(G.grantCovers([abs('/Users/me/a.csv')], '/Users/me/a.csv'), true);
  assert.equal(G.grantCovers([abs('/Users/me/a?.csv')], '/Users/me/ab.csv'), true);
  assert.equal(G.grantCovers([abs('/Users/me/(x)/*')], '/Users/me/(x)/f'), true, 'regex characters in paths are literal');
});

test('a grant for an existing folder, matched where it really is, still covers nothing beside it', async () => {
  // realpath drops a folder's trailing separator; "sim/*" once became "sim*", which also covered "sim-other".
  const { mkdir } = await import('node:fs/promises');
  const base = path.join(dir, 'real-locations');
  await mkdir(path.join(base, 'sim'), { recursive: true });
  await mkdir(path.join(base, 'sim-other'), { recursive: true });
  const patterns = G.withRealLocations([`${path.join(base, 'sim')}${path.sep}*`]);
  assert.equal(G.grantCovers(patterns, path.join(base, 'sim', 'a.csv')), true);
  assert.equal(G.grantCovers(patterns, path.join(base, 'sim-other', 'a.csv')), false);
});

test('only read approvals are shared, and never a home folder, a drive or a key folder', () => {
  assert.deepEqual(G.readGrantPatterns('external_directory', ['/Users/me/Downloads/sim/*']), ['/Users/me/Downloads/sim/*']);
  assert.deepEqual(G.readGrantPatterns('bash', ['/Users/me/Downloads/sim/*']), []);
  assert.deepEqual(G.readGrantPatterns('edit', ['/Users/me/Downloads/sim/*']), []);
  assert.deepEqual(G.readGrantPatterns('external_directory', [`${homedir()}/*`, '/*', '*', `${homedir()}/.ssh/*`, '/Users/me/ok/*']), ['/Users/me/ok/*']);
});

test('conversation grants add up; saved grants are rewritten from Settings; old conversation files are pruned', async () => {
  const plugin = path.join(dir, 'plugin');
  // Folders that exist nowhere, so no real-location copy is added (D:\\a exists on Windows CI runners).
  assert.deepEqual(G.recordConversationGrant(plugin, 'c1', 'external_directory', ['/no-such-a/*']), ['/no-such-a/*']);
  G.recordConversationGrant(plugin, 'c1', 'read', ['/b/file.csv']);
  G.recordConversationGrant(plugin, 'c1', 'bash', ['/c/*']);
  assert.deepEqual(G.readGrantFile(G.conversationGrantFile(plugin, 'c1')), ['/b/file.csv', '/no-such-a/*']);
  process.env.MARGINALIA_ANALYSIS_READ_GRANTS = [G.vaultGrantFile(plugin), G.conversationGrantFile(plugin, 'c1')].join(path.delimiter);
  G.syncVaultGrants(plugin, [{ permission: 'external_directory', patterns: ['/v/*'], scope: 'vault' }, { permission: 'bash', patterns: ['ls *'], scope: 'vault' }]);
  assert.deepEqual(G.grantsFromEnv().sort(), ['/b/file.csv', '/no-such-a/*', '/v/*']);
  G.syncVaultGrants(plugin, []);
  assert.deepEqual(G.readGrantFile(G.vaultGrantFile(plugin)), [], 'removing a saved approval empties the file');
  const old = G.conversationGrantFile(plugin, 'old');
  await writeFile(old, '{"patterns":["/z/*"]}');
  const longAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  await utimes(old, longAgo, longAgo);
  G.recordConversationGrant(plugin, 'c2', 'external_directory', ['/d/*']);
  assert.equal(existsSync(old), false);
  assert.match(await readFile(G.conversationGrantFile(plugin, 'c2'), 'utf8'), /"schema": 1/);
  assert.deepEqual(G.readGrantFile(path.join(dir, 'missing.json')), []);
});

test('Windows and macOS spellings of one place all match: case, separators, long-path prefix, trailing slash', () => {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    assert.equal(G.grantCovers([abs('/Users/Me/Downloads/Sim/*')], '/users/me/downloads/sim/a.csv'), true, 'case-insensitive disks');
  }
  assert.equal(G.wildcardMatches('C:\\Users\\Me\\Sim\\*', 'C:/Users/Me/Sim/data/a.csv'), true, 'backslashes and slashes');
  assert.equal(G.wildcardMatches('\\\\?\\C:\\Users\\Me\\Sim\\*', 'C:\\Users\\Me\\Sim\\a.csv'), true, 'Windows long-path prefix');
  assert.equal(G.wildcardMatches('/Users/me/sim/', '/Users/me/sim/a.csv'), true, 'a folder with a trailing separator covers its contents');
  assert.equal(G.wildcardMatches('C:\\Users\\Me\\Sim\\', 'C:\\Users\\Me\\Sim\\a.csv'), true);
});

test('grant file names may contain ; (legal on Windows and macOS) or : (legal on macOS), so the list travels as JSON', async () => {
  const odd = path.join(dir, process.platform === 'win32' ? 'odd;name' : 'odd;name:here');
  const file = path.join(odd, 'grants.json');
  await (await import('node:fs/promises')).mkdir(odd, { recursive: true });
  await writeFile(file, JSON.stringify({ schema: 1, patterns: ['/x/*'] }));
  assert.deepEqual(G.grantFilesFromEnv(JSON.stringify([file])), [file]);
  assert.deepEqual(G.grantsFromEnv(JSON.stringify([file])).includes('/x/*'), true);
  assert.deepEqual(G.grantFilesFromEnv('/a.json' + path.delimiter + '/b.json'), ['/a.json', '/b.json'], 'the older plain list still reads');
  assert.deepEqual(G.grantFilesFromEnv('[not json'), []);
});

test('when the operating system blocks a read, the message says what to change on that system', () => {
  const home = '/Users/me';
  assert.match(G.osAccessHint('/Users/me/Downloads/sim/a.csv', 'EPERM', 'darwin', home), /Files and Folders.*Obsidian.*Downloads/);
  assert.match(G.osAccessHint('/Users/me/Library/Mobile Documents/x.csv', 'EPERM', 'darwin', home), /iCloud Drive/);
  assert.match(G.osAccessHint('/Volumes/USB/x.csv', 'EACCES', 'darwin', home), /Removable Volumes/);
  assert.match(G.osAccessHint('C:\\Users\\me\\Downloads\\a.xlsx', 'EBUSY', 'win32', 'C:\\Users\\me'), /open \(often Excel\)/);
  assert.match(G.osAccessHint('C:\\Users\\me\\Documents\\a.xlsx', 'EPERM', 'win32', 'C:\\Users\\me'), /Controlled folder access/);
  assert.equal(G.osAccessHint('/x', 'ENOENT', 'darwin', home), null);
});

test('cited sources open when any approval in this vault covers them', async () => {
  const plugin = path.join(dir, 'plugin-open');
  assert.deepEqual(G.approvedReadPatterns(plugin), [], 'nothing approved yet');
  G.recordConversationGrant(plugin, 'a', 'external_directory', [abs('/Users/me/Downloads/sim/*')]);
  G.syncVaultGrants(plugin, [{ permission: 'external_directory', patterns: [abs('/Volumes/Share/reports/*')], scope: 'vault' }]);
  const approved = G.approvedReadPatterns(plugin);
  assert.equal(G.grantCovers(approved, '/Users/me/Downloads/sim/03_ground_truth/expected_comment_register.csv'), true);
  assert.equal(G.grantCovers(approved, '/Volumes/Share/reports/q3.pdf'), true);
  assert.equal(G.grantCovers(approved, '/Users/me/Downloads/other.csv'), false);
});

test('a home folder or drive allowed once works briefly for that exact location only', () => {
  const plugin = path.join(dir, 'short-plugin');
  const home = homedir();
  const env = JSON.stringify([G.conversationGrantFile(plugin, 'c1')]);
  const now = Date.now();
  // Never a standing approval…
  assert.deepEqual(G.recordConversationGrant(plugin, 'c1', 'external_directory', [path.join(home, '*')]), []);
  // …but a short one for the exact folder.
  assert.deepEqual(G.recordShortConversationGrant(plugin, 'c1', 'external_directory', [path.join(home, '*')], now), [home]);
  assert.equal(G.shortGrantCovers(home, env, now + 1000), true);
  assert.equal(G.shortGrantCovers(path.join(home, '.ssh', 'id_rsa'), env, now + 1000), false, 'not what is inside it');
  assert.equal(G.shortGrantCovers(home, env, now + 4 * 60 * 1000), false, 'expires');
  assert.equal(G.grantsFromEnv(env).length, 0, 'nothing standing was written');
  // A whole drive means the drive root itself, never everything on it.
  G.recordShortConversationGrant(plugin, 'c1', 'external_directory', ['/*'], now);
  assert.equal(G.shortGrantCovers('/', env, now + 1000), true);
  assert.equal(G.shortGrantCovers('/etc/hosts', env, now + 1000), false);
  // Ordinary folders keep using standing grants, and edits never get a short read grant.
  assert.deepEqual(G.recordShortConversationGrant(plugin, 'c1', 'external_directory', ['/Users/me/Downloads/sim/*'], now), []);
  assert.deepEqual(G.recordShortConversationGrant(plugin, 'c1', 'edit', [path.join(home, '*')], now), []);
  // Another conversation does not see it.
  assert.equal(G.shortGrantCovers(home, JSON.stringify([G.conversationGrantFile(plugin, 'c2')]), now + 1000), false);
});
