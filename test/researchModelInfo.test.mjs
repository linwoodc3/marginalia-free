import assert from 'node:assert/strict';
import path from 'node:path';
import { rm } from 'node:fs/promises';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundle = path.resolve('.research-model-info.test.cjs');
await esbuild.build({ entryPoints: ['src/research/modelInfo.ts'], bundle: true, platform: 'node', format: 'cjs', external: ['obsidian'], outfile: bundle, logLevel: 'silent' });
const { modelTier, describeModel, modelOptionLabel, suggestLineup, familyName } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));

test('model tier is read from common model names', () => {
  for (const m of ['opus', 'claude-opus-4', 'gemini-2.5-pro', 'gpt-5', 'llama-3.1-70b']) assert.equal(modelTier(m), 'strongest', m);
  for (const m of ['sonnet', 'claude-sonnet-4-5', 'gpt-4o', 'qwen2.5-32b']) assert.equal(modelTier(m), 'balanced', m);
  for (const m of ['haiku', 'gpt-5-mini', 'gemini-2.5-flash', 'llama3:8b', 'gpt-4o-mini']) assert.equal(modelTier(m), 'fastest', m);
  assert.equal(modelTier('default'), 'default');
  assert.equal(modelTier('mystery-model'), 'unknown');
});

test('runtime ids set the family even when the model name is an alias', () => {
  assert.equal(familyName('marginalia-claude-cli', 'sonnet'), 'Claude (Anthropic)');
  assert.equal(familyName('marginalia-codex-cli', 'default'), 'GPT (OpenAI)');
  assert.equal(familyName('opencode-x', 'mystery'), 'Unknown family');
  assert.match(describeModel('marginalia-claude-cli', 'haiku'), /^Claude \(Anthropic\) family\. Fastest/);
});

test('dropdown labels add a short tier', () => {
  assert.equal(modelOptionLabel('sonnet'), 'sonnet · Balanced');
  assert.equal(modelOptionLabel('default'), 'Default (the runtime chooses)');
  assert.equal(modelOptionLabel('mystery'), 'mystery');
});

test('suggested lineup takes one balanced model per family, known families first', () => {
  const lineup = suggestLineup([
    { id: 'marginalia-claude-cli', models: ['opus', 'sonnet', 'haiku'] },
    { id: 'marginalia-codex-cli', models: ['gpt-5', 'gpt-5-mini'] },
    { id: 'opencode-local', models: ['mystery'] },
    { id: 'opencode-google', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
  ]);
  assert.deepEqual(lineup, [
    { providerId: 'marginalia-claude-cli', model: 'sonnet' },
    { providerId: 'marginalia-codex-cli', model: 'gpt-5' },
    { providerId: 'opencode-google', model: 'gemini-2.5-pro' },
  ]);
  assert.deepEqual(suggestLineup([]), []);
});

test('current names from the 2026-12-22 model guides get a family and a tier', async () => {
  const cfg = path.resolve('.research-model-config.test.cjs');
  await esbuild.build({ entryPoints: ['src/research/config.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: cfg, logLevel: 'silent' });
  const { inferFamily } = createRequire(import.meta.url)(cfg);
  await rm(cfg, { force: true });
  const cases = [
    ['claude-fable-5-2', 'claude', 'strongest'], ['claude-haiku-5-5', 'claude', 'fastest'], ['claude-sonnet-5-6', 'claude', 'balanced'],
    ['gpt-6-luna', 'gpt', 'fastest'], ['openai/sol', 'gpt', 'balanced'], ['astra', 'gpt', 'strongest'],
    ['gemini-4-hydrogen', 'gemini', 'fastest'], ['google/carbon', 'gemini', 'strongest'], ['neon', 'gemini', 'balanced'], ['gemma-4-31b', 'gemini', 'balanced'],
    ['deepseek-flash', 'deepseek', 'fastest'], ['deepseek-v4-pro', 'deepseek', 'strongest'],
    ['mistral-large-4', 'mistral', 'strongest'], ['magistral-medium', 'mistral', 'strongest'], ['ministral-8b', 'mistral', 'fastest'],
    ['phi-4-mini', 'phi', 'fastest'], ['amazon.nova-2-lite', 'nova', 'fastest'], ['amazon.nova-premier', 'nova', 'strongest'],
    ['nemotron-3.5-super-vl', 'nemotron', 'balanced'], ['nvidia/nemotron-ultra', 'nemotron', 'strongest'],
    ['grok-4.7', 'grok', null],
  ];
  for (const [id, family, tier] of cases) {
    assert.equal(inferFamily(id), family, id);
    if (tier) assert.equal(modelTier(id), tier, id);
  }
  // Ordinary words that contain a name are not that model.
  for (const id of ['consolidate', 'solar-7b-x', 'neonate', 'novaform', 'sulphide']) assert.notEqual(inferFamily(id), 'gpt', id);
  assert.equal(inferFamily('solar-7b-x'), '');
  assert.match(describeModel('opencode', 'gemini-4-argon'), /Retired by Google/);
});
