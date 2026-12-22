import { ArtifactError, asRecord, basisTag, foldSummary, isModelOnly, optArray, optStr, optStrings, plural, readBasis, registerArtifactBuilder, str, todayIso, type Builder } from './artifacts';
import { calendarAttention, clockMinutes, type CalendarItem } from './calendar';
import { actionPayload, shortDate, type BasisTag, type Block, type GridBlock, type GridCell, type IssueBlock } from './viz';

import { t as i18nT } from '../../i18n/t';
/**
 * Pages an executive assistant makes for the person they act for: the day
 * ahead, the scheduling queue, a delegated inbox, a commitments ledger, a
 * trip itinerary and a stakeholder card. Each names the executive and marks
 * who handles each item: the executive, the assistant, or neither (for
 * information). Drafts are never sent from a page; it says so. A stakeholder
 * card is relationship context only and refuses ratings of the person.
 */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A real calendar date as YYYY-MM-DD; "2026-02-30" is refused, not rolled over. */
function isIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function readDate(value: unknown, field: string): string {
  const text = str(value, field);
  if (!isIsoDate(text)) throw new ArtifactError(field, 'use a real date as YYYY-MM-DD.');
  return text;
}

function optDate(value: unknown, field: string): string | undefined {
  return value === undefined || value === null || value === '' ? undefined : readDate(value, field);
}

function readToday(data: Record<string, unknown>): string {
  return optDate(data.today, 'data.today') ?? todayIso();
}

function utc(iso: string): Date {
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));
}

function addDays(iso: string, days: number): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekday(iso: string): string {
  return WEEKDAYS[utc(iso).getUTCDay()];
}

/** "Tue Oct 6". */
function dayLabel(iso: string, today: string): string {
  return `${weekday(iso)} ${shortDate(iso, today)}`;
}

function firstName(name: string): string {
  return name.split(/\s+/)[0];
}

function possessive(name: string): string {
  return `${name}’s`;
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?”"]$/.test(t) ? t : `${t}.`;
}

function trimEnd(text: string): string {
  return text.trim().replace(/[.;,\s]+$/, '');
}

/** Ends a lead with the text's own ? or !, else a full stop: never "February?.". */
function endSentence(text: string): string {
  const t = trimEnd(text);
  return /[?!]$/.test(t) ? t : `${t}.`;
}

/** At most ~72 characters, cut at a word: a folded section's preview. */
function preview(text: string): string {
  const firstSentence = text.split(/(?<=\.)\s/)[0];
  const t = firstSentence.length < text.length ? trimEnd(firstSentence) : text;
  if (t.length <= 72) return t;
  const cut = t.lastIndexOf(' ', 70);
  return `${t.slice(0, cut > 30 ? cut : 70)}…`;
}

/** Done, overdue, due today, a short date, the free text given, or "No date set". */
function whenLabel(due: string | undefined, dueText: string | undefined, today: string, done: boolean): { text: string; late: boolean } {
  if (done) return { text: 'Done', late: false };
  if (due) {
    if (due < today) return { text: i18nT("Overdue since {0}", shortDate(due, today)), late: true };
    if (due === today) return { text: i18nT('Due today'), late: true };
    return { text: shortDate(due, today), late: false };
  }
  return { text: dueText ?? i18nT('No date set'), late: false };
}

function preparedBy(data: Record<string, unknown>): string | undefined {
  const assistant = optStr(data.assistant);
  return assistant ? i18nT("Prepared by {0}.", assistant) : undefined;
}

function joinNotes(...notes: (string | undefined)[]): string | undefined {
  const text = notes.filter(Boolean).join(' ');
  return text || undefined;
}

interface EmailSource { subject: string; sender: string; date: string; href?: string }

/** The email behind an item; a link must be a real web link or absolute path, as on the email catch-up. */
function readSources(value: unknown, field: string, required: boolean): EmailSource[] {
  const sources = optArray(value, field).map((raw, i) => {
    const f = `${field}[${i}]`;
    const rec = asRecord(raw, f);
    const href = optStr(rec.href);
    if (href && !/^(https?:\/\/|file:\/\/|\/|[a-z]:[\\/]|\\\\)/i.test(href)) throw new ArtifactError(`${f}.href`, 'use a real email web link or absolute file path, or leave it out.');
    const date = str(rec.date, `${f}.date`);
    return { subject: str(rec.subject, `${f}.subject`), sender: str(rec.sender, `${f}.sender`), date, href };
  });
  if (required && !sources.length) throw new ArtifactError(field, 'name the email behind this item (subject, sender, date).');
  return sources;
}

function sourceLine(sources: EmailSource[], today: string): string {
  return i18nT("From: {0}", sources.map((s) => [s.subject, s.sender, isIsoDate(s.date) ? shortDate(s.date, today) : s.date].join(' · ')).join('; '));
}

/** "Not known: …" callouts. `alert` when the unknown blocks something the reader must do. */
function unknownNotes(value: unknown, field: string, alert: boolean): Block[] {
  return optArray(value, field).map((raw, i) => {
    const rec = asRecord(raw, `${field}[${i}]`);
    const question = trimEnd(str(rec.question, `${field}[${i}].question`)).replace(/^not known:\s*/i, '');
    return { kind: 'note', label: i18nT("Not known: {0}", question), text: optStr(rec.detail) ?? i18nT('Nothing found so far settles it.'), ...(alert ? { alert: true } : {}) };
  });
}

// ---------------------------------------------------------------------------
// Day-ahead brief: what tomorrow needs from the executive, meeting by meeting
// ---------------------------------------------------------------------------

const PRE_READ = ['ready', 'not_arrived', 'none'] as const;

