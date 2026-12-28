import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { realpathSync as jsRealpathSync } from 'node:fs';
// The product resolves links with fs/promises realpath, the native one, which also expands Windows 8.3 names.
const realpathSync = jsRealpathSync.native;
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Isolate from the developer's real ~/.claude, ~/.codex and ~/.agents skill folders.
const home = realpathSync(await mkdtemp(path.join(tmpdir(), 'marginalia-skill-access-home-')));
process.env.HOME = home;
process.env.USERPROFILE = home; // os.homedir() on Windows

const bundles = {
  skills: path.resolve('.skillAccess.skillRegistry.test.cjs'),
  capabilities: path.resolve('.skillAccess.agentCapabilityRegistry.test.cjs'),
  bridge: path.resolve('.skillAccess.openCodeBridge.test.cjs'),
};
for (const [entry, outfile] of [
  ['src/services/skillRegistry.ts', bundles.skills],
  ['src/services/agentCapabilityRegistry.ts', bundles.capabilities],
  ['src/agent/openCodeBridge.ts', bundles.bridge],
]) {
  await esbuild.build({ entryPoints: [path.resolve(entry)], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile });
}

const require = createRequire(import.meta.url);
const { discoverSkills, resolveSkillAccess, skillSourcesFor, marginaliaBundledPluginRoots } = require(bundles.skills);
const { discoverInstalledAgentCapabilities } = require(bundles.capabilities);
const { buildOpenCodeConfig } = require(bundles.bridge);

test.after(async () => {
  for (const bundle of Object.values(bundles)) await rm(bundle, { force: true });
  await rm(home, { recursive: true, force: true });
});

test('the Marginalia bundle supplies KW without host skill or plugin installs', async (t) => {
  const pluginDir = path.resolve('.');
  const bundledRoots = marginaliaBundledPluginRoots(pluginDir);
  if (bundledRoots.length === 0) return t.skip('this checkout has no bundled suite');
  const capabilities = await discoverInstalledAgentCapabilities(home, [], [], bundledRoots);
  const sources = skillSourcesFor(pluginDir, capabilities, []);
  const access = await resolveSkillAccess(sources);
  const names = new Set(access.skills.map((skill) => skill.name));
  assert.ok(bundledRoots.length >= 9, 'core suite plugins are present');
  assert.ok(names.has('kw'));
  assert.ok(names.has('so-what-coach'));
  assert.ok(names.has('year-notes'));
  assert.equal(names.has('so-what-trainer'), false);
  assert.ok(access.skills.every((skill) => skill.path.startsWith(path.join(pluginDir, 'knowledge-work-suite') + path.sep) || skill.path.startsWith(path.join(pluginDir, 'skills') + path.sep)));
});

async function addSkill(root, folder, frontmatter) {
  const dir = path.join(root, folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), `---\n${frontmatter}\n---\n\nInstructions.\n`, 'utf8');
  return dir;
}

async function addPlugin(root, manifest, skills = []) {
  await mkdir(path.join(root, '.claude-plugin'), { recursive: true });
  await writeFile(path.join(root, '.claude-plugin', 'plugin.json'), JSON.stringify(manifest));
  for (const [folder, frontmatter] of skills) await addSkill(path.join(root, 'skills'), folder, frontmatter);
}

test('same-named skills collapse to one and the newer dated copy wins its slot', async () => {
  const older = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-older-'));
  const newer = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-newer-'));
  try {
    await addSkill(older, 'investigate', 'name: investigate\ndescription: Old wording\nmetadata:\n  version: 1.2.0\n  updated: 2026-09-01');
    await addSkill(newer, 'investigate', 'name: investigate\ndescription: New wording\nmetadata:\n  version: 1.5.1\n  updated: 2026-10-04');
    const skills = (await discoverSkills([older, newer])).filter((skill) => skill.name === 'investigate');
    assert.equal(skills.length, 1);
    assert.equal(skills[0].description, 'New wording');
    assert.equal(skills[0].updated, '2026-10-04');
  } finally {
    await rm(older, { recursive: true, force: true });
    await rm(newer, { recursive: true, force: true });
  }
});

