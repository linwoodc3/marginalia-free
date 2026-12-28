import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// No ripgrep anywhere: Marginalia's own find/search/skill tools replace OpenCode's ripgrep-based grep, glob and skill.
const libPath = path.resolve('.noRipgrep.test.cjs');
const serverPath = path.resolve('.noRipgrepServer.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/agent/nativeSearch'; export { buildOpenCodeConfig, RIPGREP_TOOLS_OFF } from './src/agent/openCodeBridge'; export { agentToolPermissions } from './src/agent/team';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: libPath, external: ['obsidian'],
});
await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, outfile: serverPath,
});
const require = createRequire(import.meta.url);
const m = require(libPath);
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-norg-'));
test.after(async () => { await rm(libPath, { force: true }); await rm(serverPath, { force: true }); await rm(root, { recursive: true, force: true }); });

const vault = path.join(root, 'vault');
const outside = path.join(root, 'outside');
const skillsDir = path.join(root, 'skills');
await mkdir(path.join(vault, 'notes', 'deep'), { recursive: true });
await mkdir(path.join(vault, 'node_modules', 'pkg'), { recursive: true });
await mkdir(path.join(vault, '.git'), { recursive: true });
await mkdir(path.join(vault, '.hidden'), { recursive: true });
await mkdir(path.join(vault, 'offskill'), { recursive: true });
await mkdir(outside, { recursive: true });
await mkdir(path.join(skillsDir, 'brief', 'references'), { recursive: true });
await writeFile(path.join(vault, 'notes', 'a.md'), 'Budget review\nneedle one\nNEEDLE two\n');
await writeFile(path.join(vault, 'notes', 'deep', 'b.md'), 'deep needle (x)\n');
await writeFile(path.join(vault, 'notes', 'c.txt'), 'needle in text\n');
await writeFile(path.join(vault, 'node_modules', 'pkg', 'index.md'), 'needle hidden in deps\n');
await writeFile(path.join(vault, '.git', 'HEAD.md'), 'needle in git\n');
await writeFile(path.join(vault, '.hidden', 'h.md'), 'needle hidden\n');
await writeFile(path.join(vault, 'offskill', 'SKILL.md'), 'needle in an off skill\n');
await writeFile(path.join(vault, 'notes', 'bin.dat'), Buffer.from([0x6e, 0x65, 0x65, 0x64, 0x6c, 0x65, 0, 1, 2]));
await writeFile(path.join(outside, 'secret.md'), 'needle outside\n');
await writeFile(path.join(skillsDir, 'brief', 'SKILL.md'), '---\nname: brief\n---\nWrite a one-page brief.');
await writeFile(path.join(skillsDir, 'brief', 'references', 'style.md'), 'style');
await utimes(path.join(vault, 'notes', 'c.txt'), new Date(), new Date(Date.now() + 60_000));
let linked = true;
try { await symlink(outside, path.join(vault, 'link-out'), 'junction'); } catch { linked = false; }

test('globs match like ripgrep: names at any depth, ** paths, braces and sets', () => {
  const t = (glob, p) => m.globMatches(m.globToRegExp(glob, true), p);
  assert.ok(t('*.md', 'notes/deep/b.md'));
  assert.ok(t('**/*.md', 'a.md'));
  assert.ok(t('notes/**/*.md', 'notes/deep/b.md'));
  assert.ok(!t('notes/*.md', 'notes/deep/b.md'));
  assert.ok(t('*.{md,txt}', 'notes/c.txt'));
  assert.ok(t('report-[0-9].csv', 'x/report-7.csv'));
  assert.ok(t('notes\\*.md', 'notes/a.md'), 'Windows separators in patterns');
  assert.ok(!t('*.md', 'notes/a.mdx'));
});

test('find_files skips noise, hidden and off-limits folders, never follows links, newest first', async () => {
  const r = await m.findFiles(vault, '**/*', { blockedDirs: [path.join(vault, 'offskill')] });
  assert.deepEqual(r.files, ['notes/c.txt', ...r.files.slice(1)]);
  assert.deepEqual([...r.files].sort(), ['notes/a.md', 'notes/bin.dat', 'notes/c.txt', 'notes/deep/b.md']);
  assert.ok(!r.files.some((f) => f.startsWith('link-out')), 'links are not followed');
  const limited = await m.findFiles(vault, '*.md', { limit: 1 });
  assert.equal(limited.files.length, 1);
  assert.equal(limited.truncated, true);
  assert.deepEqual((await m.findFiles(vault, '.hidden/*.md')).files, ['.hidden/h.md'], 'asking for a dot folder includes it');
});

