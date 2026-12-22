import { toText } from '../../services/toText';
/**
 * Knowledge-work artifacts: the agent supplies data, Marginalia owns the
 * layout. Each artifact type has one builder, so every evidence ledger (or
 * decision record, or action list) looks the same, opens with its lead line
 * and says what it is based on.
 *
 * The agent sends a fenced ```marginalia-artifact block holding an
 * ArtifactEnvelope. Field names follow the knowledge-work suite's schemas
 * (claim-basis.schema.json, decision-record.schema.json,
 * evidence-ledger.schema.json, loop-state.schema.json) so a skill's output
 * needs no translation.
 *
 * Honesty rules (plan section 12) are enforced here, not left to the
 * prompt:
 *  - a claim marked verified or corroborated must name a source;
 *  - a value resting only on model knowledge or memory is tagged, and the
 *    basis line counts those tags;
 *  - "Not known" and "nothing needs you" are real results with their own
 *    rendering, never padded or guessed.
 */
import type { ActionItem, BasisTag, Block, IssueQuote, ReportSpec } from './viz';
import { matrixCellText } from './matrixCell';
import { CALENDAR_VIEWS, calendarAttention, calendarView, clockMinutes, type CalendarItem, type CalendarView } from './calendar';

import { t as i18nT } from '../../i18n/t';
// ---------------------------------------------------------------------------
// Envelope and basis
// ---------------------------------------------------------------------------

export const BASIS_CLASSES = ['artifact', 'retrieved', 'user_context', 'memory', 'model_knowledge', 'inference', 'assumption', 'unknown'] as const;
export type BasisClass = (typeof BASIS_CLASSES)[number];

/** The parts of the suite's ClaimBasis a preview needs. */
export interface ClaimBasis {
  basis_classes?: BasisClass[];
  verification_status?: 'verified' | 'corroborated' | 'user_asserted' | 'unverified' | 'provisional' | 'unknown';
  source_refs?: string[];
  inference_from?: string[];
  support_status?: 'directly_supported' | 'supported_by_inference' | 'contested' | 'unsupported' | 'unverified';
  rationale?: string;
  assumptions?: string[];
  assumption_rationale?: string;
  assumption_sensitivity?: string;
  freshness?: { as_of?: string | null; checked_in_current_run?: boolean };
  /** The fact can go out of date (prices, office holders, rules, "current" anything). */
  volatile?: boolean;
}

export type ArtifactOutcome =
  | { state: 'unknown'; question: string; would_settle?: string; can_get?: boolean }
  | { state: 'partial'; done: string[]; not_done: string[]; why?: string };

export interface ArtifactEnvelope {
  artifact: string;
  /** Same id in a later reply = a new version of the same preview, not a new preview. */
  id?: string;
  title?: string;
  lead?: string;
  lead_basis?: ClaimBasis;
  /** What the page rests on: what was read, what wasn't available, what wasn't checked. */
  basis?: { read?: string[]; unavailable?: string[]; not_checked?: string[] };
  /** "I don't know" or "I couldn't do this to that standard" as the result. */
  outcome?: ArtifactOutcome;
  /** One label from TASK_LABELS; counted (never the text) for learning from use. */
  task?: string;
  data: Record<string, unknown>;
}

/** Fixed task list (plan section 13): only the label is ever kept. */
export const TASK_LABELS = [
  'summarize_sources', 'draft', 'review_or_check', 'compare_sources', 'decide', 'plan', 'track_actions',
  'prepare_meeting', 'analyze_data', 'translate', 'coordinate_reviews', 'manage_team', 'other',
] as const;
export type TaskLabel = (typeof TASK_LABELS)[number];

export class ArtifactError extends Error {
  constructor(public readonly field: string, message: string) {
    super(`${field}: ${message}`);
  }
}

export interface BuiltArtifact {
  type: string;
  /** Human name of the type ("Evidence ledger"). */
  typeLabel: string;
  title: string;
  spec: ReportSpec;
  /** One line for the chat chip: "Evidence ledger, 12 claims". */
  summary: string;
  /** Saved without Keep because the skill's contract is a durable record. */
  autoSave: boolean;
  task: TaskLabel;
  /** Count of values tagged as general knowledge (shown in the basis line). */
  modelOnly: number;
  /** Who the page is for, when its data gives an address (to_email, for_email, or a to/for that is one): Open in email fills it in. */
  mailTo?: string;
}

const MODEL_ONLY = new Set<BasisClass>(['model_knowledge', 'memory']);
const SOURCED = new Set<BasisClass>(['artifact', 'retrieved', 'user_context']);

/**
 * The plain tag a value carries, or none. Only values the agent attached a
 * basis to are considered; wording, structure and method carry none, so
 * tags stay rare enough to read.
 */
function originTag(basis: ClaimBasis | undefined): BasisTag | undefined {
  if (!basis) return undefined;
  const classes = basis.basis_classes ?? [];
  if (classes.includes('unknown') || basis.verification_status === 'unknown') return { text: i18nT('Not known'), alert: true };
  if (classes.length && classes.every((c) => MODEL_ONLY.has(c))) {
    const from = classes.every((c) => c === 'memory') ? i18nT('From earlier conversations') : i18nT('From general knowledge');
    return { text: `${from}, not checked against a source.${basis.volatile ? i18nT(' May be out of date.') : ''}` };
  }
  if (classes.includes('model_knowledge') && classes.some(c => SOURCED.has(c))) return { text: i18nT('Includes model knowledge, not checked against a source. Split the evidence from the model-supplied background.') };
  if (classes.includes('assumption')) return { text: i18nT("Assumption, not an established fact. {0}{1}", basis.assumption_rationale ?? '', basis.assumption_sensitivity ? i18nT(" If changed: {0}", basis.assumption_sensitivity) : '').trim(), alert: true };
  if (classes.includes('inference')) {
    const from = (basis.inference_from ?? []).filter(Boolean);
    return { text: [from.length ? i18nT("Inferred from {0}", from.join(', ')) : i18nT('Inferred, not stated in a source'), basis.rationale ? i18nT("Reason: {0}", basis.rationale) : '', basis.assumptions?.length ? i18nT("Assumptions: {0}", basis.assumptions.join('; ')) : ''].filter(Boolean).join(' · ') };
  }
  if (classes.includes('artifact') || classes.includes('retrieved')) return { text: i18nT('Evidence basis; source supplied, claim support assessed separately') };
  if (classes.includes('user_context')) return { text: i18nT('User-supplied information, not independently checked') };
  return undefined;
}

export function basisTag(basis: ClaimBasis | undefined): BasisTag | undefined {
  const tag = originTag(basis);
  if (!basis?.support_status) return tag;
  return { text: [tag?.text, i18nT("Claim support (agent assessment): {0}", basis.support_status.replace(/_/g, ' '))].filter(Boolean).join(' · '), alert: tag?.alert || ['contested', 'unsupported'].includes(basis.support_status) };
}

export function isModelOnly(basis: ClaimBasis | undefined): boolean {
  const classes = basis?.basis_classes ?? [];
  return classes.length > 0 && classes.every((c) => MODEL_ONLY.has(c));
}

