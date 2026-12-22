import { ArtifactError, asRecord, optArray, optStr, optStrings, plural, readActions, registerArtifactBuilder, str, todayIso, type Builder } from './artifacts';
import { shortDate, type ActionItem, type Block } from './viz';

import { t as i18nT } from '../../i18n/t';
/**
 * Pages for the core tasks every role does: before a meeting, after it, and
 * reading something someone sent. Written for a busy reader who did not ask
 * for a page and may not trust AI output: the lead is one thing to do, every
 * row they own has a verb (Marginalia adds Done, Move date, Hand off, Add to
 * my list), drafts are whole and copyable but never sent, and a row with no
 * source says so. Also the suite's brief, support-case, handoff and status
 * pages, so a page spec renders the same here as in kw_render.py.
 */

const DATE = /^\d{4}-\d{2}-\d{2}/;
const strip = (t: string) => t.trim().replace(/[.\s]+$/, '');
const textOf = (raw: unknown, keys: string[]): string => {
  if (typeof raw === 'string') return raw;
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const k of keys) if (typeof rec[k] === 'string' && (rec[k]).trim()) return rec[k];
  return '';
};
const list = (values: unknown, field: string, keys = ['text']): string[] => optArray(values, field).map((v) => textOf(v, keys)).filter(Boolean);
const section = (heading: string, blocks: Block[], open: boolean, summary?: string): Block => ({ kind: 'section', heading, fold: { open, ...(summary ? { summary } : {}) }, blocks });
const bullets = (items: string[]): Block => ({ kind: 'list', items: items.map((text) => ({ text })) });

function firstOpen(items: ActionItem[], today: string): ActionItem | undefined {
  const rank = (i: ActionItem) => (i.done ? 9 : i.due && i.due.slice(0, 10) < today ? 0 : i.due?.slice(0, 10) === today ? 1 : i.due ? 2 : 3);
  return [...items].filter((i) => !i.done).sort((a, b) => rank(a) - rank(b) || (a.due ?? '9').localeCompare(b.due ?? '9'))[0];
}
function whenText(i: ActionItem, today: string): string {
  if (!i.due) return '';
  const d = i.due.slice(0, 10);
  return d < today ? ' (overdue)' : d === today ? i18nT(' (due today)') : i18nT(" (by {0})", shortDate(d, today));
}
const late = (i: ActionItem, today: string) => !i.done && Boolean(i.due) && i.due!.slice(0, 10) <= today;

