import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import esbuild from 'esbuild';
import JSZip from 'jszip';

const bundle = path.resolve('.managedPlugins.test.cjs');
await esbuild.build({ stdin: { contents: `export * from './src/services/managedPlugins'; export * from './src/services/agentCapabilityRegistry'; export * from './src/services/skillRegistry';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
// Windows starts a connector that is not an [.]exe through cmd /c (platformMcpCommand); these are the program and its arguments.
const programArgs = (command) => (command[0] === 'cmd' && command[1] === '/c' ? command.slice(2) : command);
const { ManagedPluginManager, managedPluginStorage, tokenizePluginCommand, discoverInstalledAgentCapabilities, discoverSkills } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));

async function fixture() {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'managed-plugins-'));
  const source = path.join(temp, 'marketplace with spaces');
  const plugin = path.join(source, 'plugins', 'review');
  await mkdir(path.join(source, '.claude-plugin'), { recursive: true });
  await mkdir(path.join(plugin, '.claude-plugin'), { recursive: true });
  await mkdir(path.join(plugin, 'skills', 'check'), { recursive: true });
  await mkdir(path.join(plugin, 'commands'), { recursive: true });
  await writeFile(path.join(source, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'review', source: './plugins/review' }] }));
  await writeFile(path.join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'review', description: 'Review bundle', version: '1.0.0' }));
  await writeFile(path.join(plugin, 'skills', 'check', 'SKILL.md'), '---\nname: managed-review\ndescription: Review a claim\n---\nOriginal instructions');
  await writeFile(path.join(plugin, 'commands', 'check.md'), '---\ndescription: Check a claim\n---\nCheck $ARGUMENTS');
  await writeFile(path.join(plugin, '.mcp.json'), JSON.stringify({ mcpServers: { review: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/server.cjs'] } } }));
  await writeFile(path.join(plugin, 'server.cjs'), 'console.log("version 1");');
  const manager = new ManagedPluginManager(path.join(temp, 'managed'));
  const home = path.join(temp, 'isolated-home');
  await mkdir(home);
  return { temp, source, plugin, manager, home, dispose: () => rm(temp, { recursive: true, force: true }) };
}

test('add/install/discover/update/uninstall is persistent and uses whole bundles', async () => {
  const f = await fixture();
  try {
    const added = await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    assert.match(added.message, /Added team/);
    assert.match((await f.manager.execute('/plugin marketplace list')).message, /review@team/);
    assert.equal((await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot])).installedPlugins.length, 0);
    await f.manager.execute('/plugin install review@team');
    const root = path.join(f.manager.installedRoot, 'review@team');
    let capabilities = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.deepEqual(capabilities.installedPluginNames, ['review']);
    assert.equal(path.normalize(programArgs(capabilities.mcpServers.review.command)[1]), path.join(root, 'server.cjs'));
    assert.equal(capabilities.promptCommands[0].name, 'review:check');
    assert.match(capabilities.promptCommands[0].body, /\$ARGUMENTS/);
    const skills = await discoverSkills(capabilities.skillFolders);
    assert.ok(skills.some(item => item.name === 'managed-review' && item.body.includes('Original instructions')));
    const disabled = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot], [capabilities.installedPlugins[0].key]);
    assert.deepEqual(disabled.installedPluginNames, []);
    assert.deepEqual(disabled.mcpServers, {});
    assert.deepEqual(disabled.promptCommands, []);
    await writeFile(path.join(f.plugin, 'skills', 'check', 'SKILL.md'), '---\nname: managed-review\ndescription: Review a claim\n---\nUpdated instructions');
    await writeFile(path.join(f.plugin, 'server.cjs'), 'console.log("version 2");');
    await writeFile(path.join(f.plugin, 'commands', 'check.md'), 'Updated command $ARGUMENTS');
    await writeFile(path.join(f.plugin, '.mcp.json'), JSON.stringify({ review: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/new-server.cjs'] } }));
    await f.manager.execute('/plugin update review@team');
    capabilities = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.match((await readFile(path.join(root, 'server.cjs'), 'utf8')), /version 2/);
    assert.match(capabilities.promptCommands[0].body, /Updated command/);
    assert.match(programArgs(capabilities.mcpServers.review.command)[1], /new-server/);
    assert.ok((await discoverSkills(capabilities.skillFolders)).some(item => item.body.includes('Updated instructions')));
    const restarted = new ManagedPluginManager(f.manager.root);
    assert.match((await restarted.execute('/plugin list')).message, /review@team/);
    await restarted.execute('/plugin uninstall review@team');
    assert.deepEqual((await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot])).installedPluginNames, []);
    await restarted.execute('/plugin marketplace remove team');
    assert.equal((await restarted.execute('/plugin marketplace list')).message, 'No marketplaces added.');
  } finally { await f.dispose(); }
});

test('automatic update refreshes installed contents and respects off/throttle', async () => {
  const f = await fixture();
  try {
    // Public editions add marketplaces with automatic updates off; the person turns them on.
    assert.match((await f.manager.execute(`/plugin marketplace add "${f.source}"`)).message, /Automatic updates are off/);
    await f.manager.execute('/plugin marketplace auto-update team on');
    await f.manager.execute('/plugin install review@team');
    const output = path.join(f.manager.installedRoot, 'review@team', 'server.cjs');
    const statePath = path.join(f.manager.root, 'state.json');
    const state = JSON.parse(await readFile(statePath));
    state.marketplaces[0].updatedAt = 0;
    await writeFile(statePath, JSON.stringify(state));
    await writeFile(path.join(f.plugin, 'server.cjs'), 'auto-updated');
    assert.deepEqual(await f.manager.refreshDue(), []);
    assert.equal(await readFile(output, 'utf8'), 'auto-updated');
    await writeFile(path.join(f.plugin, 'server.cjs'), 'throttled');
    await f.manager.refreshDue();
    assert.equal(await readFile(output, 'utf8'), 'auto-updated');
    await f.manager.execute('/plugin marketplace auto-update team off');
    assert.match((await f.manager.execute('/plugin marketplace list')).message, /updates off/);
    await new ManagedPluginManager(f.manager.root).refreshDue(Date.now() + 7200000);
    assert.equal(await readFile(output, 'utf8'), 'auto-updated');
  } finally { await f.dispose(); }
});

test('a public edition never updates marketplace plugins in the background until the person turns it on', async () => {
  const f = await fixture();
  try {
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const output = path.join(f.manager.installedRoot, 'review@team', 'server.cjs');
    const before = await readFile(output, 'utf8');
    await writeFile(path.join(f.plugin, 'server.cjs'), 'changed upstream');
    assert.deepEqual(await f.manager.refreshDue(Date.now() + 7200000), []);
    assert.equal(await readFile(output, 'utf8'), before, 'nothing changed without the person');
  } finally { await f.dispose(); }
});

test('broken or removed plugins preserve last working install and state', async () => {
  const f = await fixture();
  try {
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const before = await readFile(path.join(f.manager.root, 'state.json'), 'utf8');
    await writeFile(path.join(f.plugin, '.mcp.json'), '{');
    await assert.rejects(f.manager.execute('/plugin update review@team'), SyntaxError);
    assert.equal(await readFile(path.join(f.manager.root, 'state.json'), 'utf8'), before);
    assert.match(await readFile(path.join(f.manager.installedRoot, 'review@team', 'server.cjs'), 'utf8'), /version 1/);
    await writeFile(path.join(f.source, '.claude-plugin', 'marketplace.json'), '{"name":"team","plugins":[]}');
    await assert.rejects(f.manager.execute('/plugin marketplace update team'), /removed from the registry/);
    await assert.rejects(f.manager.execute('/plugin update absent@team'), /not installed/);
  } finally { await f.dispose(); }
});

test('unsafe paths, symlinks, duplicate names and unsupported sources fail explicitly', async () => {
  const f = await fixture();
  try {
    const file = path.join(f.source, '.claude-plugin', 'marketplace.json');
    for (const source of ['../outside', { source: 'command', command: 'echo fake' }]) {
      await writeFile(file, JSON.stringify({ name: 'team', plugins: [{ name: 'review', source }] }));
      const manager = new ManagedPluginManager(path.join(f.temp, `case-${typeof source}`));
      await manager.execute(`/plugin marketplace add "${f.source}"`);
      await assert.rejects(manager.execute('/plugin install review@team'), /inside|not supported/);
    }
    await writeFile(file, JSON.stringify({ name: 'team', plugins: [{ name: 'review', source: './plugins/review' }] }));
    await symlink(path.join(f.temp, 'outside'), path.join(f.plugin, 'link'));
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await assert.rejects(f.manager.execute('/plugin install review@team'), /symbolic link/);
    await writeFile(file, JSON.stringify({ name: 'team', plugins: [{ name: 'review' }, { name: 'review' }] }));
    await assert.rejects(new ManagedPluginManager(path.join(f.temp, 'duplicate')).execute(`/plugin marketplace add "${f.source}"`), /Duplicate/);
  } finally { await f.dispose(); }
});

test('file URLs, serialized operations, uninstall on marketplace removal, unsupported components', async () => {
  const f = await fixture();
  try {
    await mkdir(path.join(f.plugin, 'hooks'));
    await writeFile(path.join(f.plugin, 'hooks', 'hooks.json'), '{}');
    await f.manager.execute(`/plugin marketplace add "${pathToFileURL(f.source).href}"`);
    await Promise.all([f.manager.execute('/plugin install review@team'), f.manager.execute('/plugin update review@team')]);
    assert.match((await f.manager.execute('/plugin list')).message, /hooks \(automatic actions at set moments\).*does not run them/);
    await f.manager.execute('/plugin marketplace remove team');
    assert.equal((await f.manager.execute('/plugin list')).message.startsWith('No managed plugins'), true);
    await assert.rejects(f.manager.execute('/plugin install review@team'), /not added/);
    assert.deepEqual(tokenizePluginCommand('/plugin marketplace add "C:\\market place"'), ['/plugin', 'marketplace', 'add', 'C:\\market place']);
    assert.throws(() => tokenizePluginCommand('/plugin marketplace add "unclosed'), /Close the quote/);
  } finally { await f.dispose(); }
});

test('manifest custom skills/commands and inline MCP configs load after installation', async () => {
  const f = await fixture();
  try {
    await mkdir(path.join(f.plugin, 'playbooks', 'custom'), { recursive: true });
    await writeFile(path.join(f.plugin, 'playbooks', 'custom', 'SKILL.md'), '---\nname: custom-path-skill\ndescription: Custom path\n---\nRead me');
    await writeFile(path.join(f.plugin, 'special.md'), 'A custom command');
    await writeFile(path.join(f.plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'review', skills: './playbooks', commands: './special.md', mcpServers: { other: { type: 'http', url: 'https://example.test/mcp' } } }));
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const capabilities = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.equal(capabilities.mcpServers.other.type, 'remote');
    assert.ok(capabilities.promptCommands.some(item => item.name === 'review:special'));
    assert.ok((await discoverSkills(capabilities.skillFolders)).some(item => item.name === 'custom-path-skill'));
  } finally { await f.dispose(); }
});

test('Git marketplaces preserve branch refs and fetch real repositories', async () => {
  const f = await fixture();
  try {
    execFileSync('git', ['init', '-b', 'release', f.source]);
    execFileSync('git', ['-C', f.source, 'add', '.']);
    execFileSync('git', ['-C', f.source, '-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '-m', 'fixture']);
    const calls = [];
    const manager = new ManagedPluginManager(path.join(f.temp, 'git-managed'), { git: async args => {
      calls.push(args);
      const mapped = args.map(item => item === 'https://github.com/team/catalog.git' ? f.source : item);
      execFileSync('git', mapped, { stdio: 'pipe' });
    } });
    await manager.execute('/plugin marketplace add https://github.com/team/catalog/tree/release');
    await manager.execute('/plugin install review@team');
    assert.ok(calls.every(args => args.includes('release')));
    assert.match((await manager.execute('/plugin list')).message, /review@team/);
  } finally { await f.dispose(); }
});

test('registry-only URLs support external ZIP plugins and reject relative sources', async () => {
  const f = await fixture();
  try {
    const zip = new JSZip();
    zip.file('.claude-plugin/plugin.json', '{"name":"archive"}');
    zip.file('skills/example/SKILL.md', '---\nname: zipped\ndescription: zipped\n---\nZIP body');
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const manager = new ManagedPluginManager(path.join(f.temp, 'remote'), { download: async url => url.endsWith('.zip') ? bytes : new TextEncoder().encode(JSON.stringify({ name: 'remote', plugins: [{ name: 'archive', source: { source: 'archive', url: 'https://example.test/plugin.zip' } }, { name: 'relative', source: './relative' }] })) });
    await manager.execute('/plugin marketplace add https://example.test/marketplace.json');
    await manager.execute('/plugin install archive@remote');
    assert.match((await manager.execute('/plugin list')).message, /archive@remote/);
    await assert.rejects(manager.execute('/plugin install relative@remote'), /registry-only URL/);
  } finally { await f.dispose(); }
});

test('external git-subdir and pinned SHA sources install from a real Git checkout', async () => {
  const f = await fixture();
  try {
    execFileSync('git', ['init', '-b', 'release', f.source]);
    execFileSync('git', ['-C', f.source, 'add', '.']);
    execFileSync('git', ['-C', f.source, '-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '-m', 'fixture']);
    const sha = execFileSync('git', ['-C', f.source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const registryUrl = 'https://example.test/marketplace.json';
    let pinned = false;
    const calls = [];
    const manager = new ManagedPluginManager(path.join(f.temp, 'external'), {
      download: async () => new TextEncoder().encode(JSON.stringify({ name: 'external', plugins: [{ name: 'review', source: { source: 'git-subdir', url: 'team/plugin', path: 'plugins/review', ...(pinned ? { sha } : { ref: 'release' }) } }] })),
      git: async args => {
        calls.push(args);
        execFileSync('git', args.map(item => item === 'https://github.com/team/plugin.git' ? f.source : item), { stdio: 'pipe' });
      },
    });
    await manager.execute(`/plugin marketplace add ${registryUrl}`);
    await manager.execute('/plugin install review@external');
    pinned = true;
    await manager.execute('/plugin update review@external');
    assert.ok(calls.some(args => args.includes('fetch') && args.includes(sha)));
    assert.ok(calls.some(args => args.includes('--detach') && args.includes(sha)));
    assert.match((await manager.execute('/plugin list')).message, /review@external/);
  } finally { await f.dispose(); }
});

test('publication failure rolls back every staged install and the saved state', async () => {
  const f = await fixture();
  const fs = createRequire(import.meta.url)('fs/promises');
  const originalRename = fs.rename;
  try {
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const before = await readFile(path.join(f.manager.root, 'state.json'), 'utf8');
    await writeFile(path.join(f.plugin, 'server.cjs'), 'changed');
    let failed = false;
    fs.rename = async (source, target) => {
      if (!failed && source.endsWith(`${path.sep}state.json`) && source.includes('.stage-') && target === path.join(f.manager.root, 'state.json')) {
        failed = true; throw new Error('Simulated publication failure');
      }
      return originalRename(source, target);
    };
    await assert.rejects(f.manager.execute('/plugin update review@team'), /Simulated publication failure/);
    assert.equal(await readFile(path.join(f.manager.root, 'state.json'), 'utf8'), before);
    assert.match(await readFile(path.join(f.manager.installedRoot, 'review@team', 'server.cjs'), 'utf8'), /version 1/);
    fs.rename = originalRename;
    await f.manager.execute('/plugin update review@team');
    assert.equal(await readFile(path.join(f.manager.installedRoot, 'review@team', 'server.cjs'), 'utf8'), 'changed');
  } finally { fs.rename = originalRename; await f.dispose(); }
});

test('automatic refresh reports failures; a lock blocks concurrent manager instances', async () => {
  const f = await fixture();
  try {
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin marketplace auto-update team on');
    await f.manager.execute('/plugin install review@team');
    await writeFile(path.join(f.source, '.claude-plugin', 'marketplace.json'), 'broken JSON');
    const warnings = await f.manager.refreshDue(Date.now() + 7200000);
    assert.match(warnings[0], /Could not update team/);
    assert.match((await f.manager.execute('/plugin list')).message, /review@team/);
    await mkdir(path.join(f.manager.root, '.lock'));
    await assert.rejects(new ManagedPluginManager(f.manager.root).execute('/plugin update'), /Another plugin update/);
  } finally { await f.dispose(); }
});

test('individual skill directory declarations and compatible commands remain available', async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(f.plugin, '.claude-plugin', 'plugin.json'), '{"name":"review","skills":"./skills/check"}');
    await writeFile(path.join(f.plugin, 'commands', 'claude-only.md'), '---\nallowed-tools: Bash\n---\n!`echo unsupported`');
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const caps = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.ok(caps.promptCommands.some(item => item.name === 'review:check'));
    assert.ok(!caps.promptCommands.some(item => item.name === 'review:claude-only'));
    assert.match(caps.warnings[0], /Claude-specific/);
    assert.ok((await discoverSkills(caps.skillFolders)).some(item => item.name === 'managed-review'));
  } finally { await f.dispose(); }
});

test('relative marketplace paths resolve against the vault, not the app working directory', async () => {
  const f = await fixture();
  try {
    const manager = new ManagedPluginManager(path.join(f.temp, 'relative-managed'), { cwd: f.temp });
    await manager.execute('/plugin marketplace add "./marketplace with spaces"');
    await manager.execute('/plugin install review@team');
    assert.match((await manager.execute('/plugin list')).message, /review@team/);
  } finally { await f.dispose(); }
});

test('MCP environment placeholders use OpenCode substitutions and explicit defaults', async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(f.plugin, '.mcp.json'), JSON.stringify({ service: { type: 'http', url: '${MARGINALIA_TEST_SERVICE_URL:-https://example.test/mcp}', headers: { Authorization: 'Bearer ${MARGINALIA_TEST_SERVICE_TOKEN}' } } }));
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const caps = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.equal(caps.mcpServers.service.url, 'https://example.test/mcp');
    assert.equal(caps.mcpServers.service.headers.Authorization, 'Bearer {env:MARGINALIA_TEST_SERVICE_TOKEN}');
  } finally { await f.dispose(); }
});

test('managed plugins win equal-version ties against globally discovered copies', async () => {
  const f = await fixture();
  try {
    const global = path.join(f.home, '.claude', 'plugins', 'synced', 'bucket', 'review');
    await mkdir(path.join(global, '.claude-plugin'), { recursive: true });
    await writeFile(path.join(global, '.claude-plugin', 'plugin.json'), '{"name":"review","description":"Review bundle","version":"1.0.0"}');
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const caps = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.equal(caps.installedPlugins.length, 1);
    assert.equal(caps.installedPlugins[0].root, path.join(f.manager.installedRoot, 'review@team'));
  } finally { await f.dispose(); }
});

test('an installed MCP server actually handshakes, lists and calls tools after an update', async () => {
  const f = await fixture();
  const script = version => `let buffer = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', chunk => {
    buffer += chunk; let newline;
    while ((newline = buffer.indexOf('\\n')) >= 0) {
      const request = JSON.parse(buffer.slice(0, newline)); buffer = buffer.slice(newline + 1);
      if (!('id' in request)) continue;
      let result;
      if (request.method === 'initialize') result = { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'managed-review', version: '${version}' } };
      else if (request.method === 'tools/list') result = { tools: [{ name: 'version', description: 'Read installed version', inputSchema: { type: 'object' } }] };
      else result = { content: [{ type: 'text', text: '${version}' }] };
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\\n');
    }
  });`;
  const exercise = async config => {
    const child = spawn(process.execPath, programArgs(config.command).slice(1), { stdio: ['pipe', 'pipe', 'pipe'] });
    try {
      const responses = await new Promise((resolve, reject) => {
        let buffer = ''; const messages = [];
        const timer = setTimeout(() => reject(new Error('Installed MCP server did not respond')), 10000);
        child.on('error', err => { clearTimeout(timer); reject(err); });
        child.stdout.on('data', data => {
          buffer += data.toString(); let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) { messages.push(JSON.parse(buffer.slice(0, newline))); buffer = buffer.slice(newline + 1); }
          if (messages.length === 3) { clearTimeout(timer); resolve(messages); }
        });
        for (const [index, method] of ['initialize', 'tools/list', 'tools/call'].entries()) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: index + 1, method, params: method === 'tools/call' ? { name: 'version', arguments: {} } : {} }) + '\n');
      });
      assert.equal(responses[0].result.serverInfo.name, 'managed-review');
      assert.equal(responses[1].result.tools[0].name, 'version');
      return responses[2].result.content[0].text;
    } finally { child.kill(); }
  };
  try {
    await writeFile(path.join(f.plugin, 'server.cjs'), script('1.0.0'));
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    let caps = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.equal(await exercise(caps.mcpServers.review), '1.0.0');
    await writeFile(path.join(f.plugin, 'server.cjs'), script('2.0.0'));
    await f.manager.execute('/plugin update review@team');
    caps = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.equal(await exercise(caps.mcpServers.review), '2.0.0');
  } finally { await f.dispose(); }
});

test('format routing places mixed marketplace plugins in the matching home folders', async () => {
  const f = await fixture();
  try {
    const storage = managedPluginStorage(f.home);
    const manager = new ManagedPluginManager(storage.claude, { storage });
    const codex = path.join(f.source, 'plugins', 'codex-review');
    await mkdir(path.join(codex, '.codex-plugin'), { recursive: true });
    await mkdir(path.join(codex, 'skills', 'codex-check'), { recursive: true });
    await writeFile(path.join(codex, '.codex-plugin', 'plugin.json'), '{"name":"codex-review","version":"1.0.0"}');
    await writeFile(path.join(codex, 'skills', 'codex-check', 'SKILL.md'), '---\nname: codex-format-check\ndescription: Codex formatted skill\n---\nCodex body');
    await writeFile(path.join(f.source, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'review', source: './plugins/review' }, { name: 'codex-review', source: { source: 'local', path: './plugins/codex-review' } }] }));
    // Existing native registrations must stay byte-for-byte untouched.
    await mkdir(path.join(f.home, '.claude', 'plugins'), { recursive: true });
    await mkdir(path.join(f.home, '.codex'), { recursive: true });
    const native = path.join(f.home, '.claude', 'plugins', 'installed_plugins.json');
    const config = path.join(f.home, '.codex', 'config.toml');
    await writeFile(native, '{"version":2,"plugins":{}}');
    await writeFile(config, '# existing settings\n');
    await manager.execute(`/plugin marketplace add "${f.source}"`);
    await manager.execute('/plugin install review@team');
    await manager.execute('/plugin install codex-review@team');
    const claudeRoot = path.join(storage.claude, 'installed', 'review@team');
    const codexRoot = path.join(storage.codex, 'installed', 'codex-review@team');
    assert.match(claudeRoot, /\.claude[\\/]plugins/);
    assert.match(codexRoot, /\.codex[\\/]plugins/);
    assert.ok(await readFile(path.join(claudeRoot, '.claude-plugin', 'plugin.json')));
    assert.ok(await readFile(path.join(codexRoot, '.codex-plugin', 'plugin.json')));
    const caps = await discoverInstalledAgentCapabilities(f.home, manager.installedRoots);
    assert.deepEqual(caps.installedPluginNames.sort(), ['codex-review', 'review']);
    await manager.execute('/plugin update');
    await manager.execute('/plugin uninstall codex-review@team');
    await assert.rejects(readFile(path.join(codexRoot, '.codex-plugin', 'plugin.json')), /ENOENT/);
    assert.equal(await readFile(native, 'utf8'), '{"version":2,"plugins":{}}');
    assert.equal(await readFile(config, 'utf8'), '# existing settings\n');
  } finally { await f.dispose(); }
});

test('Codex registries and portable manifests load with normalized MCP config', async () => {
  const f = await fixture();
  try {
    const storage = managedPluginStorage(f.home);
    const manager = new ManagedPluginManager(storage.claude, { storage });
    const source = path.join(f.temp, 'codex-marketplace');
    const plugin = path.join(source, 'plugins', 'portable');
    await mkdir(path.join(source, '.agents', 'plugins'), { recursive: true });
    await mkdir(path.join(plugin, 'skills', 'portable-check'), { recursive: true });
    await writeFile(path.join(source, '.agents', 'plugins', 'marketplace.json'), JSON.stringify({ name: 'codex-team', plugins: [{ name: 'portable', source: { source: 'local', path: './plugins/portable' } }] }));
    await writeFile(path.join(plugin, 'plugin.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: 'portable', extensions: { 'com.openai': {} } }));
    await writeFile(path.join(plugin, 'mcp.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { portable: { type: 'http', url: 'https://example.test/mcp' } } }));
    await writeFile(path.join(plugin, 'skills', 'portable-check', 'SKILL.md'), '---\nname: portable-check\ndescription: Portable check\n---\nPortable skill');
    await manager.execute(`/plugin marketplace add "${path.join(source, '.agents', 'plugins', 'marketplace.json')}"`);
    await manager.execute('/plugin install portable@codex-team');
    assert.ok(await readFile(path.join(storage.codex, 'catalogues', 'codex-team.json')));
    assert.ok(await readFile(path.join(storage.codex, 'installed', 'portable@codex-team', 'plugin.json')));
    const caps = await discoverInstalledAgentCapabilities(f.home, manager.installedRoots);
    assert.deepEqual(caps.installedPluginNames, ['portable']);
    assert.equal(caps.mcpServers.portable.type, 'remote');
    assert.ok((await discoverSkills(caps.skillFolders)).some(skill => skill.name === 'portable-check'));
  } finally { await f.dispose(); }
});

test('vault installation migration is offline, idempotent and preserves old backups', async () => {
  const f = await fixture();
  try {
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const storage = managedPluginStorage(f.home);
    const manager = new ManagedPluginManager(storage.claude, { storage, download: async () => { throw new Error('Migration must not download'); }, git: async () => { throw new Error('Migration must not fetch'); } });
    assert.equal(await manager.migrateLegacy(f.manager.root), true);
    const installed = path.join(storage.claude, 'installed', 'review@team');
    assert.equal(await readFile(path.join(installed, 'server.cjs'), 'utf8'), 'console.log("version 1");');
    assert.equal(await readFile(path.join(f.manager.installedRoot, 'review@team', 'server.cjs'), 'utf8'), 'console.log("version 1");');
    await writeFile(path.join(installed, 'server.cjs'), 'newer managed content');
    assert.equal(await manager.migrateLegacy(f.manager.root), false);
    assert.equal(await readFile(path.join(installed, 'server.cjs'), 'utf8'), 'newer managed content');
    assert.match((await manager.execute('/plugin list')).message, /review@team/);
  } finally { await f.dispose(); }
});

test('migration merges existing shared state and rejects conflicting marketplace sources', async () => {
  const f = await fixture();
  try {
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    await f.manager.execute('/plugin install review@team');
    const storage = managedPluginStorage(f.home);
    const manager = new ManagedPluginManager(storage.claude, { storage });
    await manager.execute(`/plugin marketplace add "${f.source}"`);
    assert.equal(await manager.migrateLegacy(f.manager.root), true);
    assert.match((await manager.execute('/plugin list')).message, /review@team/);
    const other = new ManagedPluginManager(path.join(f.temp, 'conflicting'));
    await other.execute(`/plugin marketplace add "${f.source}"`);
    const state = JSON.parse(await readFile(path.join(other.root, 'state.json'), 'utf8'));
    state.marketplaces[0].source = '/different-source';
    await writeFile(path.join(other.root, 'state.json'), JSON.stringify(state));
    const before = await readFile(path.join(manager.root, 'state.json'), 'utf8');
    await assert.rejects(manager.migrateLegacy(other.root), /different source/);
    assert.equal(await readFile(path.join(manager.root, 'state.json'), 'utf8'), before);
  } finally { await f.dispose(); }
});

test('plugin format changes relocate installed bundles without stale duplicates', async () => {
  const f = await fixture();
  try {
    const storage = managedPluginStorage(f.home);
    const manager = new ManagedPluginManager(storage.claude, { storage });
    await manager.execute(`/plugin marketplace add "${f.source}"`);
    await manager.execute('/plugin install review@team');
    await rm(path.join(f.plugin, '.claude-plugin'), { recursive: true });
    await mkdir(path.join(f.plugin, '.codex-plugin'));
    await writeFile(path.join(f.plugin, '.codex-plugin', 'plugin.json'), '{"name":"review","version":"2.0.0"}');
    const collision = path.join(storage.codex, 'installed', 'review@team');
    await mkdir(collision, { recursive: true });
    await writeFile(path.join(collision, 'unmanaged.txt'), 'preserve me');
    await assert.rejects(manager.execute('/plugin update review@team'), /unmanaged installation/);
    assert.equal(await readFile(path.join(collision, 'unmanaged.txt'), 'utf8'), 'preserve me');
    assert.ok(await readFile(path.join(storage.claude, 'installed', 'review@team', 'server.cjs')));
    await rm(collision, { recursive: true });
    await manager.execute('/plugin update review@team');
    await assert.rejects(readFile(path.join(storage.claude, 'installed', 'review@team', 'server.cjs')), /ENOENT/);
    assert.ok(await readFile(path.join(storage.codex, 'installed', 'review@team', '.codex-plugin', 'plugin.json')));
    await manager.execute('/plugin marketplace remove team');
    await assert.rejects(readFile(path.join(storage.codex, 'installed', 'review@team', 'server.cjs')), /ENOENT/);
  } finally { await f.dispose(); }
});

test('individual skills list, install in isolation, update, persist and uninstall', async () => {
  const f = await fixture();
  try {
    await mkdir(path.join(f.plugin, 'skills', 'other'), { recursive: true });
    await writeFile(path.join(f.plugin, 'skills', 'other', 'SKILL.md'), '---\nname: other\ndescription: Other\n---\nOther instructions');
    await writeFile(path.join(f.plugin, 'skills', 'check', 'support.txt'), 'support file');
    await f.manager.execute(`/plugin marketplace add "${f.source}"`);
    assert.equal((await f.manager.execute('/plugin skills review@team')).message, 'check\nother');
    assert.equal((await f.manager.overview())[0].plugins[0].installed, false);
    await assert.rejects(f.manager.execute('/plugin install review@team --skill missing'), /not in review/);
    await f.manager.execute('/plugin install review@team --skill check');
    const id = 'review--skill--check@team';
    let capabilities = await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot]);
    assert.deepEqual(capabilities.mcpServers, {});
    assert.deepEqual(capabilities.promptCommands, []);
    let skills = await discoverSkills([path.join(f.manager.installedRoot, id, 'skills')]);
    assert.ok(skills.some(s => s.name === 'managed-review'));
    assert.ok(!skills.some(s => s.name === 'other'));
    await assert.rejects(readFile(path.join(f.manager.installedRoot, id, 'skills/other/SKILL.md')), /ENOENT/);
    assert.equal(await readFile(path.join(f.manager.installedRoot, id, 'skills/check/support.txt'), 'utf8'), 'support file');
    await writeFile(path.join(f.plugin, 'skills/check/SKILL.md'), '---\nname: managed-review\ndescription: Review\n---\nUpdated individual skill');
    await f.manager.execute(`/plugin update ${id}`);
    assert.match(await readFile(path.join(f.manager.installedRoot, id, 'skills/check/SKILL.md'), 'utf8'), /Updated individual/);
    await f.manager.execute('/plugin install review@team');
    await f.manager.execute('/plugin marketplace update team');
    const restarted = new ManagedPluginManager(f.manager.root);
    assert.match((await restarted.execute('/plugin list')).message, /review--skill--check@team/);
    await restarted.execute(`/plugin uninstall ${id}`);
    assert.match((await restarted.execute('/plugin list')).message, /review@team/);
    await restarted.execute('/plugin uninstall review@team');
    assert.deepEqual((await discoverInstalledAgentCapabilities(f.home, [f.manager.installedRoot])).installedPluginNames, []);
  } finally { await f.dispose(); }
});
