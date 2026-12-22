"""What the agent has learned about the person (learn-me), as a small SQLite file.

Python standard library only. about_me.mjs does the same with Node (no Python
needed); both read and write the same file, and so does Marginalia
(`Marginalia/About me.sqlite`).

    python3 about_me.py read [--category C]
    python3 about_me.py save --key K --category C --value V --status inferred|confirmed --source S
    python3 about_me.py forget --key K
    python3 about_me.py clear

--file (or KW_ABOUT_ME_FILE) picks the file; default <state dir>/about-me.sqlite,
where the state dir is KW_STATE_DIR, else ~/.knowledge-work/state. Writes follow
the forum's protocol (lock file, work on a copy, atomic replace). Forgetting
deletes the row and compacts the file. Output is JSON. Exit codes: 0 ok, 2 bad
arguments.
"""
import argparse
import json
import os
import shutil
import sqlite3
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

CATEGORIES = ("core_work", "role", "team", "schedule", "deliverable", "misses", "need")
STATUSES = ("inferred", "confirmed")
SCHEMA = (
    "CREATE TABLE IF NOT EXISTS facts(key TEXT PRIMARY KEY, "
    "category TEXT NOT NULL CHECK(category IN (" + ",".join(f"'{c}'" for c in CATEGORIES) + ")), "
    "value TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('inferred','confirmed')), "
    "source TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);"
)
LOCK_STALE_S, LOCK_WAIT_S = 30, 10


class Bad(ValueError):
    pass


def default_file() -> Path:
    if os.environ.get("KW_ABOUT_ME_FILE"):
        return Path(os.environ["KW_ABOUT_ME_FILE"])
    state = Path(os.environ.get("KW_STATE_DIR") or Path.home() / ".knowledge-work" / "state")
    return state / "about-me.sqlite"


def clean(value, label, limit=500) -> str:
    if not isinstance(value, str) or not value.strip():
        raise Bad(f"{label} is required")
    text = " ".join(value.split())
    if len(text) > limit:
        raise Bad(f"{label} is longer than {limit} characters")
    return text


def acquire(lock: Path) -> None:
    deadline = time.time() + LOCK_WAIT_S
    while True:
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            return
        except FileExistsError:
            try:
                if time.time() - lock.stat().st_mtime > LOCK_STALE_S:
                    lock.unlink()
            except FileNotFoundError:
                pass
            if time.time() > deadline:
                raise RuntimeError("The about-me file is busy. Try again in a moment.")
            time.sleep(0.05)


def write(path: Path, change):
    """Lock, change a copy, compact it, and swap it in; readers never see a half-written file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    lock = Path(f"{path}.lock")
    acquire(lock)
    temp = Path(f"{path}.{os.getpid()}.{int(time.time() * 1000)}.tmp")
    try:
        if path.exists():
            shutil.copyfile(path, temp)
        con = sqlite3.connect(temp, isolation_level=None)
        try:
            con.execute(SCHEMA)
            con.execute("BEGIN")
            try:
                result = change(con)
                con.execute("COMMIT")
            except Exception:
                con.execute("ROLLBACK")
                raise
            con.execute("VACUUM")
        finally:
            con.close()
        with open(temp, "r+b") as fh:
            os.fsync(fh.fileno())
        os.replace(temp, path)
        return result
    finally:
        for leftover in (temp, Path(f"{temp}-journal"), lock):
            try:
                leftover.unlink()
            except FileNotFoundError:
                pass


def read(path: Path, category=None):
    if not path.exists():
        return {"facts": [], "file": str(path), "exists": False}
    con = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    try:
        sql = "SELECT key, category, value, status, source, created, updated FROM facts"
        rows = con.execute(sql + " WHERE category = ? ORDER BY category, key", (category,)) if category else con.execute(sql + " ORDER BY category, key")
        return {"facts": [dict(r) for r in rows], "file": str(path), "exists": True}
    finally:
        con.close()


def save(path: Path, key, category, value, status, source):
    key, category, status = clean(key, "key", 120), clean(category, "category"), clean(status, "status")
    value, source = clean(value, "value"), clean(source, "source", 300)
    if category not in CATEGORIES:
        raise Bad("category must be one of " + ", ".join(CATEGORIES))
    if status not in STATUSES:
        raise Bad("status must be inferred or confirmed")
    now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

    def change(con):
        # A direct report is recorded only once the person confirms it (work-profile-model.md, Relationships).
        if category == "team" and status != "confirmed":
            return {"saved": False, "reason": "team members are saved only when the person confirms them", "key": key}
        old = con.execute("SELECT status FROM facts WHERE key = ?", (key,)).fetchone()
        # What the person confirmed is not overwritten by a later guess.
        if old and old[0] == "confirmed" and status == "inferred":
            return {"saved": False, "reason": "already confirmed by the person; an inferred value does not replace it", "key": key}
        con.execute("INSERT INTO facts(key, category, value, status, source, created, updated) VALUES(?,?,?,?,?,?,?) "
                    "ON CONFLICT(key) DO UPDATE SET category=excluded.category, value=excluded.value, status=excluded.status, "
                    "source=excluded.source, updated=excluded.updated", (key, category, value, status, source, now, now))
        return {"saved": True, "key": key, "category": category, "value": value, "status": status, "source": source}
    return write(path, change)


def forget(path: Path, key):
    key = clean(key, "key", 120)
    if not path.exists():
        return {"forgotten": False, "key": key}
    return write(path, lambda con: {"forgotten": con.execute("DELETE FROM facts WHERE key = ?", (key,)).rowcount > 0, "key": key})


def clear(path: Path):
    if not path.exists():
        return {"cleared": 0}
    return write(path, lambda con: {"cleared": con.execute("DELETE FROM facts").rowcount})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("action", choices=("read", "save", "forget", "clear"))
    for name in ("file", "category", "key", "value", "status", "source"):
        ap.add_argument(f"--{name}")
    a = ap.parse_args()
    path = Path(a.file).resolve() if a.file else default_file().resolve()
    try:
        if a.action == "read":
            result = read(path, a.category)
        elif a.action == "save":
            result = save(path, a.key, a.category, a.value, a.status, a.source)
        elif a.action == "forget":
            result = forget(path, a.key)
        else:
            result = clear(path)
    except Bad as error:
        ap.exit(2, f"{error}\n")
    except (OSError, sqlite3.Error, RuntimeError) as error:
        ap.exit(1, f"{error}\n")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
