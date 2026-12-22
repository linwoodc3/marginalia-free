import { savePageChoice, saveRoutingRule } from './routingRules';
import type { RoutingRule } from './routing';
import { nowWithOffset } from './obligationStore';
import { loadObligations, pageEvent, saveObligationEvent, trackedId, type ObligationRecord, type PageAction } from './obligationStore';
import type { ActResult, LiveRecord, PageActionHost, PageRow, RowAction } from './pageActions';

import { t } from '../i18n/t';
/**
 * What the buttons on a page do in Marginalia: read and write the person's
 * obligations file directly (obligationStore.ts). Works the same whichever
 * agent runtime is in use, and with none running.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : 'no date');
const live = (r: ObligationRecord): LiveRecord => ({ id: r.id, status: r.status, due: r.due ?? null, owner: r.owner, updated_at: r.updated_at });

export interface ObligationHostOptions {
  /** Absolute path of the obligations file. */
  file: string;
  /** The page's title: the evidence each change names. */
  page: string;
  copy: (text: string) => Promise<void>;
  openMail: (to: string, subject: string, body: string) => void;
  /** Hold time, Open and Ask Marginalia (pageActions.ts); the caller opens default apps. */
  holdTime?: PageActionHost['holdTime'];
  openLink?: PageActionHost['openLink'];
  ask?: PageActionHost['ask'];
  saveIdentity?: PageActionHost['saveIdentity'];
}

export function createObligationHost(opts: ObligationHostOptions): PageActionHost {
  const idOf = (row: PageRow) => row.r ?? trackedId(row);
  const apply = async (row: PageRow, action: PageAction, value?: string) => {
    let rec: ObligationRecord | undefined;
    for (const event of pageEvent(row, action, opts.page, value)) rec = (await saveObligationEvent(opts.file, event)).record;
    return rec!;
  };
  const host: PageActionHost = {
    async lookup(rows) {
      const state = await loadObligations(opts.file);
      const out = new Map<string, LiveRecord>();
      for (const row of rows) for (const id of [row.r, trackedId(row)]) if (id && state.records[id]) out.set(id, live(state.records[id]));
      return out;
    },
    async act(row, action: RowAction, value, seen): Promise<ActResult> {
      const state = await loadObligations(opts.file);
      const current = state.records[idOf(row)];
      if (seen && current && current.updated_at !== seen.updated_at) {
        const err = new Error(t("Changed in your list since this page showed it: now {0}. Nothing was overwritten; check it and try again.", current.status === 'completed' ? 'done' : t("due {0}, with {1}", day(current.due), current.owner))) as Error & { record?: LiveRecord };
        err.record = live(current);
        throw err;
      }
      if ((action === 'track' || action === 'done_new') && current) {
        const err = new Error(t('Already in your list.')) as Error & { record?: LiveRecord };
        err.record = live(current);
        throw err;
      }
      const before = current;
      try {
        const rec = await apply(row, action, value);
        const undo = (): Promise<ActResult> | undefined => {
          const back: Record<string, [PageAction, string?] | undefined> = {
            complete: ['reopen'], done_new: ['cancel'], reopen: ['complete'], track: ['cancel'],
            move: before?.due ? ['move', String(before.due).slice(0, 10)] : undefined,
            reassign: before ? ['reassign', before.owner] : undefined,
          };
          const step = back[action];
          if (!step) return undefined;
          return (async () => {
            // done_new created and completed the record: reopen it before removing it.
            if (action === 'done_new') await apply({ ...row, r: rec.id }, 'reopen');
            const r = await apply({ ...row, r: rec.id }, step[0], step[1]);
            return { record: live(r), note: 'Undone.' };
          })();
        };
        const notes: Record<RowAction, string> = {
          complete: t('Marked done in your list.'), done_new: t('Done, and recorded in your list.'), reopen: t('Reopened in your list.'), track: t('Added to your list.'),
          accept: t('Accepted: now a commitment in your list.'), move: t("Moved to {0} in your list.", day(value)), reassign: t("Handed to {0} in your list.", value),
        };
        const canUndo = action !== 'accept' && !(action === 'move' && !before?.due);
        return { record: live(rec), note: notes[action], ...(canUndo ? { undo: () => undo()! } : {}) };
      } catch (e) {
        const msg = (e as Error).message;
        const plain = /a request is not an accepted obligation/.test(msg) ? t('This is a request you have not accepted yet. Accept it first.')
          : /already terminal|only a terminal/.test(msg) ? t('It is already closed in your list.') : t("Not saved: {0}.", msg);
        const err = new Error(plain) as Error & { record?: LiveRecord };
        if (current) err.record = live(current);
        throw err;
      }
    },
    copy: opts.copy,
    openMail: opts.openMail,
    holdTime: opts.holdTime,
    openLink: opts.openLink,
    saveIdentity: opts.saveIdentity,
    async saveChoice(kind, value) {
      const at = nowWithOffset();
      await savePageChoice(opts.file, { kind, value, on_date: at.slice(0, 10), at });
      return kind === 'declined' ? t('Not this time. It will not be offered again.') : t('Marked as your one thing today. End of day will ask how it went.');
    },
    async saveRule(rule) {
      const r = await saveRoutingRule(opts.file, { id: `rule-${Date.now().toString(36)}`, kind: rule.kind as RoutingRule['kind'], value: rule.value, effect: rule.effect as RoutingRule['effect'], created_at: nowWithOffset(), source: opts.page });
      return r.effect === 'mute' ? t('Muted. It stays folded from now on.') : t("Saved: {0}. You won’t be asked about this again.", r.effect === 'mine' ? 'yours' : r.effect === 'team' ? t("your team's") : t("not yours"));
    },
    ask: opts.ask,
  };
  return host;
}
