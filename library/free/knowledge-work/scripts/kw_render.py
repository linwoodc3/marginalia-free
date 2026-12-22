"""Render a Knowledge Work page spec (JSON) into one offline, house-style HTML page.

    kw_render.py spec.json [--out page.html] [--open] [--md] [--check]

The page follows references/artifact-design.md: a title, one lead line, a "Based on"
line, optional key numbers, sections as cards (the ones that need the reader open,
the rest folded with a preview), and a "How this was made" footer. Grey everywhere;
one accent marks only what needs the reader. Light and dark themes. No network.

Spec format: references/page-spec.md. Errors name the exact field so the caller can
fix the spec and run again. Exit codes: 0 ok, 2 invalid spec, 3 cannot write.
Standard library only.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import unicodedata
import subprocess
import sys
import webbrowser
from pathlib import Path

BASIS = {
    "artifact": ("From your files", False),
    "retrieved": ("Looked up", False),
    "user_context": ("You said", False),
    "memory": ("From memory, may be stale", False),
    "model_knowledge": ("General knowledge, not checked", True),
    "inference": ("Inferred", False),
    "unknown": ("Not known", True),
}
STATUS = {
    "on_track": ("On track", False), "done": ("Done", False), "open": ("Open", False),
    "decided": ("Decided", False), "proposed": ("Proposed", False), "waiting": ("Waiting", False),
    "at_risk": ("At risk", True), "off_track": ("Off track", True), "blocked": ("Blocked", True),
    "overdue": ("Overdue", True), "due_today": ("Due today", True), "not_known": ("Not known", True),
    "needed": ("Decision needed", True), "failed": ("Failed", True), "unsupported": ("Unsupported", True),
}
import kw_types  # noqa: E402  (sibling module: the meeting, reading and role pages)

BASE_TYPES = ["generic", "actions", "decision-record", "evidence-ledger", "brief", "status", "support-case", "handoff", "calendar"]
TYPES = BASE_TYPES + sorted(kw_types.ADAPTERS) + sorted(kw_types.STATUS_ALIASES) + ["due-outs"]
BLOCKS = ["text", "list", "table", "actions", "items", "claims", "bars", "timeline", "calendar", "options", "callout", "unknown", "people", "jar", "draft"]
# Calendar views, the same seven Marginalia draws (one shared renderer: ../assets/calendar-views.js,
# built from marginalia/src/agent/viz/calendar.ts). Detail falls as the span grows.
CAL_VIEWS = ["day", "workweek", "week", "fortnight", "month", "quarter", "year"]
CAL_VIEW_ALIAS = {"day": "day", "workweek": "workweek", "5day": "workweek", "5days": "workweek", "week": "week", "7day": "week",
                  "7days": "week", "fortnight": "fortnight", "2weeks": "fortnight", "twoweeks": "fortnight", "14day": "fortnight",
                  "14days": "fortnight", "month": "month", "quarter": "quarter", "year": "year"}
CAL_KINDS = ("due", "meeting", "email", "away", "other")
CAL_JS = Path(__file__).resolve().parent.parent / "assets" / "calendar-views.js"
TODAY = dt.date.today()
# House font order (person's choice, 2026-10-05): Anthropic Sans, Bookerly, Roboto Slab, Noto, then system fallbacks.
# Pages are offline, so each face is used only when installed on the reader's machine.
RTL_LANGS = {"ar", "fa", "he", "ur", "ps", "sd", "ug", "yi", "dv", "ckb"}
DEFAULT_FONTS = ('"Anthropic Sans","Bookerly","Roboto Slab","Noto Sans","Noto Serif",system-ui,-apple-system,'
                 '"Segoe UI","Helvetica Neue",Helvetica,Arial,sans-serif')


class SpecError(Exception):
    def __init__(self, errors):
        super().__init__("\n".join(errors))
        self.errors = errors


# ---------------------------------------------------------------- profile (render-relevant keys only)
def load_profile() -> dict:
    home = Path(os.environ.get("KW_HOME", Path.home() / ".knowledge-work")).expanduser()
    org = os.environ.get("KW_ORG_PROFILE")
    layers = [Path(org).expanduser() if org else home / "org.json", home / "profile.json",
              Path.cwd() / ".knowledge-work" / "profile.json"]
    prof = {"name": "", "artifacts": {"accent": "#E3120B", "theme": "auto", "org_name": "",
                                      "dir": "~/.knowledge-work/pages", "open": True},
            "disclosure": {"recipients": "footer", "text": "Drafted with AI assistance."}}
    locked: list = []
    for i, path in enumerate(layers):
        try:
            data = json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        if not isinstance(data, dict):
            continue
        if i == 0 and isinstance(data.get("locked"), list):
            locked = data["locked"]
        for key in ("artifacts", "disclosure"):
            if isinstance(data.get(key), dict):
                for k, v in data[key].items():
                    if i > 0 and f"{key}.{k}" in locked:
                        continue
                    prof[key][k] = v
        if isinstance(data.get("name"), str) and data["name"]:
            prof["name"] = data["name"]
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(prof["artifacts"].get("accent", ""))):
        prof["artifacts"]["accent"] = "#E3120B"
    return prof


# ---------------------------------------------------------------- text helpers
def esc(value) -> str:
    return html.escape("" if value is None else str(value), quote=True)


SAFE_URL = re.compile(r"^(https?://|mailto:|file://|obsidian://|#)[^\s\"'<>]*$", re.I)


def safe_url(url) -> bool:
    return bool(url) and bool(SAFE_URL.match(str(url)))


def inline(text) -> str:
    """Escape, then allow **bold**, *italic*, `code` and [label](url). Never leak markdown symbols."""
    s = esc(text)
    links: list[str] = []

    def link(m):
        label, url = m.group(1), html.unescape(m.group(2))
        if SAFE_URL.match(url):
            links.append(f'<a href="{esc(url)}">{label}</a>')
        else:
            links.append(label)
        return f"\x00{len(links) - 1}\x00"

    s = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\x00(\d+)\x00", lambda m: links[int(m.group(1))], s)
    return s


def plain(text) -> str:
    """Markdown output: keep the same light inline syntax, strip HTML-ish noise."""
    return re.sub(r"\s+", " ", str(text or "")).strip()


def parse_date(value):
    if isinstance(value, dt.date):
        return value
    if not value:
        return None
    try:
        return dt.date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def fmt_date(value, ref: dt.date | None = None) -> str:
    d = parse_date(value)
    if not d:
        return str(value or "")
    ref = ref or TODAY
    label = f"{d.strftime('%b')} {d.day}"
    return label if d.year == ref.year else f"{label}, {d.year}"


def slug(text: str) -> str:
    # Keep letters and digits in any script, so a Chinese or Arabic title still names its file;
    # everything else (including characters Windows forbids in file names) becomes a hyphen.
    s = re.sub(r"[\W_]+", "-", unicodedata.normalize("NFKC", str(text)).casefold()).strip("-")
    return (s or "page")[:60].rstrip("-")


def is_number(v) -> bool:
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return True
    return bool(re.fullmatch(r"[-+]?[$€£]?\d[\d,]*(\.\d+)?%?", str(v).strip())) if v not in (None, "") else False


def as_list(value) -> list:
    """Accept what models actually send: a list, a single string (split on lines or bullets), a dict, or nothing."""
    if value is None or value == "":
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        return [value]
    lines = [re.sub(r"^\s*(?:[-*•]|\d+[.)])\s+", "", ln).strip() for ln in str(value).splitlines()]
    return [ln for ln in lines if ln]


def clip(text: str, n: int = 110) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= n else text[: n - 1].rsplit(" ", 1)[0] + "…"


# ---------------------------------------------------------------- validation
def need(cond, errors, msg):
    if not cond:
        errors.append(msg)


def validate_block(block, where, errors):
    if not isinstance(block, dict):
        errors.append(f"{where}: must be an object")
        return
    kind = block.get("kind")
    if kind not in BLOCKS:
        errors.append(f"{where}.kind: must be one of {', '.join(BLOCKS)} (got {kind!r})")
        return
    if kind in ("text", "callout"):
        need(isinstance(block.get("text"), str) and block["text"].strip(), errors, f"{where}.text: required text")
    elif kind == "draft":
        need(isinstance(block.get("text"), str) and block["text"].strip(), errors, f"{where}.text: required text (the draft itself)")
    elif kind == "list":
        block["items"] = as_list(block.get("items"))
        need(block["items"], errors, f"{where}.items: required list of strings")
    elif kind == "table":
        cols, rows = block.get("columns"), block.get("rows")
        need(isinstance(cols, list) and cols, errors, f"{where}.columns: required non-empty list")
        need(isinstance(rows, list), errors, f"{where}.rows: required list of rows")
        if isinstance(cols, list) and isinstance(rows, list):
            for i, r in enumerate(rows):
                if not isinstance(r, list) or len(r) != len(cols):
                    errors.append(f"{where}.rows[{i}]: needs {len(cols)} cells to match columns")
    elif kind in ("actions", "claims", "bars", "timeline", "options", "people"):
        items = block.get("items")
        need(isinstance(items, list), errors, f"{where}.items: required list")
        if isinstance(items, list):
            for i, it in enumerate(items):
                w = f"{where}.items[{i}]"
                if not isinstance(it, dict):
                    errors.append(f"{w}: must be an object")
                    continue
                if kind == "actions":
                    need(it.get("text"), errors, f"{w}.text: required")
                elif kind == "claims":
                    need(it.get("claim"), errors, f"{w}.claim: required")
                    need(it.get("basis") in BASIS, errors, f"{w}.basis: one of {', '.join(BASIS)}")
                elif kind == "bars":
                    need(it.get("label") not in (None, ""), errors, f"{w}.label: required")
                    need(isinstance(it.get("value"), (int, float)) and not isinstance(it.get("value"), bool),
                         errors, f"{w}.value: required number")
                elif kind == "timeline":
                    need(parse_date(it.get("date")), errors, f"{w}.date: required ISO date (YYYY-MM-DD)")
                    need(it.get("label"), errors, f"{w}.label: required")
                elif kind == "options":
                    need(it.get("name"), errors, f"{w}.name: required")
                elif kind == "people":
                    need(it.get("name"), errors, f"{w}.name: required")
    elif kind == "calendar":
        items = block.get("items")
        need(isinstance(items, list), errors, f"{where}.items: required list of {{date, label, kind, start, end}}")
        for i, it in enumerate(items if isinstance(items, list) else []):
            w = f"{where}.items[{i}]"
            if not isinstance(it, dict):
                errors.append(f"{w}: must be an object")
                continue
            need(parse_date(it.get("date")), errors, f"{w}.date: required ISO date (YYYY-MM-DD)")
            need(it.get("label") or it.get("title"), errors, f"{w}.label: required")
            need(it.get("kind", "other") in CAL_KINDS, errors, f"{w}.kind: one of {', '.join(CAL_KINDS)}")
            need(cal_lane(it.get("lane"), it.get("optional")) is not None, errors, f"{w}.lane: one of to_you, team, copied")
        need(cal_collapsed(block.get("collapsed")) is not None, errors, f'{where}.collapsed: "day" or "week"')
        need(str(block.get("week_starts_on") or block.get("weekStartsOn") or "sunday").lower() in ("sunday", "monday"), errors, f'{where}.week_starts_on: "sunday" or "monday"')
        need(str(block.get("clock") or "12h").lower() in ("12h", "24h"), errors, f'{where}.clock: "12h" or "24h"')
        for key in ("view",):
            if block.get(key) is not None:
                need(cal_view(block[key]), errors, f"{where}.view: one of {', '.join(CAL_VIEWS)}")
        for v in block.get("views") or []:
            need(cal_view(v), errors, f"{where}.views: each one of {', '.join(CAL_VIEWS)}")
    elif kind == "unknown":
        need(block.get("question"), errors, f"{where}.question: required (what is not known)")
    elif kind == "jar":
        items = block.get("items")
        need(isinstance(items, list) and items, errors, f"{where}.items: required list of {{label, minutes, core}}")
        for i, it in enumerate(items if isinstance(items, list) else []):
            w = f"{where}.items[{i}]"
            if not isinstance(it, dict):
                errors.append(f"{w}: must be an object")
                continue
            need(it.get("label"), errors, f"{w}.label: required")
            need(isinstance(it.get("minutes"), (int, float)) and not isinstance(it.get("minutes"), bool) and it["minutes"] >= 0,
                 errors, f"{w}.minutes: required number, 0 or more")
            known = {str(g.get("id")) for g in block.get("goals") or [] if isinstance(g, dict)}
            for gid in goal_ids(it.get("goal")):
                need(not known or gid in known, errors, f"{w}.goal: {gid} is not one of the person's goals ({', '.join(sorted(known))}); tag only goals they gave")
        ns = block.get("not_seen", 0)
        need(isinstance(ns, (int, float)) and not isinstance(ns, bool) and ns >= 0, errors, f"{where}.not_seen: minutes, 0 or more")


def validate(spec: dict) -> None:
    errors: list[str] = []
    if not isinstance(spec, dict):
        raise SpecError(["spec: must be a JSON object"])
    need(isinstance(spec.get("title"), str) and spec["title"].strip(), errors, "title: required")
    t = spec.get("type", "generic")
    need(t in TYPES, errors, f"type: must be one of {', '.join(TYPES)} (got {t!r})")
    if spec.get("date") and not parse_date(spec["date"]):
        errors.append("date: must be an ISO date like 2026-10-05")
    if "sections" in spec:
        if not isinstance(spec["sections"], list):
            errors.append("sections: must be a list")
        else:
            for i, sec in enumerate(spec["sections"]):
                w = f"sections[{i}]"
                if not isinstance(sec, dict):
                    errors.append(f"{w}: must be an object")
                    continue
                need(sec.get("heading"), errors, f"{w}.heading: required")
                blocks = sec.get("blocks", [])
                if not isinstance(blocks, list):
                    errors.append(f"{w}.blocks: must be a list")
                    continue
                for j, b in enumerate(blocks):
                    validate_block(b, f"{w}.blocks[{j}]", errors)
    if spec.get("lang") is not None and not (isinstance(spec["lang"], str) and re.fullmatch(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*", spec["lang"])):
        errors.append("lang: must be a language tag like en, fr, zh-Hans or ar")
    if spec.get("dir") not in (None, "ltr", "rtl", "auto"):
        errors.append("dir: must be ltr, rtl or auto")
    bc = spec.get("breadcrumbs")
    if bc is not None and not isinstance(bc, dict):
        errors.append("breadcrumbs: must be an object")
    if errors:
        raise SpecError(errors)


# ---------------------------------------------------------------- type adapters → generic sections
def action_state(item, ref):
    if item.get("done") or item.get("status") == "done":
        return "done"
    due = parse_date(item.get("due"))
    if item.get("status") in ("blocked", "waiting"):
        return item["status"]
    if due and due < ref:
        return "overdue"
    if due and due == ref:
        return "due_today"
    return "open"


def adapt_actions(items, ref, heading_prefix=""):
    groups = {"overdue": [], "due_today": [], "blocked": [], "open": [], "waiting": [], "done": []}
    for it in items:
        st = action_state(it, ref)
        groups.setdefault(st, []).append(dict(it, _state=st))
    for g in groups.values():
        g.sort(key=lambda x: (x.get("priority") if isinstance(x.get("priority"), (int, float)) else 1e9,
                              parse_date(x.get("due")) or dt.date.max, str(x.get("text"))))
    spec_sections = []
    top = min((it.get("priority") for g in groups.values() for it in g if isinstance(it.get("priority"), (int, float))), default=None)
    names = [("overdue", "Overdue", True), ("due_today", "Due today", True), ("blocked", "Blocked", True),
             ("open", "Coming up", False), ("waiting", "Waiting on others", False), ("done", "Done", False)]
    for key, label, needs in names:
        if groups.get(key):
            spec_sections.append({"heading": f"{heading_prefix}{label}", "needs_reader": needs,
                                  "blocks": [{"kind": "actions", "items": groups[key]}],
                                  "_rank": 0 if top is not None and any(it.get("priority") == top for it in groups[key]) else 1})
    spec_sections.sort(key=lambda x: x.pop("_rank"))
    return spec_sections, groups


def auto_actions_lead(groups):
    od, td = len(groups.get("overdue", [])), len(groups.get("due_today", []))
    ranked = [it for g in groups.values() for it in g if isinstance(it.get("priority"), (int, float)) and it.get("_state") != "done"]
    first = min(ranked, key=lambda x: x["priority"]) if ranked else \
        (groups.get("overdue") or groups.get("due_today") or groups.get("blocked") or groups.get("open") or [None])[0]
    if not first:
        return "Nothing open. Nothing needs you."
    bl = len(groups.get("blocked", []))
    parts = [f"{n} {label}" for n, label in ((bl, "blocked"), (od, "overdue"), (td, "due today")) if n]
    head = (", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]) + "." if parts else "Nothing blocked, overdue or due today."
    owner = str(first.get("owner") or "")
    tail = f" ({owner})" if owner and owner.lower() not in ("you", "me") and len(owner) <= 24 and "(" not in owner else ""
    return f"{head} First: {str(first.get('text')).rstrip('.')}{tail}"


DUE_CALENDAR_MIN = 3


def add_due_calendar(sections: list, ref) -> None:
    """Every page with 3 or more open dated rows across 2 or more days, and no calendar of its own,
    gets them on a folded "On the calendar" section (page-spec.md, Calendars). Same rule as Marginalia."""
    rows, has_cal = [], False
    for sec in sections:
        for b in sec.get("blocks") or []:
            if not isinstance(b, dict):
                continue
            if b.get("kind") == "calendar":
                has_cal = True
            elif b.get("kind") == "actions":
                rows += [it for it in b.get("items") or [] if isinstance(it, dict) and parse_date(it.get("due"))]
    live = [it for it in rows if not it.get("done") and it.get("status") != "done"]
    if has_cal or len(live) < DUE_CALENDAR_MIN or len({str(it["due"])[:10] for it in live}) < 2:
        return
    items = [{"date": str(it["due"])[:10], "label": str(it.get("text", "")) + (f" ({it['owner']})" if it.get("owner") and str(it["owner"]).lower() not in ("you", "me") else ""),
              "kind": "due", "done": bool(it.get("done") or it.get("status") == "done")} for it in rows]
    sections.append({"heading": "On the calendar", "blocks": [{"kind": "calendar", "items": items}]})


def adapt(spec: dict) -> dict:
    """Return a copy of the spec with type-specific data turned into sections."""
    s = dict(spec)
    t = s.get("type", "generic")
    ref = parse_date(s.get("date")) or TODAY
    custom = list(s.get("sections") or [])
    sections: list = []
    data = dict(s.get("data") or {})
    for key in ("items", "context", "uncertainties", "evidence_refs", "changes", "yesterday", "today_plan", "blockers", "fyi",
                "say_first", "missing", "policy_refs", "watch", "decisions_pending", "asks", "escalations", "status", "due_outs",
                "calendar", "options", "risks", "next_steps", "open_items", "contacts", "claims", "gaps", "alternatives_considered"):
        if key in data:
            data[key] = as_list(data[key])
    daily_page = {"morning-rollup": "good-morning", "end-of-day-rollup": "end-of-day", "due-outs": "due-outs"}.get(t)
    if daily_page and isinstance((spec.get("data") or {}).get("items"), list):
        return daily_spec(s, daily_page, dict(spec.get("data") or {}), ref, custom)
    if t in kw_types.STATUS_ALIASES:
        s.setdefault("kicker", kw_types.STATUS_ALIASES[t])
        t = "status"
    if t in kw_types.ADAPTERS:
        secs, lead, extra = kw_types.adapt(t, dict(spec.get("data") or {}), sys.modules[__name__], ref)
        sections = secs
        s.setdefault("lead", lead)
        for k, v in extra.items():
            if k == "title":
                s["title"] = s.get("title") or v
            else:
                s.setdefault(k, v)
    elif t == "calendar":
        items = cal_items(data.get("items") or data.get("events") or data.get("calendar") or [])
        clash = cal_clashes(items)
        hot = [i for i in sorted(items, key=lambda i: (i["date"], clock(i.get("start")) or -1)) if cal_hot(i, ref) or i in clash]
        block = {"kind": "calendar", "items": items}
        for key in ("view", "views", "start", "collapsed", "week_starts_on", "clock"):
            if data.get(key):
                block[key] = data[key]
        tz = data.get("time_zone") or data.get("timezone")
        sec = {"heading": "Calendar", "overview": True, "needs_reader": bool(hot), "blocks": [block]}
        if tz:
            sec["blocks"].insert(0, {"kind": "text", "text": f"All times {tz}."})
        sections = [sec] + sections
        dates = sorted({i["date"] for i in items})
        span = "" if not dates else f" on {fmt_date(dates[0], ref)}" if len(dates) == 1 else f" from {fmt_date(dates[0], ref)} to {fmt_date(dates[-1], ref)}"
        if hot:
            first = hot[0]
            why = "double-booked" if first in clash else "needs you" if first.get("flag") else "overdue" if parse_date(first["date"]) < ref else "due today"
            s.setdefault("lead", f"{len(hot)} item{'s' if len(hot) != 1 else ''} need{'s' if len(hot) == 1 else ''} you. First: {first['label']} ({why}, {fmt_date(first['date'], ref)}{(' ' + first['start']) if first.get('start') else ''}).")
        else:
            s.setdefault("lead", f"{len(items)} item{'s' if len(items) != 1 else ''}{span}. Nothing is overdue or double-booked." if items else "Nothing on the calendar for this period.")
        s.setdefault("title", "Calendar" + span)
    elif t == "actions":
        items = data.get("items", s.get("items", []))
        secs, groups = adapt_actions(items, ref)
        sections = secs + sections
        s.setdefault("lead", auto_actions_lead(groups))
        if len(items) >= 8 and not s.get("key_numbers"):
            s["key_numbers"] = [
                {"value": len(groups.get("overdue", [])), "label": "overdue", "flag": bool(groups.get("overdue"))},
                {"value": len(groups.get("due_today", [])), "label": "due today", "flag": bool(groups.get("due_today"))},
                {"value": len(groups.get("open", [])) + len(groups.get("waiting", [])), "label": "open"},
                {"value": len(groups.get("done", [])), "label": "done"},
            ]
    elif t == "decision-record":
        state = data.get("state", "needed")
        decided = state == "decided"
        body = []
        if decided:
            body.append({"kind": "text", "text": f"**Decided:** {data.get('decision', '')}"})
            if data.get("decided_by"):
                body.append({"kind": "text", "text": f"Decided by {data['decided_by']}" + (f" on {fmt_date(data.get('decided_on'), ref)}" if data.get("decided_on") else "") + "."})
        else:
            owner = (data.get("authority") or {}).get("decision_owner") or data.get("decision_owner") or "the decision owner"
            body.append({"kind": "callout", "tone": "flag", "text": f"Decision needed from {owner}: {data.get('question', '')}"})
            if data.get("proposal"):
                body.append({"kind": "text", "text": f"**Proposal (not a decision):** {data['proposal']}"})
        if data.get("reasoning_summary"):
            body.append({"kind": "text", "text": data["reasoning_summary"]})
        sections.insert(0, {"heading": "Decision" if decided else "Decision needed", "needs_reader": not decided, "blocks": body})
        alts = data.get("alternatives_considered") or []
        if alts:
            sections.append({"heading": "Options considered", "blocks": [{"kind": "options", "items": [
                {"name": a.get("option") or a.get("name"), "summary": a.get("summary", ""),
                 "cons": [a["why_not"]] if a.get("why_not") else a.get("cons", []), "pros": a.get("pros", []),
                 "recommended": a.get("recommended", False)} for a in alts]}]})
        if data.get("uncertainties"):
            sections.append({"heading": "What is uncertain", "blocks": [{"kind": "list", "items": data["uncertainties"]}]})
        if data.get("evidence_refs"):
            sections.append({"heading": "Evidence", "blocks": [{"kind": "list", "items": data["evidence_refs"]}]})
        if data.get("revisit_trigger"):
            sections.append({"heading": "Revisit when", "blocks": [{"kind": "text", "text": data["revisit_trigger"]}]})
        s.setdefault("lead", f"Decided: {data.get('decision')}" if decided else f"Decision needed: {data.get('question', s['title'])}")
    elif t == "evidence-ledger":
        claims = data.get("claims", [])
        check = [c for c in claims if BASIS.get(c.get("basis"), ("", False))[1] or c.get("stance") == "contradicts"]
        rest = [c for c in claims if c not in check]
        if check:
            sections.append({"heading": "Check these first", "needs_reader": True, "blocks": [{"kind": "claims", "items": check}]})
        if rest:
            sections.append({"heading": "Supported claims", "blocks": [{"kind": "claims", "items": rest}]})
        for g in data.get("gaps", []):
            sections.append({"heading": "Not known", "needs_reader": True, "blocks": [dict(g, kind="unknown")]})
        if check:
            s.setdefault("lead", f"Check the {len(check)} marked claim{'s' if len(check) != 1 else ''} before relying on this. First: {check[0].get('claim')}")
        else:
            s.setdefault("lead", f"All {len(claims)} claims rest on sources read in this run." if claims else "No claims recorded yet.")
    elif t == "brief":
        if data.get("decision_needed"):
            dn = data["decision_needed"]
            sections.append({"heading": "Decision needed", "needs_reader": True, "blocks": [{"kind": "callout", "tone": "flag",
                "text": f"{str(dn.get('ask', '')).rstrip('.')}" + (f" by {fmt_date(dn.get('by'), ref)}." if dn.get("by") else "") + (f" Owner: {dn['owner']}." if dn.get("owner") else "")}]})
        if data.get("options"):
            sections.append({"heading": "Options", "needs_reader": bool(data.get("decision_needed")), "blocks": [{"kind": "options", "items": data["options"]}]})
        if data.get("context"):
            sections.append({"heading": "What you need to know", "blocks": [{"kind": "list", "items": data["context"]}]})
        if data.get("risks"):
            sections.append({"heading": "Risks", "blocks": [{"kind": "table", "columns": ["Risk", "Likelihood", "Impact", "Mitigation"],
                "rows": [[r.get("text", ""), r.get("likelihood", ""), r.get("impact", ""), r.get("mitigation", "")] for r in data["risks"]],
                "flag_rows": [i for i, r in enumerate(data["risks"]) if r.get("flag")]}]})
        if data.get("next_steps"):
            sections.append({"heading": "Next steps", "blocks": [{"kind": "actions", "items": data["next_steps"]}]})
        s.setdefault("lead", data.get("bottom_line", ""))
    elif t == "status":
        if data.get("asks"):
            sections.append({"heading": "What I need from you", "needs_reader": True, "blocks": [{"kind": "list",
                "items": [f"**{a.get('text')}**" + (f" (by {fmt_date(a.get('by'), ref)})" if a.get("by") else "") + (f": {a['why']}" if a.get("why") else "") for a in data["asks"]]}]})
        if data.get("escalations"):
            sections.append({"heading": "Escalations", "needs_reader": True, "flag": True, "blocks": [{"kind": "table", "columns": ["Issue", "Impact", "Mitigation"],
                "rows": [[e.get("text", ""), e.get("impact", ""), e.get("mitigation", "")] for e in data["escalations"]]}]})
        if data.get("status"):
            rows = data["status"]
            sections.append({"heading": "Status", "needs_reader": any(STATUS.get(r.get("status"), ("", False))[1] for r in rows),
                             "blocks": [{"kind": "people", "items": rows}]})
        if data.get("due_outs"):
            items = sorted(data["due_outs"], key=lambda it: (["overdue", "due_today", "blocked", "open", "waiting", "done"].index(action_state(it, ref)),
                                                            parse_date(it.get("due")) or dt.date.max))
            hot = any(action_state(it, ref) in ("overdue", "due_today", "blocked") for it in items)
            sections.append({"heading": "Due outs", "needs_reader": hot, "flag": hot, "blocks": [{"kind": "actions", "items": items}]})
        cal = [{"date": it["due"], "label": it.get("text", ""), "kind": "due", "done": bool(it.get("done"))}
               for it in data.get("due_outs", []) if isinstance(it, dict) and parse_date(it.get("due"))] + list(data.get("calendar") or [])
        if data.get("calendar") or len(cal) >= 2:
            sections.append({"heading": "Calendar", "blocks": [{"kind": "calendar", "items": cal}]})
        for key, label in (("changes", "What changed"), ("yesterday", "Done yesterday"), ("today_plan", "Today"), ("done_today", "Done today"),
                           ("tomorrow", "Tomorrow, first thing first"), ("decisions", "Decisions made"), ("blockers", "Blocked by")):
            if data.get(key):
                vals = [(x.get("text", "") + (f" ({', '.join(goal_ids(x.get('goal')))})" if goal_ids(x.get("goal")) else "")) if isinstance(x, dict) else x for x in as_list(data[key])]
                sections.append({"heading": label, "needs_reader": key == "blockers", "blocks": [{"kind": "list", "items": vals}]})
        if data.get("waiting_on"):
            sections.append({"heading": "Waiting on others", "blocks": [{"kind": "list", "items": [
                (w.get("text", "") + (f" ({w['who']}" + (f", since {fmt_date(w.get('since'), ref)}" if w.get("since") else "") + ")" if w.get("who") else "")) if isinstance(w, dict) else w
                for w in as_list(data["waiting_on"])]}]})
        jj = data.get("job_jar")
        goals = [g if isinstance(g, dict) else {"id": str(g)} for g in as_list(data.get("goals")) if g]
        known = {str(g.get("id")) for g in goals}
        bad = [f"data.{where}.goal: {gid} is not one of the person's goals ({', '.join(sorted(known))}); tag only goals they gave"
               for where, x in [(f"job_jar.slices[{n}]", x) for n, x in enumerate((jj or {}).get("slices") or []) if isinstance(x, dict)]
               + [(f"done_today[{n}]", x) for n, x in enumerate(as_list(data.get("done_today"))) if isinstance(x, dict)]
               for gid in goal_ids(x.get("goal")) if known and gid not in known]
        if bad:
            raise SpecError(bad)
        done_items = [{"text": x.get("text", ""), "goals": goal_ids(x.get("goal"))} if isinstance(x, dict) else {"text": str(x), "goals": []} for x in as_list(data.get("done_today"))]
        if isinstance(jj, dict) and jj.get("slices"):
            block = {"kind": "jar", "goals": goals, "items": [{"label": x.get("task", ""), "minutes": x.get("minutes", 0), "core": bool(x.get("core")), "basis": x.get("basis", ""), "goal": goal_ids(x.get("goal"))} for x in jj["slices"]],
                     "not_seen": jj.get("not_seen_minutes", 0), "title": jj.get("title") or "Where the day went",
                     "subtitle": "Estimate from " + (", ".join(jj["sources"]) if jj.get("sources") else "email, chat, calendar and files") + (f"; {jj['window']['basis']}" if isinstance(jj.get("window"), dict) and jj["window"].get("basis") else "")}
            rows, total = jar_rows(block)
            core = sum(r["minutes"] for r in rows if r["core"])
            seen = sum(r["minutes"] for r in rows if r["core"] is not None) or 1
            lead = f"About {int(5 * round(100 * core / seen / 5))}% of the time I could see went to core tasks."
            note = " ".join(x for x in [jj.get("method", ""), f"Confidence: {jj['confidence']}." if jj.get("confidence") else "",
                                        ("Not read: " + ", ".join(as_list(jj["missing"])) + ".") if jj.get("missing") else ""] if x)
            sections.append({"heading": "Job jar", "open": True, "preview": lead,
                             "blocks": [{"kind": "text", "text": lead}, block] + ([{"kind": "text", "text": note}] if note else [])})
        slices = [{"label": x.get("task", ""), "minutes": float(x.get("minutes", 0) or 0), "goal": x.get("goal")} for x in ((jj or {}).get("slices") or []) if isinstance(x, dict)]
        if any(goal_ids(x["goal"]) for x in slices) or any(d["goals"] for d in done_items):
            time = goal_time(slices, goals)
            ids = list(dict.fromkeys([str(g.get("id")) for g in goals] + [t["id"] for t in time if t["id"] != "__none"] + [g for d in done_items for g in d["goals"]]))
            rows = [[gid, next((str(g.get("text") or "") for g in goals if str(g.get("id")) == gid), ""),
                     next((f"{hm(t['minutes'])} ({t['share']}%)" for t in time if t["id"] == gid and t["minutes"]), "–"),
                     "; ".join(d["text"] for d in done_items if gid in d["goals"]) or "–"] for gid in ids]
            none = next((t for t in time if t["id"] == "__none" and t["minutes"]), None)
            sections.append({"heading": "Toward your goals", "open": True, "blocks": [
                {"kind": "text", "text": "Time and finished items you tied to each goal today. Time spent is not progress; what got done is the evidence."},
                {"kind": "table", "columns": ["Goal", "What it is", "Time today", "Done today"], "rows": rows}]
                + ([{"kind": "text", "text": f"{hm(none['minutes'])} ({none['share']}%) of the time seen was not tied to a goal."}] if none else [])})
        if data.get("fyi"):
            sections.append({"heading": "For your information", "blocks": [{"kind": "list", "items": data["fyi"]}]})
        say = data.get("say_first") or []
        s.setdefault("lead", say[0] if say else "Nothing to escalate; status rows below.")
        if len(say) > 1:
            s.setdefault("also", say[1:3])
    elif t == "support-case":
        req = data.get("request", {})
        sections.append({"heading": "The request", "blocks": [{"kind": "text", "text": f"From {req.get('from', 'requester')}" + (f", {fmt_date(req.get('received'), ref)}" if req.get("received") else "") + (f" via {req['channel']}" if req.get("channel") else "") + "."},
                                                              {"kind": "text", "text": req.get("summary", "")}]})
        if data.get("reply"):
            sections.insert(0, {"heading": "Reply to send (draft)", "needs_reader": True, "blocks": [{"kind": "text", "text": data["reply"]}]})
        if data.get("missing"):
            sections.append({"heading": "Missing before this can be resolved", "needs_reader": True, "blocks": [{"kind": "list", "items": data["missing"]}]})
        if data.get("escalate"):
            e = data["escalate"]
            sections.append({"heading": "Escalate", "needs_reader": True, "blocks": [{"kind": "callout", "tone": "flag", "text": f"Escalate to {e.get('to', '?')}: {e.get('why', '')}"}]})
        if data.get("policy_refs"):
            sections.append({"heading": "Policies and answers used", "blocks": [{"kind": "list", "items": data["policy_refs"]}]})
        s.setdefault("lead", data.get("next_step") or "Review the draft reply, then send.")
    elif t == "handoff":
        if data.get("decisions_pending"):
            sections.append({"heading": "Decisions waiting", "needs_reader": True, "blocks": [{"kind": "list", "items": data["decisions_pending"]}]})
        if data.get("open_items"):
            secs, groups = adapt_actions(data["open_items"], ref)
            sections.extend(secs)
        if data.get("watch"):
            sections.append({"heading": "Watch for", "blocks": [{"kind": "list", "items": data["watch"]}]})
        if data.get("contacts"):
            sections.append({"heading": "Who to ask", "blocks": [{"kind": "table", "columns": ["Who", "For", "How"],
                "rows": [[c.get("name", ""), c.get("for", ""), c.get("how", "")] for c in data["contacts"]]}]})
        s.setdefault("lead", f"Handoff from {data.get('from', '?')} to {data.get('to', '?')}" + (f" for {data['period']}" if data.get("period") else "") + ".")
    sections = sections + custom
    # Inverted pyramid: what needs the reader first, otherwise keep the author's order.
    sections = sorted(sections, key=lambda x: 0 if x.get("overview") else 1 if x.get("needs_reader") else 2)
    add_due_calendar(sections, ref)
    s["sections"] = sections
    if not str(s.get("lead") or "").strip():
        s["lead"] = "Nothing needs you." if not any(x.get("needs_reader") for x in sections) else sections[0]["heading"]
    return s


# ---------------------------------------------------------------- HTML blocks
def chip(label, flag=False, cls="chip"):
    return f'<span class="{cls}{" flag" if flag else ""}">{esc(label)}</span>'


def status_chip(key):
    label, flag = STATUS.get(key, (str(key).replace("_", " ").capitalize(), False))
    return chip(label, flag)


def basis_chip(key):
    label, flag = BASIS.get(key, (str(key), False))
    return chip(label, flag, "basis")


def b_text(b, ref):
    paras = [p for p in re.split(r"\n\s*\n", b["text"]) if p.strip()]
    out = []
    for p in paras:
        lines = p.strip().split("\n")
        if all(re.match(r"^\s*[-•]\s+", ln) for ln in lines):
            out.append("<ul>" + "".join("<li>" + inline(re.sub(r'^\s*[-•]\s+', '', ln)) + "</li>" for ln in lines) + "</ul>")
        else:
            out.append(f"<p>{'<br>'.join(inline(ln) for ln in lines)}</p>")
    return "".join(out)


def b_list(b, ref):
    items = as_list(b.get("items"))
    if not items:
        return '<p class="muted">None.</p>'
    tag = "ol" if b.get("ordered") else "ul"
    return f"<{tag}>" + "".join(f"<li>{inline(i if not isinstance(i, dict) else i.get('text', ''))}</li>" for i in items) + f"</{tag}>"


def b_table(b, ref):
    cols, rows = b["columns"], b["rows"]
    flags = set(b.get("flag_rows") or [])
    numeric = [all(is_number(r[i]) or r[i] in ("", None) for r in rows) and any(is_number(r[i]) for r in rows) for i in range(len(cols))] if rows else [False] * len(cols)
    head = "".join(f'<th class="{"num" if numeric[i] else ""}">{inline(c)}</th>' for i, c in enumerate(cols))

    def tr(i, r):
        return f'<tr class="{"flagrow" if i in flags else ""}">' + "".join(
            f'<td class="{"num" if numeric[j] else ""}">{inline(c)}</td>' for j, c in enumerate(r)) + "</tr>"
    limit = int(b.get("max_rows", 25))
    body = "".join(tr(i, r) for i, r in enumerate(rows[:limit]))
    more = ""
    if len(rows) > limit:
        more = (f'<details class="more"><summary>Show all {len(rows)} rows</summary><table><tbody>'
                + "".join(tr(i, r) for i, r in enumerate(rows[limit:], start=limit)) + "</tbody></table></details>")
    cap = f'<p class="fig-sub">{inline(b["caption"])}</p>' if b.get("caption") else ""
    return f'{cap}<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>{more}'


# Set per page by render_html: whether rows get Done / Move date / Hand off / Add to my list.
_PAGE = {"interactive": True}


def item_key(it) -> str:
    """Stable per row: the obligation record id when there is one, else a digest of the row's text."""
    if it.get("record_id"):
        return str(it["record_id"])
    import hashlib
    return "t-" + hashlib.sha256(f"{it.get('text')}\0{it.get('owner', '')}".encode("utf-8")).hexdigest()[:12]