export const dayAheadBriefBuilder: Builder = {
  label: 'Day-ahead brief',
  task: 'prepare_meeting',
  build(data) {
    const executive = str(data.executive, 'data.executive');
    const today = readToday(data);
    const date = readDate(data.date, 'data.date');
    const day = date === today ? 'today' : date === addDays(today, 1) ? 'tomorrow' : `on ${dayLabel(date, today)}`;
    const title = date === today ? i18nT("Today for {0}, {1}", executive, dayLabel(date, today)) : date === addDays(today, 1) ? i18nT("Tomorrow for {0}, {1}", executive, dayLabel(date, today)) : `${dayLabel(date, today)} for ${executive}`;

    const meetings = optArray(data.meetings, 'data.meetings').map((raw, i) => {
      const f = `data.meetings[${i}]`;
      const m = asRecord(raw, f);
      const pre = m.pre_read === undefined || m.pre_read === null ? undefined : asRecord(m.pre_read, `${f}.pre_read`);
      const status = pre ? str(pre.status, `${f}.pre_read.status`).toLowerCase() : undefined;
      if (status && !(PRE_READ as readonly string[]).includes(status)) throw new ArtifactError(`${f}.pre_read.status`, `use one of ${PRE_READ.join(', ')}.`);
      const decision = optStr(m.decision);
      const start = str(m.start, `${f}.start`);
      const end = optStr(m.end);
      return { start, end, title: str(m.title, `${f}.title`), why: optStr(m.why), you: optStr(m.you_need_to), decision, pre: pre ? { status: status as (typeof PRE_READ)[number], label: optStr(pre.label), href: optStr(pre.href) } : undefined, alert: Boolean(decision) || status === 'not_arrived' };
    });
    const byTitle = new Map(meetings.map((m) => [m.title.toLowerCase(), m]));
    const todo = optArray(data.to_do, 'data.to_do').map((raw, i) => {
      const f = `data.to_do[${i}]`;
      const t = asRecord(raw, f);
      const meeting = optStr(t.meeting);
      return { text: str(t.text, `${f}.text`), detail: optStr(t.detail), meeting, when: optStr(t.when), alert: t.urgent === true || Boolean(meeting && byTitle.get(meeting.toLowerCase())?.alert) };
    });
    const unknowns = unknownNotes(data.unknowns, 'data.unknowns', true);
    const logistics = optArray(data.logistics, 'data.logistics').map((raw, i) => {
      const rec = asRecord(raw, `data.logistics[${i}]`);
      return { label: str(rec.label, `data.logistics[${i}].label`), value: str(rec.value, `data.logistics[${i}].value`) };
    });
    const next = data.next_day === undefined || data.next_day === null ? undefined : asRecord(data.next_day, 'data.next_day');
    const nextItems = next ? optStrings(next.items, 'data.next_day.items') : [];

    const blocks: Block[] = [];
    if (todo.length) {
      blocks.push({
        kind: 'section', heading: i18nT("What you need to do {0}", day), fold: { open: true },
        blocks: [{ kind: 'grid', wide: true, actions: true, lead: true, columns: [{ label: i18nT('What') }, { label: i18nT('Meeting') }, { label: i18nT('When'), when: true }],
          rows: todo.map((t) => ({ alert: t.alert, cells: [{ text: t.text, sub: t.detail }, t.meeting ?? '', t.when ?? ''] })) }],
      });
    }
    const tz = optStr(data.time_zone);
    const lede = [tz ? i18nT("All times {0}.", tz) : '', optStr(data.meetings_note) ?? ''].filter(Boolean).join(' ');
    const last = meetings[meetings.length - 1];
    // The day on a time grid, when the times can be read: overlaps show as double-booked.
    const dayItems: CalendarItem[] = meetings.map((m) => ({ date, label: m.title, kind: 'meeting', start: m.start, ...(m.end ? { end: m.end } : {}), ...(m.alert ? { flag: true } : {}), ...(m.decision ? { note: i18nT("Decide: {0}", m.decision) } : m.you ? { note: m.you } : {}) }));
    const clashes = calendarAttention(dayItems, today).filter((a) => a.why === 'double-booked');
    if (meetings.some((m) => clockMinutes(m.start) !== undefined)) {
      blocks.push({ kind: 'section', heading: i18nT(`The day at a glance`), fold: { open: true, summary: `${plural(meetings.length, 'meeting')}${clashes.length ? `, ${clashes.length} double-booked` : ''}` },
        blocks: [{ kind: 'calendar', today, items: dayItems, view: 'day', views: ['day'] }] });
    }
    blocks.push({
      kind: 'section', heading: i18nT('Meeting by meeting'), ...(lede ? { lede } : {}),
      fold: { open: true, summary: meetings.length ? `${plural(meetings.length, 'meeting')}, ${meetings[0].start} to ${last.end ?? last.start}` : i18nT('No meetings') },
      blocks: [{
        kind: 'grid', wide: true, actions: true, empty: i18nT("No meetings {0}.", day),
        columns: [{ label: i18nT('Time'), when: true }, { label: i18nT('Meeting') }, { label: i18nT('Why it’s on your calendar') }, { label: i18nT('You need to') }, { label: 'Pre-read' }],
        rows: meetings.map((m) => {
          const pre: GridCell | string = !m.pre ? i18nT('Not stated')
            : m.pre.status === 'not_arrived' ? { text: i18nT('Not arrived'), pill: 'alert' }
            : m.pre.status === 'none' ? m.pre.label ?? i18nT('None needed')
            : { text: m.pre.label ?? i18nT('Ready'), href: m.pre.href };
          return { alert: m.alert, cells: [m.end ? `${m.start}–${m.end}` : m.start, m.title, m.why ?? '', m.you ?? (m.decision ? i18nT("Decide on {0}", m.decision) : ''), pre] };
        }),
      }],
    });
    if (unknowns.length) blocks.push({ kind: 'section', heading: i18nT('Not known yet'), fold: { open: true }, blocks: unknowns });
    if (logistics.length) {
      blocks.push({ kind: 'section', heading: i18nT('Rooms and logistics'), fold: { open: false, summary: `${plural(logistics.length, 'item')} · ${preview(`${logistics[0].label}: ${logistics[0].value}`)}` }, blocks: [{ kind: 'facts', items: logistics }] });
    }
    if (nextItems.length) {
      blocks.push({
        kind: 'section', heading: optStr(next?.label) ?? `${WEEKDAY_NAMES[utc(addDays(date, 1)).getUTCDay()]} at a glance`,
        fold: { open: false, summary: optStr(next?.summary) ?? `${plural(nextItems.length, 'item')} · ${preview(nextItems[0])}` },
        blocks: [{ kind: 'list', items: nextItems.map((text) => ({ text: sentence(text) })) }],
      });
    }

    const decisions = meetings.filter((m) => m.decision);
    const missing = meetings.filter((m) => m.pre?.status === 'not_arrived').length;
    const parts: string[] = [];
    if (decisions.length === 1) parts.push(i18nT("The {0} needs your decision on {1}", decisions[0].start, trimEnd(decisions[0].decision as string)));
    else if (decisions.length > 1) parts.push(`${decisions.length} meetings need your decision; first, the ${decisions[0].start} on ${trimEnd(decisions[0].decision as string)}`);
    if (missing) parts.push(`${plural(missing, 'pre-read')} ${missing === 1 ? 'hasn’t' : 'haven’t'} arrived`);
    if (clashes.length) parts.push(`${clashes.map((c) => c.item.label).slice(0, 2).join(' and ')}${clashes.length > 2 ? ` and ${clashes.length - 2} more` : ''} overlap at ${clashes[0].item.start}`);
    const body = parts.length ? `${parts.join('; ')}.` : todo.length ? `${plural(todo.length, 'thing')} to do; nothing needs a decision.` : i18nT('Nothing needs a decision and no pre-read is missing.');
    const lead = meetings.length ? `${plural(meetings.length, 'meeting')}. ${body.charAt(0).toUpperCase()}${body.slice(1)}` : i18nT("No meetings {0}.{1}", day, todo.length ? i18nT(" {0} to do.", plural(todo.length, 'thing')) : '');
    const needs = decisions.length > 0 || missing > 0 || clashes.length > 0 || unknowns.length > 0 || todo.some((t) => t.alert);
    return {
      title, lead, leadAlert: needs, blocks, modelOnly: 0, clean: !needs && !todo.length,
      summary: i18nT("Day-ahead brief, {0}{1}", plural(meetings.length, 'meeting'), decisions.length ? `, ${plural(decisions.length, 'decision')}` : ''),
      basisNote: preparedBy(data),
    };
  },
};