export function readBasis(value: unknown, field: string): ClaimBasis | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  // A basis given as plain text ("Atlas launch tracker") or a list of them names
  // the sources; it claims no verification, so the whole page should not fail on it.
  if (typeof value === 'string' || (Array.isArray(value) && value.every((v) => typeof v === 'string'))) {
    const sources = (Array.isArray(value) ? value : [value]).map((v) => v.trim()).filter(Boolean);
    return sources.length ? { source_refs: sources, inference_from: [], assumptions: [], volatile: false } : undefined;
  }
  const rec = asRecord(value, field);
  const classes = rec.basis_classes;
  if (classes !== undefined) {
    if (!Array.isArray(classes) || classes.some((c) => !BASIS_CLASSES.includes(c as BasisClass))) {
      throw new ArtifactError(`${field}.basis_classes`, `use only ${BASIS_CLASSES.join(', ')}.`);
    }
  }
  const kinds = classes as BasisClass[] | undefined;
  const supported = rec.verification_status === 'verified' || rec.verification_status === 'corroborated';
  if (supported && kinds?.some(c => c === 'assumption' || c === 'model_knowledge' || c === 'memory') ) throw new ArtifactError(`${field}.verification_status`, 'model knowledge, memory and assumptions cannot be self-verified. Retrieve actual evidence or mark unverified.');
  if (kinds?.includes('assumption') && (!optStr(rec.assumption_rationale) || !optStr(rec.assumption_sensitivity))) throw new ArtifactError(field, 'an assumption needs assumption_rationale and assumption_sensitivity.');
  const support = optStr(rec.support_status);
  if (support && !['directly_supported', 'supported_by_inference', 'contested', 'unsupported', 'unverified'].includes(support)) throw new ArtifactError(`${field}.support_status`, 'invalid claim-support assessment.');
  if (support === 'directly_supported' && kinds?.includes('inference')) throw new ArtifactError(`${field}.support_status`, 'inference must not be marked directly supported.');
  const sources = optStrings(rec.source_refs, `${field}.source_refs`);
  const status = rec.verification_status as ClaimBasis['verification_status'];
  if (status && !['verified', 'corroborated', 'user_asserted', 'unverified', 'provisional', 'unknown'].includes(status)) throw new ArtifactError(`${field}.verification_status`, 'invalid verification status.');
  if (['directly_supported', 'supported_by_inference'].includes(support ?? '') && !sources.length && !optStrings(rec.inference_from, `${field}.inference_from`).length) throw new ArtifactError(`${field}.source_refs`, 'a support assessment must identify evidence.');
  if ((status === 'verified' || status === 'corroborated') && !sources.length) {
    throw new ArtifactError(`${field}.source_refs`, `a claim marked ${status} must name at least one source. Add the source, or mark it unverified.`);
  }
  return {
    basis_classes: classes as BasisClass[] | undefined,
    verification_status: status,
    source_refs: sources,
    inference_from: optStrings(rec.inference_from, `${field}.inference_from`),
    support_status: support as ClaimBasis['support_status'],
    rationale: optStr(rec.rationale),
    assumptions: optStrings(rec.assumptions, `${field}.assumptions`),
    assumption_rationale: optStr(rec.assumption_rationale),
    assumption_sensitivity: optStr(rec.assumption_sensitivity),
    freshness: rec.freshness as ClaimBasis['freshness'],
    volatile: rec.volatile === true,
  };
}

// ---------------------------------------------------------------------------
// Small readers with field-level errors the agent can act on
// ---------------------------------------------------------------------------

export function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ArtifactError(field, 'expected an object.');
  return value as Record<string, unknown>;
}

export function str(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new ArtifactError(field, 'expected non-empty text.');
  return value.trim();
}