def b_actions(b, ref):
    rows = []
    for it in b["items"]:
        st = it.get("_state") or action_state(it, ref)
        due = parse_date(it.get("due"))
        due_s = fmt_date(due, ref) if due else ""
        src = f'<span class="src">{inline(it["source"])}</span>' if it.get("source") else (
            '<span class="src nosrc">Source not recorded. Check before acting.</span>' if _PAGE["interactive"] else "")
        data = ""
        if _PAGE["interactive"]:
            payload = {"k": item_key(it), "t": str(it["text"]), "o": str(it.get("owner") or ""), "d": due.isoformat() if due else "",
                       "c": str(it.get("counterparty") or ""), "x": st == "done"}
            if it.get("record_id"):
                payload.update(r=str(it["record_id"]), s=str(it.get("seen_updated_at") or it.get("updated_at") or ""))
            data = f' data-kw="{esc(json.dumps(payload, ensure_ascii=False))}"'
        rows.append(
            f'<li class="act {"is-flag" if STATUS.get(st, ("", False))[1] else ""} {"is-done" if st == "done" else ""}"{data}>'
            f'<span class="act-text">{inline(it["text"])}{src}</span>'
            f'<span class="act-meta">{esc(it.get("owner", ""))}</span>'
            f'<span class="act-meta num">{esc(due_s)}</span>'
            f'<span class="act-meta">{status_chip(st)}</span><span class="act-ctl"></span></li>')
    return '<ul class="actions">' + "".join(rows) + "</ul>"


