/**
 * Pages for people at every level, individual contributor through
 * executive: a report up to whoever they answer to (upward-report),
 * one-on-one prep from either side of the table (one-on-one), a tracker of
 * the work at their level (production-tracker), the morning roll-up
 * (morning-rollup, and the suite's status page), the end-of-day roll-up
 * with the job jar (end-of-day-rollup) and the writer's own week (my-week).
 * They are in every edition. Pages only a manager uses are in
 * managerArtifacts.ts (Team).
 *
 * The rules from the suite's manager reference hold throughout: nothing
 * ranks or scores people; every suggestion is labelled as one, with what it
 * is based on. People are listed by name, never sorted by how well they do.
 */
import {
  ArtifactError,
  asRecord,
  humanize,
  list,
  optArray,
  optStr,
  optStrings,
  plural,
  readCalendarItems,
  registerArtifactBuilder,
  str,
  todayIso,
  type Builder,
} from './artifacts';
import { shortDate, type ActionItem, type Block, type Card } from './viz';
import { buildDaily } from './dailyArtifacts';
import { goalTime, hm, jarRows, renderJobJar, type JarGoal, type JarSliceInput } from './jobJar';
import { t as i18nT } from '../../i18n/t';
// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

export interface Suggestion {
  kind: string;
  text: string;
  basis?: string;
  people: string[];
}

export function readSuggestions(value: unknown, field: string): Suggestion[] {
  return optArray(value, field).map((raw, i) => {
    const rec = asRecord(raw, `${field}[${i}]`);
    return {
      kind: (optStr(rec.kind) ?? 'other').toLowerCase(),
      text: str(rec.text, `${field}[${i}].text`),
      basis: optStr(rec.basis),
      people: optStrings(rec.people ?? rec.managers ?? rec.units, `${field}[${i}].people`),
    };
  });
}

/**
 * Suggestions grouped by kind, each a small card that says it is a
 * suggestion and what it rests on. Order of kinds is fixed so the page
 * reads the same every time.
 */
export function suggestionSections(items: Suggestion[], kinds: [string, string][], lede: string): Block[] {
  if (!items.length) return [];
  // One section, ordered by kind; the kind is a small label on each card,
  // so the reader sees all suggestions at once without a heading for each.
  const order = new Map(kinds.map(([k], i) => [k, i]));
  const label = new Map(kinds);
  const sorted = [...items].sort((a, b) => (order.get(a.kind) ?? 99) - (order.get(b.kind) ?? 99));
  return [{ kind: 'section', heading: i18nT('Suggestions to plan with'), fold: { summary: plural(items.length, 'suggestion') }, lede, blocks: [{ kind: 'cards', cards: sorted.map((s) => card(s, label.get(s.kind) ?? humanize(s.kind))) }] }];
}

function card(s: Suggestion, kind: string): Card {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = [
    s.people.length ? `<p class="muted">${esc(s.people.join(', '))}</p>` : '',
    `<p class="muted">Based on: ${esc(s.basis ?? 'not stated')}</p>`,
  ].join('');
  return { title: s.text, kind, html };
}

export function readItems(value: unknown, field: string, key = 'text'): { text: string; by?: string; why?: string; extra?: string }[] {
  return optArray(value, field).map((raw, i) => {
    if (typeof raw === 'string') return { text: raw };
    const rec = asRecord(raw, `${field}[${i}]`);
    return { text: str(rec[key] ?? rec.text, `${field}[${i}].${key}`), by: optStr(rec.by ?? rec.due), why: optStr(rec.why ?? rec.impact ?? rec.evidence ?? rec.basis), extra: optStr(rec.mitigation ?? rec.owner) };
  });
}

export const DATE = /^\d{4}-\d{2}-\d{2}/;

export type Risk = { text: string; impact?: string; doing?: string; owner?: string };

export function readRisks(value: unknown, field: string): Risk[] {
  return optArray(value, field).map((raw, i) => {
    if (typeof raw === 'string') return { text: raw };
    const rec = asRecord(raw, `${field}[${i}]`);
    return { text: str(rec.text, `${field}[${i}].text`), impact: optStr(rec.impact ?? rec.why), doing: optStr(rec.mitigation ?? rec.doing), owner: optStr(rec.owner) };
  });
}

/** Risks as one table the reader scans; a risk with no owner or plan is the one highlighted. */
export function riskSection(risks: Risk[], heading = i18nT('Risks')): Block {
  const bare = risks.filter((r) => !r.owner && !r.doing).length;
  return {
    kind: 'section',
    heading,
    fold: { open: true, summary: [plural(risks.length, 'risk'), bare ? `${bare} with no owner or plan` : ''].filter(Boolean).join(', ') },
    blocks: [{ kind: 'matrix', columns: [i18nT('Impact'), i18nT('What is being done'), i18nT('Owner')], rows: risks.map((r) => ({ label: r.text, cells: [r.impact ?? '–', r.doing ?? '–', r.owner ?? '–'], focus: !r.owner && !r.doing })) }],
  };
}

// ---------------------------------------------------------------------------
// Levels: the same pages serve an individual contributor through an
// executive. The level changes the words and the unit of work, never the
// rules.
// ---------------------------------------------------------------------------

type LevelKey = 'individual_contributor' | 'manager' | 'manager_of_managers' | 'senior_manager_of_managers' | 'executive';

const LEVELS: Record<LevelKey, {
  label: string;
  /** Rows in a morning roll-up. */
  unit: string;
  /** Whose work: "I", "the team", ... as the subject of "delivered". */
  scope: string;
  /** Title of the tracker. */
  work: string;
  /** "Where ___ stands" on the tracker chart. */
  workOf: string;
}> = {
  individual_contributor: { label: 'Individual contributor', unit: 'My work', scope: 'I', work: 'My work', workOf: 'your work' },
  manager: { label: 'Manager', unit: 'Workstreams', scope: 'the team', work: 'Team work', workOf: 'the team’s work' },
  manager_of_managers: { label: 'Manager of managers', unit: 'Teams', scope: 'the teams', work: 'Teams’ work', workOf: 'the teams’ work' },
  senior_manager_of_managers: { label: 'Senior manager of managers', unit: 'Departments', scope: 'the departments', work: 'Departments’ work', workOf: 'the departments’ work' },
  executive: { label: 'Executive', unit: 'Organizations and initiatives', scope: 'the organization', work: 'Initiatives', workOf: 'the initiatives' },
};

const LEVEL_ALIASES: Record<string, LevelKey> = {
  ic: 'individual_contributor', individual: 'individual_contributor', contributor: 'individual_contributor', staff: 'individual_contributor',
  team_lead: 'manager', supervisor: 'manager', lead: 'manager',
  mom: 'manager_of_managers', director: 'manager_of_managers',
  senior_director: 'senior_manager_of_managers', senior_manager: 'senior_manager_of_managers', senior_mom: 'senior_manager_of_managers', vp: 'senior_manager_of_managers',
  exec: 'executive', senior_executive: 'executive', c_suite: 'executive', senior_leader: 'executive',
};

/** The level named in the data ("Director", "individual contributor", "ic"), or the fallback when it is missing or unknown. */
function readLevel(value: unknown, fallback: LevelKey = 'manager'): { key: LevelKey; known: boolean } {
  const raw = (optStr(value) ?? '').toLowerCase().replace(/[\s-]+/g, '_');
  const key = (LEVEL_ALIASES[raw] ?? raw);
  return key in LEVELS ? { key, known: true } : { key: fallback, known: false };
}

const isIc = (level: LevelKey) => level === 'individual_contributor';

// ---------------------------------------------------------------------------
// Manager: report to their own manager
// ---------------------------------------------------------------------------

const COMMITMENT: Record<string, { label: string; alert: boolean }> = {
  done: { label: 'Done', alert: false },
  partly_done: { label: 'Partly done', alert: false },
  slipped: { label: 'Slipped', alert: true },
  dropped: { label: 'Dropped', alert: true },
};

