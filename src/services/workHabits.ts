import { artifactTypeLabel, artifactTypes, TASK_LABELS, type TaskLabel } from '../agent/viz/artifacts';

import { t as i18nT } from '../i18n/t';
/**
 * "Learn from how I work" (plan section 13): weekly counts of habits, kept
 * on this computer, used to offer small changes with their reason.
 *
 * What is kept: counts of labels from fixed lists only (artifact type,
 * what the reader did with a preview, export format, kind of revision,
 * task label, suite skill name). Never prompt text, file names, dates of
 * individual sessions, or anything that rates the person.
 *
 * How it learns: recent weeks count more (half-life about 4 weeks), and a
 * shift between the last 3 weeks and the weeks before can bring back a
 * declined offer or offer to undo an accepted one. Every change is an
 * offer with its basis; at most one offer a week; "Stop suggesting this"
 * is permanent.
 */

export const REVISION_KINDS = ['sort', 'filter', 'shorter', 'longer', 'chart_to_table', 'table_to_chart', 'tone', 'add_data', 'explain_more', 'explain_less', 'other'] as const;
export type RevisionKind = (typeof REVISION_KINDS)[number];
export const EXPORT_FORMATS = ['docx', 'html', 'md'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export type HabitEvent =
  | { kind: 'shown'; type: string; mode: 'auto' | 'offer' }
  | { kind: 'opened'; type: string }
  | { kind: 'ignored'; type: string }
  | { kind: 'closed_fast'; type: string }
  | { kind: 'kept'; type: string }
  | { kind: 'exported'; type: string; format: ExportFormat }
  | { kind: 'revised'; type: string; change: RevisionKind }
  | { kind: 'task'; task: TaskLabel }
  | { kind: 'skill'; skill: string };

export interface HabitsState {
  v: 1;
  /** On by default; the user can turn it off (which also clears what was learned). */
  enabled: boolean;
  /** The one-time "Marginalia learns how you like to work" screen has been shown. */
  introShown: boolean;
  /** Week start (Monday, YYYY-MM-DD) → label → count. At most 26 weeks are kept. */
  weeks: Record<string, Record<string, number>>;
  accepted: Record<string, { week: string; share: number }>;
  declined: Record<string, { week: string; share: number; forever?: boolean }>;
  snoozed: Record<string, string>;
  lastOfferWeek?: string;
  /** Preferences the user wrote in their own words ("keep explanations short"). */
  notes: string[];
}

export function emptyHabits(): HabitsState {
  return { v: 1, enabled: true, introShown: false, weeks: {}, accepted: {}, declined: {}, snoozed: {}, notes: [] };
}

/** Reads a stored value defensively: anything malformed starts fresh rather than breaking the plugin. */
export function normalizeHabits(raw: unknown): HabitsState {
  const base = emptyHabits();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<HabitsState>;
  return {
    v: 1,
    enabled: r.enabled !== false,
    introShown: r.introShown === true,
    weeks: r.weeks && typeof r.weeks === 'object' ? r.weeks : {},
    accepted: r.accepted && typeof r.accepted === 'object' ? r.accepted : {},
    declined: r.declined && typeof r.declined === 'object' ? r.declined : {},
    snoozed: r.snoozed && typeof r.snoozed === 'object' ? r.snoozed : {},
    lastOfferWeek: typeof r.lastOfferWeek === 'string' ? r.lastOfferWeek : undefined,
    notes: Array.isArray(r.notes) ? r.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 50) : [],
  };
}

// ---------------------------------------------------------------------------
// Weeks
// ---------------------------------------------------------------------------

const DAY = 86_400_000;
const KEEP_WEEKS = 26;

export function weekStart(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * DAY).toISOString().slice(0, 10);
}

function weeksBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (7 * DAY));
}

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------

/** Only known types are kept by name; anything the agent invented is "other". */
export function normalizeType(type: string): string {
  return artifactTypes().includes(type) ? type : 'other';
}

