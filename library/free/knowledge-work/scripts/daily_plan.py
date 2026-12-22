"""The daily page grammar: what fills each slot of Good morning, Due outs and End of day.

Same plan as Marginalia's src/agent/viz/dailyPlan.ts (planDaily); both test suites read
daily_plan_cases.json. Lanes come from items, or from routing facts through the productivity
plugin's routing_rules.py (installed beside this plugin).
"""
import re
import sys
from datetime import date
from pathlib import Path

def _productivity_scripts(script_file):
    """Find the sibling plugin in a source checkout or a versioned install."""
    path = Path(script_file).resolve()
    candidates = (
        path.parents[2] / "productivity" / "scripts",
        path.parents[3] / "productivity" / path.parents[1].name / "scripts",
    )
    return next((candidate for candidate in candidates if candidate.is_dir()), None)


_PROD = _productivity_scripts(__file__)
if _PROD and str(_PROD) not in sys.path:
    sys.path.append(str(_PROD))
try:
    from routing_rules import classify_lane  # noqa: E402
except ImportError:  # productivity plugin not installed: items without a lane read as the person's own
    classify_lane = None

DAILY_PAGES = ("good-morning", "due-outs", "end-of-day")


def _days(a, b):
    return (date.fromisoformat(b[:10]) - date.fromisoformat(a[:10])).days


def _moves(i):
    return sum(1 for e in i.get("history") or [] if re.match(r"moved\b", e.get("what", ""), re.I))


def _lane_of(i, d):
    if i.get("lane"):
        default = {"to_you": "yours", "team": "your team"}.get(i["lane"], "copied")
        return {"lane": i["lane"], "reason": i.get("lane_reason") or default, "raise": i.get("raise")}
    if i.get("routing") and d.get("person") and classify_lane:
        return classify_lane(i["routing"], d["person"], d.get("rules") or [])
    return {"lane": "to_you", "reason": i.get("lane_reason") or "source not recorded"}


def _cap(s):
    return s[:1].upper() + s[1:]


def _low(s):
    return s[:1].lower() + s[1:]


def _end(s):
    return "" if re.search(r"[.!?]$", s) else "."


