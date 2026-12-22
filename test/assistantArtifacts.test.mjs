import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Executive assistant pages: each names the executive, marks who handles
// each item, keeps drafts unsent and refuses ratings of a person.
const dir = await mkdtemp(path.join(tmpdir(), 'assistant-artifacts-'));
const entry = path.join(dir, 'entry.ts');
const bundle = path.join(dir, 'a.cjs');
await writeFile(entry, [
  `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`,
  `export { buildArtifact, artifactTypes, artifactTypeLabel, applyDisclosure, reportSpecToMarkdown } from ${JSON.stringify(path.resolve('src/agent/viz/artifacts.ts'))};`,
  `export { renderReportPage } from ${JSON.stringify(path.resolve('src/agent/viz/viz.ts'))};`,
  `export { ASSISTANT_GUIDANCE } from ${JSON.stringify(path.resolve('src/agent/artifactGuidance.ts'))};`,
].join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const A = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

const today = '2026-10-05';
const build = (artifact, data, extra = {}) => A.buildArtifact({ artifact, basis: { read: ['Test fixture'] }, ...extra, data: { today, ...data } });
const page = (artifact, data, extra = {}) => {
  const out = A.buildVersion({ value: { artifact, basis: { read: ['Test fixture'] }, ...extra, data: { today, ...data } } });
  assert.equal(out.ok, true);
  return out.version;
};
const throwsField = (fn, field) => assert.throws(fn, (err) => err.field === field || new RegExp(`^${field.replace(/[[\].]/g, '\\$&')}`).test(err.message));
const source = { subject: 'Board pack', sender: 'Board chair', date: '2026-10-05' };

test('all six types have their own layout and a plain name', () => {
  const types = A.artifactTypes();
  for (const [type, label] of [['day-ahead-brief', 'Day-ahead brief'], ['scheduling-queue', 'Scheduling queue'], ['delegated-inbox', 'Delegated inbox'], ['commitments-ledger', 'Commitments ledger'], ['trip-itinerary', 'Trip itinerary'], ['stakeholder-card', 'Stakeholder card']]) {
    assert(types.includes(type), type);
    assert.equal(A.artifactTypeLabel(type), label);
  }
});

test('the agent is told every type and the fields the builders check', () => {
  for (const type of ['day-ahead-brief', 'scheduling-queue', 'delegated-inbox', 'commitments-ledger', 'trip-itinerary', 'stakeholder-card']) assert.match(A.ASSISTANT_GUIDANCE, new RegExp(`- ${type} \\{`));
  for (const field of ['pre_read', 'answer_by', 'handler: executive|assistant', 'needs_executive', 'not_read', 'owed_by', 'owed_to', 'inferred', 'not_confirmed', 'waiting_on: us|them|none', 'told_us']) assert(A.ASSISTANT_GUIDANCE.includes(field), field);
  assert.match(A.ASSISTANT_GUIDANCE, /Never send a draft/);
  assert.match(A.ASSISTANT_GUIDANCE, /Never rate, score or judge the person/);
});

test('day-ahead brief: title says tomorrow or today, lead names the decision and missing pre-reads', () => {
  const meetings = [
    { start: '9:30', end: '10:30', title: 'Plan review', pre_read: { status: 'not_arrived' } },
    { start: '2:00', end: '2:45', title: 'Options', decision: 'the data-skills program', pre_read: { status: 'ready', label: 'Memo' } },
    { start: '4:00', title: 'Legal', pre_read: { status: 'not_arrived' } },
  ];
  const b = build('day-ahead-brief', { executive: 'Elena Ward', assistant: 'Nina Alvarez', date: '2026-10-06', meetings, to_do: [{ text: 'Read the plan', meeting: 'plan review' }, { text: 'Book a car' }] });
  assert.equal(b.spec.title, 'Tomorrow for Elena Ward, Tue Oct 6');
  assert.equal(b.spec.lead, '3 meetings. The 2:00 needs your decision on the data-skills program; 2 pre-reads haven’t arrived.');
  assert.equal(b.spec.leadAlert, true);
  assert.match(b.spec.basis, /Prepared by Nina Alvarez\.$/);
  const todo = b.spec.blocks.find((x) => x.heading === 'What you need to do tomorrow').blocks[0];
  assert.deepEqual(todo.rows.map((r) => r.alert), [true, false], 'a to-do inherits its meeting’s accent, case-insensitively');
  const v = page('day-ahead-brief', { executive: 'Elena Ward', date: '2026-10-06', meetings });
  assert.match(v.html, /<td class="mv-when" style="white-space:nowrap">9:30–10:30<\/td>/);
  assert.match(v.html, /<span class="pill alert">Not arrived<\/span>/);
  assert.match(v.html, /6 meetings|3 meetings, 9:30 to 4:00/);
  assert.equal(build('day-ahead-brief', { executive: 'E', date: today, meetings }).spec.title, 'Today for E, Mon Oct 5');
  assert.equal(build('day-ahead-brief', { executive: 'E', date: '2026-10-09', meetings }).spec.title, 'Fri Oct 9 for E');
  assert.equal(build('day-ahead-brief', { executive: 'E', date: '2026-10-06' }).spec.lead, 'No meetings tomorrow.');
});

test('day-ahead brief: a calm day is clean, a bad date or status names the field', () => {
  const calm = build('day-ahead-brief', { executive: 'E', date: '2026-10-06', meetings: [{ start: '9:00', title: 'Huddle', pre_read: { status: 'none' } }] });
  assert.equal(calm.spec.lead, '1 meeting. Nothing needs a decision and no pre-read is missing.');
  assert.equal(calm.spec.leadAlert, false);
  throwsField(() => build('day-ahead-brief', { executive: 'E', date: '2026-02-30' }), 'data.date');
  throwsField(() => build('day-ahead-brief', { executive: 'E', date: '10/06/2026' }), 'data.date');
  throwsField(() => build('day-ahead-brief', { date: '2026-10-06' }), 'data.executive');
  throwsField(() => build('day-ahead-brief', { executive: 'E', date: '2026-10-06', meetings: [{ start: '9', title: 'X', pre_read: { status: 'late' } }] }), 'data.meetings[0].pre_read.status');
  throwsField(() => build('day-ahead-brief', { executive: 'E', date: '2026-10-06', today: '2026-13-01' }), 'data.today');
});

test('day-ahead brief: an unsafe pre-read link is shown as text, never as a link', () => {
  const v = page('day-ahead-brief', { executive: 'E', date: '2026-10-06', meetings: [{ start: '9', title: 'X', pre_read: { status: 'ready', label: 'Memo', href: 'javascript:alert(1)' } }] });
  assert.doesNotMatch(v.html, /javascript:/);
  assert.match(v.html, /<td>Memo<\/td>/);
});

test('scheduling queue: soonest answer first, clashes say who handles them, holds lapsing by tomorrow need the reader', () => {
  const data = {
    executive: 'Elena Ward', assistant: 'Nina Alvarez', period: 'week of Oct 5',
    requests: [{ request: 'Welcome', from: 'HR', answer_by: '2026-10-09' }, { request: '45 minutes', from: 'Board chair', answer_by: today }, { request: 'Review', from: 'Strategy', answer_by: 'after the offsite' }],
    conflicts: [{ when: 'Thu 10:00', what: 'Budget review overlaps the demo', handler: 'executive', note: 'OK to ask Finance?' }, { when: 'Wed 12:00', what: 'Walk between buildings', handler: 'assistant', note: 'moved' }],
    holds: [{ hold: 'Board dinner room', expires: '2026-10-09' }, { hold: 'Flights', expires: '2026-10-06', expires_time: '6:00 pm' }],
    settling: ['Decline the webinar'], scheduled: ['Options, Oct 6'],
  };
  const b = build('scheduling-queue', data);
  assert.equal(b.spec.title, 'Scheduling queue, week of Oct 5');
  assert.equal(b.spec.lead, '3 requests need a yes or no from Elena. First: 45 minutes (Board chair), answer today.');
  assert.deepEqual(b.spec.glance.map((g) => [g.label, g.value, g.tone]), [['need Elena’s yes or no', 3, 'alert'], ['conflicts', 2, 'alert'], ['holds expiring', 2, undefined], ['I’ll settle', 1, undefined]]);
  const v = page('scheduling-queue', data);
  assert.match(v.html, /<span class="pill alert">Elena: OK to ask Finance\?<\/span>/);
  assert.match(v.html, /<span class="pill">Nina: moved<\/span>/);
  assert.match(v.html, /<tr class="alert"><td>Flights<\/td><td><\/td><td class="mv-when" style="white-space:nowrap">Oct 6, 6:00 pm<\/td>/);
  assert.match(v.html, /<td class="mv-when" style="white-space:nowrap">after the offsite<\/td>/);
  throwsField(() => build('scheduling-queue', { executive: 'E', conflicts: [{ when: 'x', what: 'y', handler: 'boss' }] }), 'data.conflicts[0].handler');
  throwsField(() => build('scheduling-queue', { executive: 'E', holds: [{ hold: 'x', expires: 'Friday' }] }), 'data.holds[0].expires');
  throwsField(() => build('scheduling-queue', { executive: 'E', requests: [{ request: 'x', from: 'y', answer_by: '2026-02-31' }] }), 'data.requests[0].answer_by');
});

test('scheduling queue: an empty queue is a clean result with no key numbers', () => {
  const b = build('scheduling-queue', { executive: 'Elena Ward' });
  assert.equal(b.spec.lead, 'Nothing in the scheduling queue.');
  assert.equal(b.spec.leadAlert, false);
  assert.equal(b.spec.glance, undefined);
  const settleOnly = build('scheduling-queue', { executive: 'Elena Ward', settling: ['a', 'b'] });
  assert.equal(settleOnly.spec.lead, 'Nothing needs Elena. I’ll settle 2 items.');
});

test('delegated inbox: needs the executive first, drafts unsent with a working Copy button, every item names its email', () => {
  const data = {
    executive: 'Elena Ward', date: today,
    coverage: { read: '59 of 61 emails', complete: true, not_read: '2 personal' },
    needs_executive: [{ text: 'Budget yes or no', why: 'Above my limit', by: '2026-10-09', sources: [{ ...source, href: 'https://mail.example.com/m/1' }] }, { text: 'Confirm the board paper', why: 'Sets the agenda', by: '2026-10-07', sources: [source] }],
    drafts: [{ text: 'Reply to Marcus', draft: 'Hi <Marcus> & team, see you <script>x</script>', sources: [{ ...source, href: 'https://mail.example.com/m/2' }] }],
    handling: [{ email: 'Expenses', from: 'Finance', action: 'Submit them' }],
    fyi: [{ text: 'The audit ships Friday.', from: 'Jordan', date: '2026-10-05' }, { text: 'No source here' }],
  };
  const b = build('delegated-inbox', data);
  assert.equal(b.spec.title, 'Elena’s inbox, Oct 5');
  assert.equal(b.spec.lead, '2 emails need Elena personally. First: Confirm the board paper by Oct 7.');
  const v = page('delegated-inbox', data);
  assert.match(v.html, /<span class="pill alert">Elena · by Oct 7<\/span>/);
  assert.match(v.html, /<p class="mv-where"><a href="https:\/\/mail.example.com\/m\/1" data-kw-open>From: Board pack · Board chair · Oct 5<\/a><\/p>/);
  assert.match(v.html, /<p class="mv-excerpt mv-draft-text" id="draft-1">Hi &lt;Marcus&gt; &amp; team, see you &lt;script&gt;x&lt;\/script&gt;<\/p><p class="mv-draft-ctl"><button class="copy" type="button" data-copy="draft-1">Copy<\/button> <a class="mv-row-open" href="https:\/\/mail.example.com\/m\/2" data-kw-open>Open original email<\/a><\/p>/);
  assert.doesNotMatch(v.html, /<script>x/);
  assert.match(v.html, /Nothing has been sent/);
  assert.match(v.html, /The audit ships Friday \(Jordan, Oct 5\)\./);
  assert.match(v.html, /<li>No source here\.<\/li>/);
  assert.match(v.markdown, /\*\*Draft:\*\*\n\n> Hi <Marcus>/);
  assert.match(v.markdown, /_From: Board pack · Board chair · Oct 5_/);
  assert.match(v.markdown, /\| Email \| From \| What I’ll do \|/);
});

test('delegated inbox: an incomplete read is partial, never "nothing needs you"; missing sources and bad links name the field', () => {
  const partial = build('delegated-inbox', { executive: 'Elena Ward', coverage: { read: '20 of 61', complete: false } });
  assert.equal(partial.spec.lead, 'Partial: not every email was read. Nothing found yet that needs Elena.');
  assert.equal(partial.spec.leadAlert, true);
  assert.equal(build('delegated-inbox', { executive: 'Elena Ward', coverage: { read: 'all', complete: true }, needs_executive: [{ text: 'Can we move the board?', why: 'Y', sources: [source] }] }).spec.lead, '1 email needs Elena personally. First: Can we move the board?');
  assert.equal(build('scheduling-queue', { executive: 'Elena Ward', conflicts: [{ when: 'Thu', what: 'Keep both?', handler: 'executive' }] }).spec.lead, '1 conflict needs Elena’s OK. First: Thu, Keep both?');
  const partialWithItem = build('delegated-inbox', { executive: 'Elena Ward', coverage: { read: '20 of 61', complete: false }, needs_executive: [{ text: 'X', why: 'Y', sources: [source] }] });
  assert.match(partialWithItem.spec.lead, /Not every email was read; see Coverage and gaps\.$/);
  const done = build('delegated-inbox', { executive: 'Elena Ward', coverage: { read: 'All 12', complete: true } });
  assert.equal(done.spec.lead, 'Nothing needs Elena.');
  assert.equal(done.spec.leadAlert, false);
  throwsField(() => build('delegated-inbox', { executive: 'E', coverage: { read: 'x' } }), 'data.coverage.complete');
  throwsField(() => build('delegated-inbox', { executive: 'E', coverage: { read: 'x', complete: true }, needs_executive: [{ text: 'X', why: 'Y' }] }), 'data.needs_executive[0].sources');
  throwsField(() => build('delegated-inbox', { executive: 'E', coverage: { read: 'x', complete: true }, drafts: [{ text: 'X', sources: [source] }] }), 'data.drafts[0].draft');
  throwsField(() => build('delegated-inbox', { executive: 'E', coverage: { read: 'x', complete: true }, needs_executive: [{ text: 'X', why: 'Y', sources: [{ ...source, href: 'javascript:alert(1)' }] }] }), 'data.needs_executive[0].sources[0].href');
  const shown = page('delegated-inbox', { executive: 'E', coverage: { read: 'x', complete: true }, needs_executive: [{ text: 'X', why: 'Y' }] });
  assert.match(shown.problem, /name the email behind this item/);
});

test('commitments ledger: overdue first, inferred promises tagged and counted, done rows muted', () => {
  const data = {
    executive: 'Elena Ward',
    owed_by: [
      { text: 'Thank Priya', to: 'Priya', done: true },
      { text: 'Intro to the partnership lead', to: 'Ken', inferred: true },
      { text: 'Funding decision', to: 'The board', due: '2026-10-31' },
      { text: 'Comments on the plan', to: 'Directors', due_text: 'Oct 6 review', inferred: true },
      { text: 'Revised risk register', to: 'Board chair', made_in: 'Board pre-meeting', due: '2026-09-29' },
    ],
    owed_to: [{ text: 'Plan draft', from: 'Dana Reyes', due: '2026-10-02' }],
  };
  const b = build('commitments-ledger', data);
  assert.equal(b.spec.title, 'Elena’s commitments, Oct 5');
  assert.equal(b.spec.lead, 'Elena owes 1 overdue item: Revised risk register to Board chair, promised for Sep 29.');
  assert.match(b.spec.basis, /2 items are inferred from wording; check them\./);
  const grid = b.spec.blocks[0].blocks[0];
  assert.deepEqual(grid.rows.map((r) => r.cells[0].text), ['Revised risk register', 'Funding decision', 'Comments on the plan', 'Intro to the partnership lead', 'Thank Priya']);
  assert.deepEqual(grid.rows.map((r) => r.cells[3]), ['Overdue since Sep 29', 'Oct 31', 'Oct 6 review', 'No date set', 'Done']);
  const v = page('commitments-ledger', data);
  assert.match(v.html, /<tr class=" done"[ >]/);
  // Each commitment is a row the person can act on (Done, Move date, Hand off) when Marginalia shows it.
  assert.match(v.html, /<tr class=" done" data-kw="/);
  assert.match(v.html, /<span>Comments on the plan<\/span> <span class="mv-basis-tag">Inferred from wording; check<\/span>/);
  assert.equal(b.spec.blocks[0].fold.summary, '1 overdue · Revised risk register, to Board chair');
});

test('commitments ledger: the lead covers due today, overdue owed to them, all clear, and nothing found', () => {
  assert.equal(build('commitments-ledger', { executive: 'Elena Ward', owed_by: [{ text: 'Send notes', to: 'Ana', due: today }] }).spec.lead, 'Elena owes 1 item today. First: Send notes to Ana.');
  assert.equal(build('commitments-ledger', { executive: 'Elena Ward', owed_by: [{ text: 'A', to: 'B', due: '2026-10-20' }], owed_to: [{ text: 'Draft', from: 'Dana', due: '2026-10-01' }] }).spec.lead, 'Nothing Elena owes is overdue. 1 item owed to Elena is overdue; first: Draft from Dana.');
  const clear = build('commitments-ledger', { executive: 'Elena Ward', owed_by: [{ text: 'A', to: 'B', due: '2026-10-20' }] });
  assert.equal(clear.spec.lead, 'Nothing overdue either way. Elena has 1 open commitment; 0 items are owed to Elena.');
  assert.equal(clear.spec.leadAlert, false);
  assert.equal(build('commitments-ledger', { person: 'Elena Ward', period: 'September' }).spec.lead, 'No commitments found for September.');
  const late = build('commitments-ledger', { executive: 'Elena Ward', owed_by: [{ text: 'A', to: 'B', due: '2026-09-01' }, { text: 'C', to: 'D', due: '2026-09-20' }] });
  assert.equal(late.spec.lead, 'Elena owes 2 overdue items. Oldest: A to B, promised for Sep 1.');
  throwsField(() => build('commitments-ledger', { executive: 'E', owed_by: [{ text: 'A' }] }), 'data.owed_by[0].to');
  throwsField(() => build('commitments-ledger', { executive: 'E', owed_to: [{ text: 'A', from: 'B', due: 'soon' }] }), 'data.owed_to[0].due');
});

test('trip itinerary: days in order, what is not confirmed leads, statuses are checked', () => {
  const data = {
    traveller: 'Elena Ward', destination: 'Chicago', times_note: 'Times are Chicago time.',
    days: [
      { date: '2026-10-15', items: [{ time: '7:00 am', what: 'Breakfast', confirmation: 'Table', status: 'confirmed' }] },
      { date: '2026-10-14', items: [{ time: '9:15 am', what: 'Car', confirmation: 'CC 1', status: 'confirmed' }, { time: '7:00 pm', what: 'Dinner with the site leads', status: 'not_confirmed', note: 'Calling tomorrow.' }] },
    ],
    contacts: [{ who: 'Ray Dutton', role: 'Site lead', phone: '312-555-0173' }],
  };
  const b = build('trip-itinerary', data);
  assert.equal(b.spec.title, 'Chicago, Oct 14 to 15');
  assert.equal(b.spec.lead, '1 booking isn’t confirmed: Dinner with the site leads (Oct 14, 7:00 pm). Everything else has a confirmation.');
  assert.deepEqual(b.spec.blocks.map((x) => x.heading), ['Needs attention', 'Trip at a glance', 'Wed Oct 14', 'Thu Oct 15', 'Contacts']);
  assert.equal(b.spec.blocks[2].lede, 'Times are Chicago time.');
  assert.equal(b.spec.blocks[3].lede, undefined);
  assert.equal(b.spec.blocks[2].fold.summary, '2 items · 1 not confirmed');
  const v = page('trip-itinerary', data);
  assert.match(v.html, /<td>None yet<\/td><td><span class="pill alert">Not confirmed<\/span><\/td>/);
  assert.match(v.html, /<table class="mv-table"><thead><tr><th>Who<\/th>/);
  assert.equal(build('trip-itinerary', { ...data, days: [{ date: '2026-10-30', items: [{ time: '1', what: 'A', status: 'confirmed' }] }, { date: '2026-11-02', items: [{ time: '2', what: 'B', status: 'confirmed' }] }] }).spec.title, 'Chicago, Oct 30 to Nov 2');
  assert.equal(build('trip-itinerary', { ...data, days: [{ date: '2026-12-30', items: [{ time: '1', what: 'A', status: 'confirmed' }] }, { date: '2027-01-02', items: [{ time: '2', what: 'B', status: 'confirmed' }] }] }).spec.title, 'Chicago, Dec 30 to Jan 2, 2027');
  const ok = build('trip-itinerary', { ...data, days: [{ date: '2026-10-14', items: [{ time: '1', what: 'A', status: 'Confirmed' }] }] });
  assert.equal(ok.spec.lead, 'Everything is booked and confirmed.');
  assert.equal(ok.spec.title, 'Chicago, Oct 14');
  const two = build('trip-itinerary', { ...data, days: [{ date: '2026-10-14', items: [{ time: '1', what: 'Hotel', status: 'waitlisted' }, { time: '2', what: 'Car', status: 'cancelled' }] }] });
  assert.equal(two.spec.lead, '2 bookings need attention. First: Hotel (Oct 14, 1), waitlisted.');
  assert.equal(two.spec.blocks[2].fold.summary, '2 items · 2 need attention');
  throwsField(() => build('trip-itinerary', { ...data, days: [{ date: '2026-10-14', items: [{ time: '1', what: 'A', status: 'maybe' }] }] }), 'data.days[0].items[0].status');
  throwsField(() => build('trip-itinerary', { ...data, days: [{ date: '2026-10-14', items: [{ time: '1', what: 'A', status: 'confirmed' }] }, { date: '2026-10-14', items: [{ time: '2', what: 'B', status: 'confirmed' }] }] }), 'data.days[1].date');
  throwsField(() => build('trip-itinerary', { ...data, days: [] }), 'data.days');
  throwsField(() => build('trip-itinerary', { ...data, days: [{ date: '2026-10-14', items: [] }] }), 'data.days[0].items');
  throwsField(() => build('trip-itinerary', { destination: 'X', days: data.days }), 'data.traveller');
});

test('stakeholder card: relationship context only, by name, with what waits on us leading', () => {
  const data = {
    person: 'Marcus Hale', occasion: 'before lunch on Oct 6',
    who: [{ label: 'Role', value: 'VP, Partnerships', source: 'Marcus’s email signature' }, { label: 'Met', value: 'Jun 18', source: 'from Elena’s notes' }],
    open_items: [{ text: 'Renewal', status: 'With Legal', waiting_on: 'none', when: 'Expires Dec 31' }, { text: 'Co-present in February?', status: 'No reply yet', waiting_on: 'us', since: '2026-09-10' }],
    unknowns: [{ question: 'Not known: whether scope changes', detail: 'Ask directly.' }],
    history: [{ date: '2026-09-30', what: 'Asked about renewal', source: 'Email' }, { date: '2025-03-04', what: 'Agreement signed', source: 'Agreement' }],
    told_us: [{ text: 'Prefers a short agenda', source: 'email, Jun 10' }],
  };
  const b = build('stakeholder-card', data);
  assert.equal(b.spec.title, 'Marcus Hale, before lunch on Oct 6');
  assert.equal(b.spec.lead, '1 item waits on us. First: Co-present in February?');
  assert.deepEqual(b.spec.blocks.filter((x) => x.kind === 'section').map((x) => x.heading), ['Who Marcus is', 'What’s open between you', 'Not known', 'Past contact', 'What Marcus has told us']);
  const v = page('stakeholder-card', data);
  assert.doesNotMatch(v.html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, ''), /\b(he|him|his|she|her|hers)\b/i, 'no pronouns are guessed for the person');
  assert.match(v.html, /<span class="mv-basis-tag">From Marcus’s email signature<\/span>/);
  assert.match(v.html, /<span class="mv-basis-tag">From Elena’s notes<\/span>/);
  assert.match(v.html, /<span class="mv-callout-label">Not known: whether scope changes<\/span>/);
  assert.doesNotMatch(v.html, /mv-callout alert/, 'context unknowns are not alarms');
  assert.match(v.html, /<p class="note">Relationship context only: what was said and agreed, with sources\. This card doesn’t rate or judge the person\.<\/p>/);
  assert.match(v.html, /Latest: Asked about renewal \(Sep 30\)/);
  assert.match(v.html, /<td class="mv-when" style="white-space:nowrap">Mar 4, 2025<\/td>/);
  assert.match(v.html, /<td class="mv-when" style="white-space:nowrap">Waiting since Sep 10<\/td>/);
  const led = A.buildArtifact({ artifact: 'stakeholder-card', lead: 'Listen; don’t commit to terms.', data: { person: 'Marcus Hale', today } });
  assert.equal(led.spec.lead, 'Listen; don’t commit to terms.');
  assert.equal(build('stakeholder-card', { person: 'Marcus Hale' }).spec.lead, 'Nothing is open with Marcus.');
});

test('stakeholder card: ratings, scores and mood of the person are refused', () => {
  for (const key of ['rating', 'Score', 'sentiment', 'personality', 'mood']) {
    throwsField(() => build('stakeholder-card', { person: 'Marcus Hale', [key]: 'x' }), `data.${key}`);
  }
  throwsField(() => build('stakeholder-card', { person: 'M', open_items: [{ text: 'x', waiting_on: 'boss' }] }), 'data.open_items[0].waiting_on');
  throwsField(() => build('stakeholder-card', { person: 'M', history: [{ date: 'June', what: 'x' }] }), 'data.history[0].date');
});

test('a grid section with a row that needs the reader opens and says what it holds', () => {
  const spec = A.applyDisclosure({ title: 't', source: 's', blocks: [
    { kind: 'section', heading: 'Calm', blocks: [{ kind: 'list', items: [{ text: 'a' }] }] },
    { kind: 'section', heading: 'Urgent', blocks: [{ kind: 'grid', columns: [{ label: 'What' }], rows: [{ cells: ['Fix it'], alert: true }, { cells: ['Later'] }, { cells: ['Old'], alert: true, done: true }] }] },
  ] }, today);
  assert.equal(spec.blocks[0].fold.open, false);
  assert.equal(spec.blocks[1].fold.open, true);
  assert.equal(spec.blocks[1].fold.summary, '3 items, 1 to check · Fix it');
  const md = A.reportSpecToMarkdown({ title: 't', source: 's', blocks: [{ kind: 'grid', columns: [{ label: 'A|B' }, { label: 'C' }], rows: [{ cells: [{ text: 'x', sub: 'y', tag: { text: 'z' } }] }] }, { kind: 'grid', columns: [{ label: 'A' }], rows: [], empty: 'None.' }] });
  assert.match(md, /\| A\\\|B \| C \|/);
  assert.match(md, /\| x \(y\) _\(z\)_ \|  \|/);
  assert.match(md, /None\./);
});

test('issue panels without the new fields render exactly as before', () => {
  const html = A.renderReportPage({ title: 't', source: 's', blocks: [{ kind: 'issue', heading: 'H', tags: ['T'], explanation: 'E' }] });
  assert.match(html, /<span class="mv-issue-tags"><span class="pill">T<\/span><\/span>/);
  assert.match(html, /<div class="mv-issue-body"><div class="mv-issue-part"><span class="mv-kicker">The issue<\/span><p>E<\/p><\/div><\/div>/);
  const note = A.renderReportPage({ title: 't', source: 's', blocks: [{ kind: 'note', text: 'N' }] });
  assert.match(note, /<aside class="mv-callout"><p>N<\/p><\/aside>/);
});
