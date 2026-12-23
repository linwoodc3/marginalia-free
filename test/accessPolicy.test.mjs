import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-access-'));
const bundle = path.join(dir, 'policy.cjs');
await esbuild.build({
  stdin: {
    contents: "export * from './src/agent/privatePaths'; export * from './src/agent/ignoredDrives'; export * from './src/agent/connectorPermission'; export * from './src/agent/outsideDestination'; export { cleanStandingApprovals, standingApprovalCovers } from './src/agent/permissionText'; export { findFiles } from './src/agent/nativeSearch'; export { protectedPathsFor, readRefusal, writeRefusal } from './src/agent/protectedPaths'; export { openCodeProtectedFilesSource } from './src/agent/protectedFilesPlugin';",
    resolveDir: path.resolve('.'), loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle,
});
const P = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

test('new vaults start with no hidden locations; saved locations stay hidden', () => {
  const vault = path.join(dir, 'new-vault');
  assert.deepEqual(P.loadedHiddenLocations(undefined, undefined, vault), { privatePaths: [], ignoredDrives: [] });
  const drive = path.join(dir, 'saved-drive');
  assert.deepEqual(P.loadedHiddenLocations([], [drive], vault), { privatePaths: [drive], ignoredDrives: [drive] });
});

test('ignored folder disappears from guarded reads and search, and its changes are recorded', async () => {
  const vault = path.join(dir, 'drive-test-vault');
  const drive = path.join(dir, 'pretend-drive');
  const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
  await mkdir(vault, { recursive: true });
  await mkdir(drive, { recursive: true });
  const file = path.join(drive, 'secret.txt');
  await writeFile(file, 'visible before hiding');
  assert.equal(await readFile(file, 'utf8'), 'visible before hiding');
  assert.equal((await P.findFiles(dir, '*.txt')).files.some(item => item.includes('secret.txt')), true);
  assert.equal(P.ignoredDrivePath(drive, vault), drive);
  const ignored = P.cleanIgnoredDrives([drive, drive], vault);
  assert.deepEqual(ignored, [drive]);
  assert.match(P.readRefusal(file, P.protectedPathsFor(vault, pluginDir, ignored)), /hidden/i);
  assert.equal((await P.findFiles(dir, '*.txt', { blockedDirs: ignored })).files.some(item => item.includes('secret.txt')), false);
  P.recordIgnoredDriveChange(pluginDir, 'added', drive);
  assert.deepEqual(P.recentIgnoredDriveChanges(pluginDir).map(item => item.action), ['added']);
  assert.match(P.readRefusal(path.join(pluginDir, 'ignored-drive-changes.jsonl'), P.protectedPathsFor(vault, pluginDir, ignored)), /settings/i);
});

test('an ignored real volume: readable before, hidden after, other folders unaffected', async t => {
  const volume = '/Volumes/LibreOffice';
  const probe = path.join(volume, 'READMEs', 'README_en-US');
  if (process.platform !== 'darwin' || !existsSync(probe)) { t.skip('needs the mounted LibreOffice volume on macOS'); return; }
  assert.equal(P.EXAMPLE_IGNORED_DRIVE, '/Volumes/Chips', 'the shipped example stays harmless');
  const vault = path.join(dir, 'volume-test-vault');
  const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
  await mkdir(pluginDir, { recursive: true });
  // Before: nothing hidden, so the guard allows it and search finds it.
  assert.equal(P.readRefusal(probe, P.protectedPathsFor(vault, pluginDir, [])), null);
  assert.ok((await readFile(probe, 'utf8')).length > 0);
  assert.equal((await P.findFiles(path.join(volume, 'READMEs'), 'README_*')).files.some(f => f.endsWith('README_en-US')), true);
  // After: the default blocks reads and search on the volume.
  assert.equal(P.validPrivatePath(volume, vault), true);
  const ignored = P.cleanIgnoredDrives([volume], vault);
  const guards = P.protectedPathsFor(vault, pluginDir, ignored);
  assert.match(P.readRefusal(probe, guards), /hidden in Marginalia Settings/);
  assert.match(P.readRefusal(volume, guards), /hidden/);
  assert.equal((await P.findFiles(path.join(volume, 'READMEs'), 'README_*', { blockedDirs: ignored })).files.length, 0);
  // Comparison: a folder on the main disk stays readable with the same settings.
  const pictures = path.join(homedir(), 'Pictures');
  if (existsSync(pictures)) assert.equal(P.readRefusal(path.join(pictures, 'any.png'), guards), null);
});

test('private paths block direct files, children, links and search results', async () => {
  const vault = path.join(dir, 'vault');
  const secret = path.join(vault, 'secret');
  const visible = path.join(vault, 'visible');
  await mkdir(secret, { recursive: true });
  await mkdir(visible);
  await writeFile(path.join(secret, 'hidden.txt'), 'private text');
  await writeFile(path.join(visible, 'shown.txt'), 'public text');
  await symlink(secret, path.join(vault, 'alias'));
  const guards = P.protectedPathsFor(vault, undefined, [secret]);
  assert.match(P.readRefusal(path.join(vault, 'alias', 'hidden.txt'), guards), /private/i);
  assert.match(P.writeRefusal(path.join(secret, 'new.txt'), guards), /private/i);
  assert.equal(P.validPrivatePath(vault, vault), false);
  assert.equal(P.validPrivatePath(secret, vault), true);
  const result = await P.findFiles(vault, '*.txt', { blockedDirs: [secret] });
  assert.equal(result.files.some(file => file.includes('hidden.txt')), false);
  assert.equal(result.files.some(file => file.includes('shown.txt')), true);
});

test('old approvals are visible but cannot silently authorize new chats', () => {
  const grants = P.cleanStandingApprovals([
    { permission: 'edit', patterns: ['/out/a.txt'] },
    { permission: 'edit', patterns: ['/out/b.txt'], scope: 'project', project: 'Research' },
    { permission: 'edit', patterns: ['/out/c.txt'], scope: 'vault' },
  ]);
  assert.equal(grants[0].scope, 'legacy');
  assert.equal(P.standingApprovalCovers(grants, 'edit', ['/out/a.txt'], 'Research'), false);
  assert.equal(P.standingApprovalCovers(grants, 'edit', ['/out/b.txt'], 'Research'), true);
  assert.equal(P.standingApprovalCovers(grants, 'edit', ['/out/b.txt'], 'Other'), false);
  assert.equal(P.standingApprovalCovers(grants, 'edit', ['/out/c.txt'], 'Other'), true);
});

test('Vault only rejects a linked file that leads outside the vault', async () => {
  const vault = path.join(dir, 'linked-vault');
  const outside = path.join(dir, 'outside');
  await mkdir(vault);
  await mkdir(outside);
  await symlink(outside, path.join(vault, 'link'));
  const plugin = path.join(dir, 'vault-boundary.mjs');
  await writeFile(plugin, P.openCodeProtectedFilesSource(P.protectedPathsFor(vault), [], vault));
  const hooks = await (await import(pathToFileURL(plugin).href)).default({ directory: vault });
  await assert.rejects(hooks['tool.execute.before']({ tool: 'read' }, { args: { filePath: 'link/file.txt' } }), /outside the vault/);
  await assert.rejects(hooks['tool.execute.before']({ tool: 'write' }, { args: { filePath: 'link/file.txt' } }), /outside the vault/);
});

test('only explicitly read-only connector tools skip the change prompt', () => {
  assert.equal(P.connectedReadAllowed('get_messages', { readOnlyHint: true }), true);
  assert.equal(P.connectedReadAllowed('delete_message', { readOnlyHint: true }), false);
  assert.equal(P.connectedReadAllowed('forward_message', { readOnlyHint: true }), false);
  assert.equal(P.connectedReadAllowed('upload_file', { readOnlyHint: true }), false);
  assert.equal(P.connectedReadAllowed('get_messages'), false);
  assert.equal(P.connectedReadAllowed('send_message', { readOnlyHint: false }), false);
});

test('outside-edit choices stay within their saved scope and can be reversed', () => {
  let saved = P.cleanOutsideDestinations([]);
  saved = P.saveOutsideDestination(saved, 'vault_copy', 'vault');
  saved = P.saveOutsideDestination(saved, 'original', 'project', 'Research');
  assert.equal(P.preferredOutsideDestination(saved, 'Research'), 'original');
  assert.equal(P.preferredOutsideDestination(saved, 'Other'), 'vault_copy');
  assert.deepEqual(P.parseDestinationReply('destination:vault_copy:chat'), { destination: 'vault_copy', scope: 'chat' });
  assert.equal(P.parseDestinationReply('destination:original:forever'), null);
  saved = saved.filter(item => item.scope !== 'project');
  assert.equal(P.preferredOutsideDestination(saved, 'Research'), 'vault_copy');
});

test('OpenCode folder reads leave hidden locations out of the list', async () => {
  // Full paths in this system's spelling, as OpenCode reports them.
  const volumes = path.resolve('/Volumes');
  const hidden = path.join(volumes, 'LibreOffice');
  const source = P.openCodeProtectedFilesSource(P.protectedPathsFor(path.join(dir, 'oc-vault'), null), [hidden]);
  const file = path.join(dir, 'oc-guard.mjs');
  await writeFile(file, source);
  const hooks = await (await import(pathToFileURL(file).href)).default({ directory: path.join(dir, 'oc-vault') });
  const output = { output: `<path>${volumes}</path>\n<type>directory</type>\n<entries>\nLibreOffice/\nMacintosh HD - Data/\nMacintosh HD/\n\n(3 entries)\n</entries>` };
  await hooks['tool.execute.after']({ tool: 'read' }, output);
  assert.doesNotMatch(output.output, /LibreOffice/);
  assert.match(output.output, /Macintosh HD - Data\/\nMacintosh HD\/\n\n\(2 entries\)/);
  const file2 = { output: `<path>${path.join(volumes, 'x.txt')}</path>\n<type>file</type>\n<content>LibreOffice/</content>` };
  await hooks['tool.execute.after']({ tool: 'read' }, file2);
  assert.match(file2.output, /LibreOffice/, 'file contents are untouched');
  await assert.rejects(hooks['tool.execute.before']({ tool: 'read' }, { args: { filePath: hidden } }), /hidden in Marginalia Settings/);
});
