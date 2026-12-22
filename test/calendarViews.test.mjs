import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The shared calendar (src/agent/viz/calendar.ts): seven views from one
// renderer, the view that fits the dates, double-booking, and every place
// that shows a schedule using it — pages, the gallery and the suite bundle.
const dir = await mkdtemp(path.join(tmpdir(), 'calendar-views-'));
const entry = path.join(dir, 'entry.ts');
const bundle = path.join(dir, 'c.cjs');
await writeFile(entry, [
  `export * from ${JSON.stringify(path.resolve('src/agent/viz/calendar.ts'))};`,
  `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`,
  `export { readCalendarItems } from ${JSON.stringify(path.resolve('src/agent/viz/artifacts.ts'))};`,
].join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const C = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

const today = '2026-10-05'; // a Monday
// Most cases pin the 24-hour, Monday-first look (still a setting); the defaults have their own test.
const ISO = { clock: '24h', weekStartsOn: 'monday' };
const page = (artifact, data) => {
  const out = C.buildVersion({ value: { artifact, basis: { read: ['Test fixture'] }, data: { today, ...data } } });
  assert.equal(out.ok, true, JSON.stringify(out));
  return out.version;
};

test('the view fits the dates: day, work week, week, 2 weeks, month, quarter, year', () => {
  const v = (...dates) => C.calendarView(dates.map((date) => ({ date })));
  assert.equal(v('2026-10-05'), 'day');
  assert.equal(v('2026-10-05', '2026-10-09'), 'workweek');
  assert.equal(v('2026-10-05', '2026-10-10'), 'week');
  assert.equal(v('2026-10-05', '2026-10-16'), 'fortnight');
  assert.equal(v('2026-10-01', '2026-10-30'), 'month');
  assert.equal(v('2026-12-20', '2027-01-10'), 'month', 'a span across a month end stays a month');
  assert.equal(v('2026-10-01', '2026-12-15'), 'quarter');
  assert.equal(v('2026-01-10', '2026-11-30'), 'year');
  assert.equal(v(), 'month');
});

test('clock times read the common ways and refuse the rest', () => {
  assert.equal(C.clockMinutes('09:30'), 570);
  assert.equal(C.clockMinutes('9:30 AM'), 570);
  assert.equal(C.clockMinutes('2pm'), 840);
  assert.equal(C.clockMinutes('12:15 a.m.'), 15);
  assert.equal(C.clockMinutes('Afternoon'), undefined);
  assert.equal(C.clockMinutes('25:00'), undefined);
  assert.equal(C.clockMinutes('9'), undefined, 'a bare number is not a time');
});

const ITEMS = [
  { date: '2026-10-05', start: '09:00', end: '10:00', label: 'Budget review', kind: 'meeting' },
  { date: '2026-10-05', start: '09:30', end: '10:30', label: 'Vendor call', kind: 'meeting' },
  { date: '2026-10-05', label: 'Send Q4 inputs', kind: 'due', target: 'row-1' },
  { date: '2026-10-07', start: '14:00', label: 'Board prep', kind: 'meeting', flag: true, note: 'Pre-read not arrived' },
  { date: '2026-10-10', label: 'Out', kind: 'away' },
  { date: '2026-12-01', label: 'Plan due', kind: 'due' },
];

test('one renderer draws all seven views, each with its own pages, and opens in the one asked for', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS, view: 'week' });
  for (const v of C.CALENDAR_VIEWS) assert.match(html, new RegExp(`<div class="mv-cal-view" data-view="${v}"${v === 'week' ? '>' : ' hidden>'}`), v);
  for (const name of ['Day', 'Work week', 'Week', '2 weeks', 'Month', 'Quarter', 'Year']) assert.match(html, new RegExp(`data-cal-view="[a-z]+" aria-pressed="(true|false)"( class="on")?>${name}<`), name);
  assert.match(html, /data-view="week" data-anchor="2026-10-05"/);
  // Detail falls with the span: full notes in the day view, counts in the quarter, squares in the year.
  assert.match(html, /mv-cal-ev-note"> · Pre-read not arrived/);
  assert.match(html, /<span class="mv-cal-n">3<\/span>/);
  assert.match(html, /mv-cal-y/);
  assert.match(html, /data-from="2026-01-01" data-to="2026-12-31"/);
  // Only some views offered: the switcher shows just those.
  const two = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS, views: ['day', 'month'] });
  assert.doesNotMatch(two, /data-view="quarter"/);
  assert.match(two, /data-cal-view="month"/);
});

