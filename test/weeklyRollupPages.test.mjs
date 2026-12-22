import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { PAID_SKIP } from './helpers/edition.mjs';

// A weekly roll-up is two pages: the report the reader receives (upward-report,
// with a status table and a calendar of dates ahead) and the writer's own
// my-week (job jar in priority order, the jar of where the week went, the
// week's calendar with conflicts, work to watch and reviews).
const dir = await mkdtemp(path.join(tmpdir(), 'weekly-rollup-'));
const entry = path.join(dir, 'entry.ts');
const bundle = path.join(dir, 'w.cjs');
await writeFile(entry, `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`);
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const W = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

const page = (artifact, data) => W.buildVersion({ value: { artifact, basis: { read: ['Test fixture'] }, data: { today: '2026-10-30', ...data } } });

test('the report up shows team status as a table and the dates ahead as a calendar', () => {
  const out = page('upward-report', {
    level: 'manager', to: 'Angela', period: 'Oct 26–30', headline: 'Atlas partial cutover holds for Nov 4 if the Nov 2 dry run passes.',
    asks: [{ text: 'Decide the backfill exception', by: '2026-11-13', why: 'two analysts down from Nov 16' }],
    status: [{ name: 'Atlas', status: 'at_risk', note: 'Cutover Nov 4, depends on dry run' }, { name: 'Survey', status: 'on_track', note: 'Closes Nov 13' }],
    calendar: [{ date: '2026-11-02', label: 'Atlas dry run', kind: 'meeting' }],
  });
  assert.equal(out.ok, true, JSON.stringify(out));
  const html = out.version.html;
  assert.match(html, /At risk/);
  assert.match(html, /Dates ahead/);
  assert.match(html, /mv-calendar/);
  assert.match(html, /Ask: Decide the backfill exception/);
});

test('my week keeps the job jar in priority order, moves not-mine out, and draws the jar and the calendar', () => {
  const out = page('my-week', {
    period: 'Oct 26–30',
    job_jar: [
      { text: 'Confirm the Nov 2 dry run', status: 'confirmed', due: '2026-11-02', source: 'Risk escalation' },
      { text: 'Clarify who owns the methods correction', status: 'unsure' },
      { text: 'Pulse review', status: 'not_mine', source: 'Assignment clarification' },
    ],
    time: { slices: [{ task: 'Atlas escalation', minutes: 300, core: true }, { task: 'Offsite', minutes: 240, core: false }], not_seen_minutes: 600, sources: ['calendar', 'sent mail'] },
    calendar: [{ date: '2026-10-27', start: '10:00', label: 'Atlas sync', kind: 'meeting', flag: true }],
    conflicts: ['Oct 27: offsite 8:30–12:30 overlaps the 10:00 Atlas sync'],
    monitor: [{ text: 'Holdout sizing', owner: 'Devi', due: '2026-11-03' }],
  });
  assert.equal(out.ok, true, JSON.stringify(out));
  const { html, lead } = { html: out.version.html, lead: out.version.lead ?? '' };
  assert.match(html, /<div class="mv-jar" data-jar>/);
  assert.match(html, /Where the week went/);
  assert.match(html, /mv-calendar/);
  assert.match(html, /overlaps the 10:00 Atlas sync/);
  assert.match(html, /Confirmed/);
  assert.ok(html.indexOf('Confirm the Nov 2 dry run') < html.indexOf('Clarify who owns'), 'priority order kept');
  assert.match(html, /Not mine or for information/);
  assert.match(html, /Not mine: Pulse review/);
  assert.doesNotMatch(lead, /Pulse/);
});

test('an item basis given as plain text names its sources instead of failing the whole page', () => {
  const out = page('actions', { title: 'Alex Chen, today and next week', items: [
    { text: 'Prepare validation start', due: '2026-11-04', basis: 'Atlas launch tracker' },
    { text: 'DPIA follow-up', basis: ['DPIA thread', 'Jira ATL-212'] },
  ] });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.match(out.version.html, /Prepare validation start/);
});

test('a page that fails its checks still reads as plain lists, never raw JSON, and says which type fits', { skip: PAID_SKIP }, () => {
  const out = page('managers-overview', {
    impact_summary: [{ item: 'Voice of Customer backlog improving', detail: 'Down 12 this week' }],
    authority_routing: {
      truly_mine: [{ item: 'Oct. 31 decision presentation', action: 'Attend or arrange coverage.', source: '/Users/x/vault/mailbox/20261027-decision.eml' }],
      delegated: ['Sofia owns the Atlas GA-date decision.'],
    },
  });
  assert.equal(out.ok, true, JSON.stringify(out));
  const html = out.version.html;
  assert.doesNotMatch(html, /\[\{&quot;|\{&quot;item/);
  assert.match(html, /Oct\. 31 decision presentation — Action: Attend or arrange coverage\. · Source: 20261027-decision/);
  assert.match(html, /Sofia owns the Atlas GA-date decision\./);
  assert.match(out.version.problem, /upward-report, not a managers-overview/);
});
