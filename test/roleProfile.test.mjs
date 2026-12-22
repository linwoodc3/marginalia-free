import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const buildDir = await mkdtemp(path.join(tmpdir(), 'marginalia-role-build-'));
const bundle = path.join(buildDir, 'entry.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/roleProfile.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const R = require(bundle);
await rm(buildDir, { recursive: true, force: true });

/** Answers the remaining questions from `answers`, returning the role and which questions were asked. */
function run(text, answers = {}) {
  const read = R.readJobDescription(text);
  let facts = read.facts;
  const asked = new Set();
  for (let q = R.nextQuestion(facts, asked); q; q = R.nextQuestion(facts, asked)) {
    asked.add(q.id);
    const value = q.id === 'primary_work' ? (answers.primary_work ?? '') : answers[q.id];
    assert.notEqual(value, undefined, `unexpected question ${q.id} for: ${text}`);
    facts = R.settleFacts({ ...facts, [q.id]: value });
  }
  return { role: R.deriveRole(facts), asked: [...asked], conflicts: read.conflicts };
}

test('a full answer settles the role with no follow-up questions', () => {
  assert.deepEqual(run('Individual contributor. I write policy analysis and briefing papers.'), { role: 'individual_contributor', asked: [], conflicts: [] });
  assert.deepEqual(run("No one reports to me; I build dashboards for the finance office."), { role: 'individual_contributor', asked: [], conflicts: [] });
  assert.deepEqual(run("I'm the CFO and spend most of my week on budget trade-offs."), { role: 'executive', asked: [], conflicts: [] });
  assert.equal(run('I set the strategy for the whole agency and meet with partners all week.', { org_scope: 'head' }).role, 'executive');
  assert.equal(run('Three branch chiefs report to me and I handle hiring and planning for the division.', { supervises_senior_managers: false, sets_org_direction: false }).role, 'manager_of_managers');
});

test('only questions that could change the role are asked', () => {
  // A team of analysts: they don't manage people, so only the organization question is left.
  assert.deepEqual(run('I lead a team of five analysts doing budget reviews.', { sets_org_direction: false }).asked, ['sets_org_direction']);
  // Managers below: org question is the only one left.
  assert.deepEqual(run('Managers report to me across our three offices.', { supervises_senior_managers: false, sets_org_direction: true, org_scope: 'function' }), { role: 'executive', asked: ['supervises_senior_managers', 'sets_org_direction', 'org_scope'], conflicts: [] });
  // "I manage a team" says nothing about whether they manage managers.
  assert.deepEqual(run('I manage a team that runs the help desk.', { supervises_managers: false, sets_org_direction: false }).asked, ['supervises_managers', 'sets_org_direction']);
});

test('negation never reads as supervision', () => {
  assert.equal(R.readJobDescription("I don't manage people, I do data engineering.").facts.supervises_people, false);
  assert.equal(R.readJobDescription('I have no direct reports.').facts.supervises_people, false);
  assert.equal(R.readJobDescription("I'm not a manager.").facts.supervises_people, false);
});

test('a bare title leaves the facts open and asks every question in order', () => {
  const { facts } = R.readJobDescription('Director');
  assert.deepEqual(facts, { supervises_people: null, supervises_managers: null, supervises_senior_managers: null, sets_org_direction: null, org_scope: null, primary_work: '' });
  assert.deepEqual(run('Director', { supervises_people: true, supervises_managers: false, sets_org_direction: false, primary_work: 'grants' }), {
    role: 'manager', asked: ['supervises_people', 'supervises_managers', 'sets_org_direction', 'primary_work'], conflicts: [],
  });
  // An empty answer is the same as "ask me questions instead"; "no" to the first question ends it.
  assert.deepEqual(run('', { supervises_people: false, primary_work: '' }), { role: 'individual_contributor', asked: ['supervises_people', 'primary_work'], conflicts: [] });
});

test('someone else\'s title or a department never makes them an executive', () => {
  for (const text of ['I work for the CEO as a data analyst.', 'I report to the VP of operations.', 'I am the VP of engineering.', 'I set priorities for the department.']) {
    assert.notEqual(R.readJobDescription(text).facts.sets_org_direction, true, text);
  }
  // "My managers" may be their own bosses, so it settles nothing.
  assert.equal(R.readJobDescription('My managers want a weekly status note.').facts.supervises_managers, null);
  assert.equal(R.readJobDescription('As chief operating officer I run the company day to day.').facts.sets_org_direction, true);
  assert.equal(R.readJobDescription('I lead the data team, five engineers.').facts.supervises_people, true);
  assert.equal(R.readJobDescription('I run the team meeting and keep the wiki.').facts.supervises_people, null);
});

test('contradictions are checked, not guessed', () => {
  const r = run('No one reports to me, but my team of 4 reports to me on the project.', { supervises_people: true, supervises_managers: false, sets_org_direction: false });
  assert.equal(r.role, 'manager');
  assert.ok(r.conflicts.includes('supervises_people'));
  assert.equal(r.asked[0], 'supervises_people');
  // Organization-wide authority with no one reporting is asked about rather than read as executive.
  const exec = R.readJobDescription('I set the strategy for the whole company but no one reports to me.');
  assert.equal(exec.facts.sets_org_direction, null);
  assert.ok(exec.conflicts.includes('sets_org_direction'));
});

test('fixed mapping and implications match the suite schema', () => {
  assert.equal(R.deriveRole({ supervises_people: false, supervises_managers: null, supervises_senior_managers: null, sets_org_direction: null, primary_work: '' }), 'individual_contributor');
  assert.equal(R.deriveRole({ supervises_people: null, supervises_managers: true, sets_org_direction: false, primary_work: '' }), 'manager_of_managers');
  assert.equal(R.settleFacts({ supervises_people: null, supervises_managers: true, sets_org_direction: null, primary_work: '' }).supervises_people, true);
  const profile = R.buildRoleProfile({ supervises_people: true, supervises_managers: false, sets_org_direction: false, primary_work: 'x' }, undefined, new Date('2026-10-05T12:00:00Z'));
  for (const key of ['supervises_people', 'supervises_managers', 'sets_org_direction', 'primary_work', 'derived_role', 'user_confirmed', 'updated_at']) assert.ok(key in profile, key);
  assert.equal(profile.derived_role, 'manager');
  assert.equal(profile.overridden, undefined);
  const overridden = R.buildRoleProfile({ supervises_people: true, supervises_managers: false, sets_org_direction: false, primary_work: '' }, 'executive');
  assert.equal(overridden.derived_role, 'executive');
  assert.equal(overridden.overridden, true);
});

test('stored profiles are used only when valid and confirmed', () => {
  assert.equal(R.normalizeRoleProfile(undefined), null);
  assert.equal(R.normalizeRoleProfile({ derived_role: 'manager', user_confirmed: false }), null);
  assert.equal(R.normalizeRoleProfile({ derived_role: 'senior_leader', user_confirmed: true }), null);
  const p = R.normalizeRoleProfile({ derived_role: 'manager', user_confirmed: true, supervises_people: 'yes', primary_work: '  ops  ' });
  assert.equal(p.supervises_people, null);
  assert.equal(p.primary_work, 'ops');
});

test('guidance names the role, its morning roll-up level, and never limits help', () => {
  const none = R.roleGuidance(null);
  assert.match(none, /not set/);
  assert.match(none, /never blocks/);
  assert.match(none, /signature block/);
  for (const [role, level] of [['individual_contributor', 'individual_contributor'], ['manager', 'manager'], ['manager_of_managers', 'manager_of_managers'], ['executive', 'executive']]) {
    const g = R.roleGuidance(R.buildRoleProfile({ ...R.emptyFacts(), primary_work: 'budget reviews' }, role));
    assert.match(g, new RegExp(`Their role: ${R.ROLE_LABEL[role]}`));
    assert.match(g, new RegExp(`level ${level}\\b`));
    if (role === "individual_contributor") assert.doesNotMatch(g, /Do not offer[^.]*(one-on-one|production tracker)/);
    assert.match(g, /never limits what you will do/);
    assert.match(g, /"budget reviews"/);
  }
});

test('layers: individual contributor, first-line manager, manager of first-line managers, and up', () => {
  const cases = [
    ['I write policy analysis; no one reports to me.', {}, 'individual_contributor', 0],
    ['I lead a team of five analysts.', { sets_org_direction: false }, 'manager', 1],
    ['I manage three first-line supervisors.', { sets_org_direction: false }, 'manager_of_managers', 2],
    ['My branch chiefs each lead teams of analysts and report to me.', { sets_org_direction: false }, 'manager_of_managers', 2],
    ['I am a manager of managers of first-line managers.', { sets_org_direction: false }, 'manager_of_managers', 3],
    ['Directors who each manage branch chiefs report to me.', { sets_org_direction: false }, 'manager_of_managers', 3],
  ];
  for (const [text, answers, role, layers] of cases) {
    const r = run(text, answers);
    assert.equal(r.role, role, text);
    const facts = R.readJobDescription(text).facts;
    const settled = R.settleFacts({ ...facts, ...Object.fromEntries(Object.entries(answers).filter(([k]) => k !== 'primary_work')) });
    assert.equal(R.managementLayers(settled), layers, text);
  }
  // Through the questions alone, each "yes" goes one layer deeper.
  const ask = (answers) => run('', { primary_work: '', ...answers });
  assert.equal(ask({ supervises_people: true, supervises_managers: false, sets_org_direction: false }).role, 'manager');
  assert.deepEqual(ask({ supervises_people: true, supervises_managers: true, supervises_senior_managers: false, sets_org_direction: false }).asked,
    ['supervises_people', 'supervises_managers', 'supervises_senior_managers', 'sets_org_direction', 'primary_work']);
  const senior = R.buildRoleProfile({ ...R.emptyFacts(), supervises_senior_managers: true, sets_org_direction: false });
  assert.equal(senior.management_layers, 3);
  assert.equal(R.roleLabel(senior), 'Manager of managers (senior)');
  assert.match(R.roleGuidance(senior), /level senior_manager_of_managers\b/);
  const first = R.buildRoleProfile({ ...R.emptyFacts(), supervises_people: true, supervises_managers: false, sets_org_direction: false });
  assert.equal(R.roleLabel(first), 'Manager (first line)');
  assert.equal(R.normalizeRoleProfile({ ...senior }).management_layers, 3);
});

test('a manager is not made an executive by their own part of the organization', () => {
  for (const text of [
    'I lead a team of five analysts and set priorities for my organization.',
    'I own the budget for my org and manage four engineers.',
    'I run the business side of the office with three staff.',
    'I am a first-line manager and set the direction for the whole company.',
    "I'm a chief petty officer leading a crew of six technicians.",
    'Executive director of the program office; I supervise two analysts.',
  ]) {
    assert.notEqual(R.readJobDescription(text).facts.sets_org_direction, true, text);
  }
  // Organization-wide words from someone whose reports all do the work: check they head it.
  const read = R.readJobDescription('I set the strategy for the whole company and lead a team of four engineers.');
  assert.equal(read.facts.sets_org_direction, true);
  assert.ok(read.conflicts.includes('sets_org_direction'));
  assert.equal(R.nextQuestion(read.facts).text, 'Do you head the whole organization yourself?');
  assert.equal(run('I set the strategy for the whole company and lead a team of four engineers.', { sets_org_direction: false }).role, 'manager');
  assert.equal(run('I set the strategy for the whole company and lead a team of four engineers.', { sets_org_direction: true }).role, 'executive');
  // Answering the questions: a first-line manager gets the narrower question.
  assert.equal(R.nextQuestion({ ...R.emptyFacts(), supervises_people: true, supervises_managers: false }).text, 'Do you head the whole organization yourself?');
  assert.equal(R.nextQuestion({ ...R.emptyFacts(), supervises_people: true, supervises_managers: true, supervises_senior_managers: false }).text, 'Do you head the whole organization, or sit on its top leadership team?');
});

// The knowledge profile bundle's acceptance cases (marginalia-knowledge-profile-bundle v1.1, tests/acceptance-cases.md) that concern level.
test('management levels L1 to L6 follow responsibility, not titles', () => {
  const level = (text, answers = {}) => {
    const read = R.readJobDescription(text);
    let facts = read.facts;
    const asked = new Set();
    for (let q = R.nextQuestion(facts, asked); q; q = R.nextQuestion(facts, asked)) {
      asked.add(q.id);
      if (q.id === 'primary_work') { facts = { ...facts, primary_work: answers.primary_work ?? '' }; continue; }
      assert.ok(q.id in answers, `unexpected question ${q.id} for: ${text}`);
      facts = R.settleFacts({ ...facts, [q.id]: answers[q.id] });
    }
    return { level: R.managementLevel(facts), asked: [...asked].filter((id) => id !== 'primary_work') };
  };
  // 1. IC, no staff.
  assert.equal(level('No one reports to me; I write the budget analyses.').level, 'none');
  // 2. First-line supervisor.
  assert.equal(level('I supervise a team of six technicians.', { sets_org_direction: false }).level, 'L1');
  // 3. Division leader of managers.
  assert.equal(level('Three branch chiefs report to me.', { supervises_senior_managers: false, sets_org_direction: false }).level, 'L2');
  // 4. Office chief over divisions.
  assert.equal(level('Directors who each manage branch chiefs report to me.', { sets_org_direction: false }).level, 'L3');
  // 5. CHRO reporting straight to the head: L4 by responsibility.
  assert.deepEqual(level("I'm the CHRO and report to the secretary.", { supervises_people: true, supervises_managers: true, supervises_senior_managers: true, sets_org_direction: true }).level, 'L4');
  assert.equal(R.readJobDescription('As chief human resources officer I set the strategy for the whole agency.').facts.org_scope, 'function');
  // 6. COO: asked, never classified by title.
  const coo = R.readJobDescription('As chief operating officer I run the company day to day.');
  assert.equal(coo.facts.sets_org_direction, true);
  assert.equal(coo.facts.org_scope, null);
  assert.equal(R.nextQuestion(coo.facts).id, 'org_scope');
  assert.equal(level('As chief operating officer I run the company day to day.', { org_scope: 'deputy' }).level, 'L5');
  assert.equal(level('As chief operating officer I run the company day to day.', { org_scope: 'function' }).level, 'L4');
  // 7. Deputy head.
  assert.equal(R.readJobDescription('I am the deputy secretary and set the strategy for the whole agency.').facts.org_scope, 'deputy');
  // 8. Head of the organization.
  assert.equal(level("I'm the CEO and spend most of my week on budget trade-offs.").level, 'L6');
  // 9. Analyst with zero reports: no management.
  assert.equal(level('Project coordinator; no direct reports.').level, 'none');
  // 11. Signature says director but scope unclear: unknown until asked.
  assert.equal(R.managementLevel(R.readJobDescription('Director, Office of Policy').facts), 'unknown');
  // 12. What they confirmed is kept: stored profiles carry the level.
  const profile = R.buildRoleProfile({ ...R.emptyFacts(), supervises_managers: true, supervises_senior_managers: false, sets_org_direction: false });
  assert.equal(profile.management_level, 'L2');
  assert.equal(R.normalizeRoleProfile(profile).management_level, 'L2');
  assert.equal(R.roleLabel(R.buildRoleProfile({ ...R.emptyFacts(), supervises_managers: true, sets_org_direction: true, org_scope: 'deputy' })), 'Executive (deputy head)');
  // A small organization's head with only staff below is L6, after the narrower check.
  assert.equal(level('I set the strategy for the whole company and lead a team of four engineers.', { sets_org_direction: true }).level, 'L6');
  // Picking a role directly leaves the level unknown rather than guessing it.
  assert.equal(R.buildRoleProfile({ ...R.emptyFacts(), supervises_people: true, supervises_managers: false, sets_org_direction: false }, 'executive').management_level, 'unknown');
});
