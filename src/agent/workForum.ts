import { toText } from '../services/toText';
import type { Database, SqlValue } from 'sql.js';
import { createHash, randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { loadSqliteFile, writeSqliteFile } from './sqliteFile';

/**
 * The agents' work forum: one SQLite file in the vault, general to every
 * kind of Marginalia work. Any agent or conversation can open a topic for
 * a job (and sub-topics under it), post findings and results, review and
 * comment on them, challenge them and respond, ask and answer, and hand
 * off or pick up tasks. Tasks, questions and challenges stay open until
 * someone resolves them, so nothing raised is silently dropped. Separate
 * from the research forum (src/research/forum.ts), which is a closed,
 * controller-driven record of one investigation.
 *
 * Several conversations can run at once, each with its own MCP server
 * process, so every write takes a lock file, reloads the file, applies
 * the change and replaces the file atomically. Reads load the current file
 * without a lock (a rename is all-or-nothing).
 *
 * Authors are names the agent chooses. Inside Marginalia the host also
 * records each writer's agent session (`actor`, never taken from the agent's
 * own arguments), and independence rests on that: one session counts as one
 * checker whatever names it uses, and it never checks its own claims.
 *
 * Strict sourcing: findings, results and answers are claims. A claim is
 * `verified` only when two agents other than its author have each re-read
 * every ref and recorded a source check that supports it with an exact quote,
 * and nothing disputes it. On a claim Marginalia recorded, support counts only
 * from checks Marginalia also recorded, in sessions other than the claim's;
 * evidence against it counts from any other writer. The same file and rules are used by the
 * knowledge-work suite's agent_forum.py, so either host can read or write it.
 */

export const FORUM_FILE = 'Marginalia/Agent forum.sqlite';
export const POST_KINDS = ['note', 'finding', 'result', 'review', 'comment', 'question', 'answer', 'challenge', 'response', 'task', 'handoff', 'decision', 'status'] as const;
/** Kinds that stay open until someone moves them with forumUpdate. */
export const TRACKED_KINDS = ['task', 'question', 'challenge'] as const;
export const UPDATE_ACTIONS = ['claim', 'release', 'block', 'done', 'resolve', 'cancel', 'reopen'] as const;
/** Posts whose content others may rely on, so their sources are checked. */
export const CLAIM_KINDS = ['finding', 'result', 'answer'] as const;
/**
 * Research kinds agents post (Discover → Investigate → Revise → Judge), stored
 * as a role on an existing kind so forums written before them stay valid:
 * a hypothesis is a tracked question (open until resolved supported, refuted
 * or abandoned); a judgment is an agent's assessment of a post, replying to it.
 */
export const RESEARCH_KINDS = { hypothesis: { stored: 'question', role: 'hypothesis' }, judgment: { stored: 'review', role: 'judgment' }, baseline: { stored: 'note', role: 'baseline' } } as const;
/**
 * Rounds of investigation a hypothesis gets (each ends with a judgment). More
 * only when the person allows another round (forumAllowRound, host only).
 */
export const MAX_ROUNDS = 3;
/** Open hypotheses a job may have at once, so new lines of inquiry cannot grow without end. */
export const MAX_OPEN_HYPOTHESES = 5;
const ROUND_GRANT_TITLE = 'Another round allowed by the vault owner';
export const AGENT_POST_KINDS = [...POST_KINDS, ...Object.keys(RESEARCH_KINDS)] as string[];
/**
 * How a reply relates to the post it replies to. supersedes, narrows and
 * withdraws revise a claim (the original stays, marked); branches opens a new
 * line of inquiry from it; supports and contradicts are evidence on it.
 */
export const RELATIONS = ['supports', 'contradicts', 'supersedes', 'narrows', 'withdraws', 'branches', 'tests', 'answers'] as const;
const REVISIONS = ['supersedes', 'narrows', 'withdraws'];
export const VERDICTS = ['supports', 'partly', 'contradicts', 'not_found', 'unreadable'] as const;
export const REQUIRED_CHECKERS = 2;
/**
 * Names that stand for the person or Marginalia itself. Agents may not post
 * under them, so a post signed by the vault owner is always the host's.
 */
const RESERVED_AUTHORS = new Set(['vault owner', 'marginalia', 'the person', 'person', 'you', 'user', 'the user', 'human', 'owner']);
function requireAgentAuthor(author: string, origin: string | undefined): void {
  if (origin !== 'marginalia-host' && RESERVED_AUTHORS.has(author.toLowerCase())) {
    throw new Error(`"${author}" is reserved for the person and Marginalia. Sign with your own role name, such as "skeptic" or "source checker".`);
  }
}
const MAX_QUOTE = 600;
const TEXT_SUFFIXES = new Set(['.md', '.txt', '.csv', '.tsv', '.json', '.jsonl', '.html', '.htm', '.xml', '.eml', '.log', '.yaml', '.yml']);
export type PostKind = (typeof POST_KINDS)[number];
export type UpdateAction = (typeof UPDATE_ACTIONS)[number];
export type TrackedState = 'open' | 'claimed' | 'blocked' | 'done' | 'resolved' | 'cancelled';

const MAX_BODY = 20000;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS topics(id TEXT PRIMARY KEY, title TEXT NOT NULL UNIQUE COLLATE NOCASE, purpose TEXT NOT NULL DEFAULT '',
  parent TEXT REFERENCES topics(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')), created_by TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, topic TEXT NOT NULL REFERENCES topics(id),
  kind TEXT NOT NULL CHECK(kind IN (${POST_KINDS.map((k) => `'${k}'`).join(',')})), author TEXT NOT NULL, body TEXT NOT NULL,
  refs TEXT NOT NULL DEFAULT '[]', reply_to TEXT REFERENCES posts(id), created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tracked(post TEXT PRIMARY KEY REFERENCES posts(id),
  state TEXT NOT NULL CHECK(state IN ('open','claimed','blocked','done','resolved','cancelled')), owner TEXT, due TEXT, updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS posts_topic ON posts(topic, seq);
CREATE INDEX IF NOT EXISTS posts_reply ON posts(reply_to);
CREATE VIEW IF NOT EXISTS open_items AS
  SELECT p.id, p.kind, p.topic, t.title AS topic_title, p.body, p.author AS raised_by, k.state, k.owner, k.due, k.updated,
    (SELECT COUNT(*) FROM posts r WHERE r.reply_to = p.id AND r.kind <> 'status') AS replies
  FROM tracked k JOIN posts p ON p.id = k.post JOIN topics t ON t.id = p.topic WHERE k.state IN ('open','claimed','blocked');
CREATE TABLE IF NOT EXISTS source_checks(seq INTEGER PRIMARY KEY AUTOINCREMENT, post TEXT NOT NULL REFERENCES posts(id), ref TEXT NOT NULL,
  checker TEXT NOT NULL, verdict TEXT NOT NULL CHECK(verdict IN (${VERDICTS.map((v) => `'${v}'`).join(',')})),
  quote TEXT NOT NULL DEFAULT '', quote_matched INTEGER, note TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, UNIQUE(post, ref, checker));
CREATE TABLE IF NOT EXISTS conversation_topics(conversation TEXT NOT NULL, topic TEXT NOT NULL REFERENCES topics(id), first_seen TEXT NOT NULL,
  PRIMARY KEY(conversation, topic));
PRAGMA user_version = 3;
`;

export interface Post {
  seq: number;
  id: string;
  topic: string;
  kind: PostKind;
  author: string;
  body: string;
  refs: string[];
  replyTo: string | null;
  created: string;
  /** What the post is for, in plain words. */
  title: string;
  /** How it relates to the post it replies to (RELATIONS), or ''. */
  relation: string;
  /** provider/model that wrote it, as the host recorded it; '' before provenance was kept. */
  model: string;
  origin: string;
  hash: string;
  tracked?: { state: TrackedState; owner: string | null; due: string | null };
}

function now(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  return `${prefix}-${randomBytes(5).toString('hex')}`;
}

function text(value: unknown, label: string, max = MAX_BODY): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  // NFC: text pasted from macOS or Word in any language is stored composed, so lookups and quote checks agree.
  const out = value.trim().normalize('NFC');
  if (out.length > max) throw new Error(`${label} is longer than ${max} characters.`);
  return out;
}

/** A title or topic name: required, kept to one line, and shortened at a word boundary to fit instead of rejected. */
function shortText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  const line = value.trim().normalize('NFC').replace(/\s+/g, ' ');
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const FLATTEN: Record<string, string> = {
  '\u2018': "'", '\u2019': "'", '\u201a': "'", '\u201b': "'", '\u201c': '"', '\u201d': '"', '\u201e': '"', '\u00ab': '"', '\u00bb': '"',
  '\u300c': '"', '\u300d': '"', '\u2013': '-', '\u2014': '-', '\u2212': '-', '\u00ad': '', '\u200b': '',
};

/** Compare quotes across scripts and editors: NFKC, lower-cased, typographic quotes and dashes flattened, whitespace collapsed. */
export function normalizeForMatch(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u00ab\u00bb\u300c\u300d\u2013\u2014\u2212\u00ad\u200b]/g, (c) => FLATTEN[c]).replace(/\s+/g, ' ').trim();
}

function rows(db: Database, sql: string, params: SqlValue[] = []): Record<string, SqlValue>[] {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    const out: Record<string, SqlValue>[] = [];
    while (statement.step()) out.push(statement.getAsObject());
    return out;
  } finally {
    statement.free();
  }
}

/**
 * Provenance columns (forum format 3). Every post carries a plain-language
 * title, the model and origin that wrote it (set by the host or tool, never
 * claimed by the agent), the Marginalia conversation, and a hash chained to
 * the post before it, so a reader can tell who said what, why, and whether
 * the record was changed afterwards. The suite's agent_forum.py adds the same
 * columns and computes the same hashes.
 */
const PROVENANCE_COLUMNS: [string, string][] = [
  ['title', "TEXT NOT NULL DEFAULT ''"], ['model', "TEXT NOT NULL DEFAULT ''"], ['origin', "TEXT NOT NULL DEFAULT ''"],
  ['conversation', "TEXT NOT NULL DEFAULT ''"], ['prev_hash', "TEXT NOT NULL DEFAULT ''"], ['hash', "TEXT NOT NULL DEFAULT ''"],
  ['relation', "TEXT NOT NULL DEFAULT ''"], ['role', "TEXT NOT NULL DEFAULT ''"],
  // The agent session that wrote it, as the host recorded it (forum format 4).
  ['actor', "TEXT NOT NULL DEFAULT ''"],
];
export const POST_ORIGINS = ['marginalia-agent', 'marginalia-host', 'suite-python'] as const;
const KIND_LABEL: Record<string, string> = { hypothesis: 'Hypothesis', judgment: 'Judgment', note: 'Note', finding: 'Finding', result: 'Result', review: 'Review', comment: 'Comment', question: 'Question', answer: 'Answer', challenge: 'Challenge', response: 'Response', task: 'Task', handoff: 'Handoff', decision: 'Decision', status: 'Status' };

/** A title for a post that has none (posts written before titles were required). */
export function derivedTitle(kind: string, body: string): string {
  const first = body.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  const short = first.length > 90 ? `${first.slice(0, 89).trimEnd()}…` : first;
  return `${KIND_LABEL[kind] ?? kind}: ${short}`.slice(0, 120);
}

/** The exact text a post's hash covers; agent_forum.py builds the same string (json.dumps, compact, ensure_ascii=False). */
export function canonicalPost(row: Record<string, SqlValue>): string {
  const base = [row.id, row.topic, row.kind, row.title, row.author, row.model, row.origin, row.conversation, row.body, row.refs, row.reply_to ?? null, row.created];
  // Relation, role and actor join the hash only when set, so posts written before them keep their hashes.
  const extra = row.actor ? [row.relation ?? '', row.role ?? '', row.actor] : row.relation || row.role ? [row.relation ?? '', row.role ?? ''] : [];
  return JSON.stringify([...base, ...extra].map((v) => (v === undefined ? null : v)));
}

export function postHash(prevHash: string, row: Record<string, SqlValue>): string {
  return createHash('sha256').update(`${prevHash}\n${canonicalPost(row)}`, 'utf8').digest('hex');
}

function lastHash(db: Database): string {
  return String(rows(db, "SELECT hash FROM posts WHERE hash <> '' ORDER BY seq DESC LIMIT 1")[0]?.hash ?? '');
}

/**
 * Adds missing provenance columns, titles posts that have none, and hashes
 * the leading run of posts written before hashing existed. A post without a
 * hash after hashed ones (an older tool wrote it) is left as it is and
 * reported by forumVerify: rehashing it would rewrite the record.
 */
function migrate(db: Database): void {
  const have = new Set(rows(db, 'PRAGMA table_info(posts)').map((r) => String(r.name)));
  for (const [name, type] of PROVENANCE_COLUMNS) if (!have.has(name)) db.run(`ALTER TABLE posts ADD COLUMN ${name} ${type}`);
  if (!rows(db, 'PRAGMA table_info(source_checks)').some((r) => r.name === 'actor')) db.run("ALTER TABLE source_checks ADD COLUMN actor TEXT NOT NULL DEFAULT ''");
  if (!rows(db, 'PRAGMA table_info(tracked)').some((r) => r.name === 'owner_actor')) db.run("ALTER TABLE tracked ADD COLUMN owner_actor TEXT NOT NULL DEFAULT ''");
  for (const r of rows(db, "SELECT seq, kind, body FROM posts WHERE title = ''")) db.run('UPDATE posts SET title = ? WHERE seq = ?', [derivedTitle(String(r.kind), String(r.body)), r.seq]);
  if (!rows(db, "SELECT 1 FROM posts WHERE hash <> '' LIMIT 1").length) {
    let prev = '';
    for (const r of rows(db, 'SELECT * FROM posts ORDER BY seq')) {
      const hash = postHash(prev, r);
      db.run('UPDATE posts SET prev_hash = ?, hash = ? WHERE seq = ?', [prev, hash, r.seq]);
      prev = hash;
    }
  }
}

export interface Provenance {
  /** provider/model that wrote the post, as the host knows it. */
  model?: string;
  origin?: (typeof POST_ORIGINS)[number];
  conversation?: string;
  /** The agent session that is writing, set by the host only; '' when no host recorded one. */
  actor?: string;
}

/** The one way a post is written: titled, attributed and chained. */
function insertPost(db: Database, post: { id: string; topic: string; kind: string; title: string; author: string; body: string; refs: string; replyTo: string | null; created: string; relation?: string; role?: string }, provenance: Provenance): void {
  const row: Record<string, SqlValue> = {
    id: post.id, topic: post.topic, kind: post.kind, title: post.title, author: post.author,
    model: (provenance.model ?? '').slice(0, 200), origin: provenance.origin ?? '', conversation: (provenance.conversation ?? '').slice(0, 200),
    body: post.body, refs: post.refs, reply_to: post.replyTo, created: post.created, relation: post.relation ?? '', role: post.role ?? '',
    actor: (provenance.actor ?? '').slice(0, 200),
  };
  const prev = lastHash(db);
  db.run('INSERT INTO posts(id, topic, kind, title, author, model, origin, conversation, body, refs, reply_to, created, relation, role, actor, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [row.id, row.topic, row.kind, row.title, row.author, row.model, row.origin, row.conversation, row.body, row.refs, row.reply_to, row.created, row.relation, row.role, row.actor, prev, postHash(prev, row)]);
}

/**
 * Checks the record: every hashed post's hash and link to the one before,
 * posts an older tool wrote without a hash, and gaps in the post numbers
 * (posts are never deleted, so a gap means one was removed).
 */
export async function forumVerify(file: string): Promise<{ ok: boolean; posts: number; hashed: number; unhashed: string[]; breaks: { seq: number; id: string; problem: string }[]; missingSeq: number[] }> {
  const db = await load(file);
  try {
    const all = rows(db, 'SELECT * FROM posts ORDER BY seq');
    const breaks: { seq: number; id: string; problem: string }[] = [];
    const unhashed: string[] = [];
    let prev = '';
    let hashed = 0;
    for (const r of all) {
      if (!r.hash) { unhashed.push(String(r.id)); continue; }
      hashed++;
      if (String(r.prev_hash) !== prev) breaks.push({ seq: Number(r.seq), id: String(r.id), problem: 'does not link to the post before it (a post was removed or reordered)' });
      if (postHash(String(r.prev_hash), r) !== String(r.hash)) breaks.push({ seq: Number(r.seq), id: String(r.id), problem: 'its content no longer matches its hash (it was changed after it was written)' });
      prev = String(r.hash);
    }
    const seqs = all.map((r) => Number(r.seq));
    const missingSeq: number[] = [];
    for (let i = 1; i < seqs.length; i++) for (let s = seqs[i - 1] + 1; s < seqs[i] && missingSeq.length < 200; s++) missingSeq.push(s);
    return { ok: !breaks.length && !missingSeq.length, posts: all.length, hashed, unhashed, breaks, missingSeq };
  } finally {
    db.close();
  }
}

const load = async (file: string): Promise<Database> => {
  const db = await loadSqliteFile(file, SCHEMA, 'PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
};
/** The forum in memory with its current schema (read only; changes are never written back). */
export const loadForum = load;

const write = <T>(file: string, change: (db: Database) => T): Promise<T> =>
  writeSqliteFile(file, SCHEMA, (db) => { migrate(db); return change(db); }, { setup: 'PRAGMA foreign_keys = ON;', busy: 'The agent forum is busy. Try again in a moment.' });

function toPost(row: Record<string, SqlValue>): Post {
  const post: Post = {
    seq: Number(row.seq),
    id: String(row.id),
    topic: String(row.topic),
    kind: (row.role ? row.role : row.kind) as PostKind,
    author: String(row.author),
    body: String(row.body),
    refs: JSON.parse(String(row.refs ?? '[]')) as string[],
    replyTo: row.reply_to == null ? null : String(row.reply_to),
    created: String(row.created),
    title: String(row.title ?? ''),
    relation: String(row.relation ?? ''),
    model: String(row.model ?? ''),
    origin: String(row.origin ?? ''),
    hash: String(row.hash ?? ''),
  };
  if (row.state != null) post.tracked = { state: row.state as TrackedState, owner: row.owner == null ? null : String(row.owner), due: row.due == null ? null : String(row.due) };
  return post;
}

/** A topic and every topic under it, at any depth (one bound parameter: the topic id). */
const subtreeSql = 'WITH RECURSIVE sub(id) AS (SELECT ? UNION SELECT t.id FROM topics t JOIN sub ON t.parent = sub.id) SELECT id FROM sub';

const POST_SELECT = 'SELECT p.*, k.state, k.owner, k.owner_actor, k.due FROM posts p LEFT JOIN tracked k ON k.post = p.id';

function findTopic(db: Database, topic: string): Record<string, SqlValue> | undefined {
  const name = topic.trim().normalize('NFC');
  return rows(db, 'SELECT * FROM topics WHERE id = ? OR title = ?', [name, name])[0];
}

/**
 * Records that a Marginalia conversation worked in a topic, so the person can
 * open that conversation's part of the forum. Additive: the suite's Python
 * forum ignores this table, and posts made outside Marginalia carry no link.
 */
/** A conversation's key in the forum: the same sanitized id the tool server receives (readGrants.ts file names). */
export function forumConversationKey(conversationId: string): string {
  return conversationId.replace(/[^A-Za-z0-9_-]/g, '_');
}

function linkConversation(db: Database, conversation: string | undefined, topic: string): void {
  const id = conversation?.trim();
  if (!id) return;
  db.run('INSERT OR IGNORE INTO conversation_topics(conversation, topic, first_seen) VALUES (?,?,?)', [id.slice(0, 200), topic, now()]);
}

export interface PostInput extends Provenance {
  topic: string;
  kind: string;
  /** What the post is for, in plain words a person scanning the forum understands. */
  title: string;
  author: string;
  body: string;
  refs?: unknown;
  replyTo?: string;
  purpose?: string;
  /** When creating the topic: the larger job's topic (id or title) it belongs under. */
  parent?: string;
  due?: string;
  /** How this post relates to replyTo (RELATIONS). */
  relation?: string;
}

/**
 * Posts to a topic, creating the topic when no topic has that id or title.
 * replyTo may point at a post in any topic, so a review in one job can
 * answer a result from another; refs carry files, links and record ids.
 */
/** A write refused because the vault owner closed the topic (or a parent of it). */
export class TopicClosedError extends Error {
  constructor(readonly topicTitle: string) { super(`Topic "${topicTitle}" is closed.`); this.name = 'TopicClosedError'; }
}

/** Closed parent topics also close their sub-topics to every writer. */
function requireOpenTopic(db: Database, id: string): void {
  const closed = rows(db, `WITH RECURSIVE parents(id, parent, title, status) AS (
    SELECT id, parent, title, status FROM topics WHERE id = ? UNION
    SELECT t.id, t.parent, t.title, t.status FROM topics t JOIN parents p ON p.parent = t.id)
    SELECT title FROM parents WHERE status = 'closed' LIMIT 1`, [id])[0];
  if (closed) throw new TopicClosedError(String(closed.title));
}

/** The job a topic belongs to: its top-level topic. */
function rootTopicId(db: Database, id: string): string {
  let current = id;
  for (let i = 0; i < 50; i++) {
    const parent = rows(db, 'SELECT parent FROM topics WHERE id = ?', [current])[0]?.parent;
    if (parent == null) return current;
    current = String(parent);
  }
  return current;
}

/** The hypothesis a post sits under: itself, or the nearest hypothesis up its reply chain. */
function hypothesisAbove(db: Database, postId: string): Record<string, SqlValue> | undefined {
  let id: string | null = postId;
  for (let i = 0; id && i < 50; i++) {
    const row: Record<string, SqlValue> | undefined = rows(db, `${POST_SELECT} WHERE p.id = ?`, [id])[0];
    if (!row) return undefined;
    if (row.role === 'hypothesis') return row;
    id = row.reply_to == null ? null : String(row.reply_to);
  }
  return undefined;
}

/** Claims anywhere under a hypothesis (replies, and revisions of those), not under a hypothesis nested in it. */
function claimsUnder(db: Database, hypothesisId: string): Record<string, SqlValue>[] {
  return rows(db, `WITH RECURSIVE d(id) AS (
      SELECT id FROM posts WHERE reply_to = ? AND role <> 'hypothesis'
      UNION SELECT p.id FROM posts p JOIN d ON p.reply_to = d.id WHERE p.role <> 'hypothesis')
    SELECT p.id, p.seq, p.author, p.actor FROM posts p WHERE p.id IN (SELECT id FROM d) AND p.role = '' AND p.kind IN (${CLAIM_KINDS.map(() => '?').join(',')}) ORDER BY p.seq`, [hypothesisId, ...CLAIM_KINDS]);
}

/** Whether a stored post was written by this writer: by recorded session when both have one, else by name. */
function sameWriter(row: Record<string, SqlValue>, actor: string | undefined, author: string): boolean {
  return row.actor && actor ? row.actor === actor : String(row.author) === author;
}

/** How many rounds a hypothesis has had (judgments on it) and how many it may have. */
function roundsOf(db: Database, hypothesisId: string): { rounds: number; limit: number } {
  const rounds = Number(rows(db, "SELECT COUNT(*) AS n FROM posts WHERE reply_to = ? AND role = 'judgment'", [hypothesisId])[0].n);
  const grants = Number(rows(db, "SELECT COUNT(*) AS n FROM posts WHERE reply_to = ? AND kind = 'status' AND origin = 'marginalia-host' AND author = 'Vault owner' AND title LIKE ?", [hypothesisId, `${ROUND_GRANT_TITLE}%`])[0].n);
  return { rounds, limit: MAX_ROUNDS + grants };
}

/**
 * Host UI only: the person lets a hypothesis have one more round of
 * investigation, and reopens it if it was settled. Agents cannot do this.
 */
export async function forumAllowRound(file: string, hypothesisId: string, conversation?: string): Promise<{ rounds: number; limit: number }> {
  return write(file, (db) => {
    const h = rows(db, `${POST_SELECT} WHERE p.id = ? AND p.role = 'hypothesis'`, [hypothesisId])[0];
    if (!h) throw new Error('No hypothesis has that id.');
    requireOpenTopic(db, String(h.topic));
    const at = now();
    insertPost(db, { id: newId('p'), topic: String(h.topic), kind: 'status', title: `${ROUND_GRANT_TITLE}: ${String(h.title)}`.slice(0, 120), author: 'Vault owner', body: 'The vault owner allowed one more round of investigation on this hypothesis.', refs: '[]', replyTo: String(h.id), created: at }, { origin: 'marginalia-host', conversation });
    if (h.state !== 'open') db.run("UPDATE tracked SET state = 'open', owner = NULL, owner_actor = '', updated = ? WHERE post = ?", [at, h.id]);
    return roundsOf(db, String(h.id));
  });
}

/** Host UI only: hypotheses in these topics that have used all their rounds, for the person to allow another. */
export async function forumHypothesesAtLimit(file: string, topicIds: string[]): Promise<{ id: string; title: string; rounds: number; limit: number }[]> {
  if (!topicIds.length) return [];
  const db = await load(file);
  try {
    return rows(db, `SELECT id, title FROM posts WHERE role = 'hypothesis' AND topic IN (${topicIds.map(() => '?').join(',')}) ORDER BY seq`, topicIds)
      .map((h) => ({ id: String(h.id), title: String(h.title), ...roundsOf(db, String(h.id)) }))
      .filter((h) => h.rounds >= h.limit);
  } finally {
    db.close();
  }
}

/** Host UI only. Not registered as an agent tool; the local vault owner moderates. */
export async function forumModerateTopic(file: string, topicId: string, state: 'open' | 'closed', conversation?: string): Promise<void> {
  if (!['open', 'closed'].includes(state)) throw new Error('Topic state must be open or closed.');
  await write(file, (db) => {
    const topic = findTopic(db, topicId);
    if (!topic) throw new Error('No topic has that id.');
    if (topic.status === state) return;
    db.run('UPDATE topics SET status = ? WHERE id = ?', [state, topic.id]);
    insertPost(db, { id: newId('p'), topic: String(topic.id), kind: 'status', title: `${state === 'closed' ? 'Closed' : 'Reopened'} by the vault owner`, author: 'Vault owner', body: state === 'closed' ? 'The vault owner closed this topic and its sub-topics to new contributions. Existing posts remain readable; open work is not automatically resolved.' : 'The vault owner reopened this topic. A closed parent topic still prevents new contributions.', refs: '[]', replyTo: null, created: now() }, { origin: 'marginalia-host', conversation });
  });
}

export async function forumPost(file: string, input: PostInput): Promise<{ post: Post; createdTopic: boolean }> {
  const topicName = shortText(input.topic, 'topic', 200);
  const author = shortText(input.author, 'author', 120);
  const body = text(input.body, 'body');
  const title = shortText(input.title, 'title (what this post is for, in plain words)', 120);
  requireAgentAuthor(author, input.origin);
  if (!AGENT_POST_KINDS.includes(input.kind)) throw new Error(`kind must be one of ${AGENT_POST_KINDS.join(', ')}.`);
  const research = RESEARCH_KINDS[input.kind as keyof typeof RESEARCH_KINDS];
  const storedKind = research ? research.stored : input.kind;
  const relation = input.relation?.trim() ?? '';
  if (relation && !(RELATIONS as readonly string[]).includes(relation)) throw new Error(`relation must be one of ${RELATIONS.join(', ')}.`);
  if (relation && !input.replyTo) throw new Error(`A ${relation} relation needs replyTo: the post it ${relation === 'branches' ? 'branches from' : 'relates to'}.`);
  if (REVISIONS.includes(relation) && !(CLAIM_KINDS as readonly string[]).includes(input.kind)) throw new Error(`Only a finding, result or answer can ${relation} a claim; post the revised claim itself.`);
  const refs = input.refs === undefined ? [] : input.refs;
  if (!Array.isArray(refs) || refs.some((r) => typeof r !== 'string' || !r.trim())) throw new Error('refs must be a list of file paths, links or record ids.');
  const cleanRefs = (refs as string[]).map((r) => r.trim().normalize('NFC'));
  if (input.due !== undefined && (input.kind !== 'task' || Number.isNaN(Date.parse(input.due)))) throw new Error('due is a date, and only for tasks.');
  if (['answer', 'response', 'review', 'comment', 'judgment'].includes(input.kind) && !input.replyTo) throw new Error(`A ${input.kind} needs replyTo: the post it is about.`);
  return write(file, (db) => {
    let topic = findTopic(db, topicName);
    const createdTopic = !topic;
    if (!topic) {
      let parent: string | null = null;
      if (input.parent) {
        const found = findTopic(db, input.parent);
        if (!found) throw new Error(`No parent topic "${input.parent}". Create the job's topic first.`);
        parent = String(found.id);
      }
      const id = newId('t');
      db.run('INSERT INTO topics(id, title, purpose, parent, created_by, created) VALUES (?,?,?,?,?,?)', [id, topicName, input.purpose?.trim() ?? '', parent, author, now()]);
      topic = findTopic(db, id)!;
    }
    requireOpenTopic(db, String(topic.id));
    if (input.replyTo) {
      const target = rows(db, 'SELECT kind, role, topic FROM posts WHERE id = ?', [input.replyTo])[0];
      if (!target) throw new Error('replyTo must be an existing post id.');
      requireOpenTopic(db, String(target.topic));
      if (REVISIONS.includes(relation) && (target.role || !(CLAIM_KINDS as readonly string[]).includes(String(target.kind)))) throw new Error(`Only a finding, result or answer can be ${relation === 'withdraws' ? 'withdrawn' : relation === 'narrows' ? 'narrowed' : 'superseded'}.`);
      // Investigating a hypothesis, directly or by replying to work under it: bounded rounds, only while it is open.
      const h = (CLAIM_KINDS as readonly string[]).includes(input.kind) || input.kind === 'judgment' ? hypothesisAbove(db, input.replyTo) : undefined;
      if (h) {
        const state = h.state == null ? null : String(h.state);
        if (state && state !== 'open' && state !== 'claimed') throw new Error(`The hypothesis this work sits under is ${state}. Post a new hypothesis (relation branches) for a new line of inquiry.`);
        const { rounds, limit } = roundsOf(db, String(h.id));
        if (rounds >= limit) throw new Error(`The hypothesis this work sits under has had ${rounds} rounds of investigation, the limit. Resolve it with forum_update (supported, refuted or abandoned, saying why), or tell the person what another round would look for: only they can allow one.`);
        if (input.kind === 'judgment' && String(h.id) === input.replyTo) {
          // A round is judged by a session that did not raise the hypothesis or investigate in that round.
          if (sameWriter(h, input.actor, author)) throw new Error('You raised this hypothesis, so another agent session judges it.');
          const last = Number(rows(db, "SELECT COALESCE(MAX(seq), 0) AS n FROM posts WHERE reply_to = ? AND role = 'judgment'", [String(h.id)])[0].n);
          if (claimsUnder(db, String(h.id)).some((c) => Number(c.seq) > last && sameWriter(c, input.actor, author))) {
            throw new Error('You investigated in this round, so another agent session judges it. A judge reads the round\'s work fresh.');
          }
        }
      }
    }
    if (research?.role === 'hypothesis') {
      const root = rootTopicId(db, String(topic.id));
      const open = Number(rows(db, `SELECT COUNT(*) AS n FROM posts p JOIN tracked k ON k.post = p.id WHERE p.topic IN (${subtreeSql}) AND p.role = 'hypothesis' AND k.state IN ('open','claimed','blocked')`, [root])[0].n);
      if (open >= MAX_OPEN_HYPOTHESES) throw new Error(`This job already has ${open} open hypotheses, the most at once. Resolve some (supported, refuted or abandoned) before opening another.`);
    }
    if (research?.role === 'baseline') {
      // A baseline is a session's first answer, before it has seen the job's other work.
      const root = rootTopicId(db, String(topic.id));
      const who = input.actor ? ['actor = ?', input.actor] : ['author = ?', author];
      const earlier = rows(db, `SELECT id FROM posts WHERE topic IN (${subtreeSql}) AND ${who[0]} AND role <> 'baseline' LIMIT 1`, [root, who[1]])[0];
      if (earlier) throw new Error('A baseline is your first answer to the job, before other work. Your session has already posted in this job, so post a finding or note instead.');
    }
    const id = newId('p');
    const created = now();
    insertPost(db, { id, topic: String(topic.id), kind: storedKind, title, author, body, refs: JSON.stringify(cleanRefs), replyTo: input.replyTo ?? null, created, relation, role: research?.role ?? '' }, input);
    if ((TRACKED_KINDS as readonly string[]).includes(storedKind)) db.run('INSERT INTO tracked(post, state, owner, due, updated) VALUES (?,?,?,?,?)', [id, 'open', null, input.due ?? null, created]);
    linkConversation(db, input.conversation, String(topic.id));
    return { post: toPost(rows(db, `${POST_SELECT} WHERE p.id = ?`, [id])[0]), createdTopic };
  });
}

