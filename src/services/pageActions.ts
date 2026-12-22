import { t as i18nT } from '../i18n/t';
/**
 * The buttons on a page's own rows, added by Marginalia when it shows the
 * page: Done, Move date, Hand off, Add to my list, Undo, and Copy / Open in
 * email on drafts. The page itself carries only data (viz.ts writes
 * data-kw on live rows and data-kw-draft on drafts), so a saved or exported
 * copy stays a plain page with nothing that pretends to work.
 *
 * For a person who doubts AI output, the row says what the record says now
 * (not what the agent wrote earlier), every change can be undone, and
 * nothing is ever sent: drafts are copied or opened in their own email app.
 *
 * Browser-only (no Node imports): it runs against the preview frame's
 * document and is tested in Chromium (test/pageActions.test.mjs).
 */

/** h: the row's file or link, opened by the system's default app; p: the day the work is planned for; w: waiting on the owner. */
export interface PageRow { k: string; t: string; o?: string; d?: string; c?: string; e?: string; x?: boolean; r?: string; s?: string; h?: string; p?: string; w?: boolean }
export interface LiveRecord { id: string; status: string; due?: string | null; owner: string; updated_at: string }
export type RowAction = 'complete' | 'move' | 'reassign' | 'reopen' | 'track' | 'accept' | 'done_new';
export interface ActResult { record: LiveRecord; note: string; undo?: () => Promise<ActResult> }

export interface PageActionHost {
  /** Current records for these rows (by record id, or the id a tracked row gets). Missing means not in the person's list. */
  lookup(rows: PageRow[]): Promise<Map<string, LiveRecord>>;
  /** Do it, or throw an Error whose message the person can act on. `seen` is the record as this row last showed it. */
  act(row: PageRow, action: RowAction, value: string | undefined, seen: LiveRecord | undefined): Promise<ActResult>;
  copy(text: string): Promise<void>;
  openMail(to: string, subject: string, body: string): void;
  /** Opens a one-hour hold for this row in the system's default calendar app; books nothing. */
  holdTime?(row: PageRow): void;
  /** Opens the row's file or link with the system's default app. */
  openLink?(href: string): void;
  /** Puts a question about the row in Marginalia's chat box; the person sends it. */
  ask?(prompt: string): void;
  /** Keeps the person's answer as a routing rule (routingRules.ts), so the page never asks it again. Returns what to tell them. */
  saveRule?(rule: { kind: string; value: string; effect: string }): Promise<string>;
  /** Keeps a page choice (Not this time, today's one thing) so the next page honours it. */
  saveChoice?(kind: 'declined' | 'one_thing', value: string): Promise<string>;
  /** Saves the person's confirmed addresses (on this device and in the suite profile). */
  saveIdentity?(emails: string[]): Promise<string>;
}

/** What a page button does (viz.ts doButton): open the original, put a request in chat, draft mail, keep an answer as a rule, hold time. */
export type DoPayload =
  | { do: 'open'; href: string }
  | { do: 'ask'; prompt: string }
  | { do: 'mail'; to?: string; subject?: string; body?: string }
  | { do: 'choice'; kind: 'declined' | 'one_thing'; value: string }
  | { do: 'identity'; emails: string[] }
  | { do: 'rule'; rule: { kind: string; value: string; effect: string }; track?: PageRow; done?: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : '');

