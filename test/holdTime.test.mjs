import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// "Hold time" on a page row: a one-hour invite the person's own calendar app opens. Nothing is booked until they save it there.
const dir = await mkdtemp(path.join(tmpdir(), 'hold-time-'));
await esbuild.build({ entryPoints: [path.resolve('src/services/holdTime.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'h.cjs'), logLevel: 'silent' });
const { holdTimeSlot, holdTimeIcs } = createRequire(import.meta.url)(path.join(dir, 'h.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('the hold goes on the working day before the due date, else the next free hour', () => {
  // Friday 30 Oct 2026, 10:20.
  const now = new Date(2026, 9, 30, 10, 20);
  assert.deepEqual(holdTimeSlot('2026-11-04', now), { date: '2026-11-03', start: '09:00', end: '10:00' });
  assert.deepEqual(holdTimeSlot('2026-11-02', now), { date: '2026-10-30', start: '11:00', end: '12:00' }, 'Monday due: the working day before is today, so the next hour');
  assert.deepEqual(holdTimeSlot('2026-10-29', now), { date: '2026-10-30', start: '11:00', end: '12:00' }, 'overdue: the next hour today');
  assert.deepEqual(holdTimeSlot('2026-10-30', new Date(2026, 9, 30, 17, 30)), { date: '2026-11-02', start: '09:00', end: '10:00' }, 'after hours: next working morning');
  assert.deepEqual(holdTimeSlot('', now), { date: '2026-10-30', start: '11:00', end: '12:00' });
});

test('the invite is a valid calendar file that names the work and says nothing is booked', () => {
  const ics = holdTimeIcs({ title: 'Review: Water security paper', who: 'Lee', due: '2026-10-31', page: 'Paper review tracker' }, new Date(2026, 9, 30, 10, 20));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nEND:VCALENDAR\r\n$/);
  assert.match(ics, /\r\nDTSTART:20261030T110000\r\n/);
  assert.match(ics, /\r\nDTEND:20261030T120000\r\n/);
  assert.match(ics.replace(/\r\n /g, ''), /\r\nSUMMARY:Time for: Review: Water security paper \(Lee\)\r\n/);
  // Long lines are folded (CRLF + space) as RFC 5545 requires; read them unfolded.
  assert.match(ics.replace(/\r\n /g, ''), /DESCRIPTION:Due Oct 31\. From Paper review tracker in Marginalia\..*nothing is booked/);
  assert.doesNotMatch(ics, /ATTENDEE|ORGANIZER|METHOD:REQUEST/, 'a hold for the person only; it invites nobody');
  assert.match(holdTimeIcs({ title: 'a, b; c\nd' }, new Date(2026, 9, 30, 10)), /SUMMARY:Time for: a\\, b\\; c\\nd/);
});

test('every line is at most 75 octets', () => {
  const ics = holdTimeIcs({ title: 'A very long paper title that goes on and on about water security in the twenty-first century', page: 'Paper review tracker' }, new Date(2026, 9, 30, 10));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
});