// ---------------------------------------------------------------------------
// Scheduling queue: requests that need the executive's yes or no, clashes,
// holds about to lapse, and what the assistant will settle
// ---------------------------------------------------------------------------

const HANDLERS = ['executive', 'assistant'] as const;

export const schedulingQueueBuilder: Builder = {
  label: 'Scheduling queue',
  task: 'plan',
  build(data) {
    const executive = str(data.executive, 'data.executive');
    const exec = firstName(executive);
    const assistant = optStr(data.assistant);
    const today = readToday(data);
    const requests = optArray(data.requests, 'data.requests').map((raw, i) => {
      const f = `data.requests[${i}]`;
      const r = asRecord(raw, f);
      const byText = optStr(r.answer_by);
      const by = byText && /^\d{4}-\d{2}-\d{2}$/.test(byText) ? readDate(byText, `${f}.answer_by`) : undefined;
      return { request: str(r.request, `${f}.request`), from: str(r.from, `${f}.from`), proposed: optStr(r.proposed), suggestion: optStr(r.suggestion), by, byText: by ? undefined : byText };
    }).sort((a, b) => (a.by ?? '9999').localeCompare(b.by ?? '9999'));
    const conflicts = optArray(data.conflicts, 'data.conflicts').map((raw, i) => {
      const f = `data.conflicts[${i}]`;
      const c = asRecord(raw, f);
      const handler = str(c.handler, `${f}.handler`).toLowerCase();
      if (!(HANDLERS as readonly string[]).includes(handler)) throw new ArtifactError(`${f}.handler`, `use executive or assistant: who settles this clash.`);
      return { when: str(c.when, `${f}.when`), what: str(c.what, `${f}.what`), suggestion: optStr(c.suggestion), handler: handler as (typeof HANDLERS)[number], note: optStr(c.note) };
    });
    const holds = optArray(data.holds, 'data.holds').map((raw, i) => {
      const f = `data.holds[${i}]`;
      const h = asRecord(raw, f);
      const expires = readDate(h.expires, `${f}.expires`);
      return { hold: str(h.hold, `${f}.hold`), for: optStr(h.for), expires, time: optStr(h.expires_time), plan: optStr(h.plan), soon: expires <= addDays(today, 1) };
    }).sort((a, b) => a.expires.localeCompare(b.expires));
    const settling = optStrings(data.settling, 'data.settling');
    const scheduled = optStrings(data.scheduled, 'data.scheduled');

    const byLabel = (r: (typeof requests)[number]) => (r.by ? (r.by < today ? i18nT("Overdue since {0}", shortDate(r.by, today)) : r.by === today ? 'Today' : shortDate(r.by, today)) : r.byText ?? '');
    const blocks: Block[] = [];
    if (requests.length) {
      const grid: Block = { kind: 'grid', wide: true, actions: true, columns: [{ label: i18nT('Request') }, { label: i18nT('From') }, { label: i18nT('Proposed') }, { label: i18nT('My suggestion') }, { label: i18nT('Answer by'), when: true }],
        rows: requests.map((r) => ({ alert: Boolean(r.by && r.by <= today), cells: [r.request, r.from, r.proposed ?? '', r.suggestion ?? '', byLabel(r)] })) };
      const dueNow = requests.filter((r) => r.by && r.by <= today).length;
      blocks.push({ kind: 'section', heading: i18nT("Needs {0}", exec), fold: { open: true, summary: `${plural(requests.length, 'request')}${dueNow ? `, ${dueNow} to answer today` : ''} · ${preview(requests[0].request)}` }, blocks: [grid] });
    }
    const execConflicts = conflicts.filter((c) => c.handler === 'executive');
    if (conflicts.length) {
      const grid: Block = { kind: 'grid', wide: true, actions: true, columns: [{ label: i18nT('When'), when: true }, { label: i18nT('What clashes') }, { label: i18nT('My suggestion') }, { label: i18nT('Who handles') }],
        rows: conflicts.map((c) => ({ alert: c.handler === 'executive', cells: [c.when, c.what, c.suggestion ?? '', c.handler === 'executive'
          ? { text: `${exec}: ${c.note ?? 'needs your OK'}`, pill: 'alert' }
          : { text: `${assistant ? firstName(assistant) : i18nT('Assistant')}: ${c.note ?? 'handling it'}`, pill: 'plain' }] })) };
      blocks.push({ kind: 'section', heading: i18nT('Conflicts'), fold: { open: execConflicts.length > 0, summary: `${plural(conflicts.length, 'conflict')}${execConflicts.length ? `, ${execConflicts.length} for ${exec}` : ''} · ${preview(conflicts[0].what)}` }, blocks: [grid] });
    }
    const soon = holds.filter((h) => h.soon);
    if (holds.length) {
      const grid: Block = { kind: 'grid', wide: true, actions: true, columns: [{ label: i18nT('Hold') }, { label: i18nT('For') }, { label: i18nT('Expires'), when: true }, { label: i18nT('What I’ll do') }],
        rows: holds.map((h) => ({ alert: h.soon, cells: [h.hold, h.for ?? '', `${h.expires < today ? i18nT('Expired ') : ''}${shortDate(h.expires, today)}${h.time ? `, ${h.time}` : ''}`, h.plan ?? ''] })) };
      blocks.push({ kind: 'section', heading: i18nT('Holds expiring'), fold: { open: soon.length > 0, summary: `${plural(holds.length, 'hold')} · ${preview(`${holds[0].hold}: expires ${shortDate(holds[0].expires, today)}${holds[0].time ? `, ${holds[0].time}` : ''}`)}` }, blocks: [grid] });
    }
    const deadlines: CalendarItem[] = [
      ...requests.filter((r) => r.by).map((r): CalendarItem => ({ date: r.by as string, label: i18nT("Answer: {0}", r.request), kind: 'due', ...(r.proposed ? { note: i18nT("Proposed: {0}", r.proposed) } : {}) })),
      ...holds.map((h): CalendarItem => ({ date: h.expires, label: i18nT("Hold expires: {0}", h.hold), kind: 'due', ...(h.time ? { start: h.time } : {}), ...(h.plan ? { note: h.plan } : {}) })),
    ];
    if (deadlines.length >= 2) {
      blocks.push({ kind: 'section', heading: i18nT('Deadlines on the calendar'), fold: { open: false, summary: `${plural(deadlines.length, 'deadline')} · answers due and holds expiring` }, blocks: [{ kind: 'calendar', today, items: deadlines }] });
    }
    if (settling.length) blocks.push({ kind: 'section', heading: i18nT('I’ll settle'), lede: i18nT('Within what you’ve told me to handle. Say if you want any of these back.'), blocks: [{ kind: 'list', items: settling.map((text) => ({ text: sentence(text) })) }] });
    if (scheduled.length) blocks.push({ kind: 'section', heading: i18nT('Scheduled this week'), blocks: [{ kind: 'list', items: scheduled.map((text) => ({ text })) }] });
    for (const b of blocks) if (b.kind === 'section' && !b.fold) b.fold = { open: false, summary: foldSummary(b.blocks, today) };

    const total = requests.length + conflicts.length + holds.length + settling.length + scheduled.length;
    const first = requests[0];
    const lead = first
      ? `${plural(requests.length, 'request')} ${requests.length === 1 ? 'needs' : 'need'} a yes or no from ${exec}. First: ${first.request} (${first.from})${first.by ? (first.by < today ? `, overdue since ${shortDate(first.by, today)}` : first.by === today ? ', answer today' : `, answer by ${shortDate(first.by, today)}`) : first.byText ? `, answer by ${first.byText}` : ''}.`
      : execConflicts.length
        ? `${plural(execConflicts.length, 'conflict')} ${execConflicts.length === 1 ? 'needs' : 'need'} ${possessive(exec)} OK. First: ${execConflicts[0].when}, ${endSentence(execConflicts[0].what)}`
        : soon.length
          ? `${plural(soon.length, 'hold')} ${soon.length === 1 ? 'expires' : 'expire'} by tomorrow. First: ${soon[0].hold}, ${shortDate(soon[0].expires, today)}${soon[0].time ? `, ${soon[0].time}` : ''}.`
          : total ? i18nT("Nothing needs {0}.{1}", exec, settling.length ? i18nT(" I’ll settle {0}.", plural(settling.length, 'item')) : '') : i18nT('Nothing in the scheduling queue.');
    const needs = requests.length > 0 || execConflicts.length > 0 || soon.length > 0;
    return {
      title: optStr(data.period) ? i18nT("Scheduling queue, {0}", optStr(data.period)) : i18nT('Scheduling queue'),
      lead, leadAlert: needs, blocks, modelOnly: 0, clean: !needs,
      glance: total ? [
        { label: `need ${possessive(exec)} yes or no`, value: requests.length, ...(requests.length ? { tone: 'alert' as const } : {}) },
        { label: 'conflicts', value: conflicts.length, ...(execConflicts.length ? { tone: 'alert' as const } : {}) },
        { label: 'holds expiring', value: holds.length },
        { label: i18nT('I’ll settle'), value: settling.length },
      ] : undefined,
      summary: i18nT("Scheduling queue, {0} for {1}", plural(requests.length, 'request'), exec),
      basisNote: preparedBy(data),
    };
  },
};