/**
 * Report up, from any level to whoever they answer to: a manager, a
 * director, an executive, a board. Built for a reader with two minutes:
 * the bottom line, then what they must act on, then what could go wrong,
 * then whether last period's commitments were kept, then results as
 * outcomes, then what comes next. Everything in it is the author's.
 */
const upwardReport: Builder = {
  label: 'Report up',
  task: 'manage_team',
  build(data) {
    const { key: levelKey } = readLevel(data.level);
    const level = LEVELS[levelKey];
    const ic = isIc(levelKey);
    const period = optStr(data.period);
    const to = optStr(data.to);
    const headline = str(data.headline, 'data.headline');
    const asks = readItems(data.asks, 'data.asks');
    const risks = readRisks(data.risks, 'data.risks');
    // Results are outcomes: what changed and why it matters, with the measure when there is one.
    const results = optArray(data.results ?? data.wins, data.results ? 'data.results' : 'data.wins').map((raw, i) => {
      const field = `data.${data.results ? 'results' : 'wins'}[${i}]`;
      if (typeof raw === 'string') return { text: raw };
      const rec = asRecord(raw, field);
      return { text: str(rec.text, `${field}.text`), impact: optStr(rec.impact ?? rec.why), measure: optStr(rec.measure), goal: optStr(rec.goal) };
    });
    const commitments = optArray(data.commitments, 'data.commitments').map((raw, i) => {
      const rec = typeof raw === 'string' ? { text: raw } : asRecord(raw, `data.commitments[${i}]`);
      const key = (optStr(rec.status) ?? '').toLowerCase().replace(/[\s-]+/g, '_');
      return { text: str(rec.text, `data.commitments[${i}].text`), status: COMMITMENT[key] ?? (key ? { label: humanize(key), alert: false } : undefined), note: optStr(rec.note) };
    });
    const themes = readItems(data.themes, 'data.themes');
    const development = readItems(data.development, 'data.development');
    const highlights = optArray(data.people_highlights, 'data.people_highlights').map((raw, i) => {
      const rec = typeof raw === 'string' ? { text: raw } : asRecord(raw, `data.people_highlights[${i}]`);
      return { text: str(rec.text, `data.people_highlights[${i}].text`), name: optStr(rec.name) };
    });
    const next = readItems(data.focus_next ?? data.next, data.focus_next ? 'data.focus_next' : 'data.next');
    const reflection = optStr(data.reflection);
    const status = readStatusRows(data.status, 'data.status');
    const offTrack = status.filter((x) => x.status.alert);
    const today = optStr(data.today) ?? todayIso();
    const missed = commitments.filter((c) => c.status?.alert);
    const blocks: Block[] = [];
    // Inverted pyramid for a busy reader: what I need from you first. Saying
    // "nothing" outright tells them they can stop looking.
    if (asks.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('What I need from you'),
        blocks: [{ kind: 'actions', items: asks.map((a) => ({ text: a.why ? `${a.text}. Why: ${a.why}` : a.text, due: a.by && DATE.test(a.by) ? a.by : undefined })) }],
      });
    } else {
      blocks.push({ kind: 'note', label: i18nT('What I need from you'), text: i18nT('Nothing this period.') });
    }
    if (risks.length) blocks.push(riskSection(risks));
    // One row per person, workstream or team: the status and one line, so the reader scans instead of reading.
    if (status.length) blocks.push(statusSection(level.unit, status, offTrack));
    // Dates the reader cares about: their asks, next period's dates, and the meetings and deadlines given.
    const calItems = [
      ...asks.filter((a) => a.by && DATE.test(a.by)).map((a) => ({ date: a.by as string, label: i18nT("Ask: {0}", a.text), kind: 'due' as const, flag: true })),
      ...next.filter((n) => n.by && DATE.test(n.by)).map((n) => ({ date: n.by as string, label: n.text, kind: 'due' as const })),
      ...readCalendarItems(data.calendar, 'data.calendar'),
    ];
    if (calItems.length) blocks.push({ kind: 'section', heading: i18nT('Dates ahead'), fold: { open: true, summary: plural(calItems.length, 'date') }, blocks: [{ kind: 'calendar', today, items: calItems, view: 'week' }] });
    if (commitments.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('What I said I would do'),
        // A slip is what the reader most needs to see here, so it opens.
        fold: { open: missed.length > 0, summary: missed.length ? `${missed.length} of ${commitments.length} slipped or dropped` : `${commitments.length} of ${commitments.length} on record` },
        blocks: [{ kind: 'actions', items: commitments.map((c) => ({ text: c.note ? `${c.text}. ${c.note}` : c.text, status: c.status?.label, done: c.status?.label === 'Done' })) }],
      });
    }
    if (results.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT("What {0} delivered", level.scope),
        blocks: [{ kind: 'list', items: results.map((r) => ({ text: [r.text, r.impact ? i18nT("Why it matters: {0}", r.impact) : '', r.measure ? i18nT("Measure: {0}", r.measure) : '', r.goal ? i18nT("Goal: {0}", r.goal) : ''].filter(Boolean).join('. ') })) }],
      });
    }
    if (next.length) blocks.push({ kind: 'section', heading: i18nT('Next period'), blocks: [{ kind: 'actions', items: next.map((n) => ({ text: n.text, due: n.by && DATE.test(n.by) ? n.by : undefined })) }] });
    if (themes.length) blocks.push({ kind: 'section', heading: ic ? i18nT('What I am noticing') : i18nT("Patterns across {0}", level.scope), blocks: [{ kind: 'list', items: themes.map((t) => ({ text: t.why ? `${t.text}. Based on: ${t.why}` : t.text })) }] });
    if (development.length) blocks.push({ kind: 'section', heading: ic ? i18nT('My development') : i18nT('Development and training plan'), blocks: [{ kind: 'list', items: development.map((d) => ({ text: d.text })) }] });
    if (highlights.length) blocks.push({ kind: 'section', heading: i18nT('People to know about'), lede: i18nT('Named only where I chose to.'), blocks: [{ kind: 'list', items: highlights.map((h) => ({ text: h.name ? `${h.name}: ${h.text}` : h.text })) }] });
    if (reflection) blocks.push({ kind: 'note', label: i18nT('My own reflection'), text: reflection });
    blocks.push({
      kind: 'note',
      label: i18nT('How this report was made'),
      text: optStr(data.how_made) ?? (ic
        ? i18nT('Drafted with an AI assistant from my own notes, then reviewed and edited by me. Every judgment and ask in it is mine.')
        : i18nT('Drafted with an AI assistant from my own notes on the team, then reviewed and edited by me. Every judgment, ask and rating in it is mine.')),
    });
    return {
      title: `${to ? i18nT("Report to {0}", to) : i18nT('Report up')}${period ? `, ${period}` : ''}`,
      lead: headline,
      leadAlert: asks.length > 0 || missed.length > 0 || offTrack.length > 0,
      blocks,
      summary: i18nT("Report up{0}{1}", to ? i18nT(" to {0}", to) : '', asks.length ? `, ${plural(asks.length, 'ask')}` : ''),
      modelOnly: 0,
      clean: !asks.length && !risks.length && !missed.length && !offTrack.length,
    };
  },
};

// Status words for goals and workstreams.
export const STATUS: Record<string, { label: string; alert: boolean }> = {
  on_track: { label: 'On track', alert: false },
  at_risk: { label: 'At risk', alert: true },
  off_track: { label: 'Off track', alert: true },
  not_started: { label: 'Not started', alert: false },
  done: { label: 'Done', alert: false },
};

// ---------------------------------------------------------------------------
// One-on-one prep, from either side of the table
// ---------------------------------------------------------------------------

const TALK_KIND: Record<string, string> = {
  follow_up: 'Follow-up', recognize: 'Recognize', objective: 'Objective', concern: 'Concern', their_ask: 'Their ask', development: 'Development', unblock: 'Unblock',
  ask: 'My ask', decision: 'Decision needed', heads_up: 'Heads-up', update: 'Update', feedback: 'Feedback', career: 'Career', dependency: 'Dependency',
};