interface Transition { from: TrackedState[]; to: TrackedState; kinds: readonly string[]; ownerOnly?: boolean; noteRequired?: boolean }

const TASK = ['task'];
const DISCUSSION = ['question', 'challenge'];
const TRANSITIONS: Record<UpdateAction, Transition> = {
  claim: { from: ['open'], to: 'claimed', kinds: TASK },
  release: { from: ['claimed'], to: 'open', kinds: TASK, ownerOnly: true },
  block: { from: ['open', 'claimed'], to: 'blocked', kinds: TASK, noteRequired: true },
  done: { from: ['claimed'], to: 'done', kinds: TASK, ownerOnly: true, noteRequired: true },
  resolve: { from: ['open'], to: 'resolved', kinds: DISCUSSION, noteRequired: true },
  cancel: { from: ['open', 'claimed', 'blocked'], to: 'cancelled', kinds: TRACKED_KINDS, noteRequired: true },
  reopen: { from: ['blocked', 'done', 'resolved', 'cancelled'], to: 'open', kinds: TRACKED_KINDS, noteRequired: true },
};

/**
 * Moves a task, question or challenge, and records the move as a status
 * post replying to it, so the history is in the thread. A claim only
 * succeeds on an open task, so two agents never hold the same task. A
 * question or challenge is resolved with a note saying how (the answer or
 * response that settled it), not by an answer arriving.
 */
