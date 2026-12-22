/**
 * The person's own long-term career record (brag-sheet): what they
 * delivered, led, enabled, were praised for or got feedback on; training;
 * their goals (optional) and job jar; weekly hours as workload context; and
 * a draft share for their manager. Format and rules:
 * productivity/references/brag-sheet-format.md in the knowledge-work suite.
 *
 * Everything is grouped by fiscal year, never cut to one. Hours are
 * activity, not accomplishment: they never become an entry, a score or a
 * comparison with anyone else.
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
  registerArtifactBuilder,
  str,
  todayIso,
  type Builder,
} from './artifacts';
import { doButton, esc, safeHref, shortDate, type ActionItem, type Block, type RowItem } from './viz';
import { alignTimeline, planBrag, type TimelineItem } from './careerPlan';
import './episodeArtifact';
import { DEFAULT_TEAM_CONFIG, fiscalYearOf } from '../../services/teamJournal';

import { t as i18nT } from '../../i18n/t';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ['Delivered', 'Led', 'Enabled', 'Praise', 'Feedback', 'Training', 'Learned', 'Milestone'];

function date(value: unknown, field: string): string {
  const d = str(value, field);
  if (!DATE.test(d)) throw new ArtifactError(field, 'use YYYY-MM-DD.');
  return d;
}

function optDate(value: unknown, field: string): string | undefined {
  return value === undefined || value === null || value === '' ? undefined : date(value, field);
}

function weeksBetween(from: string, to: string): number {
  return Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (7 * 86_400_000));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

const DAY_MS = 86_400_000;
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const toDay = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const fromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

interface DayRow { date: string; hours: number | null; leave: number; leaveType?: string; category?: string; note?: string }

/**
 * One pay period, day by day: worked and leave hours per day, the total
 * against the period's target, and (for the period that holds today) what is
 * left to plan: hours still to reach the target and the pace per remaining
 * workday. Days not yet reported are gaps, not zero.
 */
function payPeriodSection(heading: string, start: number, length: number, target: number, rows: Map<string, DayRow>, today: string, current: boolean): { block: Block; plan?: string; total: number } {
  const days = Array.from({ length }, (_, i) => fromDay(start + i));
  const end = days[days.length - 1];
  const workdays = days.filter((d) => weekdayOf(d) !== 0 && weekdayOf(d) !== 6);
  const perDay = workdays.length ? target / workdays.length : 0;
  const recorded = days.map((d) => rows.get(d));
  const worked = recorded.reduce((n, r) => n + (r?.hours ?? 0), 0);
  const leave = recorded.reduce((n, r) => n + (r?.leave ?? 0), 0);
  const total = worked + leave;
  const missing = days.filter((d) => d < today && workdays.includes(d) && !rows.has(d));
  // Weeks as rows, days as columns, like a timesheet.
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const cell = (d: string) => {
    const r = rows.get(d);
    if (!r) return d >= today ? '·' : workdays.includes(d) ? 'missing' : '–';
    const parts = [r.hours ? oneDecimal(r.hours) : '', r.leave ? `${oneDecimal(r.leave)} ${r.leaveType ?? 'leave'}` : ''].filter(Boolean);
    return parts.join(' + ') || '0';
  };
  const matrix: Block = {
    kind: 'matrix',
    columns: [...weeks[0].map((d) => WEEKDAY[weekdayOf(d)]), i18nT('Total')],
    rows: weeks.map((w, i) => ({
      label: i18nT("Week {0} ({1})", i + 1, shortDate(w[0], today)),
      cells: [...w.map(cell), oneDecimal(w.reduce((n, d) => n + (rows.get(d)?.hours ?? 0) + (rows.get(d)?.leave ?? 0), 0))],
      focus: w.some((d) => missing.includes(d)),
    })),
  };
  const chart: Block = {
    kind: 'figure',
    wide: true,
    spec: {
      type: 'column',
      gaps: true,
      title: `${heading}: ${oneDecimal(total)} of ${oneDecimal(target)} hours`,
      subtitle: i18nT("Hours each day, {0} to {1}{2}", shortDate(days[0], today), shortDate(end, today), leave ? i18nT(" (leave shown lighter)") : ''),
      source: i18nT('Timesheet'),
      format: 'auto',
      unit: 'h',
      valueLabel: i18nT('Hours'),
      height: 180,
      rows: days.map((d) => {
        const r = rows.get(d);
        const v = r ? (r.hours ?? 0) + r.leave : null;
        // Only a past workday with nothing entered gets a gap mark; weekends and days ahead stay blank.
        return { label: `${WEEKDAY[weekdayOf(d)]} ${Number(d.slice(8))}`, value: v, muted: Boolean(r && r.leave && !r.hours), quiet: v === null && !missing.includes(d) };
      }),
      ...(perDay ? { reference: { value: perDay, label: 'standard day' } } : {}),
      twin: { columns: [{ key: 'date', label: i18nT('Date') }, { key: 'worked', label: i18nT('Worked') }, { key: 'leave', label: i18nT('Leave') }, { key: 'category', label: i18nT('Charged to') }], rows: days.map((d) => { const r = rows.get(d); return { date: d, worked: r ? oneDecimal(r.hours ?? 0) : d >= today ? '' : 'missing', leave: r?.leave ? `${oneDecimal(r.leave)} ${r.leaveType ?? ''}`.trim() : '', category: r?.category ?? '' }; }) },
    },
  };
  let plan: string | undefined;
  const lines: string[] = [i18nT("Worked {0} h{1}; total {2} of {3} h.", oneDecimal(worked), leave ? i18nT(", leave {0} h", oneDecimal(leave)) : '', oneDecimal(total), oneDecimal(target))];
  if (missing.length) lines.push(i18nT("No hours recorded for {0}: enter them or check the timesheet.", missing.map((d) => shortDate(d, today)).join(', ')));
  if (current) {
    // Workdays still ahead: after today, plus today if nothing is recorded
    // for it yet; days with planned leave already entered don't count.
    const ahead = workdays.filter((d) => (d > today || (d === today && !rows.has(d))) && !rows.has(d));
    const remaining = Math.max(0, target - total);
    plan = remaining <= 0
      ? i18nT("This pay period's {0} hours are covered{1}.", oneDecimal(target), total > target ? i18nT(" ({0} over)", oneDecimal(total - target)) : '')
      : ahead.length
        ? i18nT("To reach {0} hours by {1}: {2} hours left over {3}, about {4} a day.", oneDecimal(target), shortDate(end, today), oneDecimal(remaining), plural(ahead.length, 'workday'), oneDecimal(remaining / ahead.length))
        : `${oneDecimal(remaining)} hours short of ${oneDecimal(target)} with no workdays left in this pay period.`;
    lines.push(plan);
  } else {
    const diff = total - target;
    lines.push(diff === 0 ? i18nT('Exactly on target.') : `${oneDecimal(Math.abs(diff))} h ${diff > 0 ? 'over' : 'under'} the target.`);
  }
  return { block: { kind: 'section', heading, fold: { open: current, summary: `${oneDecimal(total)} of ${oneDecimal(target)} h` }, blocks: [matrix, chart, { kind: 'note', ...(current && plan ? { label: i18nT('Plan') } : {}), text: lines.join(' ') }] }, plan, total };
}

