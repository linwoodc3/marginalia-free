import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The first-run tour walks a new person through the same checks as the install test. The steps depend on
// the plan: a step the plan lacks must tell the person to expect the locked message, not pretend it works.
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-tour-'));
test.after(() => rm(root, { recursive: true, force: true }));
const outfile = path.join(root, 'tour.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/tour.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, external: ['obsidian'], logLevel: 'silent' });
const tour = createRequire(import.meta.url)(outfile);

const hint = (f) => `LOCKED:${f}`;
const plans = {
  free: [],
  pro: ['python_full'],
  manage: ['python_full', 'manager_tools'],
  team: ['python_full', 'manager_tools', 'shared_folders'],
};
const planFor = (name) => tour.tourPlan((f) => plans[name].includes(f), hint);

test('each plan opens exactly the steps it has', () => {
  for (const [name, features] of Object.entries(plans)) {
    const locked = planFor(name).filter((s) => !s.open).map((s) => s.needs).sort();
    const expected = ['python_full', 'manager_tools', 'shared_folders'].filter((f) => !features.includes(f)).sort();
    assert.deepEqual(locked, expected, name);
  }
});

test('a locked step carries the locked message; an open step carries none', () => {
  for (const step of planFor('pro')) assert.equal(step.lockedMessage !== '', !step.open);
  assert.equal(planFor('pro').find((s) => s.id === 'manager').lockedMessage, 'LOCKED:manager_tools');
});

test('the instructions name every step and quote the locked message', () => {
  const text = tour.tourInstructions(planFor('free'));
  assert.match(text, /LOCKED:python_full/);
  assert.match(text, /LOCKED:manager_tools/);
  assert.match(text, /LOCKED:shared_folders/);
  const team = tour.tourInstructions(planFor('team'));
  assert.doesNotMatch(team, /locked on this plan/);
  assert.equal((team.match(/^\d+\. /gm) ?? []).length, tour.TOUR_STEPS.length);
});

test('the sample files cover every file the steps ask about', () => {
  const have = tour.tourSamplePaths();
  for (const step of tour.TOUR_STEPS) {
    const named = step.ask.match(/Marginalia tour\/([^?.)]*\.[a-z]+)/);
    if (named) assert.ok(have.includes(named[1]), `${named[1]} is not a sample file`);
  }
});

test('writing the samples keeps files that are already there', async () => {
  const files = new Map([['Marginalia tour/Data/visits.csv', 'mine']]);
  const dirs = new Set();
  const app = { vault: { adapter: {
    exists: async (p) => files.has(p) || dirs.has(p),
    mkdir: async (p) => { dirs.add(p); },
    write: async (p, d) => { files.set(p, d); },
    writeBinary: async (p, d) => { files.set(p, d); },
  } } };
  const written = await tour.writeTourSamples(app);
  assert.equal(files.get('Marginalia tour/Data/visits.csv'), 'mine');
  assert.equal(written, tour.tourSamplePaths().length - 1);
  assert.ok(files.get('Marginalia tour/Reports/Harbor plan.docx').byteLength > 1000);
  assert.equal(await tour.writeTourSamples(app), 0);
});