export async function forumUpdate(file: string, input: { item: string; action: string; author: string; note?: string } & Provenance): Promise<{ item: Post; status: Post }> {
  const author = shortText(input.author, 'author', 120);
  requireAgentAuthor(author, input.origin);
  const actor = input.actor ?? '';
  if (!(UPDATE_ACTIONS as readonly string[]).includes(input.action)) throw new Error(`action must be one of ${UPDATE_ACTIONS.join(', ')}.`);
  const rule = TRANSITIONS[input.action as UpdateAction];
  const note = input.note?.trim() ?? '';
  return write(file, (db) => {
    const current = rows(db, `${POST_SELECT} WHERE p.id = ?`, [text(input.item, 'item', 40)])[0];
    if (!current || current.state == null) throw new Error('No task, question or challenge has that id. Use forum_read with openItems to see them.');
    requireOpenTopic(db, String(current.topic));
    if (!rule.kinds.includes(String(current.kind))) throw new Error(`${input.action} does not apply to a ${toText(current.kind)}.`);
    if (rule.noteRequired && !note) throw new Error(`${input.action} needs a note (${input.action === 'done' ? 'what was delivered and where' : input.action === 'resolve' ? 'what settled it' : 'why'}).`);
    const state = current.state as TrackedState;
    if (!rule.from.includes(state)) {
      throw new Error(`Cannot ${input.action} a ${toText(current.kind)} that is ${state}${current.owner ? ` (held by ${toText(current.owner)})` : ''}.`);
    }
    // A task claimed in a recorded session stays that session's, whatever name another writer uses.
    const ownerActor = String(current.owner_actor ?? '');
    if (rule.ownerOnly && (ownerActor ? ownerActor !== actor : current.owner !== author)) throw new Error(`Only ${toText(current.owner)}, the agent session that claimed this task, can ${input.action} it.`);
    if (input.action === 'resolve' && actor && current.kind === 'challenge' && current.reply_to) {
      // A claim's own session does not settle a challenge to it: the challenger or another session does.
      const target = rows(db, 'SELECT actor FROM posts WHERE id = ?', [String(current.reply_to)])[0];
      if (target?.actor && target.actor === actor && current.actor !== actor) throw new Error('This challenge is about a post your session wrote, so another agent session (or the challenger) has to resolve it. Answer it with a response post instead.');
    }
    // Settling a hypothesis is a judgment: not by the session that raised it (it can still cancel it as abandoned).
    if (input.action === 'resolve' && current.role === 'hypothesis' && sameWriter(current, actor || undefined, author)) {
      throw new Error('You raised this hypothesis, so another agent session settles it. You can cancel it (abandoned) with a note saying why.');
    }
    const owner = rule.to === 'claimed' ? author : rule.to === 'open' ? null : current.owner;
    const nextOwnerActor = rule.to === 'claimed' ? actor : rule.to === 'open' ? '' : ownerActor;
    const at = now();
    db.run('UPDATE tracked SET state = ?, owner = ?, owner_actor = ?, updated = ? WHERE post = ?', [rule.to, owner, nextOwnerActor, at, current.id]);
    const statusId = newId('p');
    const body = `${input.action}: ${state} -> ${rule.to}${note ? `. ${note}` : ''}`;
    insertPost(db, { id: statusId, topic: String(current.topic), kind: 'status', title: `${input.action[0].toUpperCase()}${input.action.slice(1)} (${state} to ${rule.to}): ${String(current.title || derivedTitle(String(current.kind), String(current.body)))}`.slice(0, 120), author, body, refs: '[]', replyTo: String(current.id), created: at }, input);
    linkConversation(db, input.conversation, String(current.topic));
    return {
      item: toPost(rows(db, `${POST_SELECT} WHERE p.id = ?`, [current.id])[0]),
      status: toPost(rows(db, `${POST_SELECT} WHERE p.id = ?`, [statusId])[0]),
    };
  });
}