test('overlapping meetings are double-booked and carry the accent; side by side in lanes', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS, view: 'day' });
  assert.match(html, /Budget review \(double-booked\)/);
  assert.match(html, /mv-cal-ev-flag">Double-booked/);
  assert.match(html, /left:50\.00%;width:50\.00%/, 'the second meeting sits in the second lane');
  assert.match(html, /overdue or due today, double-booked, needs you/);
  const why = C.calendarAttention(ITEMS, today).map((a) => `${a.item.label}:${a.why}`);
  assert.deepEqual(why, ['Send Q4 inputs:due today', 'Budget review:double-booked', 'Vendor call:double-booked', 'Board prep:needs you']);
  // A done meeting can't clash.
  assert.equal(C.calendarAttention([ITEMS[0], { ...ITEMS[1], done: true }], today).length, 0);
});

// Lanes (docs/template-design): an optional town hall sent to 312 people that
// overlaps a meeting the person is needed in must not turn either one red.
const DAY = [
  { date: '2026-10-05', start: '11:00', end: '12:00', label: 'Draft review (you present)', kind: 'meeting' },
  { date: '2026-10-05', start: '11:30', end: '12:45', label: 'Town hall', kind: 'meeting', lane: 'copied', note: '312 invited' },
  { date: '2026-10-05', start: '14:00', end: '14:30', label: 'One-on-one with Sam', kind: 'meeting' },
  { date: '2026-10-05', start: '15:00', end: '15:15', label: 'Interagency working group on vendor data-sharing standards and the Q1 review cadence', kind: 'meeting' },
  { date: '2026-10-05', label: 'Vendor-risk assessment to Marcus', kind: 'due' },
  { date: '2026-10-05', label: 'Newsletter deadline', kind: 'due', lane: 'copied' },
  { date: '2026-10-07', start: '15:00', end: '16:00', label: 'Vendor webinar', kind: 'meeting', lane: 'copied', flag: true },
];

test('copied items are hatched and grey: never the accent, never double-booked, and can be hidden', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: DAY, view: 'day' });
  assert.doesNotMatch(html, /double-booked/i, 'an optional large-list meeting does not double-book a needed one');
  assert.match(html, /class="mv-cal-ev mv-cal-meeting copied[^"]*" data-kind="meeting" data-lane="copied"/);
  assert.match(html, /Town hall \(copied or optional\)/);
  assert.match(html, /data-cal-lane="copied">Copied or lists</);
  assert.match(html, /mv-cal-key copied/);
  const why = C.calendarAttention(DAY, today).map((a) => `${a.item.label}:${a.why}`);
  assert.deepEqual(why, ['Vendor-risk assessment to Marcus:due today'], 'copied due dates and flags do not lead the page');
  // Two needed meetings still clash, whatever else is copied.
  const both = [...DAY, { date: '2026-10-05', start: '11:15', end: '11:45', label: 'Budget call', kind: 'meeting' }];
  assert.deepEqual(C.calendarAttention(both, today).filter((a) => a.why === 'double-booked').map((a) => a.item.label), ['Draft review (you present)', 'Budget call']);
  assert.match(C.calendarText({ items: DAY }), /Town hall \(copied or optional\)/);
  assert.doesNotMatch(C.calendarText({ items: DAY }), /Vendor webinar \(needs you\)/);
  // No copied items: no extra filter, no extra key.
  assert.doesNotMatch(C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS }), /data-cal-lane|mv-cal-key copied/);
});

test('the same answers as kw_render.py on the shared cases (no Python needed in Marginalia)', async (t) => {
  const file = path.resolve('../knowledge-work-plugin-suite/knowledge-work/scripts/calendar_parity_cases.json');
  if (!existsSync(file)) return t.skip('needs the knowledge-work suite source next to this checkout');
  const cases = JSON.parse(await readFile(file, 'utf8'));
  for (const c of cases.cases) {
    const items = C.readCalendarItems(c.items, 'items');
    assert.deepEqual(C.calendarAttention(items, cases.today).map((a) => [a.item.label, a.why]), c.expect, c.name);
  }
  assert.throws(() => C.readCalendarItems([{ date: '2026-10-05', label: 'a', lane: 'boss' }], 'items'), /items\[0\]\.lane/);
  assert.deepEqual(C.readCalendarItems([{ date: '2026-10-05', label: 'a', lane: 'Your team' }, { date: '2026-10-05', label: 'b', lane: 'CC' }], 'items').map((i) => i.lane), ['team', 'copied']);
});