/** Two minutes before a meeting: what to get out of it, what is missing, what you owe the room, what to say. */
const meetingPrep: Builder = {
  label: 'Meeting prep',
  task: 'prepare_meeting',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const meeting = str(data.meeting, 'data.meeting');
    const dn = typeof data.decision_needed === 'string' ? { ask: data.decision_needed } : (data.decision_needed && typeof data.decision_needed === 'object' ? (data.decision_needed as Record<string, unknown>) : {});
    const ask = optStr(dn.ask);
    const pre = optArray(data.pre_reads, 'data.pre_reads').map((raw, i) => { const r = asRecord(raw, `data.pre_reads[${i}]`); return { label: optStr(r.label) ?? 'Pre-read', status: optStr(r.status) ?? 'ready', href: optStr(r.href) }; });
    const missing = pre.filter((p) => p.status === 'not_arrived');
    const owe = readActions(data.open_items ?? data.you_owe, 'data.open_items');
    const talk = [...list(data.bring, 'data.bring'), ...list(data.say, 'data.say'), ...list(data.ask_them ?? data.questions, 'data.ask_them').map((q) => i18nT("Ask: {0}", q))];
    const blocks: Block[] = [];
    if (ask) blocks.push(section(i18nT('Decision in the room'), [{ kind: 'note', label: i18nT('Decision'), alert: true, text: `${strip(ask)}.${optStr(dn.owner) ? i18nT(" Decided by {0}.", optStr(dn.owner)) : ''}${optStr(dn.by) && DATE.test(optStr(dn.by)!) ? i18nT(" Needed by {0}.", shortDate(optStr(dn.by)!, today)) : ''}` }], true));
    if (pre.length) blocks.push(section('Pre-reads', [{ kind: 'grid', wide: true, lead: true, columns: [{ label: 'Read' }, { label: i18nT('Status') }], rows: pre.map((p) => ({ alert: p.status === 'not_arrived', cells: [{ text: p.label, href: p.href }, { text: p.status === 'not_arrived' ? i18nT('Not arrived yet') : p.status === 'none' ? i18nT('None sent') : i18nT('Ready'), pill: p.status === 'not_arrived' ? 'alert' : 'plain' }] })) }], missing.length > 0));
    if (owe.items.length) blocks.push(section(i18nT('What you owe people in the room'), [{ kind: 'actions', items: owe.items, today, live: true }], owe.items.some((i) => late(i, today))));
    if (talk.length) blocks.push(section(i18nT('Your talking points'), [{ kind: 'draft', label: i18nT('Talking points'), text: talk.map((t) => `• ${t}`).join('\n') }], true));
    const who = optArray(data.with, 'data.with').map((w) => (typeof w === 'string' ? w : [textOf(w, ['name']), textOf(w, ['role']), textOf(w, ['note'])].filter(Boolean).join(', '))).filter(Boolean);
    if (who.length) blocks.push(section(i18nT('Who is there'), [bullets(who)], false, plural(who.length, 'person', 'people')));
    const context = list(data.context, 'data.context');
    if (context.length) blocks.push(section(i18nT('Background'), [bullets(context)], false));
    // One section for every open question, so the accent marks it once.
    const unknowns = optArray(data.unknowns, 'data.unknowns').map((raw, i) => {
      const u = asRecord(raw, `data.unknowns[${i}]`);
      return { kind: 'note' as const, label: i18nT('Not known'), alert: true, text: `${str(u.question, `data.unknowns[${i}].question`)}${optStr(u.would_settle) ? i18nT(" What would settle it: {0}", optStr(u.would_settle)) : ''}` };
    });
    if (unknowns.length) blocks.push(section(i18nT('Not known'), unknowns, true));
    const due = firstOpen(owe.items, today);
    const parts = [ask ? i18nT("Go in to get a decision: {0}.", strip(ask)) : optStr(data.purpose) ? i18nT("Goal: {0}.", strip(optStr(data.purpose)!)) : '',
      missing.length ? i18nT("Pre-read not arrived: {0}.", missing[0].label) : '',
      due && late(due, today) ? i18nT("You owe: {0}{1}.", strip(due.text), whenText(due, today)) : ''].filter(Boolean);
    const when = optStr(data.when);
    return {
      title: i18nT("Prep: {0}{1}", meeting, when && DATE.test(when) ? `, ${shortDate(when, today)}${when.length > 11 ? ` ${when.slice(11, 16)}` : ''}` : ''),
      lead: parts.join(' ') || i18nT('Nothing to prepare beyond the talking points below.'),
      leadAlert: Boolean(missing.length || (due && late(due, today))),
      blocks, summary: i18nT("Meeting prep, {0}", meeting), modelOnly: owe.modelOnly,
      clean: !ask && !missing.length && !(due && late(due, today)),
    };
  },
};