LANE_LABEL = {"to_you": "To you", "team": "Your team", "copied": "Copied"}
WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def due_words(due, ref):
    """Due in words near today (same as Marginalia's dueWords)."""
    d = parse_date(due)
    if not d:
        return ""
    n = (d - ref).days
    if n < 0:
        return f"Overdue {-n} day{'' if n == -1 else 's'}"
    if n == 0:
        return "Due today"
    if n == 1:
        return "Tomorrow"
    return WEEKDAY[d.weekday()] if n < 7 else fmt_date(d, ref)


def history_hint(history, ref):
    """Only when something happened: moved, handed off, asked twice (same as Marginalia's historyHint)."""
    ev = history or []
    moved = [e for e in ev if re.match(r"moved\b", e.get("what", ""), re.I)]
    asked = sum(1 for e in ev if re.match(r"asked\b", e.get("what", ""), re.I))
    handed = next((e for e in ev if re.match(r"handed off\b", e.get("what", ""), re.I)), None)
    parts = []
    if moved:
        times = "once" if len(moved) == 1 else "twice" if len(moved) == 2 else f"{len(moved)} times"
        parts.append(f"Moved {times} (from {fmt_date(parse_date(moved[0]['at']), ref)})")
    if handed:
        parts.append(handed["what"][:1].upper() + handed["what"][1:])
    if asked >= 2:
        parts.append("Asked twice" if asked == 2 else f"Asked {asked} times")
    return " · ".join(parts)