test('labels stay readable: title first, time only when there is room, one line at least, full text on hover', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: DAY, view: 'day' });
  // A 15-minute meeting gets one readable line (26px of a 56px hour), title first, no time, ends in "…".
  const short = /<div class="mv-cal-ev mv-cal-meeting" data-kind="meeting" style="([^"]+)" title="([^"]+)"><span class="mv-cal-ev-in">Interagency/.exec(html);
  assert.ok(short, 'one-line event: no "wrap" class, starts with its title');
  const hours = 10; // 08:00 to 18:00
  assert.match(short[1], new RegExp(`height:${((26 / (hours * 56)) * 100).toFixed(2)}%`));
  assert.equal(short[2], '15:00–15:15 Interagency working group on vendor data-sharing standards and the Q1 review cadence');
  // An hour-long meeting wraps, clamps to the lines that fit, and shows its time after the title.
  // Only whole lines show (the inner box clamps), so no half-cut line peeks out below.
  assert.match(html, /<span class="mv-cal-ev-in wrap" style="-webkit-line-clamp:2">Draft review \(you present\) <span class="mv-cal-ev-time">11:00–12:00/);
  // In a narrow column the reason comes before the time, so it survives the cut.
  const clash = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS, view: 'workweek' });
  assert.match(clash, /Budget review <span class="mv-cal-ev-flag">Double-booked<\/span> <span class="mv-cal-ev-time">09:00–10:00/);
  // Month cells: title, then time; two lines; whole text on hover.
  const month = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: DAY, view: 'month' });
  assert.match(month, /title="11:00 Meeting: Draft review \(you present\)">Draft review \(you present\) · 11:00</);
  assert.match(month, /<li class="mv-cal-more">\+3 more<\/li>/);
  assert.match(C.CALENDAR_CSS, /\.mv-cal li\{[^}]*-webkit-line-clamp:2/);
});

test('folded day: one line of meetings and open time, a short agenda, and Expand opens the views', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: DAY, views: ['day', 'workweek', 'month'], collapsed: 'day' });
  assert.match(html, /class="mv-calendar mv-cal-folded"[^>]*data-collapsed="true"/);
  assert.match(html, /<strong>Today<\/strong> <span>· 3 meetings you are needed in, 1 optional · 7 h 15 m open between 08:00 and 17:00<\/span>/);
  assert.match(html, /data-cal-toggle aria-expanded="false" aria-controls="(mv-cal-full-\d+)">Expand<\/button>/);
  const id = /aria-controls="(mv-cal-full-\d+)"/.exec(html)[1];
  assert.match(html, new RegExp(`<div class="mv-cal-full" id="${id}" hidden>`), 'the views wait behind Expand');
  // The needed meeting holds 11:00–12:00; the copied town hall shows only where it is alone.
  assert.match(html, /mv-cal-seg meet" style="flex:60 1 0" title="11:00–12:00 Draft review \(you present\)"/);
  assert.match(html, /mv-cal-seg copied" style="flex:45 1 0" title="12:00–12:45 Town hall \(copied or optional\) — 312 invited">Town hall</);
  assert.match(html, /mv-cal-seg open" style="flex:180 1 0" title="08:00–11:00 open">08:00–11:00 open</);
  // Agenda: dated items first, full titles, why in words.
  assert.match(html, /<ul class="mv-cal-agenda"><li class="mv-cal-due hot"[^>]*><span class="mv-cal-ag-time">Due<\/span><span class="mv-cal-ag-text"><span class="mv-cal-bang"><span aria-hidden="true">!<\/span><span class="mv-cal-sr">Needs you: <\/span><\/span> Vendor-risk assessment to Marcus · due today</);
  // "!" marks what needs the reader wherever items are listed, so colour is never the only cue; copied items never get it.
  const month = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: DAY, view: 'month' });
  assert.match(month, /title="Due: Vendor-risk assessment to Marcus"><span class="mv-cal-bang">/);
  assert.doesNotMatch(month, /mv-cal-bang">[^]{0,120}Newsletter deadline/);
  assert.match(html, /Interagency working group on vendor data-sharing standards and the Q1 review cadence</);
  assert.match(html, /Newsletter deadline \(copied or optional\)</);
  assert.doesNotThrow(() => new Function(C.CALENDAR_SCRIPT));
  // A quiet day says so.
  assert.match(C.renderCalendar({ kind: 'calendar', today, ...ISO, items: [], collapsed: 'day' }), /No meetings you are needed in · 9 h open between 08:00 and 17:00.*Nothing on this day\./);
});

