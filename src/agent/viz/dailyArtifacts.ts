/**
 * Good morning, Due outs and End of day on the one page grammar
 * (docs/template-design): header with the folded calendar, one line, the
 * focus band, the working list of shared item rows, folded groups with a
 * count and a reason, and sources. dailyPlan.ts decides what goes where;
 * this file only lays it out. Any data with `items` uses this grammar;
 * older morning-rollup and end-of-day-rollup data keeps its old layout.
 */
import { planDaily, type DailyData, type DailyPage, type DayItem, type PlannedItem } from './dailyPlan';
import { ArtifactError, asRecord, optArray, optStr, plural, readCalendarItems, registerArtifactBuilder, str, todayIso, type Builder, type BuilderResult } from './artifacts';
import { actionPayload, doButton, esc, safeHref, type Block, type RowItem } from './viz';
import type { CalendarItem } from './calendar';
import type { RoutingRule } from '../../services/routing';

import { t as i18nT } from '../../i18n/t';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LANES = ['to_you', 'team', 'copied'];
const PAGE_NAME: Record<DailyPage, string> = { 'good-morning': 'Good morning', 'due-outs': 'Due outs', 'end-of-day': 'End of day' };
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDay = (iso: string) => `${WD[new Date(`${iso}T00:00:00Z`).getUTCDay()].slice(0, 3)}, ${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function readItem(raw: unknown, f: string, n: number): DayItem {
  const r = asRecord(raw, f);
  const lane = optStr(r.lane);
  if (lane && !LANES.includes(lane)) throw new ArtifactError(`${f}.lane`, 'use to_you, team or copied.');
  const due = optStr(r.due);
  if (due && !DATE.test(due.slice(0, 10))) throw new ArtifactError(`${f}.due`, 'use YYYY-MM-DD.');
  const src = r.source;
  const source = typeof src === 'string' ? { label: src } : src && typeof src === 'object' ? { label: str((src as Record<string, unknown>).label, `${f}.source.label`), href: optStr((src as Record<string, unknown>).href) } : undefined;
  const act = r.action && typeof r.action === 'object' ? { label: str((r.action as Record<string, unknown>).label, `${f}.action.label`), href: optStr((r.action as Record<string, unknown>).href) } : undefined;
  const opp = r.opportunity && typeof r.opportunity === 'object' ? { time: str((r.opportunity as Record<string, unknown>).time, `${f}.opportunity.time`), evidence: str((r.opportunity as Record<string, unknown>).evidence, `${f}.opportunity.evidence`) } : undefined;
  return {
    id: optStr(r.id) ?? `item-${n + 1}`,
    title: str(r.title ?? r.text, `${f}.title`),
    ...(lane ? { lane: lane as DayItem['lane'] } : {}),
    ...(optStr(r.lane_reason) ? { lane_reason: optStr(r.lane_reason) } : {}),
    ...(r.routing && typeof r.routing === 'object' ? { routing: r.routing } : {}),
    ...(source ? { source } : {}),
    ...(due ? { due } : {}),
    ...(r.done === true ? { done: true } : {}),
    ...(optStr(r.done_on) ? { done_on: optStr(r.done_on) } : {}),
    ...(optStr(r.blocking) ? { blocking: optStr(r.blocking) } : {}),
    ...(optStr(r.goal) ? { goal: optStr(r.goal) } : {}),
    ...(optStr(r.waiting_on) ? { waiting_on: optStr(r.waiting_on) } : {}),
    ...(optStr(r.since) ? { since: optStr(r.since) } : {}),
    ...(optStr(r.status) ? { status: optStr(r.status) as DayItem['status'] } : {}),
    ...(optStr(r.part) ? { part: optStr(r.part) } : {}),
    ...(opp ? { opportunity: opp } : {}),
    ...(Array.isArray(r.history) ? { history: optArray(r.history, `${f}.history`).map((e, k) => { const x = asRecord(e, `${f}.history[${k}]`); return { at: str(x.at, `${f}.history[${k}].at`), what: str(x.what, `${f}.history[${k}].what`), ...(optStr(x.by) ? { by: optStr(x.by) } : {}) }; }) } : {}),
    ...(act ? { action: act } : {}),
    ...(optStr(r.record_id ?? r.record) ? { record: optStr(r.record_id ?? r.record) } : {}),
    ...(optStr(r.updated_at ?? r.seen) ? { seen: optStr(r.updated_at ?? r.seen) } : {}),
  };
}

const row = (i: PlannedItem): RowItem => ({
  id: i.id, title: i.title, lane: i.lane, lane_reason: i.lane_reason, source: i.source, due: i.due, done: i.done, history: i.history, goal: i.goal,
  why: i.why_first, part: i.part, waiting_on: i.waiting_on, since: i.since, opportunity: i.opportunity, action: i.action, record: i.record, seen: i.seen,
});

const FOLD_LABEL = { copied: 'Copied or lists', team: 'Your team', waiting: 'Waiting on others', done: 'Done' } as const;
/** Calendar views each page opens to (docs/template-design). */
const CAL: Record<DailyPage, { collapsed: 'day' | 'week'; views: ('day' | 'workweek' | 'month' | 'fortnight')[] }> = {
  'good-morning': { collapsed: 'day', views: ['day', 'workweek', 'month'] },
  'due-outs': { collapsed: 'week', views: ['fortnight', 'month'] },
  'end-of-day': { collapsed: 'day', views: ['day', 'workweek'] },
};

/** Sections the older layouts own (manager workstreams, the job jar), placed in the grammar's slots. */
export interface DailyExtras { afterFocus?: Block[]; afterDone?: Block[] }

export function buildDaily(page: DailyPage, data: Record<string, unknown>, extras: DailyExtras = {}): BuilderResult {
  const today = optStr(data.today) && DATE.test(String(data.today)) ? String(data.today) : todayIso();
  const items = optArray(data.items, 'data.items').map((x, n) => readItem(x, `data.items[${n}]`, n));
  const p = data.person && typeof data.person === 'object' ? asRecord(data.person, 'data.person') : undefined;
  const confirmed = p?.confirmed === true;
  const person = p ? { emails: optArray(p.emails, 'data.person.emails').map(String), team_aliases: optArray(p.team_aliases, 'data.person.team_aliases').map(String), chain: optArray(p.chain, 'data.person.chain').map(String), name: optStr(p.name) } : undefined;
  const d: DailyData = { page, today, items, ...(person ? { person } : {}), rules: optArray(data.rules, 'data.rules') as RoutingRule[],
    ...(optStr(data.one_thing) ? { one_thing: optStr(data.one_thing) } : {}), ...(optStr(data.first_line) ? { first_line: optStr(data.first_line) } : {}),
    ...(optStr(data.tomorrow) ? { tomorrow: optStr(data.tomorrow) } : {}), declined: optArray(data.declined, 'data.declined').map(String) };
  const plan = planDaily(d);
  const blocks: Block[] = [];
  const fresh = optStr(data.freshness);
  if (fresh) blocks.push({ kind: 'html', html: `<p class="muted mv-daily-fresh">${esc(fresh)}</p>` });

  // Header calendar: folded to one line; Expand opens the page's views.
  const cal = readCalendarItems(data.calendar, 'data.calendar');
  // Today's items are already in the list; the calendar carries meetings and dates ahead, so the accent is not shown twice.
  const dated: CalendarItem[] = [...plan.focus, ...plan.working].filter((i) => i.due && !i.done && (page === 'due-outs' || i.due.slice(0, 10) > today)).map((i) => ({ date: i.due!.slice(0, 10), label: i.title, kind: 'due', target: i.id, ...(i.lane !== 'to_you' ? { lane: i.lane } : {}) }));
  const calItems = [...cal, ...dated];
  if (calItems.length || page !== 'due-outs') {
    const anchor = page === 'end-of-day' ? addDays(today, 1) : today;
    blocks.push({ kind: 'calendar', today, start: anchor, items: calItems, collapsed: CAL[page].collapsed, views: CAL[page].views, ...(data.week_starts_on === 'monday' ? { weekStartsOn: 'monday' as const } : {}), ...(data.clock === '24h' ? { clock: '24h' as const } : {}) });
  }

  // Each answer is one click: a rule kept in the work-state file, or a filled-in request in chat. Saved copies show the plain text.
  const byId = new Map(items.map((i) => [i.id, i]));
  const answers = (q: (typeof plan.questions)[number]): string => {
    const it = q.item ? byId.get(q.item) : undefined;
    const t = it?.title ?? '';
    const b: string[] = [];
    if (q.kind === 'is_this_yours' && q.match) for (const o of q.options ?? []) b.push(doButton(o.label, { do: 'rule', rule: { ...q.match, effect: o.effect }, ...(o.effect === 'mine' && it ? { track: actionPayload({ text: it.title, due: it.due, href: it.source?.href }) } : {}) }, o.effect === 'mine'));
    if (q.kind === 'one_thing') for (const f of plan.focus) b.push(doButton(f.title, { do: 'choice', kind: 'one_thing', value: f.id }));
    if (q.kind === 'still_yours') b.push(doButton(i18nT('Yes: keep it'), { do: 'ask', prompt: i18nT("Keep \"{0}\" and move it to a date that fits this week.", t) }, true), doButton(i18nT('Hand it off'), { do: 'ask', prompt: i18nT("Hand off \"{0}\": draft the note to whoever takes it.", t) }), doButton(i18nT('Drop it'), { do: 'ask', prompt: i18nT("Drop \"{0}\": draft a short note to whoever asked.", t) }));
    if (q.kind === 'unasked_work') b.push(doButton(i18nT('Add one to my brag sheet'), { do: 'ask', prompt: i18nT('Add to my brag sheet, something I did today that nobody asked for: ') }));
    const fallback = q.options?.length ? i18nT("Answer in chat: {0}, or skip it.", q.options.map((o) => o.label).join(' · ')) : i18nT('Answer in chat, or skip it.');
    return `<p class="mv-q-opts">${b.join('')}<span class="mv-do-fallback muted">${esc(fallback)}</span>${b.length ? '<span class="mv-do-live-skip muted">or skip it</span>' : ''}</p>`;
  };
  const questionBlock = (): Block | undefined => (plan.questions.length ? { kind: 'html', html: `<div class="mv-daily-q">${plan.questions.map((q) => `<div class="mv-q"><p class="mv-q-text">${esc(q.text)}</p>${answers(q)}</div>`).join('')}</div>` } : undefined);

  if (page === 'end-of-day' && plan.done_today.length) blocks.push({ kind: 'section', heading: i18nT('Done today'), lede: i18nT('Keep the ones worth remembering; they become brag entries you approve.'), fold: { open: true }, blocks: [{ kind: 'items', items: plan.done_today.map((i) => ({ ...row(i), buttons: [{ label: i18nT('Keep for my brag sheet'), do: { do: 'ask', prompt: i18nT("Add to my brag sheet: {0} ({1}{2}).", i.title, i.done_on ?? today, i.goal ? `, ${i.goal}` : '') } }] })), today }] });
  blocks.push(...(extras.afterDone ?? []));
  if (plan.focus.length) {
    blocks.push({ kind: 'section', heading: page === 'good-morning' ? i18nT('Needs you today') : i18nT('First'), fold: { open: true }, blocks: [{ kind: 'items', items: plan.focus.map(row), today, focus: true, live: true }] });
  }
  blocks.push(...(extras.afterFocus ?? []));
  const q = questionBlock();
  if (q) blocks.push(q);
  if (plan.working.length) blocks.push({ kind: 'section', heading: page === 'due-outs' ? i18nT('Your due outs') : page === 'end-of-day' ? i18nT('Still open') : i18nT('Also on your list'), fold: { open: true }, blocks: [{ kind: 'items', items: plan.working.map(row), today, live: true }] });
  if (plan.opportunity) { const o = plan.opportunity; blocks.push({ kind: 'section', heading: i18nT('Opportunity'), lede: i18nT("Matched to {0}; not urgent. Saying no is a full answer.", o.goal), fold: { open: true }, blocks: [{ kind: 'items', items: [{ ...row(o), buttons: [{ label: i18nT('Raise my hand: draft reply'), do: { do: 'ask', prompt: i18nT("Draft a reply raising my hand for \"{0}\"{1}. Do not send it.", o.title, o.opportunity ? ` (${o.opportunity.time})` : '') } }, { label: i18nT('Not this time'), do: { do: 'choice', kind: 'declined', value: o.id } }] }], today }] }); }
  for (const f of plan.folds) blocks.push({ kind: 'section', heading: FOLD_LABEL[f.key], fold: { open: false, summary: `${f.count} · ${f.reason}` }, blocks: [{ kind: 'items', items: f.items.map(row), today, live: f.key !== 'copied' }] });

  if (page === 'end-of-day') {
    const open = [...plan.focus, ...plan.working].map((i) => i.title);
    const prompt = i18nT("Close the day: {0}{1}{2}", plan.done_today.length ? i18nT("done: {0}. ", plan.done_today.map((i) => i.title).join('; ')) : '', open.length ? i18nT("Carry over: {0}. ", open.join('; ')) : '', d.tomorrow ? i18nT("Tomorrow starts with: {0}.", d.tomorrow) : i18nT("Help me pick what tomorrow starts with."));
    blocks.push({ kind: 'html', html: `<p class="mv-close-day">${doButton(i18nT('Close the day'), { do: 'ask', prompt }, true)} <span class="muted">Marks what is done, keeps what carries over and sets tomorrow\u2019s first line. Nothing is sent.</span></p>` });
  }
  if (person?.emails.length && !confirmed) {
    blocks.push({ kind: 'html', html: `<div class="mv-daily-q mv-identity"><div class="mv-q mv-q-setup"><p class="mv-q-text">Lanes on this page use ${esc(person.emails.join(', '))} as your address${person.emails.length > 1 ? 'es' : ''}. Is that you?</p><p class="mv-q-opts">${doButton(i18nT('Yes, that is me'), { do: 'identity', emails: person.emails }, true)}${doButton(i18nT('Change them'), { do: 'ask', prompt: i18nT('My own email addresses are: ') })}<span class="mv-do-fallback muted">Answer in chat to confirm or change them.</span></p></div></div>` });
  }
  const sources = optArray(data.sources, 'data.sources').map((s, k) => (typeof s === 'string' ? { label: s } : { label: str(asRecord(s, `data.sources[${k}]`).label, `data.sources[${k}].label`), href: optStr(asRecord(s, `data.sources[${k}]`).href) }));
  const notChecked = optArray(data.not_checked, 'data.not_checked').map(String);
  if (sources.length || notChecked.length) {
    const link = (s: { label: string; href?: string }) => (safeHref(s.href) ? `<a href="${esc(safeHref(s.href)!)}">${esc(s.label)}</a>` : esc(s.label));
    blocks.push({ kind: 'html', html: `<p class="muted mv-daily-src"><strong>Sources.</strong> ${sources.map(link).join(' · ')}${notChecked.length ? `. Not checked: ${esc(notChecked.join(', '))}` : ''}. Nothing was sent for you.</p>` });
  }

  const blocked = plan.focus.filter((i) => i.blocking).length;
  const copiedFold = plan.folds.find((f) => f.key === 'copied')?.count ?? 0;
  const glance: NonNullable<BuilderResult['glance']> = page === 'end-of-day'
    ? [{ label: i18nT('Done today'), value: plan.done_today.length }, { label: i18nT('Still open'), value: plan.focus.length + plan.working.length }]
    : [{ label: page === 'good-morning' ? i18nT('Need you today') : i18nT('Due today or overdue'), value: page === 'good-morning' ? plan.focus.length : plan.working.filter((i) => i.due && i.due.slice(0, 10) <= today).length },
      ...(blocked ? [{ label: blocked === 1 ? i18nT('Person blocked on you') : i18nT('People blocked on you'), value: blocked, tone: 'alert' as const }] : []),
      { label: i18nT('Copied or lists, folded'), value: copiedFold }];
  return {
    title: `${PAGE_NAME[page]} · ${longDay(today)}`,
    lead: plan.lead,
    leadAlert: blocked > 0 || plan.focus.some((i) => i.due && i.due.slice(0, 10) < today),
    glance,
    blocks,
    summary: `${PAGE_NAME[page]}: ${plural(plan.counts.to_you, 'item')} for you, ${plan.counts.team} team, ${plan.counts.copied} copied`,
    modelOnly: 0,
    clean: !plan.focus.length && !plan.questions.length,
    // The folded groups already act as contents; the rail would push the focus band below the first screen.
    toc: false,
  };
}

const dueOuts: Builder = { label: 'Due outs', task: 'track_actions', build: (data) => buildDaily('due-outs', data) };
registerArtifactBuilder('due-outs', dueOuts);
