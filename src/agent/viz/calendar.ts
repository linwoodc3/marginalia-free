import { toText } from '../../services/toText';
import { calendarWire } from './calendarWire';
import { t as i18nT, tn as i18nTn } from '../../i18n/t';
/**
 * The shared calendar: one renderer for Marginalia's pages, the visual
 * gallery (assets/visual-gallery.html) and the knowledge-work
 * suite's fallback pages (knowledge-work/assets/calendar-views.js). Pure
 * string output and no imports, so the same code runs in Node and in a
 * browser; `npm run calendar` rebuilds the browser bundle and the gallery.
 *
 * Seven views, detail falling as the span grows:
 *   day        one time grid, every item in full with its note
 *   workweek   Monday to Friday on a time grid
 *   week       Monday to Sunday on a time grid
 *   fortnight  two weeks of day cells, up to four items each, with times
 *   month      a month of day cells, up to three items each
 *   quarter    three small months; each day shows how many items it has
 *   year       twelve tiny months; each busy day is a shaded square
 * Most days stay quiet. Only overdue or due-today items, flagged items and
 * double-booked meetings carry the accent; today is outlined. Any busy day
 * opens a panel listing everything on it, each item linked to its row.
 *
 * Items the person was only copied on (lane "copied": Cc, a mailing list,
 * an invitation to a large list, an optional meeting) are hatched and grey,
 * never carry the accent and never count as double-booked.
 *
 * Roll-ups start folded (`collapsed`): one line for the day (meetings and
 * open time) with a short agenda, or the work week as five cells. Expand
 * opens the views.
 *
 * Colours come from the host page's tokens: --panel, --grid, --ink,
 * --ink-soft, --muted, --focus, --focus-soft, --wash, --axis.
 */

export const CALENDAR_VIEWS = ['day', 'workweek', 'week', 'fortnight', 'month', 'quarter', 'year'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];
export const CALENDAR_VIEW_NAMES: Record<CalendarView, string> = { day: 'Day', workweek: 'Work week', week: 'Week', fortnight: '2 weeks', month: 'Month', quarter: 'Quarter', year: 'Year' };

export interface CalendarItem {
  date: string;
  label: string;
  kind: 'due' | 'meeting' | 'email' | 'away' | 'other';
  done?: boolean;
  /** Row id on the same page; the item links there. */
  target?: string;
  /** Clock time, "09:30" or "9:30 AM". Items without one sit in the all-day strip. */
  start?: string;
  end?: string;
  /** Needs the reader (a missing pre-read, an unconfirmed booking). */
  flag?: boolean;
  /** Shown under the label in the day view and the day panel. */
  note?: string;
  /**
   * How it reached the person. "copied" (Cc, a mailing list, an invitation to
   * a large list, an optional meeting) is hatched and grey, never carries the
   * accent and never counts as double-booked.
   */
  lane?: CalendarLane;
}

export const CALENDAR_LANES = ['to_you', 'team', 'copied'] as const;
export type CalendarLane = (typeof CALENDAR_LANES)[number];

