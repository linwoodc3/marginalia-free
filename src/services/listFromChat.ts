import { loadObligations, nowWithOffset, pageEvent, saveObligationEvent, trackedId, type ObligationRecord, type PageAction, type PageRow } from './obligationStore';
import { rowKey } from '../agent/viz/viz';

import { t } from '../i18n/t';
/**
 * The person's list changed from chat, when they ask in so many words
 * ("mark the Eli QA done", "move the DPIA check to Friday"). Same file,
 * events and rules as the page buttons (pageActionHost.ts): a record that
 * changed since the agent read it is refused, the person's words are the
 * evidence on the record, and every change comes back with its undo.
 */

export const CHAT_LIST_ACTIONS = ['add', 'complete', 'reopen', 'move', 'reassign', 'remove'] as const;
export type ChatListAction = typeof CHAT_LIST_ACTIONS[number];
export interface ChatListArgs {
  action: ChatListAction;
  /** The person's own words asking for the change, quoted. */
  request: string;
  record_id?: string;
  /** updated_at as last read; a record changed since is not touched. */
  updated_at?: string;
  text?: string;
  owner?: string;
  counterparty?: string;
  due?: string;
  to?: string;
}
export interface ChatListResult {
  record: { id: string; status: string; title: string; owner: string; due: string | null; updated_at: string };
  changed: string;
  /** The call that reverses this one, to offer the person; absent when nothing can restore the earlier state. */
  undo?: Partial<ChatListArgs> & { action: ChatListAction; record_id: string };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : 'no date');
const shown = (r: ObligationRecord) => ({ id: r.id, status: r.status, title: r.title, owner: r.owner, due: r.due ?? null, updated_at: r.updated_at });
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function updateMyList(file: string, args: ChatListArgs, at = nowWithOffset()): Promise<ChatListResult> {
  const action = args.action;
  if (!CHAT_LIST_ACTIONS.includes(action)) throw new Error(`action must be one of ${CHAT_LIST_ACTIONS.join(', ')}`);
  const request = String(args.request ?? '').trim();
  if (!request) throw new Error('quote the person\'s own words asking for this change in request; without them, nothing is changed');
  const quoted = request.length > 120 ? `${request.slice(0, 117)}...` : request;
  const origin = { ref: `chat:${quoted}`, where: t("Marginalia chat (\"{0}\")", quoted) };
  const state = await loadObligations(file);

  let row: PageRow;
  let step: PageAction;
  let value: string | undefined;
  let before: ObligationRecord | undefined;
  if (action === 'add') {
    const text = String(args.text ?? '').trim();
    if (!text) throw new Error('say what to add in text');
    if (args.due && !DATE.test(args.due)) throw new Error('due must be YYYY-MM-DD');
    // The same key a page row with this text and owner gets, so that row finds this record.
    row = { k: `t-${rowKey(text, args.owner)}`, t: text, o: args.owner ?? '', c: args.counterparty ?? '', d: args.due ?? '' };
    const existing = state.records[trackedId(row)];
    if (existing) throw new Error(`already in your list (${existing.id}, ${existing.status})`);
    step = 'track';
  } else {
    const id = String(args.record_id ?? '').trim();
    before = id ? state.records[id] : undefined;
    if (!before) throw new Error('no such item in your list; read open_obligations with query_database and use its id');
    if (args.updated_at && args.updated_at !== before.updated_at) throw new Error(`changed in your list since you read it (now ${before.status}, due ${day(before.due)}, with ${before.owner}); nothing was changed`);
    row = { k: id, t: before.title, o: before.owner, c: before.counterparty, r: id };
    if (action === 'move') {
      if (!args.due || !DATE.test(args.due)) throw new Error('due must be YYYY-MM-DD');
      value = args.due;
    }
    if (action === 'reassign') {
      value = String(args.to ?? '').trim();
      if (!value) throw new Error('say who takes it in to');
    }
    step = ({ complete: 'complete', reopen: 'reopen', move: 'move', reassign: 'reassign', remove: 'cancel' } as const)[action];
  }

  let rec: ObligationRecord | undefined;
  for (const event of pageEvent(row, step, 'chat', value, at, origin)) rec = (await saveObligationEvent(file, event)).record;
  const id = rec!.id;
  const changed: Record<ChatListAction, string> = {
    add: t("Added to your list: {0}{1}.", rec!.title, rec!.due ? t(" (due {0})", day(rec!.due)) : ''),
    complete: t("Marked done: {0}.", rec!.title),
    reopen: t("Reopened: {0}.", rec!.title),
    move: t("Moved {0} from {1} to {2}.", rec!.title, day(before?.due), day(rec!.due)),
    reassign: t("Handed {0} from {1} to {2}.", rec!.title, before?.owner, rec!.owner),
    remove: t("Removed from your list: {0}.", rec!.title),
  };
  const undo: ChatListResult['undo'] = action === 'add' || action === 'reopen' ? { action: action === 'add' ? 'remove' : 'complete', record_id: id }
    : action === 'complete' || action === 'remove' ? { action: 'reopen', record_id: id }
      : action === 'move' ? (before?.due ? { action: 'move', record_id: id, due: String(before.due).slice(0, 10) } : undefined)
        : { action: 'reassign', record_id: id, to: before!.owner };
  return { record: shown(rec!), changed: changed[action], ...(undo ? { undo } : {}) };
}