type Relationship = 'report' | 'manager' | 'skip_report' | 'skip_manager' | 'peer';

const RELATIONSHIP_ALIASES: Record<string, Relationship> = {
  report: 'report', direct_report: 'report', my_report: 'report', employee: 'report',
  manager: 'manager', my_manager: 'manager', boss: 'manager', supervisor: 'manager',
  skip_report: 'skip_report', skip_level_report: 'skip_report', skip_level: 'skip_report',
  skip_manager: 'skip_manager', skip_level_manager: 'skip_manager', managers_manager: 'skip_manager',
  peer: 'peer', colleague: 'peer', partner: 'peer', stakeholder: 'peer', customer: 'peer',
};

/**
 * Who the meeting is with changes whose agenda it is and what the first
 * line says, never the rules: at most five things to raise and three
 * questions, most important first, in the order the person chose.
 */
const MEETING: Record<Relationship, {
  title: (person: string) => string;
  lead: (first: string, item: string) => string;
  empty: (first: string) => string;
  raise: string;
  objectives: string;
  note?: string;
}> = {
  report: {
    title: (p) => i18nT("One-on-one with {0}", p),
    lead: (f, t) => i18nT("For your one-on-one with {0}: {1}", f, t),
    empty: (f) => i18nT("Nothing pressing for {0}. Ask how their objectives are going and what's in their way.", f),
    raise: 'Talk about',
    objectives: 'Their objectives',
  },
  manager: {
    title: (p) => i18nT("One-on-one with {0}", p),
    lead: (f, t) => i18nT("Raise first with {0}: {1}", f, t),
    empty: (f) => i18nT("Nothing pressing to raise with {0}. Ask what matters most to them right now and whether your priorities still match it.", f),
    raise: 'Raise',
    objectives: 'Your objectives',
  },
  skip_report: {
    title: (p) => i18nT("Skip-level with {0}", p),
    lead: (f, t) => i18nT("For your skip-level with {0}: {1}", f, t),
    empty: (f) => i18nT("Nothing pressing for {0}. Listen more than you talk: ask what gets in their way and what leadership could do better.", f),
    raise: 'Talk about',
    objectives: 'Their objectives',
    note: 'Their manager owns their work and development. Take what you hear back as themes, and don\'t give direction that goes around their manager.',
  },
  skip_manager: {
    title: (p) => i18nT("Skip-level with {0}", p),
    lead: (f, t) => i18nT("Raise first with {0}: {1}", f, t),
    empty: (f) => i18nT("Nothing pressing to raise with {0}. Ask what they see coming that your work should get ready for.", f),
    raise: 'Raise',
    objectives: 'Your objectives',
  },
  peer: {
    title: (p) => i18nT("Meeting with {0}", p),
    lead: (f, t) => i18nT("For your meeting with {0}: {1}", f, t),
    empty: (f) => i18nT("Nothing pressing with {0}. Check what each of you is waiting on from the other.", f),
    raise: 'Raise',
    objectives: 'Shared goals',
  },
};

