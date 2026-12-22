import { toText } from './toText';
import { readdir, readFile, stat } from 'fs/promises';
import path from 'path';
import ICAL from 'ical.js';

import { t as i18nT } from '../i18n/t';
/**
 * Read-only calendar scan of exported .ics files (Outlook and Google both
 * export them), for a date range: one-on-ones today, deadlines this week,
 * what happened while someone was out. Recurring meetings are expanded
 * with their exceptions (moved or cancelled occurrences); anything that
 * can't be expanded or parsed is reported as a gap, never guessed.
 */

export interface CalendarScanArgs {
  /** One .ics file or a folder of them. */
  inputPath: string;
  start: string;
  end: string;
  timezone: string;
}

export interface Occurrence {
  file: string;
  uid: string | null;
  summary: string;
  start: string;
  end: string | null;
  day: string;
  allDay: boolean;
  location: string | null;
  organizer: string | null;
  attendees: string[];
  recurring: boolean;
  status: string | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_FILES = 500;
const MAX_PER_EVENT = 1000;

function emailOf(value: unknown): string {
  return toText(value ?? '').replace(/^mailto:/i, '');
}

export async function scanCalendar(args: CalendarScanArgs) {
  if (!DAY.test(args.start) || !DAY.test(args.end) || args.start > args.end) throw new Error(i18nT('Use a valid inclusive start/end date range (YYYY-MM-DD).'));
  let dayFormat: Intl.DateTimeFormat;
  try {
    dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: args.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    throw new Error(i18nT("\"{0}\" is not a time zone name; use one like America/New_York or UTC.", args.timezone));
  }
  const dayOf = (d: Date) => {
    const parts = dayFormat.formatToParts(d);
    const part = (t: string) => parts.find((p) => p.type === t)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  const target = path.resolve(args.inputPath);
  const files: string[] = [];
  const gaps: { path: string; reason: string }[] = [];
  if ((await stat(target)).isDirectory()) {
    const walk = async (dir: string) => {
      for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        if (files.length >= MAX_FILES) return;
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(p);
        else if (entry.isFile() && /\.ics$/i.test(entry.name)) files.push(p);
      }
    };
    await walk(target);
    if (files.length >= MAX_FILES) gaps.push({ path: target, reason: i18nT("Stopped after {0} calendar files.", MAX_FILES) });
  } else {
    files.push(target);
  }
  // Pad the window by a day each side so time-zone shifts can't drop an
  // event; the exact day check below uses the requested time zone.
  const windowStart = new Date(Date.parse(`${args.start}T00:00:00Z`) - 86_400_000);
  const windowEnd = new Date(Date.parse(`${args.end}T23:59:59Z`) + 86_400_000);
  const occurrences: Occurrence[] = [];
  for (const file of files) {
    let comp: ICAL.Component;
    try {
      comp = new ICAL.Component(ICAL.parse(await readFile(file, 'utf8')) as unknown[]);
    } catch (err) {
      gaps.push({ path: file, reason: i18nT("Not a readable calendar file: {0}", (err as Error).message) });
      continue;
    }
    for (const tz of comp.getAllSubcomponents('vtimezone')) {
      try { ICAL.TimezoneService.register(tz); } catch { /* an already-registered zone is fine */ }
    }
    for (const vevent of comp.getAllSubcomponents('vevent')) {
      if (vevent.hasProperty('recurrence-id')) continue; // exceptions are applied through their master event
      const event = new ICAL.Event(vevent, { strictExceptions: false, exceptions: comp.getAllSubcomponents('vevent').filter((v) => v.hasProperty('recurrence-id') && v.getFirstPropertyValue('uid') === vevent.getFirstPropertyValue('uid')) });
      const push = (start: ICAL.Time, end: ICAL.Time | null, item: ICAL.Event) => {
        const s = start.toJSDate();
        if (s < windowStart || s > windowEnd) return;
        const day = start.isDate ? start.toString().slice(0, 10) : dayOf(s);
        if (day < args.start || day > args.end) return;
        occurrences.push({
          file,
          uid: item.uid ?? null,
          summary: item.summary ?? i18nT('(no title)'),
          start: start.isDate ? start.toString().slice(0, 10) : s.toISOString(),
          end: end ? (end.isDate ? end.toString().slice(0, 10) : end.toJSDate().toISOString()) : null,
          day,
          allDay: Boolean(start.isDate),
          location: item.location ?? null,
          organizer: item.organizer ? emailOf(item.organizer) : null,
          attendees: (item.attendees ?? []).map((a) => emailOf(a.getFirstValue())),
          recurring: event.isRecurring(),
          status: String(item.component.getFirstPropertyValue('status') ?? '') || null,
        });
      };
      try {
        if (!event.isRecurring()) {
          push(event.startDate, event.endDate, event);
          continue;
        }
        const it = event.iterator();
        let next: ICAL.Time | null;
        let n = 0;
        while ((next = it.next())) {
          if (++n > MAX_PER_EVENT) { gaps.push({ path: file, reason: i18nT("\"{0}\" repeats more than {1} times; later occurrences not listed.", event.summary, MAX_PER_EVENT) }); break; }
          if (next.toJSDate() > windowEnd) break;
          if (next.toJSDate() < windowStart) continue;
          const detail = event.getOccurrenceDetails(next);
          push(detail.startDate, detail.endDate, detail.item);
        }
      } catch (err) {
        gaps.push({ path: file, reason: i18nT("Could not expand \"{0}\": {1}", event.summary ?? 'an event', (err as Error).message) });
      }
    }
  }
  if (!files.length) gaps.push({ path: target, reason: i18nT('No .ics calendar files found here.') });
  occurrences.sort((a, b) => a.start.localeCompare(b.start));
  const cancelled = occurrences.filter((o) => o.status?.toUpperCase() === 'CANCELLED').length;
  return {
    inputPath: target, start: args.start, end: args.end, timezone: args.timezone,
    filesRead: files.length, occurrences, cancelled, gaps,
    complete: gaps.length === 0,
    note: i18nT('Read-only. Recurring meetings are expanded with their moved or cancelled exceptions. Cancelled occurrences are listed with status CANCELLED; do not treat them as meetings that happened. Report gaps; do not guess missing events.'),
  };
}
