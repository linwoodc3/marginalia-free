"""Apply an evidence-bearing event to user-owned obligation state atomically.

SQLite (.sqlite, .sqlite3, .db) is the default store: one file any agent or
tool can query with SQL (see the open_obligations view), with an exclusive
writer transaction instead of a lock file. JSON (.json) is still read and
written for older state; --import-json moves it into SQLite.
"""
import argparse
from copy import deepcopy
from datetime import date
import json
import sys
import os
from pathlib import Path
import sqlite3
import tempfile

from plan_work import timestamp, integer

ACTIVE = {"requested", "committed"}
TERMINAL = {"completed", "cancelled", "superseded"}
EDITABLE = {"title", "owner", "counterparty", "due", "due_basis", "completion_criterion", "related_refs", "lane", "lane_reason"}
# How the item reached the person (routing_rules.py); optional, so older records stay valid.
LANES = {"to_you", "team", "copied"}


def nonempty(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label} must be a nonempty string")


def refs(value, label, required=False):
    if not isinstance(value, list) or (required and not value):
        raise ValueError(f"{label} must be {'a nonempty ' if required else 'a '}list")
    for item in value:
        nonempty(item, label)


def validate_record(record):
    for key in ("title", "owner", "counterparty"):
        nonempty(record.get(key), key)
    if record.get("status") not in ACTIVE | TERMINAL:
        raise ValueError("invalid obligation status")
    if record.get("due") is not None:
        due = record["due"]
        if not isinstance(due, str):
            raise ValueError("due must be an ISO date or offset-aware timestamp")
        if len(due) == 10:
            date.fromisoformat(due)
        else:
            timestamp(due)
        nonempty(record.get("due_basis"), "due_basis")
    if "completion_criterion" in record:
        nonempty(record["completion_criterion"], "completion_criterion")
    if "related_refs" in record:
        refs(record["related_refs"], "related_refs")
    if "lane" in record and record["lane"] not in LANES:
        raise ValueError("lane must be to_you, team or copied")
    if "lane_reason" in record:
        nonempty(record["lane_reason"], "lane_reason")


def apply_event(state, event, expected_revision):
    integer(expected_revision, "expected_revision")
    if not isinstance(state, dict) or state.get("schema_version") != "1.0":
        raise ValueError("unsupported state schema")
    integer(state.get("revision"), "state revision")
    if not isinstance(state.get("records"), dict) or not isinstance(state.get("events"), dict):
        raise ValueError("state requires records and events dictionaries")
    for key in ("event_id", "record_id", "kind", "at"):
        nonempty(event.get(key), key)
    timestamp(event["at"])
    refs(event.get("source_refs"), "source_refs", required=True)
    fields = event.get("fields", {})
    if not isinstance(fields, dict):
        raise ValueError("fields must be an object")
    ident, eid, kind = event["record_id"], event["event_id"], event["kind"]
    prior_event = state["events"].get(eid)
    if prior_event is not None:
        if prior_event != event:
            raise ValueError("event ID reused for different content")
        return deepcopy(state), False
    if state["revision"] != expected_revision:
        raise ValueError(f"revision conflict: expected {expected_revision}, found {state['revision']}")
    updated = deepcopy(state)
    old = updated["records"].get(ident)
    if old is not None and timestamp(event["at"]) < timestamp(old["updated_at"]):
        raise ValueError("event predates current record; reconcile before applying")
    if kind == "create":
        if old is not None:
            raise ValueError("record ID already exists")
        if set(fields) - EDITABLE - {"status"}:
            raise ValueError("unsupported create fields")
        record = {"id": ident, **fields}
        if record.get("status") not in ACTIVE:
            raise ValueError("create status must be requested or committed")
        record["created_at"] = event["at"]
    else:
        if old is None:
            raise ValueError("record not found")
        record = old
        if kind in {"accept", "amend"}:
            allowed = EDITABLE if kind == "amend" else {"due", "due_basis"}
            if set(fields) - allowed:
                raise ValueError("unsupported update fields")
            if kind == "accept" and record["status"] != "requested":
                raise ValueError("only a requested obligation can be accepted")
            if kind == "amend" and record["status"] not in ACTIVE:
                raise ValueError("reopen a terminal record before amending it")
            record.update(fields)
            if kind == "accept":
                record["status"] = "committed"
        elif kind in {"complete", "cancel", "supersede", "reopen"}:
            allowed = {"reason", "replacement_id"} if kind == "supersede" else {"reason"}
            if set(fields) - allowed:
                raise ValueError("unsupported transition fields")
            nonempty(fields.get("reason"), "reason")
            if kind == "reopen":
                if record["status"] not in TERMINAL:
                    raise ValueError("only a terminal record can be reopened")
                record["status"] = "committed"
                record.pop("replacement_id", None)
            else:
                if record["status"] not in ACTIVE:
                    raise ValueError("record already terminal")
                if kind == "complete" and record["status"] != "committed":
                    raise ValueError("a request is not an accepted obligation")
                if kind == "supersede":
                    replacement = fields.get("replacement_id")
                    nonempty(replacement, "replacement_id")
                    if replacement == ident or updated["records"].get(replacement, {}).get("status") not in ACTIVE:
                        raise ValueError("replacement must refer to another active record")
                    record["replacement_id"] = replacement
                record["status"] = {"complete": "completed", "cancel": "cancelled", "supersede": "superseded"}[kind]
        else:
            raise ValueError(f"unknown event kind: {kind}")
    validate_record(record)
    record["updated_at"] = event["at"]
    record["source_refs"] = list(dict.fromkeys(record.get("source_refs", []) + event["source_refs"]))
    updated["records"][ident] = record
    updated["events"][eid] = deepcopy(event)
    updated["revision"] += 1
    return updated, True