def plan_daily(d):
    today = d["today"]
    one = d.get("one_thing")
    page = d["page"]
    questions = []
    items = []
    for i in d.get("items") or []:
        lane = _lane_of(i, d)
        q = lane.get("question")
        if q and len(questions) < 2:
            questions.append({"kind": "is_this_yours", "text": q["text"], "item": i["id"], "options": q.get("options"), "match": q.get("match")})
        items.append({**i, "lane": lane["lane"], "lane_reason": lane["reason"], "raise": lane.get("raise") or i.get("raise"), "moved": _moves(i)})
    counts = {"to_you": 0, "team": 0, "copied": 0}
    for i in items:
        if not i.get("done"):
            counts[i["lane"]] += 1

    def rung(i):
        if i["lane"] != "to_you":
            return 9
        if i.get("blocking"):
            return 1
        if i.get("due") and i["due"][:10] <= today:
            return 2
        if one and i["id"] == one:
            return 3
        if i.get("goal") and i.get("due") and _days(today, i["due"]) <= 7:
            return 4
        return 5

    open_ = [i for i in items if not i.get("done")]
    done = [i for i in items if i.get("done")]
    done_today = [i for i in done if not i.get("done_on") or i["done_on"][:10] == today]
    waiting = [i for i in open_ if i.get("waiting_on")]
    mine = [i for i in open_ if i["lane"] == "to_you" and not i.get("waiting_on") and not i.get("opportunity")]
    mine.sort(key=lambda i: (rung(i), i.get("due") or "9999", 0 if i.get("blocking") else 1, 0 if i.get("goal") else 1, i["title"]))
    urgent = [i for i in mine if rung(i) <= 4]
    focus = [] if page == "due-outs" else urgent[:3]
    for i in focus:
        due = (i.get("due") or "")[:10]
        if i.get("blocking"):
            why = f"{i['blocking']} is blocked on you"
        elif due and due < today:
            n = _days(due, today)
            why = f"overdue {n} day{'' if n == 1 else 's'}"
        elif due and due == today:
            why = "due today"
        elif one == i["id"]:
            why = "your one thing"
        elif i.get("goal"):
            why = f"serves {i['goal']} this week"
        else:
            why = ""
        i["why_first"] = why
    focus_ids = {i["id"] for i in focus}
    team_at_risk = [i for i in open_ if i["lane"] == "team" and not i.get("waiting_on") and i.get("status") not in (None, "on_track") and i.get("part")]
    raised = [i for i in open_ if i["lane"] == "copied" and i.get("raise") in ("dependency", "open_item")]
    working = [i for i in mine if i["id"] not in focus_ids] + team_at_risk + raised
    declined = set(d.get("declined") or [])
    opportunity = next((i for i in open_ if i.get("opportunity") and i.get("goal") and i["id"] not in declined), None) if page == "good-morning" else None

    shown = {i["id"] for i in focus + working + waiting + ([opportunity] if opportunity else [])} | {q.get("item") for q in questions}
    copied = [i for i in open_ if i["lane"] == "copied" and i["id"] not in shown]
    team_rest = [i for i in open_ if i["lane"] == "team" and i["id"] not in shown]
    folds = []
    raised_n = len(raised) + sum(1 for q in questions if q["kind"] == "is_this_yours")
    if copied:
        folds.append({"key": "copied", "count": len(copied), "reason": f"nothing asked of you; {raised_n} moved up above" if raised_n else "nothing asked of you", "items": copied})
    if team_rest:
        folds.append({"key": "team", "count": len(team_rest), "reason": "on track or owned by others", "items": team_rest})
    if waiting:
        oldest = max(_days(i["since"], today) if i.get("since") else 0 for i in waiting)
        folds.append({"key": "waiting", "count": len(waiting), "reason": f"oldest {oldest} day{'' if oldest == 1 else 's'}" if oldest > 0 else "owed to you", "items": waiting})
    if done and page != "end-of-day":
        folds.append({"key": "done", "count": len(done), "reason": "from yesterday" if page == "good-morning" else "closed", "items": done})

    if page == "good-morning" and not one and len(focus) > 1 and len(questions) < 2:
        questions.append({"kind": "one_thing", "text": "Which one of these makes today a good day? Mark it."})
    stalled = next((i for i in mine if i["moved"] >= 2), None)
    if page == "due-outs" and stalled and len(questions) < 2:
        times = "twice" if stalled["moved"] == 2 else f"{stalled['moved']} times"
        questions.append({"kind": "still_yours", "item": stalled["id"], "text": f"\"{stalled['title']}\" has moved {times}. Is it still yours, and still worth doing?",
                          "options": [{"label": "Yes: keep it"}, {"label": "Hand it off"}, {"label": "Drop it: draft a note to whoever asked"}]})
    if page == "end-of-day" and len(questions) < 2:
        questions.append({"kind": "unasked_work", "text": "What did you do today that nobody asked for?"})

    first = focus[0] if focus else (mine[0] if mine else None)
    late_n = sum(1 for i in mine if i.get("due") and i["due"][:10] < today)
    today_n = sum(1 for i in mine if i.get("due") and i["due"][:10] == today)
    if page == "good-morning":
        if d.get("first_line"):
            lead = f"Start with {d['first_line']}{_end(d['first_line'])}"
        elif first:
            lead = f"First: {first['title']}{_end(first['title'])}" + (f" {_cap(first['why_first'])}." if first.get("why_first") else "")
        else:
            lead = "Nothing needs you this morning."
    elif page == "due-outs":
        if not late_n and not today_n:
            if first:
                when = f" ({first['due'][5:10].replace('-', '/', 1)})" if first.get("due") else ""
                lead = f"Nothing is due today or overdue. Next: {first['title']}{when}."
            else:
                lead = "Nothing is on your list."
        else:
            lead = f"{today_n} due today, {f'{late_n} overdue' if late_n else 'nothing overdue'}. First: {first['title']}" + (f"; {first['blocking']} is blocked on you" if first.get("blocking") else "") + "."
    else:
        n = len(done_today)
        lead = f"{f'{n} done today' if n else 'Nothing marked done today'}."
        if d.get("tomorrow"):
            lead += f" Tomorrow starts with {_low(d['tomorrow'])}{_end(d['tomorrow'])}"
    out = {"lead": lead, "counts": counts, "focus": focus, "working": working, "questions": questions[:2], "folds": folds, "done_today": done_today}
    if opportunity:
        out["opportunity"] = opportunity
    return out
