"""Lanes and the person's routing rules, for hosts without Marginalia.

Lane: how an item reached the person (to_you, team, copied), from routing facts
only (To, Cc, list headers, invitation size, assignment, their own notes), never
tone, with a reason in plain words. The person's answers are stored as rules in
the same obligations.sqlite as the item ledger (table routing_rules) and beat
routing, so a page never asks the same thing twice.

Same rules as Marginalia's src/services/routing.ts and routingRules.ts; both test
suites read lane_cases.json, so the two cannot drift apart unnoticed.

  routing_rules.py STATE --list
  routing_rules.py STATE --add rule.json        {id, kind, value, effect, created_at, source, note?}
  routing_rules.py STATE --remove RULE_ID
  routing_rules.py STATE --classify facts.json  {facts: {...}, identity: {emails, team_aliases, chain}}
"""
import argparse
import json
import re
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

LANES = ("to_you", "team", "copied")
RULE_KINDS = ("thread", "file", "sender", "list")  # most specific first
RULE_EFFECTS = ("mine", "team", "not_mine", "mute")
RULES_SCHEMA = """CREATE TABLE IF NOT EXISTS routing_rules(id TEXT PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL,
  effect TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(kind, value));"""
BULK_SENDER = re.compile(r"^(no-?reply|do-?not-?reply|notifications?|mailer-daemon|newsletter)@")


def address(text):
    """'Dana Ruiz <Dana@Agency.gov>' -> 'dana@agency.gov'; anything else trimmed and lower-cased."""
    s = str(text or "").strip()
    m = re.search(r"<([^>]+)>", s)
    return (m.group(1) if m else s).strip().lower()


def list_key(text):
    return re.sub(r"^<|>$", "", address(text))


def file_key(text):
    """Version-free file identity: 'Q4 plan v3 FINAL.docx' and 'q4-plan.docx' match."""
    base = re.split(r"[\\/]", str(text or ""))[-1].lower()
    base = re.sub(r"\.[a-z0-9]{1,5}$", "", base)
    base = re.sub(r"\b(v\d+|final|draft|copy|\d{4}-\d{2}-\d{2}|\d{8})\b", "", base)
    return re.sub(r"[^a-z0-9]+", " ", base).strip()


def rule_key(kind, value):
    if kind == "file":
        return file_key(value)
    if kind == "thread":
        return str(value or "").strip()
    return list_key(value)


def match_rule(facts, rules):
    keys = {
        "thread": [facts["conversation_id"].strip()] if facts.get("conversation_id") else [],
        "file": [k for k in (file_key(f) for f in facts.get("files") or []) if k],
        "sender": [address(facts["from"])] if facts.get("from") else [],
        "list": [list_key(facts["list_id"])] if facts.get("list_id") else [],
    }
    for kind in RULE_KINDS:
        hits = [r for r in rules if r.get("kind") == kind and rule_key(kind, r.get("value")) in keys[kind]]
        if hits:
            return sorted(hits, key=lambda r: r.get("created_at", ""), reverse=True)[0]
    return None