test('folded week: five cells with counts and titles; copied items are counted, not shown', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: DAY, collapsed: 'week' });
  assert.match(html, /<strong>Week of Oct 5<\/strong> <span>· 4 items Monday to Friday, 1 needs you · 3 copied or optional not shown<\/span>/);
  assert.equal((html.match(/class="mv-cal-wcell[ "]/g) || []).length, 5);
  assert.match(html, /mv-cal-wcell hot today"><p class="mv-cal-wcell-head"><span>Today<\/span><span class="mv-cal-wcell-n" aria-label="4 items">4</);
  assert.match(html, /\+1 more/);
  assert.doesNotMatch(html.split('mv-cal-full')[0], /Vendor webinar/, 'copied items stay out of the cells');
});

test('by default weeks start on Sunday and times read as 12-hour; the work week stays Monday to Friday', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, items: DAY, views: ['day', 'workweek', 'week', 'month'], view: 'month' });
  assert.match(html, /<thead><tr><th scope="col">Sun<\/th><th scope="col">Mon<\/th>/, 'month grid starts on Sunday');
  assert.match(html, /data-view="week">?[^]*?data-from="2026-10-04" data-to="2026-10-10"/, 'week view runs Sunday to Saturday');
  assert.match(html, /<p class="mv-cal-cap">Work week of Oct 5<\/p>/, 'the work week still starts Monday');
  assert.match(html, />11:00 AM–12:00 PM</, 'a range across noon names both halves');
  assert.match(html, />3:00–3:15 PM|title="3:00–3:15 PM /, 'a range inside one half names it once');
  assert.match(html, /<span[^>]*>8 AM<\/span>/, 'hour labels');
  assert.match(html, /Draft review \(you present\) · 11:00 AM</);
  const folded = C.renderCalendar({ kind: 'calendar', today, items: DAY, collapsed: 'day' });
  assert.match(folded, /7 h 15 m open between 8:00 AM and 5:00 PM/);
  assert.match(folded, /title="8:00–11:00 AM open">8:00–11:00 AM open</);
  assert.match(folded, /<span class="mv-cal-ag-time">2:00 PM<\/span>/);
  // Monday-first and 24-hour on request.
  const iso = C.renderCalendar({ kind: 'calendar', today, items: DAY, view: 'month', clock: '24h', weekStartsOn: 'monday' });
  assert.match(iso, /<thead><tr><th scope="col">Mon<\/th>/);
  assert.match(iso, /One-on-one with Sam · 14:00|Draft review \(you present\) · 11:00</);
});

test('every busy day has one panel, reachable from any view, with a jump to the day view', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS });
  assert.equal((html.match(/class="mv-cal-panel" id="mv-cal-panel-2026-10-05"/g) || []).length, 1);
  assert.match(html, /data-cal-goto="day" data-date="2026-10-05">Day view/);
  assert.match(html, /<a href="#row-1" class="mv-jump">Due: Send Q4 inputs<\/a>/);
  assert.match(C.calendarText({ items: ITEMS }), /- 2026-10-05 09:00–10:00: meeting — Budget review/);
});

test('a calendar page leads with what needs the reader; schedules on a generic page become a calendar', () => {
  const v = page('calendar', { title: 'Next two weeks', items: ITEMS, view: '2 weeks' });
  assert.match(v.html, /4 items need you\. First: Send Q4 inputs \(due today, Oct 5\)/);
  assert.match(v.html, /data-view="fortnight"/);
  const g = page('weekly-plan', { meetings: [{ date: '2026-10-06', time: '10:00', title: 'Standup' }, { date: '2026-10-08', time: '11:00', title: 'Review' }] });
  assert.match(g.html, /class="mv-calendar" data-view="workweek"/);
  const quiet = page('calendar', { items: [{ date: '2026-10-08', label: 'Review', kind: 'meeting', start: '11:00' }] });
  assert.match(quiet.html, /1 item on Oct 8\. Nothing is overdue or double-booked\./);
});