export function optStr(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function optStrings(value: unknown, field: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ArtifactError(field, 'expected a list of text.');
  return value.map((v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')).filter(Boolean);
}

export function optArray(value: unknown, field: string): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ArtifactError(field, 'expected a list.');
  return value;
}

const CAL_KINDS = ['due', 'meeting', 'email', 'away', 'other'] as const;
const CAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * How an item reached the person, from page data: "to_you", "team" or
 * "copied" (spaces, hyphens and case are forgiven; "cc", "list" and
 * "optional" read as copied). `optional: true` also reads as copied.
 */
export function readCalendarLane(value: unknown, optional: unknown, field: string): CalendarItem['lane'] | undefined {
  const text = optStr(value)?.toLowerCase().replace(/[\s-]+/g, '_');
  if (!text) return optional === true ? 'copied' : undefined;
  const alias: Record<string, CalendarItem['lane']> = { to_you: 'to_you', you: 'to_you', team: 'team', your_team: 'team', copied: 'copied', cc: 'copied', list: 'copied', optional: 'copied' };
  const lane = alias[text];
  if (!lane) throw new ArtifactError(field, 'use to_you, team or copied.');
  return lane;
}

/** Week start and clock from page data: week_starts_on "sunday" | "monday", clock "12h" | "24h". Defaults stay with the renderer (Sunday, 12-hour). */
export function readCalendarDisplay(data: Record<string, unknown>, field: string): { weekStartsOn?: 'sunday' | 'monday'; clock?: '12h' | '24h' } {
  const out: { weekStartsOn?: 'sunday' | 'monday'; clock?: '12h' | '24h' } = {};
  const w = optStr(data.week_starts_on ?? data.weekStartsOn)?.toLowerCase();
  if (w) { if (w !== 'sunday' && w !== 'monday') throw new ArtifactError(`${field}.week_starts_on`, 'use "sunday" or "monday".'); out.weekStartsOn = w; }
  const c = optStr(data.clock)?.toLowerCase();
  if (c) { if (c !== '12h' && c !== '24h') throw new ArtifactError(`${field}.clock`, 'use "12h" or "24h".'); out.clock = c; }
  return out;
}

/** Start folded: "day" or "week"; true means "day". */
export function readCalendarCollapsed(value: unknown, field: string): { collapsed?: 'day' | 'week' } {
  if (value === undefined || value === null || value === false) return {};
  if (value === true || value === 'day') return { collapsed: 'day' };
  if (value === 'week' || value === 'workweek') return { collapsed: 'week' };
  throw new ArtifactError(field, 'use "day" or "week".');
}

/**
 * Calendar entries from any page's data: [{date, label (or title/text),
 * kind, start (or time), end, flag, done, note, lane}]. A date may carry its time
 * ("2026-10-06T09:30" or "2026-10-06 09:30"). Errors name the field.
 */
export function readCalendarItems(value: unknown, field: string): CalendarItem[] {
  return optArray(value, field).map((raw, i) => {
    const f = `${field}[${i}]`;
    const rec = asRecord(raw, f);
    const when = str(rec.date ?? rec.day ?? rec.when, `${f}.date`);
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}))?/.exec(when);
    if (!m || !CAL_DATE.test(m[1]) || Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`)) || new Date(`${m[1]}T00:00:00Z`).toISOString().slice(0, 10) !== m[1]) throw new ArtifactError(`${f}.date`, 'use a real date as YYYY-MM-DD.');
    const kind = (optStr(rec.kind) ?? 'other').toLowerCase();
    const start = optStr(rec.start ?? rec.time) ?? m[2];
    if (start && clockMinutes(start) === undefined && optStr(rec.start)) throw new ArtifactError(`${f}.start`, 'use a clock time such as 09:30 or 2:30 PM.');
    return {
      date: m[1],
      label: str(rec.label ?? rec.title ?? rec.text ?? rec.what, `${f}.label`),
      kind: ((CAL_KINDS as readonly string[]).includes(kind) ? kind : 'other') as CalendarItem['kind'],
      ...(start ? { start } : {}),
      ...(optStr(rec.end) ? { end: optStr(rec.end) } : {}),
      ...(rec.flag === true || rec.needs_you === true ? { flag: true } : {}),
      ...(rec.done === true ? { done: true } : {}),
      ...(optStr(rec.note) ? { note: optStr(rec.note) } : {}),
      ...(optStr(rec.target) ? { target: optStr(rec.target) } : {}),
      ...((lane) => (lane ? { lane } : {}))(readCalendarLane(rec.lane, rec.optional, `${f}.lane`)),
    };
  });
}

/** A view name from data ("2 weeks", "work week", "fortnight", ...), or undefined. */
export function readCalendarView(value: unknown, field: string): CalendarView | undefined {
  const text = optStr(value)?.toLowerCase().replace(/[\s_-]+/g, '');
  if (!text) return undefined;
  const alias: Record<string, CalendarView> = { day: 'day', workweek: 'workweek', '5day': 'workweek', '5days': 'workweek', week: 'week', '7day': 'week', '7days': 'week', fortnight: 'fortnight', '2weeks': 'fortnight', twoweeks: 'fortnight', '14day': 'fortnight', '14days': 'fortnight', month: 'month', quarter: 'quarter', year: 'year' };
  const v = alias[text];
  if (!v) throw new ArtifactError(field, `use one of ${CALENDAR_VIEWS.join(', ')}.`);
  return v;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function humanize(value: string): string {
  const text = value.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

export interface BuilderResult {
  title: string;
  lead: string;
  leadAlert?: boolean;
  blocks: Block[];
  glance?: ReportSpec['glance'];
  stage?: ReportSpec['stage'];
  summary: string;
  /** Tags the builder attached (counted for the basis line). */
  modelOnly: number;
  /** True when nothing on the page needs the reader. */
  clean?: boolean;
  /** false: no "On this page" rail. */
  toc?: boolean;
  /** One sentence added to the "Based on" line (who prepared it, the time zone). */
  basisNote?: string;
}

export interface Builder {
  label: string;
  task: TaskLabel;
  autoSave?: boolean;
  build(data: Record<string, unknown>, env: ArtifactEnvelope): BuilderResult;
}

const LOOP_STAGES = ['frame', 'make', 'test', 'refine', 'verify', 'judge'];

/**
 * Key numbers earn their place only when the list is too long to take in
 * at once; for a short list they repeat what the reader can already see.
 */
const GLANCE_MIN_ITEMS = 8;
export function glanceIf(total: number, glance: NonNullable<ReportSpec['glance']>): ReportSpec['glance'] {
  return total >= GLANCE_MIN_ITEMS ? glance : undefined;
}

export function list(items: string[]): Block {
  return { kind: 'list', items: items.map((text) => ({ text })) };
}

const GAP_STATUS: Record<string, string> = { unknown: 'Not known', unverified: 'Not verified', retrieval_required: 'A source needs to be found', accepted_limitation: 'Accepted as a limit' };
const STANCE: Record<string, string> = { supports: 'Supports', contradicts: 'Contradicts', limits: 'Qualifies' };

const frame: Builder = {
  label: 'Frame',
  task: 'plan',
  build(data) {
    const fields: [string, string][] = [
      ['purpose', i18nT('Purpose')], ['audience', i18nT('Audience')], ['outcome', i18nT('Outcome')], ['horizon', i18nT('Horizon')],
      ['evidence_standard', i18nT('Evidence standard')], ['constraints', i18nT('Constraints')], ['authorities', i18nT('Who decides')],
    ];
    const items = fields.flatMap(([key, label]) => {
      const raw = data[key];
      const value = Array.isArray(raw) ? optStrings(raw, `data.${key}`).join('; ') : optStr(raw);
      return value ? [{ label, value }] : [];
    });
    if (!items.length) throw new ArtifactError('data', 'a frame needs at least one of purpose, audience, outcome, horizon, evidence_standard, constraints or authorities.');
    const done = optStr(data.definition_of_done);
    const assumptions = optStrings(data.assumptions, 'data.assumptions');
    const unknowns = optStrings(data.unknowns, 'data.unknowns');
    const next = optStr(data.next_stage);
    const blocks: Block[] = [{ kind: 'facts', items }];
    if (unknowns.length) blocks.push({ kind: 'section', heading: i18nT('Not known yet'), blocks: [list(unknowns)] });
    if (assumptions.length) blocks.push({ kind: 'section', heading: i18nT('Working assumptions'), blocks: [list(assumptions)] });
    if (next) blocks.push({ kind: 'note', label: i18nT('Next'), text: next });
    return {
      title: i18nT('The frame for this work'),
      lead: done ? i18nT("Done when: {0}", done) : i18nT('Not known yet: what counts as done. Agree on it before starting.'),
      leadAlert: !done,
      blocks,
      summary: i18nT("Frame, {0}{1}", plural(items.length, 'field'), unknowns.length ? i18nT(", {0} unknown", unknowns.length) : ''),
      modelOnly: 0,
    };
  },
};

export function readActions(value: unknown, field: string): { items: ActionItem[]; modelOnly: number } {
  let modelOnly = 0;
  const items = optArray(value, field).map((raw, i) => {
    const rec = asRecord(raw, `${field}[${i}]`);
    const basis = readBasis(rec.basis, `${field}[${i}].basis`);
    if (isModelOnly(basis)) modelOnly += 1;
    const due = optStr(rec.due);
    if (due && !/^\d{4}-\d{2}-\d{2}/.test(due)) throw new ArtifactError(`${field}[${i}].due`, 'use a date as YYYY-MM-DD, or leave it out.');
    return {
      text: str(rec.text ?? rec.action ?? rec.what, `${field}[${i}].text`),
      owner: optStr(rec.owner ?? rec.who),
      due,
      status: optStr(rec.status),
      done: rec.done === true || /^(done|complete|completed|closed)$/i.test(optStr(rec.status) ?? ''),
      source: optStr(rec.source),
      href: optStr(rec.href),
      tag: basisTag(basis),
      record: optStr(rec.record_id),
      seen: optStr(rec.seen_updated_at ?? rec.updated_at),
      counterparty: optStr(rec.counterparty ?? rec.to ?? rec.from),
      email: optStr(rec.email ?? rec.counterparty_email ?? rec.owner_email),
    };
  });
  return { items, modelOnly };
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dueOf(item: ActionItem, today: string): 'overdue' | 'today' | '' {
  if (item.done || !item.due) return '';
  const d = item.due.slice(0, 10);
  return d < today ? 'overdue' : d === today ? 'today' : '';
}

const actions: Builder = {
  label: 'Action list',
  task: 'track_actions',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const { items, modelOnly } = readActions(data.items, 'data.items');
    const order = (i: ActionItem) => (i.done ? 3 : dueOf(i, today) === 'overdue' ? 0 : dueOf(i, today) === 'today' ? 1 : 2);
    const sorted = [...items].sort((a, b) => order(a) - order(b) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
    const overdue = items.filter((i) => dueOf(i, today) === 'overdue');
    const dueToday = items.filter((i) => dueOf(i, today) === 'today');
    const open = items.filter((i) => !i.done);
    const first = overdue[0] ?? dueToday[0];
    const lead = first
      ? `${[overdue.length ? `${overdue.length} overdue` : '', dueToday.length ? `${dueToday.length} due today` : ''].filter(Boolean).join(' and ')}. First: ${first.text}${first.owner ? ` (${first.owner})` : ''}.`
      : open.length
        ? i18nT("Nothing overdue or due today. {0}.", plural(open.length, 'open item'))
        : i18nT('Nothing needs you: every item is done.');
    return {
      title: optStr(data.title) ?? i18nT('What needs doing'),
      lead,
      leadAlert: Boolean(first),
      glance: glanceIf(items.length, [
        { label: i18nT('Overdue'), value: overdue.length, ...(overdue.length ? { tone: 'alert' as const } : {}) },
        { label: i18nT('Due today'), value: dueToday.length, ...(dueToday.length ? { tone: 'alert' as const } : {}) },
        { label: i18nT('Open'), value: open.length },
      ]),
      blocks: [{ kind: 'actions', items: sorted, today, empty: i18nT('No items.'), live: true }],
      summary: i18nT("Action list, {0}{1}", plural(open.length, 'open item'), overdue.length ? i18nT(", {0} overdue", overdue.length) : ''),
      modelOnly,
      clean: !first,
    };
  },
};

const loopState: Builder = {
  label: 'Where the work stands',
  task: 'plan',
  build(data) {
    const stage = str(data.stage, 'data.stage').toLowerCase();
    if (![...LOOP_STAGES, 'closed'].includes(stage)) throw new ArtifactError('data.stage', `use one of ${[...LOOP_STAGES, 'closed'].join(', ')}.`);
    const next = optStr(data.next_action);
    const done = optStrings(data.done, 'data.done');
    const open = optStrings(data.open, 'data.open');
    const stale = optStrings(data.stale, 'data.stale');
    const acts = readActions(data.actions, 'data.actions');
    const blocks: Block[] = [];
    if (open.length) blocks.push({ kind: 'section', heading: i18nT('Still open'), blocks: [list(open)] });
    if (stale.length) blocks.push({ kind: 'section', heading: i18nT('May be out of date'), lede: i18nT('Done earlier; check again before relying on them.'), blocks: [list(stale)] });
    if (acts.items.length) blocks.push({ kind: 'section', heading: i18nT('Actions'), blocks: [{ kind: 'actions', items: acts.items, live: true }] });
    const work = optArray(data.specialist_work, 'data.specialist_work').map((raw, i) => {
      const rec = asRecord(raw, `data.specialist_work[${i}]`);
      return { what: str(rec.what, `data.specialist_work[${i}].what`), by: optStr(rec.by) ?? '', status: optStr(rec.status) ?? '', source: optStr(rec.source) ?? '' };
    });
    const supporting: Block[] = [];
    if (done.length) supporting.push(list(done));
    if (work.length) {
      supporting.push({
        kind: 'figure',
        spec: { type: 'table', title: i18nT('Specialist work'), columns: [{ key: 'what', label: i18nT('What') }, { key: 'by', label: 'By' }, { key: 'status', label: i18nT('Status') }, { key: 'source', label: i18nT('Source') }], rows: work, maxRows: work.length },
      });
    }
    if (supporting.length) blocks.push({ kind: 'details', summary: i18nT('What has been done'), blocks: supporting });
    return {
      title: optStr(data.title) ?? i18nT('Where the work stands'),
      lead: next ? i18nT("Next: {0}", next) : stage === 'closed' ? i18nT('This work is closed. Nothing needs you.') : i18nT('Not known: the next action. Decide it before continuing.'),
      leadAlert: !next && stage !== 'closed',
      stage: stage === 'closed' ? undefined : { stages: LOOP_STAGES.map(humanize), current: humanize(stage) },
      glance: glanceIf(done.length + open.length + stale.length, [
        { label: 'Done', value: done.length },
        { label: i18nT('Open'), value: open.length },
        { label: i18nT('May be out of date'), value: stale.length, ...(stale.length ? { tone: 'alert' as const } : {}) },
      ]),
      blocks,
      summary: `${humanize(stage)} stage, ${plural(open.length, 'open item')}`,
      modelOnly: acts.modelOnly,
      clean: stage === 'closed',
    };
  },
};

const decisionRecord: Builder = {
  label: 'Decision record',
  task: 'decide',
  autoSave: true,
  build(data) {
    const question = str(data.question, 'data.question');
    const state = str(data.state, 'data.state').toLowerCase();
    if (!['open', 'decided', 'deferred', 'not_applicable'].includes(state)) throw new ArtifactError('data.state', 'use open, decided, deferred or not_applicable.');
    const decision = optStr(data.decision);
    if (state === 'decided' && !decision) throw new ArtifactError('data.decision', 'a decided record needs the decision. If none was recorded, set state to open.');
    const auth = data.authority && typeof data.authority === 'object' ? (data.authority as Record<string, unknown>) : {};
    const owner = optStr(auth.decision_owner) ?? optStr(data.decision_owner);
    const decidedBy = optStr(data.decided_by);
    // The lead already states the question, the state and who decides;
    // the facts carry only what it doesn't.
    const facts = [
      ...(state === 'decided' && optStr(data.decided_at) ? [{ label: i18nT('Decided on'), value: optStr(data.decided_at) as string }] : []),
      ...(optStr(data.revisit_trigger) ? [{ label: i18nT('Revisit when'), value: optStr(data.revisit_trigger) as string }] : []),
    ];
    const blocks: Block[] = facts.length ? [{ kind: 'facts', items: facts }] : [];
    const proposal = optStr(data.proposal);
    const reasoning = optStr(data.reasoning_summary);
    if (state !== 'decided' && proposal) {
      blocks.push({ kind: 'note', alert: true, label: i18nT('Proposed, not decided'), text: reasoning ? `${proposal}\nWhy: ${reasoning}` : proposal });
    } else if (reasoning) {
      blocks.push({ kind: 'note', label: i18nT('Why'), text: reasoning });
    }
    const alternatives = optArray(data.alternatives_considered, 'data.alternatives_considered').map((raw, i) => {
      if (typeof raw === 'string') return { title: raw };
      const rec = asRecord(raw, `data.alternatives_considered[${i}]`);
      return { title: str(rec.option ?? rec.title, `data.alternatives_considered[${i}].option`), why: optStr(rec.why_not ?? rec.why) };
    });
    if (alternatives.length) {
      blocks.push({ kind: 'section', heading: i18nT('Alternatives considered'), blocks: [{ kind: 'cards', cards: alternatives.map((a) => ({ title: a.title, ...(a.why ? { html: `<p class="muted">${escText(a.why)}</p>` } : {}) })) }] });
    }
    const uncertainties = optStrings(data.uncertainties, 'data.uncertainties');
    if (uncertainties.length) blocks.push({ kind: 'section', heading: i18nT('What could change this'), blocks: [list(uncertainties)] });
    const evidence = optStrings(data.evidence_refs, 'data.evidence_refs');
    if (evidence.length) blocks.push({ kind: 'section', heading: i18nT('Evidence'), blocks: [{ kind: 'links', items: evidence.map((e) => ({ label: e, href: /^(https?:|file:|\.{0,2}\/|[A-Za-z]:\\)/.test(e) || /\.[a-z0-9]{2,5}$/i.test(e) ? e : undefined })) }] });
    const lead =
      state === 'decided' ? i18nT("Decided: {0}{1}", decision, decidedBy ? ` (${decidedBy})` : '')
        : state === 'deferred' ? i18nT("Deferred: {0}", question)
          : state === 'not_applicable' ? i18nT("No decision needed: {0}", question)
            : i18nT("Decision needed from {0}: {1}", owner ?? 'an owner who is not yet named', question);
    return {
      title: i18nT('Decision record'),
      lead,
      leadAlert: state === 'open',
      blocks,
      summary: i18nT("Decision record, {0}", humanize(state).toLowerCase()),
      modelOnly: 0,
      clean: state !== 'open',
    };
  },
};

function escText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const VERIFIED = new Set(['verified', 'corroborated']);

/** Every artifact page says plainly that a model wrote the content. */
const FOOTNOTE = 'Written by the AI model; laid out and checked by Marginalia';

const evidenceLedger: Builder = {
  label: 'Evidence ledger',
  task: 'summarize_sources',
  build(data) {
    const question = optStr(data.question);
    let modelOnly = 0;
    const claims = optArray(data.claims, 'data.claims').map((raw, i) => {
      const field = `data.claims[${i}]`;
      const rec = asRecord(raw, field);
      const basis = readBasis(rec, field) ?? {};
      if (isModelOnly(basis)) modelOnly += 1;
      const quotes: IssueQuote[] = optArray(rec.quotes, `${field}.quotes`).map((q, k) => {
        const qr = asRecord(q, `${field}.quotes[${k}]`);
        const cite = optStr(qr.cite ?? qr.source);
        if (!cite) throw new ArtifactError(`${field}.quotes[${k}].cite`, 'name the source of every quote; write "Source not identified" when it is unknown.');
        return { text: str(qr.text, `${field}.quotes[${k}].text`), cite, ref: optStr(qr.ref), where: optStr(qr.where), href: optStr(qr.href), paraphrase: qr.paraphrase === true };
      });
      const confidence = rec.confidence && typeof rec.confidence === 'object' ? (rec.confidence as Record<string, unknown>) : {};
      const stance = optStr(rec.stance);
      const status = basis.verification_status ?? 'unverified';
      const supported = basis.support_status ? ['directly_supported', 'supported_by_inference'].includes(basis.support_status) : VERIFIED.has(status);
      const notKnown = basis.basis_classes?.includes('unknown') === true || basis.verification_status === 'unknown';
      return {
        claim: str(rec.claim, `${field}.claim`),
        status,
        supported,
        contradicted: stance === 'contradicts' || basis.support_status === 'contested',
        notKnown,
        tag: basisTag(basis),
        quotes,
        sources: basis.source_refs ?? [],
        confidence: optStr(confidence.level),
        rationale: optStr(confidence.rationale),
        stance,
      };
    });
    if (!claims.length && !optArray(data.gaps, 'data.gaps').length) throw new ArtifactError('data.claims', 'an evidence ledger needs at least one claim or gap.');
    const gaps = optArray(data.gaps, 'data.gaps').map((raw, i) => {
      const rec = asRecord(raw, `data.gaps[${i}]`);
      return { gap: str(rec.gap, `data.gaps[${i}].gap`), status: optStr(rec.status) ?? 'unknown' };
    });
    const needs = (c: (typeof claims)[number]) => !c.supported || c.contradicted || c.notKnown;
    const ordered = [...claims].sort((a, b) => Number(needs(b)) - Number(needs(a)));
    const unsupported = claims.filter((c) => !c.supported && !c.notKnown);
    const unknown = claims.filter((c) => c.notKnown);
    const contradicted = claims.filter((c) => c.contradicted);
    let first = true;
    const issues: Block[] = ordered.map((c) => {
      const alert = needs(c);
      const block: Block = {
        kind: 'issue',
        heading: c.claim,
        // The status says supported or not; a tag adds only what it doesn't
        // (corroborated vs verified, confidence, stance, where it came from).
        tags: [
          ...(c.tag && !c.notKnown ? [c.tag.text.replace(/\.$/, '')] : []),
          ...(['corroborated', 'user_asserted', 'provisional'].includes(c.status) ? [humanize(c.status)] : []),
          ...(c.confidence ? [`${humanize(c.confidence)} confidence`] : []),
          ...(c.stance ? [STANCE[c.stance] ?? humanize(c.stance)] : []),
        ],
        status: c.notKnown ? i18nT('Not known') : c.contradicted ? i18nT('Contradicted') : c.supported ? i18nT('Supported') : i18nT('Not verified'),
        alert,
        explanation: c.rationale,
        explanationLabel: i18nT('Why'),
        quotes: c.quotes.length ? c.quotes : undefined,
        blocks: c.sources.length ? [{ kind: 'links', items: c.sources.map((s) => ({ label: s, href: /\.[a-z0-9]{2,5}$|^https?:/i.test(s) ? s : undefined })) }] : undefined,
        open: alert && first,
      };
      if (alert) first = false;
      return block;
    });
    const blocks: Block[] = [];
    if (issues.length) blocks.push({ kind: 'section', heading: claims.some(needs) ? i18nT('Claims, the ones to check first') : i18nT('Claims'), blocks: issues });
    if (gaps.length) {
      blocks.push({ kind: 'section', heading: i18nT('Gaps in the evidence'), blocks: [{ kind: 'figure', spec: { type: 'table', columns: [{ key: 'gap', label: i18nT('Gap') }, { key: 'status', label: i18nT('Status') }], rows: gaps.map((g) => ({ gap: g.gap, status: GAP_STATUS[g.status] ?? humanize(g.status) })), maxRows: gaps.length } }] });
    }
    const supported = claims.length - unsupported.length - unknown.length;
    const weakest = [...contradicted, ...unknown, ...unsupported][0];
    const toCheck = claims.filter(needs).length;
    const reasons = [
      unsupported.length ? `${unsupported.length} ${unsupported.length === 1 ? "isn't" : "aren't"} verified` : '',
      contradicted.length ? `${contradicted.length} ${contradicted.length === 1 ? 'is' : 'are'} contradicted` : '',
      unknown.length ? `${unknown.length} ${unknown.length === 1 ? 'is' : 'are'} not known` : '',
    ].filter(Boolean);
    const lead = !claims.length
      ? `${plural(gaps.length, 'gap')} in the evidence; no claims could be checked yet.`
      : weakest
        ? i18nT("Check the {0} before relying on this: {1}.", toCheck === 1 ? i18nT("marked claim") : i18nT("{0} marked claims", toCheck), reasons.join(', '))
        : claims.length === 1
          ? i18nT('The agent marks this claim as supported. Inspect its evidence before relying on it.')
          : i18nT("The agent marks all {0} claims as supported. Inspect their evidence before relying on them.", claims.length);
    return {
      title: question ? i18nT("Evidence: {0}", question) : i18nT('Evidence ledger'),
      lead,
      leadAlert: Boolean(weakest) || !claims.length,
      glance: glanceIf(claims.length, [
        { label: i18nT('Marked supported'), value: supported },
        { label: i18nT('Unsupported or contradicted'), value: unsupported.length + contradicted.filter((c) => c.supported).length, ...(unsupported.length || contradicted.length ? { tone: 'alert' as const } : {}) },
        { label: i18nT('Not known'), value: unknown.length, ...(unknown.length ? { tone: 'alert' as const } : {}) },
        { label: i18nT('Gaps'), value: gaps.length },
      ]),
      blocks,
      summary: i18nT("Evidence ledger, {0}{1}", plural(claims.length, 'claim'), toCheck ? i18nT(", {0} to check", toCheck) : ''),
      modelOnly,
      clean: !weakest && !gaps.length,
    };
  },
};

/**
 * A calendar page: any schedule, agenda, deadlines or dated plan. Opens in
 * the view that fits the dates (day, work week, week, 2 weeks, month,
 * quarter, year) unless data.view says otherwise; the reader can switch.
 */
const calendarPage: Builder = {
  label: 'Calendar',
  task: 'plan',
  build(data) {
    const items = readCalendarItems(data.items ?? data.events ?? data.calendar, 'data.items');
    const view = readCalendarView(data.view, 'data.view');
    const views = optStrings(data.views, 'data.views').map((v, i) => readCalendarView(v, `data.views[${i}]`)!).filter(Boolean);
    const todayText = optStr(data.today);
    if (todayText && !CAL_DATE.test(todayText)) throw new ArtifactError('data.today', 'use YYYY-MM-DD.');
    const today = todayText ?? todayIso();
    const start = optStr(data.start);
    if (start && !/^\d{4}-\d{2}(-\d{2})?$/.test(start)) throw new ArtifactError('data.start', 'use YYYY-MM or YYYY-MM-DD.');
    const shown = view ?? calendarView(items);
    const attention = calendarAttention(items, today);
    const dates = [...new Set(items.map((i) => i.date))].sort();
    const MON = [i18nT('Jan'), i18nT('Feb'), i18nT('Mar'), i18nT('Apr'), i18nT('May'), i18nT('Jun'), i18nT('Jul'), i18nT('Aug'), i18nT('Sep'), i18nT('Oct'), i18nT('Nov'), i18nT('Dec')];
    const day = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}${iso.slice(0, 4) === today.slice(0, 4) ? '' : `, ${iso.slice(0, 4)}`}`;
    const range = !dates.length ? '' : dates.length === 1 ? ` on ${day(dates[0])}` : ` from ${day(dates[0])} to ${day(dates[dates.length - 1])}`;
    const first = attention[0];
    const lead = !items.length ? i18nT('Nothing on the calendar for this period.')
      : first ? `${plural(attention.length, 'item needs', 'items need')} you. First: ${first.item.label} (${first.why}, ${day(first.item.date)}${first.item.start ? ` ${first.item.start}` : ''}).`
      : `${plural(items.length, 'item')}${range}. Nothing is overdue or double-booked.`;
    const tz = optStr(data.time_zone ?? data.timezone);
    const note = optStr(data.note);
    return {
      title: optStr(data.title) ?? i18nT("Calendar{0}", range),
      lead,
      leadAlert: attention.length > 0,
      blocks: [{ kind: 'section', heading: shown === 'day' ? i18nT('The day') : i18nT('Calendar'), ...(tz || note ? { lede: [tz ? i18nT("All times {0}.", tz) : '', note ?? ''].filter(Boolean).join(' ') } : {}), fold: { open: true },
        blocks: [{ kind: 'calendar', today, items, ...(view ? { view } : {}), ...(views.length ? { views } : {}), ...(start ? { start } : {}), ...readCalendarCollapsed(data.collapsed, 'data.collapsed'), ...readCalendarDisplay(data, 'data') }] }],
      summary: i18nT("Calendar, {0}{1}", plural(items.length, 'item'), attention.length ? i18nT(", {0} need you", attention.length) : ''),
      modelOnly: 0,
      clean: !attention.length,
    };
  },
};

/** Keys whose list of dated objects is a schedule, drawn as a calendar on the generic page. */
const CALENDAR_KEYS = /^(calendar|schedule|events|meetings|agenda|appointments|itinerary|deadlines|bookings)$/i;

/**
 * Any type without its own builder: strings become facts, lists of text
 * become notes, lists of objects become tables, so nothing the agent sent
 * is lost. Keys are humanized; values are never interpreted.
 */
const generic: Builder = {
  label: 'Results',
  task: 'other',
  build(data, env) {
    const facts: { label: string; value: string }[] = [];
    const blocks: Block[] = [];
    for (const [key, value] of Object.entries(data)) {
      const label = humanize(key);
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') facts.push({ label, value: String(value) });
      else if (Array.isArray(value) && value.every((v) => typeof v === 'string' || typeof v === 'number')) {
        if (value.length) blocks.push({ kind: 'section', heading: label, blocks: [{ kind: 'note', text: value.map((v) => `• ${v}`).join('\n') }] });
      } else if (Array.isArray(value) && value.length && CALENDAR_KEYS.test(key) && value.every((v) => v && typeof v === 'object' && !Array.isArray(v) && typeof (v as Record<string, unknown>).date === 'string')) {
        let cal: CalendarItem[] | undefined;
        try { cal = readCalendarItems(value, `data.${key}`); } catch { cal = undefined; }
        if (cal) blocks.push({ kind: 'section', heading: label, blocks: [{ kind: 'calendar', today: optStr(data.today) && CAL_DATE.test(String(data.today)) ? String(data.today) : todayIso(), items: cal }] });
        else {
          const keys = [...new Set(value.flatMap((v) => Object.keys(v as object)))].slice(0, 8);
          const rows = value.map((v) => Object.fromEntries(keys.map((k) => [k, cellText((v as Record<string, unknown>)[k])])));
          blocks.push({ kind: 'section', heading: label, blocks: [{ kind: 'figure', spec: { type: 'table', columns: keys.map((k) => ({ key: k, label: humanize(k) })), rows, maxRows: rows.length } }] });
        }
      } else if (Array.isArray(value) && value.every((v) => v && typeof v === 'object' && !Array.isArray(v))) {
        const keys = [...new Set(value.flatMap((v) => Object.keys(v as object)))].slice(0, 8);
        const rows = value.map((v) => Object.fromEntries(keys.map((k) => [k, cellText((v as Record<string, unknown>)[k])])));
        if (rows.length) blocks.push({ kind: 'section', heading: label, blocks: [{ kind: 'figure', spec: { type: 'table', columns: keys.map((k) => ({ key: k, label: humanize(k) })), rows, maxRows: rows.length } }] });
      } else if (value && typeof value === 'object') {
        // Nested lists read as lists, one line each, never as JSON.
        const entries = Object.entries(value as Record<string, unknown>);
        const inner: Block[] = [];
        const flat = entries.filter(([, v]) => !Array.isArray(v));
        if (flat.length) inner.push({ kind: 'facts', items: flat.map(([k, v]) => ({ label: humanize(k), value: cellText(v) })) });
        for (const [k, v] of entries) if (Array.isArray(v) && v.length) inner.push({ kind: 'note', label: humanize(k), text: v.map((x) => `• ${cellText(x)}`).join('\n') });
        if (inner.length) blocks.push({ kind: 'section', heading: label, blocks: inner });
      }
    }
    if (facts.length) blocks.unshift({ kind: 'facts', items: facts });
    if (!blocks.length) throw new ArtifactError('data', 'nothing to show. Send the results as fields of data.');
    return {
      title: humanize(env.artifact),
      lead: env.lead ?? '',
      blocks,
      summary: humanize(env.artifact),
      modelOnly: 0,
    };
  },
};

/** Plain words for any value: the main text of an item first, then its other fields; never JSON. */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(cellText).filter(Boolean).join('; ');
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const mainKey = ['text', 'item', 'title', 'name', 'action', 'what', 'label'].find((k) => typeof rec[k] === 'string');
    const rest = Object.entries(rec).filter(([k, v]) => k !== mainKey && v !== null && v !== undefined && v !== '');
    // A source keeps its file name only; the full path is noise to the reader.
    const tail = rest.map(([k, v]) => /^(source|href|link|path)$/i.test(k) ? i18nT("Source: {0}", String(v).split(/[\\/]/).pop()?.replace(/\.[a-z0-9]{1,5}$/i, '')) : `${humanize(k)}: ${cellText(v)}`).join(' · ');
    return [mainKey ? String(rec[mainKey]) : '', tail].filter(Boolean).join(mainKey ? ' — ' : '');
  }
  return toText(value);
}

