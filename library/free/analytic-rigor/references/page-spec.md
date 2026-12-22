# Page spec: how to get a house-style page in one command

**In Marginalia (the default),** send the same content as a `marginalia-artifact` block: Marginalia lays it out with the same type names and data fields, and adds Done, Move date, Hand off and Add to my list to the person's own rows, writing to `Marginalia/Work state/obligations.sqlite` itself, whatever agent runtime is in use. Everything below is the fallback for other hosts.

**Who reads it.** Write every page for a busy person who did not ask for one and may not trust AI output. The lead is one thing to do, naming the first item. Each row they own has a source (who asked, where); a row without one is shown as unchecked. Drafts are whole and never sent by you. Fold whatever would not change what they do. "Nothing needs you" is a valid page.

Elsewhere, write a JSON spec, then run:

```
python3 "<knowledge-work plugin>/scripts/kw_render.py" spec.json --open        # HTML page, opened in the browser
python3 "<knowledge-work plugin>/scripts/kw_render.py" spec.json --md          # same content as Markdown (email, text-only hosts)
python3 "<knowledge-work plugin>/scripts/kw_render.py" spec.json --check       # validate only
```

The page goes to `~/.knowledge-work/pages/<date>-<title>.html` unless
`--out` says otherwise (profile `artifacts.dir`). Rendering is a *just do*
action (`autonomy-policy.md`). If the spec is invalid, the script lists
each bad field; fix them and run it again. Don't hand-write HTML for work
pages: the renderer keeps every page in the same house style
(`artifact-design.md`), escapes all content, and works offline.

In Claude.ai or Cowork, where the person can't open local files, publish
the rendered HTML as an artifact instead of opening it.

## Top level

| Field | Required | Meaning |
| --- | --- | --- |
| `type` | no (`generic`) | `generic`, `actions`, `decision-record`, `evidence-ledger`, `brief`, `status`, `support-case`, `handoff`, `calendar`; the core-task pages `meeting-prep`, `meeting-close`, `reading-brief`; and Marginalia's role pages (below). Typed pages take `data` and build sections for you. |
| `interactive` | no (`true`) | `false` drops the row buttons and the "source not recorded" note, for a page sent to someone else. |
| `store` | no | `{obligations: "<path>"}`: where the person's list lives, written into the changes file. |
| `title` | yes | Subject or finding |
| `lead` | yes, except for typed pages, which write one | One line: the next action or bottom line, naming the first item |
| `based_on` | strongly advised | What was read, with ranges, plus what was unavailable |
| `date` | no | ISO date the page is "as of". Overdue and "today" are computed from it. |
| `audience` | no | "Director of Operations"; shown in the kicker |
| `kicker` | no | Small label above the title; defaults to the type |
| `key_numbers` | no | `[{value, label, flag}]`. Only for lists of 8 or more items; typed `actions` pages add them automatically. |
| `sections` | no | `[{heading, needs_reader, open, overview, preview, id, blocks: [...]}]`. `overview: true` pins the page's one overview visual first, open. Sections with `needs_reader: true` open, with an accent dot; the rest fold to one line with a count and a preview. If none needs the reader, the first opens. A red dot appears only on a *folded* section that holds something overdue, at risk, blocked, unsupported or not known. Open sections show the accent on the items themselves. |
| `data` | for typed pages | See below |
| `breadcrumbs` | yes for anything substantive | `{skills: [...], sources: ["Inbox, Sep 28 to Oct 5 (41 emails)", ...], general_knowledge: 2, not_checked: ["budget figures"], model: "..."}`, shown in the "How this was made" footer |
| `for_sharing` | no | `true` adds the recipient disclosure line from the profile (`transparency.md`) |
| `disclosure` | no | Overrides the disclosure wording for this page |
| `accent`, `theme`, `fonts` | no | Override profile `artifacts.*` for this page |
| `lang`, `dir` | no | Language of the page text (`en` default; `fr`, `zh-Hans`, `ar`, ...) and direction (`ltr`, `rtl`, `auto`). Arabic, Hebrew, Persian and Urdu default to `rtl`. Text in any language renders as written; set `lang` when the page is not in English so fonts and screen readers pick the right script. |

## Blocks