export interface CalendarBlock {
  kind: 'calendar';
  today?: string;
  items: CalendarItem[];
  /** Where to open: YYYY-MM (a month) or YYYY-MM-DD; defaults to today. */
  start?: string;
  /** View to open in; defaults to calendarView(items). */
  view?: CalendarView;
  /** Views the switcher offers; defaults to all seven. */
  views?: CalendarView[];
  /**
   * Start folded to one line: "day" shows the opening day as a strip of
   * meetings and open time plus a short agenda; "week" shows Monday to Friday
   * as five cells. Expand opens the views. Leave out to open the views.
   */
  collapsed?: 'day' | 'week';
  /** First column of week, 2-week, month, quarter and year grids. Default Sunday (US calendars); the work week is always Monday to Friday. */
  weekStartsOn?: 'sunday' | 'monday';
  /** "12h" (9:30 AM, the default) or "24h" (09:30). */
  clock?: '12h' | '24h';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const KIND_LABEL: Record<CalendarItem['kind'], string> = { due: 'Due', meeting: 'Meeting', email: 'Read email', away: 'Away', other: '' };
const DAY_MS = 864e5;
/** Copied or optional: diagonal stripes from the host's tokens, so both themes work. */
const HATCH = 'repeating-linear-gradient(135deg,var(--panel) 0 4px,var(--wash) 4px 8px)';
/** The "needs you" mark; screen readers hear the words instead of the symbol. */
const BANG = '<span class="mv-cal-bang"><span aria-hidden="true">!</span><span class="mv-cal-sr">Needs you: </span></span>';

function esc(value: unknown): string {
  return toText(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const isoAdd = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
const dow = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday 0
/** The Monday on or before a date. */
export function weekStart(iso: string): string {
  return isoAdd(iso, -dow(iso));
}
const quarterOf = (iso: string) => `${iso.slice(0, 4)}-Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;
function shortDate(iso: string, today: string): string {
  const label = `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? label : `${label}, ${iso.slice(0, 4)}`;
}
const monthEnd = (ym: string) => `${ym}-${String(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
const nextMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

/** "9:30", "09:30", "9:30 AM", "2pm" → minutes after midnight; anything else → undefined. */
export function clockMinutes(text: string | undefined): number | undefined {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?\s*m?\.?\s*$/i.exec(text ?? '');
  if (!m || (!m[2] && !m[3])) return undefined;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) { if (h < 1 || h > 12) return undefined; h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0); }
  return h > 23 || min > 59 ? undefined : h * 60 + min;
}
const clockLabel = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * The view that fits the dates: one day → day; one week → work week (no
 * weekend items) or week; two weeks → 2 weeks; about a month → month;
 * about a quarter → quarter; longer → year.
 */
export function calendarView(items: { date: string }[]): CalendarView {
  const dates = [...new Set(items.map((i) => String(i.date ?? '').slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  if (!dates.length) return 'month';
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (first === last) return 'day';
  const ws = weekStart(first);
  if (weekStart(last) === ws) return dates.every((d) => dow(d) < 5) ? 'workweek' : 'week';
  if (dayDiff(ws, last) < 14) return 'fortnight';
  const span = dayDiff(first, last);
  if (first.slice(0, 7) === last.slice(0, 7) || span <= 35) return 'month';
  if (quarterOf(first) === quarterOf(last) || span <= 92) return 'quarter';
  return 'year';
}

/** `col`/`cols`: side-by-side columns for overlapping timed items (not the routing lane). */
type CalItem = CalendarItem & { from?: number; to?: number; hasEnd?: boolean; clash?: boolean; hot?: boolean; col?: number; cols?: number };

/** Only copied on: hatched and grey, never the accent, never double-booked. */
const isCopied = (i: CalendarItem) => i.lane === 'copied';

/** Columns for overlapping timed items, double-booking, and which items carry the accent. */
function placeDay(list: CalItem[], today: string): void {
  const timed = list.filter((i) => i.from !== undefined).sort((a, b) => a.from! - b.from! || b.to! - a.to!);
  let cluster: CalItem[] = [];
  let clusterEnd = -1;
  const close = () => {
    const lanesEnd: number[] = [];
    for (const it of cluster) {
      let lane = lanesEnd.findIndex((end) => end <= it.from!);
      if (lane < 0) { lane = lanesEnd.length; lanesEnd.push(0); }
      lanesEnd[lane] = it.to!;
      it.col = lane;
    }
    for (const it of cluster) it.cols = lanesEnd.length;
    // Double-booked: a live meeting that overlaps another live meeting. Only direct
    // overlaps count; an optional town hall or a due time between two meetings
    // does not chain them into a clash.
    const live = cluster.filter((i) => i.kind === 'meeting' && !i.done && !isCopied(i));
    for (const a of live) if (live.some((b) => b !== a && b.from! < a.to! && a.from! < b.to!)) a.clash = true;
    cluster = [];
  };
  for (const it of timed) {
    if (cluster.length && it.from! >= clusterEnd) close();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.to!);
  }
  if (cluster.length) close();
  for (const it of list) it.hot = Boolean(!it.done && !isCopied(it) && (it.flag || it.clash || (it.kind === 'due' && it.date <= today)));
}

/**
 * What needs the reader, the same way the calendar marks it: overdue or
 * due-today items, flagged items, and double-booked meetings, in date and
 * time order. Pages use it for their lead line.
 */
export function calendarAttention(list: CalendarItem[], today: string): { item: CalendarItem; why: 'overdue' | 'due today' | 'double-booked' | 'needs you' }[] {
  const byDay = new Map<string, CalItem[]>();
  for (const i of list) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(i.date ?? ''))) continue;
    const from = clockMinutes(i.start);
    const end = clockMinutes(i.end);
    const it: CalItem = { ...i, date: i.date.slice(0, 10), from, to: from === undefined ? undefined : end !== undefined && end > from ? end : from + (i.kind === 'meeting' || i.kind === 'away' ? 30 : 15) };
    byDay.set(it.date, [...(byDay.get(it.date) ?? []), it]);
  }
  const out: { item: CalendarItem; why: 'overdue' | 'due today' | 'double-booked' | 'needs you' }[] = [];
  for (const d of [...byDay.keys()].sort()) {
    const day = byDay.get(d)!;
    placeDay(day, today);
    for (const it of day.sort((x, y) => (x.from ?? -1) - (y.from ?? -1))) {
      if (!it.hot) continue;
      const { from, to, hasEnd, clash, hot, col, cols, ...item } = it;
      out.push({ item, why: it.clash ? 'double-booked' : it.flag ? 'needs you' : it.date < today ? 'overdue' : 'due today' });
    }
  }
  return out;
}

/** The pages nearest the anchor, at most `cap`, in date order. */
function nearest(keys: string[], cap: number, key: string): string[] {
  const t = (k: string) => Date.parse(k.length === 7 ? `${k}-01` : k.length === 4 ? `${k}-01-01` : k);
  return [...new Set([...keys, key])].sort((a, b) => Math.abs(t(a) - t(key)) - Math.abs(t(b) - t(key))).slice(0, cap).sort();
}

export function renderCalendar(b: CalendarBlock): string {
  const today = b.today && /^\d{4}-\d{2}-\d{2}$/.test(b.today) ? b.today : new Date().toISOString().slice(0, 10);
  // Week start and clock: Sunday and 12-hour unless the page asks otherwise.
  const off = b.weekStartsOn === 'monday' ? 0 : 1;
  const WD = off ? [i18nT('Sun'), ...WEEKDAYS.slice(0, 6)] : WEEKDAYS;
  const col7 = (iso: string) => (dow(iso) + off) % 7;
  const wStart = (iso: string) => isoAdd(iso, -col7(iso));
  const h12 = b.clock !== '24h';
  const ampm = (min: number) => (Math.floor(min / 60) % 24 < 12 ? 'AM' : 'PM');
  const hm12 = (min: number) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')}`;
  const tl = (min: number) => (h12 ? `${hm12(min)} ${ampm(min)}` : clockLabel(min));
  /** "9:30–10:00 AM", "11:30 AM–12:45 PM"; 24-hour "09:30–10:00". */
  const tr = (a: number, z: number) => (!h12 ? `${clockLabel(a)}–${clockLabel(z)}` : ampm(a) === ampm(z) ? `${hm12(a)}–${hm12(z)} ${ampm(z)}` : `${tl(a)}–${tl(z)}`);
  const hourLabel = (h: number) => (h12 ? `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}` : `${String(h).padStart(2, '0')}:00`);
  const items: CalItem[] = (b.items ?? []).filter((i) => /^\d{4}-\d{2}-\d{2}/.test(String(i.date ?? ''))).map((i) => {
    const from = clockMinutes(i.start);
    const end = clockMinutes(i.end);
    const hasEnd = from !== undefined && end !== undefined && end > from;
    const kind = (KIND_LABEL[i.kind] !== undefined ? i.kind : 'other');
    return { ...i, kind, label: String(i.label ?? ''), date: i.date.slice(0, 10), from, hasEnd, to: from === undefined ? undefined : hasEnd ? end : Math.min(24 * 60, from + (kind === 'meeting' || kind === 'away' ? 30 : 15)) };
  });
  const byDay = new Map<string, CalItem[]>();
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it]);
  for (const [d, list] of byDay) { placeDay(list, today); byDay.set(d, list.sort((x, y) => (x.from ?? -1) - (y.from ?? -1))); }
  const busy = [...byDay.keys()].sort();

  const views = (b.views?.length ? b.views : [...CALENDAR_VIEWS]).filter((v, i, a) => (CALENDAR_VIEWS as readonly string[]).includes(v) && a.indexOf(v) === i);
  if (!views.length) views.push('month');
  const auto = calendarView(items);
  const view: CalendarView = b.view && views.includes(b.view) ? b.view : views.includes(auto) ? auto : views[0];
  // Open on today when it's in range; otherwise on the first item.
  const anchor = b.start && /^\d{4}-\d{2}-\d{2}$/.test(b.start) ? b.start
    : b.start && /^\d{4}-\d{2}$/.test(b.start) ? `${b.start}-01`
    : busy.length && (today < busy[0] || today > busy[busy.length - 1]) && auto !== 'month' && auto !== 'quarter' && auto !== 'year' ? busy[0] : today;

  const timeOf = (i: CalItem) => (i.from === undefined ? '' : i.hasEnd ? tr(i.from, i.to!) : tl(i.from));
  const itemText = (i: CalItem) => `${i.from !== undefined ? `${tl(i.from)} ` : ''}${KIND_LABEL[i.kind] ? `${KIND_LABEL[i.kind]}: ` : ''}${i.label}${i.clash ? ' (double-booked)' : ''}${isCopied(i) ? i18nT(' (copied or optional)') : ''}`;
  /** Full text for hover: time, kind, title, why, note. */
  const fullText = (i: CalItem) => `${itemText(i)}${i.done ? ' (done)' : ''}${i.note ? ` — ${i.note}` : ''}`;
  /** Title first, time after: position already says when. */
  const shortText = (i: CalItem) => `${KIND_LABEL[i.kind] && i.kind !== 'meeting' ? `${KIND_LABEL[i.kind]}: ` : ''}${i.label}`;
  /** Hover text on the time grid: time range once, then the title and why. */
  const gridText = (i: CalItem) => `${timeOf(i)} ${shortText(i)}${i.clash ? ' (double-booked)' : ''}${isCopied(i) ? i18nT(' (copied or optional)') : ''}${i.done ? ' (done)' : ''}${i.note ? ` — ${i.note}` : ''}`;
  /** Why an item carries the accent, in words. */
  const why = (i: CalItem) => (i.clash ? 'double-booked' : i.hot && i.flag ? 'needs you' : i.hot && i.kind === 'due' ? (i.date < today ? 'overdue' : 'due today') : '');
  const linked = (i: CalItem, text: string) => (i.target ? `<a href="#${esc(i.target)}" class="mv-jump">${esc(text)}</a>` : esc(text));
  /** "!" before anything that needs the reader: a sign everyone knows, so colour is never the only cue. */
  const bang = (i: CalItem) => (i.hot ? `${BANG} ` : '');
  const cls = (i: CalItem) => `mv-cal-${i.kind}${i.done ? ' done' : ''}${i.hot ? ' hot' : ''}${isCopied(i) ? ' copied' : ''}`;
  /** Hooks for the kind and "Copied or lists" filters. */
  const tags = (i: CalItem) => ` data-kind="${i.kind}"${isCopied(i) ? ' data-lane="copied"' : ''}`;
  const dayLabel = (iso: string) => {
    const n = byDay.get(iso)?.length ?? 0;
    return `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}${n ? `, ${n} item${n === 1 ? '' : 's'}` : ''}`;
  };
  const dayButton = (iso: string, text: string) => (byDay.has(iso)
    ? `<button type="button" class="mv-cal-day" data-day="${iso}" aria-expanded="false" aria-controls="mv-cal-panel-${iso}" aria-label="${esc(dayLabel(iso))}">${text}</button>`
    : `<span class="mv-cal-day">${text}</span>`);
  const cellClass = (iso: string, extra = '') => {
    const mine = byDay.get(iso) ?? [];
    return [mine.some((i) => i.hot) ? 'hot' : '', iso === today ? 'today' : '', mine.length ? 'busy' : '', iso < today ? 'past' : '', extra].filter(Boolean).join(' ');
  };
  const weekdayHead = (iso: string) => `${WEEKDAYS[dow(iso)]} ${Number(iso.slice(8))}`;

  // One panel per busy day, shared by every view.
  const panels = busy.map((iso) => {
    const list = byDay.get(iso)!;
    const goto = views.includes('day') ? ` <button type="button" class="mv-cal-goto" data-cal-goto="day" data-date="${iso}">Day view</button>` : '';
    return `<div class="mv-cal-panel" id="mv-cal-panel-${iso}" data-month="${iso.slice(0, 7)}" hidden><p class="mv-cal-panel-head">${esc(shortDate(iso, today))}${iso === today ? ' (today)' : ''}${goto}</p><ul>${list.map((i) => `<li class="${cls(i)}"${tags(i)}>${linked(i, itemText(i))}${i.done ? ' (done)' : ''}${i.note ? `<span class="mv-cal-note"> — ${esc(i.note)}</span>` : ''}</li>`).join('')}</ul></div>`;
  }).join('');

  // ---- day cells (fortnight, month) and compact cells (quarter, year)
  const fullCell = (iso: string, lines: number, out = false) => {
    const mine = byDay.get(iso) ?? [];
    // Title first, then the time; up to two lines each; the whole item on hover.
    const shown = mine.slice(0, lines).map((i) => `<li class="${cls(i)}"${tags(i)} title="${esc(fullText(i))}">${bang(i)}${esc(`${shortText(i)}${i.from !== undefined ? ` · ${tl(i.from)}` : ''}${isCopied(i) ? ' (copied)' : ''}`)}</li>`).join('');
    const more = mine.length > lines ? `<li class="mv-cal-more">+${mine.length - lines} more</li>` : '';
    return `<td class="${cellClass(iso, out ? 'out' : '')}"${mine.length ? ` data-day="${iso}"` : ''}>${dayButton(iso, String(Number(iso.slice(8))))}${mine.length ? `<ul>${shown}${more}</ul>` : ''}</td>`;
  };
  const countCell = (iso: string) => {
    const n = byDay.get(iso)?.length ?? 0;
    return `<td class="${cellClass(iso)}"${n ? ` data-day="${iso}" title="${esc((byDay.get(iso) ?? []).map(itemText).join('\n'))}"` : ''}>${dayButton(iso, String(Number(iso.slice(8))))}${n ? `<span class="mv-cal-n">${n}</span>` : ''}</td>`;
  };
  const dotCell = (iso: string) => {
    const n = byDay.get(iso)?.length ?? 0;
    return `<td class="${cellClass(iso, n >= 3 ? 'dense' : '')}"${n ? ` data-day="${iso}" title="${esc(`${shortDate(iso, today)}: ${(byDay.get(iso) ?? []).map(itemText).join('; ')}`)}"` : ''}>${dayButton(iso, n ? '<span class="mv-cal-sr">' + Number(iso.slice(8)) + '</span>' : '')}</td>`;
  };
  const monthTable = (ym: string, cell: (iso: string) => string, tableCls: string, caption: string) => {
    const lead = col7(`${ym}-01`);
    const cells: string[] = Array.from({ length: lead }, () => '<td class="mv-cal-empty"></td>');
    for (let iso = `${ym}-01`; iso <= monthEnd(ym); iso = isoAdd(iso, 1)) cells.push(cell(iso));
    while (cells.length % 7) cells.push('<td class="mv-cal-empty"></td>');
    const rows: string[] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
    return `<table class="${tableCls}" aria-label="${esc(caption)}"><caption>${esc(caption)}</caption><thead><tr>${WD.map((d) => `<th scope="col">${tableCls === 'mv-cal' ? d : d[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  };

  // ---- time grid (day, workweek, week)
  const timed = items.filter((i) => i.from !== undefined);
  const gridFrom = Math.min(8, ...timed.map((i) => Math.floor(i.from! / 60)));
  const gridTo = Math.max(18, ...timed.map((i) => Math.ceil(i.to! / 60)));
  const span = (gridTo - gridFrom) * 60;
  const hoursCol = `<div class="mv-cal-hours" aria-hidden="true">${Array.from({ length: gridTo - gridFrom }, (_, h) => `<span style="top:${(((h * 60) / span) * 100).toFixed(2)}%">${hourLabel(gridFrom + h)}</span>`).join('')}</div>`;
  // Sizes match CALENDAR_CSS: --hour is 56px in the day view and 44px elsewhere;
  // the smallest event still holds one readable line.
  const EV = { day: { hour: 56, min: 26, pad: 8, line: 17.5 }, wide: { hour: 44, min: 20, pad: 4, line: 15.6 } };
  const event = (i: CalItem, full: boolean) => {
    const m = full ? EV.day : EV.wide;
    const px = Math.max(((i.to! - i.from!) / 60) * m.hour, m.min);
    const top = ((i.from! - gridFrom * 60) / span) * 100;
    const height = (px / ((gridTo - gridFrom) * m.hour)) * 100;
    const width = 100 / (i.cols ?? 1);
    // As many lines as fit; one line drops the time (position shows it) and ends in "…".
    const lines = Math.max(1, Math.floor((px - m.pad) / m.line));
    const flag = why(i);
    const note = full ? [isCopied(i) ? 'copied or optional' : '', i.note ?? ''].filter(Boolean).join(', ') : '';
    // Title, then why it needs you, then the time: in a narrow column the reason must survive the cut.
    // The inner box clamps to whole lines, so no half-cut line peeks out below.
    return `<div class="mv-cal-ev ${cls(i)}"${tags(i)} style="top:${top.toFixed(2)}%;height:${height.toFixed(2)}%;left:${((i.col ?? 0) * width).toFixed(2)}%;width:${width.toFixed(2)}%" title="${esc(gridText(i))}"><span class="mv-cal-ev-in${lines > 1 ? ' wrap' : ''}"${lines > 1 ? ` style="-webkit-line-clamp:${lines}"` : ''}>${bang(i)}${linked(i, shortText(i))}${flag ? ` <span class="mv-cal-ev-flag">${flag[0].toUpperCase()}${flag.slice(1)}</span>` : ''}${lines > 1 ? ` <span class="mv-cal-ev-time">${esc(timeOf(i))}</span>` : ''}${note ? `<span class="mv-cal-ev-note"> · ${esc(note)}</span>` : ''}</span></div>`;
  };
  const allDayItems = (iso: string) => (byDay.get(iso) ?? []).filter((i) => i.from === undefined).map((i) => `<li class="${cls(i)}"${tags(i)} title="${esc(fullText(i))}">${bang(i)}${linked(i, itemText(i))}</li>`).join('');
  const hourLines = Array.from({ length: gridTo - gridFrom - 1 }, (_, h) => `<i class="mv-cal-hr" style="top:${((((h + 1) * 60) / span) * 100).toFixed(2)}%"></i>`).join('');
  const column = (iso: string, full: boolean) => `<div class="mv-cal-col${iso === today ? ' today' : ''}${iso < today ? ' past' : ''}"${byDay.has(iso) ? ` data-day="${iso}"` : ''}>${hourLines}${(byDay.get(iso) ?? []).filter((i) => i.from !== undefined).map((i) => event(i, full)).join('')}</div>`;
  const timeGrid = (days: string[], full: boolean) => {
    const n = days.length;
    const head = n > 1 ? `<div class="mv-cal-heads" style="--cols:${n}"><span></span>${days.map((iso) => (views.includes('day') ? `<button type="button" class="mv-cal-goto${iso === today ? ' today' : ''}" data-cal-goto="day" data-date="${iso}">${weekdayHead(iso)}</button>` : `<span class="${iso === today ? 'today' : ''}">${weekdayHead(iso)}</span>`)).join('')}</div>` : '';
    const strips = days.map((iso) => allDayItems(iso));
    const strip = strips.some(Boolean) ? `<ul class="mv-cal-strip" style="--cols:${n}"><li class="mv-cal-strip-label">All day</li>${strips.map((s, k) => `<li class="mv-cal-strip-day${days[k] === today ? ' today' : ''}"><ul>${s}</ul></li>`).join('')}</ul>` : '';
    return `<div class="mv-cal-scroll"><div class="mv-cal-tg${n > 1 ? ' mv-cal-tg-wide' : ' mv-cal-tg-day'}">${head}${strip}<div class="mv-cal-body" style="--cols:${n};--hours:${gridTo - gridFrom}">${hoursCol}${days.map((iso) => column(iso, full)).join('')}</div></div></div>`;
  };

  // ---- pages for each view: [from, to, label, html]
  type Page = { from: string; to: string; label: string; html: string };
  const page = (from: string, to: string, label: string, html: string): Page => ({ from, to, label, html });
  let beyond = 0;
  let lastMonth = '';
  const build: Record<CalendarView, () => Page[]> = {
    day: () => nearest(busy, 62, anchor).map((iso) => {
      const list = byDay.get(iso) ?? [];
      return page(iso, iso, `${WEEKDAYS[dow(iso)]} ${shortDate(iso, today)}${iso === today ? ' (today)' : ''}`, `${timeGrid([iso], true)}${list.length ? '' : '<p class="mv-cal-quiet">Nothing on this day.</p>'}`);
    }),
    workweek: () => nearest(busy.filter((d) => dow(d) < 5).map(weekStart), 26, weekStart(anchor)).map((wk) => {
      const days = Array.from({ length: 5 }, (_, d) => isoAdd(wk, d));
      const weekend = [isoAdd(wk, 5), isoAdd(wk, 6)].reduce((n, d) => n + (byDay.get(d)?.length ?? 0), 0);
      return page(wk, isoAdd(wk, 6), i18nT("Work week of {0}", shortDate(wk, today)), `${timeGrid(days, false)}${weekend ? `<p class="mv-cal-quiet">${i18nTn(weekend, '{0} weekend item not shown; switch to Week to see it.', '{0} weekend items not shown; switch to Week to see them.', weekend)}</p>` : ''}`);
    }),
    week: () => nearest(busy.map(wStart), 26, wStart(anchor)).map((wk) => page(wk, isoAdd(wk, 6), i18nT("Week of {0}", shortDate(wk, today)), timeGrid(Array.from({ length: 7 }, (_, d) => isoAdd(wk, d)), false))),
    fortnight: () => {
      const base = wStart(anchor);
      const key = (d: string) => isoAdd(base, Math.floor(dayDiff(base, wStart(d)) / 14) * 14);
      return nearest(busy.map(key), 26, base).map((st) => {
        const days = Array.from({ length: 14 }, (_, d) => isoAdd(st, d));
        const rows = [days.slice(0, 7), days.slice(7)].map((w) => `<tr>${w.map((iso) => fullCell(iso, 4)).join('')}</tr>`).join('');
        const label = `${shortDate(st, today)} to ${shortDate(isoAdd(st, 13), today)}`;
        return page(st, isoAdd(st, 13), label, `<table class="mv-cal mv-cal-fortnight" aria-label="${esc(label)}"><thead><tr>${WD.map((d) => `<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`);
      });
    },
    month: () => {
      // Every month from the earliest date to the latest, so nothing is
      // dropped; capped at 24 months, with what's beyond named.
      const first = anchor.slice(0, 7);
      const keys = [first, ...busy.map((d) => d.slice(0, 7))].sort();
      const months: string[] = [];
      for (let ym = keys[0]; ym <= keys[keys.length - 1] && months.length < 24; ym = nextMonth(ym)) months.push(ym);
      lastMonth = months[months.length - 1];
      beyond = items.filter((i) => i.date.slice(0, 7) > lastMonth).length;
      return months.map((ym) => {
        const label = `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;
        return page(`${ym}-01`, monthEnd(ym), label, monthTable(ym, (iso) => fullCell(iso, 3), 'mv-cal', label));
      });
    },
    quarter: () => nearest(busy.map(quarterOf), 8, quarterOf(anchor)).map((q) => {
      const y = q.slice(0, 4);
      const m0 = (Number(q.slice(6)) - 1) * 3 + 1;
      const yms = [0, 1, 2].map((k) => `${y}-${String(m0 + k).padStart(2, '0')}`);
      const label = i18nT("Q{0} {1} ({2} to {3})", q.slice(6), y, MONTHS[m0 - 1], MONTHS[m0 + 1]);
      return page(`${yms[0]}-01`, monthEnd(yms[2]), label, `<div class="mv-cal-multi mv-cal-multi-q">${yms.map((ym) => monthTable(ym, countCell, 'mv-cal mv-cal-q', MONTHS[Number(ym.slice(5)) - 1])).join('')}</div>`);
    }),
    year: () => nearest(busy.map((d) => d.slice(0, 4)), 3, anchor.slice(0, 4)).map((y) => {
      const yms = Array.from({ length: 12 }, (_, k) => `${y}-${String(k + 1).padStart(2, '0')}`);
      return page(`${y}-01-01`, `${y}-12-31`, y, `<p class="mv-cal-quiet">Grey: a day with items; darker grey: 3 or more; red: something needs you.</p><div class="mv-cal-multi mv-cal-multi-y">${yms.map((ym) => monthTable(ym, dotCell, 'mv-cal mv-cal-y', MONTHS[Number(ym.slice(5)) - 1])).join('')}</div>`);
    }),
  };

  const panes = views.map((v) => {
    const pages = build[v]();
    let open = pages.findIndex((p) => p.from <= anchor && anchor <= p.to);
    if (open < 0) open = 0;
    const html = pages.map((p, k) => `<div class="${v === 'month' ? 'mv-cal-month' : 'mv-cal-page'}"${v === 'month' ? ` data-month="${p.from.slice(0, 7)}"` : ''} data-from="${p.from}" data-to="${p.to}"${k === open ? '' : ' hidden'}>${v === 'month' ? '' : `<p class="mv-cal-cap">${esc(p.label)}</p>`}${p.html}</div>`).join('');
    return { v, n: pages.length, html: `<div class="mv-cal-view" data-view="${v}"${v === view ? '' : ' hidden'}>${html}</div>` };
  });

  const switcher = views.length > 1
    ? `<div class="filters mv-cal-views" role="group" aria-label="Calendar view">${views.map((v) => `<button type="button" data-cal-view="${v}" aria-pressed="${v === view}"${v === view ? ' class="on"' : ''}>${CALENDAR_VIEW_NAMES[v]}</button>`).join('')}</div>`
    : '';
  const multi = panes.some((p) => p.n > 1);
  const nav = multi || switcher
    ? `<div class="mv-cal-nav">${switcher}<span class="mv-cal-step"><button type="button" data-cal="-1" aria-label="Previous">‹ Previous</button><button type="button" data-cal-today="${today.slice(0, 7)}" data-cal-date="${today}">Today</button><button type="button" data-cal="1" aria-label="Next">Next ›</button><span class="mv-cal-pos" aria-live="polite"></span></span></div>`
    : '';
  const kindsPresent = (Object.keys(KIND_LABEL) as CalItem['kind'][]).filter((k) => items.some((i) => i.kind === k));
  const anyCopied = items.some(isCopied);
  const kindButtons = kindsPresent.length > 1 ? kindsPresent.map((k) => `<button type="button" class="on" aria-pressed="true" data-cal-kind="${k}">${esc(KIND_LABEL[k] || i18nT('Other'))}</button>`).join('') : '';
  const kinds = kindButtons || anyCopied
    ? `<div class="filters mv-cal-kinds" role="group" aria-label="Show on the calendar"><span class="mv-cal-kinds-label" aria-hidden="true">Show:</span>${kindButtons}${anyCopied ? '<button type="button" class="on" aria-pressed="true" data-cal-lane="copied">Copied or lists</button>' : ''}</div>`
    : '';
  const clashes = items.some((i) => i.clash);
  const flagged = items.some((i) => i.flag && !i.done && !isCopied(i));
  const legend = `<p class="mv-caption"><span class="mv-cal-bang" aria-hidden="true">!</span> overdue or due today${clashes ? ', double-booked' : ''}${flagged ? ', needs you' : ''} · <span class="mv-cal-key today"></span> today${anyCopied ? ' · <span class="mv-cal-key copied"></span> copied or optional' : ''} · select a day to see everything on it${beyond && lastMonth ? ` · ${beyond} later item${beyond === 1 ? '' : 's'} beyond ${MONTHS[Number(lastMonth.slice(5)) - 1]} ${lastMonth.slice(0, 4)} not shown in Month` : ''}</p>`;
  const viewsHtml = `${nav}${kinds}${panes.map((p) => p.html).join('')}<div class="mv-cal-panels">${panels}</div>${legend}`;
  if (b.collapsed !== 'day' && b.collapsed !== 'week') return `<div class="mv-calendar" data-view="${view}" data-anchor="${anchor}">${viewsHtml}</div>`;

  // ---- folded: one line for the day, or the work week as five cells; Expand opens the views
  const minutes = (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} m` : ''}` : `${n} m`);
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  let title = '';
  let summary = '';
  let peek = '';
  if (b.collapsed === 'day') {
    const list = byDay.get(anchor) ?? [];
    const timedL = list.filter((i) => i.from !== undefined && !i.done);
    const s0 = Math.min(8 * 60, ...timedL.map((i) => i.from!));
    const s1 = Math.max(17 * 60, ...timedL.map((i) => i.to!));
    // Who holds each minute: the accent over a needed meeting over a time block over a copied one.
    const rank = (i: CalItem) => (i.hot ? 4 : isCopied(i) ? 1 : i.kind === 'other' ? 2 : 3);
    const owner = new Array<CalItem | undefined>(s1 - s0).fill(undefined);
    for (const it of timedL) for (let t = Math.max(it.from!, s0); t < Math.min(it.to!, s1); t++) { const cur = owner[t - s0]; if (!cur || rank(it) > rank(cur)) owner[t - s0] = it; }
    const segs: string[] = [];
    let open = 0;
    for (let a = 0; a < owner.length;) {
      let e = a;
      while (e < owner.length && owner[e] === owner[a]) e++;
      const it = owner[a];
      const n = e - a;
      const range = tr(s0 + a, s0 + e);
      if (!it || isCopied(it)) open += n;
      const k = !it ? 'open' : isCopied(it) ? 'copied' : it.hot ? 'hot' : it.kind === 'other' ? 'block' : 'meet';
      const text = n < 25 ? '' : it ? it.label : n >= 60 ? `${range} open` : 'open';
      segs.push(`<span class="mv-cal-seg ${k}" style="flex:${n} 1 0" title="${esc(it ? `${range} ${shortText(it)}${isCopied(it) ? i18nT(' (copied or optional)') : ''}${it.note ? ` — ${it.note}` : ''}` : `${range} open`)}">${esc(text)}</span>`);
      a = e;
    }
    const agendaItems = [...list.filter((i) => i.from === undefined), ...list.filter((i) => i.from !== undefined)];
    const agenda = agendaItems.map((i, k) => {
      const w = why(i);
      return `<li class="${cls(i)}${k >= 2 ? ' mv-cal-later' : ''}" title="${esc(fullText(i))}"><span class="mv-cal-ag-time">${esc(i.from === undefined ? KIND_LABEL[i.kind] || i18nT('All day') : tl(i.from))}</span><span class="mv-cal-ag-text">${bang(i)}${linked(i, `${i.label}${isCopied(i) ? i18nT(' (copied or optional)') : ''}${w ? ` · ${w}` : ''}`)}</span></li>`;
    }).join('');
    const needed = list.filter((i) => i.kind === 'meeting' && !i.done && !isCopied(i)).length;
    const optional = list.filter((i) => i.kind === 'meeting' && !i.done && isCopied(i)).length;
    const shown = new Set<string>(timedL.map((i) => (i.hot ? 'hot' : isCopied(i) ? 'copied' : i.kind === 'other' ? 'block' : 'meet')));
    // Only what a label can't say: grey meetings and open time are named on the strip itself.
    const keys = ([['copied', 'copied or optional'], ['block', 'a time block']] as [string, string][]).filter(([k]) => shown.has(k));
    title = anchor === today ? 'Today' : `${WEEKDAYS[dow(anchor)]} ${shortDate(anchor, today)}`;
    summary = `${needed ? plural(needed, 'meeting') + ' you are needed in' : i18nT('No meetings you are needed in')}${optional ? `, ${optional} optional` : ''} · ${minutes(open)} open between ${tl(s0)} and ${tl(s1)}`;
    peek = `<div class="mv-cal-segs" role="img" aria-label="${esc(`${title}: ${summary}`)}">${segs.join('')}</div>${keys.length ? `<p class="mv-caption mv-cal-peek-key">${keys.map(([k, t]) => `<span class="mv-cal-key ${k}"></span> ${t}`).join(' · ')}</p>` : ''}${agenda ? `<ul class="mv-cal-agenda">${agenda}${agendaItems.length > 2 ? `<li class="mv-cal-agenda-more">+${agendaItems.length - 2} more · Expand to see the whole day</li>` : ''}</ul>` : '<p class="mv-cal-quiet">Nothing on this day.</p>'}`;
  } else {
    const wk = weekStart(anchor);
    let total = 0;
    let need = 0;
    let copiedN = 0;
    const cells = [0, 1, 2, 3, 4].map((k) => {
      const iso = isoAdd(wk, k);
      const all = byDay.get(iso) ?? [];
      const mine = all.filter((i) => !isCopied(i));
      copiedN += all.length - mine.length;
      total += mine.length;
      need += mine.filter((i) => i.hot).length;
      const hot = mine.some((i) => i.hot);
      const more = mine.length > 3 ? `<p class="mv-cal-more">+${mine.length - 3} more</p>` : '';
      return `<li class="mv-cal-wcell${hot ? ' hot' : ''}${iso === today ? ' today' : ''}${iso < today ? ' past' : ''}"><p class="mv-cal-wcell-head"><span>${iso === today ? 'Today' : weekdayHead(iso)}</span>${mine.length ? `<span class="mv-cal-wcell-n" aria-label="${plural(mine.length, 'item')}">${mine.length}</span>` : ''}</p>${mine.length ? `<ul>${mine.slice(0, 3).map((i) => `<li class="${cls(i)}" title="${esc(fullText(i))}">${bang(i)}${linked(i, `${shortText(i)}${why(i) ? ` · ${why(i)}` : ''}`)}</li>`).join('')}</ul>` : ''}${more}</li>`;
    }).join('');
    title = i18nT("Week of {0}", shortDate(wk, today));
    summary = `${plural(total, 'item')} Monday to Friday${need ? `, ${need} need${need === 1 ? 's' : ''} you` : ''}${copiedN ? ` · ${copiedN} copied or optional not shown` : ''}`;
    peek = `<ul class="mv-cal-week">${cells}</ul>`;
  }
  const id = `mv-cal-full-${++foldSeq}`;
  return `<div class="mv-calendar mv-cal-folded" data-view="${view}" data-anchor="${anchor}" data-collapsed="true"><div class="mv-cal-bar"><p class="mv-cal-sum"><strong>${esc(title)}</strong> <span>· ${esc(summary)}</span></p><button type="button" class="mv-cal-toggle" data-cal-toggle aria-expanded="false" aria-controls="${id}">Expand</button></div><div class="mv-cal-peek">${peek}</div><div class="mv-cal-full" id="${id}" hidden>${viewsHtml}</div></div>`;
}

/** Ids for folded calendars, so Expand names the part it opens. */
let foldSeq = 0;

/** Markdown/plain fallback: one line per item, in date and time order. */
export function calendarText(b: CalendarBlock): string {
  return (b.items ?? []).slice().sort((x, y) => `${x.date}${String(clockMinutes(x.start) ?? -1).padStart(5, '0')}`.localeCompare(`${y.date}${String(clockMinutes(y.start) ?? -1).padStart(5, '0')}`))
    .map((i) => `- ${i.date}${i.start ? ` ${i.start}${i.end ? `–${i.end}` : ''}` : ''}: ${i.kind === 'other' || !KIND_LABEL[i.kind] ? '' : `${i.kind} — `}${i.label}${i.done ? ' (done)' : ''}${i.flag && !isCopied(i) ? i18nT(' (needs you)') : ''}${isCopied(i) ? i18nT(' (copied or optional)') : ''}`).join('\n');
}

export const CALENDAR_CSS = `
.mv-calendar{max-width:1040px;margin:10px 0 20px}
.mv-cal-nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 8px}.mv-cal-step{display:flex;gap:6px;align-items:center;margin-left:auto}
.mv-cal-nav button,.mv-cal-goto,.mv-cal-kinds button{font:inherit;font-size:14px;padding:3px 10px;border:1px solid var(--grid);background:var(--panel);color:var(--ink);border-radius:3px;cursor:pointer}
.mv-cal-nav button[disabled]{opacity:.4;cursor:default}.mv-cal-pos{color:var(--muted);font-size:13.5px;margin-left:4px}
.mv-cal-views button.on{border-color:var(--ink);font-weight:700}
.mv-cal-kinds button{color:var(--muted)}.mv-cal-kinds button.on{color:var(--ink)}.mv-cal-kinds button.on::before{content:"\\2713\\00a0"}
.mv-cal-kinds{margin:0 0 8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.mv-cal-kinds-label{color:var(--muted);font-size:13.5px}.mv-cal-cap{font-weight:700;font-size:16px;margin:0 4px 6px}.mv-cal-quiet{color:var(--muted);font-size:14px;margin:6px 4px}
.mv-cal{width:100%;border-collapse:separate;border-spacing:4px;table-layout:fixed}
.mv-cal caption{text-align:left;font-weight:700;font-size:16px;padding:0 4px 6px}
.mv-cal th{font-size:13.5px;font-weight:700;color:var(--muted);text-align:left;padding:0 6px}
.mv-cal td{vertical-align:top;height:92px;padding:6px 7px;background:var(--panel);border:1px solid var(--grid);border-radius:3px;font-size:13.5px;overflow:hidden}
.mv-cal-fortnight td{height:120px}
.mv-cal td.mv-cal-empty{background:transparent;border-color:transparent}
.mv-cal td.past{opacity:.7}.mv-cal td.busy{background:var(--wash);cursor:pointer}
.mv-cal td.hot{opacity:1}
.mv-cal td.today{outline:2px solid var(--ink);outline-offset:-1px}
.mv-cal td.selected,.mv-cal-col.selected{outline:2px solid var(--ink);outline-offset:-1px}
.mv-cal-day{font-weight:700;color:var(--ink);text-decoration:none}.mv-cal td.hot .mv-cal-day{color:var(--focus)}
button.mv-cal-day{font:inherit;font-weight:700;color:inherit;background:none;border:0;padding:0 2px;margin:-1px -2px;cursor:pointer;border-radius:3px;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
button.mv-cal-day:hover,button.mv-cal-day:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
.mv-cal ul{list-style:none;margin:4px 0 0;padding:0}.mv-cal li{line-height:1.3;margin:2px 0;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.mv-cal li.copied,.mv-cal-strip li.copied,.mv-cal-panel li.copied{color:var(--muted);font-style:italic}
.mv-cal li.mv-cal-due{font-weight:600}.mv-cal li.done,.mv-cal-panel li.done{color:var(--muted);text-decoration:line-through}
.mv-cal li.mv-cal-meeting,.mv-cal li.mv-cal-away,.mv-cal li.mv-cal-more{color:var(--muted)}
.mv-cal li.mv-cal-email{color:var(--ink-soft);font-style:italic}
.mv-cal li.hot,.mv-cal-strip li.hot,.mv-cal-panel li.hot{color:var(--focus);font-weight:600}
.mv-cal-off,.mv-cal-off-lane{display:none!important}
.mv-cal-multi{display:grid;gap:14px 18px}.mv-cal-multi-q{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}.mv-cal-multi-y{grid-template-columns:repeat(auto-fill,minmax(170px,1fr))}
.mv-cal-q,.mv-cal-y{border-spacing:2px}.mv-cal-q caption,.mv-cal-y caption{font-size:14px;padding-bottom:3px}.mv-cal-q th,.mv-cal-y th{font-size:11.5px;padding:0 2px}
.mv-cal-q td{height:40px;padding:3px 4px;font-size:12.5px;position:relative}
.mv-cal-n{position:absolute;right:4px;bottom:3px;font-size:11.5px;font-weight:700;color:var(--ink-soft);font-variant-numeric:tabular-nums}.mv-cal-q td.hot .mv-cal-n{color:var(--focus)}
.mv-cal-y td{height:18px;padding:0;border-radius:2px}.mv-cal-y td.busy{background:var(--wash);border-color:var(--axis)}.mv-cal-y td.dense{background:var(--axis);border-color:var(--axis)}.mv-cal-y td.hot{background:var(--focus);border-color:var(--focus)}
.mv-cal-y button.mv-cal-day{display:block;width:100%;height:16px;margin:0;padding:0;text-decoration:none}
.mv-cal-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.mv-cal-panel{border:1px solid var(--grid);border-left:3px solid var(--ink);border-radius:3px;padding:8px 12px;margin:8px 4px;background:var(--panel)}
.mv-cal-panel-head{font-weight:700;margin:0 0 4px;display:flex;gap:10px;align-items:center}.mv-cal-panel ul{margin:0;padding-left:18px}.mv-cal-panel li{margin:3px 0}.mv-cal-note{color:var(--muted)}
.mv-cal-scroll{overflow-x:auto}.mv-cal-tg-wide{min-width:560px}
.mv-cal-heads,.mv-cal-strip,.mv-cal-body{display:grid;grid-template-columns:52px repeat(var(--cols,7),minmax(0,1fr));gap:4px}
.mv-cal-heads{font-size:13.5px;font-weight:700;color:var(--muted);padding:0 0 4px}.mv-cal-heads .mv-cal-goto{font-size:13.5px;font-weight:700;padding:2px 4px;text-align:left}.mv-cal-heads .today{color:var(--ink);border-color:var(--ink)}
.mv-cal-strip{list-style:none;margin:0 0 4px;padding:0;font-size:13px}
.mv-cal-strip-label{color:var(--muted);font-size:12px;padding-top:4px}.mv-cal-strip-day{background:var(--panel);border:1px solid var(--grid);border-radius:3px;padding:3px 5px;min-height:26px}.mv-cal-strip-day.today{outline:2px solid var(--ink);outline-offset:-1px}
.mv-cal-strip-day ul{list-style:none;margin:0;padding:0}.mv-cal-strip-day li{margin:1px 0;overflow-wrap:anywhere}
.mv-cal-body{position:relative}
.mv-cal-hours{position:relative;height:calc(var(--hour,44px)*var(--hours,10))}.mv-cal-hours span{position:absolute;right:6px;transform:translateY(-50%);font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}.mv-cal-hours span:first-child{transform:none}
.mv-cal-col{position:relative;background-color:var(--panel);border:1px solid var(--grid);border-radius:3px}
.mv-cal-hr{position:absolute;left:0;right:0;border-top:1px solid var(--grid);pointer-events:none}
.mv-cal-col.today{outline:2px solid var(--ink);outline-offset:-1px}.mv-cal-col.past{opacity:.75}.mv-cal-col[data-day]{cursor:pointer}
.mv-cal-tg-day .mv-cal-body{--hour:56px}.mv-cal-tg-day .mv-cal-hours,.mv-cal-tg-day .mv-cal-col{--hour:56px}
.mv-cal-ev{position:absolute;box-sizing:border-box;min-height:20px;padding:2px 5px;font-size:12.5px;line-height:1.25;overflow:hidden;background:var(--wash);border-left:3px solid var(--axis);border-top:2px solid var(--panel);border-radius:2px;color:var(--ink);cursor:default}
.mv-cal-ev-in{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.mv-cal-ev-in.wrap{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.mv-cal-tg-day .mv-cal-ev{font-size:14px;padding:4px 8px;min-height:26px}
.mv-cal-ev.mv-cal-other{background:var(--panel);box-shadow:inset 0 0 0 1px var(--ink);border-left-color:var(--ink)}
.mv-cal-ev.hot{background:var(--focus-soft);border-left-color:var(--focus)}.mv-cal-ev.done{color:var(--muted);text-decoration:line-through}
.mv-cal-ev.copied{background:${HATCH};border-left:3px dashed var(--context-2,var(--muted));color:var(--muted)}
.mv-cal-ev-time{font-variant-numeric:tabular-nums;color:var(--muted)}.mv-cal-ev-flag{font-weight:700;color:var(--focus)}.mv-cal-ev-note{color:var(--muted)}
.mv-cal-key{display:inline-block;width:12px;height:12px;border-radius:2px;vertical-align:-1px;border:1px solid var(--grid)}
.mv-cal-key.hot{background:var(--focus-soft);border-color:var(--focus)}.mv-cal-key.today{outline:2px solid var(--ink);outline-offset:-2px}
.mv-cal-bang{font-weight:800;color:var(--focus);font-style:normal}
.mv-cal-key.copied{background:${HATCH};border:1px dashed var(--context-2,var(--muted))}.mv-cal-key.meet{background:var(--wash);border-left:3px solid var(--context-2,var(--muted))}.mv-cal-key.block{background:var(--panel);box-shadow:inset 0 0 0 1.5px var(--ink)}
.mv-cal-bar{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}
.mv-cal-sum{margin:0;font-size:14px;line-height:1.4}.mv-cal-sum span{color:var(--muted)}
.mv-cal-toggle{font:inherit;font-size:14px;padding:3px 12px;min-height:32px;border:1px solid var(--grid);background:var(--panel);color:var(--ink);border-radius:3px;cursor:pointer}
.mv-cal-toggle:focus-visible,.mv-cal-nav button:focus-visible,.mv-cal-kinds button:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
.mv-cal-full{margin-top:12px}
.mv-cal-segs{display:flex;height:40px;margin:10px 0 0;border:1px solid var(--grid);border-radius:3px;overflow:hidden}
.mv-cal-seg{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:0 6px;box-sizing:border-box;font-size:12px;line-height:38px;color:var(--ink)}
.mv-cal-seg.open{background:var(--panel);color:var(--muted)}.mv-cal-seg.meet{background:var(--wash);border-left:3px solid var(--context-2,var(--muted))}
.mv-cal-seg.copied{background:${HATCH};color:var(--muted)}.mv-cal-seg.hot{background:var(--focus-soft);border-left:3px solid var(--focus)}
.mv-cal-seg.block{background:var(--panel);box-shadow:inset 0 0 0 1.5px var(--ink);font-weight:600}
.mv-cal-peek-key{margin:8px 0 0}
.mv-cal-agenda{list-style:none;margin:10px 0 0;padding:8px 0 0;border-top:1px solid var(--grid);columns:3 260px;column-gap:24px}
.mv-cal-agenda li{display:flex;gap:10px;align-items:baseline;font-size:13.5px;line-height:1.35;padding:2px 0;break-inside:avoid}
.mv-cal-agenda li.mv-cal-agenda-more{display:none;color:var(--muted)}
.mv-cal-ag-time{flex:0 0 66px;white-space:nowrap;color:var(--muted);font-variant-numeric:tabular-nums}
.mv-cal-ag-text{min-width:0;overflow-wrap:anywhere}
.mv-cal-agenda li.hot .mv-cal-ag-text,.mv-cal-wcell li.hot{color:var(--focus);font-weight:600}
.mv-cal-agenda li.copied .mv-cal-ag-text,.mv-cal-agenda li.done .mv-cal-ag-text,.mv-cal-wcell li.done{color:var(--muted)}.mv-cal-agenda li.done .mv-cal-ag-text,.mv-cal-wcell li.done{text-decoration:line-through}
.mv-cal-agenda li.mv-cal-due .mv-cal-ag-text,.mv-cal-wcell li.mv-cal-due{font-weight:600}
.mv-cal-week{list-style:none;margin:10px 0 0;padding:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
.mv-cal-wcell{border:1px solid var(--grid);border-radius:3px;padding:8px 10px;min-width:0;background:var(--panel)}
.mv-cal-wcell.today{outline:2px solid var(--ink);outline-offset:-1px}.mv-cal-wcell.past{opacity:.75}
.mv-cal-wcell-head{display:flex;justify-content:space-between;align-items:baseline;margin:0;font-size:12px;font-weight:600}.mv-cal-wcell-n{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
.mv-cal-wcell ul{list-style:none;margin:0;padding:0}.mv-cal-wcell li{font-size:12.5px;line-height:1.3;margin-top:4px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
.mv-cal-wcell .mv-cal-more{font-size:12px;color:var(--muted);margin:4px 0 0}
@media (max-width:640px){.mv-cal td{height:64px;padding:4px;font-size:12px}.mv-cal li{white-space:normal}.mv-cal-step{margin-left:0}.mv-cal-week{grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}.mv-cal-agenda{columns:1}.mv-cal-agenda li.mv-cal-later{display:none}.mv-cal-agenda li.mv-cal-agenda-more{display:flex}}
@media print{.mv-cal-nav,.mv-cal-kinds,.mv-cal-toggle{display:none}.mv-cal-page[hidden],.mv-cal-month[hidden],.mv-cal-panel[hidden]{display:block!important}.mv-cal-scroll{overflow:visible}}
`;

/**
 * Wires every calendar under `root` (document by default): view switcher,
 * Previous/Next/Today per view, day panels, "Day view" jumps, kind filters.
 * A plain string so it can be inlined into any offline page; idempotent.
 */
export const CALENDAR_WIRE = calendarWire.toString();

/** Runs the wiring on the whole page; inline it in a <script>. */
export const CALENDAR_SCRIPT = `(${CALENDAR_WIRE})(document);`;
