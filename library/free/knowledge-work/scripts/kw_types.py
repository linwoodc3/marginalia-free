"""Typed pages for kw_render.py beyond the original eight: the meeting, reading and role pages.

Each adapter turns a typed page's `data` into sections of ordinary blocks and writes the lead.
Field names match Marginalia's builders (marginalia/src/agent/viz/*Artifacts.ts), so one page spec
renders the same in either host.

Written for a busy reader who did not ask for a page: the lead is one thing to do, rows that need
them carry a verb (Done, Move date, Hand off, Add to my list, Copy), and everything else folds.
`R` is kw_render itself, passed in so this module never imports it (it may be running as __main__).
"""
from __future__ import annotations


def _sec(heading, blocks, needs=False, **kw):
    blocks = [b for b in blocks if b]
    return {"heading": heading, "needs_reader": needs, "blocks": blocks, **kw} if blocks else None


def _list(items, R):
    items = [i for i in R.as_list(items) if i not in (None, "")]
    return {"kind": "list", "items": [i if isinstance(i, str) else (i.get("text") or i.get("question") or i.get("label") or "") for i in items]} if items else None


def _acts(items, R, **defaults):
    rows = []
    for it in R.as_list(items):
        if isinstance(it, str):
            it = {"text": it}
        if not isinstance(it, dict) or not (it.get("text") or it.get("title")):
            continue
        rows.append({**defaults, **it, "text": it.get("text") or it.get("title")})
    return {"kind": "actions", "items": rows} if rows else None


def _draft(label, text, to="", subject="", mail=False):
    return {"kind": "draft", "label": label, "text": text, "to": to, "subject": subject, "mail": mail} if str(text or "").strip() else None


def _first_open(items, R, ref):
    order = ["overdue", "due_today", "blocked", "open", "waiting"]
    live = [i for i in items if R.action_state(i, ref) in order]
    live.sort(key=lambda i: (order.index(R.action_state(i, ref)), R.parse_date(i.get("due")) or R.dt.date.max))
    return live[0] if live else None


def _when(item, R, ref):
    due = R.parse_date(item.get("due"))
    if not due:
        return ""
    st = R.action_state(item, ref)
    return " (overdue)" if st == "overdue" else " (due today)" if st == "due_today" else f" (by {R.fmt_date(due, ref)})"


# ---------------------------------------------------------------- the core tasks
def meeting_prep(d, R, ref):
    """Two minutes before a meeting: what to get out of it, what to say, what is missing, what you owe the room."""
    secs = []
    dn = d.get("decision_needed") or {}
    if isinstance(dn, str):
        dn = {"ask": dn}
    goal = d.get("purpose") or d.get("goal") or ""
    if dn.get("ask"):
        secs.append(_sec("Decision in the room", [{"kind": "callout", "tone": "flag", "text": dn["ask"].rstrip(".") + "."
                         + (f" Decided by {dn['owner']}." if dn.get("owner") else "") + (f" Needed by {R.fmt_date(dn['by'], ref)}." if dn.get("by") else "")}], True))
    pre = [p for p in R.as_list(d.get("pre_reads")) if isinstance(p, dict)]
    missing = [p for p in pre if p.get("status") == "not_arrived"]
    if pre:
        secs.append(_sec("Pre-reads", [{"kind": "table", "columns": ["Read", "Status"],
                         "rows": [[f"[{p.get('label', 'Pre-read')}]({p['href']})" if p.get("href") else p.get("label", "Pre-read"),
                                   {"ready": "Ready", "not_arrived": "Not arrived yet", "none": "None sent"}.get(p.get("status"), p.get("status", ""))] for p in pre],
                         "flag_rows": [i for i, p in enumerate(pre) if p.get("status") == "not_arrived"]}], bool(missing)))
    owe = _acts(d.get("open_items") or d.get("you_owe"), R)
    if owe:
        secs.append(_sec("What you owe people in the room", [owe], any(R.action_state(i, ref) in ("overdue", "due_today") for i in owe["items"])))
    say = [x for x in R.as_list(d.get("bring")) + R.as_list(d.get("say")) if x]
    ask = R.as_list(d.get("ask_them") or d.get("questions"))
    talk = "\n".join([f"- {x if isinstance(x, str) else x.get('text', '')}" for x in say] + [f"- Ask: {x if isinstance(x, str) else x.get('text', '')}" for x in ask])
    if talk:
        secs.append(_sec("Your talking points", [_draft("Talking points", talk.replace("- ", "• "))], True))
    who = [w for w in R.as_list(d.get("with")) if w]
    if who:
        secs.append(_sec("Who is there", [_list([w if isinstance(w, str) else w.get("name", "") + (f", {w['role']}" if w.get("role") else "") + (f": {w['note']}" if w.get("note") else "") for w in who], R)]))
    secs.append(_sec("Background", [_list(d.get("context"), R)]))
    unknowns = [dict(u, kind="unknown") for u in R.as_list(d.get("unknowns")) if isinstance(u, dict) and u.get("question")]
    if unknowns:
        secs.append(_sec("Not known", unknowns, True))
    first = dn.get("ask") and f"Go in to get a decision: {dn['ask'].rstrip('.')}." or (f"Goal: {goal.rstrip('.')}." if goal else "")
    if missing:
        first = (first + " " if first else "") + f"Pre-read not arrived: {missing[0].get('label', 'pre-read')}."
    late = owe and _first_open(owe["items"], R, ref)
    if late and R.action_state(late, ref) in ("overdue", "due_today"):
        first = (first + " " if first else "") + f"You owe: {late['text'].rstrip('.')}{_when(late, R, ref)}."
    meta = " · ".join(x for x in [d.get("when") and R.fmt_date(d["when"], ref) + (f" {d['when'][11:16]}" if len(str(d.get("when"))) > 11 else ""), d.get("where")] if x)
    return secs, first or "Nothing to prepare beyond the talking points below.", {"kicker": "Meeting prep" + (f" · {meta}" if meta else ""), "title": d.get("meeting")}


