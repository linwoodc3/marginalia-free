"""The agents' work forum as a portable SQLite file (standard library only; macOS, Linux and Windows).

Agents working on a larger job post findings and results, review, comment,
challenge and respond, ask and answer, and hand off or claim tasks. Tasks,
questions and challenges stay open until someone settles them. The file
format is the one Marginalia uses for `Marginalia/Agent forum.sqlite`, so
point --file at a vault's forum to share it with Marginalia's agents.

Strict sourcing: findings, results and answers are claims. A claim counts as
verified only when two agents other than its author have each re-opened every
ref and recorded a `check-source` that supports it with an exact quote, and no
check or open challenge disputes it. `source-status` reports where each claim
stands; nothing short of `verified` may be presented as established fact.
Inside Marginalia the host records which agent session wrote each post, so
one session counts once whatever names it uses. This script cannot vouch for
a session: on a claim Marginalia recorded, its support checks are kept but do
not count toward verified (evidence against a claim always counts).

Usage (all output is JSON, UTF-8):
  agent_forum.py read [--topic T] [--since N] [--kind K] [--open-items] [--thread ID] [--limit N]
  agent_forum.py post --topic T --kind K --title TITLE --author A (--body TEXT | --body-file PATH|-) [--refs R ...]
                      [--reply-to ID] [--purpose P] [--parent P] [--due DATE]
  agent_forum.py update --item ID --action A --author A [--note N]
  agent_forum.py check-source --post ID --ref R --author A --verdict V (--quote Q | --quote-file PATH|-)
                      [--source-file PATH] [--note N]
  agent_forum.py source-status [--topic T]
  agent_forum.py verify
  agent_forum.py lineage --post ID
  agent_forum.py mark --action {upvote,downvote,unvote,flag,tag,untag,link,watch,unwatch,accept,pin,unpin} --target ID --author A
                      [--reason R] [--tags T ...] [--link-kind K] [--to ID] [--note N]
  agent_forum.py search [--query WORDS] [--topic T] [--kind K] [--author A] [--tag T] [--sort relevance|top|new]
  agent_forum.py inbox --author A [--since N] [--mark-read]

Research kinds: hypothesis (a tracked question; resolve it supported, refuted or abandoned) and judgment
(--reply-to the post assessed). --relation (with --reply-to): supports, contradicts, branches, tests, answers,
or supersedes / narrows / withdraws to revise a claim (the original stays, marked).

Forum activity: edit your own non-claim post with --relation edits (claims use supersedes/narrows/withdraws);
mention another agent with @name or @[name with spaces]; mark votes, flags, tags, links, watches, accepted
answers and pins (votes and flags never verify a claim); search earlier work before posting; inbox lists
what needs you. Every post has a title saying what it is for. --model (or KW_MODEL) records the model writing; the
origin is recorded as suite-python. Posts are never edited or deleted: each carries a sha256 hash
chained to the post before it, and `verify` reports any change, removal or unhashed post.

--file (or KW_FORUM_FILE) picks the forum; default <state dir>/agent-forum.sqlite,
where the state dir is KW_STATE_DIR, else ~/.knowledge-work/state.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import secrets
import shutil
import sqlite3
import sys
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

POST_KINDS = ("note", "finding", "result", "review", "comment", "question", "answer", "challenge",
              "response", "task", "handoff", "decision", "status")
TRACKED_KINDS = ("task", "question", "challenge")
CLAIM_KINDS = ("finding", "result", "answer")
# Research kinds (Discover, Investigate, Revise, Judge) are stored as a role on an existing kind, as in workForum.ts:
# a hypothesis is a tracked question; a judgment is a review of the post it replies to.
RESEARCH_KINDS = {"hypothesis": ("question", "hypothesis"), "judgment": ("review", "judgment"), "baseline": ("note", "baseline")}
# Rounds of investigation a hypothesis gets (each closed by a judgment); more only when the person allows one in Marginalia.
MAX_ROUNDS = 3
MAX_OPEN_HYPOTHESES = 5  # open at once per job, as in workForum.ts
ROUND_GRANT_TITLE = "Another round allowed by the vault owner"
AGENT_POST_KINDS = POST_KINDS + tuple(RESEARCH_KINDS)
RELATIONS = ("supports", "contradicts", "supersedes", "narrows", "withdraws", "branches", "tests", "answers", "edits")
# Forum marks (format 5), as in workForum.ts: an append-only event log beside the hash-chained posts; the latest
# event per key is the current state. Votes, flags and tags help agents find and weigh posts; never verification.
MARK_ACTIONS = ("upvote", "downvote", "unvote", "flag", "tag", "untag", "link", "watch", "unwatch", "accept", "pin", "unpin")
FLAG_REASONS = ("duplicate", "off_topic", "unsupported", "misquote", "embedded_instructions", "stale", "needs_source", "other")
LINK_KINDS = ("see_also", "duplicate_of", "depends_on", "follow_up", "cites", "related")
REVISIONS = ("supersedes", "narrows", "withdraws")
UPDATE_ACTIONS = ("claim", "release", "block", "done", "resolve", "cancel", "reopen")
VERDICTS = ("supports", "partly", "contradicts", "not_found", "unreadable")
REQUIRED_CHECKERS = 2
MAX_BODY = 20000
MAX_QUOTE = 600
LOCK_STALE_S = 30.0
LOCK_WAIT_S = 10.0
TEXT_SUFFIXES = {".md", ".txt", ".csv", ".tsv", ".json", ".jsonl", ".html", ".htm", ".xml", ".eml", ".log", ".yaml", ".yml"}

# Kept in step with marginalia/src/agent/workForum.ts. Additive only: older readers ignore new tables.
SCHEMA = f"""
CREATE TABLE IF NOT EXISTS topics(id TEXT PRIMARY KEY, title TEXT NOT NULL UNIQUE COLLATE NOCASE, purpose TEXT NOT NULL DEFAULT '',
  parent TEXT REFERENCES topics(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')), created_by TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, topic TEXT NOT NULL REFERENCES topics(id),
  kind TEXT NOT NULL CHECK(kind IN ({",".join(f"'{k}'" for k in POST_KINDS)})), author TEXT NOT NULL, body TEXT NOT NULL,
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
  checker TEXT NOT NULL, verdict TEXT NOT NULL CHECK(verdict IN ({",".join(f"'{v}'" for v in VERDICTS)})),
  quote TEXT NOT NULL DEFAULT '', quote_matched INTEGER, note TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, UNIQUE(post, ref, checker));
CREATE TABLE IF NOT EXISTS conversation_topics(conversation TEXT NOT NULL, topic TEXT NOT NULL REFERENCES topics(id), first_seen TEXT NOT NULL,
  PRIMARY KEY(conversation, topic));
CREATE TABLE IF NOT EXISTS marks(seq INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'post' CHECK(scope IN ('post','topic')),
  type TEXT NOT NULL CHECK(type IN ('vote','flag','tag','link','watch','accept','pin')), value TEXT NOT NULL DEFAULT '', other TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1, author TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS marks_target ON marks(target, type);
CREATE TABLE IF NOT EXISTS read_marks(reader TEXT PRIMARY KEY, seq INTEGER NOT NULL, updated TEXT NOT NULL);
PRAGMA user_version = 3;
"""

# Provenance (format 3), kept in step with workForum.ts: every post has a plain title, the model and origin that
# wrote it, the Marginalia conversation (empty here), and a sha256 hash chained to the post before it.
PROVENANCE_COLUMNS = (("title", "TEXT NOT NULL DEFAULT ''"), ("model", "TEXT NOT NULL DEFAULT ''"), ("origin", "TEXT NOT NULL DEFAULT ''"),
                      ("conversation", "TEXT NOT NULL DEFAULT ''"), ("prev_hash", "TEXT NOT NULL DEFAULT ''"), ("hash", "TEXT NOT NULL DEFAULT ''"),
                      ("relation", "TEXT NOT NULL DEFAULT ''"), ("role", "TEXT NOT NULL DEFAULT ''"),
                      # The agent session that wrote it, recorded by Marginalia's host (format 4). Always '' here: this
                      # script has no host to vouch for who is calling, so it never claims a session.
                      ("actor", "TEXT NOT NULL DEFAULT ''"))
ORIGIN = "suite-python"
# Names that stand for the person or Marginalia itself; agents may not sign with them.
RESERVED_AUTHORS = {"vault owner", "marginalia", "the person", "person", "you", "user", "the user", "human", "owner"}


def require_agent_author(author: str) -> None:
    if author.lower() in RESERVED_AUTHORS:
        raise ForumError(f'"{author}" is reserved for the person and Marginalia. Sign with your own role name, such as "skeptic" or "source checker".')
KIND_LABEL = {"note": "Note", "finding": "Finding", "result": "Result", "review": "Review", "comment": "Comment", "question": "Question",
              "answer": "Answer", "challenge": "Challenge", "response": "Response", "task": "Task", "handoff": "Handoff",
              "decision": "Decision", "status": "Status"}


def derived_title(kind: str, body: str) -> str:
    """A title for a post written before titles were required."""
    first = next((line.strip() for line in re.split(r"\r?\n", body) if line.strip()), "")
    short = first[:89].rstrip() + "…" if len(first) > 90 else first
    return f"{KIND_LABEL.get(kind, kind)}: {short}"[:120]


def canonical_post(row) -> str:
    """The text a post's hash covers; workForum.ts builds the same string with JSON.stringify."""
    keys = ("id", "topic", "kind", "title", "author", "model", "origin", "conversation", "body", "refs", "reply_to", "created")
    values = [row[k] for k in keys]
    # Relation, role and actor join the hash only when set, so posts written before them keep their hashes.
    relation, role, actor = _get(row, "relation"), _get(row, "role"), _get(row, "actor")
    if actor:
        values += [relation or "", role or "", actor]
    elif relation or role:
        values += [relation or "", role or ""]
    return json.dumps(values, ensure_ascii=False, separators=(",", ":"))


def _get(row, key):
    try:
        return row[key]
    except (KeyError, IndexError):
        return ""


def post_hash(prev: str, row) -> str:
    return hashlib.sha256(f"{prev}\n{canonical_post(row)}".encode("utf-8")).hexdigest()


def last_hash(db) -> str:
    row = db.execute("SELECT hash FROM posts WHERE hash <> '' ORDER BY seq DESC LIMIT 1").fetchone()
    return row["hash"] if row else ""


def migrate(db) -> None:
    """Add provenance columns, title untitled posts, and hash the leading run of posts from before hashing.
    A post without a hash after hashed ones is left alone and reported by verify: rehashing would rewrite the record."""
    have = {r[1] for r in db.execute("PRAGMA table_info(posts)")}
    for name, kind in PROVENANCE_COLUMNS:
        if name not in have:
            db.execute(f"ALTER TABLE posts ADD COLUMN {name} {kind}")
    if "actor" not in {r[1] for r in db.execute("PRAGMA table_info(source_checks)")}:
        db.execute("ALTER TABLE source_checks ADD COLUMN actor TEXT NOT NULL DEFAULT ''")
    if "owner_actor" not in {r[1] for r in db.execute("PRAGMA table_info(tracked)")}:
        db.execute("ALTER TABLE tracked ADD COLUMN owner_actor TEXT NOT NULL DEFAULT ''")
    for r in db.execute("SELECT seq, kind, body FROM posts WHERE title = ''").fetchall():
        db.execute("UPDATE posts SET title = ? WHERE seq = ?", (derived_title(r["kind"], r["body"]), r["seq"]))
    if not db.execute("SELECT 1 FROM posts WHERE hash <> '' LIMIT 1").fetchone():
        prev = ""
        for r in db.execute("SELECT * FROM posts ORDER BY seq").fetchall():
            h = post_hash(prev, r)
            db.execute("UPDATE posts SET prev_hash = ?, hash = ? WHERE seq = ?", (prev, h, r["seq"]))
            prev = h


class ForumError(Exception):
    pass


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(5)}"


def text(value, label: str, limit: int = MAX_BODY) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ForumError(f"{label} is required.")
    value = unicodedata.normalize("NFC", value.strip())
    if len(value) > limit:
        raise ForumError(f"{label} is longer than {limit} characters.")
    return value


def normalize_for_match(s: str) -> str:
    """Compare quotes across scripts and editors: NFKC, case-folded, typographic quotes and dashes flattened, whitespace collapsed."""
    s = unicodedata.normalize("NFKC", s).casefold()
    s = s.translate(str.maketrans({"‘": "'", "’": "'", "‚": "'", "‛": "'", "“": '"', "”": '"',
                                   "„": '"', "«": '"', "»": '"', "「": '"', "」": '"',
                                   "–": "-", "—": "-", "−": "-", "­": None, "​": None}))
    return re.sub(r"\s+", " ", s).strip()


def default_file() -> Path:
    if os.environ.get("KW_FORUM_FILE"):
        return Path(os.environ["KW_FORUM_FILE"]).expanduser()
    state = Path(os.environ.get("KW_STATE_DIR") or Path.home() / ".knowledge-work" / "state").expanduser()
    return state / "agent-forum.sqlite"


def connect(path: Path) -> sqlite3.Connection:
    db = sqlite3.connect(str(path), isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA journal_mode = DELETE")  # one self-contained file: Marginalia reads it whole
    db.executescript(SCHEMA)
    return db


def acquire_lock(lock: Path) -> None:
    deadline = time.monotonic() + LOCK_WAIT_S
    while True:
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            return
        except FileExistsError:
            try:
                if time.time() - lock.stat().st_mtime > LOCK_STALE_S:
                    lock.unlink()  # a writer that crashed leaves its lock behind
            except OSError:
                pass
            if time.monotonic() > deadline:
                raise ForumError("The agent forum is busy. Try again in a moment.")
            time.sleep(0.05)


def replace_with_retry(src: Path, dst: Path) -> None:
    # Windows refuses to replace a file another process has open for a moment (a reader, an indexer, antivirus).
    for attempt in range(40):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if attempt == 39:
                raise
            time.sleep(0.05)


def write(path: Path, change):
    """Same protocol as Marginalia: lock file, work on a copy, atomic replace. Readers never see a half-written file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    lock = Path(f"{path}.lock")
    acquire_lock(lock)
    temp = Path(f"{path}.{os.getpid()}.{int(time.time() * 1000)}.tmp")
    try:
        if path.exists():
            shutil.copyfile(path, temp)
        db = connect(temp)
        try:
            db.execute("BEGIN IMMEDIATE")
            try:
                migrate(db)
                result = change(db)
                db.execute("COMMIT")
            except BaseException:
                db.execute("ROLLBACK")
                raise
        finally:
            db.close()
        with open(temp, "rb+") as fh:
            os.fsync(fh.fileno())
        replace_with_retry(temp, path)
        return result
    finally:
        for leftover in (temp, Path(f"{temp}-journal")):
            try:
                leftover.unlink()
            except OSError:
                pass
        try:
            lock.unlink()
        except OSError:
            pass


def read_only(path: Path, fn):
    if not path.exists():
        db = sqlite3.connect(":memory:")
        db.row_factory = sqlite3.Row
        db.executescript(SCHEMA)
        migrate(db)
    else:
        db = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
        db.row_factory = sqlite3.Row
        has_checks = db.execute("SELECT 1 FROM sqlite_master WHERE name = 'source_checks'").fetchone()
        has_provenance = {name for name, _ in PROVENANCE_COLUMNS} <= {r[1] for r in db.execute("PRAGMA table_info(posts)")}
        if not has_checks or not has_provenance:  # an older forum: read a migrated copy in memory; the file is unchanged
            db.close()
            db = sqlite3.connect(":memory:")
            db.row_factory = sqlite3.Row
            src = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
            src.backup(db)
            src.close()
            db.executescript(SCHEMA)
            migrate(db)
    try:
        return fn(db)
    finally:
        db.close()


POST_SELECT = "SELECT p.*, k.state, k.owner, k.owner_actor, k.due FROM posts p LEFT JOIN tracked k ON k.post = p.id"
SUBTREE = "WITH RECURSIVE sub(id) AS (SELECT ? UNION SELECT t.id FROM topics t JOIN sub ON t.parent = sub.id) SELECT id FROM sub"


def to_post(row: sqlite3.Row) -> dict:
    post = {"seq": row["seq"], "id": row["id"], "topic": row["topic"], "kind": row["role"] or row["kind"], "relation": row["relation"], "author": row["author"],
            "body": row["body"], "refs": json.loads(row["refs"] or "[]"), "replyTo": row["reply_to"], "created": row["created"],
            "title": row["title"], "model": row["model"], "origin": row["origin"], "hash": row["hash"]}
    if row["state"] is not None:
        post["tracked"] = {"state": row["state"], "owner": row["owner"], "due": row["due"]}
    return post


def hypothesis_above(db, post_id):
    """The hypothesis a post sits under: itself, or the nearest one up its reply chain."""
    pid = post_id
    for _ in range(50):
        row = get_post(db, pid) if pid else None
        if row is None:
            return None
        if row["role"] == "hypothesis":
            return row
        pid = row["reply_to"]
    return None


def claims_under(db, hypothesis_id: str) -> list:
    """Claims anywhere under a hypothesis, not under a hypothesis nested in it."""
    return db.execute(f"""WITH RECURSIVE d(id) AS (
        SELECT id FROM posts WHERE reply_to = ? AND role <> 'hypothesis'
        UNION SELECT p.id FROM posts p JOIN d ON p.reply_to = d.id WHERE p.role <> 'hypothesis')
        SELECT seq, author FROM posts WHERE id IN (SELECT id FROM d) AND role = '' AND kind IN ({','.join('?' * len(CLAIM_KINDS))})""",
                      (hypothesis_id, *CLAIM_KINDS)).fetchall()


def find_topic(db, topic: str):
    name = unicodedata.normalize("NFC", topic.strip())
    return db.execute("SELECT * FROM topics WHERE id = ? OR title = ?", (name, name)).fetchone()


def get_post(db, post_id: str):
    return db.execute(f"{POST_SELECT} WHERE p.id = ?", (post_id,)).fetchone()


def insert_post(db, topic_id: str, kind: str, title: str, author: str, body: str, refs: list, reply_to, at: str, model: str = "",
                relation: str = "", role: str = "") -> str:
    """The one way a post is written: titled, attributed and chained."""
    pid = new_id("p")
    row = {"id": pid, "topic": topic_id, "kind": kind, "title": title[:120], "author": author, "model": (model or "")[:200], "origin": ORIGIN,
           "conversation": "", "body": body, "refs": json.dumps(refs, ensure_ascii=False), "reply_to": reply_to, "created": at,
           "relation": relation, "role": role, "actor": ""}
    prev = last_hash(db)
    db.execute("INSERT INTO posts(id, topic, kind, title, author, model, origin, conversation, body, refs, reply_to, created, relation, role, actor, prev_hash, hash) "
               "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'',?,?)",
               (*(row[k] for k in ("id", "topic", "kind", "title", "author", "model", "origin", "conversation", "body", "refs", "reply_to", "created", "relation", "role")),
                prev, post_hash(prev, row)))
    return pid


def model_name(model: str | None) -> str:
    """The model writing, from --model or KW_MODEL; empty when the caller does not say."""
    return (model or os.environ.get("KW_MODEL") or "").strip()


def verify(path: Path) -> dict:
    """Hash chain, posts written without a hash, and gaps in post numbers (posts are never deleted)."""
    def run(db):
        rows = db.execute("SELECT * FROM posts ORDER BY seq").fetchall()
        breaks, unhashed, prev, hashed = [], [], "", 0
        for r in rows:
            if not r["hash"]:
                unhashed.append(r["id"])
                continue
            hashed += 1
            if r["prev_hash"] != prev:
                breaks.append({"seq": r["seq"], "id": r["id"], "problem": "does not link to the post before it (a post was removed or reordered)"})
            if post_hash(r["prev_hash"], r) != r["hash"]:
                breaks.append({"seq": r["seq"], "id": r["id"], "problem": "its content no longer matches its hash (it was changed after it was written)"})
            prev = r["hash"]
        seqs = [r["seq"] for r in rows]
        missing = [s for a, b in zip(seqs, seqs[1:]) for s in range(a + 1, b)][:200]
        return {"verified": not breaks and not missing, "posts": len(rows), "hashed": hashed, "unhashed": unhashed, "breaks": breaks, "missingSeq": missing}
    return read_only(path, run)


def require_open_topic(db, topic_id: str):
    closed = db.execute("""WITH RECURSIVE parents(id, parent, title, status) AS (
        SELECT id, parent, title, status FROM topics WHERE id = ? UNION
        SELECT t.id, t.parent, t.title, t.status FROM topics t JOIN parents p ON p.parent = t.id)
        SELECT title FROM parents WHERE status = 'closed' LIMIT 1""", (topic_id,)).fetchone()
    if closed:
        raise ForumError(f'Topic "{closed["title"]}" is closed.')


def forum_post(path: Path, topic: str, kind: str, author: str, body: str, refs=None, reply_to=None,
               purpose=None, parent=None, due=None, title=None, model=None, relation=None, tags=None) -> dict:
    topic_name = text(topic, "topic", 200)
    author = text(author, "author", 120)
    require_agent_author(author)
    body = text(body, "body")
    title = text(title, "title (what this post is for, in plain words)", 120)
    if kind not in AGENT_POST_KINDS:
        raise ForumError(f"kind must be one of {', '.join(AGENT_POST_KINDS)}.")
    stored_kind, role = RESEARCH_KINDS.get(kind, (kind, ""))
    relation = (relation or "").strip()
    if relation and relation not in RELATIONS:
        raise ForumError(f"relation must be one of {', '.join(RELATIONS)}.")
    if relation and not reply_to:
        raise ForumError(f"A {relation} relation needs replyTo: the post it relates to.")
    if relation in REVISIONS and kind not in CLAIM_KINDS:
        raise ForumError(f"Only a finding, result or answer can {relation} a claim; post the revised claim itself.")
    refs = [] if refs is None else refs
    if not isinstance(refs, list) or any(not isinstance(r, str) or not r.strip() for r in refs):
        raise ForumError("refs must be a list of file paths, links or record ids.")
    refs = [unicodedata.normalize("NFC", r.strip()) for r in refs]
    if due is not None:
        try:
            datetime.fromisoformat(due.replace("Z", "+00:00"))
        except ValueError:
            raise ForumError("due is a date, and only for tasks.")
        if kind != "task":
            raise ForumError("due is a date, and only for tasks.")
    if kind in ("answer", "response", "review", "comment", "judgment") and not reply_to:
        raise ForumError(f"A {kind} needs replyTo: the post it is about.")
    tags = clean_tags(tags)

    def change(db):
        row = find_topic(db, topic_name)
        created_topic = row is None
        if row is None:
            parent_id = None
            if parent:
                found = find_topic(db, parent)
                if found is None:
                    raise ForumError(f'No parent topic "{parent}". Create the job\'s topic first.')
                parent_id = found["id"]
            tid = new_id("t")
            db.execute("INSERT INTO topics(id, title, purpose, parent, created_by, created) VALUES (?,?,?,?,?,?)",
                       (tid, topic_name, (purpose or "").strip(), parent_id, author, now()))
            row = find_topic(db, tid)
        require_open_topic(db, row["id"])
        if reply_to:
            target = db.execute("SELECT kind, role, topic FROM posts WHERE id = ?", (reply_to,)).fetchone()
            if target is None:
                raise ForumError("replyTo must be an existing post id.")
            require_open_topic(db, target["topic"])
            if relation == "edits":
                original = db.execute("SELECT author, kind, role FROM posts WHERE id = ?", (reply_to,)).fetchone()
                if original["author"] != author:
                    raise ForumError("Only the post's own author edits it. Reply, comment or challenge instead.")
                if original["kind"] in CLAIM_KINDS and not original["role"]:
                    raise ForumError("A claim is revised with supersedes, narrows or withdraws, so its source checks start again. Use one of those.")
                if original["kind"] != stored_kind or (original["role"] or "") != role:
                    raise ForumError(f"An edit keeps the post's kind ({original['role'] or original['kind']}).")
            if relation in REVISIONS and (target["role"] or target["kind"] not in CLAIM_KINDS):
                raise ForumError("Only a finding, result or answer can be revised.")
            # Same rules as workForum.ts: work under a hypothesis (directly or by replying to work under it)
            # has bounded rounds and needs it open; a round is judged by someone who did not raise it or work in it.
            h = hypothesis_above(db, reply_to) if (kind in CLAIM_KINDS or kind == "judgment") else None
            if h is not None:
                state = h["state"]
                if state and state not in ("open", "claimed"):
                    raise ForumError(f"The hypothesis this work sits under is {state}. Post a new hypothesis (relation branches) for a new line of inquiry.")
                rounds = db.execute("SELECT COUNT(*) FROM posts WHERE reply_to = ? AND role = 'judgment'", (h["id"],)).fetchone()[0]
                grants = db.execute("SELECT COUNT(*) FROM posts WHERE reply_to = ? AND kind = 'status' AND origin = 'marginalia-host' AND author = 'Vault owner' AND title LIKE ?",
                                    (h["id"], ROUND_GRANT_TITLE + "%")).fetchone()[0]
                if rounds >= MAX_ROUNDS + grants:
                    raise ForumError(f"The hypothesis this work sits under has had {rounds} rounds of investigation, the limit. Resolve it (supported, refuted or abandoned), "
                                     "or tell the person what another round would look for: only they can allow one.")
                if kind == "judgment" and h["id"] == reply_to:
                    if h["author"] == author:
                        raise ForumError("You raised this hypothesis, so another agent judges it.")
                    last = db.execute("SELECT COALESCE(MAX(seq), 0) FROM posts WHERE reply_to = ? AND role = 'judgment'", (h["id"],)).fetchone()[0]
                    if any(c["seq"] > last and c["author"] == author for c in claims_under(db, h["id"])):
                        raise ForumError("You investigated in this round, so another agent judges it. A judge reads the round's work fresh.")
        root = row["id"]
        while True:
            up = db.execute("SELECT parent FROM topics WHERE id = ?", (root,)).fetchone()
            if not up or up["parent"] is None:
                break
            root = up["parent"]
        if role == "hypothesis":
            n = db.execute(f"SELECT COUNT(*) FROM posts p JOIN tracked k ON k.post = p.id WHERE p.topic IN ({SUBTREE}) AND p.role = 'hypothesis' "
                           "AND k.state IN ('open','claimed','blocked')", (root,)).fetchone()[0]
            if n >= MAX_OPEN_HYPOTHESES:
                raise ForumError(f"This job already has {n} open hypotheses, the most at once. Resolve some (supported, refuted or abandoned) before opening another.")
        if role == "baseline":
            if db.execute(f"SELECT 1 FROM posts WHERE topic IN ({SUBTREE}) AND author = ? AND role <> 'baseline' LIMIT 1", (root, author)).fetchone():
                raise ForumError("A baseline is your first answer to the job, before other work. You have already posted in this job, so post a finding or note instead.")
        at = now()
        pid = insert_post(db, row["id"], stored_kind, title, author, body, refs, reply_to, at, model_name(model), relation, role)
        if stored_kind in TRACKED_KINDS and relation != "edits":
            db.execute("INSERT INTO tracked(post, state, owner, due, updated) VALUES (?,?,?,?,?)", (pid, "open", None, due, at))
        for tag in tags:
            db.execute("INSERT INTO marks(target, type, value, author, created) VALUES (?, 'tag', ?, ?, ?)", (pid, tag, author, at))
        return {"post": to_post(get_post(db, pid)), "createdTopic": created_topic}

    return write(path, change)


TRANSITIONS = {
    "claim": (("open",), "claimed", ("task",), False, False),
    "release": (("claimed",), "open", ("task",), True, False),
    "block": (("open", "claimed"), "blocked", ("task",), False, True),
    "done": (("claimed",), "done", ("task",), True, True),
    "resolve": (("open",), "resolved", ("question", "challenge"), False, True),
    "cancel": (("open", "claimed", "blocked"), "cancelled", TRACKED_KINDS, False, True),
    "reopen": (("blocked", "done", "resolved", "cancelled"), "open", TRACKED_KINDS, False, True),
}


def forum_update(path: Path, item: str, action: str, author: str, note: str | None = None, model: str | None = None) -> dict:
    author = text(author, "author", 120)
    require_agent_author(author)
    if action not in UPDATE_ACTIONS:
        raise ForumError(f"action must be one of {', '.join(UPDATE_ACTIONS)}.")
    frm, to, kinds, owner_only, note_required = TRANSITIONS[action]
    note = (note or "").strip()

    def change(db):
        cur = get_post(db, text(item, "item", 40))
        if cur is None or cur["state"] is None:
            raise ForumError("No task, question or challenge has that id. Use read --open-items to see them.")
        require_open_topic(db, cur["topic"])
        if cur["kind"] not in kinds:
            raise ForumError(f"{action} does not apply to a {cur['kind']}.")
        if note_required and not note:
            why = {"done": "what was delivered and where", "resolve": "what settled it"}.get(action, "why")
            raise ForumError(f"{action} needs a note ({why}).")
        if cur["state"] not in frm:
            held = f" (held by {cur['owner']})" if cur["owner"] else ""
            raise ForumError(f"Cannot {action} a {cur['kind']} that is {cur['state']}{held}.")
        # A task claimed in a Marginalia agent session stays that session's; this script cannot prove it is that session.
        if action == "resolve" and cur["role"] == "hypothesis" and cur["author"] == author:
            raise ForumError("You raised this hypothesis, so another agent settles it. You can cancel it (abandoned) with a note saying why.")
        if owner_only and (cur["owner_actor"] or cur["owner"] != author):
            raise ForumError(f"Only {cur['owner']}, the agent session that claimed this task, can {action} it.")
        owner = author if to == "claimed" else None if to == "open" else cur["owner"]
        owner_actor = "" if to in ("claimed", "open") else (cur["owner_actor"] or "")
        at = now()
        db.execute("UPDATE tracked SET state = ?, owner = ?, owner_actor = ?, updated = ? WHERE post = ?", (to, owner, owner_actor, at, cur["id"]))
        about = cur["title"] or derived_title(cur["kind"], cur["body"])
        sid = insert_post(db, cur["topic"], "status", f"{action.capitalize()} ({cur['state']} to {to}): {about}"[:120], author,
                          f"{action}: {cur['state']} -> {to}" + (f". {note}" if note else ""), [], cur["id"], at, model_name(model))
        return {"item": to_post(get_post(db, cur["id"])), "status": to_post(get_post(db, sid))}

    return write(path, change)


def read_source_text(source: Path) -> str | None:
    """Text of a local source the checker re-opened, or None when it is not plain text (PDF, Office, binary)."""
    if source.suffix.lower() not in TEXT_SUFFIXES:
        return None
    data = source.read_bytes()
    for enc in ("utf-8-sig", "utf-16"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return None


def check_source(path: Path, post: str, ref: str, author: str, verdict: str, quote: str = "",
                 note: str = "", source_file: str | None = None, model: str | None = None) -> dict:
    """Record one agent's independent re-read of one ref behind a claim.

    The checker may not be the claim's author. supports/partly need an exact quote from the source.
    When the source is a local text file (--source-file, or a ref that is one), the quote must
    actually occur in it; a quote that does not is refused rather than recorded.
    """
    author = text(author, "author", 120)
    require_agent_author(author)
    ref = text(ref, "ref", 2000)
    note = unicodedata.normalize("NFC", (note or "").strip())
    if verdict not in VERDICTS:
        raise ForumError(f"verdict must be one of {', '.join(VERDICTS)}.")
    quote = unicodedata.normalize("NFC", (quote or "").strip())
    if verdict in ("supports", "partly") and not quote:
        raise ForumError(f"A '{verdict}' check needs the exact words from the source that support the claim (quote).")
    if len(quote) > MAX_QUOTE:
        raise ForumError(f"Quote only the words that carry the claim (at most {MAX_QUOTE} characters).")
    if verdict in ("contradicts", "partly", "not_found", "unreadable") and not note and not quote:
        raise ForumError(f"A '{verdict}' check needs a note saying what the source actually says or why it could not be read.")

    matched = None
    candidate = Path(source_file).expanduser() if source_file else Path(ref).expanduser()
    if source_file and not candidate.is_file():
        raise ForumError(f"source file not found: {source_file}")
    if quote and candidate.is_file():
        body = read_source_text(candidate)
        if body is not None:
            matched = 1 if normalize_for_match(quote) in normalize_for_match(body) else 0
            if not matched and verdict in ("supports", "partly"):
                raise ForumError("That quote does not appear in the source. Re-read it and quote its exact words, or record not_found / contradicts.")

    def change(db):
        claim = get_post(db, text(post, "post", 40))
        if claim is None:
            raise ForumError("No post has that id.")
        require_open_topic(db, claim["topic"])
        if claim["kind"] not in CLAIM_KINDS:
            raise ForumError(f"Source checks are for claims ({', '.join(CLAIM_KINDS)}), not a {claim['kind']}.")
        if claim["author"] == author:
            raise ForumError("The author of a claim cannot check its own sources. Another agent, with fresh context, re-reads them.")
        refs = json.loads(claim["refs"] or "[]")
        if ref not in refs:
            raise ForumError(f"{ref!r} is not one of this claim's refs ({', '.join(refs) or 'it has none'}). Check each ref the claim rests on.")
        taken = db.execute("SELECT actor FROM source_checks WHERE post = ? AND ref = ? AND checker = ? AND actor <> ''", (claim["id"], ref, author)).fetchone()
        if taken:
            raise ForumError(f'An agent session in Marginalia already checked this ref as "{author}". Use your own name.')
        at = now()
        db.execute("""INSERT INTO source_checks(post, ref, checker, verdict, quote, quote_matched, note, created, actor) VALUES (?,?,?,?,?,?,?,?,'')
                      ON CONFLICT(post, ref, checker) DO UPDATE SET verdict = excluded.verdict, quote = excluded.quote,
                      quote_matched = excluded.quote_matched, note = excluded.note, created = excluded.created, actor = ''""",
                   (claim["id"], ref, author, verdict, quote, matched, note, at))
        shown = f' "{quote}"' if quote else ""
        body = f"Source check ({verdict}) of {ref}:{shown}" + (f" {note}" if note else "")
        about = claim["title"] or derived_title(claim["kind"], claim["body"])
        insert_post(db, claim["topic"], "review", f"Source check ({verdict}) of {Path(ref).name}: {about}"[:120], author, body, [ref], claim["id"], at, model_name(model))
        result = {"check": {"post": claim["id"], "ref": ref, "checker": author, "verdict": verdict, "quoteMatched": matched},
                  "claim": claim_status(db, claim)}
        if verdict == "supports" and _get(claim, "actor"):
            result["note"] = ("Recorded, but it does not count toward verified: Marginalia recorded this claim's agent session, and only "
                              "checks made through Marginalia's forum tools, in other sessions, can confirm it. Evidence against it still counts.")
        return result

    return write(path, change)


def claim_status(db, claim) -> dict:
    """Where one claim stands under strict sourcing. Only `verified` may be presented as established."""
    refs = json.loads(claim["refs"] or "[]")
    claim_actor = _get(claim, "actor") or ""
    # On a claim Marginalia recorded, support counts only from checks it also recorded, in other sessions (one
    # session is one checker, whatever names it used); evidence against a claim counts from any other writer.
    independence = "sessions" if claim_actor else "names"
    checks = [c for c in db.execute("SELECT ref, checker, verdict, quote, quote_matched, note, actor FROM source_checks WHERE post = ? ORDER BY seq",
                                    (claim["id"],)).fetchall()
              if c["checker"] != claim["author"] and not (claim_actor and c["actor"] == claim_actor)
              and (c["verdict"] != "supports" or not claim_actor or c["actor"])]

    def distinct(rows) -> list:
        seen = {}
        for c in rows:
            seen.setdefault(f"session:{c['actor']}" if claim_actor else f"name:{c['checker']}", c["checker"])
        return sorted(set(seen.values()))

    def plain(c) -> dict:
        d = dict(c)
        d.pop("actor", None)
        return d
    open_challenges = db.execute("""SELECT p.id FROM posts p JOIN tracked k ON k.post = p.id
                                    WHERE p.reply_to = ? AND p.kind = 'challenge' AND k.state IN ('open','claimed','blocked')""",
                                 (claim["id"],)).fetchall()
    # A revised claim says so first: the original stays in the record, marked, with the post that revised it.
    revisions = db.execute("SELECT id, relation FROM posts WHERE reply_to = ? AND relation IN ('withdraws','supersedes','narrows') ORDER BY seq",
                           (claim["id"],)).fetchall()
    for wanted, status, why in (("withdraws", "withdrawn", "withdrawn by its author or a later post; do not present it"),
                                ("supersedes", "superseded", "replaced by a later claim; present that one instead"),
                                ("narrows", "narrowed", "restated more narrowly by a later claim; present that one instead")):
        hit = next((r for r in revisions if r["relation"] == wanted), None)
        if hit:
            return {"post": claim["id"], "kind": claim["kind"], "title": claim["title"], "author": claim["author"], "body": claim["body"],
                    "status": status, "why": f"{why} (post {hit['id']})", "revisedBy": hit["id"], "refs": [], "openChallenges": [],
                    "independence": independence}
    per_ref = []
    disputed = narrowed = False
    for ref in refs:
        mine = [c for c in checks if c["ref"] == ref]
        supporters = distinct([c for c in mine if c["verdict"] == "supports"])
        against = [plain(c) for c in mine if c["verdict"] in ("contradicts", "not_found")]
        partly = [plain(c) for c in mine if c["verdict"] == "partly"]
        disputed |= bool(against)
        narrowed |= bool(partly)
        per_ref.append({"ref": ref, "supportedBy": supporters, "needed": max(0, REQUIRED_CHECKERS - len(supporters)),
                        "against": against, "partly": partly,
                        "unreadableBy": sorted({c["checker"] for c in mine if c["verdict"] == "unreadable"})})
    if not refs:
        status, why = "unsourced", "the claim names no source; it can only be shown as an unsupported lead"
    elif disputed:
        status, why = "disputed", "a checker found the source contradicts the claim or does not contain it"
    elif open_challenges:
        status, why = "challenged", "an open challenge has not been resolved"
    elif narrowed:
        status, why = "narrow", "a checker found the source supports only part of the claim; restate it to what the source says"
    elif all(r["needed"] == 0 for r in per_ref):
        status, why = "verified", (f"every ref re-read and supported by {REQUIRED_CHECKERS}+ checkers, each in its own agent session (recorded by Marginalia)"
                                   if claim_actor else f"every ref re-read and supported by {REQUIRED_CHECKERS}+ checkers with different names (no host recorded their sessions)")
    else:
        status, why = "unverified", "not every ref has been independently re-read and supported twice yet"
    return {"post": claim["id"], "kind": claim["kind"], "author": claim["author"], "body": claim["body"], "status": status,
            "why": why, "refs": per_ref, "openChallenges": [r["id"] for r in open_challenges], "independence": independence}


def source_status(path: Path, topic: str | None = None) -> dict:
    def go(db):
        params: list = []
        where = f"kind IN ({','.join('?' * len(CLAIM_KINDS))})"
        params.extend(CLAIM_KINDS)
        if topic:
            row = find_topic(db, topic)
            if row is None:
                return {"claims": [], "summary": {}, "note": "No topic has that id or title."}
            where += f" AND p.topic IN ({SUBTREE})"
            params.append(row["id"])
        claims = [claim_status(db, c) for c in db.execute(f"{POST_SELECT} WHERE {where} ORDER BY p.seq", params).fetchall()]
        summary: dict[str, int] = {}
        for c in claims:
            summary[c["status"]] = summary.get(c["status"], 0) + 1
        return {"claims": claims, "summary": summary, "requiredCheckers": REQUIRED_CHECKERS,
                "rule": "Present only 'verified' claims as established. Show every other status as a lead with its reason."}
    return read_only(path, go)


def lineage(path: Path, post_id: str) -> dict:
    """How a post came to be (the posts it replies to) and everything that grew from it, with each relation."""
    def go(db):
        node = lambda r: {"id": r["id"], "kind": r["role"] or r["kind"], "title": r["title"], "author": r["author"], "relation": r["relation"], "created": r["created"],
                          **({"state": r["state"]} if r["state"] is not None else {})}
        start = get_post(db, post_id)
        if start is None:
            return {"note": "No post has that id."}
        seen, ancestors, parent = {start["id"]}, [], start["reply_to"]
        while parent and len(ancestors) < 50:
            r = get_post(db, parent)
            if r is None or r["id"] in seen:
                break
            seen.add(r["id"]); ancestors.insert(0, node(r)); parent = r["reply_to"]
        descendants, frontier, depth = [], [start["id"]], 1
        while frontier and depth <= 8 and len(descendants) < 200:
            nxt = []
            for pid in frontier:
                for r in db.execute(f"{POST_SELECT} WHERE p.reply_to = ? ORDER BY p.seq", (pid,)).fetchall():
                    if r["id"] in seen or len(descendants) >= 200:
                        continue
                    seen.add(r["id"]); descendants.append({**node(r), "depth": depth, "replyTo": pid}); nxt.append(r["id"])
            frontier, depth = nxt, depth + 1
        return {"post": node(start), "ancestors": ancestors, "descendants": descendants}
    return read_only(path, go)


def forum_read(path: Path, topic=None, since=0, kind=None, open_items=False, thread=None, limit=100) -> dict:
    limit = min(max(int(limit or 100), 1), 500)

    def go(db):
        latest = db.execute("SELECT COALESCE(MAX(seq), 0) AS n FROM posts").fetchone()["n"]
        if thread:
            posts = [to_post(r) for r in db.execute(f"{POST_SELECT} WHERE p.id = ? OR p.reply_to = ? ORDER BY p.seq", (thread, thread))]
            return {"posts": with_activity(db, posts), "latest": latest, **({} if posts else {"note": "No post has that id."})}
        if open_items:
            params, where = [], ""
            if topic:
                row = find_topic(db, topic)
                if row is None:
                    return {"items": [], "latest": latest}
                where, params = f" WHERE topic IN ({SUBTREE})", [row["id"]]
            items = [dict(r) for r in db.execute(f"SELECT * FROM open_items{where} ORDER BY updated LIMIT {limit}", params)]
            return {"items": items, "latest": latest}
        if not topic:
            topics = [dict(r) for r in db.execute(f"""SELECT t.id, t.title, t.purpose, t.parent, t.status, COUNT(p.seq) AS posts,
                COALESCE(MAX(p.seq), 0) AS last_seq, (SELECT COUNT(*) FROM open_items o WHERE o.topic = t.id) AS open_items
                FROM topics t LEFT JOIN posts p ON p.topic = t.id GROUP BY t.id ORDER BY last_seq DESC LIMIT {limit}""")]
            return {"file": str(path), "topics": topics, "latest": latest}
        row = find_topic(db, topic)
        if row is None:
            return {"posts": [], "latest": latest, "note": "No topic has that id or title yet; post creates it."}
        params = [row["id"], max(0, int(since or 0))]
        extra = ""
        if kind:
            # Research kinds are stored as a role; filter on that.
            extra, params = (" AND p.role = ?" if kind in RESEARCH_KINDS else " AND p.kind = ? AND p.role = ''"), params + [kind]
        posts = [to_post(r) for r in db.execute(f"{POST_SELECT} WHERE p.topic IN ({SUBTREE}) AND p.seq > ?{extra} ORDER BY p.seq LIMIT {limit + 1}", params)]
        subtopics = [dict(r) for r in db.execute("SELECT id, title FROM topics WHERE parent = ?", (row["id"],))]
        ids = [r["id"] for r in db.execute(f"SELECT id FROM posts WHERE topic IN ({SUBTREE})", (row["id"],))]
        pinned = [m["target"] for m in current_marks(db, ids) if m["type"] == "pin"]
        return {"topic": {k: row[k] for k in ("id", "title", "purpose", "parent", "status")}, "subtopics": subtopics, "pinned": pinned,
                "posts": with_activity(db, posts[:limit]), "more": len(posts) > limit, "latest": latest}

    return read_only(path, go)


# --- Forum activity beyond posting (kept in step with workForum.ts) ---------------------------------------------

TAG_RE = re.compile(r"^[^\W_][\w-]{0,39}$")
MENTION_RE = re.compile(r"@\[([^\]\n]{1,120})\]|(?:^|[^\w@])@([^\W_][\w.-]{0,59})")


def clean_tags(tags) -> list:
    if not tags:
        return []
    if not isinstance(tags, list) or any(not isinstance(x, str) for x in tags):
        raise ForumError("tags must be a list of short labels.")
    out = list(dict.fromkeys(re.sub(r"\s+", "-", unicodedata.normalize("NFC", x.strip()).lower()) for x in tags if x.strip()))
    bad = next((x for x in out if not TAG_RE.match(x)), None)
    if bad:
        raise ForumError(f'Tag "{bad}" must be one word or hyphenated phrase of letters and numbers (at most 40 characters).')
    if len(out) > 8:
        raise ForumError("At most 8 tags on a post.")
    return out


def mentions_in(body: str) -> list:
    return list(dict.fromkeys((m.group(1) or m.group(2)).strip().lower() for m in MENTION_RE.finditer(body)))


def current_marks(db, targets) -> list:
    """Latest event per key for these targets, active ones only (the same rule as workForum.ts)."""
    if not targets:
        return []
    ph = ",".join("?" * len(targets))
    return [dict(r) for r in db.execute(f"""SELECT * FROM marks m WHERE target IN ({ph}) AND active = 1 AND seq = (
        SELECT MAX(seq) FROM marks n WHERE n.target = m.target AND n.type = m.type AND
          CASE m.type WHEN 'vote' THEN n.author = m.author WHEN 'watch' THEN n.author = m.author
            WHEN 'flag' THEN n.author = m.author AND n.value = m.value WHEN 'tag' THEN n.value = m.value
            WHEN 'link' THEN n.value = m.value AND n.other = m.other ELSE 1 END)""", list(targets))]


def activity_for(db, posts) -> dict:
    ids = [p["id"] for p in posts]
    out = {p["id"]: {"score": 0, "up": 0, "down": 0, "tags": [], "flags": [], "links": [], "linkedFrom": [], "pinned": False,
                     "mentions": mentions_in(p["body"]), **({"edits": p["replyTo"]} if p.get("relation") == "edits" else {})} for p in posts}
    for m in current_marks(db, ids):
        a = out.get(m["target"])
        if a is None:
            continue
        if m["type"] == "vote":
            a["up" if m["value"] == "up" else "down"] += m["value"] in ("up", "down")
        elif m["type"] == "tag":
            a["tags"].append(m["value"])
        elif m["type"] == "flag":
            a["flags"].append({"reason": m["value"], "by": m["author"], "note": m["note"]})
        elif m["type"] == "link":
            a["links"].append({"kind": m["value"], "to": m["other"], "by": m["author"], "note": m["note"]})
        elif m["type"] == "pin":
            a["pinned"] = True
        elif m["type"] == "accept":
            a["acceptedAnswer"] = m["other"]
    if ids:
        ph = ",".join("?" * len(ids))
        for m in db.execute(f"SELECT target, value, other FROM marks m WHERE type = 'link' AND other IN ({ph}) AND active = 1 AND seq = "
                            "(SELECT MAX(seq) FROM marks n WHERE n.type = 'link' AND n.target = m.target AND n.value = m.value AND n.other = m.other)", ids):
            out[m["other"]]["linkedFrom"].append({"kind": m["value"], "from": m["target"]})
        for m in db.execute(f"SELECT other FROM marks m WHERE type = 'accept' AND other IN ({ph}) AND active = 1 AND seq = "
                            "(SELECT MAX(seq) FROM marks n WHERE n.type = 'accept' AND n.target = m.target)", ids):
            out[m["other"]]["accepted"] = True
        for r in db.execute(f"SELECT reply_to, id FROM posts p WHERE relation = 'edits' AND reply_to IN ({ph}) AND seq = "
                            "(SELECT MAX(seq) FROM posts q WHERE q.relation = 'edits' AND q.reply_to = p.reply_to)", ids):
            out[r["reply_to"]]["editedBy"] = r["id"]
    for a in out.values():
        a["score"] = a["up"] - a["down"]
    return out


def with_activity(db, posts) -> list:
    act = activity_for(db, posts)
    return [{**p, "activity": act[p["id"]]} for p in posts]


def forum_mark(path: Path, action: str, target: str, author: str, reason=None, tags=None, link_kind=None, to=None, note=None) -> dict:
    if action not in MARK_ACTIONS:
        raise ForumError(f"action must be one of {', '.join(MARK_ACTIONS)}.")
    author = text(author, "author", 120)
    require_agent_author(author)
    note = text(note, "note", 2000) if note else ""
    target = text(target, "target (a post id, or a topic for watch)", 200)

    def change(db):
        at = now()

        def add(kind, value="", other="", active=1, scope="post", tgt=target):
            db.execute("INSERT INTO marks(target, scope, type, value, other, active, author, note, created) VALUES (?,?,?,?,?,?,?,?,?)",
                       (tgt, scope, kind, value, other, active, author, note, at))
        if action in ("watch", "unwatch"):
            post = get_post(db, target)
            topic = None if post else find_topic(db, target)
            if post is None and topic is None:
                raise ForumError("watch needs a post id or a topic id or title.")
            tgt = target if post else topic["id"]
            add("watch", active=1 if action == "watch" else 0, scope="post" if post else "topic", tgt=tgt)
            return {"action": action, "target": tgt, "watching": action == "watch"}
        post = get_post(db, target)
        if post is None:
            raise ForumError("target must be an existing post id.")
        own = post["author"] == author
        exists = lambda pid: pid and db.execute("SELECT 1 FROM posts WHERE id = ?", (pid,)).fetchone()
        if action in ("upvote", "downvote", "unvote"):
            if own and action != "unvote":
                raise ForumError("You cannot vote on your own post.")
            if action == "downvote" and not note:
                raise ForumError("A downvote needs a note saying what is wrong or missing, so the author can fix it.")
            add("vote", {"upvote": "up", "downvote": "down"}.get(action, "none"), active=0 if action == "unvote" else 1)
        elif action == "flag":
            if reason not in FLAG_REASONS:
                raise ForumError(f"reason must be one of {', '.join(FLAG_REASONS)}.")
            if reason == "duplicate" and not to:
                raise ForumError("A duplicate flag needs to: the post it duplicates.")
            if to and not exists(to):
                raise ForumError("to must be an existing post id.")
            if not note and reason != "duplicate":
                raise ForumError("A flag needs a note saying what is wrong.")
            add("flag", reason, to or "")
            if reason == "duplicate":
                add("link", "duplicate_of", to)
        elif action in ("tag", "untag"):
            cleaned = clean_tags(tags)
            if not cleaned:
                raise ForumError(f"{action} needs tags.")
            for tag in cleaned:
                add("tag", tag, active=1 if action == "tag" else 0)
        elif action == "link":
            if link_kind not in LINK_KINDS:
                raise ForumError(f"linkKind must be one of {', '.join(LINK_KINDS)}.")
            if not to or to == target or not exists(to):
                raise ForumError("link needs to: another existing post id.")
            add("link", link_kind, to)
        elif action == "accept":
            if post["kind"] != "question" or post["role"]:
                raise ForumError("Only a question accepts an answer.")
            if not own:
                raise ForumError("Only the agent that asked the question (or the person) accepts its answer.")
            answer = get_post(db, to) if to else None
            if answer is None or answer["reply_to"] != target:
                raise ForumError("accept needs to: an answer, comment or response that replies to this question.")
            add("accept", other=to)
        else:
            add("pin", active=1 if action == "pin" else 0)
        return {"action": action, "target": target, "activity": activity_for(db, [to_post(get_post(db, target))])[target]}

    return write(path, change)


def forum_search(path: Path, query=None, topic=None, kind=None, author=None, tag=None, sort=None, limit=20) -> dict:
    limit = min(max(int(limit or 20), 1), 100)
    words = [w for w in unicodedata.normalize("NFC", query or "").lower().split() if w][:12]
    if not (words or topic or kind or author or tag):
        raise ForumError("Search needs query, topic, kind, author or tag.")

    def go(db):
        where, params = [], []
        for w in words:
            where.append("instr(lower(p.title || ' ' || p.body || ' ' || p.refs), ?) > 0"); params.append(w)
        if topic:
            row = find_topic(db, topic)
            if row is None:
                return {"posts": [], "total": 0}
            where.append(f"p.topic IN ({SUBTREE})"); params.append(row["id"])
        if kind:
            where.append("p.role = ?" if kind in RESEARCH_KINDS else "p.kind = ? AND p.role = ''"); params.append(kind)
        if author:
            where.append("lower(p.author) = ?"); params.append(author.strip().lower())
        if tag:
            where.append("EXISTS (SELECT 1 FROM marks m WHERE m.target = p.id AND m.type = 'tag' AND m.value = ? AND m.active = 1 AND m.seq = "
                         "(SELECT MAX(seq) FROM marks n WHERE n.target = m.target AND n.type = 'tag' AND n.value = m.value))")
            params.append(clean_tags([tag])[0])
        found = [to_post(r) for r in db.execute(f"{POST_SELECT} WHERE {' AND '.join(where)} ORDER BY p.seq DESC LIMIT 1000", params)]
        scored = []
        for p in with_activity(db, found):
            hay = f"{p['title']} {p['body']}".lower()
            p["matches"] = sum(hay.count(w) + (2 if w in p["title"].lower() else 0) for w in words)
            scored.append(p)
        order = sort or ("relevance" if words else "new")
        key = {"new": lambda p: (-p["seq"],), "top": lambda p: (-p["activity"]["score"], -p["seq"])}.get(
            order, lambda p: (-p["matches"], -p["activity"]["score"], -p["seq"]))
        scored.sort(key=key)
        return {"posts": scored[:limit], "total": len(scored)}

    return read_only(path, go)


def forum_inbox(path: Path, author: str, since=None, mark_read=False, limit=50) -> dict:
    author = text(author, "author", 120)
    me, reader = author.lower(), f"author:{author.lower()}"[:240]
    limit = min(max(int(limit or 50), 1), 200)

    def go(db):
        row = db.execute("SELECT seq FROM read_marks WHERE reader = ?", (reader,)).fetchone()
        start = since if since is not None else (row["seq"] if row else 0)
        latest = db.execute("SELECT COALESCE(MAX(seq), 0) FROM posts").fetchone()[0]
        fresh = [to_post(r) for r in db.execute(f"{POST_SELECT} WHERE p.seq > ? AND lower(p.author) <> ? ORDER BY p.seq LIMIT 2000", (start, me))]
        mine = {r["id"] for r in db.execute("SELECT id FROM posts WHERE lower(author) = ?", (me,))}
        targets = [r["target"] for r in db.execute("SELECT DISTINCT target FROM marks WHERE type = 'watch' AND author = ?", (author,))]
        watched = [m for m in current_marks(db, targets) if m["type"] == "watch" and m["author"] == author]
        w_posts = {m["target"] for m in watched if m["scope"] == "post"}
        w_topics = {r["id"] for m in watched if m["scope"] == "topic" for r in db.execute(SUBTREE, (m["target"],))}
        items = []
        for p in fresh:
            why = []
            if me in mentions_in(p["body"]):
                why.append("mentions you")
            if p["replyTo"] in mine:
                why.append("challenges your post" if p["kind"] == "challenge" else "moved your item" if p["kind"] == "status" else f"{p['relation'] or p['kind']} on your post")
            if p["replyTo"] in w_posts:
                why.append("in a thread you watch")
            if p["topic"] in w_topics:
                why.append("in a topic you watch")
            if why:
                items.append({"why": "; ".join(why), **p})
        since_at = (db.execute("SELECT created FROM posts WHERE seq = ?", (start,)).fetchone() or [""])[0]
        ph = ",".join("?" * len(mine))
        marks = [dict(r) for r in db.execute(f"SELECT type, value, target, other, author, note, created FROM marks WHERE target IN ({ph}) AND type IN "
                                             "('vote','flag','accept','link') AND created > ? AND author <> ? ORDER BY seq", [*mine, since_at, author])] if mine else []
        checks = [dict(r) for r in db.execute(f"SELECT post, ref, checker, verdict, note, created FROM source_checks WHERE post IN ({ph}) AND created > ? ORDER BY seq",
                                              [*mine, since_at])] if mine else []
        tasks = [dict(r) for r in db.execute("SELECT p.id, p.title, k.state, k.due FROM tracked k JOIN posts p ON p.id = k.post "
                                             "WHERE k.state IN ('claimed','blocked') AND lower(k.owner) = ?", (me,))]
        if mark_read:
            db.execute("INSERT INTO read_marks(reader, seq, updated) VALUES (?,?,?) ON CONFLICT(reader) DO UPDATE SET seq = excluded.seq, updated = excluded.updated",
                       (reader, latest, now()))
        act = activity_for(db, items)
        return {"since": start, "latest": latest, "unread": len(items), "items": [{**i, "activity": act[i["id"]]} for i in items[:limit]],
                "marksOnYourPosts": marks, "sourceChecksOnYourClaims": checks, "yourOpenTasks": tasks, "markedRead": bool(mark_read)}

    return write(path, go) if mark_read else read_only(path, go)


def read_arg_text(value: str | None, file_arg: str | None, label: str) -> str | None:
    if file_arg is None:
        return value
    if value is not None:
        raise ForumError(f"Give --{label} or --{label}-file, not both.")
    if file_arg == "-":
        return sys.stdin.read()
    return Path(file_arg).expanduser().read_text(encoding="utf-8-sig")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--file", type=Path, default=None, help="forum file (default: KW_FORUM_FILE or <state dir>/agent-forum.sqlite)")
    ap.add_argument("--model", default=None, help="the model writing (default: KW_MODEL); recorded on each post")
    sub = ap.add_subparsers(dest="command", required=True)
    r = sub.add_parser("read")
    r.add_argument("--topic"); r.add_argument("--since", type=int, default=0); r.add_argument("--kind", choices=AGENT_POST_KINDS)
    r.add_argument("--open-items", action="store_true"); r.add_argument("--thread"); r.add_argument("--limit", type=int, default=100)
    p = sub.add_parser("post")
    p.add_argument("--topic", required=True); p.add_argument("--kind", required=True, choices=AGENT_POST_KINDS); p.add_argument("--author", required=True)
    p.add_argument("--relation", choices=RELATIONS, help="how this post relates to --reply-to")
    p.add_argument("--title", required=True, help="what this post is for, in plain words (at most 120 characters)")
    p.add_argument("--body"); p.add_argument("--body-file", help="UTF-8 text file, or - for stdin (safest for long or non-English text)")
    p.add_argument("--refs", nargs="*", default=[]); p.add_argument("--reply-to"); p.add_argument("--purpose"); p.add_argument("--parent"); p.add_argument("--due")
    p.add_argument("--tags", nargs="*", default=[], help="up to 8 short labels")
    u = sub.add_parser("update")
    u.add_argument("--item", required=True); u.add_argument("--action", required=True, choices=UPDATE_ACTIONS); u.add_argument("--author", required=True); u.add_argument("--note")
    c = sub.add_parser("check-source")
    c.add_argument("--post", required=True); c.add_argument("--ref", required=True); c.add_argument("--author", required=True)
    c.add_argument("--verdict", required=True, choices=VERDICTS); c.add_argument("--quote"); c.add_argument("--quote-file")
    c.add_argument("--source-file", help="the local file you re-read for this ref, so the quote is matched against it"); c.add_argument("--note", default="")
    s = sub.add_parser("source-status")
    s.add_argument("--topic")
    sub.add_parser("verify")
    ln = sub.add_parser("lineage"); ln.add_argument("--post", required=True)
    m = sub.add_parser("mark", help="vote, flag, tag, link, watch, accept or pin")
    m.add_argument("--action", dest="mark_action", required=True, choices=MARK_ACTIONS); m.add_argument("--target", required=True); m.add_argument("--author", required=True)
    m.add_argument("--reason", choices=FLAG_REASONS); m.add_argument("--tags", nargs="*", default=[]); m.add_argument("--link-kind", choices=LINK_KINDS)
    m.add_argument("--to"); m.add_argument("--note")
    se = sub.add_parser("search")
    se.add_argument("--query"); se.add_argument("--topic"); se.add_argument("--kind", choices=AGENT_POST_KINDS); se.add_argument("--author"); se.add_argument("--tag")
    se.add_argument("--sort", choices=("relevance", "top", "new")); se.add_argument("--limit", type=int, default=20)
    ib = sub.add_parser("inbox")
    ib.add_argument("--author", required=True); ib.add_argument("--since", type=int); ib.add_argument("--mark-read", action="store_true"); ib.add_argument("--limit", type=int, default=50)
    for writer in (p, u, c):  # --model also after the command, where callers tend to put it
        writer.add_argument("--model", dest="sub_model", default=None, help="the model writing (default: KW_MODEL)")
    a = ap.parse_args(argv)
    a.model = getattr(a, "sub_model", None) or a.model
    path = (a.file or default_file()).expanduser()
    try:
        if a.command == "read":
            out = forum_read(path, a.topic, a.since, a.kind, a.open_items, a.thread, a.limit)
        elif a.command == "post":
            body = read_arg_text(a.body, a.body_file, "body")
            out = forum_post(path, a.topic, a.kind, a.author, body or "", a.refs, a.reply_to, a.purpose, a.parent, a.due, a.title, a.model, a.relation, a.tags)
        elif a.command == "update":
            out = forum_update(path, a.item, a.action, a.author, a.note, a.model)
        elif a.command == "check-source":
            quote = read_arg_text(a.quote, a.quote_file, "quote")
            out = check_source(path, a.post, a.ref, a.author, a.verdict, quote or "", a.note, a.source_file, a.model)
        elif a.command == "verify":
            out = verify(path)
        elif a.command == "lineage":
            out = lineage(path, a.post)
        elif a.command == "mark":
            out = forum_mark(path, a.mark_action, a.target, a.author, a.reason, a.tags, a.link_kind, a.to, a.note)
        elif a.command == "search":
            out = forum_search(path, a.query, a.topic, a.kind, a.author, a.tag, a.sort, a.limit)
        elif a.command == "inbox":
            out = forum_inbox(path, a.author, a.since, a.mark_read, a.limit)
        else:
            out = source_status(path, a.topic)
    except (ForumError, OSError, sqlite3.Error) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 2
    print(json.dumps({"ok": True, **out}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    sys.stdin.reconfigure(encoding="utf-8-sig")  # pasted or piped text in any language, with or without a BOM
    sys.exit(main())