test('the day-ahead brief shows the day on a time grid and names double-booking in the lead', () => {
  const v = page('day-ahead-brief', { executive: 'Avery Chen', date: '2026-10-06', meetings: [
    { start: '09:00', end: '10:00', title: 'Budget review' },
    { start: '09:30', end: '10:00', title: 'Vendor call' },
    { start: '13:00', end: '13:30', title: 'Hiring sync' },
  ] });
  assert.match(v.html, /The day at a glance/);
  assert.match(v.html, /data-view="day" data-anchor="2026-10-06"/);
  assert.match(v.html, /Budget review and Vendor call overlap at 09:00/);
});

test('the gallery and the suite bundle carry the same renderer, with a card for every view', async () => {
  const gallery = await readFile('assets/visual-gallery.html', 'utf8');
  for (const id of ['cal_day', 'cal_workweek', 'cal_week', 'cal_fortnight', 'cal_month', 'cal_quarter', 'cal_year']) assert.match(gallery, new RegExp(`^\\s*\\['${id}',`, 'm'), id);
  const bundled = await readFile('docs/report-design/vendor/calendar-views.js', 'utf8');
  assert.ok(gallery.includes(bundled.trim()), 'the gallery inlines the current bundle; run npm run calendar');
  const suite = path.resolve('../knowledge-work-plugin-suite/knowledge-work/assets/calendar-views.js');
  if (!existsSync(suite)) return;
  assert.equal(await readFile(suite, 'utf8'), bundled, 'the suite carries the current bundle; run npm run calendar');
});

test('the calendar script and every page script parse (a syntax slip breaks every page)', () => {
  assert.doesNotThrow(() => new Function(C.CALENDAR_SCRIPT));
  assert.equal(typeof new Function(`return ${C.CALENDAR_WIRE}`)(), 'function');
  const v = page('calendar', { items: ITEMS });
  const scripts = [...v.html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length > 0);
  for (const js of scripts) assert.doesNotThrow(() => new Function(js));
});

test('renders with plain Marginalia: no analysis runtime, no D3, and the opening view shows before any script runs', () => {
  const html = C.renderCalendar({ kind: 'calendar', today, ...ISO, items: ITEMS });
  const open = /<div class="mv-cal-view" data-view="([a-z]+)">(<div class="[^"]+"[^>]*>)/.exec(html);
  assert.ok(open, 'one view is visible without script');
  assert.doesNotMatch(open[2], / hidden>/, 'its opening page is visible without script');
  assert.doesNotMatch(html, /d3\.|<script/, 'the calendar markup needs no chart library and carries no script of its own');
  assert.ok(/@media print\{.*\.mv-cal-page\[hidden\],\.mv-cal-month\[hidden\]/.test(C.CALENDAR_CSS), 'print shows every page of the open view');
});

test('every page with 3+ open dated rows across 2+ days gets them on a calendar, once', () => {
  const d = (n) => `2026-10-${String(n).padStart(2, '0')}`;
  const three = [{ text: 'A', due: d(3), source: 'x' }, { text: 'B', due: d(6), source: 'x' }, { text: 'C', due: d(9), source: 'x' }];
  for (const [type, data] of [
    ['actions', { items: three }],
    ['commitments-ledger', { executive: 'Avery', owed_by: [{ text: 'A', to: 'Dana', due: d(3) }, { text: 'B', to: 'Lee', due: d(7) }], owed_to: [{ text: 'C', from: 'Sam', due: d(8) }], method: ['x'] }],
    ['handoff', { from: 'Me', to: 'Sam', open_items: three }],
    ['meeting-close', { meeting: 'M', actions: three }],
  ]) {
    const v = page(type, data);
    assert.equal((v.html.match(/class="mv-calendar"/g) || []).length, 1, type);
    assert.match(v.html, /On the calendar/, type);
  }
  assert.doesNotMatch(page('actions', { items: three.slice(0, 2) }).html, /class="mv-calendar"/, 'two rows: no calendar');
  assert.doesNotMatch(page('actions', { items: three.map((x) => ({ ...x, due: d(6) })) }).html, /class="mv-calendar"/, 'one day: no calendar');
  const morning = page('morning-rollup', { level: 'individual contributor', due_outs: three }).html;
  assert.equal((morning.match(/class="mv-calendar(?:\s|\")/g) || []).length, 1, 'a page with its own calendar gets no second one');
  assert.match(morning, /class="mv-calendar mv-cal-folded"[^>]*data-view="day"/);
});