def meeting_close(d, R, ref):
    """Right after a meeting: decisions as said, actions you can add to your list, a follow-up you can send."""
    secs = []
    decisions = [x for x in R.as_list(d.get("decisions")) if x]
    if decisions:
        secs.append(_sec("Decided", [_list([x if isinstance(x, str) else f"**{x.get('decision', '')}**" + (f" (decided by {x['decided_by']})" if x.get("decided_by") else "")
                         + (f". Basis: {x['basis']}" if x.get("basis") else "") for x in decisions], R)], False, open=True))
    acts = _acts(d.get("actions"), R)
    if acts:
        mine = [i for i in acts["items"] if str(i.get("owner", "")).lower() in ("you", "me", "")]
        secs.append(_sec("Actions", [acts], True, preview=f"{len(mine)} yours, {len(acts['items']) - len(mine)} others'"))
    fu = d.get("follow_up") or {}
    if isinstance(fu, str):
        fu = {"body": fu}
    if fu.get("body"):
        secs.append(_sec("Follow-up to send", [_draft("Follow-up email", fu["body"], fu.get("to", ""), fu.get("subject") or f"Follow-up: {d.get('meeting', 'our meeting')}", True)], True))
    secs.append(_sec("Still open", [_list(d.get("open_questions"), R)], bool(R.as_list(d.get("open_questions")))))
    secs.append(_sec("Parked", [_list(d.get("parked"), R)]))
    secs.append(_sec("Not in the notes", [_list(d.get("not_captured"), R)]))
    n = len(acts["items"]) if acts else 0
    lead = (f"{len(decisions)} decision{'s' if len(decisions) != 1 else ''} and {n} action{'s' if n != 1 else ''}. "
            + ("Add the actions to your list, then send the follow-up." if n and fu.get("body") else "Add the actions to your list." if n else "Send the follow-up." if fu.get("body") else ""))
    return secs, lead.strip(), {"kicker": "After the meeting" + (f" · {R.fmt_date(d['held_on'], ref)}" if d.get("held_on") else ""), "title": d.get("meeting")}


def reading_brief(d, R, ref):
    """A document someone sent you: what it asks of you and by when, the few points that matter, questions back."""
    doc = d.get("document") or {}
    if isinstance(doc, str):
        doc = {"title": doc}
    secs = []
    asks = _acts(d.get("asks"), R, counterparty=doc.get("from", ""))
    if asks:
        for it in asks["items"]:
            if it.get("where") and not it.get("source"):
                it["source"] = it["where"]
        secs.append(_sec("What it asks of you", [asks], True))
    says = [x for x in R.as_list(d.get("says")) if x]
    if says:
        secs.append(_sec("What it says", [_list([x if isinstance(x, str) else x.get("point", "") + (f" ({x['where']})" if x.get("where") else "") for x in says[:5]], R)], not asks, open=True,
                         preview=f"{min(len(says), 5)} points"))
    changed = [x for x in R.as_list(d.get("changed")) if x]
    if changed:
        secs.append(_sec("Changed since the last version", [_list([x if isinstance(x, str) else x.get("what", "") + (f" ({x['where']})" if x.get("where") else "") for x in changed], R)], True))
    qs = [x if isinstance(x, str) else x.get("text", "") for x in R.as_list(d.get("questions")) if x]
    if qs:
        secs.append(_sec("Questions to send back", [_draft("Questions", "\n".join(f"{i + 1}. {q}" for i, q in enumerate(qs)), doc.get("from_email", ""), f"Questions on {doc.get('title', 'your document')}", True)]))
    if d.get("deadlines"):
        secs.append(_sec("Dates in it", [{"kind": "calendar", "items": [{**x, "kind": x.get("kind") if x.get("kind") in R.CAL_KINDS else "due"} for x in R.as_list(d["deadlines"]) if isinstance(x, dict) and R.parse_date(x.get("date"))]}]))
    secs.append(_sec("Unclear or missing", [_list(d.get("unclear"), R)], bool(R.as_list(d.get("unclear")))))
    cov = d.get("coverage") or {}
    if cov.get("not_read"):
        secs.append(_sec("Not read", [{"kind": "callout", "tone": "flag", "text": f"Not read: {cov['not_read']}. Anything asked there is not on this page."}], True))
    first = asks and _first_open(asks["items"], R, ref)
    if first:
        lead = f"It asks you to {first['text'][0].lower() + first['text'][1:]}".rstrip(".") + _when(first, R, ref) + "."
        if len(asks["items"]) > 1:
            lead += f" {len(asks['items']) - 1} more ask{'s' if len(asks['items']) > 2 else ''} below."
    else:
        lead = d.get("bottom_line") or "It asks nothing of you."
        if not d.get("bottom_line"):
            lead += " Points worth knowing are below."
    meta = " · ".join(x for x in [f"from {doc['from']}" if doc.get("from") else "", R.fmt_date(doc["received"], ref) if doc.get("received") else "", doc.get("version", "")] if x)
    title = d.get("title") or (f"[{doc['title']}]({doc['href']})" if doc.get("href") and doc.get("title") else doc.get("title"))
    extra = {"kicker": "Reading brief" + (f" · {meta}" if meta else ""), "title": title}
    if d.get("bottom_line") and first:
        extra["also"] = [d["bottom_line"]]
    return secs, lead, extra


# ---------------------------------------------------------------- frame and loop
def frame(d, R, ref):
    rows = [[k.replace("_", " ").capitalize(), ", ".join(map(str, d[k])) if isinstance(d[k], list) else str(d[k])]
            for k in ("purpose", "audience", "outcome", "horizon", "evidence_standard", "constraints", "authorities", "definition_of_done") if d.get(k)]
    secs = [_sec("The job", [{"kind": "table", "columns": ["", ""], "rows": rows}] if rows else [], open=True),
            _sec("Assumptions", [_list(d.get("assumptions"), R)]),
            _sec("Unknowns", [_list(d.get("unknowns"), R)], bool(R.as_list(d.get("unknowns"))))]
    return secs, f"Done means: {d['definition_of_done']}" if d.get("definition_of_done") else "Frame for the work.", {}


def loop_state(d, R, ref):
    secs = [_sec("Next", [{"kind": "callout", "tone": "flag", "text": d["next_action"]}] if d.get("next_action") else [], True),
            _sec("Open", [_acts(d.get("actions"), R), _list(d.get("open"), R)], bool(d.get("open") or d.get("actions"))),
            _sec("Stale", [_list(d.get("stale"), R)], bool(d.get("stale"))),
            _sec("Specialist work", [{"kind": "table", "columns": ["What", "By", "Status"], "rows": [[w.get("what", ""), w.get("by", ""), w.get("status", "")] for w in R.as_list(d.get("specialist_work")) if isinstance(w, dict)]}] if d.get("specialist_work") else []),
            _sec("Done", [_list(d.get("done"), R)])]
    return secs, f"Next: {d['next_action']}" if d.get("next_action") else "No next action recorded.", {"kicker": f"Work in progress · {d.get('stage', '')}".rstrip(" ·")}


