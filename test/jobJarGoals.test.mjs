import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The shared job jar (src/agent/viz/jobJar.ts) is interactive and can tie
// the person's own goals to their day (end-of-day wrap-up) and to their
// job jar and record (brag sheet). Goals come only from the person.
const dir = await mkdtemp(path.join(tmpdir(), 'job-jar-'));
const entry = path.join(dir, 'entry.ts');
const bundle = path.join(dir, 'j.cjs');
await writeFile(entry, [
  `export * from ${JSON.stringify(path.resolve('src/agent/viz/jobJar.ts'))};`,
  `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`,
].join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const J = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

const page = (artifact, data) => J.buildVersion({ value: { artifact, basis: { read: ['Test fixture'] }, data: { today: '2026-10-13', ...data } } });
const GOALS = [{ id: 'G1', text: 'Cut report turnaround to 3 days' }, { id: 'G2', text: 'Grow the data skills program' }];
const JAR = { slices: [
  { task: 'Pricing analysis', minutes: 180, core: true, goal: 'G1', basis: '2 sessions' },
  { task: 'Training prep', minutes: 60, core: true, goal: ['G1', 'G2'] },
  { task: 'Admin', minutes: 60, core: false },
], not_seen_minutes: 60, sources: ['sent mail', 'calendar'] };

test('the wrap-up jar is interactive and, given the person\'s goals, shows time and finished work per goal', () => {
  const out = page('end-of-day-rollup', { level: 'individual contributor', goals: GOALS, job_jar: JAR,
    done_today: [{ text: 'Sent the pricing memo', goal: 'G1' }, 'Cleared the inbox'] });
  assert.equal(out.ok, true, JSON.stringify(out));
  const html = out.version.html;
  assert.match(html, /<div class="mv-jar" data-jar>/);
  assert.match(html, /class="mv-jar-layer" data-i="0" data-goal="G1" tabindex="0" role="button"/);
  assert.match(html, /data-jar-goal="G1"[^>]*>G1 · 4h 00m</, 'a slice tagged to two goals counts toward both');
  assert.match(html, /data-jar-goal="__none"[^>]*>No goal · 1h 00m</);
  assert.match(html, /Toward your goals/);
  assert.match(html, /Time spent is not progress; what got done is the evidence/);
  assert.match(html, /Sent the pricing memo \(G1\)/);
  assert.match(html, /1h 00m \(20%\) of the time seen was not tied to a goal/);
  assert.doesNotMatch(html.slice(html.indexOf('aria-label="Where the day went"'), html.indexOf('</svg>', html.indexOf('aria-label="Where the day went"'))), /--focus/, 'never the accent');
});

test('goals are never invented: an id that is not one of theirs is refused; no goals, no goal views', () => {
  const bad = page('end-of-day-rollup', { goals: GOALS, job_jar: { slices: [{ task: 'x', minutes: 30, core: true, goal: 'G9' }] } });
  assert.match(bad.version.problem, /goal G9 is not one of the person's goals/);
  const plain = page('end-of-day-rollup', { job_jar: { slices: [{ task: 'x', minutes: 30, core: true }] } }).version.html;
  assert.match(plain, /<div class="mv-jar" data-jar>/, 'still interactive without goals');
  assert.doesNotMatch(plain, /data-jar-goal=|Toward your goals/);
});

test('the brag sheet ties goals to the job jar, and never shows estimated time', () => {
  const out = page('brag-sheet', { person: 'Jordan Lee', goals: [{ ...GOALS[0], time_minutes: 1260 }, GOALS[1]],
    job_jar: [{ text: 'Draft the turnaround checklist', goal: 'G1', due: '2026-10-20' }, { text: 'Old thing', goal: 'G1', done: true }] });
  assert.equal(out.ok, true, JSON.stringify(out));
  const html = out.version.html;
  assert.match(html, /In the job jar/);
  assert.match(html, /1 open item: Draft the turnaround checklist/);
  assert.match(html, /Nothing open serves it/);
  assert.doesNotMatch(html, /21h 00m|Time from wrap-ups/, 'hours come only from timesheets');
  const bad = page('brag-sheet', { person: 'Jordan Lee', goals: GOALS, job_jar: [{ text: 'x', goal: 'G7' }] });
  assert.match(bad.version.problem, /goal G7 is not one of the goals on file/);
});

test('the jar script parses and the jar draws without it', () => {
  assert.doesNotThrow(() => new Function(J.JOBJAR_SCRIPT));
  const html = J.renderJobJar({ kind: 'jar', slices: [{ label: 'A', minutes: 30, core: true }] });
  assert.match(html, /<svg[\s\S]*<table class="mv-table mv-jar-table">/);
  assert.doesNotMatch(html, /<script/);
});