const oneOnOne: Builder = {
  label: 'One-on-one prep',
  task: 'manage_team',
  build(data) {
    const person = str(data.person, 'data.person');
    const first = person.split(' ')[0];
    const today = optStr(data.today) ?? todayIso();
    const rawWith = (optStr(data.with ?? data.relationship) ?? '').toLowerCase().replace(/[\s'’-]+/g, '_');
    const meeting = MEETING[RELATIONSHIP_ALIASES[rawWith] ?? 'report'];
    const talk = optArray(data.talk_about, 'data.talk_about').map((raw, i) => {
      const rec = typeof raw === 'string' ? { text: raw } : asRecord(raw, `data.talk_about[${i}]`);
      const kind = (optStr(rec.kind) ?? '').toLowerCase().replace(/[\s-]+/g, '_');
      return { text: str(rec.text, `data.talk_about[${i}].text`), why: optStr(rec.why), kind: TALK_KIND[kind] ?? (kind ? humanize(kind) : '') };
    }).slice(0, 5);
    const ask = optStrings(data.ask_them, 'data.ask_them').slice(0, 3);
    const followUps: ActionItem[] = optArray(data.follow_ups, 'data.follow_ups').map((raw, i) => {
      const rec = asRecord(raw, `data.follow_ups[${i}]`);
      return { text: str(rec.text, `data.follow_ups[${i}].text`), owner: optStr(rec.owner) ?? i18nT('You'), due: optStr(rec.due), done: rec.done === true };
    });
    const objectives = optArray(data.objectives, 'data.objectives').map((raw, i) => {
      const rec = typeof raw === 'string' ? { objective: raw } : asRecord(raw, `data.objectives[${i}]`);
      return { text: `${str(rec.objective, `data.objectives[${i}].objective`)}${optStr(rec.progress) ? `: ${optStr(rec.progress)}` : ''}` };
    });
    const recent = optArray(data.recent_notes, 'data.recent_notes').map((raw, i) => {
      const rec = asRecord(raw, `data.recent_notes[${i}]`);
      const tone = (optStr(rec.tone) ?? 'neutral').toLowerCase();
      return { date: str(rec.date, `data.recent_notes[${i}].date`), label: `${optStr(rec.category) ?? ''}${optStr(rec.category) ? ' · ' : ''}${humanize(tone)}`, text: str(rec.text, `data.recent_notes[${i}].text`), focus: tone === 'concern', strong: tone === 'strength' };
    });
    const when = optStr(data.date);
    const lead = talk.length ? meeting.lead(first, talk[0].text) : meeting.empty(first);
    const blocks: Block[] = [];
    // Always visible: what to raise and what to ask. The rest folds.
    if (talk.length) blocks.push({ kind: 'section', heading: meeting.raise, fold: { open: true }, blocks: [{ kind: 'list', items: talk.map((t) => ({ text: `${t.kind ? `${t.kind}: ` : ''}${t.text}${t.why ? i18nT(" (why: {0})", t.why) : ''}` })) }] });
    if (ask.length) blocks.push({ kind: 'section', heading: i18nT("Ask {0}", first), fold: { open: true }, blocks: [list(ask)] });
    if (followUps.length) blocks.push({ kind: 'section', heading: i18nT('Follow-ups, both ways'), blocks: [{ kind: 'actions', items: followUps, today, live: true }] });
    if (objectives.length) blocks.push({ kind: 'section', heading: meeting.objectives, fold: { summary: plural(objectives.length, 'objective') }, blocks: [{ kind: 'list', items: objectives }] });
    if (recent.length) blocks.push({ kind: 'section', heading: i18nT('Since your last one-on-one'), fold: { summary: plural(recent.length, 'note') }, blocks: [{ kind: 'journal', today, entries: recent }] });
    if (meeting.note) blocks.push({ kind: 'note', text: meeting.note });
    return {
      title: `${meeting.title(person)}${when ? `, ${shortDate(when, today)}` : ''}`,
      lead,
      leadAlert: followUps.some((f) => !f.done && f.due && f.due < today),
      blocks,
      summary: i18nT("One-on-one prep, {0}{1}", first, talk.length ? i18nT(": {0} to raise", plural(talk.length, 'thing')) : ''),
      modelOnly: 0,
      clean: !talk.length,
    };
  },
};

// ---------------------------------------------------------------------------
// Production tracker: the work at their level, what waits on them, and what
// they wait on
// ---------------------------------------------------------------------------

const STAGES: [string, string][] = [
  ['waiting_on_me', 'Waiting on you'], ['blocked', 'Blocked'], ['waiting_on_others', 'Waiting on others'], ['in_review', 'In review'], ['in_progress', 'In progress'], ['not_started', 'Not started'], ['done', 'Done'],
];

/** What others wait on from them, by level: an individual contributor owes reviews and handoffs; leaders owe decisions. */
const WAITING_LEDE: Record<LevelKey, string> = {
  individual_contributor: 'Reviews, answers and handoffs others need from you, oldest first.',
  manager: 'Approvals, reviews and decisions your team needs from you, oldest first.',
  manager_of_managers: 'Decisions and approvals your teams need from you, oldest first.',
  senior_manager_of_managers: 'Decisions and approvals your departments need from you, oldest first.',
  executive: 'Decisions and resources the organization needs from you, oldest first.',
};

const productionTracker: Builder = {
  label: 'Production tracker',
  task: 'manage_team',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const period = optStr(data.period);
    const { key: levelKey } = readLevel(data.level);
    const level = LEVELS[levelKey];
    const files = data.people_files && typeof data.people_files === 'object' ? (data.people_files as Record<string, unknown>) : {};
    const items = optArray(data.items, 'data.items').map((raw, i) => {
      const rec = asRecord(raw, `data.items[${i}]`);
      const stage = (optStr(rec.stage) ?? 'in_progress').toLowerCase().replace(/\s+/g, '_');
      return {
        title: str(rec.title, `data.items[${i}].title`),
        owner: optStr(rec.owner),
        stage: STAGES.some(([k]) => k === stage) ? stage : 'in_progress',
        due: optStr(rec.due),
        started: optStr(rec.started),
        waitingSince: optStr(rec.waiting_since),
        ask: optStr(rec.what_i_owe ?? rec.ask),
        waitingOn: optStr(rec.waiting_on),
        href: optStr(rec.link ?? rec.href),
        goal: optStr(rec.goal),
        record: optStr(rec.record_id),
        seen: optStr(rec.seen_updated_at ?? rec.updated_at),
      };
    });
    if (!items.length) throw new ArtifactError('data.items', 'list the work items (title, stage, due, and owner when it is not you).');
    const owesUp = readItems(data.owe_up, 'data.owe_up');
    const waiting = items.filter((x) => x.stage === 'waiting_on_me').sort((a, b) => (a.waitingSince ?? a.due ?? '9').localeCompare(b.waitingSince ?? b.due ?? '9'));
    const late = items.filter((x) => x.stage !== 'done' && x.due && x.due < today);
    const waitingOnOthers = items.filter((x) => x.stage === 'waiting_on_others').sort((a, b) => (a.waitingSince ?? a.due ?? '9').localeCompare(b.waitingSince ?? b.due ?? '9'));
    const daysSince = (iso?: string) => (iso && DATE.test(iso) ? Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / 86_400_000)) : null);
    const oldest = waiting[0];
    const longest = waitingOnOthers[0];
    const waitText = (x: typeof items[number]) => `${x.title}${x.waitingOn ? ` from ${x.waitingOn}` : ''}${daysSince(x.waitingSince) !== null ? `, ${plural(daysSince(x.waitingSince) as number, 'day')}` : ''}`;
    const lead = waiting.length
      ? `${plural(waiting.length, 'thing')} ${waiting.length === 1 ? 'waits' : 'wait'} on you. Oldest: ${oldest.ask ? `${oldest.ask} (${oldest.title})` : oldest.title}${oldest.owner ? ` for ${oldest.owner}` : ''}${daysSince(oldest.waitingSince) !== null ? `, waiting ${plural(daysSince(oldest.waitingSince) as number, 'day')}` : ''}.`
      : late.length
        ? `${plural(late.length, 'deliverable')} past due. First: ${late[0].title}${late[0].owner ? ` (${late[0].owner})` : ''}.`
        : longest
          ? i18nT("Nothing waits on you, and nothing is past due. You are waiting on {0}; longest: {1}.", plural(waitingOnOthers.length, 'item'), waitText(longest))
          : i18nT("Nothing waits on you, and nothing is past due. {0} in progress.", plural(items.filter((x) => x.stage !== 'done').length, 'item'));
    const ownerLink = (name?: string) => (name && typeof files[name] === 'string' ? (files[name]) : undefined);
    const blocks: Block[] = [];
    if (waiting.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Waiting on you'),
        fold: { open: true },
        lede: WAITING_LEDE[levelKey],
        blocks: [{ kind: 'actions', today, live: true, items: waiting.map((x) => ({ text: `${x.ask ?? i18nT('Your input')}: ${x.title}${daysSince(x.waitingSince) !== null ? i18nT(" (waiting {0})", plural(daysSince(x.waitingSince) as number, 'day')) : ''}`, owner: x.owner, due: x.due, href: x.href, record: x.record, seen: x.seen })) }],
      });
    }
    // Then what is stuck, and what they owe upward: both need them before the overview charts.
    const blocked = items.filter((x) => x.stage === 'blocked');
    if (blocked.length) blocks.push({ kind: 'section', heading: i18nT('Blocked'), fold: { open: true }, lede: i18nT('What is stuck, and on what. Unblocking it may need you.'),
      blocks: [{ kind: 'actions', today, live: true, items: blocked.map((x) => ({ text: `${x.title}${x.waitingOn ? `: blocked on ${x.waitingOn}` : ''}`, owner: x.owner, due: x.due, href: x.href, record: x.record, seen: x.seen })) }] });
    if (owesUp.length) blocks.push({ kind: 'section', heading: i18nT('What you owe upward'), fold: { open: true }, blocks: [{ kind: 'actions', today, items: owesUp.map((o) => ({ text: o.text, owner: o.extra, due: o.by && DATE.test(o.by) ? o.by : undefined })) }] });
    // Then when: every open due date, so a reviewer can plan the week. Open when there is a real load to plan.
    const calItems = [
      ...items.filter((x) => x.due && DATE.test(x.due)).map((x) => ({ date: x.due!.slice(0, 10), label: `${x.stage === 'waiting_on_me' && x.ask ? `${x.ask}: ` : ''}${x.title}${x.owner ? ` (${x.owner})` : ''}`, kind: 'due' as const,
        ...(x.stage === 'done' ? { done: true } : {}), ...(x.stage !== 'done' && (x.stage === 'waiting_on_me' || x.stage === 'blocked' || (x.due as string) < today) ? { flag: true } : {}) })),
      ...owesUp.filter((o) => o.by && DATE.test(o.by)).map((o) => ({ date: o.by!.slice(0, 10), label: i18nT("You owe: {0}", o.text), kind: 'due' as const, flag: true })),
    ];
    const openDates = calItems.filter((c) => !('done' in c));
    if (openDates.length >= 3) {
      const overdue = openDates.filter((c) => c.date < today).length;
      blocks.push({ kind: 'section', heading: i18nT('On the calendar'), fold: { open: openDates.length >= 5, summary: `${plural(openDates.length, 'due date')}${overdue ? `, ${overdue} overdue` : ''}` },
        blocks: [{ kind: 'calendar', today, items: calItems, view: 'week' }] });
    }
    // The work by stage: the flow, never a count per person.
    const counts = STAGES.map(([k, label]) => ({ label, value: items.filter((x) => x.stage === k).length })).filter((r) => r.value > 0);
    blocks.push({
      kind: 'figure',
      spec: {
        type: 'hbar',
        title: waiting.length || items.some((x) => x.stage === 'blocked') ? i18nT("Where {0} is held up", level.workOf) : i18nT("Where {0} stands", level.workOf),
        subtitle: i18nT("Work items by stage{0}", period ? `, ${period}` : ''),
        rows: counts,
        focus: [i18nT('Waiting on you'), i18nT('Blocked')],
        format: 'int',
        source: i18nT('Your tracker'),
      },
    });
    const dated = items.filter((x) => x.stage !== 'done' && x.due && DATE.test(x.due));
    if (dated.length >= 2) {
      // Same dates as the calendar, drawn as bars: useful for overlap, so folded.
      blocks.push({ kind: 'section', heading: late.length ? `${plural(late.length, 'deliverable')} past due` : i18nT('Deliverables against their due dates'), fold: { open: false, summary: `${plural(dated.length, 'deliverable')} from start to due date` }, blocks: [{
        kind: 'figure',
        spec: {
          type: 'gantt',
          title: late.length ? `${plural(late.length, 'deliverable')} past due` : i18nT('Deliverables against their due dates'),
          subtitle: i18nT('From start (or today) to due date; past due and waiting-on-you in the accent'),
          rows: dated.map((x) => ({ label: x.title, owner: x.owner, start: x.started && DATE.test(x.started) ? x.started : (x.due as string) < today ? x.due : today, end: x.due })),
          focus: dated.filter((x) => (x.due as string) < today || x.stage === 'waiting_on_me').map((x) => x.title),
          today,
          source: i18nT('Your tracker'),
        },
        wide: true,
      }] });
    }
    if (waitingOnOthers.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Waiting on others'),
        fold: { summary: `${plural(waitingOnOthers.length, 'item')}; longest: ${waitText(longest)}` },
        lede: i18nT('What you handed off or asked for, longest wait first. Whether to follow up is your call.'),
        blocks: [{ kind: 'actions', today, items: waitingOnOthers.map((x) => ({ text: waitText(x), owner: x.owner, due: x.due, href: x.href })) }],
      });
    }
    blocks.push({
      kind: 'section',
      heading: i18nT('All work items'),
      fold: { summary: `${plural(items.length, 'item')}, ${items.some((x) => x.stage === 'done') ? `${items.filter((x) => x.stage === 'done').length} done` : 'none done yet'}` },
      blocks: [{ kind: 'actions', today, live: true, items: items.map((x) => ({ text: `${x.title}${x.goal ? i18nT(" (goal: {0})", x.goal) : ''}`, owner: x.owner, due: x.due, status: STAGES.find(([k]) => k === x.stage)?.[1], done: x.stage === 'done', href: x.href, record: x.record, seen: x.seen })) }],
    });
    const people = [...new Set(items.map((x) => x.owner).filter((o): o is string => Boolean(o && ownerLink(o))))];
    if (people.length) blocks.push({ kind: 'section', heading: i18nT('People on this work'), fold: { summary: plural(people.length, 'person', 'people') }, lede: i18nT('Opens each person’s record.'), blocks: [{ kind: 'links', items: people.map((p) => ({ label: p, href: ownerLink(p) })) }] });
    return {
      title: `${level.work}${period ? `, ${period}` : ''}`,
      lead,
      leadAlert: waiting.length > 0 || late.length > 0,
      blocks,
      summary: i18nT("Production tracker, {0}{1}", plural(items.length, 'item'), waiting.length ? i18nT(", {0} waiting on you", waiting.length) : ''),
      modelOnly: 0,
      clean: !waiting.length && !late.length,
    };
  },
};