def b_items(b, ref):
    """The shared item row: Done, title, lane and reason, source, due in words, history, goal, one main action, More."""
    rows = []
    for it in b.get("items") or []:
        due = parse_date(it.get("due"))
        late = bool(due and not it.get("done") and due <= ref)
        alert = late or "blocked" in (it.get("why_first") or "")
        data = ""
        if _PAGE["interactive"] and b.get("live") and it.get("lane") != "copied":
            payload = {"k": item_key({"text": it["title"]}), "t": str(it["title"]), "o": "", "d": due.isoformat() if due else "", "c": "", "x": bool(it.get("done"))}
            if it.get("record_id") or it.get("record"):
                payload.update(r=str(it.get("record_id") or it.get("record")), s=str(it.get("updated_at") or it.get("seen") or ""))
            data = f' data-kw="{esc(json.dumps(payload, ensure_ascii=False))}"'
        src = it.get("source")
        if isinstance(src, str):
            src = {"label": src}
        src_html = (f'<a href="{esc(src["href"])}">{esc(src["label"])}</a>' if src and safe_url(src.get("href")) else esc(src["label"]) if src else '<span class="muted">source not recorded</span>')
        why = it.get("why_first") or ""
        tags = [
            f'<span class="row-due{" alert" if late else ""}">{esc(due_words(it.get("due"), ref))}</span>' if due else "",
            f'<span>Waiting on {esc(it["waiting_on"])}</span>' if it.get("waiting_on") else "",
            f'<span class="row-why">{esc(why[:1].upper() + why[1:])}</span>' if why and not (due and re.match(r"(due today|overdue)", why, re.I)) else "",
            f'<span>{esc(it["part"][:1].upper() + it["part"][1:])}</span>' if it.get("part") else "",
            f'<span>{esc(history_hint(it.get("history"), ref))}</span>' if history_hint(it.get("history"), ref) else "",
            f'<span>Goal {esc(it["goal"])}</span>' if it.get("goal") else "",
            f'<span>{esc(it["opportunity"]["time"])} · creates {esc(it["opportunity"]["evidence"])}</span>' if it.get("opportunity") else "",
        ]
        act = it.get("action") or {}
        main = (f'<a class="row-open" href="{esc(act["href"])}">{esc(act["label"])}</a>' if act.get("href") and safe_url(act.get("href"))
                else f'<span class="row-next muted">Next: {esc(act["label"])}</span>' if act.get("label") else "")
        lane = it.get("lane") or "to_you"
        reason = f' · {esc(it["lane_reason"])}' if it.get("lane_reason") else ""
        rows.append(
            f'<li class="row{" is-flag" if alert else ""}{" is-done" if it.get("done") else ""}{" copied" if lane == "copied" else ""}" id="{esc(it["id"])}"{data}>'
            f'<div class="row-main"><p class="row-title">{CAL_BANG if alert and not it.get("done") else ""}{esc(it["title"])}</p>'
            f'<p class="row-meta"><span class="row-lane">{LANE_LABEL[lane]}</span>{reason} · {src_html}</p>'
            f'{"<p class=row-tags>" + "".join(t for t in tags if t) + "</p>" if any(tags) else ""}</div>'
            f'<div class="row-act">{main}{"<details class=more><summary>More</summary><span class=act-ctl></span></details>" if data else ""}</div></li>')
    return f'<ul class="rows{" focus" if b.get("focus") else ""}">' + "".join(rows) + "</ul>"


def daily_spec(s, page, data, ref, custom):
    """Good morning, Due outs and End of day on the shared grammar (daily_plan.py decides; same as Marginalia)."""
    import daily_plan
    today = ref.isoformat()
    d = {**data, "page": page, "today": data.get("today") or today}
    plan = daily_plan.plan_daily(d)
    name = {"good-morning": "Good morning", "due-outs": "Due outs", "end-of-day": "End of day"}[page]
    sections = []
    cal = cal_items(data.get("calendar") or []) + [
        {"date": i["due"][:10], "label": i["title"], "kind": "due", **({"lane": i["lane"]} if i["lane"] != "to_you" else {})}
        for i in plan["focus"] + plan["working"] if i.get("due") and not i.get("done") and (page == "due-outs" or i["due"][:10] > today)]
    if cal or page != "due-outs":
        start = (ref + dt.timedelta(days=1)).isoformat() if page == "end-of-day" else today
        views = {"good-morning": ["day", "workweek", "month"], "due-outs": ["fortnight", "month"], "end-of-day": ["day", "workweek"]}[page]
        sections.append({"heading": "Calendar", "open": True, "blocks": [{"kind": "calendar", "items": cal, "start": start, "views": views,
                         "collapsed": "week" if page == "due-outs" else "day"}]})
    if page == "end-of-day" and plan["done_today"]:
        sections.append({"heading": "Done today", "open": True, "blocks": [{"kind": "items", "items": plan["done_today"]}]})
    jj = data.get("job_jar")
    if page == "end-of-day" and isinstance(jj, dict) and jj.get("slices"):
        # The job jar, as the status page draws it: the person's own day only, an estimate.
        jar = {"kind": "jar", "goals": data.get("goals") or [], "not_seen": jj.get("not_seen_minutes", 0), "title": "Where the day went",
               "subtitle": "Estimate from " + (", ".join(jj["sources"]) if jj.get("sources") else "email, chat, calendar and files"),
               "items": [{"label": x.get("task", ""), "minutes": x.get("minutes", 0), "core": bool(x.get("core")), "basis": x.get("basis", ""), "goal": goal_ids(x.get("goal"))} for x in jj["slices"]]}
        sections.append({"heading": "Job jar", "open": True, "blocks": [jar]})
    if plan["focus"]:
        sections.append({"heading": "Needs you today" if page == "good-morning" else "First", "needs_reader": True, "blocks": [{"kind": "items", "items": plan["focus"], "focus": True, "live": True}]})
    status = [r for r in as_list(data.get("status")) if isinstance(r, dict)]
    if page == "good-morning" and status:
        # Manager altitude: workstreams; open when one needs a decision or help.
        off = [r for r in status if STATUS.get(r.get("status"), ("", False))[1]]
        sections.append({"heading": "Your team", "needs_reader": bool(off), "open": bool(off), "preview": f"{len(off)} need a decision or help" if off else f"all {len(status)} on track",
                         "blocks": [{"kind": "people", "items": status}]})
    for q in plan["questions"]:
        opts = " · ".join(o["label"] for o in q.get("options") or [])
        sections.append({"heading": "Question", "open": True, "blocks": [{"kind": "callout", "text": q["text"] + (f" Answer in chat: {opts}, or skip it." if opts else " Optional; skip if nothing comes to mind.")}]})
    if plan["working"]:
        sections.append({"heading": {"due-outs": "Your due outs", "end-of-day": "Still open"}.get(page, "Also on your list"), "open": True, "blocks": [{"kind": "items", "items": plan["working"], "live": True}]})
    if plan.get("opportunity"):
        sections.append({"heading": "Opportunity", "open": True, "blocks": [{"kind": "items", "items": [plan["opportunity"]]}]})
    labels = {"copied": "Copied or lists", "team": "Your team", "waiting": "Waiting on others", "done": "Done"}
    for f in plan["folds"]:
        sections.append({"heading": labels[f["key"]], "open": False, "preview": f"{f['count']} · {f['reason']}", "blocks": [{"kind": "items", "items": f["items"], "live": f["key"] != "copied"}]})
    out = dict(s)
    out["type"] = "generic"
    out["kicker"] = name
    out.setdefault("title", f"{name} · {ref.strftime('%a')}, {ref.strftime('%b')} {ref.day}")
    out["lead"] = plan["lead"]
    out["sections"] = sections + custom
    out["data"] = {}
    return out


def b_draft(b, ref):
    """Text the person sends themselves: shown in full, with Copy (and Open in email when there is an address)."""
    to = str(b.get("to") or "")
    meta = " · ".join(x for x in [esc(b.get("label") or "Draft"), f"To: {esc(to)}" if to else "", f"Subject: {esc(b['subject'])}" if b.get("subject") else ""] if x)
    mail = to if re.fullmatch(r"[^@\s<>\"']+@[^@\s<>\"']+", to) else ""
    return (f'<div class="draft" data-kw-draft{" data-mail" if (mail or b.get("mail")) else ""} data-to="{esc(mail)}" data-subject="{esc(b.get("subject") or "")}">'
            f'<p class="k">{meta}</p><pre class="draft-text">{esc(b["text"])}</pre>'
            '<p class="muted draft-note">Not sent. You send it.</p><span class="draft-ctl"></span></div>')


def b_claims(b, ref):
    out = []
    for c in b["items"]:
        quote = f'<blockquote>{inline(c["quote"])}</blockquote>' if c.get("quote") else ""
        src = f'<div class="src">Source: {inline(c["source"])}</div>' if c.get("source") else ""
        conf = f' {chip("Confidence: " + str(c["confidence"]))}' if c.get("confidence") else ""
        stance = f' {chip("Contradicts", True)}' if c.get("stance") == "contradicts" else ""
        note = f'<div class="muted">{inline(c["note"])}</div>' if c.get("note") else ""
        out.append(f'<li class="claim"><div>{inline(c["claim"])}</div><div class="claim-meta">{basis_chip(c.get("basis"))}{conf}{stance}</div>{quote}{src}{note}</li>')
    return '<ul class="claims">' + "".join(out) + "</ul>"


def b_bars(b, ref):
    items = b["items"]
    vmax = max([abs(i["value"]) for i in items] + [0]) or 1
    unit = b.get("unit", "")
    label_w, bar_w, row_h = 200, 380, 30
    h = row_h * len(items) + 8
    rows = []
    for k, it in enumerate(items):
        y = k * row_h + 4
        w = max(1.0, bar_w * abs(it["value"]) / vmax)
        cls = "bar flag" if it.get("flag") else "bar"
        val = f'{it["value"]:,}'.rstrip("0").rstrip(".") if isinstance(it["value"], float) else f'{it["value"]:,}'
        rows.append(
            f'<text class="blabel" x="{label_w - 10}" y="{y + 19}" text-anchor="end">{esc(it["label"])}</text>'
            f'<rect class="{cls}" x="{label_w}" y="{y + 4}" width="{w:.1f}" height="{row_h - 10}" style="--d:{k * 40}ms"><title>{esc(it["label"])}: {esc(val)}{esc(unit)}</title></rect>'
            f'<text class="bval" x="{label_w + w + 6:.1f}" y="{y + 19}">{esc(val)}{esc(unit)}</text>')
    svg = (f'<svg class="chart" viewBox="0 0 {label_w + bar_w + 90} {h}" role="img" aria-label="{esc(b.get("title", "Bar chart"))}">'
           + "".join(rows) + "</svg>")
    table = ("<details class=\"more\"><summary>Numbers as a table</summary><table><thead><tr><th>Item</th><th class=\"num\">Value</th></tr></thead><tbody>"
             + "".join(f'<tr><td>{esc(i["label"])}</td><td class="num">{esc(i["value"])}{esc(unit)}</td></tr>' for i in items)
             + "</tbody></table></details>")
    return figure(b, svg + table)


def hm(minutes) -> str:
    m = int(round(minutes))
    return f"{m // 60}h {m % 60:02d}m" if m >= 60 else f"{m}m"


def goal_ids(value) -> list:
    """Goal ids from "G1", ["G1", "G2"] or nothing."""
    vals = value if isinstance(value, list) else [value] if value not in (None, "") else []
    return [str(v).strip() for v in vals if str(v).strip()]


def goal_time(items, goals=None) -> list:
    """Time tagged to each goal as a share of the time seen (same rule as Marginalia's jobJar.ts goalTime).
    A slice tagged to two goals counts toward both; untagged time is 'No goal'."""
    goals = goals or []
    seen = sum(float(i["minutes"]) for i in items) or 1
    ids = list(dict.fromkeys([str(g.get("id")) for g in goals if isinstance(g, dict)] + [g for i in items for g in goal_ids(i.get("goal"))]))
    out = []
    for gid in ids:
        mine = [i for i in items if gid in goal_ids(i.get("goal"))]
        m = sum(float(i["minutes"]) for i in mine)
        text = next((str(g.get("text") or "") for g in goals if isinstance(g, dict) and str(g.get("id")) == gid), "")
        out.append({"id": gid, "text": text, "minutes": m, "share": int(5 * round(100 * m / seen / 5)), "tasks": [i["label"] for i in mine]})
    none = [i for i in items if not goal_ids(i.get("goal"))]
    if none and ids:
        m = sum(float(i["minutes"]) for i in none)
        out.append({"id": "__none", "text": "Not tied to a goal", "minutes": m, "share": int(5 * round(100 * m / seen / 5)), "tasks": [i["label"] for i in none]})
    return out