// ---------------------------------------------------------------------------
// Delegated inbox: what needs the executive personally, drafts waiting for
// their OK, what the assistant will handle, and what is for information
// ---------------------------------------------------------------------------

export const delegatedInboxBuilder: Builder = {
  label: 'Delegated inbox',
  task: 'summarize_sources',
  build(data) {
    const executive = str(data.executive, 'data.executive');
    const exec = firstName(executive);
    const today = readToday(data);
    const date = optDate(data.date, 'data.date') ?? today;
    const coverage = asRecord(data.coverage, 'data.coverage');
    const read = str(coverage.read, 'data.coverage.read');
    if (typeof coverage.complete !== 'boolean') throw new ArtifactError('data.coverage.complete', 'say whether every email in scope was read (true or false).');
    const notRead = optStr(coverage.not_read);
    const gaps = optStrings(coverage.gaps, 'data.coverage.gaps');
    const partial = !coverage.complete || gaps.length > 0;

    const needs = optArray(data.needs_executive, 'data.needs_executive').map((raw, i) => {
      const f = `data.needs_executive[${i}]`;
      const n = asRecord(raw, f);
      return { text: str(n.text, `${f}.text`), why: str(n.why, `${f}.why`), by: optDate(n.by, `${f}.by`), sources: readSources(n.sources, `${f}.sources`, true) };
    }).sort((a, b) => (a.by ?? '9999').localeCompare(b.by ?? '9999'));
    const drafts = optArray(data.drafts, 'data.drafts').map((raw, i) => {
      const f = `data.drafts[${i}]`;
      const d = asRecord(raw, f);
      return { text: str(d.text, `${f}.text`), draft: str(d.draft, `${f}.draft`), why: optStr(d.why), sources: readSources(d.sources, `${f}.sources`, true) };
    });
    const handling = optArray(data.handling, 'data.handling').map((raw, i) => {
      const f = `data.handling[${i}]`;
      const h = asRecord(raw, f);
      return { email: str(h.email, `${f}.email`), from: str(h.from, `${f}.from`), action: str(h.action, `${f}.action`) };
    });
    const fyi = optArray(data.fyi, 'data.fyi').map((raw, i) => {
      const f = `data.fyi[${i}]`;
      const rec = asRecord(raw, f);
      const when = optStr(rec.date);
      const meta = [optStr(rec.from), when && isIsoDate(when) ? shortDate(when, today) : when].filter(Boolean).join(', ');
      const text = str(rec.text, `${f}.text`);
      return { text, line: meta ? `${trimEnd(text)} (${meta}).` : sentence(text) };
    });

    const blocks: Block[] = [];
    if (needs.length) {
      blocks.push({
        kind: 'section', heading: i18nT("Needs {0}", exec), fold: { open: true, summary: `${plural(needs.length, 'item')} · ${preview(needs[0].text)}` },
        blocks: needs.map((n, i): IssueBlock => ({
          kind: 'issue', heading: n.text, alert: true, open: i === 0,
          alertTags: [n.by ? `${exec} · ${n.by < today ? `overdue since ${shortDate(n.by, today)}` : n.by === today ? 'today' : `by ${shortDate(n.by, today)}`}` : exec],
          explanation: n.why, explanationLabel: i18nT('Why only you'),
          where: sourceLine(n.sources, today), whereHref: n.sources[0]?.href,
        })),
      });
    }
    if (drafts.length) {
      blocks.push({
        kind: 'section', heading: i18nT('Drafted, waiting for your OK'), lede: i18nT('Nothing has been sent. Open the original email and reply there when your app allows it; copy and edit the draft text. Open in email starts a new message.'),
        fold: { open: true, summary: `${plural(drafts.length, 'draft')} · ${preview(drafts[0].text)}` },
        blocks: drafts.map((d, i): IssueBlock => ({
          kind: 'issue', heading: d.text, tags: [i18nT('Drafted')],
          ...(d.why ? { explanation: d.why, explanationLabel: i18nT('Why') } : {}),
          draft: { text: d.draft, id: `draft-${i + 1}`, mail: { to: /@/.test(d.sources[0]?.sender ?? '') ? d.sources[0]?.sender : undefined, subject: d.sources[0]?.subject ? (/^re:/i.test(d.sources[0].subject) ? d.sources[0].subject : i18nT("Re: {0}", d.sources[0].subject)) : undefined } },
          where: sourceLine(d.sources, today), whereHref: d.sources[0]?.href,
        })),
      });
    }
    if (handling.length) {
      const grid: Block = { kind: 'grid', wide: true, columns: [{ label: i18nT('Email') }, { label: i18nT('From') }, { label: i18nT('What I’ll do') }], rows: handling.map((h) => ({ cells: [h.email, h.from, h.action] })) };
      blocks.push({ kind: 'section', heading: i18nT('I’ll handle'), fold: { open: false, summary: `${plural(handling.length, 'item')} · ${preview(`${handling[0].email}: ${handling[0].action}`)}` }, blocks: [grid] });
    }
    if (fyi.length) blocks.push({ kind: 'section', heading: i18nT('For your information'), fold: { open: false, summary: `${plural(fyi.length, 'item')} · ${preview(fyi[0].text)}` }, blocks: [{ kind: 'list', items: fyi.map((f) => ({ text: f.line })) }] });
    if (!needs.length && !drafts.length && !handling.length && !fyi.length) {
      blocks.push({ kind: 'note', text: partial ? i18nT('Nothing found yet in the emails read; not every email in scope was read.') : i18nT('No emails needed action, a reply or a note.') });
    }
    blocks.push({
      kind: 'section', heading: i18nT('Coverage and gaps'),
      fold: { open: partial || Boolean(notRead), summary: partial ? i18nT("Partial: {0}", gaps.length ? plural(gaps.length, 'gap') : i18nT("not every email was read")) : notRead ? i18nT('Some emails left unread on purpose') : i18nT('Every email in scope was read') },
      blocks: [
        { kind: 'facts', items: [
          { label: 'Read', value: read },
          ...(notRead ? [{ label: i18nT('Not read'), value: notRead }] : []),
          { label: i18nT('Delegation'), value: optStr(data.delegation) ?? i18nT("I acted only within what {0} has said I can handle", exec) },
        ] },
        ...(gaps.length ? [{ kind: 'list' as const, items: gaps.map((text) => ({ text })) }] : partial ? [{ kind: 'list' as const, items: [{ text: i18nT('Not every email in scope was read.') }] }] : []),
      ],
    });

    const first = needs[0];
    const partialNote = partial ? i18nT(' Not every email was read; see Coverage and gaps.') : '';
    const lead = first
      ? `${plural(needs.length, 'email')} ${needs.length === 1 ? 'needs' : 'need'} ${exec} personally. First: ${first.by ? `${trimEnd(first.text)} by ${shortDate(first.by, today)}.` : endSentence(first.text)}${partialNote}`
      : drafts.length
        ? i18nT("Nothing needs {0} personally. {1} {2} for {3} OK.{4}", exec, plural(drafts.length, 'draft'), drafts.length === 1 ? 'waits' : 'wait', possessive(exec), partialNote)
        : partial
          ? i18nT("Partial: not every email was read. Nothing found yet that needs {0}.", exec)
          : i18nT("Nothing needs {0}.{1}", exec, handling.length ? i18nT(" I’ll handle {0}.", plural(handling.length, 'email')) : '');
    return {
      title: `${possessive(exec)} inbox, ${shortDate(date, today)}`,
      lead, leadAlert: needs.length > 0 || partial, blocks, modelOnly: 0, clean: !needs.length && !drafts.length && !partial,
      glance: needs.length + drafts.length + handling.length + fyi.length ? [
        { label: `need ${exec}`, value: needs.length, ...(needs.length ? { tone: 'alert' as const } : {}) },
        { label: 'drafted for approval', value: drafts.length },
        { label: i18nT('I’ll handle'), value: handling.length },
        { label: 'for information', value: fyi.length },
      ] : undefined,
      summary: i18nT("Delegated inbox, {0} for {1}{2}", plural(needs.length, 'email'), exec, drafts.length ? `, ${plural(drafts.length, 'draft')}` : ''),
      basisNote: preparedBy(data),
    };
  },
};