# ---------------------------------------------------------------- executive assistant pages
def day_ahead_brief(d, R, ref):
    secs = []
    meetings = [m for m in R.as_list(d.get("meetings")) if isinstance(m, dict)]
    need = [m for m in meetings if m.get("decision") or (m.get("pre_read") or {}).get("status") == "not_arrived"]
    if meetings:
        secs.append(_sec("The day at a glance", [{"kind": "calendar", "view": "day", "views": ["day"], "items": [
            {"date": str(d.get("date") or ref.isoformat())[:10], "label": m.get("title", ""), "kind": "meeting", "start": m.get("start"), "end": m.get("end"),
             "flag": m in need, "note": f"Decide: {m['decision']}" if m.get("decision") else m.get("you_need_to", "")} for m in meetings]}], open=True))
        rows = [[f"{m.get('start', '')}" + (f"–{m['end']}" if m.get("end") else ""), m.get("title", ""),
                 " ".join(x for x in [f"Decide {m['decision']}." if m.get("decision") else "", m.get("you_need_to", ""), "Pre-read not arrived." if (m.get("pre_read") or {}).get("status") == "not_arrived" else ""] if x)]
                for m in meetings]
        secs.append(_sec("Meetings", [{"kind": "table", "columns": ["When", "Meeting", "You need to"], "rows": rows, "flag_rows": [i for i, m in enumerate(meetings) if m in need]}], bool(need), open=True))
    todo = [t for t in R.as_list(d.get("to_do")) if t]
    if todo:
        secs.append(_sec("To do today", [_acts([t if isinstance(t, str) else {"text": t.get("text", "") + (f" (for {t['meeting']})" if t.get("meeting") else ""), "status": "due_today" if t.get("urgent") else None, "source": t.get("detail", "")} for t in todo], R)], True))
    for u in R.as_list(d.get("unknowns")):
        if isinstance(u, dict) and u.get("question"):
            secs.append(_sec("Not known", [{"kind": "unknown", "question": u["question"], "would_settle": u.get("detail", "")}], True))
    if d.get("logistics"):
        secs.append(_sec("Logistics", [{"kind": "table", "columns": ["", ""], "rows": [[x.get("label", ""), x.get("value", "")] for x in R.as_list(d["logistics"]) if isinstance(x, dict)]}]))
    nd = d.get("next_day") or {}
    if nd.get("items") or nd.get("summary"):
        secs.append(_sec(nd.get("label") or "Tomorrow", [{"kind": "text", "text": nd["summary"]} if nd.get("summary") else None, _list(nd.get("items"), R)]))
    first = need[0] if need else None
    lead = (f"{first.get('start', '')} {first.get('title', '')}: " + (f"{d.get('executive', 'you')} decides {first['decision']}." if first.get("decision") else "the pre-read has not arrived.")) if first else \
           (f"{len(meetings)} meeting{'s' if len(meetings) != 1 else ''}; nothing to decide." if meetings else "No meetings.")
    return secs, lead.strip(), {"kicker": f"Day ahead · {d.get('executive', '')}".rstrip(" ·"), "title": d.get("title") or f"{R.fmt_date(d.get('date'), ref) or 'The day'} for {d.get('executive', 'you')}"}


def scheduling_queue(d, R, ref):
    req = [r for r in R.as_list(d.get("requests")) if isinstance(r, dict)]
    secs = [_sec("Needs a yes or no", [_acts([{"text": f"{r.get('request', '')} (from {r.get('from', '?')})", "due": r.get("answer_by"), "source": r.get("suggestion") and f"Suggest: {r['suggestion']}"} for r in req], R)], True),
            _sec("Conflicts", [{"kind": "table", "columns": ["When", "What", "Suggestion", "Who handles"], "rows": [[c.get("when", ""), c.get("what", ""), c.get("suggestion", ""), c.get("handler", "")] for c in R.as_list(d.get("conflicts")) if isinstance(c, dict)]}] if d.get("conflicts") else [], True),
            _sec("Holds", [_acts([{"text": h.get("hold", "") + (f" for {h['for']}" if h.get("for") else ""), "due": h.get("expires"), "source": h.get("plan", "")} for h in R.as_list(d.get("holds")) if isinstance(h, dict)], R)]),
            _sec("I'll settle these", [_list(d.get("settling"), R)]), _sec("Scheduled", [_list(d.get("scheduled"), R)])]
    return secs, f"{len(req)} request{'s' if len(req) != 1 else ''} need{'s' if len(req) == 1 else ''} a yes or no." + (f" First: {req[0].get('request')}." if req else "") if req else "Nothing needs a yes or no.", {"kicker": f"Scheduling · {d.get('executive', '')}".rstrip(" ·")}


def delegated_inbox(d, R, ref):
    cov = d.get("coverage") or {}
    need = [x for x in R.as_list(d.get("needs_executive")) if isinstance(x, dict)]
    src = lambda x: "; ".join(f"{s.get('subject', '')} ({s.get('sender', '')})" for s in R.as_list(x.get("sources")) if isinstance(s, dict))
    secs = [_sec("Only you can do these", [_acts([{"text": x.get("text", ""), "due": x.get("by"), "source": " · ".join(y for y in [x.get("why", ""), src(x)] if y)} for x in need], R)], True)]
    for dr in R.as_list(d.get("drafts")):
        if isinstance(dr, dict):
            secs.append(_sec(f"Draft reply: {dr.get('text', '')}", [_draft("Reply", dr.get("draft", ""), (R.as_list(dr.get("sources")) or [{}])[0].get("sender", "") if R.as_list(dr.get("sources")) else "", "", True), {"kind": "text", "text": f"From: {src(dr)}"} if src(dr) else None], True))
    secs += [_sec("Handling it", [{"kind": "table", "columns": ["Email", "From", "What I'm doing"], "rows": [[h.get("email", ""), h.get("from", ""), h.get("action", "")] for h in R.as_list(d.get("handling")) if isinstance(h, dict)]}] if d.get("handling") else []),
             _sec("For your information", [_list([f.get("text", "") if isinstance(f, dict) else f for f in R.as_list(d.get("fyi"))], R)])]
    if cov and cov.get("complete") is False:
        secs.append(_sec("Not read", [{"kind": "callout", "tone": "flag", "text": "The inbox was not fully read" + (f": {'; '.join(R.as_list(cov.get('gaps')))}" if cov.get("gaps") else "") + ". Nothing was sent."}], True))
    lead = (f"{len(need)} need{'s' if len(need) == 1 else ''} you. First: {need[0].get('text', '')}" if need else "Nothing needs you" + (" in what was read." if cov.get("complete") is False else ".")) + " Nothing was sent."
    return secs, lead, {"kicker": f"Inbox · {d.get('executive', '')}" + (f" · read {cov['read']}" if cov.get("read") else "")}


def commitments_ledger(d, R, ref):
    def rows(items, who_key, label):
        return _acts([{**x, "text": x.get("text", "") + (f" ({label} {x[who_key]})" if x.get(who_key) else ""), "status": "done" if x.get("done") else x.get("status"),
                       "source": " · ".join(y for y in [x.get("made_in", ""), x.get("due_text", "") if not x.get("due") else "", "inferred from wording" if x.get("inferred") else ""] if y)}
                      for x in R.as_list(items) if isinstance(x, dict)], R)
    by, to = rows(d.get("owed_by"), "to", "to"), rows(d.get("owed_to"), "from", "from")
    secs = [_sec(f"{d.get('executive', 'You')} owe" + ("s" if d.get("executive") else ""), [by], bool(by and _first_open(by["items"], R, ref))),
            _sec("Owed to " + d.get("executive", "you"), [to]), _sec("How this list was built", [_list(d.get("method"), R)])]
    first = by and _first_open(by["items"], R, ref)
    return secs, (f"First: {first['text']}{_when(first, R, ref)}." if first else "Nothing owed is open."), {"kicker": "Commitments"}