export function eventKey(event: HabitEvent): string | null {
  switch (event.kind) {
    case 'shown': return `shown:${normalizeType(event.type)}:${event.mode}`;
    case 'opened': return `opened:${normalizeType(event.type)}`;
    case 'ignored': return `ignored:${normalizeType(event.type)}`;
    case 'closed_fast': return `closed_fast:${normalizeType(event.type)}`;
    case 'kept': return `kept:${normalizeType(event.type)}`;
    case 'exported': return EXPORT_FORMATS.includes(event.format) ? `exported:${normalizeType(event.type)}:${event.format}` : null;
    case 'revised': return `revised:${normalizeType(event.type)}:${REVISION_KINDS.includes(event.change) ? event.change : 'other'}`;
    case 'task': return (TASK_LABELS as readonly string[]).includes(event.task) ? `task:${event.task}` : null;
    // Skill names are configuration names; only the suite's own skills are counted by name.
    case 'skill': return SUITE_SKILLS.has(event.skill) ? `skill:${event.skill}` : null;
  }
}

export function recordHabit(state: HabitsState, event: HabitEvent, now = new Date()): void {
  if (!state.enabled) return;
  const key = eventKey(event);
  if (!key) return;
  const week = weekStart(now);
  const counts = (state.weeks[week] ??= {});
  counts[key] = (counts[key] ?? 0) + 1;
  const keep = Object.keys(state.weeks).sort().slice(-KEEP_WEEKS);
  for (const w of Object.keys(state.weeks)) if (!keep.includes(w)) delete state.weeks[w];
}

// ---------------------------------------------------------------------------
// Reading habits: decayed totals, windows, shifts
// ---------------------------------------------------------------------------

type Match = (key: string) => boolean;
const prefix = (p: string): Match => (key) => key.startsWith(p);

/** Recent weeks count more: each week's weight halves about every 4 weeks. */
export function decayed(state: HabitsState, match: Match, now = new Date(), halfLife = 4): number {
  const current = weekStart(now);
  let total = 0;
  for (const [week, counts] of Object.entries(state.weeks)) {
    const age = Math.max(0, weeksBetween(week, current));
    const w = 0.5 ** (age / halfLife);
    for (const [k, n] of Object.entries(counts)) if (match(k)) total += n * w;
  }
  return total;
}

/** Raw count over weeks aged [from, to] (0 = this week). */
export function windowCount(state: HabitsState, match: Match, now: Date, from: number, to: number): number {
  const current = weekStart(now);
  let total = 0;
  for (const [week, counts] of Object.entries(state.weeks)) {
    const age = weeksBetween(week, current);
    if (age < from || age > to) continue;
    for (const [k, n] of Object.entries(counts)) if (match(k)) total += n;
  }
  return total;
}

function weeksWith(state: HabitsState, match: Match, now: Date, lastN: number): number {
  const current = weekStart(now);
  return Object.entries(state.weeks).filter(([week, counts]) => {
    const age = weeksBetween(week, current);
    return age >= 0 && age < lastN && Object.entries(counts).some(([k, n]) => n > 0 && match(k));
  }).length;
}

/** Weeks of history (oldest recorded week to now). */
export function historyWeeks(state: HabitsState, now = new Date()): number {
  const weeks = Object.keys(state.weeks).sort();
  return weeks.length ? weeksBetween(weeks[0], weekStart(now)) + 1 : 0;
}

interface Metric {
  num: Match;
  den: Match;
}

export interface Shift {
  recent: number;
  before: number;
  recentDen: number;
}

/**
 * Compares the share in the last 3 weeks with up to 12 weeks before (at
 * least 3). A shift needs a change of at least 0.30, at least 5 recent
 * occurrences, and activity in 2 of the last 3 weeks, so one busy week
 * doesn't count. Returns null when there isn't enough history to tell.
 */
export function detectShift(state: HabitsState, metric: Metric, now = new Date()): Shift | null {
  if (historyWeeks(state, now) < 6) return null;
  const recentDen = windowCount(state, metric.den, now, 0, 2);
  const beforeDen = windowCount(state, metric.den, now, 3, 14);
  if (recentDen < 5 || beforeDen < 3) return null;
  if (weeksWith(state, metric.den, now, 3) < 2) return null;
  const recent = windowCount(state, metric.num, now, 0, 2) / recentDen;
  const before = windowCount(state, metric.num, now, 3, 14) / beforeDen;
  return Math.abs(recent - before) >= 0.3 ? { recent, before, recentDen } : null;
}

