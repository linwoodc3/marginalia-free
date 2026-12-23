import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-capability-tests-'));
const bundlePath = path.resolve('.agentCapabilityRegistry.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/services/agentCapabilityRegistry.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { agentCapabilitySummary, discoverInstalledAgentCapabilities } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

test('discovers configured OpenCode capabilities and active synced plugin skills only', async () => {
  const configDir = path.join(testRoot, '.config', 'opencode');
  const activePlugin = path.join(testRoot, '.claude', 'plugins', 'synced', 'bucket', 'active-plugin');
  const cachedPlugin = path.join(testRoot, '.claude', 'plugins', 'marketplaces', 'catalog', 'cached-plugin');
  await Promise.all([
    mkdir(path.join(configDir, 'plugins'), { recursive: true }),
    mkdir(path.join(activePlugin, '.claude-plugin'), { recursive: true }),
    mkdir(path.join(activePlugin, 'skills'), { recursive: true }),
    mkdir(cachedPlugin, { recursive: true }),
  ]);
  await writeFile(
    path.join(configDir, 'opencode.jsonc'),
    `{
      // Deliberately JSONC, not strict JSON.
      "plugin": ["@example/configured",],
      "mcp": {
        "enabled-server": { "type": "remote", "url": "https://example.test/mcp" },
        "disabled-server": { "type": "remote", "url": "https://disabled.test/mcp", "enabled": false },
      },
    }`,
  );
  await writeFile(path.join(configDir, 'plugins', 'local.ts'), 'export default {};');
  await writeFile(path.join(activePlugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'Active plugin' }));
  await writeFile(
    path.join(activePlugin, '.marginalia.json'),
    JSON.stringify({
      schemaVersion: 1,
      roleBundle: {
        name: 'Evidence reviewer',
        defaultSkills: ['source-check', 'missing-skill'],
        instructions: 'Separate source-supported findings from judgment.',
      },
    }),
  );
  await writeFile(
    path.join(activePlugin, '.mcp.json'),
    JSON.stringify({ local: { command: 'node', args: ['server.js'], env: { MODE: 'test' } } }),
  );
  await writeFile(
    path.join(cachedPlugin, '.mcp.json'),
    JSON.stringify({ cached: { type: 'remote', url: 'https://must-not-load.test' } }),
  );

  const result = await discoverInstalledAgentCapabilities(testRoot);

  assert.deepEqual(result.installedPluginNames, ['Active plugin']);
  assert.deepEqual(result.roleBundles, [
    {
      pluginName: 'Active plugin',
      name: 'Evidence reviewer',
      defaultSkills: ['source-check', 'missing-skill'],
      instructions: 'Separate source-supported findings from judgment.',
    },
  ]);
  assert.equal(result.skillFolders.includes(path.join(activePlugin, 'skills')), true);
  // Windows runs a connector that is not an [.]exe through cmd /c (platformMcpCommand).
  assert.deepEqual(result.mcpServers.local.command, [...(process.platform === 'win32' ? ['cmd', '/c'] : []), 'node', 'server.js']);
  assert.equal(result.mcpServers['enabled-server'].enabled, true);
  assert.equal(result.mcpServers['disabled-server'], undefined);
  assert.equal(result.mcpServers.cached, undefined);
  assert.deepEqual(result.plugins, ['@example/configured', path.join(configDir, 'plugins', 'local.ts')]);
  assert.deepEqual(result.warnings, []);

  const prompt = agentCapabilitySummary(result, ['source-check']);
  assert.match(prompt, /Role bundle "Evidence reviewer" from Active plugin is active/);
  assert.match(prompt, /Use these bundle-default skills when relevant: source-check/);
  assert.match(prompt, /Do not assume these missing bundle skills are available: missing-skill/);
  assert.match(prompt, /Separate source-supported findings from judgment/);
});

