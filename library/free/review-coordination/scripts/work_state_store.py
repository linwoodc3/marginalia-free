"""Portable SQLite work records with revision checks and an immutable event timeline."""
import argparse
import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS work_records (
 namespace TEXT NOT NULL, record_id TEXT NOT NULL, subject TEXT NOT NULL,
 occurred_on TEXT NOT NULL, status TEXT NOT NULL, revision INTEGER NOT NULL,
 payload TEXT NOT NULL, source_refs TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(namespace, record_id));
CREATE INDEX IF NOT EXISTS work_timeline ON work_records(namespace, subject, occurred_on);
CREATE TABLE IF NOT EXISTS work_events (
 sequence INTEGER PRIMARY KEY, event_id TEXT NOT NULL UNIQUE,
 namespace TEXT NOT NULL, record_id TEXT NOT NULL, request TEXT NOT NULL,
 revision INTEGER NOT NULL, recorded_at TEXT NOT NULL);
"""


def connect(path, write=False, timeout=5):
    path = Path(path).resolve()
    if path.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("work state must live outside the installed suite")
    if write:
        path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(path) if write else path.as_uri() + "?mode=ro",
                          uri=not write, timeout=timeout, isolation_level=None)
    con.row_factory = sqlite3.Row
    return con


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def put(path, event, expected_revision, timeout=5):
    required = {"event_id", "namespace", "record_id", "subject", "occurred_on", "status", "payload", "source_refs"}
    if set(event) != required:
        raise ValueError("event must contain exactly: " + ", ".join(sorted(required)))
    for name in required - {"payload", "source_refs"}:
        if not isinstance(event[name], str) or not event[name].strip():
            raise ValueError(name + " must be a nonempty string")
    datetime.strptime(event["occurred_on"], "%Y-%m-%d")
    if event["status"] not in {"provisional", "confirmed", "approved", "closed"}:
        raise ValueError("invalid record status")
    if not isinstance(event["payload"], dict) or not isinstance(event["source_refs"], list) or not all(isinstance(r, str) and r.strip() for r in event["source_refs"]):
        raise ValueError("payload must be an object and source_refs a list of nonempty strings")
    if event["status"] != "provisional" and not event["source_refs"]:
        raise ValueError("durable confirmed records require source references")
    if event["namespace"] == "team-journal" and (event["status"] != "approved" or not event["payload"].get("approved_by") or not event["payload"].get("source_digest")):
        raise ValueError("team-journal indexes require approval attribution and a source digest")
    if type(expected_revision) is not int or expected_revision < 0:
        raise ValueError("expected_revision must be a nonnegative integer")
    request = encode(event)
    con = connect(path, write=True, timeout=timeout)
    try:
        con.execute("BEGIN IMMEDIATE")
        for statement in SCHEMA.split(";"):
            if statement.strip():
                con.execute(statement)
        old = con.execute("SELECT request, revision FROM work_events WHERE event_id=?", (event["event_id"],)).fetchone()
        if old:
            if old["request"] != request:
                raise ValueError("event_id was already used for different content")
            con.commit()
            return {"status": "already_applied", "revision": old["revision"]}
        current = con.execute("SELECT revision FROM work_records WHERE namespace=? AND record_id=?", (event["namespace"], event["record_id"])).fetchone()
        revision = current["revision"] if current else 0
        if revision != expected_revision:
            raise ValueError("revision conflict; read current state before retrying")
        revision += 1
        now = datetime.now(timezone.utc).isoformat()
        con.execute("INSERT OR REPLACE INTO work_records VALUES (?,?,?,?,?,?,?,?,?)",
                    (event["namespace"], event["record_id"], event["subject"], event["occurred_on"], event["status"], revision, encode(event["payload"]), encode(event["source_refs"]), now))
        con.execute("INSERT INTO work_events(event_id,namespace,record_id,request,revision,recorded_at) VALUES (?,?,?,?,?,?)",
                    (event["event_id"], event["namespace"], event["record_id"], request, revision, now))
        saved = con.execute("SELECT revision,payload FROM work_records WHERE namespace=? AND record_id=?", (event["namespace"], event["record_id"])).fetchone()
        if saved["revision"] != revision or saved["payload"] != encode(event["payload"]):
            raise RuntimeError("write read-back failed")
        con.commit()
        return {"status": "saved", "revision": revision}
    except Exception:
        con.rollback()
        raise
    finally:
        con.close()


def read(path, namespace, subject=None, record_id=None, history=False):
    con = connect(path)
    try:
        if history:
            query = "SELECT sequence,event_id,request,revision,recorded_at FROM work_events WHERE namespace=?"
            args = [namespace]
            if record_id:
                query += " AND record_id=?"; args.append(record_id)
            rows = [dict(r) for r in con.execute(query + " ORDER BY sequence", args)]
            for row in rows:
                row["request"] = json.loads(row["request"])
            return rows
        query = "SELECT * FROM work_records WHERE namespace=?"
        args = [namespace]
        for key, value in (("subject", subject), ("record_id", record_id)):
            if value is not None:
                query += " AND " + key + "=?"; args.append(value)
        rows = [dict(r) for r in con.execute(query + " ORDER BY occurred_on,record_id", args)]
        for row in rows:
            row["payload"] = json.loads(row["payload"])
            row["source_refs"] = json.loads(row["source_refs"])
        return rows
    finally:
        con.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("action", choices=("put", "list", "history"))
    parser.add_argument("--event", type=Path, help="UTF-8 JSON event; '-' reads stdin")
    parser.add_argument("--expected-revision", type=int)
    parser.add_argument("--namespace")
    parser.add_argument("--subject")
    parser.add_argument("--record-id")
    args = parser.parse_args()
    try:
        if args.action == "put":
            if args.event is None or args.expected_revision is None:
                parser.error("put needs --event and --expected-revision")
            data = sys.stdin.read() if str(args.event) == "-" else args.event.read_text(encoding="utf-8")
            result = put(args.database, json.loads(data), args.expected_revision)
        else:
            if not args.namespace:
                parser.error("list/history needs --namespace")
            if args.action == "history" and args.subject:
                parser.error("history uses --record-id, not --subject")
            result = read(args.database, args.namespace, args.subject, args.record_id, args.action == "history")
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ValueError, OSError, sqlite3.Error, RuntimeError) as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()