function currentShare(state: HabitsState, metric: Metric, now: Date): { share: number; den: number; rawDen: number } {
  const den = decayed(state, metric.den, now);
  return { share: den ? decayed(state, metric.num, now) / den : 0, den, rawDen: windowCount(state, metric.den, now, 0, 11) };
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

/** Suite skills a task label can point to (installed or not; offers check installation). */
export const TASK_SKILLS: Partial<Record<TaskLabel, { skill: string; name: string; phrase: string }>> = {
  summarize_sources: { skill: 'research-evidence:summarize-corpus', name: 'Summarize corpus', phrase: 'summarize a set of sources' },
  review_or_check: { skill: 'analytic-rigor:conformance-test', name: 'Conformance test', phrase: 'check work against a standard' },
  compare_sources: { skill: 'analytic-rigor:cross-source-consistency', name: 'Cross-source consistency', phrase: 'compare what sources say' },
  decide: { skill: 'productivity:decision-brief', name: 'Decision brief', phrase: 'prepare a decision' },
  plan: { skill: 'knowledge-work:frame-work', name: 'Frame work', phrase: 'plan a piece of work' },
  track_actions: { skill: 'productivity:manage-obligations', name: 'Manage obligations', phrase: 'track who owes what' },
  prepare_meeting: { skill: 'productivity:prepare-meeting', name: 'Prepare meeting', phrase: 'prepare for a meeting' },
  translate: { skill: 'translation:translate-for-understanding', name: 'Translate for understanding', phrase: 'translate a text' },
  coordinate_reviews: { skill: 'review-coordination:review-intake', name: 'Review intake', phrase: 'coordinate reviewer comments' },
  draft: { skill: 'writing-deliverables:draft-deliverable', name: 'Draft deliverable', phrase: 'draft a document' },
};
const SUITE_SKILLS = new Set(Object.values(TASK_SKILLS).map((s) => s.skill));

export interface Offer {
  id: string;
  /** The question, one line. */
  text: string;
  /** "Why am I seeing this?": the basis, as a habit, never a count or a date. */
  why: string;
  /** How the accepted preference reads on the How I work page. */
  preference: string;
  /** Instruction for the agent while the preference is on, if any. */
  guidance?: string;
}

interface Rule {
  id: string;
  metric: Metric;
  threshold: number;
  minCount: number;
  offer: Omit<Offer, 'id'>;
  /** Extra condition (e.g. the skill is installed). */
  eligible?: (ctx: OfferContext) => boolean;
}

export interface OfferContext {
  installedSkills: Set<string>;
  /** Offers are shown beside a reply they relate to; others wait for a reply that does. */
  relevant?: (offerId: string) => boolean;
}

function rules(): Rule[] {
  const out: Rule[] = [];
  for (const type of artifactTypes()) {
    const label = artifactTypeLabel(type).toLowerCase();
    const shown = prefix(`shown:${type}:`);
    out.push({
      id: `word:${type}`,
      metric: { num: prefix(`exported:${type}:docx`), den: shown },
      threshold: 0.6,
      minCount: 5,
      offer: {
        text: i18nT("Save a Word copy whenever you keep a {0}?", label),
        why: i18nT("You usually turn {0}s into Word files.", label),
        preference: i18nT("Keep {0}s as Word files too.", label),
      },
    });
    out.push({
      id: `offer_only:${type}`,
      metric: { num: prefix(`closed_fast:${type}`), den: prefix(`shown:${type}:auto`) },
      threshold: 0.6,
      minCount: 5,
      offer: {
        text: i18nT("Show {0} previews only when you ask for them?", label),
        why: i18nT(`You usually close these previews right away.`),
        preference: i18nT("Show {0} previews only when asked.", label),
      },
    });
    out.push({
      id: `short:${type}`,
      metric: { num: prefix(`revised:${type}:shorter`), den: shown },
      threshold: 0.5,
      minCount: 5,
      offer: {
        text: i18nT("Start {0}s short, with details folded away?", label),
        why: i18nT(`You often ask for these to be shorter.`),
        preference: `${capitalize(label)}s start short.`,
        guidance: i18nT("Keep {0} previews short: the lead line, key numbers and only the items that need the reader; fold the rest into details.", label),
      },
    });
  }
  const anyTask = prefix('task:');
  out.push({
    id: 'explain:more',
    metric: { num: (k) => k.endsWith(':explain_more'), den: anyTask },
    threshold: 0.25,
    minCount: 8,
    offer: {
      text: i18nT('Want more explanation by default?'),
      why: i18nT('You often ask what something means.'),
      preference: i18nT('Explain terms and reasoning by default.'),
      guidance: i18nT('This user prefers more explanation: define terms on first use and say briefly why each finding matters.'),
    },
  });
  out.push({
    id: 'explain:less',
    metric: { num: (k) => k.endsWith(':explain_less'), den: anyTask },
    threshold: 0.25,
    minCount: 8,
    offer: {
      text: i18nT('Want shorter explanations?'),
      why: i18nT('You often ask for less explanation.'),
      preference: i18nT('Keep explanations short.'),
      guidance: i18nT('This user prefers short explanations: give the finding and its basis, without restating fundamentals.'),
    },
  });
  for (const [task, s] of Object.entries(TASK_SKILLS) as [TaskLabel, { skill: string; name: string; phrase: string }][]) {
    out.push({
      id: `skill:${s.skill}`,
      metric: { num: prefix(`task:${task}`), den: () => true },
      threshold: 0,
      minCount: 5,
      eligible: (ctx) => ctx.installedSkills.has(s.skill),
      offer: {
        text: i18nT("Use the {0} skill when you {1}?", s.name, s.phrase),
        why: i18nT("You often {0}, and this skill does it step by step.", s.phrase),
        preference: i18nT("Use {0} to {1}.", s.name, s.phrase),
        guidance: i18nT("When the user asks to {0}, use the {1} skill.", s.phrase, s.skill),
      },
    });
  }
  return out;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** For skill rules: the task is frequent and the matching skill hasn't been used. */
function skillRuleMet(state: HabitsState, rule: Rule, now: Date): { met: boolean; share: number } {
  const taskCount = windowCount(state, rule.metric.num, now, 0, 11);
  const skill = rule.id.slice('skill:'.length);
  const used = windowCount(state, prefix(`skill:${skill}`), now, 0, 11);
  return { met: taskCount >= rule.minCount && used === 0, share: taskCount };
}

/**
 * The one offer to show now, or null. At most one a week; never one the
 * user stopped; a declined offer returns only after their use shifted
 * since declining; an accepted one is offered for undoing only when use
 * shifts away from it.
 */
export function pendingOffer(state: HabitsState, ctx: OfferContext, now = new Date()): Offer | null {
  if (!state.enabled) return null;
  const week = weekStart(now);
  if (state.lastOfferWeek === week) return null;
  for (const rule of rules()) {
    if (rule.eligible && !rule.eligible(ctx)) continue;
    if (ctx.relevant && !ctx.relevant(rule.id) && !(state.accepted[rule.id] && ctx.relevant(`undo:${rule.id}`))) continue;
    if (state.snoozed[rule.id] && state.snoozed[rule.id] > week) continue;
    const isSkill = rule.id.startsWith('skill:');
    const accepted = state.accepted[rule.id];
    if (accepted) {
      if (isSkill) continue;
      const shift = detectShift(state, rule.metric, now);
      if (shift && shift.recent < rule.threshold && shift.recent <= accepted.share - 0.3 && weeksBetween(accepted.week, week) >= 3) {
        return { id: `undo:${rule.id}`, text: i18nT("Stop doing this: {0}", rule.offer.preference), why: i18nT('Lately you have been working differently.'), preference: '' };
      }
      continue;
    }
    const declined = state.declined[rule.id];
    if (declined?.forever) continue;
    if (isSkill) {
      const { met, share } = skillRuleMet(state, rule, now);
      if (!met) continue;
      if (declined && (weeksBetween(declined.week, week) < 4 || share < declined.share * 2)) continue;
      return { id: rule.id, ...rule.offer };
    }
    const { share, rawDen } = currentShare(state, rule.metric, now);
    if (rawDen < rule.minCount || share < rule.threshold) continue;
    if (declined) {
      const shift = detectShift(state, rule.metric, now);
      if (!shift || weeksBetween(declined.week, week) < 3 || shift.recent < declined.share + 0.3) continue;
    }
    return { id: rule.id, ...rule.offer };
  }
  return null;
}

function ruleFor(id: string): Rule | undefined {
  return rules().find((r) => r.id === id);
}

export type OfferAnswer = 'yes' | 'not_now' | 'stop';

export function answerOffer(state: HabitsState, offerId: string, answer: OfferAnswer, now = new Date()): void {
  const week = weekStart(now);
  state.lastOfferWeek = week;
  if (offerId.startsWith('undo:')) {
    const id = offerId.slice(5);
    if (answer === 'yes') delete state.accepted[id];
    else if (answer === 'stop' && state.accepted[id]) state.accepted[id] = { ...state.accepted[id], share: -1 };
    return;
  }
  const rule = ruleFor(offerId);
  const share = rule ? (offerId.startsWith('skill:') ? skillRuleMet(state, rule, now).share : currentShare(state, rule.metric, now).share) : 0;
  if (answer === 'yes') {
    state.accepted[offerId] = { week, share };
    delete state.declined[offerId];
  } else if (answer === 'stop') {
    state.declined[offerId] = { week, share, forever: true };
  } else {
    state.declined[offerId] = { week, share };
    state.snoozed[offerId] = new Date(Date.parse(`${week}T00:00:00Z`) + 14 * DAY).toISOString().slice(0, 10);
  }
}

/** Accepted preferences and the user's own notes, as plain lines for the How I work page. */
export function preferences(state: HabitsState): { id: string; text: string; own: boolean }[] {
  const learned = Object.keys(state.accepted)
    .filter((id) => state.accepted[id].share !== -1)
    .map((id) => ({ id, text: ruleFor(id)?.offer.preference ?? '', own: false }))
    .filter((p) => p.text);
  return [...learned, ...state.notes.map((n, i) => ({ id: `note:${i}`, text: n, own: true }))];
}

/** "Not right" and "Forget this": remove one item and leave the rest. "Not right" also stops the offer coming back. */
export function forgetPreference(state: HabitsState, id: string, notRight: boolean, now = new Date()): void {
  if (id.startsWith('note:')) {
    const i = Number(id.slice(5));
    if (Number.isInteger(i)) state.notes.splice(i, 1);
    return;
  }
  delete state.accepted[id];
  if (notRight) state.declined[id] = { week: weekStart(now), share: 0, forever: true };
}

/** Is a behavior preference on? (e.g. `offer_only:actions`) */
export function prefers(state: HabitsState, id: string): boolean {
  return state.enabled && Boolean(state.accepted[id]) && state.accepted[id].share !== -1;
}

/** What the agent is told every session: accepted preferences and the user's own notes. Nothing else. */
export function preferenceGuidance(state: HabitsState): string {
  if (!state.enabled) return '';
  const lines = Object.keys(state.accepted)
    .filter((id) => state.accepted[id].share !== -1)
    .map((id) => ruleFor(id)?.offer.guidance).filter(Boolean) as string[];
  for (const note of state.notes) lines.push(`The user said: "${note}"`);
  return lines.length ? `- How this user likes to work (they chose these; follow them unless this request says otherwise): ${lines.join(' ')}` : '';
}

/**
 * Plain, neutral sentences about recent habits for the How I work page:
 * no counts, dates or judgments. Empty when there isn't enough use.
 */
export function describeHabits(state: HabitsState, now = new Date()): string[] {
  const out: string[] = [];
  const tasks = TASK_LABELS.filter((t) => t !== 'other').map((t) => ({ t, n: decayed(state, prefix(`task:${t}`), now) })).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 3);
  if (tasks.length) out.push(i18nT("Lately you mostly {0}.", tasks.map((x) => TASK_PHRASES[x.t]).join(', ')));
  for (const type of artifactTypes()) {
    const shown = decayed(state, prefix(`shown:${type}:`), now);
    if (shown < 3) continue;
    const word = decayed(state, prefix(`exported:${type}:docx`), now) / shown;
    if (word >= 0.6) out.push(i18nT("Word is your usual format for {0}s.", artifactTypeLabel(type).toLowerCase()));
  }
  return out;
}

const TASK_PHRASES: Record<TaskLabel, string> = {
  summarize_sources: 'summarize sources', draft: 'draft documents', review_or_check: 'check work', compare_sources: 'compare sources',
  decide: 'prepare decisions', plan: 'plan work', track_actions: 'track actions', prepare_meeting: 'prepare meetings',
  analyze_data: 'work with data', translate: 'translate', coordinate_reviews: 'coordinate reviews', manage_team: 'manage your team', other: 'do other things',
};

/**
 * The summary `marginalia_work_habits` gives the model when the user asks
 * how Marginalia could help more. Computed in code (shares, shifts); only
 * fixed-list labels. The model interprets it; it never counts.
 */
export function habitsSummary(state: HabitsState, ctx: OfferContext, now = new Date()): Record<string, unknown> {
  const weeks = historyWeeks(state, now);
  const tasks = Object.fromEntries(TASK_LABELS.map((t): [string, number] => [t, round(decayed(state, prefix(`task:${t}`), now))]).filter(([, n]) => n > 0));
  const previews = Object.fromEntries(artifactTypes().map((type): [string, unknown] => {
    const shown = decayed(state, prefix(`shown:${type}:`), now);
    if (!shown) return [type, null];
    const share = (p: string) => round(decayed(state, prefix(p), now) / shown);
    return [type, { shown: round(shown), opened: share(`opened:${type}`), kept: share(`kept:${type}`), word: share(`exported:${type}:docx`), shorter_asked: share(`revised:${type}:shorter`), closed_fast: share(`closed_fast:${type}`) }];
  }).filter(([, v]) => v));
  const shifts = rules()
    .filter((r) => !r.id.startsWith('skill:'))
    .map((r) => ({ id: r.id, shift: detectShift(state, r.metric, now) }))
    .filter((x) => x.shift)
    .map((x) => ({ habit: x.id, recent_share: round(x.shift!.recent), earlier_share: round(x.shift!.before) }));
  const unusedSkills = Object.entries(TASK_SKILLS)
    .filter(([task, s]) => ctx.installedSkills.has(s.skill) && decayed(state, prefix(`task:${task}`), now) >= 3 && windowCount(state, prefix(`skill:${s.skill}`), now, 0, 11) === 0)
    .map(([task, s]) => ({ task, skill: s.skill }));
  return {
    weeks_of_use: weeks,
    note: weeks < 3 ? i18nT('Not enough use yet to say much; say so rather than guessing.') : i18nT('Weighted toward recent weeks (half-life about 4 weeks). Shares are fractions of previews shown.'),
    tasks,
    previews,
    shifts,
    installed_skills_not_used_for_matching_tasks: unusedSkills,
    accepted_preferences: preferences(state).map((p) => p.text),
  };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Plain counts for "Show the numbers" on the How I work page. */
export function rawTotals(state: HabitsState): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const counts of Object.values(state.weeks)) for (const [k, n] of Object.entries(counts)) totals[k] = (totals[k] ?? 0) + n;
  return totals;
}

