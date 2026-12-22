import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Read-only calendar scan of exported .ics files: recurring meetings
// expanded with their exceptions, and gaps reported rather than guessed.
const bundlePath = path.resolve('.calendarFiles.test.cjs');
await esbuild.build({ entryPoints: ['src/services/calendarFiles.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, logLevel: 'silent' });
const require = createRequire(import.meta.url);
const C = require(bundlePath);
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-cal-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(dir, { recursive: true, force: true }); });

const ics = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Microsoft Corporation//Outlook 16.0//EN
BEGIN:VTIMEZONE
TZID:Eastern Standard Time
BEGIN:STANDARD
DTSTART:16011104T020000
RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=11
TZOFFSETFROM:-0400
TZOFFSETTO:-0500
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010311T020000
RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3
TZOFFSETFROM:-0500
TZOFFSETTO:-0400
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:one-on-one-ana
SUMMARY:1:1 Ana
DTSTART;TZID=Eastern Standard Time:20260907T100000
DTEND;TZID=Eastern Standard Time:20260907T103000
RRULE:FREQ=WEEKLY;BYDAY=MO
EXDATE;TZID=Eastern Standard Time:20260921T100000
ORGANIZER:mailto:dana@example.com
ATTENDEE:mailto:ana@example.com
END:VEVENT
BEGIN:VEVENT
UID:one-on-one-ana
RECURRENCE-ID;TZID=Eastern Standard Time:20260928T100000
SUMMARY:1:1 Ana (moved)
DTSTART;TZID=Eastern Standard Time:20260929T140000
DTEND;TZID=Eastern Standard Time:20260929T143000
END:VEVENT
BEGIN:VEVENT
UID:board
SUMMARY:Board pre-read
DTSTART:20261002T150000Z
DTEND:20261002T160000Z
END:VEVENT
BEGIN:VEVENT
UID:later
SUMMARY:Next month
DTSTART:20261115T150000Z
DTEND:20261115T160000Z
END:VEVENT
END:VCALENDAR
`;

test('weekly meetings expand with exceptions; cancelled dates drop; out-of-range events are left out', async () => {
  const file = path.join(dir, 'calendar.ics');
  await writeFile(file, ics);
  const out = await C.scanCalendar({ inputPath: dir, start: '2026-09-14', end: '2026-10-04', timezone: 'America/New_York' });
  assert.equal(out.filesRead, 1);
  assert.deepEqual(out.occurrences.map((o) => `${o.day} ${o.summary}`), [
    '2026-09-14 1:1 Ana',
    '2026-09-29 1:1 Ana (moved)',
    '2026-10-02 Board pre-read',
  ]);
  assert.equal(out.occurrences[0].recurring, true);
  assert.deepEqual(out.occurrences[0].attendees, ['ana@example.com']);
  assert.equal(out.complete, true);
});

test('a broken file is a gap, not an error, and dates must be valid', async () => {
  await writeFile(path.join(dir, 'broken.ics'), 'not a calendar');
  const out = await C.scanCalendar({ inputPath: dir, start: '2026-09-14', end: '2026-10-04', timezone: 'UTC' });
  assert.equal(out.complete, false);
  assert.match(out.gaps[0].reason, /Not a readable calendar file/);
  await assert.rejects(() => C.scanCalendar({ inputPath: dir, start: '2026-10-05', end: '2026-10-01', timezone: 'UTC' }), /valid inclusive/);
});

test('all-day events keep their date; an empty folder and a bad time zone are reported plainly', async () => {
  const sub = path.join(dir, 'allday');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(sub);
  await writeFile(path.join(sub, 'leave.ics'), 'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:leave\nSUMMARY:Ana out\nDTSTART;VALUE=DATE:20261012\nDTEND;VALUE=DATE:20261017\nEND:VEVENT\nEND:VCALENDAR\n');
  const out = await C.scanCalendar({ inputPath: sub, start: '2026-10-12', end: '2026-10-12', timezone: 'Asia/Tokyo' });
  assert.deepEqual(out.occurrences.map((o) => [o.day, o.allDay, o.summary]), [['2026-10-12', true, 'Ana out']]);
  const empty = path.join(dir, 'empty');
  await mkdir(empty);
  const none = await C.scanCalendar({ inputPath: empty, start: '2026-10-01', end: '2026-10-02', timezone: 'UTC' });
  assert.equal(none.complete, false);
  assert.match(none.gaps[0].reason, /No .ics calendar files/);
  await assert.rejects(() => C.scanCalendar({ inputPath: sub, start: '2026-10-01', end: '2026-10-02', timezone: 'Mars/Base' }), /not a time zone name/);
});