// ---------------------------------------------------------------------------
// Commitments ledger: what the executive promised, and what is owed to them
// ---------------------------------------------------------------------------

interface Commitment { record?: string; seen?: string; text: string; party: string; madeIn: string; due?: string; dueText?: string; done: boolean; tag?: BasisTag; inferred: boolean; late: boolean; overdue: boolean; when: string }

function readCommitments(value: unknown, field: string, partyKey: 'to' | 'from', today: string, counts: { modelOnly: number; inferred: number }): Commitment[] {
  const order = (c: Commitment) => (c.done ? 5 : c.overdue ? 0 : c.late ? 1 : c.due ? 2 : c.dueText ? 3 : 4);
  return optArray(value, field).map((raw, i) => {
    const f = `${field}[${i}]`;
    const rec = asRecord(raw, f);
    const basis = readBasis(rec.basis, `${f}.basis`);
    if (isModelOnly(basis)) counts.modelOnly++;
    const inferred = rec.inferred === true;
    if (inferred) counts.inferred++;
    const done = rec.done === true || /^(done|complete|completed|closed|kept)$/i.test(optStr(rec.status) ?? '');
    const due = optDate(rec.due, `${f}.due`);
    const dueText = optStr(rec.due_text);
    const when = whenLabel(due, dueText, today, done);
    return {
      record: optStr(rec.record_id), seen: optStr(rec.seen_updated_at ?? rec.updated_at),
      text: str(rec.text, `${f}.text`), party: str(rec[partyKey], `${f}.${partyKey}`), madeIn: optStr(rec.made_in) ?? '', due, dueText, done,
      tag: inferred ? { text: i18nT('Inferred from wording; check') } : basisTag(basis), inferred, late: when.late, overdue: Boolean(due && !done && due < today), when: when.text,
    };
  }).sort((a, b) => order(a) - order(b) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
}

function commitmentSection(heading: string, partyLabel: string, rows: Commitment[], empty: string): Block {
  const overdue = rows.filter((r) => r.overdue).length;
  const open = rows.filter((r) => !r.done);
  const firstOpen = open[0];
  return {
    kind: 'section', heading,
    fold: { open: rows.length > 0, summary: rows.length ? [overdue ? `${overdue} overdue` : plural(open.length, 'open item'), firstOpen ? preview(`${firstOpen.text}, ${partyLabel === 'To' ? 'to' : 'from'} ${firstOpen.party}`) : 'all done'].join(' · ') : empty },
    blocks: [{
      kind: 'grid', wide: true, actions: true, lead: true, empty,
      columns: [{ label: i18nT('What') }, { label: partyLabel }, { label: i18nT('Made in') }, { label: i18nT('When'), when: true }],
      rows: rows.map((r) => ({ alert: r.late && !r.done, done: r.done, cells: [{ text: r.text, tag: r.tag }, r.party, r.madeIn, r.when], kw: actionPayload({ text: r.text, due: r.due, done: r.done, record: r.record, seen: r.seen, counterparty: r.party }) })),
    }],
  };
}

export const commitmentsLedgerBuilder: Builder = {
  label: 'Commitments ledger',
  task: 'track_actions',
  build(data) {
    const executive = str(data.executive ?? data.person, 'data.executive');
    const exec = firstName(executive);
    const today = readToday(data);
    const counts = { modelOnly: 0, inferred: 0 };
    const owes = readCommitments(data.owed_by, 'data.owed_by', 'to', today, counts);
    const owed = readCommitments(data.owed_to, 'data.owed_to', 'from', today, counts);
    const method = optStrings(data.method, 'data.method');
    const blocks: Block[] = [
      commitmentSection(i18nT("What {0} owes", exec), 'To', owes, i18nT("Nothing found that {0} owes.", exec)),
      commitmentSection(i18nT("Owed to {0}", exec), i18nT('From'), owed, i18nT("Nothing found that is owed to {0}.", exec)),
    ];
    // Both directions on one calendar: what they owe is due; what is owed to them is flagged once late.
    const dated: CalendarItem[] = [
      ...owes.filter((c) => c.due).map((c): CalendarItem => ({ date: c.due as string, label: `${c.text} (to ${c.party})`, kind: 'due', ...(c.done ? { done: true } : {}) })),
      ...owed.filter((c) => c.due).map((c): CalendarItem => ({ date: c.due as string, label: i18nT("From {0}: {1}", c.party, c.text), kind: 'other', ...(c.done ? { done: true } : c.overdue ? { flag: true, note: i18nT('Overdue to you') } : {}) })),
    ];
    if (dated.filter((c) => !c.done).length >= 2) blocks.push({ kind: 'section', heading: i18nT('On the calendar'), fold: { open: false, summary: `${plural(dated.filter((c) => !c.done).length, 'date')} · both directions` }, blocks: [{ kind: 'calendar', today, items: dated }] });
    if (method.length) blocks.push({ kind: 'section', heading: i18nT('How this list was built'), fold: { open: false, summary: `${plural(method.length, 'note')} · ${preview(method[0])}` }, blocks: [{ kind: 'list', items: method.map((text) => ({ text: sentence(text) })) }] });

    const late = owes.filter((c) => c.overdue);
    const dueToday = owes.filter((c) => c.late && !c.overdue);
    const owedLate = owed.filter((c) => c.overdue);
    const first = late[0] ?? dueToday[0];
    const lead = late.length === 1
      ? `${exec} owes 1 overdue item: ${trimEnd(late[0].text)} to ${late[0].party}, promised for ${shortDate(late[0].due as string, today)}.`
      : late.length > 1
        ? `${exec} owes ${late.length} overdue items. Oldest: ${trimEnd(late[0].text)} to ${late[0].party}, promised for ${shortDate(late[0].due as string, today)}.`
        : dueToday.length
          ? `${exec} owes ${plural(dueToday.length, 'item')} today. First: ${trimEnd(dueToday[0].text)} to ${dueToday[0].party}.`
          : owedLate.length
            ? i18nT("Nothing {0} owes is overdue. {1} owed to {2} {3} overdue; first: {4} from {5}.", exec, plural(owedLate.length, 'item'), exec, owedLate.length === 1 ? 'is' : 'are', trimEnd(owedLate[0].text), owedLate[0].party)
            : owes.length || owed.length
              ? i18nT("Nothing overdue either way. {0} has {1}; {2} {3} owed to {4}.", exec, plural(owes.filter((c) => !c.done).length, 'open commitment'), plural(owed.filter((c) => !c.done).length, 'item'), owed.filter((c) => !c.done).length === 1 ? 'is' : 'are', exec)
              : i18nT("No commitments found{0}.", optStr(data.period) ? i18nT(" for {0}", optStr(data.period)) : '');
    return {
      title: `${possessive(exec)} commitments, ${shortDate(today, today)}`,
      lead, leadAlert: Boolean(first) || owedLate.length > 0, blocks, modelOnly: counts.modelOnly,
      clean: !first && !owedLate.length,
      summary: i18nT("Commitments ledger, {0}{1}", plural(owes.filter((c) => !c.done).length, 'open commitment'), late.length ? i18nT(", {0} overdue", late.length) : ''),
      basisNote: joinNotes(counts.inferred ? `${plural(counts.inferred, 'item')} ${counts.inferred === 1 ? 'is' : 'are'} inferred from wording; check ${counts.inferred === 1 ? 'it' : 'them'}.` : undefined, preparedBy(data)),
    };
  },
};

// ---------------------------------------------------------------------------
// Trip itinerary: every booking with its confirmation, what isn't confirmed,
// who to call and what to do if something goes wrong
// ---------------------------------------------------------------------------

const TRIP_STATUS: Record<string, { label: string; lead: string }> = {
  confirmed: { label: 'Confirmed', lead: 'is confirmed' },
  not_confirmed: { label: 'Not confirmed', lead: 'isn’t confirmed' },
  requested: { label: 'Requested', lead: 'isn’t confirmed' },
  waitlisted: { label: 'Waitlisted', lead: 'is waitlisted' },
  cancelled: { label: 'Cancelled', lead: 'was cancelled' },
};

function dateRange(from: string, to: string, today: string): string {
  if (from === to) return shortDate(from, today);
  const a = shortDate(from, today);
  const b = shortDate(to, today);
  if (from.slice(0, 7) === to.slice(0, 7) && !a.includes(',')) return `${a} to ${Number(to.slice(8, 10))}`;
  return `${a} to ${b}`;
}

export const tripItineraryBuilder: Builder = {
  label: 'Trip itinerary',
  task: 'plan',
  build(data) {
    str(data.traveller ?? data.executive, 'data.traveller');
    const destination = str(data.destination, 'data.destination');
    const today = readToday(data);
    const seen = new Set<string>();
    const days = optArray(data.days, 'data.days').map((raw, i) => {
      const f = `data.days[${i}]`;
      const d = asRecord(raw, f);
      const date = readDate(d.date, `${f}.date`);
      if (seen.has(date)) throw new ArtifactError(`${f}.date`, `${date} appears twice; put each day's bookings under one entry.`);
      seen.add(date);
      const items = optArray(d.items, `${f}.items`).map((rawItem, j) => {
        const g = `${f}.items[${j}]`;
        const it = asRecord(rawItem, g);
        const status = str(it.status, `${g}.status`).toLowerCase().replace(/[\s-]+/g, '_');
        if (!TRIP_STATUS[status]) throw new ArtifactError(`${g}.status`, `use one of ${Object.keys(TRIP_STATUS).join(', ')}.`);
        return { time: str(it.time, `${g}.time`), what: str(it.what, `${g}.what`), confirmation: optStr(it.confirmation), status, note: optStr(it.note), date };
      });
      if (!items.length) throw new ArtifactError(`${f}.items`, 'list at least one booking or plan for this day, or leave the day out.');
      return { date, items };
    }).sort((a, b) => a.date.localeCompare(b.date));
    if (!days.length) throw new ArtifactError('data.days', 'an itinerary needs at least one day with bookings.');
    const contacts = optArray(data.contacts, 'data.contacts').map((raw, i) => {
      const rec = asRecord(raw, `data.contacts[${i}]`);
      return { who: str(rec.who, `data.contacts[${i}].who`), role: optStr(rec.role) ?? '', phone: optStr(rec.phone) ?? '' };
    });
    const fallbacks = optStrings(data.fallbacks, 'data.fallbacks');
    const bring = optStrings(data.bring, 'data.bring');

    const attention = days.flatMap((d) => d.items.filter((it) => it.status !== 'confirmed'));
    const blocks: Block[] = [];
    if (attention.length) {
      blocks.push({
        kind: 'section', heading: i18nT('Needs attention'), fold: { open: true },
        blocks: attention.map((it) => ({ kind: 'note', alert: true, label: `${TRIP_STATUS[it.status].label}: ${trimEnd(it.what)}, ${shortDate(it.date, today)}, ${it.time}`, text: it.note ?? i18nT('No confirmation found yet.') })),
      });
    }
    const timesNote = optStr(data.times_note);
    blocks.push({
      kind: 'section', heading: i18nT('Trip at a glance'), fold: { open: !attention.length, summary: `${plural(days.length, 'day')}, ${plural(days.reduce((n, d) => n + d.items.length, 0), 'booking')}` },
      blocks: [{ kind: 'calendar', today, start: days[0].date, items: days.flatMap((d) => d.items.map((it): CalendarItem => ({ date: d.date, label: it.what, kind: 'other', start: it.time, ...(it.status !== 'confirmed' ? { flag: true, note: TRIP_STATUS[it.status].label } : it.confirmation ? { note: it.confirmation } : {}) }))) }],
    });
    days.forEach((d, i) => {
      const open = d.items.filter((it) => it.status !== 'confirmed');
      const allPending = open.every((it) => it.status === 'not_confirmed' || it.status === 'requested');
      blocks.push({
        kind: 'section', heading: dayLabel(d.date, today), ...(i === 0 && timesNote ? { lede: timesNote } : {}),
        fold: { open: true, summary: `${plural(d.items.length, 'item')} · ${!open.length ? 'all confirmed' : allPending ? `${open.length} not confirmed` : `${open.length} ${open.length === 1 ? 'needs' : 'need'} attention`}` },
        blocks: [{
          kind: 'grid', wide: true, actions: true, columns: [{ label: i18nT('Time'), when: true }, { label: i18nT('What') }, { label: i18nT('Confirmation') }, { label: i18nT('Status') }],
          rows: d.items.map((it) => ({ alert: it.status !== 'confirmed', cells: [it.time, it.what, it.confirmation ?? i18nT('None yet'), { text: TRIP_STATUS[it.status].label, pill: it.status === 'confirmed' ? 'plain' : 'alert' }] })),
        }],
      });
    });
    if (contacts.length) {
      blocks.push({ kind: 'section', heading: i18nT('Contacts'), fold: { open: false, summary: `${plural(contacts.length, 'contact')} · ${contacts[0].who}${contacts[0].role ? `, ${contacts[0].role}` : ''}` },
        blocks: [{ kind: 'grid', columns: [{ label: i18nT('Who') }, { label: i18nT('Role') }, { label: i18nT('Phone') }], rows: contacts.map((c) => ({ cells: [c.who, c.role, c.phone] })) }] });
    }
    if (fallbacks.length) blocks.push({ kind: 'section', heading: i18nT('If something goes wrong'), fold: { open: false, summary: `${plural(fallbacks.length, 'fallback')} · ${preview(fallbacks[0])}` }, blocks: [{ kind: 'list', items: fallbacks.map((text) => ({ text: sentence(text) })) }] });
    if (bring.length) blocks.push({ kind: 'section', heading: i18nT('Bring'), fold: { open: false, summary: `${plural(bring.length, 'item')} · ${preview(bring[0])}` }, blocks: [{ kind: 'list', items: bring.map((text) => ({ text: sentence(text) })) }] });

    const first = attention[0];
    const lead = !first
      ? i18nT('Everything is booked and confirmed.')
      : attention.length === 1
        ? `1 booking ${TRIP_STATUS[first.status].lead}: ${trimEnd(first.what)} (${shortDate(first.date, today)}, ${first.time}). Everything else has a confirmation.`
        : `${attention.length} bookings need attention. First: ${trimEnd(first.what)} (${shortDate(first.date, today)}, ${first.time}), ${TRIP_STATUS[first.status].label.toLowerCase()}.`;
    return {
      title: `${destination}, ${dateRange(days[0].date, days[days.length - 1].date, today)}`,
      lead, leadAlert: Boolean(first), blocks, modelOnly: 0, clean: !first,
      summary: i18nT("Trip itinerary, {0}{1}", destination, attention.length ? i18nT(", {0} not confirmed", attention.length) : ''),
      basisNote: preparedBy(data),
    };
  },
};

// ---------------------------------------------------------------------------
// Stakeholder card: who someone outside the team is and what is open, before
// a meeting. Relationship context only; never a rating of the person.
// ---------------------------------------------------------------------------

const JUDGMENT_FIELDS = ['rating', 'ratings', 'score', 'scores', 'rank', 'ranking', 'sentiment', 'mood', 'personality', 'assessment', 'temperament'];
const WAITING_ON = ['us', 'them', 'none'] as const;

export const stakeholderCardBuilder: Builder = {
  label: 'Stakeholder card',
  task: 'prepare_meeting',
  build(data) {
    const judged = Object.keys(data).find((k) => JUDGMENT_FIELDS.includes(k.toLowerCase()));
    if (judged) throw new ArtifactError(`data.${judged}`, 'a stakeholder card holds relationship context only: what was said and agreed, with sources. Leave out ratings, scores and judgments of the person.');
    const person = str(data.person, 'data.person');
    const them = firstName(person);
    const today = readToday(data);
    let modelOnly = 0;
    const who = optArray(data.who, 'data.who').map((raw, i) => {
      const f = `data.who[${i}]`;
      const rec = asRecord(raw, f);
      const basis = readBasis(rec.basis, `${f}.basis`);
      if (isModelOnly(basis)) modelOnly++;
      const source = optStr(rec.source);
      const tag: BasisTag | undefined = source ? { text: /^from\b/i.test(source) ? source.charAt(0).toUpperCase() + source.slice(1) : i18nT("From {0}", source) } : basisTag(basis);
      return { label: str(rec.label, `${f}.label`), value: str(rec.value, `${f}.value`), ...(tag ? { tag } : {}) };
    });
    const open = optArray(data.open_items, 'data.open_items').map((raw, i) => {
      const f = `data.open_items[${i}]`;
      const rec = asRecord(raw, f);
      const waiting = (optStr(rec.waiting_on) ?? 'none').toLowerCase();
      if (!(WAITING_ON as readonly string[]).includes(waiting)) throw new ArtifactError(`${f}.waiting_on`, 'use us (we owe the next step), them, or none.');
      const since = optDate(rec.since, `${f}.since`);
      const due = optDate(rec.due, `${f}.due`);
      const when = optStr(rec.when) ?? (since ? i18nT("Waiting since {0}", shortDate(since, today)) : due ? whenLabel(due, undefined, today, false).text : '');
      return { text: str(rec.text, `${f}.text`), status: optStr(rec.status) ?? '', waiting: waiting as (typeof WAITING_ON)[number], when };
    });
    const unknowns = unknownNotes(data.unknowns, 'data.unknowns', false);
    const history = optArray(data.history, 'data.history').map((raw, i) => {
      const f = `data.history[${i}]`;
      const rec = asRecord(raw, f);
      return { date: readDate(rec.date, `${f}.date`), what: str(rec.what, `${f}.what`), source: optStr(rec.source) ?? '' };
    }).sort((a, b) => a.date.localeCompare(b.date));
    const told = optArray(data.told_us, 'data.told_us').map((raw, i) => {
      const f = `data.told_us[${i}]`;
      const rec = asRecord(raw, f);
      const source = optStr(rec.source);
      return source ? `${trimEnd(str(rec.text, `${f}.text`))} (${source}).` : sentence(str(rec.text, `${f}.text`));
    });

    const blocks: Block[] = [];
    if (who.length) blocks.push({ kind: 'section', heading: i18nT("Who {0} is", them), fold: { open: true }, blocks: [{ kind: 'facts', items: who }] });
    const owedByUs = open.filter((o) => o.waiting === 'us');
    if (open.length) {
      const grid: GridBlock = { kind: 'grid', wide: true, actions: true, columns: [{ label: i18nT('What') }, { label: i18nT('Where it stands') }, { label: i18nT('When'), when: true }], rows: open.map((o) => ({ alert: o.waiting === 'us', cells: [o.text, o.status, o.when] })) };
      blocks.push({ kind: 'section', heading: i18nT('What’s open between you'), fold: { open: true, summary: `${plural(open.length, 'item')}${owedByUs.length ? `, ${owedByUs.length} waiting on us` : ''} · ${preview(open[0].text)}` }, blocks: [grid] });
    }
    if (unknowns.length) blocks.push({ kind: 'section', heading: i18nT('Not known'), fold: { open: true }, blocks: unknowns });
    if (history.length) {
      const latest = history[history.length - 1];
      blocks.push({
        kind: 'section', heading: i18nT('Past contact'), fold: { open: false, summary: `${plural(history.length, 'entry', 'entries')} · Latest: ${preview(trimEnd(latest.what))} (${shortDate(latest.date, today)})` },
        blocks: [{ kind: 'grid', wide: true, columns: [{ label: i18nT('Date'), when: true }, { label: i18nT('What happened') }, { label: i18nT('Source') }], rows: history.map((h) => ({ cells: [shortDate(h.date, today), h.what, h.source] })) }],
      });
    }
    if (told.length) blocks.push({ kind: 'section', heading: i18nT("What {0} has told us", them), fold: { open: false, summary: `${plural(told.length, 'item')} · ${preview(told[0])}` }, blocks: [{ kind: 'list', items: told.map((text) => ({ text })) }] });
    blocks.push({ kind: 'note', plain: true, text: i18nT('Relationship context only: what was said and agreed, with sources. This card doesn’t rate or judge the person.') });

    const lead = owedByUs.length
      ? `${plural(owedByUs.length, 'item')} ${owedByUs.length === 1 ? 'waits' : 'wait'} on us. First: ${endSentence(owedByUs[0].text)}`
      : open.length ? `${plural(open.length, 'item')} open with ${them}; nothing waits on us.` : i18nT("Nothing is open with {0}.", them);
    return {
      title: optStr(data.occasion) ? `${person}, ${optStr(data.occasion)}` : person,
      lead, leadAlert: owedByUs.length > 0, blocks, modelOnly, clean: !owedByUs.length,
      summary: i18nT("Stakeholder card, {0}", person),
      basisNote: preparedBy(data),
    };
  },
};

registerArtifactBuilder('day-ahead-brief', dayAheadBriefBuilder);
registerArtifactBuilder('scheduling-queue', schedulingQueueBuilder);
registerArtifactBuilder('delegated-inbox', delegatedInboxBuilder);
registerArtifactBuilder('commitments-ledger', commitmentsLedgerBuilder);
registerArtifactBuilder('trip-itinerary', tripItineraryBuilder);
registerArtifactBuilder('stakeholder-card', stakeholderCardBuilder);
