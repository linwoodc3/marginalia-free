import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { FREE_SOURCE, PAID_SKIP } from './helpers/edition.mjs';

// Isolate from the developer's real ~/.claude, ~/.codex and ~/.agents folders.
const home = realpathSync(await mkdtemp(path.join(tmpdir(), 'marginalia-catalog-home-')));
process.env.HOME = home;

const bundle = path.join(tmpdir(), `marginalia-capability-catalog-${process.pid}.cjs`);
const obsidianStub = {
  name: 'obsidian-stub',
  setup(build) {
    build.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = { requestUrl: async () => ({}), Notice: class {} };', loader: 'js' }));
  },
};
await esbuild.build({
  stdin: {
    contents: [
      "export * from './src/services/capabilityCatalog';",
      // Connection tiles are part of Pro connections: the Free source has none.
      ...(FREE_SOURCE ? [] : ["export * from './src/ui/connectionTiles';"]),
      "export { loadCatalogInputs } from './src/services/catalogLoader';",
      "export { discoverAllAgentCapabilities, discoverAgentCapabilitiesForSettings, setBuiltInPluginFolders } from './src/services/connectors';",
    ].join('\n'),
    resolveDir: path.resolve('.'),
    loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent',
  external: ['electron'], plugins: [obsidianStub],
});
const m = createRequire(import.meta.url)(bundle);
test.after(async () => { await rm(bundle, { force: true }); await rm(home, { recursive: true, force: true }); });

async function skillDir(root, name, description, body = '', files = {}) {
  const dir = path.join(root, name);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`);
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), text);
  }
  return dir;
}

async function pluginDir(root, name, skills, mcp) {
  const dir = path.join(root, name);
  await mkdir(path.join(dir, '.claude-plugin'), { recursive: true });
  await writeFile(path.join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ name, description: `${name} plugin` }));
  for (const skill of skills) await skillDir(path.join(dir, 'skills'), skill, `${skill} does a task`);
  if (mcp) await writeFile(path.join(dir, '.mcp.json'), JSON.stringify({ mcpServers: mcp }));
  return dir;
}

const settingsFor = (over = {}) => ({
  agentPluginFolders: [], skillFolders: [], connectors: [], ignoredAgentPluginKeys: [], ignoredSkillKeys: [], disabledConnectorNames: [], ...over,
});

test('turning every plugin, skill and connector off keeps them all listed, so they can be turned back on', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-catalog-'));
  const builtIn = path.join(root, 'Marginalia', 'Plugins');
  await pluginDir(builtIn, 'alpha', ['alpha-one', 'alpha-two'], { tracker: { type: 'http', url: 'https://tracker.example.org/mcp' } });
  await pluginDir(builtIn, 'beta', ['beta-one']);
  m.setBuiltInPluginFolders([builtIn]);

  const settings = settingsFor();
  const first = await m.loadCatalogInputs(settings, path.join(root, 'no-plugin-dir'));
  const everything = m.buildCatalog(first, settings);
  const pluginKeys = everything.plugins.filter((p) => p.key).map((p) => p.key);
  assert.deepEqual(everything.plugins.map((p) => p.name), ['alpha', 'beta']);

  m.setPluginsOn(settings, pluginKeys, false);
  m.setSkillsOn(settings, everything.plugins.flatMap((p) => p.skills.map((s) => s.skill.key)), false);
  m.setConnectorsOn(settings, everything.connectors.map((c) => c.name), false);

  // What a new conversation gets: nothing from these plugins.
  const live = await m.discoverAgentCapabilitiesForSettings(settings);
  assert.deepEqual(live.installedPlugins.map((p) => p.name), []);

  // What the panel and Settings list after Settings closes and reopens: everything, marked off.
  const reopened = m.buildCatalog(await m.loadCatalogInputs(settings, path.join(root, 'no-plugin-dir')), settings);
  assert.deepEqual(reopened.plugins.map((p) => [p.name, p.on]), [['alpha', false], ['beta', false]]);
  assert.equal(reopened.plugins.flatMap((p) => p.skills).length, 3);
  assert.ok(reopened.plugins.flatMap((p) => p.skills).every((s) => !s.on && !s.ownOn));
  assert.deepEqual(reopened.connectors.map((c) => [c.name, c.on]), [['tracker', false]]);

  m.setPluginsOn(settings, pluginKeys, true);
  m.setSkillsOn(settings, reopened.plugins.flatMap((p) => p.skills.map((s) => s.skill.key)), true);
  m.setConnectorsOn(settings, ['tracker'], true);
  const back = m.buildCatalog(await m.loadCatalogInputs(settings, path.join(root, 'no-plugin-dir')), settings);
  assert.ok(back.plugins.every((p) => p.on));
  assert.ok(back.plugins.flatMap((p) => p.skills).every((s) => s.on));
  assert.equal((await m.discoverAgentCapabilitiesForSettings(settings)).installedPlugins.length, 2);
  m.setBuiltInPluginFolders([]);
  await rm(root, { recursive: true, force: true });
});

test('a plugin that is off turns its skills and connectors off but keeps their own switches', () => {
  const skill = (name, dir) => ({ name, description: `${name} task`, path: path.join(dir, name, 'SKILL.md'), sourceFolder: dir, body: '', key: `k:${name}` });
  const inputs = {
    plugins: [{ key: 'p:alpha', name: 'alpha', description: 'Alpha', root: '/x/alpha', skillFolder: '/x/alpha/skills' }],
    skills: [skill('one', '/x/alpha/skills'), skill('own', '/y/skills')],
    connectors: { tracker: { type: 'http', url: 'https://t.example.org' }, mine: { type: 'local', command: ['x'] } },
    connectorSources: { tracker: 'alpha', mine: 'marginalia_settings' },
    reach: new Map(),
  };
  const catalog = m.buildCatalog(inputs, { ignoredAgentPluginKeys: ['p:alpha'], ignoredSkillKeys: [], disabledConnectorNames: [] });
  const alpha = catalog.plugins.find((p) => p.name === 'alpha');
  assert.equal(alpha.on, false);
  assert.deepEqual(alpha.skills.map((s) => [s.skill.name, s.ownOn, s.on]), [['one', true, false]]);
  assert.equal(catalog.plugins.at(-1).name, m.OTHER_SKILLS);
  assert.equal(catalog.plugins.at(-1).skills[0].on, true);
  assert.deepEqual(catalog.connectors.map((c) => [c.name, c.ownOn, c.on, c.plugin?.name]), [['mine', true, true, undefined], ['tracker', true, false, 'alpha']]);
});

test('switches add and remove ids once, whatever was there before', () => {
  const settings = { ignoredAgentPluginKeys: ['a'], ignoredSkillKeys: [], disabledConnectorNames: ['x'] };
  m.setPluginsOn(settings, ['a', 'b'], false);
  assert.deepEqual(settings.ignoredAgentPluginKeys.sort(), ['a', 'b']);
  m.setPluginsOn(settings, ['a'], true);
  assert.deepEqual(settings.ignoredAgentPluginKeys, ['b']);
  m.setConnectorsOn(settings, ['x', 'x'], true);
  assert.deepEqual(settings.disabledConnectorNames, []);
});

test('a skill whose scripts call a web API reaches outside; one that only mentions a link does not', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-reach-'));
  const crs = await skillDir(root, 'crs-report-search', 'Find Congressional Research Service reports.', 'Use WebSearch to find candidates.', {
    'scripts/search.py': 'import urllib.request\nBASE = "https://api.congress.gov/v3/crsreport"\nurllib.request.urlopen(BASE)\n',
  });
  const prose = await skillDir(root, 'style-guide', 'House writing style.', 'See https://www.plainlanguage.gov for background.');
  const mail = await skillDir(root, 'inbox-digest', 'Summarize recent mail.', 'Call mcp__gmail__search_threads for the last day.');
  const local = await skillDir(root, 'local-only', 'Counts words.', 'Open http://127.0.0.1:8080 to view.', { 'scripts/count.py': 'print(len(open(0).read().split()))\n' });
  const info = (dir, name, description, body) => ({ name, description, path: path.join(dir, 'SKILL.md'), sourceFolder: root, body, key: name });

  const reach = await m.detectSkillReach(info(crs, 'crs-report-search', 'Find Congressional Research Service reports.', 'Use WebSearch to find candidates.'));
  assert.deepEqual(reach.hosts, ['api.congress.gov']);
  assert.deepEqual(reach.via, ['network calls', 'web search']);
  assert.equal(reach.connection, false, 'a report-finding workflow is not itself an API connection');
  assert.equal(m.describeReach(reach), 'Reaches api.congress.gov through network calls, web search');

  assert.equal(await m.detectSkillReach(info(prose, 'style-guide', 'House writing style.', 'See https://www.plainlanguage.gov for background.')), null);
  assert.equal(await m.detectSkillReach(info(local, 'local-only', 'Counts words.', 'Open http://127.0.0.1:8080 to view.')), null);
  assert.equal(await m.detectSkillReach(info(prose, 'collect-reviews', 'If email access exists, gather threads.', '')), null, 'a description that mentions email is not enough');
  assert.deepEqual((await m.detectSkillReach(info(prose, 'gmail-triage', 'Sort mail.', ''))).via, ['a connector to another app']);
  assert.deepEqual((await m.detectSkillReach(info(mail, 'inbox-digest', 'Summarize recent mail.', 'Call mcp__gmail__search_threads for the last day.'))).via, ['the gmail connector']);
  assert.equal((await m.detectSkillReach(info(mail, 'inbox-digest', 'Summarize recent mail.', 'Call mcp__gmail__search_threads for the last day.'))).connection, false);
  const api = await m.detectSkillReach(info(mail, 'gmail-connector', 'Interface to the Gmail API.', 'Call mcp__gmail__search_threads.'));
  assert.equal(api.connection, true);
  const declared = await m.detectSkillReach(info(mail, 'company-search', 'Search company records.', '---\nmetadata:\n  connection: true\n---\nUse the company API.'));
  assert.equal(declared.connection, true, 'an author can identify a dedicated API interface');
  const excluded = await m.detectSkillReach(info(mail, 'github-client', 'GitHub client.', '---\nmetadata:\n  connection: false\n---\nCall mcp__github__search.'));
  assert.equal(excluded.connection, false, 'an author can exclude an incidental integration');
  const catalog = m.buildCatalog({
    plugins: [],
    skills: [info(crs, 'crs-report-search', 'Find Congressional Research Service reports.', ''), info(mail, 'gmail-connector', 'Interface to the Gmail API.', '')],
    connectors: {}, connectorSources: {},
    reach: new Map([[path.join(crs, 'SKILL.md'), reach], [path.join(mail, 'SKILL.md'), api]]),
  }, settingsFor());
  assert.deepEqual(catalog.reachingSkills.map((s) => s.skill.name), ['crs-report-search', 'gmail-connector']);
  assert.deepEqual(catalog.connectionSkills.map((s) => s.skill.name), ['gmail-connector']);
  await rm(root, { recursive: true, force: true });
});

test('connections get a bundled logo, the person’s own logo, or a default tile for their kind', { skip: PAID_SKIP }, () => {
  assert.equal(m.brandFor('github').slug, 'github');
  assert.equal(m.brandFor('team-drive', 'https://drive.google.com/x')?.slug, undefined, 'a bare word like drive is not a brand');
  assert.equal(m.brandFor('google-calendar').slug, 'googlecalendar');
  assert.equal(m.brandFor('dropbox').slug, 'dropbox', 'dropbox is not mistaken for box');
  assert.equal(m.brandFor('outlook'), undefined, 'Microsoft marks are not bundled');

  const files = ['outlook.svg', 'google.svg', 'google-drive.svg'];
  assert.equal(m.userLogoFor(files, 'ms-outlook'), 'outlook.svg');
  assert.equal(m.userLogoFor(files, 'mail', 'https://outlook.office.com/mcp'), 'outlook.svg');
  assert.equal(m.userLogoFor(files, 'google-drive'), 'google-drive.svg', 'the longest matching name wins');
  assert.equal(m.userLogoFor(files, 'postgres'), undefined);

  assert.equal(m.tileKindFor('outlook'), 'mail');
  assert.equal(m.tileKindFor('cua_repl'), 'terminal');
  assert.equal(m.tileKindFor('postgres-warehouse'), 'database');
  assert.equal(m.tileKindFor('acme-crm'), 'monogram');
  assert.equal(m.monogramFor('acme-crm'), 'AC');
  assert.equal(m.monogramFor('zephyr'), 'ZE');

  const a = m.connectionTileSvg('acme-crm');
  const b = m.connectionTileSvg('acme-crm');
  assert.notEqual(a.match(/id="([^"]+)g"/)[1], b.match(/id="([^"]+)g"/)[1], 'two tiles on one page never share gradient ids');
  assert.equal(a.replace(/mtile\d+/g, ''), b.replace(/mtile\d+/g, ''), 'the same name always draws the same tile');
  assert.match(m.brandChipSvg(m.brandFor('github')), /--brand-dark:#f2f2f2/, 'a near-black mark turns light on the dark theme');
  assert.match(m.brandChipSvg(m.brandFor('gmail')), /--brand-dark:#EA4335/);
});