const REVISION_PHRASES: Record<RevisionKind, string> = {
  sort: 'resorted', filter: 'filtered', shorter: 'made shorter', longer: 'made longer', chart_to_table: 'switched to a table', table_to_chart: 'switched to a chart',
  tone: 'tone changed', add_data: 'data added', explain_more: 'more explanation asked', explain_less: 'less explanation asked', other: 'changed another way',
};

/** A counted label in plain words, for "Show the numbers". */
export function habitLabel(key: string): string {
  const [kind, a, b] = key.split(':');
  const type = a === 'other' ? i18nT('Other previews') : `${artifactTypeLabel(a ?? '')} previews`;
  switch (kind) {
    case 'shown': return `${type} shown${b === 'offer' ? i18nT(' (offered, not opened automatically)') : ''}`;
    case 'opened': return `${type} opened from the chat`;
    case 'ignored': return `${type} offered but not opened`;
    case 'closed_fast': return `${type} closed right away`;
    case 'kept': return `${type} kept`;
    case 'exported': return `${type} saved as ${b === 'docx' ? i18nT('Word') : (b ?? '').toUpperCase()}`;
    case 'revised': return `${type} ${REVISION_PHRASES[b as RevisionKind] ?? 'changed'}`;
    case 'task': return i18nT("Requests to {0}", TASK_PHRASES[a as TaskLabel] ?? 'do other things');
    case 'skill': return i18nT("Used the {0} skill", key.slice(6));
    default: return key;
  }
}
