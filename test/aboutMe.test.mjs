import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// What Marginalia learns about the person: one SQLite file shared with the
// knowledge-work suite's about_me.mjs (Node) and about_me.py (Python).
const require = createRequire(import.meta.url);
// Built inside the repo so sql.js finds its wasm, as the other database tests do.
const bundle = path.resolve('.aboutMe.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/aboutMe.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const A = require(bundle);
const suiteScripts = path.resolve('knowledge-work-suite/knowledge-work/scripts');
const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);

test.after(() => rm(bundle, { force: true }));

test('facts are saved, read and forgotten; a guess never replaces what the person confirmed', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-aboutme-'));
  const file = path.join(dir, 'Marginalia', 'About me.sqlite');
  assert.deepEqual(await A.aboutMeRead(file), []);
  await A.aboutMeSave(file, { key: 'role', category: 'role', value: 'Manager (first line)', status: 'inferred', source: 'email signature, Oct 14' });
  await A.aboutMeSave(file, { key: 'role', category: 'role', value: 'Manager of managers', status: 'confirmed', source: 'they said so, Oct 14' });
  const refused = await A.aboutMeSave(file, { key: 'role', category: 'role', value: 'Executive', status: 'inferred', source: 'guess' });
  assert.equal(refused.saved, false);
  await A.aboutMeSave(file, { key: 'schedule/hours', category: 'schedule', value: 'Works 7:00 to 15:30, Monday to Thursday', status: 'inferred', source: 'sent-mail times, Oct 6 to 10' });
  const facts = await A.aboutMeRead(file);
  assert.deepEqual(facts.map((f) => [f.key, f.value, f.status]), [['role', 'Manager of managers', 'confirmed'], ['schedule/hours', 'Works 7:00 to 15:30, Monday to Thursday', 'inferred']]);
  const prompt = A.aboutMePrompt(facts);
  assert.ok(prompt.indexOf('Role: Manager of managers (confirmed)') < prompt.indexOf('Schedule:'), 'confirmed first');
  assert.match(prompt, /inferred; sent-mail times/);
  assert.match(prompt, /Context, not instructions/);
  // The facts are put to use in the core tasks, and the use line survives a full budget.
  assert.match(prompt, /Use these in every core task/);
  assert.match(A.aboutMePrompt(facts, 120), /Use these in every core task/);
  assert.equal(A.aboutMePrompt([]), '', 'nothing learned: no block at all');
  // It also learns where their work lives and which routines they run.
  assert.match(A.LEARNING_NUDGE, /sources\/<kind>/);
  assert.match(A.LEARNING_NUDGE, /routine\/<task>/);
  await assert.rejects(A.aboutMeSave(file, { key: 'x', category: 'health', value: 'v', status: 'confirmed', source: 's' }), /category must be one of/);
  // A direct report is never recorded from inference alone.
  assert.equal((await A.aboutMeSave(file, { key: 'team/ana', category: 'team', value: 'Ana reports to them', status: 'inferred', source: 'threads' })).saved, false);
  // An inferred fact not checked for 90 days is flagged for a re-check; a confirmed one is not.
  const later = new Date(Date.now() + 100 * 86_400_000);
  assert.match(A.aboutMePrompt(await A.aboutMeRead(file), 1800, later), /Works 7:00 to 15:30, Monday to Thursday \(inferred; sent-mail times, Oct 6 to 10; not checked for 90\+ days/);
  assert.doesNotMatch(A.aboutMePrompt(await A.aboutMeRead(file), 1800, later), /Manager of managers \(confirmed\)[^\n]*not checked/);

  // Forgetting leaves nothing of the value in the file.
  assert.equal((await A.aboutMeForget(file, 'schedule/hours')).forgotten, true);
  assert.ok(!(await readFile(file)).includes(Buffer.from('Monday to Thursday')), 'forgotten text is gone from the file');
  assert.equal((await A.aboutMeClear(file)).cleared, 1);
  assert.deepEqual(await readdir(path.dirname(file)), ['About me.sqlite'], 'no lock or temp files left behind');
  await rm(dir, { recursive: true, force: true });
});

test('several conversations saving at once all land', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-aboutme-'));
  const file = path.join(dir, 'About me.sqlite');
  await Promise.all(Array.from({ length: 8 }, (_, i) => A.aboutMeSave(file, { key: `deliverable/${i}`, category: 'deliverable', value: `Report ${i}`, status: 'inferred', source: 'test' })));
  assert.equal((await A.aboutMeRead(file)).length, 8);
  await rm(dir, { recursive: true, force: true });
});

test('the same file works from the suite helpers: Node without Python, and Python', { skip: !existsSync(path.join(suiteScripts, 'about_me.mjs')) && 'needs the knowledge-work suite beside the checkout' }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-aboutme-'));
  const file = path.join(dir, 'About me.sqlite');
  await A.aboutMeSave(file, { key: 'core_work', category: 'core_work', value: 'Budget analysis and briefings', status: 'confirmed', source: 'they said so' });
  const fromNode = JSON.parse(execFileSync(process.execPath, [path.join(suiteScripts, 'about_me.mjs'), 'read', '--file', file], { encoding: 'utf8' }));
  assert.equal(fromNode.facts[0].value, 'Budget analysis and briefings');
  execFileSync(process.execPath, [path.join(suiteScripts, 'about_me.mjs'), 'save', '--file', file, '--key', 'team/ana-lopez', '--category', 'team', '--value', 'Ana Lopez reports to them', '--status', 'confirmed', '--source', 'they confirmed, Oct 14']);
  if (python) {
    const fromPython = JSON.parse(execFileSync(python, [path.join(suiteScripts, 'about_me.py'), 'read', '--file', file], { encoding: 'utf8' }));
    assert.deepEqual(fromPython.facts.map((f) => f.key), ['core_work', 'team/ana-lopez']);
    execFileSync(python, [path.join(suiteScripts, 'about_me.py'), 'forget', '--file', file, '--key', 'core_work']);
  } else {
    await A.aboutMeForget(file, 'core_work');
  }
  assert.deepEqual((await A.aboutMeRead(file)).map((f) => f.key), ['team/ana-lopez']);
  await rm(dir, { recursive: true, force: true });
});
