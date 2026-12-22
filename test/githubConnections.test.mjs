import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Several GitHub connections: github.com, ghe.com and Enterprise Server, each its own read-only connector.
const bundlePath = path.resolve('.githubConnections.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/githubConnections'; export { githubHostKind, githubRestBase, githubWebBase } from './src/services/githubDeviceFlow'; export { applyConnectorSettings } from './src/services/connectors';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const g = require(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const files = (...paths) => (file) => paths.includes(file);

test('three kinds of GitHub, with the right web, API and hosted addresses', () => {
  assert.equal(g.githubHostKind('github.com'), 'dotcom');
  assert.equal(g.githubHostKind('octocorp.ghe.com'), 'ghe-cloud');
  assert.equal(g.githubHostKind('https://api.octocorp.ghe.com'), 'ghe-cloud');
  assert.equal(g.githubWebBase('https://api.octocorp.ghe.com/'), 'https://octocorp.ghe.com');
  assert.equal(g.githubRestBase('octocorp.ghe.com'), 'https://api.octocorp.ghe.com');
  assert.equal(g.githubHostedMcpUrl('octocorp.ghe.com'), 'https://copilot-api.octocorp.ghe.com/mcp');
  assert.equal(g.githubHostedMcpUrl('github.com'), 'https://api.githubcopilot.com/mcp/');
  assert.equal(g.githubHostKind('github.mycompany.com'), 'server');
  assert.equal(g.githubRestBase('https://github.mycompany.com/api/v3'), 'https://github.mycompany.com/api/v3');
  assert.equal(g.githubHostedMcpUrl('github.mycompany.com'), null);
});

test('each connection gets its own connector name', () => {
  const names = g.githubConnectorNames([
    { host: 'github.com' }, { host: 'octocorp.ghe.com' }, { host: 'github.mycompany.com' }, { host: 'git.corp.example' }, { host: 'github.com' }, { host: 'https://github.mycompany.com/' },
  ]);
  assert.deepEqual(names, ['github', 'github-octocorp', 'github-mycompany', 'github-corp', 'github-2', 'github-mycompany-2']);
});

test('the older single connection moves into the list, with ids', () => {
  const older = { githubConnection: { host: 'github.com', token: 't' } };
  assert.equal(g.migrateGitHubConnections(older, () => 'id1'), true);
  assert.equal(older.githubConnection, undefined);
  assert.deepEqual(older.githubConnections, [{ host: 'github.com', token: 't', id: 'id1' }]);
  assert.equal(g.migrateGitHubConnections(older, () => 'id2'), false);
  const empty = { githubConnection: { host: 'github.com', token: '' } };
  g.migrateGitHubConnections(empty, () => 'x');
  assert.deepEqual(empty.githubConnections, []);
});

test('github.com and ghe.com use the hosted connector; Enterprise Server runs GitHub’s server here', () => {
  const plans = g.githubConnectorPlans([
    { host: 'github.com', token: 'a' },
    { host: 'octocorp.ghe.com', token: 'b' },
    { host: 'github.mycompany.com', token: 'c' },
  ], '/usr/local/bin:/usr/bin', 'darwin', files('/usr/local/bin/github-mcp-server'));
  assert.equal(plans[0].config.url, 'https://api.githubcopilot.com/mcp/');
  assert.equal(plans[1].config.url, 'https://copilot-api.octocorp.ghe.com/mcp');
  assert.equal(plans[1].config.headers['X-MCP-Readonly'], 'true');
  assert.equal(plans[1].config.oauth, false);
  assert.deepEqual(plans[2].config.command, ['/usr/local/bin/github-mcp-server', 'stdio', '--read-only', '--gh-host', 'https://github.mycompany.com']);
  assert.deepEqual(plans[2].config.environment, { GITHUB_PERSONAL_ACCESS_TOKEN: 'c', GITHUB_HOST: 'https://github.mycompany.com' });
  // github.com can run locally too, with no host setting.
  const local = g.githubConnectorPlans([{ host: 'github.com', token: 'a', serverMode: 'local' }], '/opt/bin', 'linux', files('/opt/bin/github-mcp-server'))[0];
  assert.deepEqual(local.config.command, ['/opt/bin/github-mcp-server', 'stdio', '--read-only']);
  assert.deepEqual(local.config.environment, { GITHUB_PERSONAL_ACCESS_TOKEN: 'a' });
});

test('Docker is used when the program is missing, read-only and pointed at the host', () => {
  const plan = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c' }], '/usr/local/bin', 'darwin', files('/usr/local/bin/docker'))[0];
  assert.deepEqual(plan.config.command, ['/usr/local/bin/docker', 'run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', '-e', 'GITHUB_READ_ONLY=1', '-e', 'GITHUB_HOST', 'ghcr.io/github/github-mcp-server']);
  const forcedProgram = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c', localRunner: 'program' }], '/usr/local/bin', 'darwin', files('/usr/local/bin/docker'))[0];
  assert.equal(forcedProgram.config, null);
  assert.match(forcedProgram.problem, /server program wasn’t found/);
});

test('Windows: .exe found on PATH, a set path, quoted paths, and .cmd launchers through cmd /c', () => {
  const winPath = 'C:\\Windows\\System32;"C:\\Program Files\\Docker\\Docker\\resources\\bin";C:\\Tools';
  const exe = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c' }], winPath, 'win32', files('C:\\Tools\\github-mcp-server.exe'))[0];
  assert.equal(exe.config.command[0], 'C:\\Tools\\github-mcp-server.exe');
  const docker = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c' }], winPath, 'win32', files('C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'))[0];
  assert.equal(docker.config.command[0], 'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe');
  const set = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c', programPath: '"D:\\offline\\github-mcp-server.exe"' }], '', 'win32', files('D:\\offline\\github-mcp-server.exe'))[0];
  assert.equal(set.config.command[0], 'D:\\offline\\github-mcp-server.exe');
  const missing = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c', programPath: 'D:\\gone.exe' }], '', 'win32', files())[0];
  assert.match(missing.problem, /isn’t at D:\\gone\.exe/);
  const cmd = g.githubConnectorPlans([{ host: 'github.mycompany.com', token: 'c' }], 'C:\\npm', 'win32', files('C:\\npm\\github-mcp-server.cmd'))[0];
  assert.deepEqual(cmd.config.command.slice(0, 3), ['cmd', '/c', 'C:\\npm\\github-mcp-server.cmd']);
});

test('connections without a working token are left out, with the reason', () => {
  const plans = g.githubConnectorPlans([{ host: 'github.com', token: '' }, { host: 'github.com', token: 't', signInExpired: true }, { host: 'github.mycompany.com', token: 'c' }], '/none', 'darwin', files());
  assert.deepEqual(plans.map((p) => p.config), [null, null, null]);
  assert.match(plans[0].problem, /Not signed in/);
  assert.match(plans[1].problem, /expired/);
  assert.match(plans[2].problem, /install GitHub’s server program/);
});

test('every working connection reaches the agent, alongside other connectors', () => {
  const caps = { mcpServers: { github: { type: 'remote', url: 'plugin' } }, mcpServerSources: { github: 'plugin-x' } };
  const out = g.applyConnectorSettings(caps, {
    connectors: [], disabledConnectorNames: ['github-octocorp'],
    githubConnections: [{ host: 'github.com', token: 'a' }, { host: 'octocorp.ghe.com', token: 'b' }, { host: 'github.mycompany.com', token: 'c' }],
  }, '/nowhere');
  assert.equal(out.mcpServers.github.url, 'https://api.githubcopilot.com/mcp/');
  assert.equal(out.mcpServerSources.github, 'marginalia_github');
  assert.equal(out.mcpServers['github-octocorp'], undefined);
  assert.equal(out.mcpServers['github-mycompany'], undefined);
});
