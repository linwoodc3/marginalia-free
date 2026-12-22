/**
 * Decisions behind the brag sheet and the episode page (docs/template-design,
 * episode-format.md), kept apart from layout so the suite's career_plan.py
 * gives the same answers (both read knowledge-work/scripts/career_plan_cases.json).
 *
 * Brag sheet: evidence per goal by week, which goals have gone quiet (4 weeks
 * or more with nothing), the one question a quiet goal earns, and where the
 * entries came from. Threads the person was only copied on never count as
 * accomplishment, so copied entries are left out and counted.
 *
 * Episode: claims to back. Superlatives and firsts ("never before", "the
 * only") and size words with no number ("more decision space") stay listed
 * until the person answers with a source, softens the wording or drops it.
 */

export interface CareerEntry { date: string; goal?: string; lane?: 'to_you' | 'team' | 'copied'; text?: string }
export interface CareerGoal { id: string; text?: string; done?: boolean; last_evidence?: string; target?: string }

const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
/** The Sunday on or before a date (weeks start Sunday, as the calendar does by default). */
export const sundayOf = (d: string) => iso(at(d) - new Date(at(d)).getUTCDay() * DAY);

export interface GoalWeeks { goal: string; counts: number[]; quiet_weeks: number; quiet: boolean }
export interface BragPlan {
  weeks: string[];
  goals: GoalWeeks[];
  quiet: string[];
  question?: { goal: string; text: string };
  origin: { own: number; team: number; left_out_copied: number };
}

export function planBrag(entries: CareerEntry[], goals: CareerGoal[], today: string, weeksBack = 8): BragPlan {
  const kept = entries.filter((e) => e.lane !== 'copied');
  const last = sundayOf(today);
  const weeks = Array.from({ length: weeksBack }, (_, k) => iso(at(last) - (weeksBack - 1 - k) * 7 * DAY));
  const rows: GoalWeeks[] = goals.filter((g) => !g.done).map((g) => {
    const mine = kept.filter((e) => e.goal === g.id);
    const counts = weeks.map((w) => mine.filter((e) => sundayOf(e.date) === w).length);
    const latest = [...mine.map((e) => e.date.slice(0, 10)), ...(g.last_evidence ? [g.last_evidence.slice(0, 10)] : [])].sort().pop();
    const quiet_weeks = latest ? Math.floor((at(today) - at(latest)) / (7 * DAY)) : weeksBack;
    return { goal: g.id, counts, quiet_weeks, quiet: quiet_weeks >= 4 };
  });
  const quiet = rows.filter((r) => r.quiet).map((r) => r.goal);
  // One question, for the quietest goal with no target yet: the answer sets what opportunities match against.
  const ask = rows.filter((r) => r.quiet && !goals.find((g) => g.id === r.goal)?.target).sort((a, b) => b.quiet_weeks - a.quiet_weeks || a.goal.localeCompare(b.goal))[0];
  return {
    weeks,
    goals: rows,
    quiet,
    ...(ask ? { question: { goal: ask.goal, text: `${ask.goal} has been quiet for ${ask.quiet_weeks >= weeksBack ? `${weeksBack} weeks or more` : `${ask.quiet_weeks} weeks`}. What would count as evidence by the end of the quarter?` } } : {}),
    origin: { own: kept.filter((e) => e.lane !== 'team').length, team: kept.filter((e) => e.lane === 'team').length, left_out_copied: entries.length - kept.length },
  };
}

export interface Claim { claim: string; needs: string; answer?: string }
const SUPERLATIVE = /\b(never before|for the first time|first[- ]ever|the first|the only|only one|unprecedented|best[- ]ever|record[- ]breaking)\b/i;
const VAGUE_SIZE = /\b(more|less|fewer|faster|greater|significant(?:ly)?|substantial(?:ly)?|dramatic(?:ally)?|greatly|major)\b/i;

/** Claims to back, from the story's sentences plus any already listed; answered ones are kept but not open. */
export function claimsToBack(texts: string[], listed: Claim[] = []): { open: Claim[]; answered: Claim[] } {
  const found: Claim[] = [];
  for (const sentence of texts.join(' ').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)) {
    const sup = SUPERLATIVE.exec(sentence);
    if (sup) { found.push({ claim: sentence, needs: 'a source that says so, or softer wording' }); continue; }
    if (VAGUE_SIZE.test(sentence) && !/\d/.test(sentence)) found.push({ claim: sentence, needs: 'the number, or softer wording' });
  }
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  const all = [...listed];
  for (const f of found) if (!all.some((c) => norm(f.claim).includes(norm(c.claim)) || norm(c.claim).includes(norm(f.claim)))) all.push(f);
  return { open: all.filter((c) => !c.answer?.trim()), answered: all.filter((c) => c.answer?.trim()) };
}

/**
 * A timeline built from mail, calendar, files or chat (read by whatever tool
 * has access), aligned to goals and competencies only when they are given.
 * An item counts as shown only when the person confirmed the link; anything
 * else is "to confirm". Nothing is matched on wording alone, and items that
 * match nothing are listed, not stretched to fit. Copied-only items never count.
 */
export interface TimelineItem { date: string; what: string; lane?: 'to_you' | 'team' | 'copied'; goal?: string; competencies?: string[]; confirmed?: boolean }
export interface Alignment { id: string; kind: 'goal' | 'competency'; shown: number; to_confirm: number; latest?: string }
export function alignTimeline(items: TimelineItem[], goals: { id: string }[] = [], competencies: { id: string }[] = []): { rows: Alignment[]; unmatched: number; left_out_copied: number } {
  const kept = items.filter((i) => i.lane !== 'copied');
  const goalIds = new Set(goals.map((g) => g.id));
  const compIds = new Set(competencies.map((c) => c.id));
  const row = (id: string, kind: Alignment['kind'], hits: TimelineItem[]): Alignment => {
    const latest = hits.map((h) => h.date.slice(0, 10)).sort().pop();
    return { id, kind, shown: hits.filter((h) => h.confirmed).length, to_confirm: hits.filter((h) => !h.confirmed).length, ...(latest ? { latest } : {}) };
  };
  const rows = [
    ...goals.map((g) => row(g.id, 'goal', kept.filter((i) => i.goal === g.id))),
    ...competencies.map((c) => row(c.id, 'competency', kept.filter((i) => (i.competencies ?? []).includes(c.id)))),
  ];
  const unmatched = kept.filter((i) => !(i.goal && goalIds.has(i.goal)) && !(i.competencies ?? []).some((c) => compIds.has(c))).length;
  return { rows, unmatched, left_out_copied: items.length - kept.length };
}
