/**
 * The daily page grammar (docs/template-design): what fills each slot, decided
 * once and drawn by any renderer.
 *
 *   header      page, date, who it is for, freshness, lane counts, calendar
 *   one line    the first thing to do, naming the item (never a topic)
 *   focus band  at most three items that are the person's own (To you)
 *   working     the rest of their own open items, team items at risk where
 *               their part is named, copied items raised for a named reason
 *   opportunity at most one, tied to a goal, never in the focus band
 *   folded      copied, team on track, waiting, done: a count and a reason
 *   sources     what was read; what was not checked
 *
 * Order (the priority ladder): to you and someone is blocked; to you and due
 * today or overdue; the person's one thing; to you, serves a goal, due this
 * week; then by date. At most two questions, only when the answer changes
 * the page and the record does not already say.
 *
 * Pure, no runtime: kw_render.py's daily_plan.py gives the same plan; both
 * test suites read knowledge-work/scripts/daily_plan_cases.json.
 */
import { classifyLane, type Lane, type RoutingFacts, type RoutingIdentity, type RoutingRule, type LaneResult } from '../../services/routing';

import { t } from '../../i18n/t';
export const DAILY_PAGES = ['good-morning', 'due-outs', 'end-of-day'] as const;
export type DailyPage = (typeof DAILY_PAGES)[number];

export interface DayEvent { at: string; what: string; by?: string }
export interface DayItem {
  id: string;
  /** In the person's words, verb first. */
  title: string;
  lane?: Lane;
  lane_reason?: string;
  /** Facts to classify from when no lane is given. */
  routing?: RoutingFacts;
  /** Where it came from: a label and a link that opens the original. */
  source?: { label: string; href?: string };
  due?: string;
  done?: boolean;
  done_on?: string;
  /** Who is blocked until the person acts. */
  blocking?: string;
  goal?: string;
  /** Owed to the person: they are waiting on someone. */
  waiting_on?: string;
  since?: string;
  /** Team items: at risk, and the person's part. */
  status?: 'on_track' | 'at_risk' | 'blocked';
  part?: string;
  /** An opportunity: time it would take and evidence it would create. */
  opportunity?: { time: string; evidence: string };
  history?: DayEvent[];
  /** One main action, named for what it opens. */
  action?: { label: string; href?: string };
  /** Ledger link, so Done, Move date and Hand off reach the record. */
  record?: string;
  seen?: string;
  /** Promoted copied items carry why. */
  raise?: LaneResult['raise'];
}

export interface DayQuestion { kind: 'one_thing' | 'is_this_yours' | 'still_yours' | 'unasked_work' | 'copied_drift'; text: string; item?: string; options?: { label: string; effect?: string }[]; match?: { kind: string; value: string } }

export interface DailyData {
  page: DailyPage;
  today: string;
  items: DayItem[];
  person?: RoutingIdentity & { name?: string };
  rules?: RoutingRule[];
  /** The id the person marked as today's one thing. */
  one_thing?: string;
  /** Yesterday's End of day "tomorrow starts with": today's first line. */
  first_line?: string;
  /** End of day: what tomorrow starts with. */
  tomorrow?: string;
  /** Times the person has said "not this time" to these opportunity ids. */
  declined?: string[];
}

export interface PlannedItem extends DayItem { lane: Lane; lane_reason: string; moved: number; why_first?: string }
export interface DailyPlan {
  lead: string;
  counts: Record<Lane, number>;
  focus: PlannedItem[];
  working: PlannedItem[];
  opportunity?: PlannedItem;
  questions: DayQuestion[];
  folds: { key: 'copied' | 'team' | 'waiting' | 'done'; count: number; reason: string; items: PlannedItem[] }[];
  done_today: PlannedItem[];
}

const DAY = 864e5;
const days = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / DAY);
const moves = (i: DayItem) => (i.history ?? []).filter((e) => /^moved\b/i.test(e.what)).length;