// ---------------------------------------------------------------------------
// Morning meeting roll-up: what each level brings to their superior
// ---------------------------------------------------------------------------

const ROLL_STATUS: Record<string, { label: string; alert: boolean }> = { ...STATUS, blocked: { label: 'Blocked', alert: true } };

type StatusRow = { name: string; status: { label: string; alert: boolean }; note: string; owner: string };

function readStatusRows(value: unknown, field: string): StatusRow[] {
  return optArray(value, field).map((raw, i) => {
    const rec = asRecord(raw, `${field}[${i}]`);
    const key = (optStr(rec.status) ?? 'on_track').toLowerCase().replace(/\s+/g, '_');
    return { name: str(rec.name, `${field}[${i}].name`), status: ROLL_STATUS[key] ?? { label: humanize(key), alert: false }, note: optStr(rec.note) ?? '', owner: optStr(rec.owner) ?? '' };
  });
}

function statusSection(heading: string, status: StatusRow[], off: StatusRow[]): Block {
  const lead = status.some((x) => x.owner);
  return {
    kind: 'section',
    heading,
    fold: { open: off.length > 0, summary: off.length ? `${plural(off.length, 'item')} off track: ${off[0].name}` : `all ${status.length} on track or done` },
    blocks: [{ kind: 'matrix', columns: [i18nT('Status'), i18nT('Note'), ...(lead ? [i18nT('Lead')] : [])], rows: status.map((x) => ({ label: x.name, cells: [x.status.label, x.note, ...(lead ? [x.owner] : [])], focus: x.status.alert })) }],
  };
}

