
"""
Standalone CLI, stdlib only (sqlite3 is part of every Python 3 install —
no pip install, no network, no risk of a missing/broken env, same reasoning
Marginalia's own doc-tools.cjs uses for choosing zero-dependency tools over
a fallback). This is the SAME schema and SAME semantics as Marginalia's
runDatabase.ts (sql.js/WASM SQLite) — not a different design, a different
runtime for the identical idea, because the skills in this plugin
(analyst-investigate, analyst-debate, analyst-summarize-corpus) need the
exact same thing in BOTH places they run:

1. RESUME: a run interrupted by a quota/rate-limit error or a crash
   shouldn't repeat already-completed, already-paid-for work on retry.
2. CROSS-RUN RANKING: "which source is cited across the most drafts"
   needs every run's citations, not just one run's in-memory state.

Convention matches doc-tools.cjs exactly: one subcommand, one JSON args
file (never inline argv — a multi-paragraph quote in an argument survives
shell quoting this way, especially on Windows), one JSON result line on
stdout, exit code 0/1.

Usage: python3 analyst_db.py <subcommand> <args.json path>
Subcommands: start-or-resume-run, record-task, mark-run-status,
record-citation-check, most-cited-sources.

dbPath in every args object is required and explicit — this script never
guesses a default location, because "the current directory" means
something different in a Claude Code session (the project root) than it
would in any other context, and guessing wrong would quietly split a run's
history across two different files.
"""

import json
import os
import re
import sqlite3
import sys
from datetime import datetime, timezone


SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY,
  skill TEXT NOT NULL,
  target TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  run_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  status TEXT NOT NULL,
  result_json TEXT,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (run_id, task_key)
);
CREATE TABLE IF NOT EXISTS citation_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  draft_path TEXT NOT NULL,
  source_path TEXT NOT NULL,
  claim TEXT,
  quoted_text TEXT,
  grounded INTEGER NOT NULL,
  reason TEXT,
  checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_citation_source ON citation_checks(source_path);
"""

# Same pattern-matched (not provider-specific) shapes as runDatabase.ts's
# isQuotaExhaustedError — kept identical on purpose so a run looks the same
# regardless of which runtime (TS/sql.js or this script) wrote it.
QUOTA_PATTERN = re.compile(r"\b(429|rate.?limit|quota|resource_exhausted|too many requests)\b", re.IGNORECASE)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def stable_run_id(skill: str, target: str) -> str:
    """Deterministic, not random — re-running the identical command on the identical target must resolve to the identical run id, every time, so it can be recognized as resumable on the next invocation. Same FNV-1a-ish hash runDatabase.ts uses, so a run id computed by either runtime for the same (skill, target) pair matches."""
    h = 0x811C9DC5
    for ch in f"{skill}:{target}":
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{skill}-{base36(h)}"


def base36(n: int) -> str:
    if n == 0:
        return "0"
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = []
    while n:
        n, r = divmod(n, 36)
        out.append(digits[r])
    return "".join(reversed(out))


def connect(db_path: str) -> sqlite3.Connection:
    # sqlite3.connect does NOT create missing parent directories (same gap
    # runDatabase.ts's writeFileSync had, caught by that module's own test
    # suite before it shipped) — a project with no .claude/ directory yet
    # would otherwise fail on the very first call with no clear signal why.
    parent = os.path.dirname(os.path.abspath(db_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.executescript(SCHEMA)
    conn.commit()
    return conn


def cmd_start_or_resume_run(args: dict) -> dict:
    conn = connect(args["dbPath"])
    run_id = stable_run_id(args["skill"], args["target"])
    now = now_iso()
    row = conn.execute("SELECT status FROM runs WHERE run_id = ?", (run_id,)).fetchone()
    is_resume = row is not None and row[0] != "completed"
    if row is None:
        conn.execute(
            "INSERT INTO runs (run_id, skill, target, status, started_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (run_id, args["skill"], args["target"], "running", now, now),
        )
    else:
        conn.execute("UPDATE runs SET status = ?, updated_at = ? WHERE run_id = ?", ("running", now, run_id))
    done_tasks = {}
    for task_key, status, result_json in conn.execute(
        "SELECT task_key, status, result_json FROM tasks WHERE run_id = ?", (run_id,)
    ):
        done_tasks[task_key] = {"status": status, "resultJson": result_json}
    conn.commit()
    conn.close()
    return {"runId": run_id, "isResume": is_resume, "doneTasks": done_tasks}


def cmd_record_task(args: dict) -> dict:
    conn = connect(args["dbPath"])
    conn.execute(
        "INSERT INTO tasks (run_id, task_key, status, result_json, completed_at) VALUES (?, ?, ?, ?, ?) "
        "ON CONFLICT(run_id, task_key) DO UPDATE SET status = excluded.status, "
        "result_json = excluded.result_json, completed_at = excluded.completed_at",
        (args["runId"], args["taskKey"], args["status"], args.get("resultJson"), now_iso()),
    )
    conn.commit()
    conn.close()
    return {"ok": True}


def cmd_mark_run_status(args: dict) -> dict:
    conn = connect(args["dbPath"])
    conn.execute("UPDATE runs SET status = ?, updated_at = ? WHERE run_id = ?", (args["status"], now_iso(), args["runId"]))
    conn.commit()
    conn.close()
    return {"ok": True}


def cmd_record_citation_check(args: dict) -> dict:
    conn = connect(args["dbPath"])
    conn.execute(
        "INSERT INTO citation_checks (run_id, draft_path, source_path, claim, quoted_text, grounded, reason, checked_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            args["runId"],
            args["draftPath"],
            args["sourcePath"],
            args.get("claim", ""),
            args.get("quotedText", ""),
            1 if args.get("grounded") else 0,
            args.get("reason", ""),
            now_iso(),
        ),
    )
    conn.commit()
    conn.close()
    return {"ok": True}


def cmd_most_cited_sources(args: dict) -> dict:
    conn = connect(args["dbPath"])
    limit = int(args.get("limit", 10))
    rows = conn.execute(
        "SELECT source_path, COUNT(DISTINCT draft_path) AS draft_count FROM citation_checks "
        "WHERE grounded = 1 GROUP BY source_path ORDER BY draft_count DESC LIMIT ?",
        (limit,),
    ).fetchall()
    conn.close()
    return {"ranking": [{"sourcePath": r[0], "draftCount": r[1]} for r in rows]}


def cmd_is_quota_exhausted(args: dict) -> dict:
    return {"quotaExhausted": bool(QUOTA_PATTERN.search(args.get("message", "")))}


COMMANDS = {
    "start-or-resume-run": cmd_start_or_resume_run,
    "record-task": cmd_record_task,
    "mark-run-status": cmd_mark_run_status,
    "record-citation-check": cmd_record_citation_check,
    "most-cited-sources": cmd_most_cited_sources,
    "is-quota-exhausted": cmd_is_quota_exhausted,
}


def main() -> None:
    if len(sys.argv) != 3 or sys.argv[1] not in COMMANDS:
        print(json.dumps({"ok": False, "error": f"Usage: analyst_db.py <{'|'.join(COMMANDS)}> <args.json>"}))
        sys.exit(1)
    subcommand, args_path = sys.argv[1], sys.argv[2]
    try:
        with open(args_path, "r", encoding="utf-8-sig") as f:
            args = json.load(f)
        result = COMMANDS[subcommand](args)
        print(json.dumps({"ok": True, **result}))
        sys.exit(0)
    except Exception as exc:  # noqa: BLE001 - this CLI's whole contract is "never crash without a JSON error line"
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    main()
