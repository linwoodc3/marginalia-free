import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
const require = createRequire(import.meta.url), dir = await mkdtemp(path.join(tmpdir(), 'upgrade-offer-'));
const out = path.join(dir, 'o.cjs');
await esbuild.build({ entryPoints: ['src/services/upgradeOffer.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out });
const m = require(out); test.after(() => rm(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
test('the first need is a pop-up; later ones are a weekly reminder only after several paid features were tried', () => {
  let s = { blocked: {}, shown: 0 };
  assert.equal(m.offerKind(s, 0), 'popup');
  s = m.markShown(m.recordBlocked(s, 'movies'), 0);
  assert.equal(m.offerKind(s, DAY), 'hint');
  s = m.recordBlocked(m.recordBlocked(s, 'python_full'), 'design_profiles');
  assert.equal(m.offerKind(s, 2 * DAY), 'hint', 'not due within a week');
  assert.equal(m.offerKind(s, 8 * DAY), 'reminder');
  assert.equal(m.offerKind({ ...s, muted: true }, 30 * DAY), 'hint');
});
test('the suggested plan is the lowest one covering everything tried', () => {
  let s = { blocked: {}, shown: 0 };
  assert.equal(m.recommendedTier(s), 'pro');
  s = m.recordBlocked(s, 'movies'); assert.equal(m.recommendedTier(s), 'pro');
  s = m.recordBlocked(s, 'year_notes'); assert.equal(m.recommendedTier(s), 'manage');
  s = m.recordBlocked(s, 'shared_folders'); assert.equal(m.recommendedTier(s), 'team');
  assert.equal(m.featuresTried(s), 3);
});
test('what is remembered holds feature names and counts only', () => {
  const s = m.markShown(m.recordBlocked(undefined, 'movies'), 0);
  assert.deepEqual(Object.keys(s).sort(), ['blocked', 'lastShownAt', 'shown']);
  assert.deepEqual(s.blocked, { movies: 1 });
});
