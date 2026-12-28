import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The default prompt is small: the person's context, the mode, the Necessary Nine and a few rules.
// Everything else loads from a guide. These checks keep the cut honest in both directions:
// the core stays small, and nothing that was cut is lost (each piece must live in a guide).
const bundlePath = path.resolve('.leanPrompt.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/necessaryNine'; export * from './src/services/operatingMode';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const m = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));
const view = await readFile('src/view.ts', 'utf8');
const lean = view.slice(view.indexOf('if (onDemand.size) {'), view.indexOf('if (compact) {'));
const guides = view.slice(view.indexOf('private topicGuides('), view.indexOf('private sessionGuides('));

test('the always-on core is small for each mode', () => {
  for (const mode of ['work', 'learning']) {
    const core = [m.operatingModeGuidance(mode), m.necessaryNineGuidance(mode), m.LEAN_CORE_RULES].join('\n\n');
    assert.ok(core.length < 6500, `${mode} core is ${core.length} characters`);
  }
});

test('each mode carries its own instructions and its own Necessary Nine, every turn', () => {
  assert.match(lean, /operatingModeGuidance\(this\.operatingMode\)/);
  assert.match(lean, /necessaryNineGuidance\(this\.operatingMode\)/);
  assert.match(m.operatingModeGuidance('work'), /Help the person complete the task/);
  assert.match(m.operatingModeGuidance('learning'), /do not supply a completed answer/);
  assert.match(m.necessaryNineGuidance('work'), /Am I comfortable putting my name on this/);
  assert.match(m.necessaryNineGuidance('learning'), /without AI/);
  assert.notEqual(m.necessaryNineGuidance('work'), m.necessaryNineGuidance('learning'));
});

test('the rules a tool cannot enforce stay, and they point to the guides', () => {
  const rules = m.LEAN_CORE_RULES;
  for (const re of [/tool result confirms/, /Never invent a source/, /Never overwrite or delete/, /without saying how/, /In Work mode, do not ask/, /marginalia_load_guide/]) assert.match(rules, re);
});

test('what was cut from the default prompt is still reachable: each block lives in a guide', () => {
  for (const name of ['HTML_PREVIEW_GUIDANCE', 'REPORT_QUALITY_GUIDANCE', 'EMAIL_CATCH_UP_GUIDANCE', 'SKILL_AUTHORING_GUIDANCE', 'TODO_LIST_GUIDANCE', 'OBSIDIAN_GRAPH_GUIDANCE', 'SEARCH_RECOVERY_GUIDANCE', 'KEEP_ORIGINALS_GUIDANCE', 'ORGANIZE_GUIDANCE', 'GIT_AWARE_GUIDANCE', 'ARTIFACT_GUIDANCE', 'ASSISTANT_GUIDANCE', 'SO_WHAT_GUIDANCE']) {
    assert.ok(guides.includes(name), `${name} should be in a guide`);
    assert.ok(!lean.includes(name), `${name} should not be in the default prompt`);
  }
  assert.match(guides, /buildSubagentGuidance/);
  assert.match(guides, /workSourcesGuidance/);
});

test('without the tool server nothing is lost: the full prompt is still built inline', () => {
  assert.match(view, /const inline = \(name: string, text: string\) => \(onDemand\.has\(name\) \? '' : text\);/);
  assert.match(view, /EMAIL_CATCH_UP_GUIDANCE,\n/);
});