def classify_lane(facts, identity, rules=()):
    """One lane and a plain reason; a copied item that names the person carries one question."""
    mine = {address(e) for e in identity.get("emails") or []}
    team = {address(e) for e in identity.get("team_aliases") or []}
    chain = {address(e) for e in identity.get("chain") or []}
    to = [address(a) for a in facts.get("to") or []]
    cc = [address(a) for a in facts.get("cc") or []]
    sender = address(facts.get("from"))
    auto = facts.get("auto_submitted")
    bulk = bool(facts.get("list_id")) or bool(re.fullmatch(r"bulk|list|junk", facts.get("precedence") or "", re.I)) \
        or bool(auto and not re.fullmatch(r"no", auto, re.I)) or bool(BULK_SENDER.match(sender))

    rule = match_rule(facts, list(rules))
    if rule:
        said = {"list": "this list", "sender": "mail from this sender", "file": "this file"}.get(rule["kind"], "this thread")
        if rule["effect"] == "mine":
            return {"lane": "to_you", "reason": f"you said {said} is yours", "rule": rule["id"]}
        if rule["effect"] == "team":
            return {"lane": "team", "reason": f"you said {said} is your team's", "rule": rule["id"]}
        if rule["effect"] == "mute":
            return {"lane": "copied", "reason": f"you muted {said}", "rule": rule["id"], "muted": True}
        out = {"lane": "copied", "reason": f"you said {said} is not yours", "rule": rule["id"]}
        if facts.get("changes_dependency"):
            out["raise"] = "dependency"
        return out

    if facts.get("kind") == "meeting":
        n = facts.get("attendees") or 0
        role = facts.get("role")
        base = ({"lane": "to_you", "reason": "your meeting"} if role == "organizer"
                else {"lane": "to_you", "reason": "you present"} if role == "presenter"
                else {"lane": "copied", "reason": "optional for you"} if role == "optional"
                else {"lane": "copied", "reason": f"invitation to {n} people"} if n >= 25
                else {"lane": "to_you", "reason": "you are needed"})
    elif facts.get("promised"):
        base = {"lane": "to_you", "reason": "you promised it"}
    elif facts.get("assigned_to") and address(facts["assigned_to"]) in mine:
        base = {"lane": "to_you", "reason": "assigned to you"}
    elif any(a in mine for a in to):
        base = ({"lane": "copied", "reason": "bulk mail addressed to you"} if bulk
                else {"lane": "to_you", "reason": "asked by name" if facts.get("names_person_with_ask") else "you are in To"})
    elif any(a in team for a in to + cc):
        base = {"lane": "team", "reason": "from your chain to your team" if sender in chain else "sent to your team"}
    elif facts.get("owned_by"):
        base = {"lane": "team", "reason": f"team work {facts['owned_by']} owns"}
    elif any(a in mine for a in cc):
        base = {"lane": "copied", "reason": "you are copied"}
    elif facts.get("list_id"):
        base = {"lane": "copied", "reason": "sent to a mailing list"}
    elif facts.get("kind") in ("note", "task"):
        base = {"lane": "to_you", "reason": "in your own notes"}
    else:
        base = {"lane": "copied", "reason": "you are only on the thread"}

    if base["lane"] != "copied":
        return base
    if facts.get("names_person_with_ask"):
        if facts.get("list_id"):
            match = {"kind": "list", "value": list_key(facts["list_id"])}
        elif facts.get("conversation_id"):
            match = {"kind": "thread", "value": facts["conversation_id"].strip()}
        else:
            match = {"kind": "sender", "value": sender}
        where = "went to a list" if facts.get("list_id") else "was copied to you"
        return {**base, "raise": "ask", "question": {
            "text": f"This {where} but names you. Is it part of your job, or did you help once?", "match": match,
            "options": [{"label": "Mine: add to due outs", "effect": "mine"}, {"label": "Helped once: not mine", "effect": "not_mine"}]}}
    for key, why in (("changes_dependency", "dependency"), ("matches_open_item", "open_item"), ("goal", "opportunity")):
        if facts.get(key):
            return {**base, "raise": why}
    return base


def validate_rule(rule):
    for key in ("id", "value", "created_at", "source"):
        if not isinstance(rule.get(key), str) or not rule[key].strip():
            raise ValueError(f"{key} must be a nonempty string")
    if rule.get("kind") not in RULE_KINDS:
        raise ValueError(f"kind must be one of {', '.join(RULE_KINDS)}")
    if rule.get("effect") not in RULE_EFFECTS:
        raise ValueError(f"effect must be one of {', '.join(RULE_EFFECTS)}")
    datetime.fromisoformat(rule["created_at"].replace("Z", "+00:00"))
    value = rule_key(rule["kind"], rule["value"])
    if not value:
        raise ValueError("value has nothing to match on")
    return {**rule, "value": value}


