import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// Organization policy (Pro "admin_policy"): IT's choices win, nothing is deleted, a broken file locks down.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-policy-'));
test.after(() => rm(dir, { recursive: true, force: true }));
await esbuild.build({ entryPoints: ['src/services/adminPolicy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'p.cjs'), logLevel: 'silent', external: ['obsidian'] });
const P = createRequire(import.meta.url)(path.join(dir, 'p.cjs'));

const settings = () => ({
  providers: [
    { id: 'anthropic', displayName: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'k', models: ['m1'] },
    { id: 'openai', displayName: 'OpenAI', baseUrl: 'https://api.openai.com/v1', apiKey: 'k', models: ['m2'] },
    { id: 'local', displayName: 'Local', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: '', models: ['m3'] },
    { id: 'claude-cli', displayName: 'Claude Code', runtime: 'claude', baseUrl: '', apiKey: '', models: ['cli'] },
  ],
  primaryProviderId: 'openai', primaryModel: 'm2',
  agentPermissionProfile: 'fullComputer',
  agentRuntime: { selectedRuntime: 'claude' },
  privatePaths: [], ignoredDrives: [],
  imageGeneration: { providerId: 'openai', model: 'img' },
});

test('the policy file sits where ordinary accounts cannot change it, on each system', () => {
  assert.equal(P.policyFile('darwin', {}), '/Library/Application Support/Marginalia/policy.json');
  assert.equal(P.policyFile('win32', { ProgramData: 'C:\\ProgramData' }), 'C:\\ProgramData\\Marginalia\\policy.json');
  assert.equal(P.policyFile('linux', {}), '/etc/marginalia/policy.json');
  assert.equal(P.policyFile('linux', { MARGINALIA_POLICY_FILE: '/x/p.json' }), '/x/p.json');
});

test('a policy narrows access, engine, AI services, folders and images; nothing is lost when it lifts', () => {
  const s = settings();
  const { policy, problems } = P.parsePolicy({ organization: 'Contoso', maxAccessLevel: 'askFirst', allowedEngines: ['builtin', 'opencode'], allowedProviderHosts: ['anthropic.com', 'localhost'], blockedFolders: ['/Volumes/Legal'], allowImageGeneration: false, _note: 'ok' });
  assert.deepEqual(problems, []);
  const effect = P.applyPolicy(s, policy);
  assert.equal(s.agentPermissionProfile, 'askFirst');
  assert.equal(s.agentRuntime.selectedRuntime, 'builtin');
  assert.deepEqual(s.providers.map((p) => p.id), ['anthropic', 'local']);
  assert.equal(s.primaryProviderId, 'anthropic', 'a blocked primary falls back to an allowed one');
  assert.ok(s.privatePaths.includes('/Volumes/Legal') && s.ignoredDrives.includes('/Volumes/Legal'));
  assert.equal(s.imageGeneration, undefined);
  assert.ok(effect.changed.length >= 3);
  // Re-applying changes nothing more; lifting the policy gives the held services and image model back.
  P.applyPolicy(s, policy);
  assert.equal(s.policyHeldProviders.length, 2);
  P.applyPolicy(s, null);
  assert.deepEqual(s.providers.map((p) => p.id).sort(), ['anthropic', 'claude-cli', 'local', 'openai']);
  assert.deepEqual(s.imageGeneration, { providerId: 'openai', model: 'img' });
  assert.equal(s.policyHeldProviders, undefined);
});

test('connectors: none, only listed (by name or address), or any', () => {
  const notion = { url: 'https://mcp.notion.com/mcp' };
  assert.equal(P.connectorAllowed('notion', notion, { connectors: 'none' }), false);
  assert.equal(P.connectorAllowed('notion', notion, { connectors: 'listed', allowedConnectors: ['notion.com'] }), true);
  assert.equal(P.connectorAllowed('gmail', {}, { connectors: 'listed', allowedConnectors: ['gmail'] }), true);
  assert.equal(P.connectorAllowed('evil', { url: 'https://notion.com.evil.example/mcp' }, { connectors: 'listed', allowedConnectors: ['notion.com'] }), false);
  assert.equal(P.connectorAllowed('x', {}, null), true);
});

test('mistakes are reported, not guessed; a broken file applies the strictest settings', async () => {
  const { policy, problems } = P.parsePolicy({ maxAccessLevel: 'root', allowedEngines: ['skynet'], blockedFolders: ['relative/path'], allowMarketplaces: 'no', surprise: 1 });
  assert.equal(policy.maxAccessLevel, undefined);
  assert.deepEqual(policy.allowedEngines, ['builtin']);
  assert.deepEqual(policy.blockedFolders, []);
  assert.equal(problems.length, 6);
  const broken = path.join(dir, 'broken.json');
  await writeFile(broken, '{ not json');
  const load = P.loadPolicy(broken);
  assert.equal(load.policy.maxAccessLevel, 'readOnly');
  assert.equal(load.policy.connectors, 'none');
  assert.equal(load.policy.allowMarketplaces, false);
  assert.match(load.problems[0], /strictest/);
  assert.equal(P.loadPolicy(path.join(dir, 'missing.json')).policy, null);
  assert.ok(P.describePolicy({ maxAccessLevel: 'readOnly', connectors: 'none', allowMarketplaces: false }).some((l) => /Read only/.test(l)));
});

test('managed writing files require full paths and missing guides stop writing instructions', async () => {
  const guide = path.join(dir, 'guide.md');
  await writeFile(guide, 'Use short headings.\n');
  const { policy, problems } = P.parsePolicy({ requiredWordTemplate: path.join(dir, 'memo.dotx'), requiredStyleGuide: guide });
  assert.deepEqual(problems, []);
  assert.match(P.managedWritingGuidance(policy), /Use short headings/);
  const invalid = P.parsePolicy({ requiredWordTemplate: 'memo.dotx', requiredStyleGuide: 'guide.md' });
  assert.equal(invalid.problems.length, 2);
  assert.equal(invalid.policy.requiredWordTemplate, undefined);
  assert.equal(invalid.policy.invalidWordTemplate, true);
  assert.equal(invalid.policy.invalidStyleGuide, true);
  assert.match(P.managedWritingGuidance(invalid.policy), /Do not draft/);
  assert.match(P.managedWritingGuidance({ requiredStyleGuide: path.join(dir, 'missing.md') }), /Do not draft/);
  await writeFile(guide, 'x'.repeat(65537));
  assert.match(P.managedWritingGuidance(policy), /Do not draft/);
});

test('restrictions apply in every edition; the template and writing guide need Pro', () => {
  const policy = { organization: 'Contoso', maxAccessLevel: 'askFirst', connectors: 'none', requiredWordTemplate: '/x.dotx', requiredStyleGuide: '/g.md' };
  const free = P.organizationPolicyFor(policy, false);
  assert.equal(free.maxAccessLevel, 'askFirst');
  assert.equal(free.connectors, 'none');
  assert.equal(free.requiredWordTemplate, undefined);
  assert.equal(free.requiredStyleGuide, undefined);
  assert.deepEqual(P.organizationPolicyFor(policy, true), policy);
  assert.equal(P.organizationPolicyFor(null, false), null);
  assert.equal(P.proOnlyPolicyParts(policy), true);
  assert.equal(P.proOnlyPolicyParts({ maxAccessLevel: 'askFirst' }), false);
});