/** Lane for an item: given, or classified from routing facts, or "to_you" for the person's own notes. */
function laneOf(i: DayItem, d: DailyData): { lane: Lane; reason: string; raise?: LaneResult['raise']; question?: LaneResult['question'] } {
  if (i.lane) return { lane: i.lane, reason: i.lane_reason ?? (i.lane === 'to_you' ? 'yours' : i.lane === 'team' ? 'your team' : 'copied'), raise: i.raise };
  if (i.routing && d.person) { const r = classifyLane(i.routing, d.person, d.rules ?? []); return { lane: r.lane, reason: r.reason, raise: r.raise, question: r.question }; }
  return { lane: 'to_you', reason: i.lane_reason ?? 'source not recorded' };
}

/** The rank on the priority ladder; lower comes first. */
function rung(i: PlannedItem, d: DailyData): number {
  if (i.lane !== 'to_you') return 9;
  if (i.blocking) return 1;
  if (i.due && i.due.slice(0, 10) <= d.today) return 2;
  if (d.one_thing && i.id === d.one_thing) return 3;
  if (i.goal && i.due && days(d.today, i.due) <= 7) return 4;
  return 5;
}

export function planDaily(d: DailyData): DailyPlan {
  const questions: DayQuestion[] = [];
  const all: PlannedItem[] = d.items.map((i) => {
    const l = laneOf(i, d);
    if (l.question && questions.length < 2) questions.push({ kind: 'is_this_yours', text: l.question.text, item: i.id, options: l.question.options, match: l.question.match });
    return { ...i, lane: l.lane, lane_reason: l.reason, raise: l.raise ?? i.raise, moved: moves(i) };
  });
  const counts: Record<Lane, number> = { to_you: 0, team: 0, copied: 0 };
  for (const i of all) if (!i.done) counts[i.lane] += 1;

  const open = all.filter((i) => !i.done);
  const done = all.filter((i) => i.done);
  const doneToday = done.filter((i) => !i.done_on || i.done_on.slice(0, 10) === d.today);
  const waiting = open.filter((i) => i.waiting_on);
  const mine = open.filter((i) => i.lane === 'to_you' && !i.waiting_on && !i.opportunity);
  const byLadder = (a: PlannedItem, b: PlannedItem) => rung(a, d) - rung(b, d) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || Number(!!b.blocking) - Number(!!a.blocking) || Number(!!b.goal) - Number(!!a.goal) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
  mine.sort(byLadder);
  // The focus band: the person's own, urgent or chosen; at most three. Due outs keep everything in the list instead.
  const urgent = mine.filter((i) => rung(i, d) <= 4);
  const focus = d.page === 'due-outs' ? [] : urgent.slice(0, 3);
  for (const i of focus) i.why_first = i.blocking ? `${i.blocking} is blocked on you` : i.due && i.due.slice(0, 10) < d.today ? `overdue ${days(i.due, d.today)} day${days(i.due, d.today) === 1 ? '' : 's'}` : i.due && i.due.slice(0, 10) === d.today ? 'due today' : d.one_thing === i.id ? 'your one thing' : i.goal ? `serves ${i.goal} this week` : '';
  const teamAtRisk = open.filter((i) => i.lane === 'team' && !i.waiting_on && i.status && i.status !== 'on_track' && i.part);
  const raised = open.filter((i) => i.lane === 'copied' && (i.raise === 'dependency' || i.raise === 'open_item'));
  const working = [...mine.filter((i) => !focus.includes(i)), ...teamAtRisk, ...raised];
  const declined = new Set(d.declined ?? []);
  const opportunity = d.page === 'good-morning' ? open.find((i) => i.opportunity && i.goal && !declined.has(i.id)) : undefined;

  const shown = new Set([...[...focus, ...working, ...(opportunity ? [opportunity] : []), ...waiting].map((i) => i.id), ...questions.map((q) => q.item ?? '')]);
  const copied = open.filter((i) => i.lane === 'copied' && !shown.has(i.id));
  const teamRest = open.filter((i) => i.lane === 'team' && !shown.has(i.id));
  const folds: DailyPlan['folds'] = [];
  const raisedCount = raised.length + questions.filter((q) => q.kind === 'is_this_yours').length;
  if (copied.length) folds.push({ key: 'copied', count: copied.length, reason: raisedCount ? `nothing asked of you; ${raisedCount} moved up above` : 'nothing asked of you', items: copied });
  if (teamRest.length) folds.push({ key: 'team', count: teamRest.length, reason: 'on track or owned by others', items: teamRest });
  if (waiting.length) {
    const oldest = Math.max(...waiting.map((i) => (i.since ? days(i.since, d.today) : 0)));
    folds.push({ key: 'waiting', count: waiting.length, reason: oldest > 0 ? `oldest ${oldest} day${oldest === 1 ? '' : 's'}` : 'owed to you', items: waiting });
  }
  if (done.length && d.page !== 'end-of-day') folds.push({ key: 'done', count: done.length, reason: d.page === 'good-morning' ? 'from yesterday' : 'closed', items: done });

  // Questions: only when the answer changes the page, and never what the record already says.
  if (d.page === 'good-morning' && !d.one_thing && focus.length > 1 && questions.length < 2) questions.push({ kind: 'one_thing', text: t('Which one of these makes today a good day? Mark it.') });
  const stalled = mine.find((i) => i.moved >= 2);
  if (d.page === 'due-outs' && stalled && questions.length < 2) questions.push({ kind: 'still_yours', item: stalled.id, text: t("\"{0}\" has moved {1}. Is it still yours, and still worth doing?", stalled.title, stalled.moved === 2 ? 'twice' : t("{0} times", stalled.moved)), options: [{ label: t('Yes: keep it') }, { label: t('Hand it off') }, { label: t('Drop it: draft a note to whoever asked') }] });
  if (d.page === 'end-of-day' && questions.length < 2) questions.push({ kind: 'unasked_work', text: t('What did you do today that nobody asked for?') });

  const first = focus[0] ?? mine[0];
  const lateN = mine.filter((i) => i.due && i.due.slice(0, 10) < d.today).length;
  const todayN = mine.filter((i) => i.due && i.due.slice(0, 10) === d.today).length;
  let lead: string;
  if (d.page === 'good-morning') {
    lead = d.first_line ? t("Start with {0}{1}", d.first_line, /[.!?]$/.test(d.first_line) ? '' : '.')
      : first ? t("First: {0}{1}{2}", first.title, /[.!?]$/.test(first.title) ? '' : '.', first.why_first ? ` ${first.why_first.charAt(0).toUpperCase()}${first.why_first.slice(1)}.` : '')
      : t('Nothing needs you this morning.');
  } else if (d.page === 'due-outs') {
    lead = !lateN && !todayN ? (first ? t("Nothing is due today or overdue. Next: {0}{1}.", first.title, first.due ? ` (${first.due.slice(5).replace('-', '/')})` : '') : t('Nothing is on your list.'))
      : `${todayN} due today, ${lateN ? `${lateN} overdue` : 'nothing overdue'}. First: ${first.title}${first.blocking ? `; ${first.blocking} is blocked on you` : ''}.`;
  } else {
    const n = doneToday.length;
    lead = `${n ? `${n} done today` : t('Nothing marked done today')}.${d.tomorrow ? t(" Tomorrow starts with {0}{1}{2}", d.tomorrow.charAt(0).toLowerCase(), d.tomorrow.slice(1), /[.!?]$/.test(d.tomorrow) ? '' : '.') : ''}`;
  }
  return { lead, counts, focus, working, ...(opportunity ? { opportunity } : {}), questions: questions.slice(0, 2), folds, done_today: doneToday };
}