const BUILDERS: Record<string, Builder> = {
  frame,
  'loop-state': loopState,
  'decision-record': decisionRecord,
  actions,
  'evidence-ledger': evidenceLedger,
  calendar: calendarPage,
};

/** Adds a type with its own layout (manager artifacts register from managerArtifacts.ts). */
export function registerArtifactBuilder(type: string, builder: Builder): void {
  BUILDERS[type] = builder;
}

/** Types with their own layout, at the time of the call. Anything else uses the generic page. */
export function artifactTypes(): string[] {
  return Object.keys(BUILDERS);
}

/** The core types (frame, loop-state, decision-record, actions, evidence-ledger). */
export const ARTIFACT_TYPES = Object.keys(BUILDERS);

export function artifactTypeLabel(type: string): string {
  return BUILDERS[type]?.label ?? humanize(type);
}

// ---------------------------------------------------------------------------
// Building a page
// ---------------------------------------------------------------------------

/** The "what this is based on" line (plan section 12). */
export function basisLine(env: ArtifactEnvelope, modelOnly: number): string {
  const read = env.basis?.read?.filter(Boolean) ?? [];
  const unavailable = env.basis?.unavailable?.filter(Boolean) ?? [];
  const notChecked = env.basis?.not_checked?.filter(Boolean) ?? [];
  const parts: string[] = [];
  if (read.length) parts.push(i18nT("Based on {0}.", read.join('; ')));
  else if (modelOnly) parts.push(i18nT('Based on general knowledge only; nothing here was checked against a source.'));
  else parts.push(i18nT('What this is based on was not stated.'));
  if (read.length && modelOnly) parts.push(`${plural(modelOnly, 'point')} ${modelOnly === 1 ? 'comes' : 'come'} from general knowledge and ${modelOnly === 1 ? "wasn't" : "weren't"} checked.`);
  if (unavailable.length) parts.push(i18nT("Not available: {0}.", unavailable.join('; ')));
  if (notChecked.length) parts.push(i18nT("Could have been checked but wasn't: {0}.", notChecked.join('; ')));
  return parts.join(' ');
}

