import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const tiers = JSON.parse(await readFile('src/services/skillTiers.json', 'utf8'));
test('manager-only skills are Manage and Team; skills an individual also uses stay in Pro', () => {
  for (const name of ['team-journal', 'team-goals', 'review-team', 'coach-person', 'performance-input', 'report-up', 'production-tracker', 'lead-managers', 'org-brief', 'review-portfolio', 'year-notes', 'year-notes-prep']) {
    assert.ok(tiers.manager.includes(name), `${name} is a manager skill`);
  }
  for (const name of ['one-on-one-prep', 'manage-up', 'delegate', 'decision-brief', 'brag-sheet', 'find-vignettes', 'email-catch-up']) {
    assert.ok(tiers.pro.includes(name), `${name} stays in Pro`);
    assert.ok(!tiers.manager.includes(name), `${name} is not manager-only`);
  }
  assert.equal(tiers.pro.filter((n) => tiers.manager.includes(n)).length, 0, 'no skill sits in both lists');
});