export function wirePageActions(doc: Document, host: PageActionHost): { rows: number; drafts: number } {
  doc.documentElement.setAttribute('data-kw-live', '');
  const button = (label: string, onClick: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'mv-kwb';
    b.textContent = label;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  };
  const note = (text: string, alert = false) => {
    const s = doc.createElement('span');
    s.className = `mv-kw-note${alert ? ' alert' : ''}`;
    s.textContent = text;
    return s;
  };

  // A short message the person may want to send after acting on a row. Fixed wording, never AI text, and
  // it only opens in their own email app: they edit it, send it or close it.
  const isMine = (owner?: string) => !owner || /^(me|you|i|myself)$/i.test(owner.trim());
  const firstName = (who: string) => (/@/.test(who) ? '' : who.trim().split(/\s+/)[0]);
  const hi = (who: string) => (firstName(who) ? i18nT("Hi {0},", firstName(who)) : 'Hi,');
  const quote = (t: string) => `“${t.trim().replace(/[.\s]+$/, '')}”`;
  type Suggestion = { label: string; to: string; subject: string; body: string };
  const suggestion = (kind: 'remind' | 'moved' | 'handed' | 'done', row: PageRow, who: string, when?: string | null): Suggestion | undefined => {
    if (!who || who === 'not recorded' || isMine(who)) return undefined;
    const to = /@/.test(who) ? who : row.e ?? '';
    const name = firstName(who) || who;
    const on = when ? ` ${day(when)}` : '';
    switch (kind) {
      case 'remind': return { label: i18nT("Remind {0}", name), to, subject: i18nT("Checking on: {0}", row.t), body: `${hi(who)}\n\nChecking on ${quote(row.t)}${when ? `, due${on}` : ''}. Is it still on track? If something is in the way, tell me and I'll help.\n\nThanks` };
      case 'moved': return { label: i18nT("Tell {0}", name), to, subject: i18nT("New date: {0}", row.t), body: `${hi(who)}\n\nI need to move ${quote(row.t)} to${on}. Let me know if that causes a problem.\n\nThanks` };
      case 'handed': return { label: i18nT("Ask {0}", name), to, subject: i18nT("Can you take this: {0}", row.t), body: `${hi(who)}\n\nCould you take ${quote(row.t)}${when ? `? It is due${on}` : ''}? If you can't, reply and I'll find another way.\n\nThanks` };
      case 'done': return { label: i18nT("Tell {0} it's done", name), to, subject: i18nT("Done: {0}", row.t), body: `${hi(who)}\n\n${quote(row.t)} is done.\n\nThanks` };
    }
  };
  // Hold time, Open and Ask Marginalia sit behind one More button so a row stays short; each only hands the row to the host.
  const more = (row: PageRow): HTMLElement | null => {
    const offers: [string, () => void][] = [];
    if (host.holdTime && (row.d || row.p)) offers.push([i18nT('Hold time'), () => host.holdTime!(row)]);
    if (host.openLink && row.h) offers.push([i18nT('Open'), () => host.openLink!(row.h!)]);
    if (host.ask) offers.push([i18nT('Ask Marginalia'), () => host.ask!(i18nT("About \"{0}\"{1}{2}: ", row.t, row.o && !isMine(row.o) ? ` (${row.o})` : '', row.d ? i18nT(", due {0}", day(row.d)) : ''))]);
    if (!offers.length) return null;
    const wrap = doc.createElement('span');
    const panel = doc.createElement('span');
    panel.className = 'mv-kw-more';
    panel.hidden = true;
    for (const [label, run] of offers) panel.appendChild(button(label, run));
    const toggle = button(i18nT('More'), () => { panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden)); });
    toggle.setAttribute('aria-expanded', 'false');
    wrap.append(toggle, panel);
    return wrap;
  };
  const mailButton = (s: Suggestion) => {
    const b = button(s.label, () => host.openMail(s.to, s.subject, s.body));
    b.title = i18nT('Opens a short message in your email app. You read it, change it and send it.');
    return b;
  };
  const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  // Drafts: whole text, Copy, and Open in email for messages. Never sent from here.
  const drafts = Array.from(doc.querySelectorAll<HTMLElement>('[data-kw-draft]'));
  for (const d of drafts) {
    const ctl = d.querySelector('.mv-draft-ctl, .draft-ctl');
    const text = d.querySelector('.mv-draft-text, .draft-text')?.textContent ?? '';
    if (!ctl || ctl.querySelector('.mv-kwb')) continue;
    const copy = button(i18nT('Copy'), () => { void host.copy(text).then(() => { copy.textContent = i18nT('Copied'); setTimeout(() => { copy.textContent = i18nT('Copy'); }, 1500); }, () => { copy.textContent = i18nT('Could not copy'); }); });
    // A page that already has its own Copy button keeps it; only the email button is added.
    if (!ctl.querySelector('button.copy')) ctl.appendChild(copy);
    const to = d.getAttribute('data-to') ?? '';
    const address = /^[^@\s<>"']+@[^@\s<>"']+$/.test(to) ? to : '';
    if (address || d.hasAttribute('data-kw-mail')) {
      const open = button(i18nT('Open in email'), () => host.openMail(address, d.getAttribute('data-subject') ?? '', text));
      open.title = address ? i18nT('Opens this message in your email app. Nothing is sent until you press Send.') : i18nT('Opens this message in your email app; add who it goes to there. Nothing is sent until you press Send.');
      ctl.appendChild(open);
    }
  }

  const rows: { el: HTMLElement; row: PageRow }[] = [];
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-kw]'))) {
    try { rows.push({ el, row: JSON.parse(el.getAttribute('data-kw') ?? '') as PageRow }); } catch { /* not a row this code made */ }
  }
  // Page buttons: every answer and next step is one click, through the host (default apps, chat, the work-state file).
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-kw-do]'))) {
    let p: DoPayload;
    try { p = JSON.parse(el.getAttribute('data-kw-do') ?? '') as DoPayload; } catch { continue; }
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      const say = (text: string, alert = false) => { const n = note(text, alert); el.replaceWith(n); };
      if (p.do === 'open') { if (host.openLink) host.openLink(p.href); else say(i18nT('Open the link from the source line.')); }
      else if (p.do === 'ask') { if (host.ask) { host.ask(p.prompt); el.classList.add('mv-do-sent'); } else void host.copy(p.prompt).then(() => say(i18nT('Copied. Paste it into chat.'))); }
      else if (p.do === 'mail') host.openMail(p.to ?? '', p.subject ?? '', p.body ?? '');
      else if (p.do === 'choice' || p.do === 'identity') {
        const run = p.do === 'choice' ? host.saveChoice?.(p.kind, p.value) : host.saveIdentity?.(p.emails);
        if (!run) { say(i18nT('Answer in chat; this page cannot save answers here.'), true); return; }
        const group = el.closest('.mv-q, .mv-row-act, .mv-identity');
        group?.querySelectorAll('button').forEach((b) => { (b).disabled = true; });
        run.then((msg) => { (group?.querySelector('.mv-q-opts') ?? el).replaceWith(note(msg)); }, (e: Error) => { group?.querySelectorAll('button').forEach((b) => { (b).disabled = false; }); say(e.message, true); });
      }
      else if (p.do === 'rule') {
        if (!host.saveRule) { say(i18nT('Answer in chat; this page cannot save answers here.'), true); return; }
        const group = el.closest('.mv-q');
        group?.querySelectorAll('button').forEach((b) => { (b).disabled = true; });
        host.saveRule(p.rule).then(async (msg) => {
          let extra = '';
          if (p.track) { try { const r = await host.act(p.track, 'track', undefined, undefined); extra = ` ${r.note}`; } catch (e) { extra = i18nT(" Not added to your list: {0}", (e as Error).message); } }
          group?.querySelector('.mv-q-opts')?.replaceWith(note(`${p.done ?? msg}${extra}`));
        }, (e: Error) => { group?.querySelectorAll('button').forEach((b) => { (b).disabled = false; }); say(e.message, true); });
      }
    });
  }
  // Links to originals open in their default app through the host, not inside the page.
  if (host.openLink) for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[data-kw-open]'))) a.addEventListener('click', (ev) => { ev.preventDefault(); host.openLink!(a.getAttribute('href') ?? ''); });
  if (!rows.length) return { rows: 0, drafts: drafts.length };

  const paint = (el: HTMLElement, row: PageRow, rec: LiveRecord | undefined, message?: { text: string; alert?: boolean; undo?: () => Promise<ActResult>; suggest?: Suggestion }) => {
    const ctl = el.querySelector('.mv-act-ctl, .act-ctl');
    if (!ctl) return;
    ctl.replaceChildren();
    // The shared item row keeps Done at the front; Move date and Hand off sit under More.
    const front = el.querySelector('.mv-row-done');
    front?.querySelectorAll('button').forEach((x) => x.remove());
    // A done row stops claiming to be overdue; Undo or Reopen brings the alert back.
    if (!el.hasAttribute('data-kw-alert')) el.setAttribute('data-kw-alert', el.classList.contains('alert') ? '1' : '0');
    el.classList.toggle('alert', el.getAttribute('data-kw-alert') === '1' && rec?.status !== 'completed' && rec?.status !== 'cancelled');
    el.classList.remove('mv-changed', 'mv-done-now');
    const run = (action: RowAction, value?: string) => {
      ctl.replaceChildren(note('Saving…'));
      host.act(row, action, value, rec).then(
        (res) => {
          if (res.record) row.r = res.record.id;
          const who = action === 'reassign' ? value ?? '' : row.c ?? '';
          const suggest = action === 'move' ? suggestion('moved', row, who, value) : action === 'reassign' ? suggestion('handed', row, who, res.record?.due ?? row.d) : action === 'complete' || action === 'done_new' ? suggestion('done', row, who) : undefined;
          paint(el, row, res.record, { text: res.note, undo: res.undo, suggest });
        },
        (err: Error & { record?: LiveRecord }) => { paint(el, row, err.record ?? rec, { text: err.message, alert: true }); },
      );
    };
    const ask = (type: 'date' | 'text', placeholder: string, action: RowAction, initial = '') => {
      ctl.replaceChildren();
      const input = doc.createElement('input');
      input.type = type;
      input.placeholder = placeholder;
      input.value = initial;
      input.setAttribute('aria-label', placeholder || i18nT('New date'));
      const save = button(i18nT('Save'), () => { if (input.value.trim()) run(action, input.value.trim()); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save.click(); if (e.key === 'Escape') paint(el, row, rec); });
      ctl.append(input, save, button(i18nT('Cancel'), () => paint(el, row, rec)));
      input.focus();
    };
    if (message) {
      ctl.appendChild(note(message.text, message.alert));
      if (message.suggest) ctl.appendChild(mailButton(message.suggest));
      if (message.undo) {
        const undo = message.undo;
        ctl.appendChild(button(i18nT('Undo'), () => { ctl.replaceChildren(note('Undoing…')); undo().then((res) => paint(el, row, res.record, { text: res.note }), (err: Error) => paint(el, row, rec, { text: err.message, alert: true })); }));
        el.classList.add('mv-changed');
        if (rec?.status === 'completed') el.classList.add('mv-done-now');
        return;
      }
    }
    if (!rec) {
      if (row.r && !message) ctl.appendChild(note(i18nT('Not found in your list.')));
      ctl.append(button('Done', () => run('done_new')), button(i18nT('Add to my list'), () => run('track')));
      const late = row.w || (row.d && row.d <= localToday()) ? suggestion('remind', row, row.o ?? '', row.d) : undefined;
      if (late) ctl.appendChild(mailButton(late));
      const extra = more(row);
      if (extra) ctl.appendChild(extra);
      return;
    }
    if (rec.status === 'completed' || rec.status === 'cancelled' || rec.status === 'superseded') {
      if (!message) ctl.appendChild(note(rec.status === 'completed' ? i18nT('Done in your list.') : i18nT('Closed in your list.')));
      el.classList.add('mv-changed');
      if (rec.status === 'completed') el.classList.add('mv-done-now');
      ctl.appendChild(button(i18nT('Reopen'), () => run('reopen')));
      return;
    }
    if (!message) {
      const changed = [rec.due && rec.due !== row.d ? `now due ${day(rec.due)}` : '', rec.owner && row.o && rec.owner !== row.o ? `now with ${rec.owner}` : ''].filter(Boolean);
      if (changed.length) ctl.appendChild(note(i18nT("In your list: {0}.", changed.join(', '))));
    }
    if (rec.status === 'requested') ctl.appendChild(button(i18nT('Accept'), () => run('accept')));
    else ctl.appendChild(button('Done', () => run('complete')));
    // Owed to the person and late, or something they are waiting on: the useful next step is often a nudge, which they send.
    const due = rec.due ?? row.d;
    const owner = rec.owner || row.o || '';
    const nudge = row.w || (due && String(due).slice(0, 10) <= localToday()) ? suggestion('remind', row, owner, due) : undefined;
    if (nudge) ctl.appendChild(mailButton(nudge));
    ctl.append(button(i18nT('Move date'), () => ask('date', '', 'move', rec.due?.slice(0, 10) ?? row.d ?? '')), button(i18nT('Hand off'), () => ask('text', i18nT('Who takes it'), 'reassign')));
    const extra = more(row);
    // Inside the item row's own More menu, its offers sit flat: one More, not a More inside a More.
    if (extra) { if (front) { const panel = extra.querySelector('.mv-kw-more'); if (panel) ctl.append(...Array.from(panel.children)); } else ctl.appendChild(extra); }
    const done = Array.from(ctl.querySelectorAll('button')).find((x) => /^(Done|Accept)$/.test(x.textContent ?? ''));
    if (front && done) front.appendChild(done);
  };

  void host.lookup(rows.map((r) => r.row)).then(
    (live) => { for (const { el, row } of rows) paint(el, row, live.get(row.r ?? '') ?? live.get(`trk-${row.k.replace(/^t-/, '')}`)); },
    (err: Error) => { for (const { el } of rows) { const ctl = el.querySelector('.mv-act-ctl, .act-ctl'); ctl?.replaceChildren(note(i18nT("Your list could not be read: {0}", err.message), true)); } },
  );
  return { rows: rows.length, drafts: drafts.length };
}