export function parseEnvelope(value: unknown): ArtifactEnvelope {
  const rec = asRecord(value, 'artifact');
  const artifact = str(rec.artifact ?? rec.type, 'artifact').toLowerCase().replace(/[\s_]+/g, '-');
  const data = rec.data === undefined ? {} : asRecord(rec.data, 'data');
  const outcome = rec.outcome === undefined ? undefined : readOutcome(rec.outcome);
  const task = optStr(rec.task);
  return {
    artifact,
    id: optStr(rec.id),
    title: optStr(rec.title),
    lead: optStr(rec.lead),
    lead_basis: readBasis(rec.lead_basis, 'lead_basis'),
    basis: rec.basis && typeof rec.basis === 'object'
      ? {
        read: optStrings((rec.basis as Record<string, unknown>).read, 'basis.read'),
        unavailable: optStrings((rec.basis as Record<string, unknown>).unavailable, 'basis.unavailable'),
        not_checked: optStrings((rec.basis as Record<string, unknown>).not_checked, 'basis.not_checked'),
      }
      : undefined,
    outcome,
    task: task && (TASK_LABELS as readonly string[]).includes(task) ? task : undefined,
    data,
  };
}

function readOutcome(value: unknown): ArtifactOutcome {
  const rec = asRecord(value, 'outcome');
  if (rec.state === 'unknown') return { state: 'unknown', question: str(rec.question, 'outcome.question'), would_settle: optStr(rec.would_settle), can_get: typeof rec.can_get === 'boolean' ? rec.can_get : undefined };
  if (rec.state === 'partial') return { state: 'partial', done: optStrings(rec.done, 'outcome.done'), not_done: optStrings(rec.not_done, 'outcome.not_done'), why: optStr(rec.why) };
  throw new ArtifactError('outcome.state', 'use unknown or partial.');
}