const morningRollup: Builder = {
  label: 'Morning meeting roll-up',
  task: 'manage_team',
  build(data) {
    // The daily page grammar (dailyArtifacts.ts) when the data carries items; older data keeps this layout.
    if (Array.isArray(data.items)) {
      // Manager altitude: the team's workstreams, only those needing a decision or help open (statusSection folds the rest).
      const status = readStatusRows(data.status, 'data.status');
      const unit = LEVELS[readLevel(data.level).key].unit;
      return buildDaily('good-morning', data, { afterFocus: status.length ? [statusSection(unit, status, status.filter((x) => x.status.alert))] : [] });
    }
    const today = optStr(data.today) ?? todayIso();
    const { key: levelKey, known } = readLevel(data.level);
    const level = LEVELS[levelKey];
    const to = optStr(data.for ?? data.to);
    const sayFirst = optStrings(data.say_first, 'data.say_first').slice(0, 3);
    const asks = readItems(data.asks, 'data.asks');
    const escalations = readItems(data.escalations, 'data.escalations');
    const status = readStatusRows(data.status, 'data.status');
    const changes = optStrings(data.changes, 'data.changes');
    const yesterday = optStrings(data.yesterday, 'data.yesterday');
    const todayPlan = optStrings(data.today_plan, 'data.today_plan');
    const blockers = optStrings(data.blockers, 'data.blockers');
    const people = optStrings(data.people, 'data.people');
    const fyi = optStrings(data.fyi, 'data.fyi');
    const from = optStrings(data.from_reports, 'data.from_reports');
    const off = status.filter((x) => x.status.alert);
    // Due outs: what this person owes (or their unit owes) and when.
    const dueOuts: ActionItem[] = optArray(data.due_outs, 'data.due_outs').map((raw, i) => {
      const rec = asRecord(raw, `data.due_outs[${i}]`);
      const due = optStr(rec.due);
      if (due && !DATE.test(due)) throw new ArtifactError(`data.due_outs[${i}].due`, 'use YYYY-MM-DD.');
      return { id: `due-${i + 1}`, text: str(rec.text, `data.due_outs[${i}].text`), owner: optStr(rec.owner), due, status: optStr(rec.status), done: rec.done === true, href: optStr(rec.href ?? rec.link), source: optStr(rec.source), record: optStr(rec.record_id), seen: optStr(rec.seen_updated_at ?? rec.updated_at) };
    }).sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9').localeCompare(b.due ?? '9'));
    const calendarExtra = readCalendarItems(data.calendar, 'data.calendar');
    const weekAhead = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    const lateDue = dueOuts.filter((d) => !d.done && d.due && d.due < today);
    const soonDue = dueOuts.filter((d) => !d.done && d.due && d.due >= today && d.due <= weekAhead);

    // "Everything is on track" is a claim; it needs status rows behind it.
    const nothingReported = !sayFirst.length && !asks.length && !escalations.length && !status.length && !changes.length && !yesterday.length && !todayPlan.length && !blockers.length && !dueOuts.length && !calendarExtra.length;
    const lead = sayFirst[0]
      ?? (asks[0] ? i18nT("I need from you: {0}", asks[0].text) : escalations[0] ? i18nT("Escalation: {0}", escalations[0].text) : lateDue[0] ? i18nT("Overdue: {0}{1}", lateDue[0].text, lateDue[0].owner ? ` (${lateDue[0].owner})` : '') : off[0] ? `${off[0].name} is ${off[0].status.label.toLowerCase()}${off[0].note ? `: ${off[0].note}` : ''}`
        : nothingReported ? i18nT('Nothing reported yet for this roll-up. Add today’s status, or connect email and calendar so it can be gathered.')
          : status.length ? i18nT('Nothing to escalate; everything listed is on track.') : i18nT('Nothing to escalate today.'));
    const blocks: Block[] = [];
    // Keep the ask visible before optional talking points.
    if (asks.length) blocks.push({ kind: 'section', heading: i18nT("What I need from {0}", to ?? 'you'), fold: { open: true }, blocks: [{ kind: 'actions', today, items: asks.map((a) => ({ text: a.why ? `${a.text}. Why: ${a.why}` : a.text, due: a.by && DATE.test(a.by) ? a.by : undefined })) }] });
    if (sayFirst.length > 1) blocks.push({ kind: 'section', heading: i18nT('Then say'), fold: { summary: plural(sayFirst.length - 1, 'more point') }, blocks: [list(sayFirst.slice(1))] });
    if (escalations.length) blocks.push({ kind: 'section', heading: i18nT('Escalations'), fold: { open: true }, blocks: [{ kind: 'list', items: escalations.map((e) => ({ text: [e.text, e.why ? i18nT("Impact: {0}", e.why) : '', e.extra ? i18nT("Doing: {0}", e.extra) : ''].filter(Boolean).join('. ') })) }] });
    if (dueOuts.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Due outs'),
        fold: { open: lateDue.length + soonDue.length > 0, summary: [lateDue.length ? `${lateDue.length} overdue` : '', soonDue.length ? `${soonDue.length} due this week` : '', `${plural(dueOuts.filter((d) => !d.done).length, 'open')}`].filter(Boolean).join(', ') },
        blocks: [{ kind: 'actions', today, items: dueOuts, live: true }],
      });
    }
    if (dueOuts.some((d) => d.due) || calendarExtra.length) {
      const calItems = [
        ...dueOuts.filter((d) => d.due).map((d) => ({ date: d.due as string, label: d.text, kind: 'due' as const, done: d.done, target: d.id })),
        ...calendarExtra,
      ];
      const closeToWork = levelKey === 'individual_contributor' || levelKey === 'manager';
      blocks.push({
        kind: 'section',
        heading: i18nT('Calendar'),
        fold: closeToWork ? { open: true, summary: i18nT('Today first; open the full calendar if needed') } : { summary: `${plural(calItems.length, 'date')} · due outs and meetings` },
        blocks: [{ kind: 'calendar', today, items: calItems, start: today,
          view: closeToWork ? 'day' : levelKey === 'manager_of_managers' ? 'fortnight' : 'month',
          views: closeToWork ? ['day', 'workweek', 'month'] : levelKey === 'manager_of_managers' ? ['fortnight', 'month'] : ['month', 'quarter'],
          ...(closeToWork ? { collapsed: 'day' as const } : {}) }],
      });
    }
    if (levelKey === 'individual_contributor') {
      const ic: Block[] = [];
      if (yesterday.length) ic.push({ kind: 'note', label: i18nT('Done yesterday'), text: yesterday.map((x) => `• ${x}`).join('\n') });
      if (todayPlan.length) ic.push({ kind: 'note', label: 'Today', text: todayPlan.map((x) => `• ${x}`).join('\n') });
      if (blockers.length) ic.push({ kind: 'note', alert: true, label: i18nT('Blocked by'), text: blockers.map((x) => `• ${x}`).join('\n') });
      if (ic.length) blocks.push({ kind: 'section', heading: i18nT('My work'), fold: { open: blockers.length > 0 && !sayFirst.length }, blocks: ic });
    }
    if (status.length) blocks.push(statusSection(level.unit, status, off));
    if (changes.length) blocks.push({ kind: 'section', heading: i18nT('Changed since yesterday'), blocks: [list(changes)] });
    if (people.length) blocks.push({ kind: 'section', heading: i18nT('People matters'), lede: i18nT('Headlines only; details stay in the one-on-one.'), blocks: [list(people)] });
    if (fyi.length) blocks.push({ kind: 'section', heading: i18nT('For awareness'), blocks: [list(fyi)] });
    if (from.length) blocks.push({ kind: 'section', heading: i18nT('Rolled up from'), fold: { summary: from.join(', ') }, blocks: [list(from)] });
    if (!known && optStr(data.level)) blocks.push({ kind: 'note', text: i18nT("Level \"{0}\" isn't one Marginalia knows; laid out as a manager's roll-up.", optStr(data.level)) });
    return {
      title: `${level.label} roll-up${to ? ` for ${to}` : ''}, ${shortDate(optStr(data.date) ?? today, today)}`,
      lead,
      leadAlert: asks.length > 0 || escalations.length > 0 || off.length > 0 || lateDue.length > 0 || nothingReported,
      blocks,
      summary: i18nT("Morning roll-up ({0}){1}", level.label.toLowerCase(), asks.length ? `, ${plural(asks.length, 'ask')}` : ''),
      modelOnly: 0,
      clean: !nothingReported && !asks.length && !escalations.length && !off.length && !lateDue.length,
    };
  },
};

// ---------------------------------------------------------------------------
// End-of-day roll-up and the job jar: where the person's own day went
// ---------------------------------------------------------------------------

/** Working days from one date to another (weekends not counted); 0 when the second is not later. */
function workingDaysBetween(from: string, to: string): number {
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  let n = 0;
  while (d < end) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n++; }
  return n;
}