def trip_itinerary(d, R, ref):
    secs, unconfirmed = [], []
    for day in R.as_list(d.get("days")):
        if not isinstance(day, dict):
            continue
        items = [i for i in R.as_list(day.get("items")) if isinstance(i, dict)]
        bad = [n for n, i in enumerate(items) if i.get("status") not in (None, "confirmed")]
        unconfirmed += [items[n] for n in bad]
        secs.append(_sec(R.fmt_date(day.get("date"), ref) or "Day", [{"kind": "table", "columns": ["Time", "What", "Status", "Note"],
                         "rows": [[i.get("time", ""), i.get("what", "") + (f" (conf. {i['confirmation']})" if i.get("confirmation") else ""), str(i.get("status", "")).replace("_", " "), i.get("note", "")] for i in items], "flag_rows": bad}], bool(bad), open=True))
    cal = [{"date": str(day.get("date"))[:10], "label": i.get("what", ""), "kind": "other", "start": i.get("time"), "flag": i.get("status") not in (None, "confirmed"),
            "note": str(i.get("status", "")).replace("_", " ") if i.get("status") not in (None, "confirmed") else i.get("confirmation", "")}
           for day in R.as_list(d.get("days")) if isinstance(day, dict) and R.parse_date(day.get("date")) for i in R.as_list(day.get("items")) if isinstance(i, dict)]
    if cal:
        secs.insert(0, _sec("Trip at a glance", [{"kind": "calendar", "start": cal[0]["date"], "items": cal}], open=True))
    secs += [_sec("Contacts", [{"kind": "table", "columns": ["Who", "Role", "Phone"], "rows": [[c.get("who", ""), c.get("role", ""), c.get("phone", "")] for c in R.as_list(d.get("contacts")) if isinstance(c, dict)]}] if d.get("contacts") else []),
             _sec("If something goes wrong", [_list(d.get("fallbacks"), R)]), _sec("Bring", [_list(d.get("bring"), R)])]
    lead = f"{len(unconfirmed)} not confirmed. First: {unconfirmed[0].get('what', '')}." if unconfirmed else "Everything is confirmed."
    return secs, lead, {"kicker": f"Trip · {d.get('traveller', '')}".rstrip(" ·"), "title": d.get("title") or f"Trip to {d.get('destination', '')}"}


def stakeholder_card(d, R, ref):
    items = [i for i in R.as_list(d.get("open_items")) if isinstance(i, dict)]
    ours = [i for i in items if i.get("waiting_on") == "us"]
    secs = [_sec("We owe them", [_acts([{**i, "source": f"since {R.fmt_date(i['since'], ref)}" if i.get("since") else ""} for i in ours], R)], bool(ours)),
            _sec("They owe us", [_acts([i for i in items if i.get("waiting_on") == "them"], R)]),
            _sec("Who they are", [{"kind": "table", "columns": ["", "", "Source"], "rows": [[w.get("label", ""), w.get("value", ""), w.get("source", "")] for w in R.as_list(d.get("who")) if isinstance(w, dict)]}] if d.get("who") else [], open=True),
            _sec("What they told us", [_list([t.get("text", "") + (f" ({t['source']})" if t.get("source") else "") if isinstance(t, dict) else t for t in R.as_list(d.get("told_us"))], R)]),
            _sec("History", [{"kind": "timeline", "items": [{"date": h.get("date"), "label": h.get("what", "")} for h in R.as_list(d.get("history")) if isinstance(h, dict) and R.parse_date(h.get("date"))]}] if d.get("history") else [])]
    for u in R.as_list(d.get("unknowns")):
        if isinstance(u, dict) and u.get("question"):
            secs.append(_sec("Not known", [{"kind": "unknown", "question": u["question"], "would_settle": u.get("detail", "")}], True))
    return secs, f"We owe {d.get('person', 'them')}: {ours[0].get('text', '')}." if ours else f"Nothing owed to {d.get('person', 'them')}.", {"kicker": "Before you meet" + (f" · {d['occasion']}" if d.get("occasion") else ""), "title": d.get("person")}


# ---------------------------------------------------------------- reporting and team pages
def upward_report(d, R, ref):
    asks = [a for a in R.as_list(d.get("asks")) if isinstance(a, dict)]
    secs = [_sec("What I need from you", [_list([f"**{a.get('text', '')}**" + (f" (by {R.fmt_date(a['by'], ref)})" if a.get("by") else "") + (f": {a['why']}" if a.get("why") else "") for a in asks], R)] if asks else
                 [{"kind": "text", "text": "Nothing. No decisions or support needed this period."}], bool(asks)),
            _sec("Risks", [{"kind": "table", "columns": ["Risk", "Impact", "What I'm doing"], "rows": [[r.get("text", ""), r.get("impact", ""), r.get("mitigation", "")] for r in R.as_list(d.get("risks")) if isinstance(r, dict)]}] if d.get("risks") else [], bool(d.get("risks"))),
            _sec("Results", [_list([r.get("text", "") + (f": {r['impact']}" if r.get("impact") else "") + (f" ({r['measure']})" if r.get("measure") else "") if isinstance(r, dict) else r for r in R.as_list(d.get("results"))], R)], open=True),
            _sec("What I said I'd do", [{"kind": "people", "items": [{"name": c.get("text", ""), "status": {"done": "done", "partly_done": "at_risk", "slipped": "off_track", "dropped": "off_track"}.get(c.get("status"), "open"), "note": c.get("note", "")} for c in R.as_list(d.get("commitments")) if isinstance(c, dict)]}] if d.get("commitments") else []),
            _sec("Next period", [_acts([{"text": f.get("text", ""), "due": f.get("by")} if isinstance(f, dict) else f for f in R.as_list(d.get("focus_next"))], R)]),
            _sec("Themes", [_list(d.get("themes"), R)]), _sec("Development", [_list(d.get("development"), R)]), _sec("People", [_list(d.get("people_highlights"), R)])]
    return secs, d.get("headline") or "Status for the period below.", {"kicker": "Report up" + (f" · to {d['to']}" if d.get("to") else "") + (f" · {d['period']}" if d.get("period") else "")}