| `kind` | Fields |
| --- | --- |
| `text` | `text` (paragraphs split on blank lines; lines starting "- " become a list; `**bold**`, `*italic*`, `` `code` ``, `[label](https://…)` allowed, never shown as symbols) |
| `list` | `items` (strings), `ordered` |
| `table` | `columns`, `rows` (tidy: one observation per row), `flag_rows` (row indexes), `caption`, `max_rows` (default 25; the rest fold) |
| `actions` | `items: [{text, owner, due, status, done, source, priority, record_id, updated_at, counterparty}]`. Overdue and due-today are computed. `priority` (1 = first) overrides date order for the lead and within groups; triage sets it so a blocking outage outranks an older small ticket. Rows get Done / Move date / Hand off (with `record_id`, from `obligation_store.py --list-open`; never invented) or Done / Add to my list (without). |
| `draft` | `text` (the whole draft), `label`, `to`, `subject`, `mail` (true for a message). Shown in full with Copy; a message also gets Open in email, which opens it unsent in the person's default email app (Marginalia uses an Outlook draft file on Windows when the message is too long for a link). Never sent by the agent. |
| `claims` | `items: [{claim, basis, source, quote, stance, confidence, note}]`. `basis` is one of `artifact`, `retrieved`, `user_context`, `memory`, `model_knowledge`, `inference`, `unknown`; model knowledge and unknown are marked with the accent. |
| `bars` | `items: [{label, value, flag}]`, `title` (states the point), `subtitle` (what is measured), `source`, `unit`, `tag`. Horizontal bars, direct labels, numbers available as a table. |
| `timeline` | `items: [{date, label, kind, flag, done}]`, `title`, `subtitle`, `source`. Dot strip with a dashed "Today" line, then the list. For milestones along a line, not for a schedule. |
| `calendar` | `items: [{date, label, kind: due\|meeting\|email\|away\|other, start, end, flag, done, note, lane}]`, `view`, `views`, `start`, `collapsed`, `week_starts_on` (`sunday`, the default, or `monday`), `clock` (`12h`, the default, or `24h`). Day, work week, week, 2 weeks, month, quarter and year views with a switcher, from the same renderer as Marginalia (`assets/calendar-views.js`). `start`/`end` are clock times ("09:30", "2:30 PM"); a date may carry its time ("2026-10-06T09:30"). Leave `view` out and it fits the dates. Overdue and due-today items, `flag` items and double-booked meetings (two needed meetings that overlap) carry the accent and a "!". `lane` is how the item reached the person: `to_you`, `team` or `copied` (Cc, a list, a large invitation; `optional: true` also means copied). Copied items are hatched and grey, never carry the accent, never count as double-booked, and can be hidden with "Copied or lists". `collapsed: "day"` starts folded to one line of meetings and open time with a short agenda; `"week"` to five work-week cells; Expand opens the views. Without scripts it shows a plain dated list. |
| `options` | `items: [{name, summary, pros, cons, recommended}]` |
| `people` | `items: [{name, status, note, owner}]`. Status rows for teams, workstreams or departments; never a performance ranking. |
| `callout` | `text`, `tone: "flag"` for something the reader must act on |
| `jar` | `items: [{label, minutes, core, basis, goal}]`, `not_seen` (minutes), `goals: [{id, text}]`, `title`, `subtitle`. The job jar: a day as layers in a jar, core tasks at the bottom, other work above, not seen as an empty dashed top; shares to the nearest 5%; numbers available as a table. Interactive (from `assets/job-jar.js`, the same one Marginalia draws): click a layer or row for its detail; with goals, filter by goal to see the time tagged to it. `goal` is an id (or list) from the person's own `goals`; an id not among them is refused. Never the accent; never one per person. |
| `unknown` | `question`, `would_settle`, `fetchable`. "Not known" as a result. |

**Calendars.** Whenever a result is about dates on a calendar (a
schedule, agenda, availability, deadlines over days or weeks, leave, a
trip, a plan of time blocks), show it as a `calendar` block or a
`calendar` page, not a list, table or timeline. The view follows the span:

| Span | View | Detail |
| --- | --- | --- |
| One day | `day` | Time grid; every item with its note |
| Monday to Friday | `workweek` | Time grid; due dates in the all-day strip |
| A week with weekend items | `week` | Time grid, seven days |
| Two weeks (sprint, pay period) | `fortnight` | Day cells, up to four items each, with times |
| A month | `month` | Day cells, up to three items each |
| A quarter | `quarter` | Three small months; a count per day |
| A year | `year` | Twelve tiny months; busy days shaded |

