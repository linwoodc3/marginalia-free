import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const guidance = await readFile('src/services/necessaryNine.ts', 'utf8');
const view = await readFile('src/view.ts', 'utf8');

test('both versions state nine principles and the proportionality rule', () => {
  for (let n = 1; n <= 9; n++) assert.equal((guidance.match(new RegExp(`["']${n}\\. `, 'g')) ?? []).length, 2);
  assert.match(guidance, /Do not burden simple requests/);
  assert.match(guidance, /Never substitute model confidence or agreement between models/);
  assert.match(guidance, /Can I explain, recall and apply this without AI/);
});

test('every chat selects the Necessary Nine from its operating mode, with no edition gate', () => {
  assert.equal((view.match(/necessaryNineGuidance\(this\.operatingMode\)/g) ?? []).length, 5);
  assert.doesNotMatch(view, /(isPersonalEdition|hasProFeature)\([^)]*\)\s*\?\s*NECESSARY_NINE/);
});

test('Deep Research forum tasks and research team agents also carry the Necessary Nine', async () => {
  const engine = await readFile('src/research/engine.ts', 'utf8');
  const team = await readFile('src/agent/team.ts', 'utf8');
  assert.match(engine, /RESEARCH_STANDARDS = `\$\{NECESSARY_NINE_GUIDANCE\}/);
  assert.match(team, /agentPrompt\(agent: AgentProfile, mode: OperatingMode/);
  assert.match(team, /necessaryNineGuidance\(mode\)/);
});

test('item 9 keeps the person accountable and poses the sign-off question', () => {
  assert.match(guidance, /Am I comfortable putting my name on this\?/);
  assert.match(guidance, /Before you put your name on this/);
  assert.match(guidance, /that call is theirs/);
});

test('Learning mode replaces Work mode sign-off with independent recall and application', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-nine-'));
  try {
    const outfile = path.join(dir, 'nine.cjs');
    await build({ entryPoints: ['src/services/necessaryNine.ts'], outfile, bundle: true, platform: 'node', format: 'cjs' });
    const { necessaryNineGuidance } = await import(outfile);
    assert.match(necessaryNineGuidance('work'), /Before you put your name on this/);
    assert.doesNotMatch(necessaryNineGuidance('learning'), /Before you put your name on this/);
    assert.match(necessaryNineGuidance('learning'), /without AI/);
    assert.match(necessaryNineGuidance('learning'), /unfamiliar problem/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the selected Nine reaches configured specialists', async () => {
  const bridge = await readFile('src/agent/openCodeBridge.ts', 'utf8');
  const runtime = await readFile('src/agent/openCodeRuntime.ts', 'utf8');
  const delegation = await readFile('src/agent/claudeDelegation.ts', 'utf8');
  assert.match(bridge, /agentPrompt\(agent, operatingMode\)/);
  assert.match(runtime, /live\.config\.operatingMode/);
  assert.match(delegation, /agentPrompt\(agent, config\.operatingMode\)/);
});
