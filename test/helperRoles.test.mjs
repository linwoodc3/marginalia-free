import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-helpers-'));
await esbuild.build({ entryPoints: ['src/ui/helperRoles.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'helpers.cjs') });
const { identifyHelper, guessHelperRole, HELPER_ICONS, isHelperRole } = createRequire(import.meta.url)(path.join(dir, 'helpers.cjs'));
const icons = JSON.parse(await readFile('assets/icons/task-icons-animated.json', 'utf8'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('every helper role has a bundled animated icon', () => {
  for (const [role, icon] of Object.entries(HELPER_ICONS)) assert(icons[icon], `${role}: ${icon}`);
});

test('a general helper is named from what it was asked to do', () => {
  assert.equal(guessHelperRole('Find sources on lease renewal terms'), 'research');
  assert.equal(guessHelperRole('Check the totals in the rent table'), 'review');
  assert.equal(guessHelperRole('Calculate rent by year'), 'analysis');
  assert.equal(guessHelperRole('Draft the summary memo'), 'writing');
  assert.equal(guessHelperRole('Run the cleanup script'), 'coding');
  assert.equal(guessHelperRole('Judge answer A against answer B'), 'judge');
  assert.equal(guessHelperRole('Rename the exported files'), 'custom');
  const scout = identifyHelper({ description: 'Find renewal terms in lease A', prompt: '…', subagent_type: 'general' });
  assert.deepEqual(scout, { role: 'research', icon: 'search', label: 'Scout (Research): Find renewal terms in lease A' });
  assert.equal(identifyHelper({ prompt: 'Look around the vault', subagent_type: 'explore' }).role, 'research');
  assert.equal(identifyHelper({}).label, 'Helper (Other work)');
});

test('a configured specialist keeps its own name and role; an automatic reviewer shows its model', () => {
  const known = [
    { runtimeName: 'marginalia-agent-lease', name: 'Lease checker', purpose: 'review', model: 'opus' },
    { runtimeName: 'marginalia-agent-auto-0', name: 'gpt-5 reviewer', purpose: 'review', model: 'gpt-5', automatic: true },
  ];
  assert.equal(identifyHelper({ description: 'Draft a letter', subagent_type: 'marginalia-agent-lease' }, known).label, 'Lease checker (Review): Draft a letter');
  assert.deepEqual(identifyHelper({ description: 'Check the findings', subagent_type: 'marginalia-agent-auto-0' }, known), { role: 'auto', icon: 'cross-check', label: 'Second opinion (gpt-5): Check the findings' });
});

test('only known roles are restored from saved history', () => {
  assert(isHelperRole('research') && isHelperRole('auto'));
  assert(!isHelperRole('toString') && !isHelperRole('') && !isHelperRole(undefined));
});
