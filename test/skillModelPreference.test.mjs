import assert from 'node:assert/strict';
import test from 'node:test';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// A person's own model pick per skill, made by comparing models on it.
const require = createRequire(import.meta.url);
const bundle = path.resolve('.skillModelPreference.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/skillModelPreference.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const P = require(bundle);
test.after(() => rm(bundle, { force: true }));

const skills = ['report', 'report-weekly', 'Budget (Q3)', 'so-what'];

test('finds the skill the slash menu wrote, longest name first', () => {
  assert.equal(P.skillNamedInPrompt('Use the "report-weekly" skill: last week', skills), 'report-weekly');
  assert.equal(P.skillNamedInPrompt('Use the "report" skill: x', skills), 'report');
  assert.equal(P.skillNamedInPrompt('  Use the "Budget (Q3)" skill: numbers', skills), 'Budget (Q3)', 'regex characters and leading spaces');
  assert.equal(P.skillNamedInPrompt('Use the "so-what" skill:', skills), 'so-what', 'nothing typed after the colon');
});

test('a hand-typed name in another letter case still counts', () => {
  assert.equal(P.skillNamedInPrompt('use the "REPORT" skill: x', skills), 'report');
});

test('no match for unknown skills, mentions later in the text, or empty input', () => {
  assert.equal(P.skillNamedInPrompt('Use the "nope" skill: x', skills), null);
  assert.equal(P.skillNamedInPrompt('Please Use the "report" skill: x', skills), null);
  assert.equal(P.skillNamedInPrompt('', skills), null);
  assert.equal(P.skillNamedInPrompt('Use the "report" skill: x', []), null);
});

test('the interface-language form works, and a broken template is ignored', () => {
  const de = 'Verwende den Skill „{0}“: ';
  assert.equal(P.skillNamedInPrompt('Verwende den Skill „report“: hallo', skills, de), 'report');
  assert.equal(P.skillNamedInPrompt('Use the "report" skill: x', skills, 'no placeholder'), 'report');
});

const providers = [{ id: 'openai', models: ['gpt-a', 'gpt-b'] }, { id: 'local', models: ['llama'] }];
const pick = { providerId: 'openai', model: 'gpt-b', chosenAt: '2026-12-20T00:00:00.000Z' };

test('a saved pick is ready only while its provider and model are connected', () => {
  assert.equal(P.resolveSkillPick({ report: pick }, 'report', providers).status, 'ready');
  assert.equal(P.resolveSkillPick({ report: pick }, 'report', providers).model, 'gpt-b');
  assert.equal(P.resolveSkillPick({ report: { ...pick, model: 'gone' } }, 'report', providers).status, 'unavailable');
  assert.equal(P.resolveSkillPick({ report: { ...pick, providerId: 'gone' } }, 'report', providers).status, 'unavailable');
  assert.equal(P.resolveSkillPick({ report: pick }, 'other', providers).status, 'none');
  assert.equal(P.resolveSkillPick(undefined, 'report', providers).status, 'none');
  assert.equal(P.resolveSkillPick({ report: pick }, null, providers).status, 'none');
  assert.equal(P.resolveSkillPick({}, 'toString', providers).status, 'none', 'object prototype names are not picks');
});

test('setting and clearing a pick never changes the original', () => {
  const before = { report: pick };
  const added = P.withSkillPick(before, 'so-what', pick);
  assert.deepEqual(Object.keys(added).sort(), ['report', 'so-what']);
  assert.deepEqual(Object.keys(before), ['report']);
  assert.deepEqual(P.withSkillPick(added, 'report', null), { 'so-what': pick });
  assert.deepEqual(P.withSkillPick(undefined, 'x', null), {});
});

test('a comparison prompt runs the task through the skill when one is chosen', () => {
  assert.equal(P.comparisonPrompt('  sum it up ', null), 'sum it up');
  assert.equal(P.comparisonPrompt('sum it up', 'report'), 'Use the "report" skill: sum it up');
  const made = P.comparisonPrompt('sum', 'report-weekly');
  assert.equal(P.skillNamedInPrompt(made, skills), 'report-weekly', 'what compare sends is recognised again');
});

test('a written SKILL.md names its skill', () => {
  const installed = [{ name: 'weekly-report', path: '/v/.claude/skills/weekly/SKILL.md' }];
  assert.equal(P.skillNameForPath('/v/.claude/skills/weekly/SKILL.md', installed), 'weekly-report');
  assert.equal(P.skillNameForPath('C:\\v\\.claude\\skills\\weekly\\SKILL.md', installed), 'weekly-report');
  assert.equal(P.skillNameForPath('/v/skills/new-one/SKILL.md', installed), 'new-one');
  assert.equal(P.skillNameForPath('/v/skills/new-one/notes.md', installed), null);
  assert.equal(P.skillNameForPath('SKILL.md', installed), null);
});

test('the task part of a skill message', () => {
  assert.equal(P.taskAfterSkillPrefix('Use the "report" skill:   last week ', 'report'), 'last week');
  assert.equal(P.taskAfterSkillPrefix('use the "REPORT" skill: x', 'report'), 'x');
  assert.equal(P.taskAfterSkillPrefix('Verwende den Skill „report“: hallo', 'report', 'Verwende den Skill „{0}“: '), 'hallo');
  assert.equal(P.taskAfterSkillPrefix('just a task', 'report'), 'just a task');
});