export interface ReadInput {
  topic?: string;
  since?: number;
  kind?: string;
  openItems?: boolean;
  /** One post and every reply to it, in order. */
  thread?: string;
  limit?: number;
}

/**
 * Topics (no topic given), a topic's posts after `since` (a job's topic
 * includes its sub-topics), one post's thread, or the open tasks,
 * questions and challenges. `latest` is the cursor for the next read.
 */
export async function forumRead(file: string, input: ReadInput = {}): Promise<Record<string, unknown>> {
  const db = await load(file);
  try {
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 100) || 100, 1), 500);
    const latest = Number(rows(db, 'SELECT COALESCE(MAX(seq), 0) AS n FROM posts')[0].n);
    if (input.thread) {
      const posts = rows(db, `${POST_SELECT} WHERE p.id = ? OR p.reply_to = ? ORDER BY p.seq`, [input.thread, input.thread]).map(toPost);
      if (!posts.length) return { posts: [], latest, note: 'No post has that id.' };
      return { posts, latest };
    }
    if (input.openItems) {
      const params: SqlValue[] = [];
      let where = '';
      if (input.topic) {
        const topic = findTopic(db, input.topic);
        if (!topic) return { items: [], latest };
        where = ` WHERE topic IN (${subtreeSql})`;
        params.push(String(topic.id));
      }
      return { items: rows(db, `SELECT * FROM open_items${where} ORDER BY updated LIMIT ${limit}`, params), latest };
    }
    if (!input.topic) {
      const topics = rows(db, `SELECT t.id, t.title, t.purpose, t.parent, t.status, COUNT(p.seq) AS posts, COALESCE(MAX(p.seq), 0) AS last_seq,
        (SELECT COUNT(*) FROM open_items o WHERE o.topic = t.id) AS open_items
        FROM topics t LEFT JOIN posts p ON p.topic = t.id GROUP BY t.id ORDER BY last_seq DESC LIMIT ${limit}`);
      return { file: FORUM_FILE, topics, latest };
    }
    const topic = findTopic(db, input.topic);
    if (!topic) return { posts: [], latest, note: 'No topic has that id or title yet; forum_post creates it.' };
    const params: SqlValue[] = [String(topic.id), Math.max(0, Math.trunc(input.since ?? 0))];
    let filter = '';
    if (input.kind) {
      // Research kinds are stored as a role; filter on that.
      filter = input.kind in RESEARCH_KINDS ? ' AND p.role = ?' : " AND p.kind = ? AND p.role = ''";
      params.push(input.kind);
    }
    const posts = rows(db, `${POST_SELECT} WHERE p.topic IN (${subtreeSql}) AND p.seq > ?${filter} ORDER BY p.seq LIMIT ${limit + 1}`, params).map(toPost);
    const more = posts.length > limit;
    const subtopics = rows(db, 'SELECT id, title FROM topics WHERE parent = ?', [String(topic.id)]);
    return { topic: { id: topic.id, title: topic.title, purpose: topic.purpose, parent: topic.parent, status: topic.status }, subtopics, posts: posts.slice(0, limit), more, latest };
  } finally {
    db.close();
  }
}