def jar_rows(b):
    """Slices bottom-up (core first, then the rest, then not seen), each with minutes and a 5%-rounded share."""
    items = sorted(b["items"], key=lambda i: 0 if i.get("core") else 1)
    rows = [{"label": i["label"], "minutes": float(i["minutes"]), "core": bool(i.get("core")), "basis": i.get("basis", ""), "goals": goal_ids(i.get("goal"))} for i in items]
    if b.get("not_seen"):
        rows.append({"label": "Not seen in email, chat, calendar or files", "minutes": float(b["not_seen"]), "core": None, "basis": "", "goals": []})
    total = sum(r["minutes"] for r in rows) or 1
    for r in rows:
        r["share"] = int(5 * round(100 * r["minutes"] / total / 5))
    return rows, total


def b_jar(b, ref):
    """The job jar: the day as layers in a jar, bottom-up. Core tasks in ink, other work in grey, not seen as an empty dashed top."""
    rows, total = jar_rows(b)
    x0, top, w, h = 40, 46, 170, 300
    bottom = top + h
    core_i = other_i = 0
    layers, labels, y = [], [], bottom
    for n, r in enumerate(rows):
        lh = h * r["minutes"] / total
        y -= lh
        if n == 0:
            lh += 10  # fill the jar's rounded base
        if r["core"] is None:
            layers.append(f'<rect class="jobjar-empty" x="{x0}" y="{y:.1f}" width="{w}" height="{lh:.1f}"><title>{esc(r["label"])}: {hm(r["minutes"])}</title></rect>')
        else:
            if r["core"]:
                op, core_i = max(0.35, 0.9 - 0.15 * core_i), core_i + 1
                cls = "jobjar-core"
            else:
                op, other_i = max(0.3, 0.75 - 0.15 * other_i), other_i + 1
                cls = "jobjar-other"
            layers.append(f'<rect class="{cls}" x="{x0}" y="{y:.1f}" width="{w}" height="{lh:.1f}" style="fill-opacity:{op:.2f}"><title>{esc(r["label"])}: {hm(r["minutes"])}, {r["share"]}%</title></rect>')
        labels.append([y + (lh - (10 if n == 0 else 0)) / 2, r])
    # Direct labels beside the jar, nudged apart so none overlap.
    gap = 32  # two-line labels
    for k in range(1, len(labels)):
        labels[k][0] = min(labels[k][0], labels[k - 1][0] - gap)
    shift = max(0.0, (top + 10) - labels[-1][0]) if labels else 0
    for lab in labels:
        lab[0] += shift
    text = []
    for ly, r in labels:
        tag = "core" if r["core"] else ("" if r["core"] is None else "other")
        text.append(f'<line class="jobjar-lead" x1="{x0 + w + 4}" y1="{ly:.1f}" x2="{x0 + w + 22}" y2="{ly:.1f}"/>'
                    f'<text class="jobjar-label{" core" if r["core"] else ""}" x="{x0 + w + 28}" y="{ly + 4:.1f}">{esc(r["label"])}</text>'
                    f'<text class="jobjar-val" x="{x0 + w + 28}" y="{ly + 18:.1f}">{r["share"]}% · {hm(r["minutes"])}{" · " + tag if tag else ""}</text>')
    jar = (f'<path class="jobjar-glass" d="M{x0 - 6} {top - 20} h{w + 12} M{x0 + 14} {top - 20} v14 q0 6 -14 10 '
           f'v{h - 4} q0 10 10 10 h{w - 20} q10 0 10 -10 v-{h - 4} q-14 -4 -14 -10 v-14"/>'
           f'<rect class="jobjar-lid" x="{x0 + 8}" y="{top - 34}" width="{w - 16}" height="12" rx="3"/>')
    clip_id = f"jarclip{abs(hash(str(b.get('title', '')) + str(total))) % 100000}"
    svg = (f'<svg class="chart jobjar" viewBox="0 0 560 {bottom + 24}" role="img" aria-label="{esc(b.get("title", "Job jar"))}">'
           f'<defs><clipPath id="{clip_id}"><path d="M{x0} {top} v{h} q0 10 10 10 h{w - 20} q10 0 10 -10 v-{h}z"/></clipPath></defs>'
           f'<g clip-path="url(#{clip_id})">' + "".join(layers) + "</g>" + jar + "".join(text) + "</svg>")
    tagged = any(r["goals"] for r in rows)
    gname = {str(g.get("id")): f'{g.get("id")} · {g["text"]}' if g.get("text") else str(g.get("id")) for g in b.get("goals") or [] if isinstance(g, dict)}
    table = ("<details class=\"more\"><summary>Numbers as a table</summary><table><thead><tr><th>Task</th><th>Kind</th><th class=\"num\">Time</th><th class=\"num\">Share</th>"
             + ("<th>Goal</th>" if tagged else "") + "<th>Basis</th></tr></thead><tbody>"
             + "".join(f'<tr><td>{esc(r["label"])}</td><td>{"core" if r["core"] else ("not seen" if r["core"] is None else "other")}</td>'
                       f'<td class="num">{hm(r["minutes"])}</td><td class="num">{r["share"]}%</td>'
                       + (f'<td>{esc("; ".join(gname.get(g, g) for g in r["goals"]) or ("" if r["core"] is None else "No goal"))}</td>' if tagged else "")
                       + f'<td>{esc(r["basis"])}</td></tr>' for r in rows)
             + "</tbody></table></details>")
    # With scripts, the shared interactive jar (assets/job-jar.js) replaces this drawing; without, this stays.
    _PAGE["jar"] = True
    payload = {"title": b.get("title") or "Where the day went", "notSeen": float(b.get("not_seen") or 0), "goals": [g for g in b.get("goals") or [] if isinstance(g, dict)],
               "slices": [{"label": i["label"], "minutes": float(i["minutes"]), "core": bool(i.get("core")), "basis": i.get("basis", ""), "goal": goal_ids(i.get("goal"))} for i in b["items"]]}
    return figure(b, f'<div class="kw-jar" data-jar-spec="{esc(json.dumps(payload, ensure_ascii=False))}">{svg + table}</div>')


def figure(b, inner):
    tag = f'<p class="fig-tag">{esc(b["tag"])}</p>' if b.get("tag") else ""
    title = f'<p class="fig-title">{inline(b["title"])}</p>' if b.get("title") else ""
    sub = f'<p class="fig-sub">{inline(b["subtitle"])}</p>' if b.get("subtitle") else ""
    src = f'<p class="fig-src">Source: {inline(b["source"])}</p>' if b.get("source") else ""
    return f'<figure>{tag}{title}{sub}{inner}{src}</figure>'


_TL = [0]


def b_timeline(b, ref):
    # Interactive: each dot is a focusable button that jumps to and highlights
    # its row in the list; hovering or focusing a row highlights its dot.
    _TL[0] += 1
    tl = _TL[0]
    items = sorted(b["items"], key=lambda i: parse_date(i["date"]))
    dates = [parse_date(i["date"]) for i in items]
    lo, hi = min(dates + [ref]), max(dates + [ref])
    span = max((hi - lo).days, 1)
    W, pad = 760, 20
    x = lambda d: pad + (W - 2 * pad) * (d - lo).days / span
    dots = []
    for it, d in zip(items, dates):
        flag = it.get("flag") or (d < ref and not it.get("done") and it.get("kind") not in ("meeting", "away", "email"))
        n = len(dots)
        dots.append(f'<circle class="tdot{" flag" if flag else ""}" cx="{x(d):.1f}" cy="28" r="6" tabindex="0" role="button" data-tl="tl{tl}-{n}" aria-label="{esc(fmt_date(d, ref))}: {esc(it["label"])}"><title>{esc(fmt_date(d, ref))}: {esc(it["label"])}</title></circle>')
    today = f'<line class="today" x1="{x(ref):.1f}" x2="{x(ref):.1f}" y1="8" y2="48"/><text class="tlabel" x="{x(ref):.1f}" y="62" text-anchor="middle">Today</text>'
    axis = f'<line class="axis" x1="{pad}" x2="{W - pad}" y1="28" y2="28"/>'
    ends = (f'<text class="tlabel" x="{pad}" y="62">{esc(fmt_date(lo, ref))}</text>'
            f'<text class="tlabel" x="{W - pad}" y="62" text-anchor="end">{esc(fmt_date(hi, ref))}</text>')
    svg = f'<svg class="chart" viewBox="0 0 {W} 70" role="img" aria-label="Timeline">{axis}{today}{"".join(dots)}{ends}</svg>'
    rows = "".join(
        f'<li id="tl{tl}-{n}" class="{"is-flag" if (it.get("flag")) else ""}"><span class="num tdate">{esc(fmt_date(d, ref))}</span>'
        f'<span>{inline(it["label"])}</span>{chip(it["kind"]) if it.get("kind") else ""}</li>' for n, (it, d) in enumerate(zip(items, dates)))
    return figure(b, svg + f'<ul class="tlist">{rows}</ul>')


def b_options(b, ref):
    out = []
    for o in b["items"]:
        rec = chip("Recommended", False, "chip rec") if o.get("recommended") else ""
        pros = "".join(f"<li>{inline(p)}</li>" for p in o.get("pros", []))
        cons = "".join(f"<li>{inline(c)}</li>" for c in o.get("cons", []))
        cols = ""
        if pros or cons:
            cols = (f'<div class="procon"><div><p class="k">For</p><ul>{pros or "<li class=muted>None noted</li>"}</ul></div>'
                    f'<div><p class="k">Against</p><ul>{cons or "<li class=muted>None noted</li>"}</ul></div></div>')
        summary = f"<p>{inline(o['summary'])}</p>" if o.get("summary") else ""
        out.append(f'<li class="option"><p class="opt-name">{inline(o["name"])} {rec}</p>{summary}{cols}</li>')
    return '<ul class="options">' + "".join(out) + "</ul>"


def b_callout(b, ref):
    return f'<div class="callout{" flag" if b.get("tone") == "flag" else ""}">{inline(b["text"])}</div>'


def b_unknown(b, ref):
    settle = f'<div>What would settle it: {inline(b["would_settle"])}</div>' if b.get("would_settle") else ""
    fetch = ""
    if "fetchable" in b:
        fetch = f'<div class="muted">{"Can be looked up next." if b["fetchable"] else "Can’t be looked up with the tools available."}</div>'
    return f'<div class="unknown"><div>{chip("Not known", True)} {inline(b["question"])}</div>{settle}{fetch}</div>'


def b_people(b, ref):
    rows = []
    for p in b["items"]:
        rows.append(f'<li class="{"is-flag" if STATUS.get(p.get("status"), ("", False))[1] else ""}"><span class="act-text"><strong>{inline(p["name"])}</strong>'
                    f'{"<span class=src>" + inline(p["note"]) + "</span>" if p.get("note") else ""}</span><span class="act-meta">{esc(p.get("owner", ""))}</span>'
                    f'<span class="act-meta">{status_chip(p.get("status", "open"))}</span></li>')
    return '<ul class="actions people">' + "".join(rows) + "</ul>"


def cal_view(value):
    """A calendar view name from "2 weeks", "work week", "fortnight", ...; None when not a view."""
    return CAL_VIEW_ALIAS.get(re.sub(r"[\s_-]+", "", str(value or "").lower()))


# "!" before what needs the reader, so colour is never the only cue (same mark as calendar.ts BANG).
CAL_BANG = '<b aria-hidden="true">!</b> '
CAL_LANE_ALIAS = {"to_you": "to_you", "you": "to_you", "team": "team", "your_team": "team",
                  "copied": "copied", "cc": "copied", "list": "copied", "optional": "copied"}


def cal_lane(value, optional=False):
    """How an item reached the person: to_you, team or copied; "" when not given; None when not understood.
    Same words as Marginalia (artifacts.ts readCalendarLane); optional: true reads as copied."""
    text = re.sub(r"[\s-]+", "_", str(value or "").strip().lower())
    if not text:
        return "copied" if optional is True else ""
    return CAL_LANE_ALIAS.get(text)


def cal_collapsed(value):
    """Start folded: "day" or "week" (true means "day"); "" for open; None when not understood."""
    if value in (None, False, ""):
        return ""
    if value is True or value == "day":
        return "day"
    return "week" if value in ("week", "workweek") else None


def cal_items(items) -> list:
    """Calendar items in the shared shape; a date may carry its time ("2026-10-06T09:30")."""
    out = []
    for it in items or []:
        date = str(it.get("date", ""))
        m = re.match(r"^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}))?", date)
        if not m:
            continue
        row = {"date": m.group(1), "label": str(it.get("label") or it.get("title") or ""), "kind": it.get("kind") if it.get("kind") in CAL_KINDS else "other"}
        start = it.get("start") or it.get("time") or m.group(2)
        for key, val in (("start", start), ("end", it.get("end")), ("note", it.get("note")), ("target", it.get("target"))):
            if val:
                row[key] = str(val)
        for key in ("done", "flag"):
            if it.get(key):
                row[key] = True
        lane = cal_lane(it.get("lane"), it.get("optional"))
        if lane:
            row["lane"] = lane
        out.append(row)
    return out


def clock(text):
    """'9:30', '09:30', '9:30 AM', '2pm' -> minutes after midnight, else None (same rule as the shared calendar)."""
    m = re.match(r"^\s*(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?\s*m?\.?\s*$", str(text or ""), re.I)
    if not m or (not m.group(2) and not m.group(3)):
        return None
    h, mins = int(m.group(1)), int(m.group(2) or 0)
    if m.group(3):
        if not 1 <= h <= 12:
            return None
        h = h % 12 + (12 if m.group(3).lower() == "p" else 0)
    return None if h > 23 or mins > 59 else h * 60 + mins