/** Right after a meeting: decisions as said, actions to add to your list, a follow-up you send. */
const meetingClose: Builder = {
  label: 'After the meeting',
  task: 'prepare_meeting',
  autoSave: true,
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const meeting = str(data.meeting, 'data.meeting');
    const decisions = optArray(data.decisions, 'data.decisions').map((raw) => (typeof raw === 'string' ? raw : `${textOf(raw, ['decision', 'text'])}${textOf(raw, ['decided_by']) ? i18nT(" (decided by {0})", textOf(raw, ['decided_by'])) : ''}${textOf(raw, ['basis']) ? `. Basis: ${textOf(raw, ['basis'])}` : ''}`)).filter(Boolean);
    const acts = readActions(data.actions, 'data.actions');
    const fuRaw = typeof data.follow_up === 'string' ? { body: data.follow_up } : (data.follow_up && typeof data.follow_up === 'object' ? (data.follow_up as Record<string, unknown>) : {});
    const body = optStr(fuRaw.body);
    const blocks: Block[] = [];
    if (decisions.length) blocks.push(section(i18nT('Decided'), [bullets(decisions)], true));
    if (acts.items.length) {
      const mine = acts.items.filter((i) => !i.owner || /^(you|me)$/i.test(i.owner)).length;
      blocks.push(section(i18nT('Actions'), [{ kind: 'actions', items: acts.items, today, live: true }], true, `${mine} yours, ${acts.items.length - mine} others'`));
    }
    if (body) blocks.push(section(i18nT('Follow-up to send'), [{ kind: 'draft', mail: true, label: i18nT('Follow-up email'), to: optStr(fuRaw.to), subject: optStr(fuRaw.subject) ?? i18nT("Follow-up: {0}", meeting), text: body }], true));
    const open = list(data.open_questions, 'data.open_questions');
    if (open.length) blocks.push(section(i18nT('Still open'), [bullets(open)], true));
    const parked = list(data.parked, 'data.parked');
    if (parked.length) blocks.push(section(i18nT('Parked'), [bullets(parked)], false));
    const missed = list(data.not_captured, 'data.not_captured');
    if (missed.length) blocks.push(section(i18nT('Not in the notes'), [bullets(missed)], false));
    const n = acts.items.length;
    const next = n && body ? i18nT('Add the actions to your list, then send the follow-up.') : n ? i18nT('Add the actions to your list.') : body ? i18nT('Send the follow-up.') : '';
    const held = optStr(data.held_on);
    return {
      title: `${meeting}: decisions and actions${held && DATE.test(held) ? `, ${shortDate(held, today)}` : ''}`,
      lead: `${plural(decisions.length, 'decision')} and ${plural(n, 'action')}. ${next}`.trim(),
      leadAlert: n > 0 || Boolean(body), blocks, summary: i18nT("After the meeting, {0}", meeting), modelOnly: acts.modelOnly, clean: !n && !body,
    };
  },
};

/** A document someone sent: what it asks of you and by when, the few points that matter, questions back. */
const readingBrief: Builder = {
  label: 'Reading brief',
  task: 'summarize_sources',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const doc = typeof data.document === 'string' ? { title: data.document } : asRecord(data.document, 'data.document');
    const title = str(doc.title, 'data.document.title');
    const from = optStr(doc.from);
    const asks = readActions((optArray(data.asks, 'data.asks')).map((raw) => (raw && typeof raw === 'object' ? { counterparty: from, ...(raw), source: (raw as Record<string, unknown>).source ?? (raw as Record<string, unknown>).where } : raw)), 'data.asks');
    const says = optArray(data.says, 'data.says').map((raw) => (typeof raw === 'string' ? raw : `${textOf(raw, ['point', 'text'])}${textOf(raw, ['where']) ? ` (${textOf(raw, ['where'])})` : ''}`)).filter(Boolean);
    const changed = optArray(data.changed, 'data.changed').map((raw) => (typeof raw === 'string' ? raw : `${textOf(raw, ['what', 'text'])}${textOf(raw, ['where']) ? ` (${textOf(raw, ['where'])})` : ''}`)).filter(Boolean);
    const questions = list(data.questions, 'data.questions');
    const unclear = list(data.unclear, 'data.unclear');
    const coverage = data.coverage && typeof data.coverage === 'object' ? (data.coverage as Record<string, unknown>) : {};
    const notRead = optStr(coverage.not_read);
    const blocks: Block[] = [];
    if (notRead) blocks.push({ kind: 'note', label: i18nT('Not read'), alert: true, text: `${notRead}. Anything asked there is not on this page.` });
    if (asks.items.length) blocks.push(section(i18nT('What it asks of you'), [{ kind: 'actions', items: asks.items, today, live: true }], true));
    if (says.length) blocks.push(section(i18nT('What it says'), [bullets(says.slice(0, 5))], !asks.items.length, plural(Math.min(says.length, 5), 'point')));
    if (changed.length) blocks.push(section(i18nT('Changed since the last version'), [bullets(changed)], true));
    if (questions.length) blocks.push(section(i18nT('Questions to send back'), [{ kind: 'draft', mail: true, label: i18nT('Questions'), to: optStr(doc.from_email), subject: i18nT("Questions on {0}", title), text: questions.map((q, i) => `${i + 1}. ${q}`).join('\n') }], false, plural(questions.length, 'question')));
    const dates = optArray(data.deadlines, 'data.deadlines').map((raw) => asRecord(raw, 'data.deadlines[]')).filter((d) => typeof d.date === 'string' && DATE.test(d.date));
    if (dates.length) blocks.push(section(i18nT('Dates in it'), [bullets(dates.map((d) => `${shortDate(String(d.date), today)}: ${textOf(d, ['label', 'text'])}`))], false));
    if (unclear.length) blocks.push(section(i18nT('Unclear or missing'), [bullets(unclear)], true));
    const first = firstOpen(asks.items, today);
    const lead = first
      ? i18nT("It asks you to {0}{1}{2}.{3}", first.text.charAt(0).toLowerCase(), strip(first.text.slice(1)), whenText(first, today), asks.items.length > 1 ? i18nT(" {0} below.", plural(asks.items.length - 1, 'more ask')) : '')
      : optStr(data.bottom_line) ?? i18nT('It asks nothing of you. Points worth knowing are below.');
    const meta = [from && `from ${from}`, optStr(doc.received) && DATE.test(optStr(doc.received)!) ? shortDate(optStr(doc.received)!, today) : '', optStr(doc.version)].filter(Boolean).join(', ');
    return {
      title: `${title}${meta ? ` (${meta})` : ''}`,
      lead, leadAlert: Boolean(first && late(first, today)) || Boolean(notRead),
      blocks, summary: i18nT("Reading brief, {0}", title), modelOnly: asks.modelOnly, clean: !asks.items.length && !changed.length,
      ...(first && optStr(data.bottom_line) ? { basisNote: i18nT("Bottom line: {0}", optStr(data.bottom_line)) } : {}),
    };
  },
};

