"""Decisions behind the brag sheet and the episode page; same answers as Marginalia's
src/agent/viz/careerPlan.ts (both read career_plan_cases.json).

Brag sheet: evidence per goal by week, quiet goals (4+ weeks with nothing), one question for the
quietest goal without a target, where entries came from (copied-only entries never count).
Episode: claims to back (superlatives and firsts; size words with no number)."""
import re
from datetime import date, timedelta


def _d(s):
    return date.fromisoformat(str(s)[:10])


def sunday_of(s):
    d = _d(s)
    return (d - timedelta(days=(d.weekday() + 1) % 7)).isoformat()


def plan_brag(entries, goals, today, weeks_back=8):
    kept = [e for e in entries if e.get("lane") != "copied"]
    last = _d(sunday_of(today))
    weeks = [(last - timedelta(weeks=weeks_back - 1 - k)).isoformat() for k in range(weeks_back)]
    rows = []
    for g in goals:
        if g.get("done"):
            continue
        mine = [e for e in kept if e.get("goal") == g["id"]]
        counts = [sum(1 for e in mine if sunday_of(e["date"]) == w) for w in weeks]
        dates = sorted([e["date"][:10] for e in mine] + ([g["last_evidence"][:10]] if g.get("last_evidence") else []))
        quiet_weeks = (_d(today) - _d(dates[-1])).days // 7 if dates else weeks_back
        rows.append({"goal": g["id"], "counts": counts, "quiet_weeks": quiet_weeks, "quiet": quiet_weeks >= 4})
    quiet = [r["goal"] for r in rows if r["quiet"]]
    targets = {g["id"]: g.get("target") for g in goals}
    ask = sorted([r for r in rows if r["quiet"] and not targets.get(r["goal"])], key=lambda r: (-r["quiet_weeks"], r["goal"]))
    out = {"weeks": weeks, "goals": rows, "quiet": quiet,
           "origin": {"own": sum(1 for e in kept if e.get("lane") != "team"), "team": sum(1 for e in kept if e.get("lane") == "team"),
                      "left_out_copied": len(entries) - len(kept)}}
    if ask:
        a = ask[0]
        span = f"{weeks_back} weeks or more" if a["quiet_weeks"] >= weeks_back else f"{a['quiet_weeks']} weeks"
        out["question"] = {"goal": a["goal"], "text": f"{a['goal']} has been quiet for {span}. What would count as evidence by the end of the quarter?"}
    return out


SUPERLATIVE = re.compile(r"\b(never before|for the first time|first[- ]ever|the first|the only|only one|unprecedented|best[- ]ever|record[- ]breaking)\b", re.I)
VAGUE_SIZE = re.compile(r"\b(more|less|fewer|faster|greater|significant(?:ly)?|substantial(?:ly)?|dramatic(?:ally)?|greatly|major)\b", re.I)


def claims_to_back(texts, listed=()):
    found = []
    for sentence in [s.strip() for s in re.split(r"(?<=[.!?])\s+", " ".join(texts)) if s.strip()]:
        if SUPERLATIVE.search(sentence):
            found.append({"claim": sentence, "needs": "a source that says so, or softer wording"})
        elif VAGUE_SIZE.search(sentence) and not re.search(r"\d", sentence):
            found.append({"claim": sentence, "needs": "the number, or softer wording"})

    def norm(s):
        return re.sub(r"[^a-z0-9 ]", "", s.lower()).strip()
    allc = [dict(c) for c in listed]
    for f in found:
        if not any(norm(f["claim"]) in norm(c["claim"]) or norm(c["claim"]) in norm(f["claim"]) for c in allc):
            allc.append(f)
    return {"open": [c for c in allc if not (c.get("answer") or "").strip()], "answered": [c for c in allc if (c.get("answer") or "").strip()]}


def align_timeline(items, goals=(), competencies=()):
    """Timeline aligned to goals and competencies only when given; shown only when confirmed."""
    kept = [i for i in items if i.get("lane") != "copied"]
    goal_ids = {g["id"] for g in goals}
    comp_ids = {c["id"] for c in competencies}

    def row(id_, kind, hits):
        dates = sorted(h["date"][:10] for h in hits)
        r = {"id": id_, "kind": kind, "shown": sum(1 for h in hits if h.get("confirmed")), "to_confirm": sum(1 for h in hits if not h.get("confirmed"))}
        if dates:
            r["latest"] = dates[-1]
        return r
    rows = [row(g["id"], "goal", [i for i in kept if i.get("goal") == g["id"]]) for g in goals] + \
           [row(c["id"], "competency", [i for i in kept if c["id"] in (i.get("competencies") or [])]) for c in competencies]
    unmatched = sum(1 for i in kept if not (i.get("goal") in goal_ids) and not any(c in comp_ids for c in i.get("competencies") or []))
    return {"rows": rows, "unmatched": unmatched, "left_out_copied": len(items) - len(kept)}
