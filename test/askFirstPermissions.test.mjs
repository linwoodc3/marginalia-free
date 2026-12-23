import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Ask First: risky tools ask instead of running, hard denies still win,
// and the approval card describes each request in plain words.
const bundlePath = path.resolve('.askFirst.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/agent/openCodeBridge'; export { describePermissionRequest, attachmentPart, vaultRelativePattern } from './src/agent/openCodeRuntime'; export { permissionAction, permissionDetails } from './src/agent/permissionText'; export { planForProfile } from './src/agent/permissionProfiles';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const { buildOpenCodeConfig, describePermissionRequest, attachmentPart, planForProfile, vaultRelativePattern, permissionAction, permissionDetails } = require(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const provider = { id: 'p', displayName: 'P', baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'k', models: ['m'] };

test('Ask First asks before edits, commands, outside files and web fetches', () => {
  const { configJson } = buildOpenCodeConfig(provider, 'm', 'askFirst', undefined, '/vault', false);
  const permission = JSON.parse(configJson).permission;
  assert.equal(permission.edit, 'ask');
  assert.equal(permission.external_directory, 'ask');
  assert.equal(permission.webfetch, 'ask');
  assert.equal(permission.marginalia_run_python, 'ask');
  assert.equal(permission.bash['*'], 'ask');
  assert.equal(permission.read, 'allow');
  // Hard denies survive: never offered for approval.
  assert.ok(Object.entries(permission.bash).some(([k, v]) => /soffice/.test(k) && v === 'deny'));
  assert.ok(Object.values(permission.bash).filter((v) => v === 'deny').length > 5);
});

test('a connected read can proceed while an unclassified or changing tool still asks', () => {
  const servers = { mail: { type: 'remote', url: 'https://example.invalid/mcp' } };
  const args = [provider, 'm', 'askFirst', undefined, '/vault', false, undefined, servers, [], [], undefined, undefined, true, true, undefined, undefined, [], undefined, undefined, [], { mail: ['get_messages'] }];
  const permission = JSON.parse(buildOpenCodeConfig(...args).configJson).permission;
  assert.equal(permission.mail_get_messages, 'allow');
  assert.equal(permission['mail_*'], 'ask');
  assert.equal(permission.mail_send_message, undefined);
  for (const profile of ['readOnly', 'vault', 'fullComputer']) {
    const current = JSON.parse(buildOpenCodeConfig(...[provider, 'm', profile, undefined, '/vault', false, undefined, servers, [], [], undefined, undefined, true, true, undefined, undefined, [], undefined, undefined, [], { mail: ['get_messages'] }]).configJson).permission;
    assert.equal(current.mail_get_messages, 'allow', profile);
    assert.equal(current['mail_*'], profile === 'readOnly' ? 'deny' : profile === 'fullComputer' ? 'allow' : 'ask', profile);
  }
});

test('Vault allows writing, blocks unconfined commands, and keeps outside files closed', () => {
  const vault = JSON.parse(buildOpenCodeConfig(provider, 'm', 'vault', undefined, '/vault', false).configJson).permission;
  assert.equal(vault.edit, 'allow');
  assert.equal(vault.bash, 'deny');
  // Confined to the vault: outside folders are denied, not offered for approval
  // (skillRegistry inlines skill bodies for this profile because of it).
  assert.equal(vault.external_directory, 'deny');
  assert.equal(vault.webfetch, 'ask');
  const full = JSON.parse(buildOpenCodeConfig(provider, 'm', 'fullComputer', undefined, '/vault', false).configJson).permission;
  assert.equal(full.bash['*'], 'allow');
  const pi = planForProfile('vault', '/vault', false);
  assert.equal(pi.extraArgs[1].includes('bash'), false);
  assert.equal(pi.extraArgs[1].includes('powershell'), false);
  assert.equal(pi.extraArgs[1].includes('write'), true);
});

test('approval text says what the agent wants to do', () => {
  assert.equal(describePermissionRequest('bash', ['echo hi']), 'Run a command: echo hi');
  assert.equal(describePermissionRequest('edit', ['notes/a.md']), 'Change a file: notes/a.md');
  assert.equal(describePermissionRequest('external_directory', ['/tmp/*']), 'Use files outside the vault: /tmp/*');
  assert.equal(describePermissionRequest('marginalia_run_python', ['*']), 'Use run python');
});

test('attachments become file parts like opencode run -f', () => {
  const part = attachmentPart('/vault/pic.PNG');
  assert.equal(part.mime, 'image/png');
  assert.equal(part.url, pathToFileURL('/vault/pic.PNG').href);
  assert.equal(attachmentPart('/vault/a.docx').mime, 'text/plain');
});

test('Pi cannot ask, so Ask First registers read-only tools there', () => {
  assert.deepEqual(planForProfile('askFirst', '/vault', false).extraArgs, ['--tools', 'read,grep,find,ls']);
});

test('edit paths show from the vault, others stay as given', () => {
  assert.equal(vaultRelativePattern('Users/me/vault/notes/a.md', '/Users/me/vault'), path.join('notes', 'a.md'));
  assert.equal(vaultRelativePattern('/Users/me/vault/a.md', '/Users/me/vault/'), 'a.md');
  assert.equal(vaultRelativePattern('/etc/hosts', '/Users/me/vault'), '/etc/hosts');
  assert.equal(vaultRelativePattern('echo *', '/Users/me/vault'), 'echo *');
});

test('Ask First tells the analysis tools not to save on their own', () => {
  const { configJson } = buildOpenCodeConfig(provider, 'm', 'askFirst', undefined, '/vault', false, '/plugin/marginalia-analysis-mcp.cjs');
  assert.equal(JSON.parse(configJson).mcp.marginalia.environment.MARGINALIA_ANALYSIS_ASK_FIRST, '1');
});

test('approval cards show a short action and collapse long code', () => {
  assert.equal(permissionAction('bash'), 'Run a command');
  assert.equal(permissionAction('marginalia_run_python'), 'Use run python');
  const short = permissionDetails(['ls Reports', '*']);
  assert.deepEqual(short, { items: ['ls Reports'], hiddenItems: 0, lineCount: 1, collapsed: false });
  const script = "python3 -c '\n" + Array.from({ length: 40 }, (_, i) => `line_${i} = ${i}`).join('\n') + "'";
  const long = permissionDetails([script]);
  assert.equal(long.collapsed, true);
  assert.equal(long.lineCount, 41);
  assert.equal(long.items[0], script, 'line breaks are kept, not flattened');
  assert.equal(permissionDetails(['x'.repeat(2000)]).collapsed, true, 'one very long line still collapses');
  const many = permissionDetails(Array.from({ length: 15 }, (_, i) => `f${i}.md`));
  assert.equal(many.items.length, 12);
  assert.equal(many.hiddenItems, 3);
});