def _connect(path):
    con = sqlite3.connect(str(path), timeout=10, isolation_level=None)
    con.execute("PRAGMA journal_mode=DELETE")
    con.executescript(RULES_SCHEMA)
    return con


def load_rules(path):
    path = Path(path)
    if not path.exists():
        return []
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        if not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='routing_rules'").fetchone():
            return []
        return [json.loads(d) for (d,) in con.execute("SELECT data FROM routing_rules ORDER BY created_at, id")]
    finally:
        con.close()


def save_rule(path, rule):
    """A newer answer for the same list, sender, file or thread replaces the older one."""
    r = validate_rule(rule)
    con = _connect(path)
    try:
        con.execute("BEGIN IMMEDIATE")
        con.execute("DELETE FROM routing_rules WHERE id = ? OR (kind = ? AND value = ?)", (r["id"], r["kind"], r["value"]))
        con.execute("INSERT INTO routing_rules VALUES (?,?,?,?,?,?)",
                    (r["id"], r["kind"], r["value"], r["effect"], r["created_at"], json.dumps(r, sort_keys=True, separators=(",", ":"), ensure_ascii=False)))
        con.execute("COMMIT")
    finally:
        con.close()
    saved = next((x for x in load_rules(path) if x["id"] == r["id"]), None)
    if saved != r:
        raise ValueError("read-back did not match; inspect before retrying")
    return saved


def remove_rule(path, rule_id):
    con = _connect(path)
    try:
        return con.execute("DELETE FROM routing_rules WHERE id = ?", (rule_id,)).rowcount > 0
    finally:
        con.close()


CHOICES_SCHEMA = "CREATE TABLE IF NOT EXISTS page_choices(kind TEXT NOT NULL, value TEXT NOT NULL, on_date TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(kind, value, on_date));"


def save_choice(path, kind, value, on_date, at):
    """A page choice that must hold next time: declined (final) or today's one thing (one per day). Same table as Marginalia."""
    if kind not in ("declined", "one_thing"):
        raise ValueError("kind must be declined or one_thing")
    if not str(value).strip() or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", on_date or ""):
        raise ValueError("a choice needs a value and a date")
    con = _connect(path)
    try:
        con.executescript(CHOICES_SCHEMA)
        con.execute("BEGIN IMMEDIATE")
        if kind == "one_thing":
            con.execute("DELETE FROM page_choices WHERE kind = 'one_thing' AND on_date = ?", (on_date,))
        con.execute("INSERT OR REPLACE INTO page_choices VALUES (?,?,?,?)", (kind, value, on_date, at))
        con.execute("COMMIT")
    finally:
        con.close()


def load_choices(path):
    path = Path(path)
    if not path.exists():
        return []
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        if not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='page_choices'").fetchone():
            return []
        return [{"kind": k, "value": v, "on_date": d, "at": a} for k, v, d, a in con.execute("SELECT kind, value, on_date, at FROM page_choices ORDER BY on_date, at")]
    finally:
        con.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("state", type=Path, help="obligations.sqlite")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--list", action="store_true")
    g.add_argument("--add", type=Path, metavar="RULE_JSON")
    g.add_argument("--remove", metavar="RULE_ID")
    g.add_argument("--classify", type=Path, metavar="FACTS_JSON")
    g.add_argument("--choices", action="store_true", help="list saved page choices (declined, one_thing)")
    a = ap.parse_args()
    try:
        if a.list:
            out = load_rules(a.state)
        elif a.choices:
            out = load_choices(a.state)
        elif a.add:
            out = save_rule(a.state, json.loads(a.add.read_text(encoding="utf-8")))
        elif a.remove:
            out = {"removed": remove_rule(a.state, a.remove)}
        else:
            doc = json.loads(a.classify.read_text(encoding="utf-8"))
            out = classify_lane(doc.get("facts") or {}, doc.get("identity") or {}, load_rules(a.state))
    except (ValueError, OSError, sqlite3.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
