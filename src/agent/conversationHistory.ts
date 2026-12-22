import { readFile } from 'fs/promises';
import { loadSql } from './vaultDatabase';
import type { AgentSessionRecord, AgentTranscriptEntry } from '../types';

/**
 * marginalia_conversation_history: earlier messages of this conversation, a
 * few at a time (progressive disclosure). A resumed chat carries only its
 * last messages and a summary; the agent pages back, searches, or reads one
 * message in full only when it needs to. Read only; only this conversation.
 */

export const HISTORY_PAGE_MAX = 10;
const HISTORY_PREVIEW_CHARS = 1500;
const MESSAGE_PAGE_CHARS = 20000;

export interface HistoryArgs { before?: number; count?: number; query?: string; message?: number; offset?: number }

const sanitize = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '_');

/** The saved conversation whose id (as the tool server receives it) is `conversationKey`. */
export async function loadConversation(dbFile: string, conversationKey: string): Promise<AgentSessionRecord | null> {
  let bytes: Buffer;
  try { bytes = await readFile(dbFile); } catch { return null; }
  const SQL = await loadSql();
  const db = new SQL.Database(bytes);
  try {
    const rows = db.exec('SELECT id, record FROM conversations')[0]?.values ?? [];
    const row = rows.find(([id]) => String(id) === conversationKey) ?? rows.find(([id]) => sanitize(String(id)) === conversationKey);
    return row ? JSON.parse(String(row[1])) as AgentSessionRecord : null;
  } finally {
    db.close();
  }
}

const preview = (entry: AgentTranscriptEntry, index: number) => ({
  message: index,
  role: entry.role,
  text: entry.text.length > HISTORY_PREVIEW_CHARS ? `${entry.text.slice(0, HISTORY_PREVIEW_CHARS)}…` : entry.text,
  ...(entry.text.length > HISTORY_PREVIEW_CHARS ? { length: entry.text.length, more: `Read it in full with message: ${index}.` } : {}),
  ...(entry.attachments?.length ? { attachments: entry.attachments.map((a) => a.name) } : {}),
});

export function conversationHistory(record: AgentSessionRecord, args: HistoryArgs): Record<string, unknown> {
  const all = record.transcript;
  const total = all.length;
  if (typeof args.message === 'number') {
    const entry = all[args.message];
    if (!entry) return { ok: false, reason: `No message ${args.message}; this conversation has messages 0 to ${total - 1}.` };
    const offset = Math.max(0, Math.trunc(args.offset ?? 0));
    const text = entry.text.slice(offset, offset + MESSAGE_PAGE_CHARS);
    const next = offset + MESSAGE_PAGE_CHARS < entry.text.length ? offset + MESSAGE_PAGE_CHARS : null;
    return { ok: true, message: args.message, role: entry.role, offset, length: entry.text.length, text, ...(next !== null ? { next: `More follows: call again with message: ${args.message}, offset: ${next}.` } : {}) };
  }
  const count = Math.min(HISTORY_PAGE_MAX, Math.max(1, Math.trunc(args.count ?? 5)));
  if (typeof args.query === 'string' && args.query.trim()) {
    const words = args.query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
    const hits: number[] = [];
    for (let i = total - 1; i >= 0 && hits.length < count; i--) {
      const text = all[i].text.toLowerCase();
      if (words.length && words.every((w) => text.includes(w))) hits.push(i);
    }
    return { ok: true, total, query: args.query, messages: hits.reverse().map((i) => preview(all[i], i)), note: hits.length ? undefined : 'No earlier message contains all of those words.' };
  }
  const before = Math.min(total, Math.max(0, Math.trunc(args.before ?? total)));
  const from = Math.max(0, before - count);
  return {
    ok: true, total, messages: all.slice(from, before).map((e, i) => preview(e, from + i)),
    ...(from > 0 ? { earlier: `${from} earlier message${from === 1 ? '' : 's'}: call again with before: ${from}.` } : { earlier: 'This is the start of the conversation.' }),
  };
}

// ---------------------------------------------------------------------------
// marginalia_chat_day: the person's own Marginalia chats on one day, for the
// end-of-day job jar. Read only. Returns what each chat was about (their own
// messages, shortened), the skills and task labels in it, and a time
// estimate by one fixed rule, so the end-of-day-rollup skill can match each
// chat to a job jar item or goal, or count it as other work.
// ---------------------------------------------------------------------------