export interface CheckSourceInput extends Provenance {
  post: string;
  ref: string;
  author: string;
  verdict: string;
  quote?: string;
  note?: string;
}

/**
 * Records one agent's independent re-read of one ref behind a claim. The
 * checker may not be the claim's author; supports/partly need the exact
 * words from the source. When the ref is a plain-text file inside `root`
 * (the vault), the quote must occur in it or the check is refused.
 */
export async function forumCheckSource(file: string, input: CheckSourceInput, root?: string): Promise<{ check: Record<string, unknown>; claim: ClaimStatus }> {
  const author = shortText(input.author, 'author', 120);
  requireAgentAuthor(author, input.origin);
  const actor = input.actor ?? '';
  const ref = text(input.ref, 'ref', 2000);
  const note = (input.note ?? '').trim().normalize('NFC');
  const quote = (input.quote ?? '').trim().normalize('NFC');
  if (!(VERDICTS as readonly string[]).includes(input.verdict)) throw new Error(`verdict must be one of ${VERDICTS.join(', ')}.`);
  if ((input.verdict === 'supports' || input.verdict === 'partly') && !quote) throw new Error(`A '${input.verdict}' check needs the exact words from the source that support the claim (quote).`);
  if (quote.length > MAX_QUOTE) throw new Error(`Quote only the words that carry the claim (at most ${MAX_QUOTE} characters).`);
  if (input.verdict !== 'supports' && !note && !quote) throw new Error(`A '${input.verdict}' check needs a note saying what the source actually says or why it could not be read.`);
  let matched: number | null = null;
  if (quote && root && TEXT_SUFFIXES.has(path.extname(ref).toLowerCase())) {
    const base = path.resolve(root);
    const target = path.resolve(base, ref);
    if (target === base || target.startsWith(base + path.sep)) {
      let source: string | null = null;
      try {
        source = (await fs.readFile(target, 'utf8')).replace(/^\uFEFF/, '');
      } catch {
        source = null; // not a vault file (an email id, a link): recorded, not machine-matched
      }
      if (source !== null) {
        matched = normalizeForMatch(source).includes(normalizeForMatch(quote)) ? 1 : 0;
        if (!matched && (input.verdict === 'supports' || input.verdict === 'partly')) {
          throw new Error('That quote does not appear in the source. Re-read it and quote its exact words, or record not_found / contradicts.');
        }
      }
    }
  }
  return write(file, (db) => {
    const claim = rows(db, `${POST_SELECT} WHERE p.id = ?`, [text(input.post, 'post', 40)])[0];
    if (!claim) throw new Error('No post has that id.');
    requireOpenTopic(db, String(claim.topic));
    if (!(CLAIM_KINDS as readonly string[]).includes(String(claim.kind))) throw new Error(`Source checks are for claims (${CLAIM_KINDS.join(', ')}), not a ${toText(claim.kind)}.`);
    if (String(claim.author) === author) throw new Error('The author of a claim cannot check its own sources. Another agent, with fresh context, re-reads them.');
    if (actor && String(claim.actor ?? '') === actor) {
      throw new Error(`Your agent session wrote this claim (as "${toText(claim.author)}"), so it cannot check it under another name. Hand the check to a helper agent: give it only the claim and its refs, and let it re-read them.`);
    }
    const refs = JSON.parse(String(claim.refs ?? '[]')) as string[];
    if (!refs.includes(ref)) throw new Error(`"${ref}" is not one of this claim's refs (${refs.join(', ') || 'it has none'}). Check each ref the claim rests on.`);
    const taken = rows(db, "SELECT actor FROM source_checks WHERE post = ? AND ref = ? AND checker = ? AND actor <> ''", [String(claim.id), ref, author])[0];
    if (taken && taken.actor !== actor) throw new Error(`Another agent session already checked this ref as "${author}". Use your own name.`);
    if (actor) {
      const earlier = rows(db, 'SELECT checker FROM source_checks WHERE post = ? AND ref = ? AND actor = ? AND checker <> ?', [String(claim.id), ref, actor, author])[0];
      if (earlier) throw new Error(`Your agent session already checked this ref as "${toText(earlier.checker)}". One session counts as one checker; to change that check, use author "${toText(earlier.checker)}".`);
    }
    const at = now();
    db.run(`INSERT INTO source_checks(post, ref, checker, verdict, quote, quote_matched, note, created, actor) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(post, ref, checker) DO UPDATE SET verdict = excluded.verdict, quote = excluded.quote, quote_matched = excluded.quote_matched, note = excluded.note, created = excluded.created, actor = excluded.actor`,
      [String(claim.id), ref, author, input.verdict, quote, matched, note, at, actor]);
    const body = `Source check (${input.verdict}) of ${ref}:${quote ? ` "${quote}"` : ''}${note ? ` ${note}` : ''}`;
    insertPost(db, { id: newId('p'), topic: String(claim.topic), kind: 'review', title: `Source check (${input.verdict}) of ${path.basename(ref)}: ${String(claim.title || derivedTitle(String(claim.kind), String(claim.body)))}`.slice(0, 120), author, body, refs: JSON.stringify([ref]), replyTo: String(claim.id), created: at }, input);
    linkConversation(db, input.conversation, String(claim.topic));
    return { check: { post: String(claim.id), ref, checker: author, verdict: input.verdict, quoteMatched: matched }, claim: claimStatus(db, claim) };
  });
}

