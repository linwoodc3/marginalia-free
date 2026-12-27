import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const guidance = await readFile('src/services/necessaryNine.ts', 'utf8');
const view = await readFile('src/view.ts', 'utf8');

test('the Necessary Nine states all nine principles and the proportionality rule', () => {
  for (let n = 1; n <= 9; n++) assert.match(guidance, new RegExp(`'${n}\\. `));
  assert.match(guidance, /Do not burden simple requests/);
  assert.match(guidance, /Never substitute model confidence or agreement between models/);
});

test('every chat sends the Necessary Nine, with no edition gate', () => {
  assert.match(view, /^\s+NECESSARY_NINE_GUIDANCE,$/m);
  assert.doesNotMatch(view, /(isPersonalEdition|hasProFeature)\([^)]*\)\s*\?\s*NECESSARY_NINE/);
});

test('Deep Research forum tasks and research team agents also carry the Necessary Nine', async () => {
  const engine = await readFile('src/research/engine.ts', 'utf8');
  const team = await readFile('src/agent/team.ts', 'utf8');
  assert.match(engine, /RESEARCH_STANDARDS = `\$\{NECESSARY_NINE_GUIDANCE\}/);
  assert.match(team, /RESEARCH_AGENT_PROMPT\}\\n\\n\$\{NECESSARY_NINE_GUIDANCE\}/);
});

test('item 9 keeps the person accountable and poses the sign-off question', () => {
  assert.match(guidance, /Am I comfortable putting my name on this\?/);
  assert.match(guidance, /Before you put your name on this/);
  assert.match(guidance, /that call is theirs/);
});
