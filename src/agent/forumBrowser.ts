import { spawn } from 'child_process';
import { existsSync, promises as fs } from 'fs';
import path from 'path';
import type { Database, SqlValue } from 'sql.js';
import { loadSql } from './vaultDatabase';
import { claimStatus, loadForum } from './workForum';

import { t } from '../i18n/t';
/**
 * One conversation's part of the agent forum, for people to read: in
 * Marginalia's own preview, and in DB Browser for SQLite when it is
 * installed. Both read a filtered snapshot, never the live file: the forum
 * stays the record of truth, a viewer can't change it, and an open viewer
 * never holds the file Marginalia's writers rename into place (on Windows an
 * open handle would make those writes fail).
 */

export interface ForumScope {
  /** Forum conversation key (forumConversationKey). */
  conversation?: string;
  /** A topic id or title; its sub-topics are included. */
  topic?: string;
}

export interface ForumSlice {
  topics: { id: string; title: string; parent: string | null; status: string; posts: number; closedBy?: string }[];
  /** Header row first: what the preview shows. */
  rows: string[][];
  /** Full posts for the standalone reader; preview table remains compatible. */
  posts: Record<string, string>[];
  postCount: number;
  openItems: number;
  /** A complete SQLite file holding only these topics, plus the forum_posts view. */
  snapshot: Uint8Array;
}

/** What the readable view shows, in order (DB Browser shows them all). */
export const FORUM_VIEW_COLUMNS = ['When', 'Topic', 'Title', 'Kind', 'Relation', 'Author', 'Model', 'Origin', 'State', 'Sourcing', 'Post', 'Refs', 'Reply to', 'Post id', 'Hash'];
/** The columns the preview table shows; ids and hashes stay in DB Browser and forum_verify. */
export const FORUM_PREVIEW_COLUMNS = ['When', 'Topic', 'Title', 'Kind', 'Relation', 'Author', 'Model', 'State', 'Sourcing', 'Post'];
const PREVIEW_BODY_CHARS = 1200;

