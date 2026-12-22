import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { FREE_SOURCE } from './helpers/edition.mjs';

// Standing approvals ("for this chat", "in this vault") are not offered for
// programs that can run anything or for key folders; Mac and Windows alike.
const bundlePath = path.resolve('.standingApprovals.test.cjs');
await esbuild.build({
  stdin: { contents: "export { standingApprovalRisk, commandProgram, isReusableScope, addStandingApproval, cleanStandingApprovals } from './src/agent/permissionText'; export { platformMcpCommand } from './src/services/agentCapabilityRegistry'; export { connectorServerConfig, githubConnectorConfig, applyConnectorSettings } from './src/services/connectors';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const { standingApprovalRisk, commandProgram, isReusableScope, addStandingApproval, cleanStandingApprovals, platformMcpCommand, connectorServerConfig } = require(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

test('command rules name their program the same way on Mac and Windows', () => {
  assert.equal(commandProgram('python3 *'), 'python3');
  assert.equal(commandProgram('C:\\Python312\\python.exe *'), 'python');
  assert.equal(commandProgram('"C:\\Program Files\\nodejs\\node.exe" *'), 'node');
  assert.equal(commandProgram('/usr/bin/curl *'), 'curl');
  assert.equal(commandProgram('PowerShell.exe -Command *'), 'powershell');
  assert.equal(commandProgram('npx.cmd *'), 'npx');
});

test('programs that can run anything are allowed once only', () => {
  for (const rule of ['python3 *', 'node *', 'curl *', 'bash *', 'env *', 'npx *', 'powershell *', 'pwsh *', 'cmd *', 'C:\\Windows\\System32\\cmd.exe *', 'Invoke-WebRequest *', 'iex *', 'wsl *', 'uvx *']) {
    assert.ok(standingApprovalRisk('bash', [rule]), rule);
  }
  assert.ok(standingApprovalRisk('bash', ['*']));
  // A safe rule mixed with a risky one is still risky.
  assert.ok(standingApprovalRisk('bash', ['ls *', 'python3 *']));
});

test('ordinary read-only commands can still be allowed for the chat', () => {
  for (const rule of ['ls *', 'find *', 'cat *', 'grep *', 'git status *', 'dir *', 'Get-ChildItem *', 'sed *']) {
    assert.equal(standingApprovalRisk('bash', [rule]), null, rule);
  }
});

test('key folders and whole home folders are allowed once only', () => {
  for (const scope of [
    '/Users/me/.codex/*', '/Users/me/.ssh/*', '/home/me/.aws/*', '/Users/me/.config/gh/*', '/Users/me/Library/Keychains/*',
    'C:\\Users\\me\\.ssh\\*', 'C:\\Users\\me\\AppData\\Roaming\\Microsoft\\Credentials\\*', 'c:/users/me/.claude/*',
    '/Users/me/*', '/home/me/*', 'C:\\Users\\me\\*', '~/*', '/*', 'C:\\*',
  ]) {
    assert.ok(standingApprovalRisk('external_directory', [scope]), scope);
  }
  for (const scope of ['/Users/me/Documents/reports/*', 'C:\\Users\\me\\Documents\\*', '/tmp/*', 'D:\\Data\\*']) {
    assert.equal(standingApprovalRisk('external_directory', [scope]), null, scope);
  }
});

test('local connectors start through cmd /c on Windows only', () => {
  assert.deepEqual(platformMcpCommand(['npx', '-y', 'server'], 'win32'), ['cmd', '/c', 'npx', '-y', 'server']);
  assert.deepEqual(platformMcpCommand(['C:\\tools\\server.exe', '--stdio'], 'win32'), ['C:\\tools\\server.exe', '--stdio']);
  assert.deepEqual(platformMcpCommand(['cmd', '/c', 'npx', 'x'], 'win32'), ['cmd', '/c', 'npx', 'x']);
  assert.deepEqual(platformMcpCommand(['npx', '-y', 'server'], 'darwin'), ['npx', '-y', 'server']);
  assert.deepEqual(platformMcpCommand(['npx', '-y', 'server'], 'linux'), ['npx', '-y', 'server']);
  // Settings connectors are Pro: the Free source has none to start.
  if (!FREE_SOURCE) {
    const config = connectorServerConfig({ name: 'mem', transport: 'local', command: 'npx -y @modelcontextprotocol/server-memory', url: '', headerName: '', headerValue: '' });
    assert.equal(config.type, 'local');
    assert.equal(config.command.includes('npx'), true);
  }
});

test('a Settings → GitHub token becomes a read-only github connector for github.com only', async () => {
  const m = require(bundlePath);
  const { githubConnectorConfig, applyConnectorSettings } = m;
  const config = githubConnectorConfig({ host: 'github.com', token: ' ghp_x ' });
  assert.equal(config.url, 'https://api.githubcopilot.com/mcp/');
  assert.equal(config.headers.Authorization, 'Bearer ghp_x');
  assert.equal(config.headers['X-MCP-Readonly'], 'true');
  assert.equal(githubConnectorConfig({ host: 'github.mycompany.com', token: 'ghp_x' }), null);
  assert.equal(githubConnectorConfig({ host: 'github.com', token: '' }), null);
  const plugin = { mcpServers: { github: { type: 'remote', url: 'u', headers: { Authorization: 'Bearer {env:GITHUB_PAT_TOKEN}' } } }, mcpServerSources: { github: 'github' } };
  const fromToken = applyConnectorSettings(plugin, { connectors: [], disabledConnectorNames: [], githubConnection: { host: 'github.com', token: 'ghp_x' } });
  assert.equal(fromToken.mcpServers.github.headers.Authorization, 'Bearer ghp_x');
  const off = applyConnectorSettings(plugin, { connectors: [], disabledConnectorNames: ['github'], githubConnection: { host: 'github.com', token: 'ghp_x' } });
  assert.equal(off.mcpServers.github, undefined);
  const own = applyConnectorSettings(plugin, { connectors: [{ name: 'github', transport: 'remote', url: 'https://example.test/mcp', command: '', headerName: '', headerValue: '' }], disabledConnectorNames: [], githubConnection: { host: 'github.com', token: 'ghp_x' } });
  // A Settings connector named github replaces the token one; Free has no Settings connectors, so the token one stays.
  assert.equal(own.mcpServers.github.url, FREE_SOURCE ? 'https://api.githubcopilot.com/mcp/' : 'https://example.test/mcp');
});

// A tool's whole input saved as a rule never matches a later request and only
// grows data.json (one vault had 106 KB of make_movie specs saved this way).
test('saved approvals keep only rules that can match again', () => {
  const movieInput = JSON.stringify({ project: 'Marginalia/Movies/x', spec: { scenes: 'x'.repeat(5000) } });
  assert.equal(isReusableScope(movieInput), false);
  assert.equal(isReusableScope('[1,2]'), false);
  assert.equal(isReusableScope(''), false);
  for (const scope of ['*', 'git -C *', '/Users/me/Downloads/*', 'C:\\Data\\*']) assert.equal(isReusableScope(scope), true, scope);
  assert.deepEqual(addStandingApproval([], 'marginalia_make_movie', [movieInput]), []);
  const saved = addStandingApproval([], 'bash', ['ls *', 'cat *']);
  assert.deepEqual(saved, [{ permission: 'bash', patterns: ['ls *', 'cat *'], scope: 'vault' }]);
  // Already covered: nothing added. Partly covered: only the new rule.
  assert.equal(addStandingApproval(saved, 'bash', ['ls *']), saved);
  assert.deepEqual(addStandingApproval(saved, 'bash', ['ls *', 'grep *']).at(-1), { permission: 'bash', patterns: ['grep *'], scope: 'vault' });
  // The same rule for another kind of request is separate.
  assert.equal(addStandingApproval(saved, 'edit', ['ls *']).length, 2);
});

test('cleaning saved approvals drops dead rules and duplicates, keeps the rest in order', () => {
  const movieInput = JSON.stringify({ project: 'p', patches: [] });
  const cleaned = cleanStandingApprovals([
    { permission: 'bash', patterns: ['git -C *'] },
    { permission: 'marginalia_make_movie', patterns: [movieInput] },
    { permission: 'marginalia_make_movie', patterns: ['*'] },
    { permission: 'bash', patterns: ['git -C *', 'ls *'] },
    { permission: 'marginalia_make_movie', patterns: ['*'] },
    { permission: 'bash' },
    null,
  ]);
  assert.deepEqual(cleaned, [
    { permission: 'bash', patterns: ['git -C *'], scope: 'legacy' },
    { permission: 'marginalia_make_movie', patterns: ['*'], scope: 'legacy' },
    { permission: 'bash', patterns: ['ls *'], scope: 'legacy' },
  ]);
  assert.deepEqual(cleanStandingApprovals(undefined), []);
});