def one_on_one(d, R, ref):
    talk = [t for t in R.as_list(d.get("talk_about")) if t][:5]
    fu = _acts(d.get("follow_ups"), R)
    secs = [_sec("Talk about", [_list([t if isinstance(t, str) else f"**{t.get('text', '')}**" + (f": {t['why']}" if t.get("why") else "") for t in talk], R)], True),
            _sec("Ask them", [_list(d.get("ask_them"), R)], True),
            _sec("Follow-ups", [fu], bool(fu and _first_open(fu["items"], R, ref))),
            _sec("Objectives", [{"kind": "table", "columns": ["Objective", "Progress"], "rows": [[o.get("objective", ""), o.get("progress", "")] for o in R.as_list(d.get("objectives")) if isinstance(o, dict)]}] if d.get("objectives") else []),
            _sec("Recent notes", [_list(d.get("recent_notes"), R)])]
    first = talk[0] if talk else None
    return secs, f"Start with: {first if isinstance(first, str) else first.get('text', '')}" if first else "No agenda items yet.", {"kicker": f"One-on-one · {d.get('person', '')}".rstrip(" ·") + (f" · {R.fmt_date(d['date'], ref)}" if d.get("date") else "")}


STAGES = [("waiting_on_me", "Waiting on you", True), ("blocked", "Blocked", True), ("waiting_on_others", "Waiting on others", False), ("in_review", "In review", False),
          ("in_progress", "In progress", False), ("not_started", "Not started", False), ("done", "Done", False)]


def production_tracker(d, R, ref):
    items = [i for i in R.as_list(d.get("items")) if isinstance(i, dict)]
    secs = []
    for key, label, needs in STAGES:
        group = [i for i in items if i.get("stage") == key]
        if group:
            secs.append(_sec(label, [_acts([{**i, "text": i.get("title", ""), "done": key == "done", "status": "blocked" if key == "blocked" else "waiting" if key == "waiting_on_others" else None,
                                             "source": " · ".join(x for x in [f"you owe: {i['what_i_owe']}" if i.get("what_i_owe") else "", f"waiting on {i['waiting_on']}" if i.get("waiting_on") else "",
                                                                             f"since {R.fmt_date(i['waiting_since'], ref)}" if i.get("waiting_since") else ""] if x)} for i in group], R)], needs))
    secs.append(_sec("Owed upward", [_acts([{"text": o.get("text", ""), "due": o.get("by"), "owner": o.get("owner", "")} for o in R.as_list(d.get("owe_up")) if isinstance(o, dict)], R)], bool(d.get("owe_up"))))
    mine = [i for i in items if i.get("stage") == "waiting_on_me"]
    return secs, (f"{len(mine)} waiting on you. First: {mine[0].get('title', '')}" + (f" ({mine[0]['what_i_owe']})" if mine[0].get("what_i_owe") else "") + ".") if mine else "Nothing is waiting on you.", {"kicker": "Tracker" + (f" · {d['period']}" if d.get("period") else "")}


def team_goals(d, R, ref):
    goals = [g for g in R.as_list(d.get("goals")) if isinstance(g, dict)]
    secs = [_sec("Goals", [{"kind": "people", "items": [{"name": g.get("goal", ""), "status": g.get("status", "open"), "note": " · ".join(x for x in [g.get("progress", ""), f"measure: {g['measure']}" if g.get("measure") else ""] if x)} for g in goals]}], any(g.get("status") in ("at_risk", "off_track") for g in goals), open=True)]
    en = [{**e, "source": g.get("goal", "")} for g in goals for e in R.as_list(g.get("enablers")) if isinstance(e, dict)]
    secs.append(_sec("What you'll do to unblock them", [_acts(en, R)], bool(en)))
    risky = [g for g in goals if g.get("status") in ("at_risk", "off_track")]
    return secs, f"{len(risky)} at risk or off track. First: {risky[0].get('goal')}." if risky else "All goals on track or not started.", {"kicker": "Team goals" + (f" · {d['period']}" if d.get("period") else "")}


def team_overview(d, R, ref):
    # People rule: alphabetical, never ranked; counts of notes are not performance.
    people = sorted([p for p in R.as_list(d.get("people")) if isinstance(p, dict)], key=lambda p: str(p.get("name", "")).lower())
    cats = R.as_list(d.get("categories"))
    cats = [c if isinstance(c, str) else c.get("name", "") for c in cats]
    secs = [_sec("Follow-ups", [_acts(d.get("follow_ups"), R)], bool(d.get("follow_ups"))),
            _sec("No notes lately", [_list(d.get("quiet"), R)], bool(d.get("quiet"))),
            _sec("Notes on file", [{"kind": "table", "columns": ["Person", "Last note"] + cats, "caption": "Alphabetical. Notes on file, not a measure of performance.",
                                    "rows": [[p.get("name", ""), R.fmt_date(p.get("last_note"), ref)] + [str((p.get("notes_by_category") or {}).get(c, "")) for c in cats] for p in people]}] if people else []),
            _sec("Suggestions", [_list([s.get("text", "") + (f" (basis: {s['basis']})" if s.get("basis") else "") if isinstance(s, dict) else s for s in R.as_list(d.get("suggestions"))], R)])]
    return secs, f"{len(R.as_list(d.get('quiet')))} people have no recent notes." if d.get("quiet") else "Notes are current for everyone.", {"kicker": "Team" + (f" · {d['period']}" if d.get("period") else "")}


def _support_text(s):
    if isinstance(s, str):
        return s
    return s.get("text", "") + (f" (based on: {s['why']})" if s.get("why") else "")


def managers_overview(d, R, ref):
    ms = sorted([m for m in R.as_list(d.get("managers")) if isinstance(m, dict)], key=lambda m: str(m.get("name", "")).lower())
    asks = [(m, a) for m in ms for a in R.as_list(m.get("asks"))]
    secs = [_sec("Asks from your managers", [_list([f"{m.get('name')}: {a if isinstance(a, str) else a.get('text', '')}" for m, a in asks], R)], bool(asks)),
            _sec("Risks", [_list([f"{m.get('name')}: {r if isinstance(r, str) else r.get('text', '')}" for m in ms for r in R.as_list(m.get("risks"))], R)]),
            _sec("Support you could give each manager (suggested)", [_list([f"{m.get('name')}: {_support_text(s)}" for m in ms for s in R.as_list(m.get("support_for_manager"))], R)]),
            _sec("Wins", [_list([f"{m.get('name')}: {w if isinstance(w, str) else w.get('text', '')}" for m in ms for w in R.as_list(m.get("wins"))], R)]),
            _sec("Follow-ups with your managers", [_acts([{**f, "text": f"{f.get('text', '')} ({m.get('name')})"} if isinstance(f, dict) else f"{f} ({m.get('name')})" for m in ms for f in R.as_list(m.get("follow_ups"))], R)]),
            _sec("Across teams", [_list(d.get("cross_team"), R)])]
    # Questions for a manager about their own ratings, never a change or a ranking; the bench starts from roles.
    cons = [c for c in R.as_list(d.get("consistency")) if isinstance(c, dict)]
    if cons:
        secs.append(_sec("Questions before ratings are final", [
            {"kind": "table", "columns": ["Manager", "What the record shows", "Ask"], "rows": [[c.get("manager", ""), c.get("flag", ""), c.get("question", "")] for c in cons],
             "caption": "Each is a question for that manager, not a change; the ratings stay theirs."}]))
    bench = [b for b in R.as_list(d.get("bench")) if isinstance(b, dict)]
    if bench:
        secs.append(_sec("Bench for critical roles", [
            {"kind": "table", "columns": ["Role", "Skills it needs", "Gap", "Next action", "Owner", "Due"], "rows": [[b.get("role", ""), b.get("skills", ""), b.get("gap", ""), b.get("action", ""), b.get("owner", ""), R.fmt_date(b.get("due"), ref) if b.get("due") else ""] for b in bench],
             "caption": "Roles first, not people. Readiness and succession choices are yours."}]))
    first = asks[0][1] if asks else None
    lead = (f"{len(asks)} ask{'s' if len(asks) != 1 else ''} from your managers {'needs' if len(asks) == 1 else 'need'} you. First: "
            f"{first if isinstance(first, str) else first.get('text', '')} ({asks[0][0].get('name')}).") if asks else "No asks from your managers need you this period."
    return secs, lead, {"kicker": "Managers"}