export interface ClaimStatus {
  post: string;
  kind: string;
  title: string;
  author: string;
  body: string;
  status: 'verified' | 'unverified' | 'narrow' | 'challenged' | 'disputed' | 'unsourced' | 'superseded' | 'narrowed' | 'withdrawn';
  /** The post that superseded, narrowed or withdrew this claim. */
  revisedBy?: string;
  why: string;
  refs: { ref: string; supportedBy: string[]; needed: number; against: Record<string, SqlValue>[]; partly: Record<string, SqlValue>[]; unreadableBy: string[] }[];
  openChallenges: string[];
  /**
   * What makes the checkers separate: 'sessions' when Marginalia recorded the
   * claim's session and every counted check's (each a different agent
   * session), 'names' when only the names the agents chose are known.
   */
  independence: 'sessions' | 'names';
  /**
   * Whether the claim adds something no agent's first answer had: computed,
   * never claimed. Its supporting quotes are compared with the baselines
   * (role baseline) posted in the same job before the claim.
   * new: verified, with at least one supporting quote no baseline contains.
   * new_unverified: such a quote, but the claim is not verified yet.
   * not_new: every supporting quote is already in a baseline.
   * unchecked: no supporting quotes yet. no_baseline: nothing to compare with.
   */
  novelty: { status: 'new' | 'new_unverified' | 'not_new' | 'unchecked' | 'no_baseline'; why: string; newQuotes: string[]; baselines: number };
}