test('legacy Pro placeholders are not offered as callable skills', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-free-skills-'));
  try {
    const paid = await addSkill(root, 'paid', 'name: paid\ndescription: A Pro method');
    await writeFile(path.join(paid, 'SKILL.md'), '---\nname: paid\ndescription: A Pro method\n---\n<!-- marginalia-pro-stub -->\n');
    await addSkill(root, 'free', 'name: free\ndescription: A usable method');
    assert.deepEqual((await discoverSkills([root])).map((skill) => skill.name), ['free']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('version breaks the tie without dates, and folder priority decides when neither is known', async () => {
  const first = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-first-'));
  const second = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-second-'));
  try {
    await addSkill(first, 'a', 'name: versioned\ndescription: one\nmetadata:\n  version: 1.2.0');
    await addSkill(second, 'a', 'name: versioned\ndescription: two\nmetadata:\n  version: 1.10.0');
    await addSkill(first, 'b', 'name: undated\ndescription: first copy');
    await addSkill(second, 'b', 'name: undated\ndescription: second copy');
    const skills = await discoverSkills([first, second]);
    assert.equal(skills.find((skill) => skill.name === 'versioned').description, 'two', '1.10.0 is newer than 1.2.0');
    assert.equal(skills.find((skill) => skill.name === 'undated').description, 'first copy');
  } finally {
    await rm(first, { recursive: true, force: true });
    await rm(second, { recursive: true, force: true });
  }
});

test('turning off any copy of a skill turns off the whole group', async () => {
  const first = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-ignore-'));
  const second = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-ignore-2-'));
  try {
    await addSkill(first, 'x', 'name: shared\ndescription: first');
    await addSkill(second, 'x', 'name: shared\ndescription: second');
    const [shown] = (await discoverSkills([first, second])).filter((skill) => skill.name === 'shared');
    const after = (await discoverSkills([first, second], [shown.key])).filter((skill) => skill.name === 'shared');
    assert.equal(after.length, 0, 'an older duplicate must not resurface once the shown copy is off');
  } finally {
    await rm(first, { recursive: true, force: true });
    await rm(second, { recursive: true, force: true });
  }
});

test('plugins with one name collapse to the newest version, and turned-off plugins are reported with their skills', async () => {
  const library = await mkdtemp(path.join(tmpdir(), 'marginalia-plugin-library-'));
  try {
    await addPlugin(path.join(library, 'old-suite'), { name: 'analytic-rigor', version: '1.2.0', description: 'Old description' });
    await addPlugin(path.join(library, 'new-suite'), { name: 'analytic-rigor', version: '1.5.1', description: 'New description' });
    await addPlugin(path.join(library, 'other'), { name: 'other', version: '1.0.0', description: 'Other tools' }, [['other-skill', 'name: other-skill\ndescription: Other']]);
    const found = await discoverInstalledAgentCapabilities(home, [library]);
    const rigor = found.installedPlugins.filter((plugin) => plugin.name === 'analytic-rigor');
    assert.equal(rigor.length, 1);
    assert.equal(rigor[0].description, 'New description');

    const other = found.installedPlugins.find((plugin) => plugin.name === 'other');
    const off = await discoverInstalledAgentCapabilities(home, [library], [other.key]);
    assert.equal(off.installedPlugins.some((plugin) => plugin.name === 'other'), false);
    assert.deepEqual(off.disabledPlugins.map((plugin) => plugin.name), ['other']);
    assert.equal(off.disabledPlugins[0].skillFolder, path.join(library, 'other', 'skills'));
  } finally {
    await rm(library, { recursive: true, force: true });
  }
});

test('a turned-off plugin is off in the bundled suite too, and every off skill is blocked for OpenCode', async () => {
  const pluginDir = await mkdtemp(path.join(tmpdir(), 'marginalia-bundled-'));
  const realSkills = await mkdtemp(path.join(tmpdir(), 'marginalia-real-skills-'));
  try {
    const suite = path.join(pluginDir, 'knowledge-work-suite');
    await mkdir(suite, { recursive: true });
    await writeFile(path.join(suite, 'registry.json'), JSON.stringify({ plugins: [{ id: 'analytic-rigor', path: 'analytic-rigor' }, { id: 'translation', path: 'translation' }] }));
    const rigorSkill = await addSkill(path.join(suite, 'analytic-rigor', 'skills'), 'investigate', 'name: investigate\ndescription: Investigate');
    await addSkill(path.join(suite, 'translation', 'skills'), 'transliterate', 'name: transliterate\ndescription: Transliterate');

    // A raw skill reached through a symlink, turned off directly.
    const target = await addSkill(realSkills, 'nobs-writing', 'name: nobs-writing\ndescription: Plain writing');
    await mkdir(path.join(home, '.claude', 'skills'), { recursive: true });
    await symlink(target, path.join(home, '.claude', 'skills', 'nobs-writing'));

    const sources = skillSourcesFor(pluginDir, { skillFolders: [], disabledPlugins: [{ name: 'analytic-rigor' }] }, []);
    const all = await discoverSkills(sources.enabledFolders);
    const nobs = all.find((skill) => skill.name === 'nobs-writing');
    const access = await resolveSkillAccess(sources, [nobs.key]);

    assert.deepEqual(access.skills.map((skill) => skill.name), ['transliterate']);
    assert.deepEqual(access.allowedSkillNames, ['transliterate']);
    assert.ok(access.blockedSkillDirs.includes(rigorSkill), 'bundled copy of the turned-off plugin is blocked');
    assert.ok(access.blockedSkillDirs.includes(path.join(home, '.claude', 'skills', 'nobs-writing')), 'link path is blocked');
    assert.ok(access.blockedSkillDirs.includes(realpathSync(target)), 'symlink target is blocked too');
  } finally {
    await rm(pluginDir, { recursive: true, force: true });
    await rm(realSkills, { recursive: true, force: true });
    await rm(path.join(home, '.claude'), { recursive: true, force: true });
  }
});

test('a turned-off plugin skill stays off when another folder links to it', async () => {
  const pluginRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-linked-plugin-'));
  const linkFolder = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-links-'));
  try {
    const skillDir = await addSkill(path.join(pluginRoot, 'skills'), 'transliterate', 'name: transliterate\ndescription: Transliterate');
    await symlink(skillDir, path.join(linkFolder, 'transliterate'));
    await addSkill(linkFolder, 'kept', 'name: kept\ndescription: Unrelated skill');

    const sources = skillSourcesFor(pluginRoot, {
      skillFolders: [linkFolder],
      disabledPlugins: [{ name: 'translation', skillFolder: path.join(pluginRoot, 'skills') }],
    }, []);
    const access = await resolveSkillAccess(sources);
    assert.deepEqual(access.skills.map((skill) => skill.name), ['kept']);
    assert.ok(access.blockedSkillDirs.includes(path.join(linkFolder, 'transliterate')));
    assert.ok(access.blockedSkillDirs.includes(realpathSync(skillDir)));
  } finally {
    await rm(pluginRoot, { recursive: true, force: true });
    await rm(linkFolder, { recursive: true, force: true });
  }
});

test('a bundled suite skill outranks a newer-dated local copy, which is blocked; a link to the bundled copy is not', async () => {
  const pluginDir = await mkdtemp(path.join(tmpdir(), 'marginalia-bundled-wins-'));
  const linkFolder = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-links-'));
  try {
    const suite = path.join(pluginDir, 'knowledge-work-suite');
    await mkdir(suite, { recursive: true });
    await writeFile(path.join(suite, 'registry.json'), JSON.stringify({ plugins: [{ id: 'analytic-rigor', path: 'analytic-rigor' }] }));
    const bundledSkill = await addSkill(path.join(suite, 'analytic-rigor', 'skills'), 'investigate', 'name: investigate\ndescription: Bundled wording\nmetadata:\n  updated: 2026-10-01');
    const localSkill = await addSkill(path.join(home, '.claude', 'skills'), 'investigate', 'name: investigate\ndescription: Local wording\nmetadata:\n  updated: 2026-10-30');
    await symlink(bundledSkill, path.join(linkFolder, 'investigate'));

    const sources = skillSourcesFor(pluginDir, { skillFolders: [linkFolder], disabledPlugins: [] }, []);
    const access = await resolveSkillAccess(sources);
    const investigate = access.skills.filter((skill) => skill.name === 'investigate');
    assert.equal(investigate.length, 1);
    assert.equal(investigate[0].description, 'Bundled wording');
    assert.ok(access.blockedSkillDirs.includes(localSkill), 'outranked local copy is blocked');
    assert.equal(access.blockedSkillDirs.includes(path.join(linkFolder, 'investigate')), false, 'a link to the bundled copy stays readable');
    assert.equal(access.blockedSkillDirs.includes(realpathSync(bundledSkill)), false);
  } finally {
    await rm(pluginDir, { recursive: true, force: true });
    await rm(linkFolder, { recursive: true, force: true });
    await rm(path.join(home, '.claude'), { recursive: true, force: true });
  }
});

test('a bundled plugin outranks a newer installed plugin of the same name', async () => {
  const bundledRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-bundled-plugin-'));
  const library = await mkdtemp(path.join(tmpdir(), 'marginalia-plugin-library-'));
  try {
    await addPlugin(path.join(bundledRoot, 'analytic-rigor'), { name: 'analytic-rigor', version: '1.9.3', description: 'Bundled' });
    await addPlugin(path.join(library, 'analytic-rigor'), { name: 'analytic-rigor', version: '2.0.0', description: 'Installed' });
    const found = await discoverInstalledAgentCapabilities(home, [library], [], [path.join(bundledRoot, 'analytic-rigor')]);
    const rigor = found.installedPlugins.filter((plugin) => plugin.name === 'analytic-rigor');
    assert.equal(rigor.length, 1);
    assert.equal(rigor[0].root, path.join(bundledRoot, 'analytic-rigor'));
  } finally {
    await rm(bundledRoot, { recursive: true, force: true });
    await rm(library, { recursive: true, force: true });
  }
});

test('OpenCode gets a skill allowlist and read denials for off skills; format denials stay last', () => {
  const provider = { id: 'p', displayName: 'P', baseUrl: 'https://example.invalid', apiKey: 'x', models: ['m'] };
  for (const profile of ['readOnly', 'vaultEdit', 'fullComputer']) {
    const { configJson } = buildOpenCodeConfig(provider, 'm', profile, undefined, home, false, undefined, {}, [], [], {
      allowedSkillNames: ['transliterate'],
      blockedSkillDirs: ['/skills/investigate/'],
    });
    const { permission } = JSON.parse(configJson);
    const skillRules = Object.entries(permission.skill);
    assert.deepEqual(skillRules[0], ['*', 'deny'], `${profile}: everything not on is denied first`);
    assert.equal(permission.skill.transliterate, 'allow');
    assert.deepEqual(skillRules.at(-1), ['*:pdf', 'deny'], 'last rule wins, so format denials come after the allows');
    assert.deepEqual(permission.read, { '*': 'allow', '/skills/investigate/*': 'deny' });
  }

  const { configJson } = buildOpenCodeConfig(provider, 'm', 'vaultEdit', undefined, home, false);
  const { permission } = JSON.parse(configJson);
  assert.equal(permission.skill['*'], 'allow', 'callers without a skill decision keep the previous behavior');
  assert.equal(permission.read, 'allow');
});