const endOfDayRollup: Builder = {
  label: 'End-of-day roll-up',
  task: 'manage_team',
  build(data, env) {
    // The daily page grammar (dailyArtifacts.ts) when the data carries items; older data keeps this layout.
    if (Array.isArray(data.items)) {
      // The job jar and time toward goals, exactly as the older layout draws them.
      const keep = data.job_jar !== undefined ? endOfDayRollup.build({ today: data.today, level: data.level, goals: data.goals, job_jar: data.job_jar, done_today: [] }, env).blocks.filter((b) => b.kind === 'section' && /^(Job jar|Toward your goals)/.test(b.heading)) : [];
      return buildDaily('end-of-day', data, { afterDone: keep });
    }
    const today = optStr(data.today) ?? todayIso();
    const { key: levelKey } = readLevel(data.level, 'individual_contributor');
    const level = LEVELS[levelKey];
    // A row the person can act on from the page: a string, or {text, owner, email, due, source, href, record_id, updated_at}.
    const readStep = (raw: unknown, field: string, id: string, extra: Partial<ActionItem> = {}): ActionItem => {
      const rec = typeof raw === 'string' ? { text: raw } : asRecord(raw, field);
      const due = optStr(rec.due);
      if (due && !DATE.test(due)) throw new ArtifactError(`${field}.due`, 'use YYYY-MM-DD.');
      return { id, text: str(rec.text, `${field}.text`), owner: optStr(rec.owner ?? rec.who), email: optStr(rec.email), counterparty: optStr(rec.counterparty), due, source: optStr(rec.source), href: optStr(rec.href ?? rec.link), record: optStr(rec.record_id), seen: optStr(rec.seen_updated_at ?? rec.updated_at), ...extra };
    };
    // Headlines as text; the ones after the first are steps when they come as objects.
    const sayFirstRaw = optArray(data.say_first, 'data.say_first').slice(0, 3);
    const sayFirst = sayFirstRaw.map((raw, i) => (typeof raw === 'string' ? raw.trim() : str(asRecord(raw, `data.say_first[${i}]`).text, `data.say_first[${i}].text`))).filter(Boolean);
    const alsoSteps = sayFirstRaw.slice(1).some((raw) => typeof raw !== 'string');
    // The person's own goals, only when they gave them (career record or what they said); never invented.
    const goals: JarGoal[] = optArray(data.goals, 'data.goals').map((raw, i) => {
      if (typeof raw === 'string') return { id: raw.trim() };
      const rec = asRecord(raw, `data.goals[${i}]`);
      return { id: str(rec.id, `data.goals[${i}].id`), text: optStr(rec.text) };
    });
    const goalIds = new Set(goals.map((g) => g.id));
    const readGoal = (value: unknown, field: string): string[] => {
      const ids = (Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : [value]).map((v) => String(v).trim()).filter(Boolean);
      if (goals.length) for (const id of ids) if (!goalIds.has(id)) throw new ArtifactError(field, `goal ${id} is not one of the person's goals (${[...goalIds].join(', ')}); tag only goals they gave, or leave it out.`);
      return ids;
    };
    const doneItems = optArray(data.done_today, 'data.done_today').map((raw, i) => {
      if (typeof raw === 'string') return { text: raw.trim(), goals: [] as string[] };
      const rec = asRecord(raw, `data.done_today[${i}]`);
      return { text: str(rec.text, `data.done_today[${i}].text`), goals: readGoal(rec.goal, `data.done_today[${i}].goal`) };
    }).filter((d) => d.text);
    const done = doneItems.map((d) => (d.goals.length ? `${d.text} (${d.goals.join(', ')})` : d.text));
    // Tomorrow is the next working day after the day this roll-up closes: Hold time puts the block there.
    const closes = optStr(data.date) ?? today;
    const next = new Date(`${DATE.test(closes) ? closes : today}T00:00:00Z`);
    do next.setUTCDate(next.getUTCDate() + 1); while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
    const nextDay = next.toISOString().slice(0, 10);
    const tomorrow = optArray(data.tomorrow, 'data.tomorrow').map((raw, i) => readStep(raw, `data.tomorrow[${i}]`, `tom-${i + 1}`, { plan: nextDay }));
    const blockers = optStrings(data.blockers, 'data.blockers');
    const decisions = optStrings(data.decisions, 'data.decisions');
    const waiting = optArray(data.waiting_on, 'data.waiting_on').map((raw, i) => {
      const since = typeof raw === 'string' ? undefined : optStr(asRecord(raw, `data.waiting_on[${i}]`).since);
      const dated = Boolean(since && DATE.test(since));
      // Remind once the wait is older than the day this roll-up closes; a handoff made today is not chased yet.
      const step = readStep(raw, `data.waiting_on[${i}]`, `wait-${i + 1}`, { waiting: !dated || since! < closes });
      return dated ? { ...step, waited: { days: workingDaysBetween(since!, closes), since: since! } } : step;
    });
    const also = alsoSteps ? sayFirstRaw.slice(1).map((raw, i) => readStep(raw, `data.say_first[${i + 1}]`, `also-${i + 1}`)) : [];
    const calendar = readCalendarItems(data.calendar, 'data.calendar');
    const blocks: Block[] = [];
    if (sayFirst.length > 1) blocks.push({ kind: 'section', heading: i18nT('Also'), fold: { open: true }, blocks: [also.length ? { kind: 'actions', today, items: also, live: true } : list(sayFirst.slice(1))] });
    if (tomorrow.length) blocks.push({ kind: 'section', heading: i18nT('Tomorrow, first thing first'), fold: { open: true }, blocks: [{ kind: 'actions', today, items: tomorrow, live: true }] });
    // Sent only when the grid is faster than words (a conflict, three or more timed items, or no room for the first task).
    if (calendar.length) blocks.push({ kind: 'section', heading: i18nT('Tomorrow on the calendar'), fold: { open: true }, lede: i18nT('Meetings and due dates; a conflict or anything that needs you carries the accent.'), blocks: [{ kind: 'calendar', today, items: calendar }] });
    if (blockers.length) blocks.push({ kind: 'section', heading: i18nT('Blocked by'), fold: { open: true }, blocks: [{ kind: 'note', alert: true, text: blockers.map((x) => `• ${x}`).join('\n') }] });
    if (waiting.length) blocks.push({ kind: 'section', heading: i18nT('Waiting on others'), fold: { summary: plural(waiting.length, 'item') }, blocks: [{ kind: 'actions', today, items: waiting, live: true }] });
    if (done.length) blocks.push({ kind: 'section', heading: i18nT('Done today'), fold: { open: true }, blocks: [list(done)] });
    if (decisions.length && levelKey !== 'individual_contributor') blocks.push({ kind: 'section', heading: i18nT('Decisions made'), blocks: [list(decisions)] });

    let jarLead = '';
    let jarSlicesSeen: JarSliceInput[] = [];
    if (data.job_jar !== undefined) {
      const jj = asRecord(data.job_jar, 'data.job_jar');
      const slices = optArray(jj.slices, 'data.job_jar.slices').map((raw, i) => {
        const rec = asRecord(raw, `data.job_jar.slices[${i}]`);
        const minutes = Number(rec.minutes);
        if (!Number.isFinite(minutes) || minutes < 0) throw new ArtifactError(`data.job_jar.slices[${i}].minutes`, 'give minutes as a number, 0 or more.');
        return { label: str(rec.task ?? rec.label, `data.job_jar.slices[${i}].task`), minutes, core: rec.core === true, basis: optStr(rec.basis), goal: readGoal(rec.goal, `data.job_jar.slices[${i}].goal`) };
      });
      jarSlicesSeen = slices;
      if (slices.length) {
        const notSeen = Math.max(0, Number(jj.not_seen_minutes ?? 0) || 0);
        const { rows } = jarRows(slices, notSeen);
        const seen = rows.filter((r) => r.core !== null).reduce((n, r) => n + r.minutes, 0) || 1;
        const core = rows.filter((r) => r.core).reduce((n, r) => n + r.minutes, 0);
        jarLead = i18nT("About {0}% of the time I could see went to core tasks.", 5 * Math.round((100 * core) / seen / 5));
        const sources = optStrings(jj.sources, 'data.job_jar.sources');
        const missing = optStrings(jj.missing, 'data.job_jar.missing');
        const confidence = optStr(jj.confidence);
        const note = [optStr(jj.method), confidence ? i18nT("Confidence: {0}.", confidence) : '', missing.length ? i18nT("Not read: {0}.", missing.join(', ')) : ''].filter(Boolean).join(' ');
        blocks.push({
          kind: 'section',
          heading: i18nT('Job jar'),
          fold: { open: true },
          lede: `${jarLead} Estimate from ${sources.length ? sources.join(', ') : 'email, chat, calendar and files'}; your own day only.`,
          blocks: [
            { kind: 'html', html: renderJobJar({ kind: 'jar', title: i18nT('Where the day went'), slices, notSeen, goals }) },
            ...(note ? [{ kind: 'note' as const, plain: true, text: note }] : []),
          ],
        });
      }
    }
    // Toward the person's goals: time tagged to each (from the jar) beside what got done for it.
    // Time is not progress; what got done is the evidence.
    const tagged = jarSlicesSeen.some((x) => x.goal?.length) || doneItems.some((d) => d.goals.length);
    if (tagged) {
      const time = goalTime(jarSlicesSeen, goals);
      const ids = [...new Set([...goals.map((g) => g.id), ...time.map((t) => t.id).filter((id) => id !== '__none'), ...doneItems.flatMap((d) => d.goals)])];
      const rows = ids.map((id) => {
        const t = time.find((x) => x.id === id);
        const doneFor = doneItems.filter((d) => d.goals.includes(id)).map((d) => d.text);
        const text = goals.find((g) => g.id === id)?.text;
        return { cells: [text ? `${id} · ${text}` : id, t && t.minutes ? `${hm(t.minutes)} (${t.share}%)` : '–', doneFor.join('; ') || '–'] };
      });
      const none = time.find((x) => x.id === '__none');
      blocks.push({
        kind: 'section', heading: i18nT('Toward your goals'), fold: { open: true, summary: `${plural(ids.length, 'goal')}` },
        lede: i18nT('Time and finished items you tied to each goal today. Time spent is not progress; what got done is the evidence.'),
        blocks: [
          // Left-aligned like the tables above it, so goal names line up and done items read beside their time.
          { kind: 'grid', columns: [{ label: i18nT('Goal') }, { label: i18nT('Time today'), when: true }, { label: i18nT('Done today') }], rows, wide: true },
          ...(none && none.minutes ? [{ kind: 'note' as const, plain: true, text: `${hm(none.minutes)} (${none.share}%) of the time seen was not tied to a goal.` }] : []),
        ],
      });
    }
    const nothing = !sayFirst.length && !done.length && !tomorrow.length && !blockers.length && !waiting.length && !jarLead;
    return {
      title: i18nT("End of day, {0}", shortDate(optStr(data.date) ?? today, today)),
      lead: sayFirst[0] ?? (jarLead || (nothing ? i18nT('Nothing found for today yet. Connect email and calendar, or tell me what you worked on.') : `${plural(done.length, 'item')} done today.`)),
      leadAlert: blockers.length > 0 || nothing,
      blocks,
      summary: i18nT("End-of-day roll-up ({0})", level.label.toLowerCase()),
      modelOnly: 0,
      clean: !nothing && !blockers.length,
    };
  },
};