def org_brief(d, R, ref):
    dec = R.as_list(d.get("decisions_needed"))
    secs = [_sec("Decisions needed", [_list(dec, R)], bool(dec)),
            _sec("Change goals", [{"kind": "people", "items": [{"name": g.get("goal", ""), "status": g.get("status", "open"), "owner": g.get("owner", ""), "note": g.get("evidence", "")} for g in R.as_list(d.get("change_goals")) if isinstance(g, dict)]}] if d.get("change_goals") else []),
            _sec("Investments", [{"kind": "table", "columns": ["Option", "Expected", "Cost", "Basis"], "rows": [[i.get("option", ""), i.get("expected", ""), i.get("cost", ""), i.get("basis", "")] for i in R.as_list(d.get("investments")) if isinstance(i, dict)]}] if d.get("investments") else []),
            _sec("Risks", [_list([r if isinstance(r, str) else r.get("text", "") for r in R.as_list(d.get("risks"))], R)]),
            _sec("Themes", [_list(d.get("themes"), R)]), _sec("Capability gaps", [_list(d.get("capability_gaps"), R)])]
    first = dec[0] if dec else None
    return secs, f"Decide: {first if isinstance(first, str) else first.get('text', '')}" if first else "No decisions needed.", {"kicker": "Organization"}


def person_record(d, R, ref):
    notes = sorted([n for n in R.as_list(d.get("notes")) if isinstance(n, dict)], key=lambda n: str(n.get("date", "")), reverse=True)
    cats = [c for c in R.as_list(d.get("categories")) if isinstance(c, dict)]
    secs = [_sec("Follow-ups", [_acts(d.get("follow_ups"), R)], bool(d.get("follow_ups"))),
            _sec("Categories", [{"kind": "table", "columns": ["Category", "What it means", "Rating (yours)", "Why"], "rows": [[c.get("name", ""), c.get("definition", ""), c.get("rating", ""), c.get("rating_why", "")] for c in cats]}] if cats else []),
            _sec("Notes", [{"kind": "table", "columns": ["Date", "Category", "Note"], "rows": [[R.fmt_date(n.get("date"), ref), n.get("category", ""), n.get("text", "")] for n in notes]}] if notes else [], open=True),
            _sec("Objectives", [_list([o if isinstance(o, str) else o.get("objective", o.get("text", "")) for o in R.as_list(d.get("objectives"))], R)])]
    return secs, f"{len(notes)} note{'s' if len(notes) != 1 else ''} on file" + (f" for {d['period']}." if d.get("period") else "."), {"kicker": "Record", "title": d.get("person")}


def brag_sheet(d, R, ref):
    secs, lead, extra = _brag_core(d, R, ref)
    return secs + _brag_design(d, R, ref), lead, extra


def _brag_design(d, R, ref):
    """The design's additions, decided by career_plan.py (same as Marginalia's careerPlan.ts)."""
    import career_plan as P
    all_entries = [e for e in R.as_list(d.get("entries")) if isinstance(e, dict)]
    goals = [g for g in R.as_list(d.get("goals")) if isinstance(g, dict)]
    gl = [{"id": str(g.get("id")), "done": bool(g.get("done")), "last_evidence": g.get("last_evidence"), "target": g.get("target")} for g in goals if g.get("id")]
    bp = P.plan_brag([{"date": str(e.get("date")), "goal": e.get("goal"), "lane": e.get("lane")} for e in all_entries if e.get("date")], gl, ref.isoformat())
    out = []
    if bp["goals"] and all_entries:
        out.append(_sec("Evidence by week", [{"kind": "table", "columns": ["Goal"] + [R.fmt_date(R.parse_date(w), ref) for w in bp["weeks"]],
                                              "rows": [[g["goal"] + (f" · quiet {g['quiet_weeks']} weeks" if g["quiet"] else "")] + [str(n) if n else "·" for n in g["counts"]] for g in bp["goals"]],
                                              "flag_rows": [i for i, g in enumerate(bp["goals"]) if g["quiet"]]}], bool(bp["quiet"])))
    if bp.get("question"):
        out.append(_sec("Question", [{"kind": "callout", "text": bp["question"]["text"] + " Your answer sets which chances the morning page watches for. Answer in chat, or skip it."}], True))
    chances = [c for c in R.as_list(d.get("chances")) if isinstance(c, dict)]
    if chances:
        out.append(_sec("Chances in view" + (f" that serve {', '.join(bp['quiet'])}" if bp["quiet"] else ""), [{"kind": "items", "items": [
            {"id": c.get("id") or f"chance-{n + 1}", "title": c.get("title") or c.get("text", ""), "lane": c.get("lane") or "copied", "lane_reason": c.get("found_in"), "goal": c.get("goal"),
             "source": c.get("source"), "action": c.get("action"), **({"opportunity": {"time": c["time"], "evidence": c.get("evidence") or f"evidence for {c.get('goal') or 'a goal'}"}} if c.get("time") else {})}
            for n, c in enumerate(chances)]}]))
    timeline = [t for t in R.as_list(d.get("timeline")) if isinstance(t, dict) and t.get("date")]
    comps = [c if isinstance(c, dict) else {"id": c} for c in R.as_list(d.get("competencies"))]
    if timeline:
        al = P.align_timeline(timeline, [{"id": g["id"]} for g in gl if not g["done"]], comps)
        names = {c["id"]: c.get("name") or c["id"] for c in comps}
        blocks = []
        if al["rows"]:
            blocks.append({"kind": "table", "columns": ["Goal or competency", "Shown", "To confirm", "Latest"],
                           "rows": [[r["id"] if r["kind"] == "goal" else names.get(r["id"], r["id"]), str(r["shown"]), str(r["to_confirm"]) if r["to_confirm"] else "·",
                                     R.fmt_date(R.parse_date(r["latest"]), ref) if r.get("latest") else "nothing yet"] for r in al["rows"]]})
        note = "; ".join(x for x in [f"{al['unmatched']} not matched to any goal or competency (left as they are, not stretched to fit)" if al["unmatched"] else "",
                                     f"{al['left_out_copied']} copied-only left out" if al["left_out_copied"] else ""] if x)
        if note:
            blocks.append({"kind": "text", "text": note[0].upper() + note[1:] + "."})
        blocks.append(_list([f"{R.fmt_date(R.parse_date(t['date']), ref)} · {t.get('what', '')}" for t in sorted(timeline, key=lambda t: t["date"]) if t.get("lane") != "copied"], R))
        out.append(_sec("What your record shows", blocks))
    episodes = [e for e in R.as_list(d.get("episodes")) if isinstance(e, dict)]
    if episodes:
        out.append(_sec("Episodes behind these entries", [_list([f"{e.get('title', '')} · {sum(1 for x in all_entries if (x.get('episode') or {}).get('id', x.get('episode')) == e.get('id'))} entries"
                                                                + (f" · spans {' and '.join(e['fiscal_years'])}" if len(e.get("fiscal_years") or []) > 1 else "") for e in episodes], R)], open=False))
    o = bp["origin"]
    if all_entries:
        out.append(_sec("Where this record came from", [{"kind": "text", "text": f"Your own work {o['own']}, your part of team work {o['team']}."
                                                          + (f" {o['left_out_copied']} item{'s' if o['left_out_copied'] != 1 else ''} you were only copied on left out: copied threads never count as accomplishment." if o["left_out_copied"] else "")}]))
    return out