/** Where one claim stands under strict sourcing. Only `verified` may be presented as established. */
export function claimStatus(db: Database, claim: Record<string, SqlValue>): ClaimStatus {
  const refs = JSON.parse(String(claim.refs ?? '[]')) as string[];
  const author = String(claim.author);
  const claimActor = String(claim.actor ?? '');
  // A recorded claim counts only recorded checks from other sessions; one session is one checker.
  const independence: ClaimStatus['independence'] = claimActor ? 'sessions' : 'names';
  // Evidence against a claim counts from any other writer; support counts only when it can't be the claim's own session.
  const checks = rows(db, 'SELECT ref, checker, verdict, quote, quote_matched, note, actor FROM source_checks WHERE post = ? ORDER BY seq', [String(claim.id)])
    .filter((c) => c.checker !== author && !(claimActor && c.actor === claimActor))
    .filter((c) => c.verdict !== 'supports' || !claimActor || c.actor);
  const who = (c: Record<string, SqlValue>) => (claimActor ? `session:${toText(c.actor)}` : `name:${toText(c.checker)}`);
  const distinct = (list: Record<string, SqlValue>[]) => {
    const seen = new Map<string, string>();
    for (const c of list) if (!seen.has(who(c))) seen.set(who(c), String(c.checker));
    return [...seen.values()].sort();
  };
  const open = rows(db, `SELECT p.id FROM posts p JOIN tracked k ON k.post = p.id WHERE p.reply_to = ? AND p.kind = 'challenge' AND k.state IN ('open','claimed','blocked')`, [String(claim.id)]);
  let disputed = false;
  let narrowed = false;
  const perRef = refs.map((ref) => {
    const mine = checks.filter((c) => c.ref === ref).map(({ actor: _a, ...c }) => c);
    const supportedBy = distinct(checks.filter((c) => c.ref === ref && c.verdict === 'supports'));
    const against = mine.filter((c) => c.verdict === 'contradicts' || c.verdict === 'not_found');
    const partly = mine.filter((c) => c.verdict === 'partly');
    disputed ||= against.length > 0;
    narrowed ||= partly.length > 0;
    return { ref, supportedBy, needed: Math.max(0, REQUIRED_CHECKERS - supportedBy.length), against, partly,
      unreadableBy: [...new Set(mine.filter((c) => c.verdict === 'unreadable').map((c) => String(c.checker)))].sort() };
  });
  let status: ClaimStatus['status'];
  let why: string;
  // A revised claim says so first: the original stays in the record, marked, with the post that revised it.
  const revisions = rows(db, `SELECT id, relation FROM posts WHERE reply_to = ? AND relation IN ('withdraws','supersedes','narrows') ORDER BY seq`, [String(claim.id)]);
  const revision = revisions.find((r) => r.relation === 'withdraws') ?? revisions.find((r) => r.relation === 'supersedes') ?? revisions.find((r) => r.relation === 'narrows');
  if (revision) {
    const [s, w] = revision.relation === 'withdraws' ? ['withdrawn', 'withdrawn by its author or a later post; do not present it'] as const
      : revision.relation === 'supersedes' ? ['superseded', 'replaced by a later claim; present that one instead'] as const
        : ['narrowed', 'restated more narrowly by a later claim; present that one instead'] as const;
    return { post: String(claim.id), kind: String(claim.kind), title: String(claim.title ?? ''), author, body: String(claim.body), status: s, why: `${w} (post ${toText(revision.id)})`, revisedBy: String(revision.id), refs: [], openChallenges: [], independence,
      novelty: { status: 'unchecked', why: 'revised; see the post that revised it', newQuotes: [], baselines: 0 } };
  }
  if (!refs.length) [status, why] = ['unsourced', 'the claim names no source; it can only be shown as an unsupported lead'];
  else if (disputed) [status, why] = ['disputed', 'a checker found the source contradicts the claim or does not contain it'];
  else if (open.length) [status, why] = ['challenged', 'an open challenge has not been resolved'];
  else if (narrowed) [status, why] = ['narrow', 'a checker found the source supports only part of the claim; restate it to what the source says'];
  else if (perRef.every((r) => r.needed === 0)) [status, why] = ['verified', independence === 'sessions'
    ? `every ref re-read and supported by ${REQUIRED_CHECKERS}+ checkers, each in its own agent session (recorded by Marginalia)`
    : `every ref re-read and supported by ${REQUIRED_CHECKERS}+ checkers with different names (no host recorded their sessions)`];
  else [status, why] = ['unverified', 'not every ref has been independently re-read and supported twice yet'];
  return { post: String(claim.id), kind: String(claim.kind), title: String(claim.title ?? ''), author, body: String(claim.body), status, why, refs: perRef, openChallenges: open.map((r) => String(r.id)), independence,
    novelty: noveltyOf(db, claim, checks.filter((c) => c.verdict === 'supports').map((c) => String(c.quote ?? '')).filter(Boolean), status === 'verified') };
}

/**
 * What a job already knew before a post at `beforeSeq`: its first answers
 * (baselines), and, for a job resumed after work had begun, everything posted
 * before its first baseline, with the quotes recorded on those earlier posts.
 * Restating earlier work therefore never counts as new.
 */
function knownBefore(db: Database, root: string, beforeSeq: number): { texts: string[]; baselines: number } {
  const baselines = rows(db, `SELECT seq, body FROM posts WHERE topic IN (${subtreeSql}) AND role = 'baseline' AND seq < ?`, [root, beforeSeq]);
  if (!baselines.length) return { texts: [], baselines: 0 };
  const first = Math.min(...baselines.map((b) => Number(b.seq)));
  const earlier = rows(db, `SELECT id, title, body FROM posts WHERE topic IN (${subtreeSql}) AND seq < ?`, [root, first]);
  const earlierQuotes = earlier.length
    ? rows(db, `SELECT quote FROM source_checks WHERE quote <> '' AND post IN (${earlier.map(() => '?').join(',')})`, earlier.map((r) => String(r.id)))
    : [];
  const texts = [...baselines.map((b) => String(b.body)), ...earlier.map((r) => `${toText(r.title)}\n${toText(r.body)}`), ...earlierQuotes.map((q) => String(q.quote))].map(normalizeForMatch);
  return { texts, baselines: baselines.length };
}

function noveltyOf(db: Database, claim: Record<string, SqlValue>, quotes: string[], verified: boolean): ClaimStatus['novelty'] {
  const root = rootTopicId(db, String(claim.topic));
  const known = knownBefore(db, root, Number(claim.seq));
  const baselines = known.texts;
  if (!known.baselines) return { status: 'no_baseline', why: 'no first answers (baselines) were recorded in this job before this claim, so there is nothing to compare it with', newQuotes: [], baselines: 0 };
  if (!quotes.length) return { status: 'unchecked', why: 'no source check has quoted its evidence yet', newQuotes: [], baselines: baselines.length };
  const fresh = [...new Set(quotes)].filter((q) => !baselines.some((b) => b.includes(normalizeForMatch(q))));
  const n = known.baselines;
  if (!fresh.length) return { status: 'not_new', why: `every supporting quote was already known: in one of the ${n} first answers or in the job's earlier work`, newQuotes: [], baselines: n };
  return verified
    ? { status: 'new', why: `verified, and ${fresh.length} supporting quote${fresh.length === 1 ? '' : 's'} appear${fresh.length === 1 ? 's' : ''} in none of the ${n} first answers`, newQuotes: fresh, baselines: n }
    : { status: 'new_unverified', why: `${fresh.length} supporting quote${fresh.length === 1 ? '' : 's'} appear${fresh.length === 1 ? 's' : ''} in none of the ${n} first answers, but the claim is not verified yet`, newQuotes: fresh, baselines: n };
}

/**
 * Where each hypothesis in a job stands, and a decision by fixed rules on
 * whether to keep investigating. A round is the claims posted on a
 * hypothesis up to the judgment that closes it. Stop when the hypothesis is
 * settled, the round limit is reached, or the last round found no new
 * evidence (no supporting quote that is not in a first answer or an earlier
 * round); judge when a round's evidence has no judgment yet.
 */