// ---------------------------------------------------------------------------
// The suite's own page types, so a page spec written for kw_render.py renders here too.
// ---------------------------------------------------------------------------

const brief: Builder = {
  label: 'Brief',
  task: 'decide',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const blocks: Block[] = [];
    const dn = data.decision_needed && typeof data.decision_needed === 'object' ? (data.decision_needed as Record<string, unknown>) : undefined;
    if (dn) blocks.push({ kind: 'note', label: i18nT('Decision needed'), alert: true, text: `${strip(textOf(dn, ['ask']))}${optStr(dn.by) && DATE.test(optStr(dn.by)!) ? ` by ${shortDate(optStr(dn.by)!, today)}` : ''}.${optStr(dn.owner) ? i18nT(" Owner: {0}.", optStr(dn.owner)) : ''}` });
    const options = optArray(data.options, 'data.options').map((raw, i) => asRecord(raw, `data.options[${i}]`));
    if (options.length) blocks.push(section(i18nT('Options'), options.map((o) => ({ kind: 'note' as const, label: `${textOf(o, ['name'])}${o.recommended ? ' (recommended)' : ''}`, text: [textOf(o, ['summary']), optStrings(o.pros, 'pros').length ? i18nT("For: {0}", optStrings(o.pros, 'pros').join('; ')) : '', optStrings(o.cons, 'cons').length ? i18nT("Against: {0}", optStrings(o.cons, 'cons').join('; ')) : ''].filter(Boolean).join('\n') || '—' })), Boolean(dn)));
    const context = list(data.context, 'data.context');
    if (context.length) blocks.push(section(i18nT('What you need to know'), [bullets(context)], false));
    const risks = optArray(data.risks, 'data.risks').map((raw, i) => asRecord(raw, `data.risks[${i}]`));
    if (risks.length) blocks.push(section(i18nT('Risks'), [{ kind: 'grid', wide: true, columns: [{ label: i18nT('Risk') }, { label: i18nT('Likelihood') }, { label: i18nT('Impact') }, { label: i18nT('Mitigation') }], rows: risks.map((r) => ({ alert: r.flag === true, cells: [textOf(r, ['text']), textOf(r, ['likelihood']), textOf(r, ['impact']), textOf(r, ['mitigation'])] })) }], risks.some((r) => r.flag === true)));
    const next = readActions(data.next_steps, 'data.next_steps');
    if (next.items.length) blocks.push(section(i18nT('Next steps'), [{ kind: 'actions', items: next.items, today, live: true }], false));
    return { title: optStr(data.title) ?? i18nT('Brief'), lead: optStr(data.bottom_line) ?? (dn ? i18nT("Decision needed: {0}", textOf(dn, ['ask'])) : i18nT('Brief below.')), leadAlert: Boolean(dn), blocks, summary: i18nT('Brief'), modelOnly: next.modelOnly };
  },
};