/**
 * Validates and lays out an artifact. Throws ArtifactError naming the
 * field to fix, so the agent can retry with the same content.
 */
/** The fewest open dated rows, across at least two days, that earn a page its own calendar. */
const DUE_CALENDAR_MIN = 3;

/**
 * Every page whose rows carry due dates gets them on a calendar too: when
 * the page holds 3 or more open dated rows across 2 or more days and has no
 * calendar of its own, a folded "On the calendar" section is added at the
 * end. Each day links back to its row. One rule here, so every type, now
 * and later, follows it (page-spec.md, Calendars).
 */
export function addDueCalendar(blocks: Block[], today: string): void {
  const rows: { item: ActionItem; today?: string }[] = [];
  let hasCalendar = false;
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.kind === 'calendar') hasCalendar = true;
      else if (b.kind === 'actions') {
        for (const item of b.items) if (item.due && CAL_DATE.test(item.due.slice(0, 10))) rows.push({ item, today: b.today });
      } else if (b.kind === 'section' || b.kind === 'details' || b.kind === 'row') walk(b.blocks);
    }
  };
  walk(blocks);
  const open = rows.filter((r) => !r.item.done);
  if (hasCalendar || open.length < DUE_CALENDAR_MIN || new Set(open.map((r) => r.item.due!.slice(0, 10))).size < 2) return;
  const items: CalendarItem[] = rows.map(({ item }) => ({ date: item.due!.slice(0, 10), label: item.owner && !/^(you|me)$/i.test(item.owner) ? `${item.text} (${item.owner})` : item.text, kind: 'due', ...(item.done ? { done: true } : {}), ...(item.id ? { target: item.id } : {}) }));
  const late = open.filter((r) => r.item.due!.slice(0, 10) <= today).length;
  blocks.push({ kind: 'section', heading: i18nT('On the calendar'), fold: { open: false, summary: `${plural(open.length, 'due date')}${late ? `, ${late} due or overdue` : ''}` }, blocks: [{ kind: 'calendar', today, items }] });
}

