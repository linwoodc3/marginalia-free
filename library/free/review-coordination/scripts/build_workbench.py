"""Build (or refresh) an Author Workbench page from Review Case data.

    python3 build_workbench.py --case case.json --out "Review workbench.html"
    python3 build_workbench.py --case case.json --previous "old progress.html" --out "Review workbench.html"

--case      JSON matching references/author-workbench.md (assistant-owned fields).
--previous  The author's latest progress file (or an earlier build). Everything the
            author owns is carried forward unchanged; new replies and comments are
            listed in a "New since" banner.
--out       Where to write the self-contained page (D3 and data inlined; works offline).

Regenerating must never erase author work. This script is the one place that
rule is enforced, so use it instead of hand-editing the page.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE.parent / "templates" / "review-workbench.html"
D3 = HERE.parent / "templates" / "vendor" / "d3.v7.min.js"
DATA_RE = re.compile(r'(<script type="application/json" id="case-data">)(.*?)(</script>)', re.S)
D3_TAG = '<script src="vendor/d3.v7.min.js"></script>'

# Fields only the author writes. Never overwritten by a rebuild.
AUTHOR_TOP = ["decisions", "checks", "emails", "versions", "working", "log", "ui", "reminders", "saved_at"]
AUTHOR_STEP = ["status", "note", "reportOpen"]
AUTHOR_REVIEWER = ["note", "due", "reminded_at"]
AUTHOR_PLAN = ["purpose", "audience", "must_keep", "folder", "outline"]
AUTHOR_SCHEDULE = ["sent", "suspense", "reply_by", "target", "events"]


def read_case(html: str) -> dict:
    m = DATA_RE.search(html)
    if not m:
        raise SystemExit("No #case-data block found in the previous file.")
    return json.loads(m.group(2))


def merge(new: dict, old: dict) -> dict:
    out = dict(new)
    for k in AUTHOR_TOP:
        if k in old:
            out[k] = old[k]
    steps = {**old.get("steps", {}), **new.get("steps", {})}
    for sid, st in steps.items():
        prev = old.get("steps", {}).get(sid, {})
        steps[sid] = {**st, **{k: prev[k] for k in AUTHOR_STEP if k in prev}}
    out["steps"] = steps
    old_rev = {r["id"]: r for r in old.get("reviewers", [])}
    for r in out.get("reviewers", []):
        prev = old_rev.get(r["id"])
        if not prev:
            continue
        for k in AUTHOR_REVIEWER:
            if prev.get(k) is not None:
                r[k] = prev[k]
        # Author can mark a reply received before the assistant sees it; never regress "yes".
        if prev.get("responded") in ("yes", "declined") and r.get("responded") not in ("yes", "declined"):
            r["responded"], r["received"] = prev["responded"], prev.get("received", r.get("received"))
    for key, fields in (("plan", AUTHOR_PLAN), ("schedule", AUTHOR_SCHEDULE)):
        prev, cur = old.get(key) or {}, dict(new.get(key) or {})
        for k in fields:
            if prev.get(k) not in (None, "", []):
                cur[k] = prev[k]
        out[key] = cur
    # Keep the author's edited copy for paragraphs that still exist; new paragraphs start from the original.
    ids = {p["id"] for p in out["manuscript"]["paragraphs"]}
    out["working"] = {k: v for k, v in (old.get("working") or {}).items() if k in ids}
    # Items the author decided on must not disappear silently.
    new_ids = {i["id"] for i in out.get("items", [])}
    lost = [i for i in old.get("items", []) if i["id"] not in new_ids and i["id"] in (old.get("decisions") or {})]
    if lost:
        out["items"] = out.get("items", []) + lost
    # What's new since the author's last look.
    old_items = {i["id"] for i in old.get("items", [])}
    replied_before = {r["id"] for r in old.get("reviewers", []) if r.get("responded") == "yes"}
    news = {
        "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "reviewers": [r["id"] for r in out.get("reviewers", []) if r.get("responded") == "yes" and r["id"] not in replied_before],
        "items": [i["id"] for i in out.get("items", []) if i["id"] not in old_items],
    }
    if new.get("whats_new", {}).get("note"):
        news["note"] = new["whats_new"]["note"]
    out["whats_new"] = news if (news["reviewers"] or news["items"] or news.get("note")) else old.get("whats_new")
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--case", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--previous", type=Path)
    a = ap.parse_args()

    case = json.loads(a.case.read_text(encoding="utf-8-sig"))
    if a.previous:
        case = merge(case, read_case(a.previous.read_text(encoding="utf-8-sig")))
    case.setdefault("schema", "review-workbench/1")
    case["generated_at"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

    html = TEMPLATE.read_text(encoding="utf-8-sig")
    data = json.dumps(case, ensure_ascii=False, indent=1).replace("<", "\\u003c")
    html = DATA_RE.sub(lambda m: m.group(1) + "\n" + data + "\n" + m.group(3), html, count=1)
    d3 = D3.read_text(encoding="utf-8-sig").replace("</script", "<\\/script")
    html = html.replace(D3_TAG, "<script>\n" + d3 + "\n</script>", 1)
    a.out.write_text(html, encoding="utf-8")
    print(f"Wrote {a.out} ({len(case.get('items', []))} comments, {len(case.get('reviewers', []))} reviewers)")


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    main()