const supportCase: Builder = {
  label: 'Support case',
  task: 'other',
  build(data) {
    const req = data.request && typeof data.request === 'object' ? (data.request as Record<string, unknown>) : {};
    const blocks: Block[] = [];
    const reply = optStr(data.reply);
    if (reply) blocks.push(section(i18nT('Reply to send'), [{ kind: 'draft', mail: true, label: i18nT('Reply'), to: optStr(req.from_email), text: reply }], true));
    blocks.push(section(i18nT('The request'), [{ kind: 'facts', items: [{ label: i18nT('From'), value: optStr(req.from) ?? 'requester' }, { label: i18nT('Received'), value: optStr(req.received) ?? 'not recorded' }, { label: i18nT('Channel'), value: optStr(req.channel) ?? 'not recorded' }] }, ...(optStr(req.summary) ? [{ kind: 'note' as const, text: optStr(req.summary)! }] : [])], !reply));
    const missing = list(data.missing, 'data.missing');
    if (missing.length) blocks.push(section(i18nT('Missing before this can be resolved'), [bullets(missing)], true));
    const esc = data.escalate && typeof data.escalate === 'object' ? (data.escalate as Record<string, unknown>) : undefined;
    if (esc) blocks.push({ kind: 'note', label: i18nT('Escalate'), alert: true, text: i18nT("To {0}: {1}", textOf(esc, ['to']) || '?', textOf(esc, ['why'])) });
    const refs = list(data.policy_refs, 'data.policy_refs');
    if (refs.length) blocks.push(section(i18nT('Policies and answers used'), [bullets(refs)], false));
    return { title: optStr(data.title) ?? i18nT("Request from {0}", optStr(req.from) ?? 'requester'), lead: optStr(data.next_step) ?? (reply ? i18nT('Check the reply, then send it.') : i18nT('Fill the missing details before replying.')), leadAlert: Boolean(esc || missing.length), blocks, summary: i18nT('Support case'), modelOnly: 0 };
  },
};

const handoff: Builder = {
  label: 'Handoff',
  task: 'other',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const blocks: Block[] = [];
    const pending = list(data.decisions_pending, 'data.decisions_pending');
    if (pending.length) blocks.push(section(i18nT('Decisions waiting'), [bullets(pending)], true));
    const open = readActions(data.open_items, 'data.open_items');
    if (open.items.length) blocks.push(section(i18nT('Open work'), [{ kind: 'actions', items: open.items, today, live: true }], true));
    const watch = list(data.watch, 'data.watch');
    if (watch.length) blocks.push(section(i18nT('Watch for'), [bullets(watch)], false));
    const contacts = optArray(data.contacts, 'data.contacts').map((raw, i) => asRecord(raw, `data.contacts[${i}]`));
    if (contacts.length) blocks.push(section(i18nT('Who to ask'), [{ kind: 'grid', wide: true, columns: [{ label: i18nT('Who') }, { label: i18nT('For') }, { label: i18nT('How') }], rows: contacts.map((c) => ({ cells: [textOf(c, ['name']), textOf(c, ['for']), textOf(c, ['how'])] })) }], false));
    const first = firstOpen(open.items, today);
    return { title: optStr(data.title) ?? i18nT("Handoff from {0} to {1}", optStr(data.from) ?? '?', optStr(data.to) ?? '?'), lead: first ? i18nT("First: {0}{1}.", strip(first.text), whenText(first, today)) : pending.length ? i18nT("Decide first: {0}", pending[0]) : i18nT('Nothing open to hand off.'), leadAlert: Boolean(first && late(first, today)) || pending.length > 0, blocks, summary: i18nT('Handoff'), modelOnly: open.modelOnly };
  },
};

registerArtifactBuilder('meeting-prep', meetingPrep);
registerArtifactBuilder('meeting-close', meetingClose);
registerArtifactBuilder('reading-brief', readingBrief);
registerArtifactBuilder('brief', brief);
registerArtifactBuilder('support-case', supportCase);
registerArtifactBuilder('handoff', handoff);

export const CORE_TASK_ARTIFACT_TYPES = ['meeting-prep', 'meeting-close', 'reading-brief', 'brief', 'support-case', 'handoff'];
export { ArtifactError };