export function buildArtifact(value: unknown): BuiltArtifact {
  const env = parseEnvelope(value);
  const builder = BUILDERS[env.artifact] ?? generic;
  const label = builder.label;

  // "I don't know" and "I couldn't do this to that standard" are results
  // in their own right (guard rule 9): the page says so plainly and names
  // what would settle it, instead of building a page around a guess.
  if (env.outcome?.state === 'unknown') {
    const o = env.outcome;
    const blocks: Block[] = [];
    if (o.would_settle) blocks.push({ kind: 'note', label: i18nT('What would settle it'), text: o.would_settle });
    if (o.can_get !== undefined) blocks.push({ kind: 'note', text: o.can_get ? i18nT('Marginalia can try to get this. Ask it to.') : i18nT("Marginalia can't get this itself; it has to come from you or someone else.") });
    const spec: ReportSpec = { title: env.title ?? label, lead: i18nT("Not known: {0}", o.question), leadAlert: true, basis: basisLine(env, 0), blocks, source: env.basis?.read?.length ? env.basis.read.join('; ') : i18nT('Marginalia'), footnote: FOOTNOTE };
    return finish(env, builder, spec, `${label}: not known`, 0);
  }

  const result = builder.build(env.data, env);
  addDueCalendar(result.blocks, typeof env.data.today === 'string' && CAL_DATE.test(env.data.today) ? env.data.today : todayIso());
  let lead = env.lead ?? result.lead;
  if (env.lead && isModelOnly(env.lead_basis)) lead = `${lead} (From general knowledge, not checked against a source.)`;
  const blocks = [...result.blocks];
  if (env.outcome?.state === 'partial') {
    const o = env.outcome;
    blocks.unshift({
      kind: 'note',
      label: i18nT('Not complete'),
      text: [
        o.done.length ? i18nT("Done: {0}.", o.done.join('; ')) : '',
        o.not_done.length ? i18nT("Not done: {0}.", o.not_done.join('; ')) : '',
        o.why ? i18nT("Why: {0}", o.why) : '',
      ].filter(Boolean).join('\n'),
    });
  }
  const nativePeoplePage = env.artifact.startsWith('year-notes-');
  if (nativePeoplePage) {
    const coverage: Block = {kind: 'note', text: [basisLine(env, result.modelOnly), result.basisNote].filter(Boolean).join(' ')};
    const existing = blocks.find(block => block.kind === 'section' && block.heading === 'How this was put together');
    if (existing?.kind === 'section') existing.blocks.push(coverage);
    else blocks.push({kind: 'section', heading: 'How this was put together', fold: {open: false}, blocks: [coverage]});
  }
  const spec: ReportSpec = {
    title: env.title ?? result.title,
    lead: env.outcome?.state === 'partial' ? i18nT("Partly done. {0}", lead) : lead,
    leadAlert: result.leadAlert || env.outcome?.state === 'partial',
    basis: nativePeoplePage ? (env.basis?.read?.length ? i18nT('Based on saved records; source details below.') : i18nT('Source coverage is not recorded; details below.')) : result.basisNote ? `${basisLine(env, result.modelOnly)} ${result.basisNote}` : basisLine(env, result.modelOnly),
    stage: result.stage,
    glance: result.glance,
    ...(result.toc === false ? { toc: false } : {}),
    blocks,
    source: env.basis?.read?.length ? env.basis.read.join('; ') : i18nT('Marginalia'),
    footnote: FOOTNOTE,
  };
  return finish(env, builder, spec, result.summary, result.modelOnly);
}

/** Whether a block holds something that needs the reader (the things that carry the accent). */
function needsReader(b: Block, today: string): boolean {
  switch (b.kind) {
    case 'issue':
      return Boolean(b.alert);
    case 'note':
      return Boolean(b.alert);
    case 'matrix':
      return b.rows.some((r) => r.focus);
    case 'grid':
      return b.rows.some((r) => r.alert && !r.done);
    case 'actions':
      return b.items.some((i) => !i.done && i.due && i.due.slice(0, 10) <= (b.today ?? today));
    case 'section':
    case 'details':
    case 'row':
      return b.blocks.some((x) => needsReader(x, today));
    default:
      return false;
  }
}

/** "5 items", "3 to do, 1 overdue": what a closed section holds. */
export function foldSummary(blocks: Block[], today: string): string {
  let items = 0;
  let open = 0;
  let late = 0;
  let flagged = 0;
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.kind === 'list') items += b.items.length;
      else if (b.kind === 'actions') {
        const todo = b.items.filter((i) => !i.done);
        open += todo.length;
        late += todo.filter((i) => i.due && i.due.slice(0, 10) <= (b.today ?? today)).length;
      } else if (b.kind === 'issue') { items += 1; if (b.alert) flagged += 1; }
      else if (b.kind === 'cards') items += b.cards.length;
      else if (b.kind === 'matrix') items += b.rows.length;
      else if (b.kind === 'grid') { items += b.rows.length; flagged += b.rows.filter((r) => r.alert && !r.done).length; }
      else if (b.kind === 'journal') items += b.entries.length;
      else if (b.kind === 'facts') items += b.items.length;
      else if (b.kind === 'links') items += b.items.length;
      else if (b.kind === 'figure' && Array.isArray(b.spec.rows)) items += b.spec.rows.length;
      else if (b.kind === 'section' || b.kind === 'details' || b.kind === 'row') walk(b.blocks);
    }
  };
  walk(blocks);
  const parts: string[] = [];
  if (open) parts.push(`${open} to do${late ? `, ${late} due or overdue` : ''}`);
  if (items) parts.push(`${plural(items, 'item')}${flagged ? `, ${flagged} to check` : ''}`);
  // Preview the first entry so a closed section still tells the reader something.
  const first = firstEntry(blocks);
  if (first) parts.push(first.length > 72 ? `${first.slice(0, first.lastIndexOf(' ', 70) > 30 ? first.lastIndexOf(' ', 70) : 70)}…` : first);
  return parts.join(' · ');
}

function firstEntry(blocks: Block[]): string | undefined {
  for (const b of blocks) {
    if (b.kind === 'issue') return b.heading;
    if (b.kind === 'list' && b.items[0]) return b.items[0].text;
    if (b.kind === 'actions') { const a = b.items.find((i) => !i.done); if (a) return a.text; }
    if (b.kind === 'links' && b.items[0]) return b.items[0].label;
    if (b.kind === 'cards' && b.cards[0]) return b.cards[0].title;
    if (b.kind === 'journal' && b.entries[0]) return b.entries[0].text;
    if (b.kind === 'matrix' && b.rows[0]) return b.rows[0].label;
    if (b.kind === 'grid' && b.rows[0]) { const c = b.rows[0].cells[0]; const text = typeof c === 'string' ? c : c?.text; if (text) return text; }
    if (b.kind === 'figure' && b.spec.type === 'table' && Array.isArray(b.spec.rows) && b.spec.rows[0] && Array.isArray(b.spec.columns) && b.spec.columns[0]) return toText((b.spec.rows[0] as Record<string, unknown>)[String((b.spec.columns[0] as { key?: unknown }).key)]) || undefined;
    if (b.kind === 'section' || b.kind === 'details' || b.kind === 'row') { const f = firstEntry(b.blocks); if (f) return f; }
  }
  return undefined;
}