export const bragSheet: Builder = {
  label: 'Brag sheet',
  task: 'track_actions',
  build(data) {
    const person = str(data.person, 'data.person');
    const first = person.split(' ')[0];
    const manager = optStr(data.manager);
    const period = optStr(data.period);
    const today = optStr(data.today) ?? todayIso();
    const fyStart = typeof data.fiscal_year_start === 'number' && data.fiscal_year_start >= 1 && data.fiscal_year_start <= 12 ? data.fiscal_year_start : DEFAULT_TEAM_CONFIG.fiscalYearStart;
    const fyOf = (d: string) => `FY${fiscalYearOf(d, fyStart)}`;

    const goals = optArray(data.goals, 'data.goals').map((raw, i) => {
      const rec = asRecord(raw, `data.goals[${i}]`);
      return {
        id: optStr(rec.id) ?? `G${i + 1}`,
        text: str(rec.text, `data.goals[${i}].text`),
        measure: optStr(rec.measure),
        last: optDate(rec.last_evidence, `data.goals[${i}].last_evidence`),
        lastText: optStr(rec.last_evidence_text),
        done: rec.done === true,
        target: optStr(rec.target),
      };
    });
    // Estimated time never goes on the brag sheet (end-of-day-rollup rule: hours come only from timesheets),
    // so goals link to job jar items and entries here, and time per goal stays on the day's wrap-up.
    const goalIds = new Set(goals.map((g) => g.id));
    const checkGoal = (goal: string | undefined, field: string) => {
      if (goal && goals.length && !goalIds.has(goal)) throw new ArtifactError(field, `goal ${goal} is not one of the goals on file (${[...goalIds].join(', ')}); tag only those, or leave it out.`);
      return goal;
    };
    const allEntries = optArray(data.entries, 'data.entries').map((raw, i) => {
      const rec = asRecord(raw, `data.entries[${i}]`);
      const kind = humanize(optStr(rec.kind) ?? i18nT('Delivered'));
      return {
        date: date(rec.date, `data.entries[${i}].date`),
        kind: KINDS.find((k) => k.toLowerCase() === kind.toLowerCase()) ?? kind,
        goal: optStr(rec.goal),
        text: str(rec.text, `data.entries[${i}].text`),
        evidence: optStrings(rec.evidence, `data.entries[${i}].evidence`),
        private: rec.private === true,
        isNew: rec.new === true,
        lane: optStr(rec.lane) as 'to_you' | 'team' | 'copied' | undefined,
        // The episode note holds the story; the entry keeps its dated claim and points there (episode-format.md).
        episode: typeof rec.episode === 'string' ? { id: rec.episode } : rec.episode && typeof rec.episode === 'object' ? { id: str((rec.episode as Record<string, unknown>).id, `data.entries[${i}].episode.id`), title: optStr((rec.episode as Record<string, unknown>).title), href: optStr((rec.episode as Record<string, unknown>).href) } : undefined,
        // The item's ledger history: how it got here, so it never has to be reconstructed in December.
        trail: optArray(rec.trail, `data.entries[${i}].trail`).map((t, k) => (typeof t === 'string' ? t : str(asRecord(t, `data.entries[${i}].trail[${k}]`).what, `data.entries[${i}].trail[${k}].what`))),
      };
    }).sort((a, b) => a.date.localeCompare(b.date));
    // Threads the person was only copied on never count as accomplishment.
    const copiedOut = allEntries.length;
    const entries = allEntries.filter((e) => e.lane !== 'copied');
    const leftOut = copiedOut - entries.length;
    const jarGoal = new Map<string, string | undefined>();
    const jar: ActionItem[] = optArray(data.job_jar, 'data.job_jar').map((raw, i) => {
      const rec = asRecord(raw, `data.job_jar[${i}]`);
      const goal = checkGoal(optStr(rec.goal), `data.job_jar[${i}].goal`);
      const due = optStr(rec.due);
      jarGoal.set(`jar-${i + 1}`, goal);
      return { id: `jar-${i + 1}`, text: `${str(rec.text, `data.job_jar[${i}].text`)}${goal ? ` (${goal})` : ''}`, owner: i18nT('You'), due: due && DATE.test(due) ? due : undefined, done: rec.done === true, source: optStr(rec.source) };
    });
    const focus: ActionItem[] = optArray(data.focus, 'data.focus').slice(0, 3).map((raw, i) => {
      const rec = asRecord(raw, `data.focus[${i}]`);
      const goal = optStr(rec.goal);
      const due = optStr(rec.due);
      return { text: `${str(rec.text, `data.focus[${i}].text`)}${goal ? ` (${goal})` : ''}`, owner: i18nT('You'), due: due && DATE.test(due) ? due : undefined, source: optStr(rec.why) };
    });
    const training = optArray(data.training, 'data.training').map((raw, i) => {
      const rec = asRecord(raw, `data.training[${i}]`);
      return { date: date(rec.date, `data.training[${i}].date`), type: optStr(rec.type) ?? i18nT('Training'), name: str(rec.name, `data.training[${i}].name`), detail: optStr(rec.detail) };
    }).sort((a, b) => b.date.localeCompare(a.date));
    const suggested = optArray(data.suggested_training, 'data.suggested_training').map((raw, i) => {
      const rec = asRecord(raw, `data.suggested_training[${i}]`);
      return { name: str(rec.name, `data.suggested_training[${i}].name`), why: str(rec.why, `data.suggested_training[${i}].why`), source: optStr(rec.source) ?? 'general knowledge, not checked' };
    });
    const hours = optArray(data.hours, 'data.hours').map((raw, i) => {
      const rec = asRecord(raw, `data.hours[${i}]`);
      const value = rec.hours;
      if (value !== null && value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 168)) throw new ArtifactError(`data.hours[${i}].hours`, 'a number of hours in the week (0 to 168), or null when the week is missing.');
      return { week: date(rec.week_start, `data.hours[${i}].week_start`), hours: typeof value === 'number' ? value : null, leave: rec.leave === true, note: optStr(rec.note) };
    }).sort((a, b) => a.week.localeCompare(b.week));
    const dayRows = new Map<string, DayRow>();
    optArray(data.days, 'data.days').forEach((raw, i) => {
      const rec = asRecord(raw, `data.days[${i}]`);
      const d = date(rec.date, `data.days[${i}].date`);
      const num = (v: unknown, f: string) => {
        if (v === undefined || v === null) return null;
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 24) throw new ArtifactError(f, 'hours in the day, 0 to 24.');
        return v;
      };
      const worked = num(rec.hours, `data.days[${i}].hours`);
      const leave = num(rec.leave_hours, `data.days[${i}].leave_hours`) ?? 0;
      if ((worked ?? 0) + leave > 24) throw new ArtifactError(`data.days[${i}]`, 'worked and leave hours add up to more than 24.');
      dayRows.set(d, { date: d, hours: worked, leave, leaveType: optStr(rec.leave_type), category: optStr(rec.category), note: optStr(rec.note) });
    });
    const ppRec = data.pay_period === undefined ? undefined : asRecord(data.pay_period, 'data.pay_period');
    const pay = ppRec ? {
      anchor: date(ppRec.start, 'data.pay_period.start'),
      length: typeof ppRec.days === 'number' && Number.isInteger(ppRec.days) && ppRec.days >= 7 && ppRec.days <= 31 ? ppRec.days : 14,
      target: typeof ppRec.target_hours === 'number' && ppRec.target_hours > 0 ? ppRec.target_hours : 80,
    } : undefined;
    const shareRec = data.share === undefined ? undefined : asRecord(data.share, 'data.share');
    const share = shareRec ? {
      cadence: optStr(shareRec.cadence) ?? 'weekly',
      to: optStr(shareRec.to) ?? manager ?? 'your manager',
      span: optStr(shareRec.period),
      bullets: optStrings(shareRec.bullets, 'data.share.bullets'),
      ask: optStr(shareRec.ask),
      includesHours: shareRec.includes_hours === true,
    } : undefined;

    // Pay periods are computed first: the plan can be the page's lead.
    let payPlan: string | undefined;
    let payBlock: Block | undefined;
    if (pay && dayRows.size) {
      const t = toDay(today);
      const a = toDay(pay.anchor);
      const curStart = a + Math.floor((t - a) / pay.length) * pay.length;
      const cur = payPeriodSection(i18nT('This pay period'), curStart, pay.length, pay.target, dayRows, today, true);
      const prev = payPeriodSection(i18nT('Previous pay period'), curStart - pay.length, pay.length, pay.target, dayRows, today, false);
      payPlan = cur.plan;
      payBlock = {
        kind: 'section',
        heading: i18nT('Hours by pay period'),
        fold: { open: true, summary: `this period ${oneDecimal(cur.total)} of ${oneDecimal(pay.target)} h` },
        lede: i18nT('Day by day, to plan the rest of the pay period. Workload context, not a measure of performance.'),
        blocks: [cur.block, prev.block],
      };
    } else if (dayRows.size && !pay) {
      payBlock = { kind: 'note', text: i18nT('Add your pay period start date and target hours (career record: pay_period_start, pay_period_days, pay_period_hours) to see hours by pay period and plan the rest of it.') };
    }

    const quiet = goals.filter((g) => !g.done && (!g.last || weeksBetween(g.last, today) >= 4));
    const newEntries = entries.filter((e) => e.isNew);
    const openJar = jar.filter((j) => !j.done);
    const overdue = openJar.filter((j) => j.due && j.due < today);

    // A plan that still needs hours is actionable; a covered period is not.
    const planNeedsYou = Boolean(payPlan && !/are covered/.test(payPlan));
    const lead = share
      ? i18nT("Ready for you to review and send to {0}: your {1} share{2}.", share.to, share.cadence, share.span ? i18nT(" for {0}", share.span) : '')
      : focus.length
        ? i18nT("Focus next: {0}.", focus[0].text)
        : overdue.length
          ? i18nT("Overdue in your job jar: {0} (due {1}).", overdue[0].text, shortDate(overdue[0].due ?? '', today))
          : planNeedsYou
            ? (payPlan as string)
            : newEntries.length
              ? `${plural(newEntries.length, 'new entry', 'new entries')} added${period ? ` for ${period}` : ''}. Nothing needs you.`
              : entries.length
                ? i18nT('Nothing new since the last sweep. Nothing needs you.')
                : payPlan ?? i18nT("No entries yet{0}.", period ? i18nT(" for {0}", period) : '');

    const blocks: Block[] = [];

    if (share) {
      const shareBlocks: Block[] = [list(share.bullets.length ? share.bullets : [i18nT('Nothing to report for this period.')])];
      if (share.ask) shareBlocks.push({ kind: 'note', label: i18nT('Ask'), text: share.ask });
      shareBlocks.push({ kind: 'note', text: i18nT("Draft only; nothing is sent until you send it. Entries marked private{0} are left out.", share.includesHours ? '' : i18nT(" and your hours")) });
      blocks.push({ kind: 'section', heading: i18nT("Share for {0}", share.to), fold: { open: true }, blocks: shareBlocks });
    }

    if (focus.length) blocks.push({ kind: 'section', heading: i18nT('Focus'), fold: { open: true }, lede: quiet.length ? i18nT("These move {0}, which {1} gone quiet.", quiet.map((g) => g.id).join(', '), quiet.length === 1 ? 'has' : 'have') : i18nT('The job jar items that serve your goals first.'), blocks: [{ kind: 'actions', items: focus, today, live: true }] });

    if (goals.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Goals'),
        fold: { open: quiet.length > 0, summary: quiet.length ? `${plural(quiet.length, 'goal')} quiet for 4 weeks or more` : `${plural(goals.length, 'goal')}, all with recent evidence` },
        lede: i18nT('Latest evidence for each goal from your entries, and the job jar items that serve it. Quiet means no entry in four weeks or more, not that the goal is at risk.'),
        blocks: [{
          kind: 'matrix',
          columns: [i18nT('Goal'), i18nT('Latest evidence'), i18nT('Quiet for'), i18nT('In the job jar')],
          rows: goals.map((g) => {
            const open = jar.filter((j) => !j.done && jarGoal.get(j.id ?? '') === g.id);
            return {
              label: g.id,
              cells: [
                `${g.text}${g.measure ? i18nT(" (measure: {0})", g.measure) : ''}`,
                g.done ? 'Done' : g.last ? `${shortDate(g.last, today)}${g.lastText ? `: ${g.lastText}` : ''}` : i18nT('None yet'),
                g.done || !g.last ? '–' : plural(weeksBetween(g.last, today), 'week'),
                g.done ? '–' : open.length ? `${plural(open.length, 'open item')}: ${open.map((j) => j.text.replace(` (${g.id})`, '')).join('; ')}` : i18nT('Nothing open serves it'),
              ],
              focus: quiet.includes(g),
            };
          }),
        }],
      });
    } else {
      blocks.push({ kind: 'note', text: i18nT('No goals on file. Add the goals your manager set for the year and each entry will be matched to one, so you can see which have gone quiet.') });
    }

    if (entries.length) {
      const years = [...new Set(entries.map((e) => fyOf(e.date)))].sort().reverse();
      const kinds = KINDS.filter((k) => entries.some((e) => e.kind === k));
      const goalIds = goals.map((g) => g.id).filter((id) => entries.some((e) => e.goal === id));
      blocks.push({
        kind: 'section',
        heading: i18nT('Entries'),
        fold: { open: !share, summary: [plural(entries.length, 'entry', 'entries'), newEntries.length ? `${newEntries.length} new` : '', years.length > 1 ? `${years.length} fiscal years` : ''].filter(Boolean).join(', ') },
        lede: years.length > 1 ? i18nT('Grouped by fiscal year; filter by year, kind or goal.') : i18nT('Filter by kind or goal.'),
        blocks: [{
          kind: 'journal',
          today,
          filters: [...(years.length > 1 ? years : []), ...kinds, ...goalIds, ...(entries.some((e) => e.private) ? [i18nT('Private')] : [])],
          entries: entries.map((e, i) => ({
            id: `entry-${i + 1}`,
            date: e.date,
            label: `${e.kind}${e.goal ? ` · ${e.goal}` : ''}${e.private ? ' · Private' : ''}${e.isNew ? ' · New' : ''}`,
            text: e.text,
            detail: [e.evidence.length ? i18nT("Evidence: {0}", e.evidence.join('; ')) : '', e.trail.length ? i18nT("Trail: {0}", e.trail.join(' › ')) : '', e.episode ? i18nT("Episode: {0}", e.episode.title ?? e.episode.id) : '', e.private ? i18nT('Private: left out of shares unless you include it.') : ''].filter(Boolean).join(' · ') || undefined,
            strong: e.kind === 'Praise',
            groups: [fyOf(e.date), e.kind, ...(e.goal ? [e.goal] : []), ...(e.private ? [i18nT('Private')] : [])],
          })),
        }],
      });
    }

    // ---- the design's additions (docs/template-design, BragSheet): evidence by week, a quiet goal's question,
    // chances that serve a goal, a timeline aligned to goals and competencies, and the episodes behind the entries.
    const bp = planBrag(entries.map((e) => ({ date: e.date, goal: e.goal, lane: e.lane })), goals.map((g) => ({ id: g.id, done: g.done, last_evidence: g.last, target: g.target })), today);
    if (goals.some((g) => !g.done) && entries.length) {
      const head = bp.weeks.map((w) => `<th scope="col">${esc(shortDate(w, today))}</th>`).join('');
      const rowsHtml = bp.goals.map((g) => `<tr><th scope="row">${g.quiet ? '<span class="mv-cal-bang" aria-hidden="true">!</span> ' : ''}${esc(g.goal)}${g.quiet ? `<span class="muted"> · quiet ${g.quiet_weeks} weeks</span>` : ''}</th>${g.counts.map((n) => `<td class="num">${n ? n : '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('');
      blocks.push({ kind: 'section', heading: i18nT('Evidence by week'), lede: i18nT('Entries for each goal, week by week (weeks start Sunday). A dot is a week with nothing for that goal.'), fold: { open: bp.quiet.length > 0, summary: bp.quiet.length ? `${bp.quiet.join(', ')} quiet 4 weeks or more` : 'every goal has recent evidence' },
        blocks: [{ kind: 'html', html: `<div class="mv-scroll"><table class="mv-table"><thead><tr><th scope="col">Goal</th>${head}</tr></thead><tbody>${rowsHtml}</tbody></table></div>` }] });
    }
    if (bp.question) blocks.push({ kind: 'html', html: `<div class="mv-daily-q"><div class="mv-q"><p class="mv-q-text">${esc(bp.question.text)}</p><p class="mv-q-opts">${doButton(i18nT('Set a target'), { do: 'ask', prompt: i18nT("For {0}, what would count as evidence by the end of the quarter: ", bp.question.goal) }, true)}<span class="muted">Your answer sets which chances the morning page watches for.</span><span class="mv-do-fallback muted">Answer in chat, or skip it.</span></p></div></div>` });
    const chances: RowItem[] = optArray(data.chances, 'data.chances').map((raw, i) => {
      const r = asRecord(raw, `data.chances[${i}]`);
      const src = r.source && typeof r.source === 'object' ? { label: str((r.source as Record<string, unknown>).label, `data.chances[${i}].source.label`), href: optStr((r.source as Record<string, unknown>).href) } : typeof r.source === 'string' ? { label: r.source } : undefined;
      const act = r.action && typeof r.action === 'object' ? { label: str((r.action as Record<string, unknown>).label, `data.chances[${i}].action.label`), href: optStr((r.action as Record<string, unknown>).href) } : undefined;
      return { id: optStr(r.id) ?? `chance-${i + 1}`, title: str(r.title ?? r.text, `data.chances[${i}].title`), lane: (optStr(r.lane) as RowItem['lane']) ?? 'copied', lane_reason: optStr(r.found_in ?? r.lane_reason), goal: optStr(r.goal), due: optStr(r.due), ...(src ? { source: src } : {}), ...(act ? { action: act } : {}), ...(optStr(r.time) ? { opportunity: { time: str(r.time, ''), evidence: optStr(r.evidence) ?? `evidence for ${optStr(r.goal) ?? 'a goal'}` } } : {}),
        buttons: [{ label: i18nT('Raise my hand: draft reply'), do: { do: 'ask', prompt: i18nT("Draft a reply raising my hand for \"{0}\". Do not send it.", str(r.title ?? r.text, '')) } }, { label: i18nT('Not this time'), do: { do: 'choice', kind: 'declined', value: optStr(r.id) ?? `chance-${i + 1}` } }] };
    });
    if (chances.length) blocks.push({ kind: 'section', heading: i18nT("Chances in view{0}", bp.quiet.length ? i18nT(" that serve {0}", bp.quiet.join(', ')) : ''), lede: i18nT('Matched to a goal you hold; never urgent. Saying no is a full answer.'), fold: { open: true }, blocks: [{ kind: 'items', items: chances, today }] });

    const timeline: (TimelineItem & { source?: { label: string; href?: string } })[] = optArray(data.timeline, 'data.timeline').map((raw, i) => {
      const r = asRecord(raw, `data.timeline[${i}]`);
      const src = r.source && typeof r.source === 'object' ? { label: str((r.source as Record<string, unknown>).label, `data.timeline[${i}].source.label`), href: optStr((r.source as Record<string, unknown>).href) } : typeof r.source === 'string' ? { label: r.source } : undefined;
      return { date: date(r.date, `data.timeline[${i}].date`), what: str(r.what ?? r.text, `data.timeline[${i}].what`), lane: optStr(r.lane) as TimelineItem['lane'], goal: optStr(r.goal), competencies: optStrings(r.competencies, `data.timeline[${i}].competencies`), confirmed: r.confirmed === true, ...(src ? { source: src } : {}) };
    }).sort((a, b) => a.date.localeCompare(b.date));
    const competencies = optArray(data.competencies, 'data.competencies').map((raw, i) => { const r = asRecord(raw, `data.competencies[${i}]`); return { id: str(r.id, `data.competencies[${i}].id`), name: optStr(r.name) }; });
    if (timeline.length) {
      const al = alignTimeline(timeline, goals.filter((g) => !g.done).map((g) => ({ id: g.id })), competencies);
      const name = (id: string) => competencies.find((c) => c.id === id)?.name ?? id;
      const alignHtml = al.rows.length
        ? `<div class="mv-scroll"><table class="mv-table"><thead><tr><th scope="col">Goal or competency</th><th scope="col" class="num">Shown</th><th scope="col" class="num">To confirm</th><th scope="col">Latest</th></tr></thead><tbody>${al.rows.map((r) => `<tr><th scope="row">${esc(r.kind === 'goal' ? r.id : name(r.id))}</th><td class="num">${r.shown}</td><td class="num">${r.to_confirm || '<span class="muted">·</span>'}</td><td>${r.latest ? esc(shortDate(r.latest, today)) : '<span class="muted">nothing yet</span>'}</td></tr>`).join('')}</tbody></table></div>`
        : '';
      const note = [al.unmatched ? `${al.unmatched} not matched to any goal or competency (left as they are, not stretched to fit)` : '', al.left_out_copied ? `${al.left_out_copied} copied-only left out` : ''].filter(Boolean).join('; ');
      const tl = `<ul class="mv-tl">${timeline.filter((t) => t.lane !== 'copied').map((t) => `<li><span class="muted">${esc(shortDate(t.date, today))}</span> ${esc(t.what)}${t.source ? ` · ${safeHref(t.source.href) ? `<a href="${esc(safeHref(t.source.href)!)}">${esc(t.source.label)}</a>` : esc(t.source.label)}` : ''}${t.goal || t.competencies?.length ? ` <span class="muted">· ${esc([t.goal, ...(t.competencies ?? []).map(name)].filter(Boolean).join(', '))}${t.confirmed ? '' : i18nT(' (to confirm)')}</span>` : ''}</li>`).join('')}</ul>`;
      blocks.push({ kind: 'section', heading: i18nT('What your record shows'), lede: al.rows.length ? i18nT('Shown counts only links you confirmed; the rest wait for you. Nothing is matched on wording alone.') : i18nT('Add your goals or your discipline\u2019s competencies to see what this timeline shows.'), fold: { open: true, summary: plural(timeline.length, 'item') },
        blocks: [...(alignHtml ? [{ kind: 'html' as const, html: alignHtml }] : []), ...(note ? [{ kind: 'note' as const, text: `${note.charAt(0).toUpperCase()}${note.slice(1)}.` }] : []), { kind: 'html', html: tl }] });
    }
    const episodes = optArray(data.episodes, 'data.episodes').map((raw, i) => { const r = asRecord(raw, `data.episodes[${i}]`); return { id: str(r.id, `data.episodes[${i}].id`), title: str(r.title, `data.episodes[${i}].title`), href: optStr(r.href), years: optStrings(r.fiscal_years, `data.episodes[${i}].fiscal_years`), status: optStr(r.status) }; });
    if (episodes.length) {
      const n = (id: string) => entries.filter((e) => e.episode?.id === id).length;
      const crossing = episodes.filter((e) => e.years.length > 1).length;
      blocks.push({ kind: 'section', heading: i18nT('Episodes behind these entries'), fold: { open: false, summary: `${episodes.length}${crossing ? ` · ${crossing} cross${crossing === 1 ? 'es' : ''} fiscal years` : ''}` },
        blocks: [{ kind: 'html', html: `<ul class="mv-tl">${episodes.map((e) => `<li>${safeHref(e.href) ? `<a href="${esc(safeHref(e.href)!)}">${esc(e.title)}</a>` : esc(e.title)} <span class="muted">· ${esc([e.status === 'open' ? 'still open' : '', plural(n(e.id), 'entry', 'entries'), e.years.length > 1 ? `spans ${e.years.join(' and ')}` : ''].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>` }] });
    }
    if (entries.length || leftOut) {
      blocks.push({ kind: 'note', text: i18nT("Where this record came from: your own work {0}, your part of team work {1}.{2}", bp.origin.own, bp.origin.team, leftOut ? i18nT(" {0} you were only copied on left out: copied threads never count as accomplishment.", plural(leftOut, 'item')) : '') });
    }

    // Calendar: job jar due dates and entry dates, each day linked to its row.
    const calItems = [
      ...jar.filter((j) => j.due).map((j) => ({ date: j.due as string, label: j.text, kind: 'due' as const, done: j.done, target: j.id })),
      ...entries.map((e, i) => ({ date: e.date, label: `${e.kind}: ${e.text}`, kind: 'other' as const, target: `entry-${i + 1}` })),
      ...training.map((x) => ({ date: x.date, label: `${x.type}: ${x.name}`, kind: 'other' as const })),
    ];
    if (calItems.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Calendar'),
        fold: { open: overdue.length > 0, summary: `${plural(calItems.length, 'date')} · due dates, entries and training` },
        lede: i18nT('Click a day to see everything on it; each item links to its row below.'),
        blocks: [{ kind: 'calendar', today, items: calItems }],
      });
    }
    if (jar.length) blocks.push({ kind: 'section', heading: i18nT('Job jar'), fold: { open: overdue.length > 0, summary: `${plural(openJar.length, 'open item')}${overdue.length ? `, ${overdue.length} overdue` : ''}` }, blocks: [{ kind: 'actions', items: jar, today, live: true }] });

    if (training.length) {
      const years = [...new Set(training.map((x) => fyOf(x.date)))];
      blocks.push({
        kind: 'section',
        heading: i18nT('Training and certifications'),
        fold: { summary: `${plural(training.length, 'item')}${years.length > 1 ? ` over ${plural(years.length, 'fiscal year')}` : ''}` },
        blocks: years.map((y) => ({ kind: 'section' as const, heading: y, blocks: [list(training.filter((x) => fyOf(x.date) === y).map((x) => `${shortDate(x.date, today)} · ${x.type} · ${x.name}${x.detail ? ` · ${x.detail}` : ''}`))] })),
      });
    }

    if (suggested.length) {
      blocks.push({
        kind: 'section',
        heading: i18nT('Suggested training'),
        fold: { summary: plural(suggested.length, 'suggestion') },
        lede: i18nT('Suggestions, not assignments. Each says what it serves and where it came from. Accept one to add it to your job jar; decline it and it won’t be offered again.'),
        blocks: [{ kind: 'list', items: suggested.map((s) => ({ text: `${s.name}: ${s.why} (source: ${s.source})` })) }],
      });
    }

    if (payBlock) blocks.push(payBlock);
    if (hours.length) {
      const worked = hours.filter((h) => h.hours !== null && !h.leave);
      const typical = worked.length ? median(worked.map((h) => h.hours as number)) : 0;
      const total = hours.reduce((n, h) => n + (h.hours ?? 0), 0);
      const missing = hours.filter((h) => h.hours === null).length;
      const heavy = [...worked].sort((a, b) => (b.hours as number) - (a.hours as number)).slice(0, 3).filter((h) => (h.hours as number) > typical);
      const label = (w: string) => shortDate(w, today);
      const summary = [
        `${oneDecimal(total)} hours over ${plural(hours.length, 'week')}${missing ? i18nT(" ({0} missing)", missing) : ''}.`,
        worked.length ? i18nT("Typical week: {0} hours (median).", oneDecimal(typical)) : '',
        heavy.length ? i18nT("Heaviest: {0}.", heavy.map((h) => `week of ${label(h.week)}, ${oneDecimal(h.hours as number)} h${h.note ? ` (${h.note})` : ''}`).join('; ')) : '',
      ].filter(Boolean).join(' ');
      blocks.push({
        kind: 'section',
        heading: i18nT('Hours worked'),
        fold: { summary: worked.length ? `typical week ${oneDecimal(typical)} h` : plural(hours.length, 'week') },
        lede: i18nT('Context for your workload, not a measure of performance. Missing weeks are gaps, not zero; leave weeks are marked.'),
        blocks: [
          {
            kind: 'figure',
            wide: true,
            spec: {
              type: 'column',
              gaps: true,
              title: heavy.length ? i18nT("Your heaviest week was {0}, at {1} hours", label(heavy[0].week), oneDecimal(heavy[0].hours as number)) : i18nT('Hours worked each week'),
              subtitle: i18nT("Hours worked per week{0}", period ? `, ${period}` : ''),
              source: optStr(data.hours_source) ?? i18nT('Timesheet'),
              format: 'auto',
              unit: 'h',
              valueLabel: i18nT('Hours'),
              rows: hours.map((h) => ({ label: label(h.week), value: h.hours, muted: h.leave })),
              focus: heavy.map((h) => label(h.week)),
              ...(worked.length ? { reference: { value: typical, label: 'typical week' } } : {}),
              twin: { columns: [{ key: 'week', label: i18nT('Week of') }, { key: 'hours', label: i18nT('Hours') }, { key: 'note', label: i18nT('Note') }], rows: hours.map((h) => ({ week: h.week, hours: h.hours === null ? 'missing' : oneDecimal(h.hours), note: h.leave ? i18nT("Leave{0}", h.note ? `: ${h.note}` : '') : h.note ?? '' })) },
            },
          },
          { kind: 'note', text: summary },
        ],
      });
    }

    return {
      title: `${person}${period ? `, ${period}` : ''}`,
      lead,
      leadAlert: Boolean(overdue.length && !share && !focus.length),
      blocks,
      summary: `${first}: ${plural(entries.length, 'entry', 'entries')}${openJar.length ? `, ${plural(openJar.length, 'open item')}` : ''}`,
      modelOnly: suggested.filter((s) => /general knowledge/i.test(s.source)).length,
      clean: !overdue.length && !share,
    };
  },
};

registerArtifactBuilder('brag-sheet', bragSheet);

export const CAREER_ARTIFACT_TYPES = ['brag-sheet'];