// ---------------------------------------------------------------------------
// My week: the writer's own side of a roll-up, never sent
// ---------------------------------------------------------------------------

/** How sure the writer is that an item is theirs. Not mine and FYI leave the job jar. */
const ITEM_STATUS: Record<string, string> = { confirmed: 'Confirmed', probable: 'Probable', unsure: 'Unsure', not_mine: 'Not mine', fyi: 'FYI', informational: 'FYI' };

const myWeek: Builder = {
  label: 'My week',
  task: 'manage_team',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const period = optStr(data.period);
    const sayFirst = optStrings(data.say_first, 'data.say_first').slice(0, 3);
    const readRows = (value: unknown, field: string, prefix: string): ActionItem[] => optArray(value, field).map((raw, i) => {
      const rec = typeof raw === 'string' ? { text: raw } : asRecord(raw, `${field}[${i}]`);
      const due = optStr(rec.due);
      if (due && !DATE.test(due)) throw new ArtifactError(`${field}[${i}].due`, 'use YYYY-MM-DD.');
      const key = (optStr(rec.status) ?? '').toLowerCase().replace(/[\s-]+/g, '_');
      return { id: `${prefix}-${i + 1}`, text: str(rec.text, `${field}[${i}].text`), owner: optStr(rec.owner), due, status: ITEM_STATUS[key] ?? (key ? humanize(key) : undefined), done: rec.done === true, why: optStr(rec.why), href: optStr(rec.href ?? rec.link), source: optStr(rec.source), record: optStr(rec.record_id), seen: optStr(rec.seen_updated_at ?? rec.updated_at) };
    });
    // The job jar stays in the writer's priority order: the first row is the first thing to do.
    const all = readRows(data.job_jar, 'data.job_jar', 'jar');
    const notMine = all.filter((x) => x.status === 'Not mine' || x.status === 'FYI');
    const jar = all.filter((x) => !notMine.includes(x));
    const monitor = readRows(data.monitor, 'data.monitor', 'mon');
    const reviews = readRows(data.reviews, 'data.reviews', 'rev');
    const conflicts = optStrings(data.conflicts, 'data.conflicts');
    const fyi = [...notMine.map((x) => `${x.status}: ${x.text}`), ...optStrings(data.fyi, 'data.fyi')];
    const openJar = jar.filter((x) => !x.done);
    const blocks: Block[] = [];
    if (sayFirst.length > 1) blocks.push({ kind: 'section', heading: i18nT('Also'), fold: { open: true }, blocks: [list(sayFirst.slice(1))] });
    if (jar.length) blocks.push({ kind: 'section', heading: i18nT('Job jar'), fold: { open: true, summary: plural(openJar.length, 'open item') }, lede: i18nT('In priority order. Status says how sure it is that the item is yours.'), blocks: [{ kind: 'actions', today, items: jar, live: true }] });

    // Where the week went: the same jar as the end-of-day roll-up, over the week.
    if (data.time !== undefined) {
      const t = asRecord(data.time, 'data.time');
      const slices: JarSliceInput[] = optArray(t.slices, 'data.time.slices').map((raw, i) => {
        const rec = asRecord(raw, `data.time.slices[${i}]`);
        const minutes = Number(rec.minutes);
        if (!Number.isFinite(minutes) || minutes < 0) throw new ArtifactError(`data.time.slices[${i}].minutes`, 'give minutes as a number, 0 or more.');
        return { label: str(rec.task ?? rec.label, `data.time.slices[${i}].task`), minutes, core: rec.core === true, basis: optStr(rec.basis) };
      });
      if (slices.length) {
        const notSeen = Math.max(0, Number(t.not_seen_minutes ?? 0) || 0);
        const { rows } = jarRows(slices, notSeen);
        const seen = rows.filter((r) => r.core !== null).reduce((n, r) => n + r.minutes, 0) || 1;
        const core = rows.filter((r) => r.core).reduce((n, r) => n + r.minutes, 0);
        const sources = optStrings(t.sources, 'data.time.sources');
        const missing = optStrings(t.missing, 'data.time.missing');
        const confidence = optStr(t.confidence);
        const note = [optStr(t.method), confidence ? i18nT("Confidence: {0}.", confidence) : '', missing.length ? i18nT("Not read: {0}.", missing.join(', ')) : ''].filter(Boolean).join(' ');
        blocks.push({
          kind: 'section',
          heading: i18nT('Where the week went'),
          fold: { open: true },
          lede: i18nT("About {0}% of the time I could see went to core tasks. Estimate from {1}; your own week only.", 5 * Math.round((100 * core) / seen / 5), sources.length ? sources.join(', ') : i18nT("email, calendar and files")),
          blocks: [
            { kind: 'html', html: renderJobJar({ kind: 'jar', title: i18nT('Where the week went'), slices, notSeen }) },
            ...(note ? [{ kind: 'note' as const, plain: true, text: note }] : []),
          ],
        });
      }
    }

    const calItems = [
      ...[...jar, ...monitor, ...reviews].filter((x) => x.due).map((x) => ({ date: x.due as string, label: x.owner ? `${x.text} (${x.owner})` : x.text, kind: 'due' as const, done: x.done, target: x.id })),
      ...readCalendarItems(data.calendar, 'data.calendar'),
    ];
    if (calItems.length || conflicts.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Calendar'),
        fold: { open: true, summary: [plural(calItems.length, 'date'), conflicts.length ? plural(conflicts.length, 'conflict') : ''].filter(Boolean).join(', ') },
        lede: i18nT('Due dates from the lists on this page, meetings and time away. Click a day to see everything on it.'),
        blocks: [
          ...(conflicts.length ? [{ kind: 'note' as const, alert: true, label: i18nT('Conflicts'), text: conflicts.map((x) => `• ${x}`).join('\n') }] : []),
          ...(calItems.length ? [{ kind: 'calendar' as const, today, items: calItems, view: 'week' as const }] : []),
        ],
      });
    }
    if (monitor.length) blocks.push({ kind: 'section', heading: i18nT('Their work to watch'), fold: { open: monitor.some((x) => !x.done && x.due && x.due <= today), summary: plural(monitor.filter((x) => !x.done).length, 'item') }, lede: i18nT('Owned by someone else; yours only to follow.'), blocks: [{ kind: 'actions', today, items: monitor, live: true }] });
    if (reviews.length) blocks.push({ kind: 'section', heading: i18nT('Reviews'), fold: { summary: plural(reviews.filter((x) => !x.done).length, 'open review') }, blocks: [{ kind: 'actions', today, items: reviews, live: true }] });
    if (fyi.length) blocks.push({ kind: 'section', heading: i18nT('Not mine or for information'), fold: { summary: plural(fyi.length, 'item') }, blocks: [list(fyi)] });
    const first = openJar[0];
    return {
      title: i18nT("My week{0}", period ? `, ${period}` : ''),
      lead: sayFirst[0] ?? (first ? i18nT("First: {0}{1}.", first.text, first.due ? i18nT(" (by {0})", shortDate(first.due, today)) : '') : i18nT('Nothing open in the job jar.')),
      leadAlert: conflicts.length > 0,
      blocks,
      summary: i18nT("My week, {0}", plural(openJar.length, 'open item')),
      modelOnly: 0,
      clean: !openJar.length && !conflicts.length,
    };
  },
};

registerArtifactBuilder('my-week', myWeek);
registerArtifactBuilder('morning-rollup', morningRollup);
// The suite's status page (kw_render.py) has the same fields as the morning roll-up.
registerArtifactBuilder('status', morningRollup);
registerArtifactBuilder('end-of-day-rollup', endOfDayRollup);
registerArtifactBuilder('production-tracker', productionTracker);
registerArtifactBuilder('one-on-one', oneOnOne);
registerArtifactBuilder('upward-report', upwardReport);