test('search_text: regular expressions, plain text, include, case, binary files and single files', async () => {
  const regex = await m.searchText(vault, 'needle (one|two)', { caseSensitive: false, blockedDirs: [path.join(vault, 'offskill')] });
  assert.deepEqual(regex.matches.map((x) => [x.file, x.line]), [['notes/a.md', 2], ['notes/a.md', 3]]);
  const cased = await m.searchText(vault, 'needle', { include: '*.md', blockedDirs: [path.join(vault, 'offskill')] });
  assert.deepEqual(cased.matches.map((x) => x.file).sort(), ['notes/a.md', 'notes/deep/b.md']);
  const invalid = await m.searchText(vault, 'needle (x', {});
  assert.equal(invalid.literalFallback, true);
  assert.deepEqual(invalid.matches.map((x) => x.file), ['notes/deep/b.md']);
  const literal = await m.searchText(vault, '(x)', { literal: true });
  assert.equal(literal.matches.length, 1);
  assert.ok(!(await m.searchText(vault, 'needle', {})).matches.some((x) => x.file.endsWith('.dat')), 'binary files are skipped');
  const one = await m.searchText(path.join(vault, 'notes', 'a.md'), 'Budget', {});
  assert.deepEqual(one.matches, [{ file: 'a.md', line: 1, text: 'Budget review' }]);
  const capped = await m.searchText(vault, 'needle', { limit: 1 });
  assert.equal(capped.truncated, true);
  assert.deepEqual((await m.searchText(vault, 'nothing-matches-this', {})).matches, []);
});

test('load_skill returns the instructions and its other files; unknown names suggest close ones', async () => {
  const skills = [{ name: 'writing:brief', description: 'One-page brief', location: path.join(skillsDir, 'brief', 'SKILL.md') }];
  const s = await m.loadSkill(skills, 'brief');
  assert.match(s.content, /one-page brief/);
  assert.deepEqual(s.files, ['references/style.md']);
  await assert.rejects(m.loadSkill(skills, 'brie'), /Did you mean: writing:brief/);
});

test('the engine’s ripgrep tools are always off, with Marginalia’s replacements allowed', () => {
  const provider = { id: 'p', displayName: 'P', baseUrl: 'https://models.example.com/v1', apiKey: 'k', models: ['m'] };
  for (const profile of ['readOnly', 'askFirst', 'vault', 'fullComputer']) {
    const { configJson, instructionsDir } = m.buildOpenCodeConfig(provider, 'm', profile, undefined, vault, true, '/plugin/marginalia-analysis-mcp.cjs', {}, [], [], { allowedSkillNames: ['brief'], blockedSkillDirs: ['/off'], skills: [{ name: 'brief', description: 'd', location: '/s/brief/SKILL.md' }] });
    const config = JSON.parse(configJson);
    assert.deepEqual(config.tools, { grep: false, glob: false, skill: false }, profile);
    assert.equal(config.permission.grep, 'deny', profile);
    assert.equal(config.permission.glob, 'deny', profile);
    for (const tool of ['marginalia_find_files', 'marginalia_search_text', 'marginalia_load_skill', 'marginalia_list_folder']) assert.equal(config.permission[tool], 'allow', `${profile} ${tool}`);
    const skillsFile = config.mcp.marginalia.environment.MARGINALIA_SKILLS_FILE;
    assert.ok(skillsFile && skillsFile.startsWith(instructionsDir), profile);
  }
});

test('a model on this computer gets the file and document tools only, and no imported servers', () => {
  const provider = { id: 'p', displayName: 'P', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: 'k', models: ['m'] };
  const imported = { github: { type: 'remote', url: 'https://example.com/mcp' } };
  const { configJson } = m.buildOpenCodeConfig(provider, 'm', 'readOnly', undefined, vault, true, '/plugin/marginalia-analysis-mcp.cjs', imported);
  const config = JSON.parse(configJson);
  assert.equal(config.tools.grep, false);
  assert.equal(config.tools.task, false);
  assert.equal(config.tools.todowrite, false);
  for (const tool of ['make_report', 'make_movie', 'run_python', 'forum_post']) assert.equal(config.tools[`marginalia_${tool}`], false, tool);
  for (const tool of ['find_files', 'list_folder', 'search_text', 'read_file', 'doc_tool', 'make_document', 'web_fetch']) assert.equal(config.tools[`marginalia_${tool}`], undefined, `${tool} stays available`);
  assert.equal(config.mcp.github, undefined);
  assert.ok(config.mcp.marginalia);
  assert.equal(config.provider.p.options.timeout, 1_800_000);
  const remote = JSON.parse(m.buildOpenCodeConfig({ ...provider, baseUrl: 'https://models.example.com/v1' }, 'm', 'readOnly', undefined, vault, true, '/plugin/marginalia-analysis-mcp.cjs', imported).configJson);
  assert.ok(remote.mcp.github);
  assert.equal(remote.provider.p.options.timeout, undefined);
});