Set `view` only when the person asked for one ("show my week"); `views`
limits the switcher (a day-ahead brief offers only `day`). Keep the exact
table or list beside it only when the reader must copy values from it.

Any page with 3 or more open dated rows (actions, due outs, commitments,
open items) across 2 or more days, and no calendar of its own, gets a
folded "On the calendar" section automatically, in Marginalia and in
`kw_render.py` alike. The day-ahead brief opens with the day as a
calendar, the trip itinerary with the whole trip, and a reading brief's
`deadlines` are drawn as one.

Statuses: `on_track`, `done`, `open`, `waiting`, `decided`, `proposed`
(grey); `at_risk`, `off_track`, `blocked`, `overdue`, `due_today`,
`not_known`, `needed`, `failed`, `unsupported` (accent).

## Typed pages (`data`)

- **actions**: `{items: [...]}`, the same item shape as the `actions` block.
  It groups items into overdue, due today, blocked, coming up, waiting and
  done, and writes the lead ("2 overdue and 1 due today. First: …").
- **decision-record**: `{question, state: needed|proposed|decided,
  decision, decided_by, decided_on, decision_owner, proposal,
  reasoning_summary, alternatives_considered: [{option, why_not}],
  uncertainties, evidence_refs, revisit_trigger}`. A proposal is visibly
  not a decision.
- **evidence-ledger**: `{question, claims: [...], gaps: [{question,
  would_settle, fetchable}]}`. Claims resting on general knowledge, on
  nothing, or that contradict go first under "Check these first".
- **brief**: `{bottom_line, decision_needed: {ask, by, owner}, options,
  context, risks: [{text, likelihood, impact, mitigation, flag}],
  next_steps}`.
- **status** (morning roll-up, report-up): `{say_first (≤3), asks: [{text,
  by, why}], escalations: [{text, impact, mitigation}], status: [{name,
  status, note, owner}], due_outs, calendar: [{date, label, kind}],
  changes, yesterday, today_plan, blockers, fyi}`. Dated due outs and
  `calendar` entries (which may carry `start`, `end`, `flag`) are drawn
  together as one `calendar` block. End of day adds `done_today`, `tomorrow`,
  `waiting_on: [{text, who, since}]`, `decisions` and `job_jar: {slices: [{task, minutes, core,
  basis, goal}], not_seen_minutes, window, sources, method, confidence, missing}`, drawn as a `jar` with
  a lead on the core share. With the person's `goals: [{id, text}]` (their brag sheet's Goals, or
  goals they gave), slices and `done_today` items (`{text, goal}`) can name the goal they served;
  the page adds "Toward your goals": time tagged and work done per goal, with "time spent is not
  progress". Untagged is fine; never guess a goal.
- **brag-sheet** additions (optional; older data renders as before): `entries[].episode` (`ep:<id>` or `{id, title, href}`), `entries[].trail` (the item's history), `entries[].lane` (copied entries are left out and counted), `goals[].target`, `chances: [{title, goal, found_in, time, evidence, source, action}]`, `timeline: [{date, what, source, goal, competencies, confirmed}]` (built from mail, calendar, files or chat by whatever tool read them), `competencies: [{id, name}]` (the person's discipline list), `episodes: [{id, title, href, fiscal_years, status}]`. The page adds evidence by week per goal, one question for the quietest goal without a target, chances that serve a goal, what the timeline shows (shown only when the person confirmed the link; the rest "to confirm"; unmatched items listed, never stretched to fit), and the episodes behind the entries.
- **episode** (`../../productivity/references/episode-format.md`): `{id, title, status, started, ended, fiscal_years, fiscal_year_start, bottom_line, numbers: [{value, label}] (one), story: {shape: STAR|SAFI, situation, task, action, frequency, result}, timeline: [{date, what, source, thread}], threads: [{id, subject, joined_because}], competencies: [{id, name}], shows: [{id, evidence, source, strength: shown|partly|to confirm|supports}], claims: [{claim, needs, answer}], recognition: [{date, giver, quote, source}], entries: [{sheet, kind, date}], gaps, seeds, links: [{label, href}]}`. The bottom line leads. Superlatives, firsts and size words with no number in the story are claims to back (marked "!") until answered; two are asked at a time. A competency or goal is listed only with evidence. The timeline marks where one fiscal year ends.
- **Daily pages** (`morning-rollup`, `due-outs`, `end-of-day-rollup` with `items`): one grammar for the person's own day. `{items: [{id, title, lane: to_you|team|copied, lane_reason, routing, source: {label, href}, due, done, done_on, blocking, goal, waiting_on, since, status, part, opportunity: {time, evidence}, history: [{at, what}], action: {label, href}, record_id, updated_at}], person: {emails, team_aliases, chain, name}, calendar, one_thing, first_line, tomorrow, declined, freshness, sources, not_checked}`. `person.emails` are the person's own addresses. The page only uses what it is given: how mail, files and identity are read belongs to the tools (`capability-contract.md`), not to the page. The page writes the lead (the first thing, naming the item), a focus band of at most three of the person's own items, the working list, at most one opportunity, at most two questions, folded groups (copied, team, waiting, done) with a count and a reason, and a folded calendar. Lanes come from `lane` or from `routing` facts (`productivity/scripts/routing_rules.py`), never from tone. Without `items` the older status layout is used.
- **calendar**: `{items: [calendar items], view, views, start, collapsed, week_starts_on, clock, time_zone}`.
  Writes the lead: "N items need you. First: …" (overdue, due today,
  flagged or double-booked), or "N items from … to …. Nothing is overdue
  or double-booked."