/**
 * Progressive disclosure for every artifact: the lead, basis and overview
 * stay visible; each top-level section folds. Sections holding something
 * that needs the reader open; if none do, the first one opens. A closed
 * section says what it holds. Builders that set `fold` themselves win.
 */
export function applyDisclosure(spec: ReportSpec, today = todayIso()): ReportSpec {
  const sections = spec.blocks.filter((b): b is Extract<Block, { kind: 'section' }> => b.kind === 'section');
  if (!sections.length) return spec;
  const urgent = new Set(sections.filter((b) => needsReader(b, today)));
  const firstOpen = urgent.size ? null : sections[0];
  return {
    ...spec,
    blocks: spec.blocks.map((b) => {
      if (b.kind !== 'section' || b.fold) return b;
      return { ...b, fold: { open: urgent.has(b) || b === firstOpen, summary: foldSummary(b.blocks, today) || undefined } };
    }),
  };
}

function finish(env: ArtifactEnvelope, builder: Builder, spec: ReportSpec, summary: string, modelOnly: number): BuiltArtifact {
  const pageToday = typeof env.data.today === 'string' && CAL_DATE.test(env.data.today) ? env.data.today : todayIso();
  spec = applyDisclosure(spec, pageToday);
  return {
    type: env.artifact,
    typeLabel: builder.label,
    title: spec.title,
    spec,
    summary,
    autoSave: builder.autoSave === true,
    task: (env.task as TaskLabel | undefined) ?? builder.task,
    modelOnly,
    ...(mailTo(env.data) ? { mailTo: mailTo(env.data) } : {}),
  };
}

function mailTo(data: Record<string, unknown> | undefined): string | undefined {
  const d = data ?? {};
  const pick = [d.to_email, d.for_email, d.to, d.for].find((v) => typeof v === 'string' && /^[^@\s<>"']+@[^@\s<>"']+$/.test(v.trim()));
  return typeof pick === 'string' ? pick.trim() : undefined;
}

// ---------------------------------------------------------------------------
// Plain Markdown, for Word export and vault notes
// ---------------------------------------------------------------------------

export function reportSpecToMarkdown(spec: ReportSpec): string {
  const out: string[] = [`# ${spec.title}`];
  if (spec.lead) out.push(`**${spec.lead}**`);
  if (spec.stage) out.push(i18nT("Stage: {0} ({1})", spec.stage.current, spec.stage.stages.join(' → ')));
  if (spec.basis) out.push(`_${spec.basis}_`);
  if (spec.glance?.length) out.push(spec.glance.map((g) => `${g.label}: ${g.value}`).join(' · '));
  const tag = (t?: BasisTag) => (t?.text ? ` _(${t.text})_` : '');
  const cell = (v: unknown) => toText(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const table = (head: string[], rows: string[][]) => [`| ${head.map(cell).join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');
  const walk = (blocks: Block[], depth: number) => {
    for (const b of blocks) {
      switch (b.kind) {
        case 'section':
          out.push(`${'#'.repeat(Math.min(depth, 6))} ${b.heading}`);
          if (b.lede) out.push(b.lede);
          walk(b.blocks, depth + 1);
          break;
        case 'details':
          out.push(`${'#'.repeat(Math.min(depth, 6))} ${b.summary}`);
          walk(b.blocks, depth + 1);
          break;
        case 'note':
          out.push(b.label ? `**${b.label}:** ${b.text}` : b.text);
          break;
        case 'list':
          out.push(b.items.map((i) => `- ${i.text}${tag(i.tag)}`).join('\n'));
          break;
        case 'facts':
          out.push(b.items.map((f) => `- **${f.label}:** ${f.value}${tag(f.tag)}`).join('\n'));
          break;
        case 'actions':
          out.push(b.items.length ? table([i18nT('What'), i18nT('Who'), i18nT('When'), i18nT('Status')], b.items.map((i) => [`${i.text}${i.tag?.text ? ` (${i.tag.text})` : ''}`, i.owner ?? '', i.due ?? '', i.done ? 'Done' : i.status ?? ''])) : (b.empty ?? i18nT('Nothing to do here.')));
          break;
        case 'parallel':
          out.push(table([b.leftLabel, b.rightLabel], b.rows.map((r) => [r.left, r.right])));
          break;
        case 'grid':
          out.push(b.rows.length
            ? table(b.columns.map((c) => c.label), b.rows.map((r) => b.columns.map((_, i) => {
              const c = r.cells[i];
              if (c === undefined) return '';
              if (typeof c === 'string') return c;
              return [c.text, c.sub ? `(${c.sub})` : '', c.tag?.text ? `_(${c.tag.text})_` : ''].filter(Boolean).join(' ');
            })))
            : (b.empty ?? i18nT('Nothing here.')));
          break;
        case 'matrix':
          out.push(table([b.corner ?? '', ...b.columns], b.rows.map((r) => [r.label, ...b.columns.map((_, i) => { const c = matrixCellText(r.cells[i]); return c.focus && c.text ? `**${c.text}**` : c.text; })])));
          if (b.legend?.length) out.push(b.legend.map((l) => `${l.symbol} ${l.meaning}`).join(' · '));
          break;
        case 'issue':
          out.push(`${'#'.repeat(Math.min(depth, 6))} ${b.heading}${b.status ? ` — ${b.status}` : ''}${b.alertTags?.length ? ` (${b.alertTags.join('; ')})` : ''}`);
          if (b.excerpt?.text) out.push(`> ${b.excerpt.text}${b.excerpt.where ? `\n\n${b.excerpt.where}` : ''}`);
          if (b.explanation) out.push(b.explanation);
          if (b.draft?.text) out.push(`**${b.draft.label ?? i18nT('Draft')}:**\n\n> ${b.draft.text.replace(/\n/g, '\n> ')}`);
          for (const q of b.quotes ?? []) out.push(`> ${q.paraphrase ? '(Paraphrase) ' : '“'}${q.text}${q.paraphrase ? '' : '”'}\n>\n> — ${[q.cite, q.ref, q.where].filter(Boolean).join(', ')}`);
          if (b.blocks?.length) walk(b.blocks, depth + 1);
          if (b.resolution?.text) out.push(`**${b.resolution.label ?? i18nT('Proposed resolution')}:** ${b.resolution.text}${b.resolution.rationale ? `

Why: ${b.resolution.rationale}` : ''}`);
          if (b.decision) out.push(`**Decision:** ${b.decision}`);
          if (b.where) out.push(`_${b.where}_`);
          break;
        case 'draft':
          out.push(`**${b.label ?? i18nT('Draft')}${b.to ? i18nT(" (to {0})", b.to) : ''}:**\n\n> ${b.text.replace(/\n/g, '\n> ')}\n\nNot sent. You send it.`);
          break;
        case 'links':
          out.push(b.items.map((l) => `- ${l.label}${l.note ? ` ${l.note}` : ''}`).join('\n'));
          break;
        case 'cards':
          out.push(b.cards.map((c) => `- **${c.title}**${c.html ? `: ${c.html.replace(/<[^>]+>/g, '')}` : ''}`).join('\n'));
          break;
        case 'figure': {
          const f = b.spec;
          if (f.title) out.push(`**${f.title}**`);
          if (f.type === 'table' && Array.isArray(f.columns) && Array.isArray(f.rows)) {
            const columns = f.columns as { key: string; label: string }[];
            out.push(table(columns.map((c) => c.label), (f.rows as Record<string, unknown>[]).map((r) => columns.map((c) => toText(r[c.key] ?? '')))));
          }
          break;
        }
        case 'row':
          walk(b.blocks, depth);
          break;
        case 'html':
        case 'timeline':
          break;
        case 'calendar':
          out.push(b.items.slice().sort((x, y) => x.date.localeCompare(y.date)).map((i) => `- ${i.date}: ${i.kind === 'other' ? '' : `${i.kind} — `}${i.label}${i.done ? ' (done)' : ''}`).join('\n'));
          break;
        case 'journal':
          out.push(b.entries.map((e) => `- **${e.date}**${e.label ? ` (${e.label})` : ''}: ${e.text}${e.detail ? ` _${e.detail}_` : ''}`).join('\n'));
          break;
      }
    }
  };
  walk(spec.blocks, 2);
  out.push(`---\nSource: ${spec.source}`);
  return out.join('\n\n');
}