def cal_clashes(items) -> list:
    """Double-booked: a live meeting that directly overlaps another live meeting on the same day
    (the shared calendar's rule, calendar.ts placeDay). Done meetings and copied ones (optional,
    large lists) never clash, and nothing in between chains two meetings into a clash."""
    out = []
    by_day: dict = {}
    for it in items:
        start = clock(it.get("start"))
        if it.get("kind") != "meeting" or it.get("done") or it.get("lane") == "copied" or start is None:
            continue
        end = clock(it.get("end"))
        by_day.setdefault(it["date"], []).append((start, end if end is not None and end > start else min(1440, start + 30), it))
    for day in by_day.values():
        day.sort(key=lambda x: (x[0], -x[1]))
        for i, (a0, a1, a) in enumerate(day):
            if any(b0 < a1 and a0 < b1 for j, (b0, b1, _) in enumerate(day) if j != i):
                out.append(a)
    return out


def cal_hot(it, ref) -> bool:
    """Carries the accent: flagged, or due today or earlier. Never done or copied items (calendar.ts placeDay)."""
    d = parse_date(it.get("date"))
    return bool(not it.get("done") and it.get("lane") != "copied" and (it.get("flag") or (it.get("kind") == "due" and d and d <= ref)))


def b_calendar(b, ref):
    """Month, week, day and the other views, drawn in the browser by the shared calendar bundle.
    The list inside is what shows without scripts (and in print, if the bundle is missing)."""
    items = cal_items(b["items"])
    _PAGE["calendar"] = True
    payload = {"today": ref.isoformat(), "items": items}
    if b.get("view") and cal_view(b["view"]):
        payload["view"] = cal_view(b["view"])
    if b.get("views"):
        payload["views"] = [cal_view(v) for v in b["views"] if cal_view(v)]
    if b.get("start"):
        payload["start"] = str(b["start"])
    if cal_collapsed(b.get("collapsed")):
        payload["collapsed"] = cal_collapsed(b.get("collapsed"))
    # Week start and clock: the shared renderer defaults to Sunday and 12-hour (same as Marginalia).
    week = str(b.get("week_starts_on") or b.get("weekStartsOn") or "").lower()
    if week in ("sunday", "monday"):
        payload["weekStartsOn"] = week
    if str(b.get("clock") or "").lower() in ("12h", "24h"):
        payload["clock"] = str(b["clock"]).lower()
    rows = "".join(
        f'<li class="{"is-flag" if cal_hot(it, ref) else ""}"><span class="num tdate">{esc(fmt_date(it["date"], ref))}{(" " + esc(it["start"])) if it.get("start") else ""}</span>'
        f'<span>{CAL_BANG if cal_hot(it, ref) else ""}{inline(it["label"])}{" (copied or optional)" if it.get("lane") == "copied" else ""}</span>{chip(it["kind"]) if it["kind"] != "other" else ""}</li>'
        for it in sorted(items, key=lambda i: (i["date"], i.get("start") or "")))
    fallback = f'<ul class="tlist">{rows}</ul>' if rows else '<p class="muted">Nothing on the calendar.</p>'
    return figure(b, f'<div class="kw-cal" data-cal="{esc(json.dumps(payload, ensure_ascii=False))}">{fallback}</div>')


RENDER = {"text": b_text, "list": b_list, "table": b_table, "actions": b_actions, "claims": b_claims, "bars": b_bars,
          "timeline": b_timeline, "calendar": b_calendar, "options": b_options, "callout": b_callout, "unknown": b_unknown, "people": b_people,
          "jar": b_jar, "draft": b_draft, "items": b_items}


def section_has_flag(sec, ref) -> bool:
    """True when the section holds something overdue, failed, at risk, blocked, unsupported or not known."""
    for b in sec.get("blocks", []):
        k = b.get("kind")
        if k == "callout" and b.get("tone") == "flag":
            return True
        if k == "unknown":
            return True
        if k == "table" and b.get("flag_rows"):
            return True
        for it in b.get("items") or []:
            if not isinstance(it, dict):
                continue
            if k == "actions" and STATUS.get(it.get("_state") or action_state(it, ref), ("", False))[1]:
                return True
            if k == "people" and STATUS.get(it.get("status"), ("", False))[1]:
                return True
            if k == "claims" and (BASIS.get(it.get("basis"), ("", False))[1] or it.get("stance") == "contradicts"):
                return True
            if k in ("bars", "timeline") and it.get("flag"):
                return True
            if k == "calendar" and cal_hot(it, ref):
                return True
    return False


def preview_of(sec) -> str:
    return clip(_preview_raw(sec))


def _preview_raw(sec) -> str:
    if sec.get("preview"):
        return str(sec["preview"])
    for b in sec.get("blocks", []):
        k = b.get("kind")
        if k == "draft":
            return str(b.get("label") or "Draft") + ": " + b["text"].split("\n")[0]
        if k in ("text", "callout"):
            return re.sub(r"[*`\[\]]|\(http[^)]*\)", "", b["text"]).split("\n")[0]
        if k in ("list",) and b.get("items"):
            i = b["items"][0]
            return re.sub(r"[*`]", "", str(i if not isinstance(i, dict) else i.get("text", "")))
        if k in ("actions",) and b.get("items"):
            return str(b["items"][0].get("text", ""))
        if k == "claims" and b.get("items"):
            return str(b["items"][0].get("claim", ""))
        if k in ("options", "people") and b.get("items"):
            return str(b["items"][0].get("name", ""))
        if k == "table" and b.get("rows"):
            return " · ".join(str(c) for c in b["rows"][0])
        if k in ("bars", "timeline") and b.get("items"):
            return str(b.get("title") or b["items"][0].get("label", ""))
        if k == "jar" and b.get("items"):
            return str(b.get("title") or "Where the day went")
        if k == "unknown":
            return str(b.get("question", ""))
    return ""


def count_items(sec) -> int:
    n = 0
    for b in sec.get("blocks", []):
        if b.get("kind") in ("list", "actions", "claims", "options", "people", "timeline", "calendar", "bars", "jar"):
            n += len(b.get("items") or [])
        elif b.get("kind") == "table":
            n += len(b.get("rows") or [])
        else:
            n += 1
    return n


# ---------------------------------------------------------------- page
CSS = r"""
:root{--accent:__ACCENT__;--accent-dark:__ACCENT_DARK__;--bg:#ECEAE3;--paper:#FAF9F5;--ink:#262626;--text:#333;--muted:#6B6B6B;--hair:#D9D9D9;--quiet:#F1EFE9;--context:#9A9A9A;--a:var(--accent);
--font:__FONTS__;--serif:var(--font);--sans:var(--font)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#111;--paper:#1B1B1B;--ink:#EDEDED;--text:#DADADA;--muted:#A0A0A0;--hair:#323232;--quiet:#232323;--context:#6E6E6E;--a:var(--accent-dark)}}
:root[data-theme="dark"]{--bg:#111;--paper:#1B1B1B;--ink:#EDEDED;--text:#DADADA;--muted:#A0A0A0;--hair:#323232;--quiet:#232323;--context:#6E6E6E;--a:var(--accent-dark)}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 var(--sans)}
main{max-width:1000px;margin:0 auto;padding:40px 28px 64px}
.kicker{max-width:none;font:700 11px var(--sans);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0 0 6px;display:flex;justify-content:space-between;gap:12px}
h1{font:700 34px/1.12 var(--serif);color:var(--ink);margin:0 0 10px;max-width:32ch}
.lead{font:400 19px/1.45 var(--serif);color:var(--ink);margin:0 0 8px;max-width:62ch}
.lead strong{color:var(--a)}
.also{font:400 16px/1.45 var(--serif);color:var(--text);margin:0 0 6px;max-width:66ch;padding-inline-start:14px;border-inline-start:2px solid var(--hair)}
.based{margin-top:12px !important;color:var(--muted);font-size:14px;margin:0 0 22px;max-width:80ch}
main>section.card:first-of-type{margin-top:20px}
.keys{display:flex;gap:28px;margin:0 0 18px;flex-wrap:wrap}.key b{display:block;font:700 30px/1 var(--serif);color:var(--ink)}.key.flag b{color:var(--a)}.key span{font-size:13.5px;color:var(--muted)}
section.card,footer.card{background:var(--paper);border:1px solid var(--hair);border-radius:6px;margin:0 0 14px;padding:0}
details.sec>summary{list-style:none;cursor:pointer;padding:14px 18px;display:flex;gap:12px;align-items:baseline}
details.sec>summary::-webkit-details-marker{display:none}
details.sec>summary::before{content:"\25B8";color:var(--muted);font-size:12px;transition:transform .15s}
details.sec[open]>summary::before{transform:rotate(90deg)}
h2{font:700 18px/1.25 var(--sans);color:var(--ink);margin:0}
details.flagged:not([open]) h2::after{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--a);margin-inline-start:8px;vertical-align:middle}
.prev{color:var(--muted);font-size:14px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
details[open] .prev{display:none}
.body{padding:0 18px 16px 42px}
p{margin:.35rem 0 .7rem;max-width:72ch}ul,ol{margin:.3rem 0 .8rem;padding-inline-start:1.2rem}li{margin:.2rem 0}
.muted{color:var(--muted)}code{font:13px ui-monospace,Menlo,monospace;background:var(--quiet);padding:1px 4px;border-radius:3px}
a{color:inherit;text-decoration-color:var(--context);text-underline-offset:2px}
table{width:100%;border-collapse:collapse;font-size:14px;margin:.4rem 0}th{font:700 12px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--muted);text-align:start;border-bottom:1px solid var(--ink);padding:6px 8px}
td{border-bottom:1px solid var(--hair);padding:7px 8px;vertical-align:top}.num{text-align:end;font-variant-numeric:tabular-nums}
tr.flagrow td{color:var(--ink);font-weight:600}tr.flagrow td:first-child{box-shadow:inset 3px 0 0 var(--a)}
.chip,.basis{display:inline-block;font:600 12px var(--sans);padding:1px 7px;border-radius:10px;border:1px solid var(--hair);color:var(--muted);white-space:nowrap}
.chip.flag,.basis.flag{border-color:var(--a);color:var(--a)}.chip.rec{border-color:var(--ink);color:var(--ink)}
ul.rows{list-style:none;padding:0;margin:6px 0 12px;max-width:880px}ul.rows.focus{background:var(--quiet);border-radius:4px;padding:4px 14px}
ul.rows li.row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;padding:12px 0;border-top:1px solid var(--hair)}ul.rows li.row:first-child{border-top:0}
.row-title{margin:0;font-weight:600}.row.is-done .row-title{text-decoration:line-through;color:var(--muted);font-weight:400}.row.copied .row-title{font-weight:400}
.row-meta,.row-tags{margin:3px 0 0;font-size:14px;color:var(--muted)}.row-lane{color:var(--text);font-weight:600}.row-tags{display:flex;flex-wrap:wrap;gap:4px 14px}
.row-due.alert,.row-why{color:var(--a);font-weight:600}.row-act{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.row-open{font-size:14px;padding:5px 12px;border:1px solid var(--hair);border-radius:3px;color:var(--ink);text-decoration:none;white-space:nowrap}.row-open.quiet{color:var(--muted)}
details.more summary{cursor:pointer;color:var(--muted);font-size:13.5px}
ul.actions{list-style:none;padding:0;margin:0}ul.actions li{display:grid;grid-template-columns:1fr 140px 80px 110px;gap:10px;padding:8px 0;border-bottom:1px solid var(--hair);align-items:baseline}
ul.actions li:last-child{border-bottom:0}ul.actions li.is-flag .act-text{color:var(--ink);font-weight:600}ul.actions li.is-done .act-text{color:var(--muted);text-decoration:line-through}
.act-meta{font-size:13.5px;color:var(--muted)}.src{display:block;font-size:13px;color:var(--muted);font-weight:400}
ul.claims{list-style:none;padding:0;margin:0}li.claim{padding:10px 0;border-bottom:1px solid var(--hair)}li.claim:last-child{border-bottom:0}.claim-meta{margin:.3rem 0;display:flex;gap:6px;flex-wrap:wrap}
blockquote{margin:.4rem 0;padding:.2rem 0 .2rem 12px;border-inline-start:2px solid var(--hair);color:var(--text);font-family:var(--serif)}
ul.options{list-style:none;padding:0;margin:0}li.option{padding:10px 0;border-bottom:1px solid var(--hair)}li.option:last-child{border-bottom:0}.opt-name{font-weight:700;color:var(--ink);margin:0 0 .2rem}
.procon{display:grid;grid-template-columns:1fr 1fr;gap:18px}.k{font:700 11px var(--sans);text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:.2rem 0}
.callout{padding:10px 14px;background:var(--quiet);border-inline-start:3px solid var(--context);margin:.4rem 0 .8rem;color:var(--ink)}.callout.flag{border-inline-start-color:var(--a)}
.unknown{padding:8px 0;border-bottom:1px solid var(--hair)}.unknown:last-child{border-bottom:0}
figure{margin:.3rem 0 .8rem;max-width:720px}.fig-tag{display:inline-block;background:var(--a);color:#fff;font:700 11px var(--sans);padding:2px 6px;margin:0 0 6px;letter-spacing:.04em;text-transform:uppercase}
.fig-title{font:700 16px var(--sans);color:var(--ink);margin:0}.fig-sub{color:var(--muted);font-size:14px;margin:.1rem 0 .5rem}.fig-src{color:var(--muted);font-size:13px;margin:.4rem 0 0}
svg.chart{width:100%;height:auto;display:block}.blabel,.bval,.tlabel{font:13px var(--sans);fill:var(--text)}.bval{fill:var(--muted)}
.jobjar-core{fill:var(--ink)}.jobjar-other{fill:var(--context)}.jobjar-empty{fill:none;stroke:var(--muted);stroke-dasharray:4 4}.jobjar-glass{fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round}.jobjar-lid{fill:var(--quiet);stroke:var(--ink);stroke-width:1.5}.jobjar-lead{stroke:var(--hair)}.jobjar-label{font:600 13.5px var(--sans);fill:var(--text)}.jobjar-label.core{fill:var(--ink);font-weight:700}.jobjar-val{font:12.5px var(--sans);fill:var(--muted)}svg.jobjar{max-width:560px}
.bar{fill:var(--context);transform-box:fill-box;transform-origin:left;animation:grow .6s ease-out both;animation-delay:var(--d)}.bar.flag{fill:var(--a)}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.axis{stroke:var(--hair);stroke-width:2}.today{stroke:var(--ink);stroke-dasharray:3 3}.tdot{fill:var(--context);cursor:pointer}.tdot.flag{fill:var(--a)}.tdot:hover,.tdot:focus,.tdot.on{stroke:var(--ink);stroke-width:2.5;outline:none}ul.tlist li.on{background:var(--wash,rgba(127,127,127,.12))}ul.tlist li.flash{animation:kwflash 1.6s ease-out}@keyframes kwflash{0%{background:rgba(200,30,30,.18)}100%{background:transparent}}@media (prefers-reduced-motion:reduce){ul.tlist li.flash{animation:none;outline:2px solid var(--ink)}}
ul.tlist{list-style:none;padding:0;margin:.4rem 0}ul.tlist li{display:flex;gap:12px;padding:3px 0;align-items:baseline}.tdate{min-width:72px;text-align:start;color:var(--muted);font-size:13.5px}ul.tlist li.is-flag span{color:var(--ink);font-weight:600}
details.more summary{cursor:pointer;color:var(--muted);font-size:13.5px;margin:.3rem 0}
footer.card{padding:14px 18px 16px;font-size:13.5px;color:var(--muted)}footer h2{font-size:14px;margin:0 0 6px;color:var(--ink)}footer ul{padding-inline-start:1.1rem;margin:.2rem 0 .5rem}
.disclose{margin-top:8px;color:var(--text)}
.nosrc{font-style:italic}.act-ctl{grid-column:1/-1;display:flex;gap:6px;flex-wrap:wrap}.act-ctl:empty{display:none}
.kwb{font:600 12.5px var(--sans);background:var(--paper);border:1px solid var(--hair);color:var(--ink);border-radius:12px;padding:2px 10px;cursor:pointer}.kwb:hover,.kwb:focus{border-color:var(--ink)}
.act-ctl input{font:13px var(--sans);padding:2px 6px;border:1px solid var(--hair);border-radius:4px;background:var(--paper);color:var(--ink)}.kw-note{font-size:13px;color:var(--ink)}
li.is-changed .act-text{color:var(--muted)}li.is-changed.done-now .act-text{text-decoration:line-through}
.draft{border:1px solid var(--hair);border-radius:4px;padding:10px 12px;margin:.4rem 0 .8rem;background:var(--quiet)}.draft-text{white-space:pre-wrap;font:15px/1.5 var(--serif);margin:.2rem 0;color:var(--ink)}.draft-note{font-size:13px;margin:.2rem 0}
.kw-bar{position:sticky;bottom:0;z-index:5;margin:16px 0 0;padding:10px 14px;background:var(--paper);border:1px solid var(--ink);border-radius:6px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:14px;color:var(--ink)}.kw-bar[hidden]{display:none}
button.theme{font:600 12px var(--sans);background:transparent;border:1px solid var(--hair);color:var(--muted);border-radius:12px;padding:2px 10px;cursor:pointer}
@media (prefers-reduced-motion:reduce){.bar{animation:none}details.sec>summary::before{transition:none}}
@media print{html,body{background:#fff}button.theme,.act-ctl,.draft-ctl,.kw-bar,.nosrc{display:none}.bar{animation:none}section.card,footer.card{break-inside:avoid;border-color:#ccc}}
@media (max-width:700px){main{padding:24px 16px 48px}ul.actions li{grid-template-columns:1fr;gap:2px}.procon{grid-template-columns:1fr}h1{font-size:28px}}
"""