def _brag_core(d, R, ref):
    entries = sorted([e for e in R.as_list(d.get("entries")) if isinstance(e, dict) and not e.get("private") and e.get("lane") != "copied"], key=lambda e: str(e.get("date", "")), reverse=True)
    focus = [f for f in R.as_list(d.get("focus")) if f][:3]
    share = d.get("share") or {}
    goals = [g for g in R.as_list(d.get("goals")) if isinstance(g, dict)]
    jar = [j for j in R.as_list(d.get("job_jar")) if isinstance(j, dict)]
    known = {str(g.get("id")) for g in goals}
    bad = [f"data.job_jar[{n}].goal: {j['goal']} is not one of the goals on file ({', '.join(sorted(known))})" for n, j in enumerate(jar) if j.get("goal") and known and str(j["goal"]) not in known]
    if bad:
        raise R.SpecError(bad)
    secs = [_sec("Focus", [_acts([{"text": f.get("text", ""), "due": f.get("due"), "source": f.get("why", "")} if isinstance(f, dict) else f for f in focus], R)], bool(focus)),
            _sec("Update to share", [_draft("Update", "\n".join(f"• {b}" for b in R.as_list(share.get("bullets"))) + (f"\n\nAsk: {share['ask']}" if share.get("ask") else ""), share.get("to", ""), f"Update: {share.get('period', d.get('period', ''))}")]
                 if share.get("bullets") else [], True),
            _sec("Record", [{"kind": "table", "columns": ["Date", "Kind", "What"], "rows": [[R.fmt_date(e.get("date"), ref), e.get("kind", ""), e.get("text", "")] for e in entries]}] if entries else [], open=not focus),
            _sec("Goals", [{"kind": "table", "columns": ["Goal", "Latest evidence", "In the job jar"],
                            "rows": [[f"{g.get('id', '')} · {g.get('text', '')}", "Done" if g.get("done") else (f"{R.fmt_date(g.get('last_evidence'), ref)}: {g.get('last_evidence_text', '')}".strip(": ") if g.get("last_evidence") else "None yet"),
                                      "; ".join(j.get("text", "") for j in jar if j.get("goal") == g.get("id") and not j.get("done")) or "Nothing open serves it"]
                                     for g in goals]}] if goals else []),
            _sec("Job jar", [_acts([{"text": j.get("text", "") + (f" ({j['goal']})" if j.get("goal") else ""), "due": j.get("due"), "done": j.get("done")} for j in jar], R)]),
            _sec("Training", [_list([f"{t.get('name', '')} ({t.get('type', '')}, {R.fmt_date(t.get('date'), ref)})" for t in R.as_list(d.get("training")) if isinstance(t, dict)], R)])]
    return secs, f"Next: {focus[0] if isinstance(focus[0], str) else focus[0].get('text', '')}" if focus else f"{len(entries)} entries on record.", {"kicker": "Brag sheet" + (f" · {d['period']}" if d.get("period") else "")}