/** Minutes for reading a reply and writing the next message, per message the person wrote. */
export const CHAT_MINUTES_PER_MESSAGE = 2;
const EXCERPT_CHARS = 160;
const EXCERPTS_MAX = 6;
export const CHAT_DAY_RULE = `Estimate per chat = the agent's working time + ${CHAT_MINUTES_PER_MESSAGE} minutes for each message you wrote (reading the reply, writing the next), never more than the time from its first to its last activity plus ${CHAT_MINUTES_PER_MESSAGE} minutes. Counted only for chats that started and ended on this day; a chat spanning days is listed but not counted, because messages inside a chat carry no times yet.`;

const localDay = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const localTime = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const shorten = (text: string) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > EXCERPT_CHARS ? `${t.slice(0, EXCERPT_CHARS - 1)}…` : t;
};

export interface ChatDayEntry {
  id: string;
  title: string;
  started: string;
  last: string;
  /** Started and ended on different days: listed, not counted (messages carry no times yet). */
  spans_days: boolean;
  your_messages: number;
  replies: number;
  agent_minutes: number;
  /** null when the chat spans days (not split by day yet). */
  estimate_minutes: number | null;
  skills: string[];
  tasks: string[];
  workflow?: string;
  steps: string[];
  excerpts: string[];
}

/** One day's chats from saved conversation records (pure; times in this computer's time zone). */
export function chatDay(records: AgentSessionRecord[], date: string): { date: string; rule: string; chats: ChatDayEntry[]; counted_minutes: number; not_counted: string[] } {
  const chats: ChatDayEntry[] = [];
  for (const r of [...records].sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt))) {
    const mine = r.transcript.filter((e) => e.role === 'user' && e.text.trim());
    if (!mine.length || !r.createdAt || !r.updatedAt) continue;
    const startDay = localDay(r.createdAt);
    const endDay = localDay(r.updatedAt);
    if (!(startDay <= date && date <= endDay)) continue;
    const replies = r.transcript.filter((e) => e.role === 'assistant');
    const agentMinutes = Math.round(replies.reduce((n, e) => n + (e.activity?.durationSeconds ?? 0), 0) / 6) / 10;
    const spans = startDay !== endDay;
    const spanMinutes = (Date.parse(r.updatedAt) - Date.parse(r.createdAt)) / 60000;
    const estimate = spans ? null : Math.max(1, Math.round(Math.min(agentMinutes + CHAT_MINUTES_PER_MESSAGE * mine.length, spanMinutes + CHAT_MINUTES_PER_MESSAGE)));
    const tasks = [...new Set(replies.flatMap((e) => [...e.text.matchAll(/<!--\s*task:\s*([a-z_]+)\s*-->/g)].map((m) => m[1])))];
    const stepCounts = new Map<string, number>();
    for (const e of replies) for (const s of e.activity?.steps ?? []) stepCounts.set(s.label, (stepCounts.get(s.label) ?? 0) + 1);
    chats.push({
      id: r.marginaliaSessionId,
      title: shorten(mine[0].text),
      started: spans ? `${startDay} ${localTime(r.createdAt)}` : localTime(r.createdAt),
      last: spans ? `${endDay} ${localTime(r.updatedAt)}` : localTime(r.updatedAt),
      spans_days: spans,
      your_messages: mine.length,
      replies: replies.length,
      agent_minutes: agentMinutes,
      estimate_minutes: estimate,
      skills: [...(r.activeSkillNames ?? [])],
      tasks,
      ...(r.taskWorkflow?.id ? { workflow: r.taskWorkflow.id } : {}),
      steps: [...stepCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, n]) => (n > 1 ? `${label} ×${n}` : label)),
      excerpts: mine.slice(0, EXCERPTS_MAX).map((e) => shorten(e.text)),
    });
  }
  return {
    date,
    rule: CHAT_DAY_RULE,
    chats,
    counted_minutes: chats.reduce((n, c) => n + (c.estimate_minutes ?? 0), 0),
    not_counted: chats.filter((c) => c.estimate_minutes === null).map((c) => `${c.title} (${c.started} to ${c.last}; time inside a chat is not split by day yet)`),
  };
}

/** Every saved conversation (read only). */
export async function loadAllConversations(dbFile: string): Promise<AgentSessionRecord[] | null> {
  let bytes: Buffer;
  try { bytes = await readFile(dbFile); } catch { return null; }
  const SQL = await loadSql();
  const db = new SQL.Database(bytes);
  try {
    return (db.exec('SELECT record FROM conversations')[0]?.values ?? []).map(([json]) => JSON.parse(String(json)) as AgentSessionRecord).map((r) => ({ ...r, transcript: Array.isArray(r.transcript) ? r.transcript : [] }));
  } finally {
    db.close();
  }
}