JS = r"""
function kwCopy(text,btn){function ok(){if(btn){var o=btn.textContent;btn.textContent='Copied';setTimeout(function(){btn.textContent=o},1500)}}
function old(){var t=document.createElement('textarea');t.value=text;document.body.appendChild(t);t.select();try{document.execCommand('copy');ok()}catch(e){}t.remove()}
if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(text).then(ok,old);else old()}
function kwActions(){var R=document.documentElement,pid=R.getAttribute('data-kw-page');
document.querySelectorAll('[data-kw-draft]').forEach(function(d){var c=d.querySelector('.draft-ctl'),t=d.querySelector('.draft-text').textContent,b=mk('Copy');b.onclick=function(){kwCopy(t,b)};c.appendChild(b);
var to=d.getAttribute('data-to')||'';if(d.hasAttribute('data-mail')){var m=mk('Open in email');m.onclick=function(){location.href='mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent(d.getAttribute('data-subject')||'')+'&body='+encodeURIComponent(t)};c.appendChild(m)}});
if(!pid)return;var KEY='kw-changes:'+pid,list=[];try{list=JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){}
function mk(l){var b=document.createElement('button');b.type='button';b.className='kwb';b.textContent=l;return b}
function p2(n){n=Math.floor(Math.abs(n));return(n<10?'0':'')+n}
function now(){var d=new Date(),o=-d.getTimezoneOffset();return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())+'T'+p2(d.getHours())+':'+p2(d.getMinutes())+':'+p2(d.getSeconds())+(o<0?'-':'+')+p2(o/60)+':'+p2(o%60)}
function store(){try{localStorage.setItem(KEY,JSON.stringify(list))}catch(e){}bar()}
var WORD={complete:'Marked done',done_untracked:'Marked done here (not in your list)',move:'Moved to ',reassign:'Handed to ',track:'Added to your list',reopen:'Reopened'};
var bar_=document.createElement('div');bar_.className='kw-bar';bar_.hidden=true;document.querySelector('main').appendChild(bar_);
function doc(){return{kind:'kw-page-changes',version:1,page:{id:pid,title:document.title,date:R.getAttribute('data-kw-date')||'',file:decodeURIComponent(location.pathname)},
stores:JSON.parse(R.getAttribute('data-kw-store')||'{}'),made_at:now(),changes:list.map(function(c){var o={};for(var k in c)if(k!=='saved')o[k]=c[k];return o})}}
function bar(){var open=list.filter(function(c){return!c.saved}).length;bar_.innerHTML='';if(!list.length){bar_.hidden=true;return}bar_.hidden=false;
var s=document.createElement('span');s.textContent=open?(open+' change'+(open>1?'s':'')+' not in your list yet.'):'Changes saved to a file. Claude applies them the next time you ask it anything.';bar_.appendChild(s);
var f=mk('Save changes file');f.onclick=function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(doc(),null,2)],{type:'application/json'}));a.download=pid+'.kw-changes.json';document.body.appendChild(a);a.click();a.remove();list.forEach(function(c){c.saved=true});store()};bar_.appendChild(f);
var c=mk('Copy for chat');c.onclick=function(){kwCopy('Apply my changes from the page "'+document.title+'":\n'+list.map(function(x){return'- '+(WORD[x.action]||x.action)+(x.value||'')+': '+x.text}).join('\n')+'\n\n'+JSON.stringify(doc()),c)};bar_.appendChild(c)}
function paint(li,info,c){var ctl=li.querySelector('.act-ctl');ctl.innerHTML='';li.classList.remove('is-changed','done-now');
if(c){li.classList.add('is-changed');if(c.action==='complete'||c.action==='done_untracked')li.classList.add('done-now');var n=document.createElement('span');n.className='kw-note';n.textContent=(WORD[c.action]||c.action)+(c.value||'')+(c.saved?' (saved to file)':'');ctl.appendChild(n);
var u=mk('Undo');u.onclick=function(){list=list.filter(function(x){return x!==c});store();paint(li,info,null)};ctl.appendChild(u);return}
function add(action,value){var ch={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),target:'obligation',action:action,at:now(),key:info.k,text:info.t,owner:info.o,due:info.d,counterparty:info.c};
if(info.r){ch.record_id=info.r;if(info.s)ch.seen_updated_at=info.s}if(value)ch.value=value;list.push(ch);store();paint(li,info,ch)}
function ask(type,ph,action){ctl.innerHTML='';var i=document.createElement('input');i.type=type;if(ph)i.placeholder=ph;if(type==='date'&&info.d)i.value=info.d;var ok=mk('Save'),no=mk('Cancel');
ok.onclick=function(){if(i.value.trim())add(action,i.value.trim())};no.onclick=function(){paint(li,info,null)};i.onkeydown=function(e){if(e.key==='Enter')ok.onclick();if(e.key==='Escape')no.onclick()};ctl.appendChild(i);ctl.appendChild(ok);ctl.appendChild(no);i.focus()}
if(info.x){if(info.r){var r=mk('Reopen');r.onclick=function(){add('reopen')};ctl.appendChild(r)}return}
var d=mk('Done');d.onclick=function(){add(info.r?'complete':'done_untracked')};ctl.appendChild(d);
if(info.r){var m=mk('Move date');m.onclick=function(){ask('date','','move')};ctl.appendChild(m);var h=mk('Hand off');h.onclick=function(){ask('text','Who takes it','reassign')};ctl.appendChild(h)}
else{var t=mk('Add to my list');t.onclick=function(){add('track')};ctl.appendChild(t)}}
document.querySelectorAll('li[data-kw]').forEach(function(li){var info;try{info=JSON.parse(li.getAttribute('data-kw'))}catch(e){return}
var c=null;for(var j=list.length-1;j>=0;j--)if(list[j].key===info.k){c=list[j];break}paint(li,info,c)});bar()}
(function(){var r=document.documentElement,b=document.getElementById('theme');
function cur(){return r.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
function label(){if(b)b.textContent=cur()==='dark'?'Light theme':'Dark theme'}
try{var s=localStorage.getItem('kw-theme');if(s)r.setAttribute('data-theme',s)}catch(e){}
label();if(b)b.addEventListener('click',function(){var n=cur()==='dark'?'light':'dark';r.setAttribute('data-theme',n);try{localStorage.setItem('kw-theme',n)}catch(e){}label()});
var opened=[];addEventListener('beforeprint',function(){opened=[];document.querySelectorAll('details').forEach(function(d){if(!d.open){d.open=true;opened.push(d)}})});
addEventListener('afterprint',function(){opened.forEach(function(d){d.open=false})});
function tlGo(c){var li=document.getElementById(c.getAttribute('data-tl'));if(!li)return;for(var p=li.parentElement;p;p=p.parentElement){if(p.tagName==='DETAILS'&&!p.open)p.open=true}li.scrollIntoView({block:'center'});li.classList.remove('flash');void li.offsetWidth;li.classList.add('flash')}
kwActions();document.querySelectorAll('circle.tdot[data-tl]').forEach(function(c){c.addEventListener('click',function(){tlGo(c)});c.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();tlGo(c)}});var li=document.getElementById(c.getAttribute('data-tl'));if(li){var on=function(v){c.classList.toggle('on',v);li.classList.toggle('on',v)};li.addEventListener('mouseenter',function(){on(true)});li.addEventListener('mouseleave',function(){on(false)});c.addEventListener('focus',function(){on(true)});c.addEventListener('blur',function(){on(false)})}});})();
"""


def darken_for_dark(hex_color: str) -> str:
    """Lighten the accent for dark backgrounds, keeping its hue (for 4.5:1 on #1B1B1B)."""
    if hex_color.upper() == "#E3120B":
        return "#FF4A42"
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    mix = lambda c: int(c + (255 - c) * 0.3)
    return "#%02X%02X%02X" % (mix(r), mix(g), mix(b))


CAL_TOKENS = (".kw-cal{--panel:var(--paper);--grid:var(--hair);--ink-soft:var(--text);--focus:var(--a);"
              "--focus-soft:color-mix(in srgb,var(--a) 14%,var(--paper));--wash:var(--quiet);--axis:var(--context)}"
              ".kw-cal .mv-caption{color:var(--muted);font-size:13px}")


JAR_JS = Path(__file__).resolve().parent.parent / "assets" / "job-jar.js"
JAR_TOKENS = ".kw-jar{--panel:var(--paper);--grid:var(--hair);--wash:var(--quiet)}.kw-jar .mv-table{width:100%}"


def jar_scripts() -> str:
    """The shared interactive job jar, once per page, only when the page has a jar."""
    if not _PAGE.get("jar"):
        return ""
    try:
        js = JAR_JS.read_text(encoding="utf-8").replace("</script", "<\\/script")
    except OSError:
        return ""
    mount = ("document.querySelectorAll('.kw-jar[data-jar-spec]').forEach(function(el){try{KWJobJar.mount(el,JSON.parse(el.getAttribute('data-jar-spec')))}catch(e){}});")
    return f"<style>{JAR_TOKENS}</style><script>{js}</script><script>{mount}</script>"


def calendar_scripts() -> str:
    """The shared calendar bundle, once per page, only when the page has a calendar.
    Without the bundle the plain list inside each calendar stays."""
    if not _PAGE.get("calendar"):
        return ""
    try:
        js = CAL_JS.read_text(encoding="utf-8").replace("</script", "<\\/script")
    except OSError:
        return ""
    mount = ("document.querySelectorAll('.kw-cal[data-cal]').forEach(function(el){try{KWCalendar.mount(el,JSON.parse(el.getAttribute('data-cal')))}catch(e){}});")
    return f"<style>{CAL_TOKENS}</style><script>{js}</script><script>{mount}</script>"