test('helper agents that pick grep, glob or skill get the replacements', () => {
  const p = m.agentToolPermissions({ tools: ['read', 'grep', 'glob', 'skill'], purpose: 'worker' }, { read: 'allow', grep: 'deny', glob: 'deny', marginalia_search_text: 'allow', marginalia_find_files: 'allow', marginalia_load_skill: 'allow' });
  assert.equal(p.marginalia_search_text, 'allow');
  assert.equal(p.marginalia_find_files, 'allow');
  assert.equal(p.marginalia_load_skill, 'allow');
  assert.equal(p.grep, 'deny');
});

test('the tool server offers find, search and skills, and keeps searches inside the vault', async () => {
  const skillsFile = path.join(root, 'skills.json');
  await writeFile(skillsFile, JSON.stringify({ skills: [{ name: 'brief', description: 'One-page brief', location: path.join(skillsDir, 'brief', 'SKILL.md') }], blockedDirs: [path.join(vault, 'offskill')] }));
  const child = spawn(process.execPath, [serverPath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0', MARGINALIA_SKILLS_FILE: skillsFile }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  const waiting = new Map();
  child.stdout.on('data', (c) => { buffer += c; let i; while ((i = buffer.indexOf('\n')) >= 0) { const msg = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1); waiting.get(msg.id)?.(msg); } });
  let id = 0;
  const request = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`); });
  const call = async (name, args) => JSON.parse((await request('tools/call', { name, arguments: args })).result.content[0].text.replace(/^<skill_content[\s\S]*$/, (t) => JSON.stringify({ text: t })));
  try {
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } });
    const tools = (await request('tools/list', {})).result.tools;
    const load = tools.find((t) => t.name === 'load_skill');
    assert.match(load.description, /brief: One-page brief/);
    assert.deepEqual((await call('search_text', { pattern: 'needle', include: '*.md' })).matches.map((x) => x.file).sort(), ['notes/a.md', 'notes/deep/b.md'], 'off-skill folder stays unreadable');
    assert.deepEqual((await call('find_files', { pattern: '*.txt' })).files, ['notes/c.txt']);
    const refused = await call('search_text', { pattern: 'needle', path: outside });
    assert.equal(refused.ok, false);
    assert.match(refused.reason, /outside this vault/);
    if (linked) assert.equal((await call('search_text', { pattern: 'needle', path: 'link-out' })).ok, false, 'a link out of the vault is refused');
    assert.match((await call('load_skill', { name: 'brief' })).text, /Base directory for this skill/);
    assert.match((await call('search_text', { pattern: 'zzz-none' })).note, /normal result/);
  } finally {
    child.kill();
  }
});

test('list_folder shows one folder, leaves hidden locations out, and refuses them directly', async () => {
  const hidden = path.join(vault, 'Pictures');
  await mkdir(hidden, { recursive: true });
  await writeFile(path.join(hidden, 'probe.txt'), 'hidden');
  const child = spawn(process.execPath, [serverPath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0', MARGINALIA_PRIVATE_PATHS: JSON.stringify([hidden]) }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  const waiting = new Map();
  child.stdout.on('data', (c) => { buffer += c; let i; while ((i = buffer.indexOf('\n')) >= 0) { const msg = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1); waiting.get(msg.id)?.(msg); } });
  let id = 0;
  const request = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`); });
  const call = async (name, args) => JSON.parse((await request('tools/call', { name, arguments: args })).result.content[0].text);
  try {
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } });
    assert.ok((await request('tools/list', {})).result.tools.some((t) => t.name === 'list_folder'));
    const top = await call('list_folder', {});
    assert.equal(top.ok, true);
    assert.ok(top.entries.includes('notes/'), top.entries.join(','));
    assert.ok(!top.entries.includes('Pictures/'), 'hidden location left out');
    assert.ok(!top.entries.some((e) => e.startsWith('.')), 'dot folders left out');
    assert.deepEqual((await call('list_folder', { path: 'notes' })).entries, ['a.md', 'bin.dat', 'c.txt', 'deep/']);
    const refused = await call('list_folder', { path: 'Pictures' });
    assert.equal(refused.ok, false);
    assert.match(refused.reason, /hidden in Marginalia Settings/);
    assert.match((await call('list_folder', { path: 'notes/a.md' })).reason, /file, not a folder/);
    assert.match((await call('read_file', { path: 'notes' })).reason, /list_folder/);
  } finally {
    child.kill();
  }
});

test('ripgrep is not a dependency: no package, no companion entry', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  for (const deps of [pkg.dependencies ?? {}, pkg.devDependencies ?? {}, pkg.optionalDependencies ?? {}]) {
    assert.ok(!Object.keys(deps).some((d) => /ripgrep/i.test(d)), 'no ripgrep package');
  }
  assert.doesNotMatch(await readFile('package-lock.json', 'utf8'), /ripgrep/i);
  assert.doesNotMatch(await readFile('src/services/vaultCapabilities.ts', 'utf8'), /ripgrep|'rg'/);
});