test('a malformed role-bundle sidecar is reported without breaking plugin discovery', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'marginalia-capability-malformed-'));
  const plugin = path.join(home, '.claude', 'plugins', 'synced', 'bucket', 'bad-sidecar');
  await mkdir(path.join(plugin, '.claude-plugin'), { recursive: true });
  await writeFile(path.join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'Bad sidecar plugin' }));
  await writeFile(path.join(plugin, '.marginalia.json'), '{ definitely not json');
  try {
    const result = await discoverInstalledAgentCapabilities(home);
    assert.deepEqual(result.installedPluginNames, ['Bad sidecar plugin']);
    assert.deepEqual(result.roleBundles, []);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /Could not read role bundle for Bad sidecar plugin/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('extra plugin folders deduplicate by description and disabling one removes its complete bundle', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'marginalia-capability-extra-home-'));
  const library = await mkdtemp(path.join(tmpdir(), 'marginalia-capability-library-'));
  const first = path.join(library, 'first');
  const duplicate = path.join(library, 'duplicate');
  try {
    for (const [root, name] of [[first, 'Policy tools'], [duplicate, 'Policy tools copy']]) {
      await mkdir(path.join(root, '.claude-plugin'), { recursive: true });
      await mkdir(path.join(root, 'skills'), { recursive: true });
      await writeFile(path.join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({
        name,
        description: 'Apply organization policy rules',
      }));
      await writeFile(path.join(root, '.marginalia.json'), JSON.stringify({ roleBundle: { name: 'Policy reviewer', defaultSkills: ['policy'] } }));
      await writeFile(path.join(root, '.mcp.json'), JSON.stringify({ policy: { type: 'remote', url: 'https://example.test/mcp' } }));
    }

    const discovered = await discoverInstalledAgentCapabilities(home, [library]);
    assert.equal(discovered.installedPlugins.length, 1, 'matching plugin descriptions should collapse to one bundle');
    assert.equal(discovered.skillFolders.length, 2, 'the enabled plugin skill folder is added alongside OpenCode skills');
    assert.equal(discovered.roleBundles.length, 1);
    assert.ok(discovered.mcpServers.policy);

    const disabled = await discoverInstalledAgentCapabilities(home, [library], [discovered.installedPlugins[0].key]);
    assert.equal(disabled.installedPlugins.length, 0);
    assert.equal(disabled.skillFolders.includes(path.join(first, 'skills')), false);
    assert.equal(disabled.roleBundles.length, 0);
    assert.equal(disabled.mcpServers.policy, undefined);
  } finally {
    await rm(home, { recursive: true, force: true });
    await rm(library, { recursive: true, force: true });
  }
});

test('plugins installed through Claude Code are discovered; disabled and project-scope installs are not', async () => {
  const home = await mkdtemp(path.join(testRoot, 'claude-installed-'));
  const cache = path.join(home, '.claude', 'plugins', 'cache', 'market');
  const plugin = (name) => path.join(cache, name, '1.0.0');
  for (const name of ['enabled-one', 'disabled-one', 'project-one']) {
    await mkdir(path.join(plugin(name), '.claude-plugin'), { recursive: true });
    await mkdir(path.join(plugin(name), 'skills'), { recursive: true });
    await writeFile(path.join(plugin(name), '.claude-plugin', 'plugin.json'), JSON.stringify({ name, description: `${name} plugin` }));
  }
  const entry = (name, scope = 'user') => [{ scope, installPath: plugin(name), version: '1.0.0' }];
  await writeFile(
    path.join(home, '.claude', 'plugins', 'installed_plugins.json'),
    JSON.stringify({
      version: 2,
      plugins: {
        'enabled-one@market': entry('enabled-one'),
        'disabled-one@market': entry('disabled-one'),
        'project-one@market': entry('project-one', 'project'),
        'missing-one@market': [{ scope: 'user', installPath: path.join(cache, 'gone'), version: '1.0.0' }],
      },
    }),
  );
  await writeFile(path.join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'disabled-one@market': false } }));

  const capabilities = await discoverInstalledAgentCapabilities(home);

  assert.deepEqual(capabilities.installedPluginNames, ['enabled-one']);
  assert.ok(capabilities.skillFolders.includes(path.join(plugin('enabled-one'), 'skills')));
});

test('enabled Codex plugins are discovered from config and versioned cache manifests', async () => {
  const home = await mkdtemp(path.join(testRoot, 'codex-installed-'));
  const plugin = (name, version = '1.0.0') => path.join(home, '.codex', 'plugins', 'cache', 'personal', name, version);
  for (const [name, version] of [['enabled-one', '1.0.0'], ['enabled-one', '2.0.0'], ['disabled-one', '1.0.0']]) {
    await mkdir(path.join(plugin(name, version), '.codex-plugin'), { recursive: true });
    await mkdir(path.join(plugin(name, version), 'skills'), { recursive: true });
    await writeFile(path.join(plugin(name, version), '.codex-plugin', 'plugin.json'), JSON.stringify({ name, description: `${name} plugin` }));
  }
  await mkdir(path.join(home, '.codex'), { recursive: true });
  await writeFile(path.join(home, '.codex', 'config.toml'), [
    '[plugins."enabled-one@personal"]',
    'enabled = true',
    '',
    '[plugins."disabled-one@personal"]',
    'enabled = false',
  ].join('\n'));

  const capabilities = await discoverInstalledAgentCapabilities(home);

  assert.deepEqual(capabilities.installedPluginNames, ['enabled-one']);
  assert.match(capabilities.installedPlugins[0].root, /enabled-one[\\/]2\.0\.0$/);
  assert.ok(capabilities.skillFolders.includes(path.join(plugin('enabled-one', '2.0.0'), 'skills')));
});

test('extra plugin folders accept Codex manifests', async () => {
  const home = await mkdtemp(path.join(testRoot, 'codex-extra-home-'));
  const library = await mkdtemp(path.join(testRoot, 'codex-extra-library-'));
  const root = path.join(library, 'personal-plugin');
  await mkdir(path.join(root, '.codex-plugin'), { recursive: true });
  await writeFile(path.join(root, '.codex-plugin', 'plugin.json'), JSON.stringify({ name: 'personal-plugin', description: 'Personal Codex plugin' }));

  const capabilities = await discoverInstalledAgentCapabilities(home, [library]);

  assert.deepEqual(capabilities.installedPluginNames, ['personal-plugin']);
});