function all(db: Database, sql: string, params: SqlValue[] = []): Record<string, SqlValue>[] {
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

const SUBTREE = 'WITH RECURSIVE sub(id) AS (SELECT id FROM scope UNION SELECT t.id FROM topics t JOIN sub ON t.parent = sub.id) SELECT id FROM sub';

/** The topics in scope (with sub-topics), or none when the conversation never used the forum. */
function scopedTopicIds(db: Database, scope: ForumScope): string[] {
  db.run('CREATE TEMP TABLE IF NOT EXISTS scope(id TEXT PRIMARY KEY)');
  db.run('DELETE FROM scope');
  if (scope.topic?.trim()) {
    const name = scope.topic.trim().normalize('NFC');
    for (const r of all(db, 'SELECT id FROM topics WHERE id = ? OR title = ?', [name, name])) db.run('INSERT OR IGNORE INTO scope VALUES (?)', [r.id]);
  }
  if (scope.conversation?.trim()) {
    for (const r of all(db, 'SELECT topic FROM conversation_topics WHERE conversation = ?', [scope.conversation.trim()])) db.run('INSERT OR IGNORE INTO scope VALUES (?)', [r.topic]);
  }
  return all(db, SUBTREE).map((r) => String(r.id));
}

/**
 * The readable view, created inside the snapshot: one row per post with its
 * topic title, tracked state and (for claims) sourcing status. Sourcing
 * counts distinct other agents whose checks support each ref, as the forum's
 * strict-sourcing rule does; see workForum.ts claimStatus for the full rule.
 */
const FORUM_POSTS_VIEW = `CREATE VIEW forum_posts AS
SELECT p.created AS "When", t.title AS "Topic", p.title AS "Title", CASE WHEN p.role <> '' THEN p.role ELSE p.kind END AS "Kind", p.relation AS "Relation", p.author AS "Author",
  CASE WHEN p.model <> '' THEN p.model ELSE '(not recorded)' END AS "Model",
  CASE WHEN p.origin <> '' THEN p.origin ELSE '(before provenance)' END AS "Origin", COALESCE(k.state, '') AS "State",
  CASE WHEN p.kind IN ('finding','result','answer') THEN
    (SELECT COUNT(*) FROM source_checks c WHERE c.post = p.id AND c.verdict IN ('supports','partly')) || ' supporting check(s), ' ||
    (SELECT COUNT(*) FROM source_checks c WHERE c.post = p.id AND c.verdict IN ('contradicts','not_found','unreadable')) || ' failing'
  ELSE '' END AS "Sourcing",
  p.body AS "Post", p.refs AS "Refs", COALESCE(p.reply_to, '') AS "Reply to", p.id AS "Post id", p.hash AS "Hash"
FROM posts p JOIN topics t ON t.id = p.topic LEFT JOIN tracked k ON k.post = p.id
ORDER BY p.seq`;

/**
 * How the agents worked together: who answered, reviewed, challenged,
 * checked or moved whose posts, how often, and when. Status posts by an
 * item's own author (claiming then finishing a task) are left out.
 */
const INTERACTIONS_VIEW = `CREATE VIEW agent_interactions AS
SELECT r.author AS "From", p.author AS "To", CASE WHEN r.relation <> '' THEN r.relation WHEN r.role <> '' THEN r.role ELSE r.kind END AS "How", COUNT(*) AS "Times", MIN(r.created) AS "First", MAX(r.created) AS "Last",
  GROUP_CONCAT(DISTINCT t.title) AS "Topics"
FROM posts r JOIN posts p ON p.id = r.reply_to JOIN topics t ON t.id = r.topic
WHERE NOT (r.kind = 'status' AND r.author = p.author)
GROUP BY r.author, p.author, "How"
ORDER BY "Times" DESC, "First"`;

export async function sliceForum(forumFile: string, scope: ForumScope): Promise<ForumSlice> {
  if (!scope.conversation?.trim() && !scope.topic?.trim()) throw new Error(t('Say which conversation or topic to show.'));
  const live = await loadForum(forumFile);
  let copy: Database | null = null;
  try {
    const keep = scopedTopicIds(live, scope);
    // Assess against the complete record: a challenge in another topic still matters.
    const claims = new Map(all(live, "SELECT * FROM posts WHERE kind IN ('finding','result','answer')").map((r) => {
      const c = claimStatus(live, r);
      const novelty = c.novelty.status === 'new' ? ` · New finding: ${c.novelty.why}` : c.novelty.status === 'new_unverified' ? ` · Possible new finding: ${c.novelty.why}` : '';
      return [c.post, `${c.status}: ${c.why}${novelty}`];
    }));
    const SQL = await loadSql();
    copy = new SQL.Database(live.export());
    copy.run('CREATE TEMP TABLE keep(id TEXT PRIMARY KEY)');
    for (const id of keep) copy.run('INSERT INTO keep VALUES (?)', [id]);
    copy.exec(`
      DELETE FROM source_checks WHERE post NOT IN (SELECT id FROM posts WHERE topic IN (SELECT id FROM keep));
      DELETE FROM tracked WHERE post NOT IN (SELECT id FROM posts WHERE topic IN (SELECT id FROM keep));
      DELETE FROM posts WHERE topic NOT IN (SELECT id FROM keep);
      DELETE FROM conversation_topics WHERE topic NOT IN (SELECT id FROM keep);
      DELETE FROM topics WHERE id NOT IN (SELECT id FROM keep);
      DROP VIEW IF EXISTS forum_posts;
      DROP VIEW IF EXISTS agent_interactions;
      ${FORUM_POSTS_VIEW};
      ${INTERACTIONS_VIEW};
    `);
    if (scope.conversation?.trim()) copy.run('DELETE FROM conversation_topics WHERE conversation <> ?', [scope.conversation.trim()]);
    copy.exec('VACUUM');
    const topics: ForumSlice['topics'] = all(copy, 'SELECT t.id, t.title, t.parent, t.status, (SELECT COUNT(*) FROM posts p WHERE p.topic = t.id) AS posts FROM topics t ORDER BY t.created')
      .map((r) => ({ id: String(r.id), title: String(r.title), parent: r.parent == null ? null : String(r.parent), status: String(r.status), posts: Number(r.posts) }));
    for (const topic of topics) {
      const closed = all(live, `WITH RECURSIVE parents(id, parent, title, status) AS (
        SELECT id, parent, title, status FROM topics WHERE id = ? UNION
        SELECT t.id, t.parent, t.title, t.status FROM topics t JOIN parents p ON p.parent = t.id)
        SELECT title FROM parents WHERE status = 'closed' LIMIT 1`, [topic.id])[0];
      if (closed) topic.closedBy = String(closed.title);
    }
    const posts = all(copy, 'SELECT * FROM forum_posts').map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : String(v)])));
    for (const post of posts) if (claims.has(post['Post id'])) post.Sourcing = claims.get(post['Post id'])!;
    const body = all(copy, 'SELECT * FROM forum_posts').map((r) => FORUM_PREVIEW_COLUMNS.map((c) => {
      const value = r[c] == null ? '' : String(r[c]);
      return c === 'Post' && value.length > PREVIEW_BODY_CHARS ? `${value.slice(0, PREVIEW_BODY_CHARS)}… (full text in DB Browser or forum_read)` : value;
    }));
    const openItems = Number(all(copy, "SELECT COUNT(*) AS n FROM tracked WHERE state IN ('open','claimed','blocked')")[0].n);
    return { topics, posts, rows: [FORUM_PREVIEW_COLUMNS, ...body], postCount: body.length, openItems, snapshot: copy.export() };
  } finally {
    copy?.close();
    live.close();
  }
}