export async function forumResearchStatus(file: string, topic: string): Promise<Record<string, unknown>> {
  const db = await load(file);
  try {
    const found = findTopic(db, topic);
    if (!found) return { note: 'No topic has that id or title.' };
    const root = rootTopicId(db, String(found.id));
    const inJob = (sql: string, params: SqlValue[] = []) => rows(db, sql.replace('IN_JOB', `topic IN (${subtreeSql})`), [root, ...params]);
    const baselines = inJob("SELECT author, actor FROM posts WHERE IN_JOB AND role = 'baseline'");
    const baselineBodies = knownBefore(db, root, Number.MAX_SAFE_INTEGER).texts;
    const quotesOf = (claimIds: string[]) => claimIds.length
      ? rows(db, `SELECT quote FROM source_checks WHERE verdict = 'supports' AND quote <> '' AND post IN (${claimIds.map(() => '?').join(',')})`, claimIds).map((r) => normalizeForMatch(String(r.quote)))
      : [];
    const hypotheses = rows(db, `SELECT p.*, k.state FROM posts p LEFT JOIN tracked k ON k.post = p.id WHERE p.topic IN (${subtreeSql}) AND p.role = 'hypothesis' ORDER BY p.seq`, [root]).map((h) => {
      const { rounds, limit } = roundsOf(db, String(h.id));
      const judgments = rows(db, "SELECT seq, relation, title FROM posts WHERE reply_to = ? AND role = 'judgment' ORDER BY seq", [String(h.id)]);
      const claims = claimsUnder(db, String(h.id));
      // Claims grouped into rounds by the judgments that closed them; the open round is last.
      const bounds = [...judgments.map((j) => Number(j.seq)), Infinity];
      const roundClaims = bounds.map((end, i) => claims.filter((c) => Number(c.seq) < end && (i === 0 || Number(c.seq) > bounds[i - 1])).map((c) => String(c.id)));
      const seen = [...baselineBodies];
      const newPerRound = roundClaims.map((ids) => {
        const fresh = quotesOf(ids).filter((q) => !seen.some((b) => b.includes(q)));
        seen.push(...fresh);
        return new Set(fresh).size;
      });
      const last = judgments[judgments.length - 1];
      const verdict = !last ? 'not judged' : last.relation === 'supports' ? 'supported' : last.relation === 'contradicts' ? 'refuted' : 'unresolved';
      const pending = roundClaims[roundClaims.length - 1].length;
      const lastClosed = rounds ? newPerRound[rounds - 1] : null;
      const state = String(h.state ?? 'open');
      const [next, why] = state !== 'open' && state !== 'claimed' ? ['stop', `settled (${state})`]
        : pending && rounds < limit ? ['judge', `round ${rounds + 1} has ${pending} claim${pending === 1 ? '' : 's'} waiting for a judgment`]
        : rounds >= limit ? ['stop', `the round limit (${limit}) is reached: resolve it, or ask the person to allow another round`]
        : rounds > 0 && lastClosed === 0 ? ['stop', `round ${rounds} found no new evidence: resolve it with what is known`]
        : ['continue', rounds ? `round ${rounds} found ${lastClosed} new piece${lastClosed === 1 ? '' : 's'} of evidence: investigate round ${rounds + 1}` : 'not investigated yet: investigate round 1'];
      return { id: String(h.id), title: String(h.title), state, rounds, limit, verdict, newEvidenceByRound: newPerRound.slice(0, rounds), waitingForJudgment: pending, next, why };
    });
    const claims = inJob(`SELECT * FROM posts WHERE IN_JOB AND role = '' AND kind IN (${CLAIM_KINDS.map(() => '?').join(',')}) ORDER BY seq`, [...CLAIM_KINDS]).map((c) => claimStatus(db, c));
    const sessions = new Set(baselines.map((b) => String(b.actor || `name:${toText(b.author)}`)));
    return {
      job: String(rows(db, 'SELECT title FROM topics WHERE id = ?', [root])[0].title),
      baselines: { count: baselines.length, sessions: sessions.size, authors: [...new Set(baselines.map((b) => String(b.author)))] },
      hypotheses,
      newFindings: claims.filter((c) => c.novelty.status === 'new').map((c) => ({ post: c.post, title: c.title, author: c.author, why: c.novelty.why, newQuotes: c.novelty.newQuotes })),
      leads: claims.filter((c) => c.novelty.status === 'new_unverified').map((c) => ({ post: c.post, title: c.title, why: c.novelty.why })),
      rule: "Only a 'new' finding is a discovery: verified, with evidence no first answer had. Use lineage on it to show how it emerged.",
    };
  } finally {
    db.close();
  }
}

/**
 * Every claim in the jobs this conversation worked in (each linked topic's
 * whole job), with its status: what the host checks an answer against.
 */
export async function forumConversationClaims(file: string, conversation: string): Promise<ClaimStatus[]> {
  return (await forumConversationWork(file, conversation)).claims;
}

/** The claims, plus every post id, in the jobs this conversation worked in. */
export async function forumConversationWork(file: string, conversation: string): Promise<{ claims: ClaimStatus[]; postIds: Set<string> }> {
  const db = await load(file);
  try {
    const roots = [...new Set(rows(db, 'SELECT topic FROM conversation_topics WHERE conversation = ?', [conversation]).map((r) => rootTopicId(db, String(r.topic))))];
    const claims: ClaimStatus[] = [];
    const postIds = new Set<string>();
    for (const root of roots) {
      for (const p of rows(db, `SELECT * FROM posts WHERE topic IN (${subtreeSql}) ORDER BY seq`, [root])) {
        postIds.add(String(p.id));
        if (p.role === '' && (CLAIM_KINDS as readonly string[]).includes(String(p.kind))) claims.push(claimStatus(db, p));
      }
    }
    return { claims, postIds };
  } finally {
    db.close();
  }
}

export interface LineageNode { id: string; kind: string; title: string; author: string; relation: string; created: string; state?: string }

/**
 * How a post came to be and what grew from it: the chain of posts it replies
 * to, back to the start, and every reply below it with how each relates
 * (supports, contradicts, supersedes, branches...). Shows how a finding emerged.
 */
export async function forumLineage(file: string, postId: string): Promise<{ post: LineageNode; ancestors: LineageNode[]; descendants: (LineageNode & { depth: number; replyTo: string })[] } | null> {
  const db = await load(file);
  try {
    const node = (r: Record<string, SqlValue>): LineageNode => ({ id: String(r.id), kind: String(r.role || r.kind), title: String(r.title ?? ''), author: String(r.author), relation: String(r.relation ?? ''), created: String(r.created), ...(r.state != null ? { state: String(r.state) } : {}) });
    const get = (id: string) => rows(db, `${POST_SELECT} WHERE p.id = ?`, [id])[0];
    const start = get(postId);
    if (!start) return null;
    const ancestors: LineageNode[] = [];
    const seen = new Set([String(start.id)]);
    for (let parent = start.reply_to; parent && ancestors.length < 50; ) {
      const row = get(String(parent));
      if (!row || seen.has(String(row.id))) break;
      seen.add(String(row.id));
      ancestors.unshift(node(row));
      parent = row.reply_to;
    }
    const descendants: (LineageNode & { depth: number; replyTo: string })[] = [];
    let frontier = [String(start.id)];
    for (let depth = 1; frontier.length && depth <= 8 && descendants.length < 200; depth++) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const r of rows(db, `${POST_SELECT} WHERE p.reply_to = ? ORDER BY p.seq`, [id])) {
          if (seen.has(String(r.id)) || descendants.length >= 200) continue;
          seen.add(String(r.id));
          descendants.push({ ...node(r), depth, replyTo: id });
          next.push(String(r.id));
        }
      }
      frontier = next;
    }
    return { post: node(start), ancestors, descendants };
  } finally {
    db.close();
  }
}

/** Every claim (in a topic and its sub-topics, or the whole forum) with its sourcing status. */
export async function forumSourceStatus(file: string, topic?: string): Promise<Record<string, unknown>> {
  const db = await load(file);
  try {
    const params: SqlValue[] = [...CLAIM_KINDS];
    let where = `p.kind IN (${CLAIM_KINDS.map(() => '?').join(',')})`;
    if (topic) {
      const found = findTopic(db, topic);
      if (!found) return { claims: [], summary: {}, note: 'No topic has that id or title.' };
      where += ` AND p.topic IN (${subtreeSql})`;
      params.push(String(found.id));
    }
    const claims = rows(db, `${POST_SELECT} WHERE ${where} ORDER BY p.seq`, params).map((c) => claimStatus(db, c));
    const summary: Record<string, number> = {};
    for (const c of claims) summary[c.status] = (summary[c.status] ?? 0) + 1;
    return { claims, summary, requiredCheckers: REQUIRED_CHECKERS, rule: "Present only 'verified' claims as established. Show every other status as a lead with its reason." };
  } finally {
    db.close();
  }
}