SQLITE_SUFFIXES = {".sqlite", ".sqlite3", ".db"}
SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, status TEXT NOT NULL, title TEXT NOT NULL, owner TEXT NOT NULL,
  counterparty TEXT NOT NULL, due TEXT, updated_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events(event_id TEXT PRIMARY KEY, record_id TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_record ON events(record_id, at);
CREATE VIEW IF NOT EXISTS open_obligations AS
  SELECT id, status, title, owner, counterparty, due, updated_at FROM records WHERE status IN ('requested', 'committed');
"""


def is_sqlite(path):
    return Path(path).suffix.lower() in SQLITE_SUFFIXES


def _connect(path, timeout):
    con = sqlite3.connect(str(path), timeout=timeout, isolation_level=None)
    # DELETE journal (no -wal file), so a copied-in database is complete when closed.
    con.execute("PRAGMA journal_mode=DELETE")
    # executescript commits first, so the schema is created before any writer transaction starts.
    con.executescript(SCHEMA)
    return con


def _read_sqlite(con):
    if not {"meta", "records", "events"} <= {n for (n,) in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}:
        return {"schema_version": "1.0", "revision": 0, "records": {}, "events": {}}
    meta = dict(con.execute("SELECT key, value FROM meta"))
    if meta and meta.get("schema_version") != "1.0":
        raise ValueError("unsupported state schema")
    return {"schema_version": "1.0", "revision": int(meta.get("revision", 0)),
            "records": {i: json.loads(d) for i, d in con.execute("SELECT id, data FROM records")},
            "events": {i: json.loads(d) for i, d in con.execute("SELECT event_id, data FROM events")}}


def _write_sqlite(con, state):
    con.execute("INSERT OR REPLACE INTO meta VALUES ('schema_version', ?), ('revision', ?)",
                (state["schema_version"], str(state["revision"])))
    con.execute("DELETE FROM records")
    con.executemany("INSERT INTO records VALUES (?,?,?,?,?,?,?,?)", [
        (i, r["status"], r["title"], r["owner"], r["counterparty"], r.get("due"), r["updated_at"], json.dumps(r, sort_keys=True))
        for i, r in state["records"].items()])
    con.execute("DELETE FROM events")
    con.executemany("INSERT INTO events VALUES (?,?,?,?,?)", [
        (i, e["record_id"], e["kind"], e["at"], json.dumps(e, sort_keys=True)) for i, e in state["events"].items()])


def load_state(path):
    """Current state from a SQLite or JSON store; empty when the file does not exist."""
    path = Path(path)
    if not path.exists():
        return {"schema_version": "1.0", "revision": 0, "records": {}, "events": {}}
    if not is_sqlite(path):
        return json.loads(path.read_text(encoding="utf-8-sig"))
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        return _read_sqlite(con)
    finally:
        con.close()


def _save_sqlite(path, event, expected_revision, timeout):
    con = _connect(path, timeout)
    try:
        # BEGIN IMMEDIATE takes the single writer slot; a second writer waits up to `timeout`, then fails.
        con.execute("BEGIN IMMEDIATE")
        try:
            state = _read_sqlite(con)
            updated, applied = apply_event(state, event, expected_revision)
            if applied:
                _write_sqlite(con, updated)
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
        saved = _read_sqlite(con)
    finally:
        con.close()
    if saved != updated:
        raise ValueError("state read-back did not match; inspect before retrying")
    return {"applied": applied, "revision": saved["revision"], "state_ref": str(path), "status": "saved_verified"}


def import_json(json_path, sqlite_path):
    """Copy JSON state into a new SQLite store, refusing to overwrite one that already has state."""
    state = json.loads(Path(json_path).read_text(encoding="utf-8-sig"))
    if state.get("schema_version") != "1.0":
        raise ValueError("unsupported state schema")
    sqlite_path = Path(sqlite_path)
    if not is_sqlite(sqlite_path):
        raise ValueError("target must end in .sqlite, .sqlite3 or .db")
    con = _connect(sqlite_path, 10)
    try:
        con.execute("BEGIN IMMEDIATE")
        try:
            if _read_sqlite(con)["revision"] != 0:
                raise ValueError("target already holds obligations; nothing imported")
            _write_sqlite(con, state)
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
        if _read_sqlite(con) != state:
            raise ValueError("import read-back did not match")
    finally:
        con.close()
    return {"imported_records": len(state["records"]), "revision": state["revision"], "state_ref": str(sqlite_path)}


def save_event(path, event, expected_revision, timeout=10):
    path = Path(path)
    if path.is_symlink():
        raise ValueError("state must be a regular user-owned file, not a symlink")
    path = path.resolve()
    if is_sqlite(path):
        return _save_sqlite(path, event, expected_revision, timeout)
    lock = path.with_name(path.name + ".lock")
    fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    temp = None
    try:
        os.close(fd)
        state = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {
            "schema_version": "1.0", "revision": 0, "records": {}, "events": {}}
        updated, applied = apply_event(state, event, expected_revision)
        if applied:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, prefix=".obligations-", delete=False) as handle:
                temp = Path(handle.name)
                json.dump(updated, handle, indent=2)
                handle.write("\n")
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp, path)
            temp = None
        saved = json.loads(path.read_text(encoding="utf-8-sig"))
        if saved != updated:
            raise ValueError("state read-back did not match; inspect before retrying")
        return {"applied": applied, "revision": saved["revision"], "state_ref": str(path), "status": "saved_verified"}
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)
        lock.unlink()


def list_open(path):
    """Open obligations with the id and updated_at a page needs to offer Done, Move and Reassign safely."""
    state = load_state(path)
    rows = [{k: r.get(k) for k in ("id", "status", "title", "owner", "counterparty", "due", "updated_at")}
            for r in state["records"].values() if r.get("status") in ACTIVE]
    rows.sort(key=lambda r: (r.get("due") or "9999", r["title"]))
    return {"revision": state["revision"], "state_ref": str(path), "records": rows}


# What a person does on a page (kw_render.py's changes file, or Marginalia's buttons) maps onto
# ordinary events. The page's own record of the act is the evidence: source_refs name the page and change.
PAGE_ACTIONS = {"complete", "move", "reassign", "reopen", "track"}


def page_change_event(change, page):
    """One person-made page change as an obligation event. Raises ValueError for a malformed change."""
    import hashlib
    action = change.get("action")
    if action not in PAGE_ACTIONS:
        raise ValueError(f"unknown page action {action!r}")
    nonempty(change.get("id"), "change id")
    timestamp(change.get("at"))
    title = str(page.get("title") or "a page").strip()
    where = f"page '{title}'" + (f" ({page['date']})" if page.get("date") else "")
    digest = hashlib.sha256(f"{page.get('id', title)}\0{change['id']}".encode("utf-8")).hexdigest()[:20]
    event = {"event_id": f"page-{digest}", "at": change["at"], "source_refs": [f"page:{page.get('file') or title}#{change['id']}"]}
    if action == "track":
        nonempty(change.get("text"), "text")
        fields = {"title": change["text"].strip(), "owner": str(change.get("owner") or "me").strip() or "me",
                  "counterparty": str(change.get("counterparty") or "not recorded").strip() or "not recorded", "status": "committed"}
        if change.get("due"):
            fields.update(due=change["due"], due_basis=f"date on {where}, tracked by the person")
        return {**event, "record_id": f"page-{digest}", "kind": "create", "fields": fields}
    nonempty(change.get("record_id"), "record_id")
    event["record_id"] = change["record_id"]
    if action == "complete":
        return {**event, "kind": "complete", "fields": {"reason": f"marked done by the person on {where}"}}
    if action == "reopen":
        return {**event, "kind": "reopen", "fields": {"reason": f"reopened by the person on {where}"}}
    if action == "move":
        date.fromisoformat(str(change.get("value", ""))[:10])
        return {**event, "kind": "amend", "fields": {"due": str(change["value"])[:10], "due_basis": f"moved by the person on {where}"}}
    nonempty(change.get("value"), "new owner")
    return {**event, "kind": "amend", "fields": {"owner": change["value"].strip()}}


def apply_page_changes(path, changes_doc, timeout=10):
    """Apply a page's changes in order. Each is checked against the record the page showed; a record that
    changed since then is reported as a conflict and left alone, never overwritten."""
    if not isinstance(changes_doc, dict) or changes_doc.get("kind") != "kw-page-changes":
        raise ValueError("not a page changes file (kind must be kw-page-changes)")
    page = changes_doc.get("page") or {}
    results = []
    for change in changes_doc.get("changes") or []:
        if not isinstance(change, dict) or change.get("target", "obligation") != "obligation":
            results.append({"id": (change or {}).get("id"), "result": "skipped", "why": "not an obligation change"})
            continue
        if change.get("action") == "done_untracked":
            results.append({"id": change.get("id"), "result": "noted", "why": "the item was not in your records; nothing to update"})
            continue
        try:
            event = page_change_event(change, page)
            state = load_state(path)
            current = state["records"].get(event["record_id"])
            seen = change.get("seen_updated_at")
            if event["kind"] != "create" and current is None:
                results.append({"id": change["id"], "result": "conflict", "why": "no record has that id"})
                continue
            if seen and current is not None and current.get("updated_at") != seen and event["event_id"] not in state["events"]:
                results.append({"id": change["id"], "result": "conflict", "record_id": event["record_id"],
                                "why": f"the record changed after the page was made (now {current.get('status')}, due {current.get('due')}); check it and redo the change"})
                continue
            saved = save_event(path, event, state["revision"], timeout)
            results.append({"id": change["id"], "result": "applied" if saved["applied"] else "already_applied",
                            "record_id": event["record_id"], "revision": saved["revision"]})
        except (ValueError, KeyError, TypeError) as exc:
            results.append({"id": change.get("id"), "result": "refused", "why": str(exc)})
    counts = {}
    for r in results:
        counts[r["result"]] = counts.get(r["result"], 0) + 1
    return {"state_ref": str(path), "counts": counts, "results": results}


def record_applied_file(state_path, raw, source):
    """Remember a changes file was applied, so the session hook stops offering it (kw_profile.mjs pendingPageChanges)."""
    import hashlib
    from datetime import datetime, timezone
    ledger = Path(state_path).resolve().parent / "applied-page-changes.json"
    try:
        seen = json.loads(ledger.read_text(encoding="utf-8")) if ledger.exists() else {}
    except ValueError:
        seen = {}
    seen[hashlib.sha256(raw).hexdigest()] = {"file": str(source), "applied_at": datetime.now(timezone.utc).isoformat()}
    ledger.write_text(json.dumps(seen, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("state", type=Path, help="obligations.sqlite (preferred) or a legacy .json file")
    parser.add_argument("event", type=Path, nargs="?")
    parser.add_argument("--expected-revision", type=int)
    parser.add_argument("--import-json", type=Path, metavar="OLD_JSON", help="copy legacy JSON state into STATE (a new SQLite file)")
    parser.add_argument("--apply-page-changes", type=Path, metavar="CHANGES_JSON",
                        help="apply what the person did on a page (Done, Move, Reassign, Track) from its saved changes file")
    parser.add_argument("--list-open", action="store_true", help="print open obligations with the ids and updated_at a page needs")
    args = parser.parse_args()
    try:
        if args.import_json:
            print(json.dumps(import_json(args.import_json, args.state), indent=2))
            return
        if args.list_open:
            print(json.dumps(list_open(args.state), indent=2, ensure_ascii=False))
            return
        if args.apply_page_changes:
            raw = args.apply_page_changes.read_bytes()
            result = apply_page_changes(args.state, json.loads(raw.decode("utf-8-sig")))
            record_applied_file(args.state, raw, args.apply_page_changes)
            print(json.dumps(result, indent=2, ensure_ascii=False))
            return
        if args.event is None or args.expected_revision is None:
            parser.error("event and --expected-revision are required to apply an event")
        print(json.dumps(save_event(args.state, json.loads(args.event.read_text(encoding="utf-8-sig")), args.expected_revision), indent=2))
    except (ValueError, KeyError, TypeError, OSError, sqlite3.Error) as exc:
        parser.exit(2, f"Cannot update obligations: {exc}\n")


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    main()