/** Where DB Browser for SQLite is installed, or null. MARGINALIA_DB_BROWSER overrides. */
export function findDbBrowser(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, exists: (p: string) => boolean = existsSync): string | null {
  const candidates: string[] = [];
  if (env.MARGINALIA_DB_BROWSER) candidates.push(env.MARGINALIA_DB_BROWSER);
  if (platform === 'darwin') {
    const inner = t('DB Browser for SQLite.app/Contents/MacOS/DB Browser for SQLite');
    candidates.push(path.posix.join('/Applications', inner));
    if (env.HOME) candidates.push(path.posix.join(env.HOME, t('Applications'), inner));
  } else if (platform === 'win32') {
    const exe = path.win32.join(t('DB Browser for SQLite'), t('DB Browser for SQLite.exe'));
    for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, t('Programs'))]) if (base) candidates.push(path.win32.join(base, exe));
  } else {
    candidates.push('/usr/bin/sqlitebrowser', '/usr/local/bin/sqlitebrowser', '/snap/bin/sqlitebrowser');
  }
  return candidates.find((c) => exists(c)) ?? null;
}

/** Arguments that open a snapshot read-only on the readable view. */
export function dbBrowserArgs(snapshot: string): string[] {
  return ['-R', '-t', 'forum_posts', snapshot];
}

const KEEP_SNAPSHOTS = 10;

/** Writes the snapshot under `dir` and removes all but the newest few. Returns its path. */
export async function saveForumSnapshot(dir: string, name: string, bytes: Uint8Array, extension: 'sqlite' | 'html' = 'sqlite'): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}-${Date.now()}.${extension}`);
  await fs.writeFile(file, Buffer.from(bytes), { flag: 'wx' });
  const old = (await fs.readdir(dir)).filter((f) => f.endsWith(`.${extension}`)).map((f) => path.join(dir, f));
  const dated = await Promise.all(old.map(async (f) => ({ f, t: (await fs.stat(f)).mtimeMs })));
  for (const { f } of dated.sort((a, b) => b.t - a.t).slice(KEEP_SNAPSHOTS)) await fs.rm(f, { force: true });
  return file;
}

/** Opens the snapshot in DB Browser, detached so it outlives the caller. */
export function launchDbBrowser(executable: string, snapshot: string): void {
  const child = spawn(executable, dbBrowserArgs(snapshot), { detached: true, stdio: 'ignore' });
  child.on('error', () => { /* reported by the caller's existence check; nothing to clean up */ });
  child.unref();
}

/** Whether a conversation has any forum topics (cheap check for showing the button). */
export async function conversationHasForum(forumFile: string, conversation: string): Promise<boolean> {
  if (!existsSync(forumFile)) return false;
  const db = await loadForum(forumFile);
  try {
    return all(db, 'SELECT 1 FROM conversation_topics WHERE conversation = ? LIMIT 1', [conversation]).length > 0;
  } finally {
    db.close();
  }
}
