import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Skill coach turns on when someone says they want to make a skill, not when they use one.
const bundle = path.resolve('.skillCoach.test.cjs');
await esbuild.build({ entryPoints: ['src/services/workProducts.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const { wantsSkillCoach, SKILL_COACH_GUIDANCE, wantsPluginCoach, PLUGIN_COACH_GUIDANCE } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));

test('asking to make a skill starts the coach', () => {
  for (const t of ['I want to make a skill', 'can you build me a skill for weekly reports', 'how do I make a skill?', 'turn this into a skill', 'create my first skill']) assert.ok(wantsSkillCoach(t), t);
});

test('using or asking about skills does not', () => {
  for (const t of ['use the summarize skill on this', 'what skills do I have', 'make a skillful summary', 'my skill set']) assert.ok(!wantsSkillCoach(t), t);
});

test('coach asks one question at a time and saves only after approval', () => {
  assert.match(SKILL_COACH_GUIDANCE, /one question/i);
  assert.match(SKILL_COACH_GUIDANCE, /Step N of 6/);
  assert.match(SKILL_COACH_GUIDANCE, /Save only after they say the draft is right/);
});

test('bundling skills starts the plugin coach; an Obsidian plugin does not', () => {
  for (const t of ['make a plugin', 'bundle my skills', 'turn these skills into a plugin', 'which skills should I bundle?', 'create my first plugin']) assert.ok(wantsPluginCoach(t), t);
  for (const t of ['build an Obsidian plugin', 'install the review plugin', 'what plugins do I have']) assert.ok(!wantsPluginCoach(t), t);
});

test('plugin coach recommends bundles first and builds only after approval, without touching originals', () => {
  assert.match(PLUGIN_COACH_GUIDANCE, /one to three new bundles/);
  assert.match(PLUGIN_COACH_GUIDANCE, /Never recommend a bundle that repeats an existing plugin/);
  assert.match(PLUGIN_COACH_GUIDANCE, /fits a plugin they already have, recommend adding it there first/);
  assert.match(PLUGIN_COACH_GUIDANCE, /Marginalia\/Plugins\/<name>\/\.claude-plugin\/plugin\.json/);
  assert.match(PLUGIN_COACH_GUIDANCE, /never move or change the originals/);
});
