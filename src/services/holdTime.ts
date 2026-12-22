import { t } from '../i18n/t';
/**
 * "Hold time" on a page row: a one-hour calendar entry for the person to do
 * the work, opened by whatever calendar app the system uses for calendar
 * files (no app is named here).
 * It invites nobody and books nothing: the calendar app shows it and the
 * person saves it, moves it or closes it.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const DAY_START = 9, DAY_END = 17;

/** The next working morning after a day. */
function nextWorkingDay(d: Date): Date {
  const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  while (weekend(n)) n.setDate(n.getDate() + 1);
  return n;
}

/**
 * When to hold the hour: 9 to 10 on the working day before the due date; if
 * that has passed (or there is no due date), the next whole hour in working
 * hours today, else the next working morning. Local time.
 */
export function holdTimeSlot(due: string | undefined, now: Date, on?: string): { date: string; start: string; end: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Planned for a later working day: the block goes first thing that day.
  if (on && /^\d{4}-\d{2}-\d{2}$/.test(on)) {
    const d = new Date(Number(on.slice(0, 4)), Number(on.slice(5, 7)) - 1, Number(on.slice(8, 10)));
    if (d > today && !weekend(d)) return { date: iso(d), start: `${pad(DAY_START)}:00`, end: `${pad(DAY_START + 1)}:00` };
  }
  if (due && /^\d{4}-\d{2}-\d{2}$/.test(due)) {
    const d = new Date(Number(due.slice(0, 4)), Number(due.slice(5, 7)) - 1, Number(due.slice(8, 10)));
    const before = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    while (weekend(before)) before.setDate(before.getDate() - 1);
    if (before > today) return { date: iso(before), start: `${pad(DAY_START)}:00`, end: `${pad(DAY_START + 1)}:00` };
  }
  const next = now.getHours() + 1;
  if (!weekend(today) && next >= DAY_START && next < DAY_END) return { date: iso(today), start: `${pad(next)}:00`, end: `${pad(next + 1)}:00` };
  if (!weekend(today) && next < DAY_START) return { date: iso(today), start: `${pad(DAY_START)}:00`, end: `${pad(DAY_START + 1)}:00` };
  return { date: iso(nextWorkingDay(today)), start: `${pad(DAY_START)}:00`, end: `${pad(DAY_START + 1)}:00` };
}

/** RFC 5545 text: escape backslash, comma, semicolon and line breaks; fold long lines at 75 octets. */
const text = (s: string) => s.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\r?\n/g, '\\n');
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, 'utf8') > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), 'utf8') > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

export interface HoldTimeItem { title: string; who?: string; due?: string; page?: string; /** The day the work is planned for. */ on?: string }

/** A one-hour entry for the person only (no organizer, no attendees), in floating local time. */
export function holdTimeIcs(item: HoldTimeItem, now: Date = new Date()): string {
  const slot = holdTimeSlot(item.due, now, item.on);
  const stamp = (date: string, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
  const utc = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const who = item.who && !/^(me|you|i)$/i.test(item.who.trim()) ? ` (${item.who.trim()})` : '';
  const due = item.due && /^\d{4}-\d{2}-\d{2}$/.test(item.due) ? t("Due {0} {1}. ", MONTHS[Number(item.due.slice(5, 7)) - 1], Number(item.due.slice(8, 10))) : '';
  const from = item.page ? t("From {0} in Marginalia. ", item.page) : t('From Marginalia. ');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', t('PRODID:-//Marginalia//Hold time//EN'), 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:hold-${utc}-${Math.random().toString(36).slice(2, 10)}@marginalia`,
    `DTSTAMP:${utc}`,
    `DTSTART:${stamp(slot.date, slot.start)}`,
    `DTEND:${stamp(slot.date, slot.end)}`,
    `SUMMARY:${text(t("Time for: {0}{1}", item.title.trim(), who))}`,
    `DESCRIPTION:${text(`${due}${from}A hold for you only: nothing is booked until you save it in your calendar. Move it to a better time if needed.`)}`,
    'TRANSP:OPAQUE', 'STATUS:TENTATIVE',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