def render_html(spec: dict, profile: dict) -> str:
    validate(spec)
    _PAGE["interactive"] = spec.get("interactive", True) is not False
    _PAGE["calendar"] = False
    _PAGE["jar"] = False
    s = adapt(spec)
    ref = parse_date(s.get("date")) or TODAY
    art = profile["artifacts"]
    accent = s.get("accent") or art.get("accent") or "#E3120B"
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(accent)):
        accent = "#E3120B"
    theme = s.get("theme") or art.get("theme", "auto")
    theme_attr = f' data-theme="{theme}"' if theme in ("light", "dark") else ""
    fonts = s.get("fonts") or art.get("fonts") or DEFAULT_FONTS
    fonts = re.sub(r"[;{}<>]", "", str(fonts))
    css = CSS.replace("__FONTS__", fonts).replace("__ACCENT__", accent).replace("__ACCENT_DARK__", darken_for_dark(accent))

    kicker = esc(s.get("kicker") or s.get("type", "").replace("-", " ").capitalize() or "Page")
    when = fmt_date(ref, TODAY) if s.get("date") else ""
    for_line = f" · for {esc(s['audience'])}" if s.get("audience") else ""
    parts = [f'<p class="kicker"><span>{kicker}{(" · " + esc(when)) if when else ""}{for_line}</span><button class="theme" id="theme" type="button">Dark theme</button></p>',
             f"<h1>{inline(s['title'])}</h1>", f'<p class="lead">{inline(s["lead"])}</p>']
    if not s.get("based_on"):
        srcs = [x if isinstance(x, str) else x.get("label", "") for x in (s.get("breadcrumbs") or {}).get("sources", [])]
        s["based_on"] = "; ".join(srcs) if srcs else "not recorded. Treat this page as unverified."
    for extra in s.get("also") or []:
        parts.append(f'<p class="also">{inline(extra)}</p>')
    if s.get("based_on"):
        parts.append(f'<p class="based">Based on: {inline(s["based_on"])}</p>')
    if s.get("key_numbers"):
        parts.append('<div class="keys">' + "".join(
            f'<div class="key{" flag" if k.get("flag") else ""}"><b>{esc(k.get("value"))}</b><span>{esc(k.get("label"))}</span></div>' for k in s["key_numbers"]) + "</div>")

    sections = s["sections"]
    any_needs = any(x.get("needs_reader") for x in sections)
    for i, sec in enumerate(sections):
        needs = bool(sec.get("needs_reader"))
        is_open = needs or sec.get("open") or sec.get("overview") or (not any_needs and i == 0)
        n = count_items(sec)
        prev = preview_of(sec)
        prev_html = f'<span class="prev">{esc(n)} item{"s" if n != 1 else ""}{(" · " + esc(prev)) if prev else ""}</span>' if n else ""
        body = "".join(RENDER[b["kind"]](b, ref) for b in sec.get("blocks", [])) or '<p class="muted">Nothing here.</p>'
        sid = esc(sec.get("id") or slug(sec["heading"]))
        flagged = sec.get("flag", section_has_flag(sec, ref))
        parts.append(f'<section class="card" id="{sid}"><details class="sec{" needs" if needs else ""}{" flagged" if flagged else ""}"{" open" if is_open else ""}>'
                     f'<summary><h2>{inline(sec["heading"])}</h2>{prev_html}</summary><div class="body">{body}</div></details></section>')
    if not sections:
        parts.append('<section class="card"><div class="body" style="padding:16px 18px"><p>Nothing needs you.</p></div></section>')

    parts.append(footer_html(s, profile))
    title = esc(re.sub(r"[*`]", "", s["title"]))
    lang = s.get("lang") or "en"
    # Right-to-left scripts lay out correctly without a dir; "auto" lets mixed-language text pick per page.
    text_dir = s.get("dir") or ("rtl" if lang.split("-")[0].lower() in RTL_LANGS else "")
    dir_attr = f' dir="{text_dir}"' if text_dir else ""
    page_attr = ""
    if _PAGE["interactive"]:
        page_attr = (f' data-kw-page="{esc(slug(s["title"]) + "-" + ref.isoformat())}" data-kw-date="{ref.isoformat()}"'
                     f' data-kw-store="{esc(json.dumps(s.get("store") or {}, ensure_ascii=False))}"')
    return (f'<!doctype html><html lang="{esc(lang)}"{dir_attr}{theme_attr}{page_attr}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<meta name="generator" content="knowledge-work kw_render.py"><title>{title}</title><style>{css}</style></head>'
            f'<body><main>{"".join(parts)}</main><script>{JS}</script>{calendar_scripts()}{jar_scripts()}</body></html>')


def disclosure_text(s: dict, profile: dict) -> str:
    d = profile["disclosure"]
    if not s.get("for_sharing"):
        return ""
    if d.get("recipients") == "none" and "disclosure.recipients" not in (profile.get("locked") or []):
        return ""
    text = s.get("disclosure") if isinstance(s.get("disclosure"), str) else d.get("text", "Drafted with AI assistance.")
    return text.replace("{name}", profile.get("name") or "the sender")


def footer_html(s: dict, profile: dict) -> str:
    bc = s.get("breadcrumbs") or {}
    items = []
    if bc.get("sources"):
        src = []
        for x in bc["sources"]:
            src.append(inline(x if isinstance(x, str) else f"{x.get('label', '')}" + (f" ({x['detail']})" if x.get("detail") else "")))
        items.append("<li>Read: " + "; ".join(src) + "</li>")
    if bc.get("not_checked"):
        items.append("<li><strong>Not checked:</strong> " + "; ".join(inline(x) for x in bc["not_checked"]) + "</li>")
    gk = bc.get("general_knowledge")
    if isinstance(gk, int):
        items.append("<li>Nothing rests on general knowledge alone; every point has a source above.</li>" if gk == 0 else
                     f"<li>{gk} point{'s rest' if gk != 1 else ' rests'} on general knowledge, not a source (marked on the page).</li>")
    if bc.get("skills"):
        items.append("<li>Steps: " + " → ".join(esc(x) for x in bc["skills"]) + "</li>")
    if not items:
        items.append("<li><strong>Sources were not recorded for this page.</strong> Treat it as unverified until you know what it rests on.</li>")
    made = dt.datetime.now().strftime("%b %d, %Y %H:%M").replace(" 0", " ")
    model = f" ({esc(bc['model'])})" if bc.get("model") else ""
    org = esc(profile["artifacts"].get("org_name") or "")
    disc = disclosure_text(s, profile)
    disc_html = f'<p class="disclose">{inline(disc)}</p>' if disc else ""
    return (f'<footer class="card"><h2>How this was made</h2><ul>{"".join(items)}</ul>'
            f'<p>An AI model{model} wrote this page on {esc(made)}. Check marked items before relying on them.{(" " + org) if org else ""}</p>{disc_html}</footer>')


# ---------------------------------------------------------------- markdown fallback
def render_md(spec: dict, profile: dict) -> str:
    validate(spec)
    s = adapt(spec)
    ref = parse_date(s.get("date")) or TODAY
    out = [f"# {plain(s['title'])}", "", f"**{plain(s['lead'])}**", ""]
    if s.get("based_on"):
        out += [f"*Based on: {plain(s['based_on'])}*", ""]
    if s.get("key_numbers"):
        out += [" · ".join(f"{k.get('value')} {k.get('label')}" for k in s["key_numbers"]), ""]
    folded = []
    any_needs = any(x.get("needs_reader") for x in s["sections"])
    for i, sec in enumerate(s["sections"]):
        if not (sec.get("needs_reader") or sec.get("open") or (not any_needs and i == 0)):
            folded.append(f"- {plain(sec['heading'])}: {count_items(sec)} items · {plain(preview_of(sec))}")
            continue
        out += [f"## {plain(sec['heading'])}", ""]
        for b in sec.get("blocks", []):
            k = b["kind"]
            if k in ("text", "callout"):
                out += [plain(b["text"]) if k == "text" else f"> {plain(b['text'])}", ""]
            elif k == "list":
                out += [f"- {plain(i if not isinstance(i, dict) else i.get('text'))}" for i in b.get("items", [])] + [""]
            elif k == "actions":
                for it in b["items"]:
                    st = STATUS.get(it.get("_state") or action_state(it, ref), ("", False))[0]
                    out.append(f"- {plain(it['text'])}" + (f" · {it['owner']}" if it.get("owner") else "") + (f" · {fmt_date(it.get('due'), ref)}" if it.get("due") else "") + f" · {st}")
                out.append("")
            elif k == "claims":
                for c in b["items"]:
                    out.append(f"- {plain(c['claim'])} [{BASIS.get(c.get('basis'), ('?',))[0]}]" + (f" Source: {plain(c['source'])}" if c.get("source") else ""))
                out.append("")
            elif k == "table":
                out += ["| " + " | ".join(map(plain, b["columns"])) + " |", "|" + "---|" * len(b["columns"])]
                out += ["| " + " | ".join(plain(c) for c in r) + " |" for r in b["rows"]] + [""]
            elif k == "calendar":
                for it in sorted(cal_items(b["items"]), key=lambda i: (i["date"], clock(i.get("start")) or -1)):
                    out.append(f"- {fmt_date(it['date'], ref)}" + (f" {it['start']}" + (f"–{it['end']}" if it.get("end") else "") if it.get("start") else "")
                               + f": {plain(it['label'])}" + (f" ({it['kind']})" if it["kind"] != "other" else "") + (" (done)" if it.get("done") else "") + (" (needs you)" if it.get("flag") else ""))
                out.append("")
            elif k in ("bars", "timeline", "people", "options"):
                for it in b["items"]:
                    if k == "bars":
                        out.append(f"- {plain(it['label'])}: {it['value']}{b.get('unit', '')}")
                    elif k == "timeline":
                        out.append(f"- {fmt_date(it['date'], ref)}: {plain(it['label'])}")
                    elif k == "people":
                        out.append(f"- {plain(it['name'])}: {STATUS.get(it.get('status'), (it.get('status', ''),))[0]}" + (f", {plain(it['note'])}" if it.get("note") else ""))
                    else:
                        out.append(f"- {plain(it['name'])}{' (recommended)' if it.get('recommended') else ''}: {plain(it.get('summary', ''))}")
                out.append("")
            elif k == "draft":
                out += [f"**{plain(b.get('label') or 'Draft')}**" + (f" (to {b['to']})" if b.get("to") else "") + ":", ""] + [f"> {ln}" for ln in b["text"].splitlines()] + ["", "Not sent. You send it.", ""]
            elif k == "jar":
                rows, _ = jar_rows(b)
                out += [f"- {plain(r['label'])}: {r['share']}%, {hm(r['minutes'])}" + (" (core)" if r["core"] else "") for r in rows] + [""]
            elif k == "unknown":
                out += [f"- Not known: {plain(b['question'])}" + (f" What would settle it: {plain(b['would_settle'])}" if b.get("would_settle") else ""), ""]
    if folded:
        out += ["## More", ""] + folded + [""]
    bc = s.get("breadcrumbs") or {}
    basis = []
    if bc.get("skills"):
        basis.append(" → ".join(bc["skills"]))
    if bc.get("sources"):
        basis.append("read " + "; ".join(x if isinstance(x, str) else x.get("label", "") for x in bc["sources"]))
    if isinstance(bc.get("general_knowledge"), int):
        basis.append(f"{bc['general_knowledge']} points from general knowledge")
    if bc.get("not_checked"):
        basis.append("not checked: " + "; ".join(bc["not_checked"]))
    if basis:
        out += [f"Basis: {' · '.join(basis)}", ""]
    disc = disclosure_text(s, profile)
    if disc:
        out.append(disc)
    return "\n".join(out).rstrip() + "\n"


# ---------------------------------------------------------------- CLI
def default_out(spec: dict, profile: dict, md: bool) -> Path:
    configured = profile["artifacts"].get("dir")
    if configured and configured != "~/.knowledge-work/pages":
        base = Path(os.path.expanduser(configured))
    else:
        base = Path(os.environ.get("KW_HOME", Path.home() / ".knowledge-work")).expanduser() / "pages"
    day = (parse_date(spec.get("date")) or TODAY).isoformat()
    return base / f"{day}-{slug(spec.get('title', 'page'))}.{'md' if md else 'html'}"


def open_file(path: Path) -> str:
    try:
        if sys.platform == "darwin":
            subprocess.Popen(["open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif os.name == "nt":
            os.startfile(str(path))  # type: ignore[attr-defined]
        elif subprocess.call(["which", "xdg-open"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) == 0:
            subprocess.Popen(["xdg-open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            webbrowser.open(path.as_uri())
        return "opened"
    except Exception as exc:  # opening is a convenience; never fail the render for it
        return f"could not open automatically ({exc.__class__.__name__}); open the file directly"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec", help="page spec JSON file, or - for stdin")
    ap.add_argument("--out")
    ap.add_argument("--open", action="store_true", help="open the page when written")
    ap.add_argument("--md", action="store_true", help="write the Markdown fallback instead of HTML")
    ap.add_argument("--check", action="store_true", help="validate only")
    a = ap.parse_args(argv)
    try:
        raw = sys.stdin.read() if a.spec == "-" else Path(a.spec).read_text(encoding="utf-8-sig")
        spec = json.loads(raw)
    except (OSError, ValueError) as exc:
        print(f"Invalid spec: cannot read JSON ({exc}).", file=sys.stderr)
        return 2
    profile = load_profile()
    try:
        if a.check:
            validate(spec)
            print("Spec is valid.")
            return 0
        content = render_md(spec, profile) if a.md else render_html(spec, profile)
    except SpecError as exc:
        print("Invalid spec. Fix these fields and run again:\n- " + "\n- ".join(exc.errors), file=sys.stderr)
        return 2
    out = Path(a.out).expanduser() if a.out else default_out(spec, profile, a.md)
    try:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(content, encoding="utf-8")
    except OSError as exc:
        print(f"Cannot write {out}: {exc}", file=sys.stderr)
        return 3
    msg = f"Wrote {out}"
    if a.open and not a.md and os.environ.get("KW_NO_OPEN"):
        msg += " (not opened: KW_NO_OPEN is set)"
    elif a.open and not a.md:
        msg += f" ({open_file(out)})"
    print(msg)
    return 0


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    sys.stdin.reconfigure(encoding="utf-8-sig")  # a spec piped in from any shell, with or without a BOM
    sys.exit(main())