- **support-case**: `{request: {from, received, channel, summary}, reply,
  missing, escalate: {to, why}, policy_refs, next_step}`.
- **handoff**: `{from, to, period, decisions_pending, open_items, watch,
  contacts: [{name, for, how}]}`.

- **meeting-prep**: `{meeting, when, where, purpose, decision_needed: {ask, owner, by}, pre_reads: [{label, status: ready|not_arrived|none, href}], open_items: [actions], bring, ask_them, with: [{name, role, note}], context, unknowns: [{question, would_settle}]}`. Lead: the decision, a missing pre-read, anything owed that is late. Talking points become a copyable draft.
- **meeting-close**: `{meeting, held_on, decisions: [{decision, decided_by, basis}], actions: [actions], follow_up: {to, subject, body}, open_questions, parked, not_captured}`. Lead: "N decisions and N actions", then what to do.
- **reading-brief**: `{document: {title, from, from_email, received, version, href}, asks: [{text, owner, due, where}], says: [{point, where}] (first 5 shown), changed: [{what, where}], questions, deadlines: [{date, label}], unclear, coverage: {read, not_read}, bottom_line}`. Lead: what it asks of the person and by when, or "It asks nothing of you."
- **Marginalia's role pages**, same fields as there (`marginalia/src/agent/artifactGuidance.ts`): `frame`, `loop-state`, `day-ahead-brief`, `scheduling-queue`, `delegated-inbox`, `commitments-ledger`, `trip-itinerary`, `stakeholder-card`, `upward-report`, `one-on-one`, `production-tracker`, `team-goals`, `team-overview`, `managers-overview`, `org-brief`, `person-record`, `brag-sheet`, `email-catch-up`, `so-what-practice`; `morning-rollup` and `end-of-day-rollup` are the `status` page.

## What the person does on a fallback page

The page keeps their Done, Move date, Hand off and Add to my list in the browser and shows "N changes not in your list yet" with **Save changes file** (`<page>.kw-changes.json`) and **Copy for chat**. Apply a saved file or pasted changes with:

```
python3 "<productivity plugin>/scripts/obligation_store.py" <state>/obligations.sqlite --apply-page-changes <file>.kw-changes.json
```

Each change is checked against the record the page showed; a record that changed since then is reported as a conflict and left alone. Applying the same file twice changes nothing. Report what was applied and any conflict in one line. Look for `*.kw-changes.json` in the person's Downloads when they start work (resume-work, morning roll-up) and apply new ones; that is a *do and tell* `update_record`.

## Minimal example

```json
{
  "type": "actions",
  "title": "Follow-ups from the Q4 planning thread",
  "date": "2026-10-05",
  "based_on": "Inbox thread 'Q4 planning', Sep 30 to Oct 4 (14 emails)",
  "data": {"items": [
    {"text": "Send revised headcount to Dana", "owner": "You", "due": "2026-10-03", "source": "Dana, Oct 1"},
    {"text": "Book vendor review", "owner": "Sam", "due": "2026-10-09"}
  ]},
  "breadcrumbs": {"skills": ["email-catch-up", "manage-obligations"], "sources": ["Q4 planning thread (14 emails)"], "general_knowledge": 0, "not_checked": []}
}
```