def episode(d, R, ref):
    """The episode page: same order and rules as Marginalia's episodeArtifact.ts."""
    import career_plan as P
    story = d.get("story") or {}
    shape = "SAFI" if str(story.get("shape", "")).upper() == "SAFI" else "STAR"
    keys = ["situation", "task", "action", "result"] if shape == "STAR" else ["situation", "action", "frequency", "impact"]
    parts = [(k, story.get(k) or (story.get("result") if k == "impact" else None)) for k in keys]
    listed = [{"claim": c["claim"], "needs": c.get("needs") or "a source, or softer wording", **({"answer": c["answer"]} if c.get("answer") else {})} for c in R.as_list(d.get("claims")) if isinstance(c, dict) and c.get("claim")]
    claims = P.claims_to_back([v for _, v in parts if v], listed)
    secs = []
    if claims["open"]:
        secs.append(_sec("Claims to back", [{"kind": "callout", "tone": "flag", "text": (c["claim"] if c["claim"].strip().endswith("?") else f'You wrote: "{c["claim"]}" What shows that?') + f' Needs {c["needs"]}. Answer in chat: a source, a softer wording, or drop it.'} for c in claims["open"][:2]]
                         + ([_list([f'"{c["claim"]}" · needs {c["needs"]}' for c in claims["open"][2:]], R)] if len(claims["open"]) > 2 else []), True))
    rows = [[k.capitalize(), ("! " if any(c["claim"] in v or v.strip() in c["claim"] for c in claims["open"]) else "") + v] for k, v in parts if v]
    secs.append(_sec("The story", [{"kind": "table", "columns": ["", shape], "rows": rows}] if rows else []))
    names = {(c if isinstance(c, str) else c.get("id")): (c if isinstance(c, str) else c.get("name") or c.get("id")) for c in R.as_list(d.get("competencies"))}
    shows_all = [x for x in R.as_list(d.get("shows")) if isinstance(x, dict)]
    shows = [x for x in shows_all if x.get("evidence")]
    if shows_all:
        blocks = [{"kind": "table", "columns": ["Competency or goal", "Evidence in this episode", "Strength"],
                   "rows": [[names.get(x["id"], x["id"]), x["evidence"], (x.get("strength") or "to confirm").capitalize()] for x in shows]}]
        if len(shows_all) > len(shows):
            n = len(shows_all) - len(shows)
            blocks.append({"kind": "text", "text": f"{n} listing{'s' if n != 1 else ''} left out: no evidence in this episode yet."})
        secs.append(_sec("What it shows", blocks))
    tl = sorted([t for t in R.as_list(d.get("timeline")) if isinstance(t, dict) and t.get("date")], key=lambda t: t["date"])
    start = int(d.get("fiscal_year_start") or 10)
    fy = lambda s: f"FY{int(s[:4]) + (1 if start > 1 and int(s[5:7]) >= start else 0)}"  # noqa: E731
    lines, prev = [], ""
    for t in tl:
        y = fy(t["date"])
        if prev and y != prev:
            lines.append(f"--- {prev} ends · {y} begins ---")
        prev = y
        lines.append(f"{R.fmt_date(R.parse_date(t['date']), ref)} · {t.get('what', '')}" + (f" · {(t.get('source') or {}).get('label', t.get('source')) if isinstance(t.get('source'), dict) else t.get('source')}" if t.get("source") else ""))
    secs.append(_sec("Timeline", [_list(lines, R)] if lines else []))
    threads = [t for t in R.as_list(d.get("threads")) if isinstance(t, dict)]
    secs.append(_sec("Threads joined", [{"kind": "table", "columns": ["Thread", "Subject", "Joined because"], "rows": [[t.get("id", ""), t.get("subject", ""), t.get("joined_because", "")] for t in threads]}] if threads else [], open=False))
    rec = [r for r in R.as_list(d.get("recognition")) if isinstance(r, dict)]
    secs.append(_sec("Recognition", [_list([f'{r.get("giver", "")}: "{r.get("quote", "")}" ({R.fmt_date(R.parse_date(r.get("date")), ref)})' for r in rec], R)] if rec else [], open=False))
    ents = [e for e in R.as_list(d.get("entries")) if isinstance(e, dict)]
    secs.append(_sec("Brag entries from this episode", [_list([f"{e.get('sheet', 'Brag sheet')} · {e.get('kind', 'Entry')} · {R.fmt_date(R.parse_date(e.get('date')), ref)}" for e in ents], R)] if ents else [], open=False))
    gaps = R.as_list(d.get("gaps"))
    secs.append(_sec("Sources", [{"kind": "text", "text": (f"Started from {', '.join(R.as_list(d.get('seeds')))}. " if d.get("seeds") else "") + (f"Not read: {'; '.join(gaps)}. " if gaps else "")
                                  + "Evidence is linked, not copied; rebuilding proposes changes and never rewrites your words."}]))
    nums = [n for n in R.as_list(d.get("numbers")) if isinstance(n, dict)][:1]
    key = [{"value": n.get("value"), "label": n.get("label")} for n in nums] + [{"value": len(threads), "label": "Threads joined"}, {"value": len(ents), "label": "Brag entries"},
                                                                                 {"value": len(claims["open"]), "label": "Claims to back", "flag": bool(claims["open"])}]
    return secs, d.get("bottom_line") or d.get("title", ""), {"kicker": f"Episode · {d.get('id', '')}", "title": d.get("title"), "key_numbers": key}


def email_catch_up(d, R, ref):
    cov = d.get("coverage") or {}
    secs = []
    for key, label, needs in (("do_first", "Do first", True), ("changes", "What changed", False), ("follow_ups", "Follow-ups to consider", False), ("read_next", "Worth reading", False)):
        items = [i for i in R.as_list(d.get(key)) if isinstance(i, dict)]
        if items:
            secs.append(_sec(label, [_acts([{**i, "source": " · ".join(x for x in [i.get("reason", ""), "; ".join(f"{s.get('subject', '')} ({s.get('sender', '')})" for s in R.as_list(i.get("sources")) if isinstance(s, dict))] if x)} for i in items], R)], needs))
    if cov.get("complete") is False:
        secs.append(_sec("Not fully read", [{"kind": "callout", "tone": "flag", "text": "The selected email was not fully read" + (f": {'; '.join(R.as_list(cov.get('gaps')))}" if cov.get("gaps") else "") + "."}], True))
    first = (R.as_list(d.get("do_first")) or [None])[0]
    return secs, f"First: {first.get('text', '')}." if isinstance(first, dict) else "Nothing needs you first.", {"kicker": "Email" + (f" · {d['period']}" if d.get("period") else "") + (f" · read {cov['read']}" if cov.get("read") else "")}


def so_what_practice(d, R, ref):
    secs = [_sec("The problem", [{"kind": "table", "columns": ["", ""], "rows": [["What changed", d.get("event", "")], ["Who it matters to", d.get("audience", "Not yet specified")], ["Question", d.get("question", "")]]}], open=True),
            _sec("Possible implications (to test)", [{"kind": "options", "items": [{"name": o.get("claim", ""), "summary": f"How: {o.get('mechanism', '')}. Test: {o.get('test', '')}"} for o in R.as_list(d.get("options")) if isinstance(o, dict)]}] if d.get("options") else [])]
    for key, label in (("draft", "Your attempt"), ("feedback", "One thing to improve"), ("revision", "Suggested revision"), ("takeaway", "Use this next time")):
        if d.get(key):
            secs.append(_sec(label, [{"kind": "text", "text": d[key]}], key == "feedback"))
    secs.append(_sec("Evidence and limits", [_list(d.get("evidence"), R) or {"kind": "text", "text": "No supporting evidence supplied. Treat the implications as hypotheses."}, _list(d.get("unknowns"), R)]))
    return secs, d.get("next_question") or d.get("feedback") or d.get("question", ""), {"kicker": "So-what practice"}


ADAPTERS = {
    "meeting-prep": meeting_prep, "meeting-close": meeting_close, "reading-brief": reading_brief,
    "frame": frame, "loop-state": loop_state,
    "day-ahead-brief": day_ahead_brief, "scheduling-queue": scheduling_queue, "delegated-inbox": delegated_inbox,
    "commitments-ledger": commitments_ledger, "trip-itinerary": trip_itinerary, "stakeholder-card": stakeholder_card,
    "upward-report": upward_report, "one-on-one": one_on_one, "production-tracker": production_tracker, "team-goals": team_goals,
    "team-overview": team_overview, "managers-overview": managers_overview, "org-brief": org_brief, "person-record": person_record,
    "brag-sheet": brag_sheet, "episode": episode, "email-catch-up": email_catch_up, "so-what-practice": so_what_practice,
}
# Same layout as the status page; only the kicker differs.
STATUS_ALIASES = {"morning-rollup": "Morning roll-up", "end-of-day-rollup": "End of day"}


def adapt(t, data, R, ref):
    """(sections, lead, extras) for a typed page this module owns."""
    secs, lead, extra = ADAPTERS[t](data, R, ref)
    return [s for s in secs if s], lead, {k: v for k, v in extra.items() if v}
