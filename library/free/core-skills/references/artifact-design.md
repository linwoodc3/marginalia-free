# Artifact design

Skill: `knowledge-work:present-results` applies these rules to any result.

How every plugin in this suite lays out output a reader will scan, compare
or act on: an evidence ledger, a decision record, an action list, a
person's record, a morning roll-up. It holds in any host. Marginalia
renders it natively; in ChatGPT, Claude Desktop, Cowork or any host that
shows pages (canvas, artifacts), follow "Rendering by host" below.

The golden rule: **the reader's time and their ability to get value
efficiently, without sacrificing rigor or growth.** Value, not flash.

## 1. Who reads these

Knowledge workers, managers and leaders: experts in their work, not in AI.
They give a page seconds before deciding whether it's worth more, and
they are interrupted often. Enthusiasm, seniority and available time are
separate dimensions, so there is one flow with optional depth, not a
persona per user.

| Situation | What earns a first attempt | What squanders it |
| --- | --- | --- |
| Enthusiastic, exploring | A real task now; examples afterward | Demonstrations before acting |
| Interested but hesitant | A bounded task, visible inputs, easy comparison | Ambiguous access or unexpected file changes |
| Required or reluctant | Help finishing something they already owe | Selling a new way of working |
| Junior, unsure of expectations | A concrete request and an example of an acceptable result | Requiring expert prompting; treating AI output as authoritative |
| Senior, accountable, rushed | A short result with evidence and exceptions | Long explanations, expensive verification |
| Trying to do more | A useful continuation after the first result | Every capability at once |
| "Just doing my job" | A clear stopping point and a usable deliverable | Turning completion into another adoption task |

## 2. When to make an artifact

Chat is the default. Make an artifact only when it does what text can't:
three or more rows to work through; owners, dates or a status to act on;
or a record to return to. Not for a short answer, a single fact, an
explanation or a one-paragraph recommendation. When it's close, offer it
in one line. "No preview" or "just chat" holds for the conversation.

The chat reply still answers on its own (bottom line, what matters, what
the artifact holds); the artifact holds the detail. Don't repeat one in
the other. A follow-up ("only the overdue ones", "shorter") revises the
same artifact; a re-run with the same inputs says "same result" rather
than reshuffling. If the person asks for a format (Word, a table, chat
only), that wins for that request.

The house style is for these work artifacts. When the person names a
template, brand or theme, or is designing a site, app, deck or document,
follow their design.

## 3. Page structure (inverted pyramid)

1. **Title:** the subject, or the finding.
2. **Lead line:** one line, the next action or the bottom line ("Check the
   3 marked claims before relying on this: 2 aren't verified, 1 is not
   known"). It names the first item, not a count alone.
3. **"Based on" line:** what was read (with its range: "Inbox, Sep 14 to
   Oct 3, 412 emails"), what was unavailable, and how many points rest on
   general knowledge.
4. **Key numbers** only when a list is too long to take in (8 or more
   items); otherwise they repeat the rows.
5. **The overview visual or table**, always visible.
6. **Sections with progressive disclosure:** a section that needs the
   reader (overdue, failed, not decided, at risk) is open; the rest fold
   to one line that previews the first entry ("What changed · 2 items ·
   Audit deadline moved from Oct 20 to Oct 13"). If nothing needs the
   reader, the first section opens. Print opens everything.
7. **Footer ("How this was made"):** what was read, what wasn't
   checked, the general-knowledge count, the steps (skills) used, the time,
   and plainly that an AI model wrote the content. Pages meant for
   sharing add the person's recipient disclosure line (`transparency.md`).

## 4. Visual rules

**Storytelling with Data and the Economist.** Grey carries context; one
accent (the person's chosen accent, else red) marks only what needs the
reader: overdue, failed, unsupported, at risk, not decided, today. A
figure's title states the point; its subtitle says what is measured; it
has direct labels and a source line. No pies, 3D, dual axes or rainbows.
Tables: numbers right-aligned, light rules, one emphasised row at most.

**Choosing the form** (by what the reader must do):

| Question | Form |
| --- | --- |
| One number answers it | A big number with one line of context |
| Exact values to look up | Table |
| Compare or rank categories | Horizontal bars (dots when more than 25) |
| Change over time | Line (area for one series; slope for two points) |
| Before and after per item | Slope (few items) or dumbbell (many) |
| Distribution | Strip (under 20 values), histogram, or box plot across groups |
| Two numbers together | Scatter (bubble for a third); label every point when 15 or fewer |
| Parts of a whole | Stacked bar or waffle; treemap for many parts |
| Actual against target | Bullet |
| Steps adding to a total | Waterfall |
| A grid across two categories | Heatmap, or a table of counts when small |
| Phases and due dates | Gantt with a dashed "Today" line |
| Dates on a calendar (schedule, deadlines, leave, a trip) | Calendar in the view that fits the span: day, work week, week, 2 weeks, month, quarter or year (`page-spec.md`, Calendars). Detail falls as the span grows; most days quiet; the accent only on overdue, due-today, flagged or double-booked items; today outlined |
| Intensity per day (counts, incidents) | Calendar heatmap: week rows by weekday columns, one grey ramp, the focal day in the accent |
| A story over time | Vertical journal with sticky month labels, filterable |

Every chart has its numbers available as a table. Never chart people on
performance axes, and never count work per person.

**Gestalt.** Proximity: what belongs together sits together. Enclosure:
each figure, calendar day and card is one panel with a hairline border.
Similarity: the same kind of item always looks the same. Connection: a dot
or day links to its entry. Alignment: consistent left edges and columns.
Each section is one card: a panel surface (white on an off-white page in
light; a slightly lighter surface than the page in dark) with a hairline
edge and its heading inside, evenly spaced. Nothing is boxed twice: a
chart or table inside a card has no box of its own, while items within it
(calendar days, issues) sit on the page ground. The lead and "Based on"
lines stay on the page itself. No shadows or heavy borders.

**Contrast and size.** Text at least 4.5:1 against its background in light
and dark; the accent is darkened or lightened per theme to reach it,
keeping its hue. Body text at least 14px, labels at least 13.5px, chart
text at least 13px. Light and dark themes; desktop layout.

**Motion and interaction, only where they help.** Animate once, to show
change or reveal entries as they scroll in; never with reduced motion or
in print. Useful interaction: hover readouts, filters, previous/next
months, click a dot or day to jump to its entry. Nothing decorative.

**The visual gallery.** `writing-deliverables/assets/visual-gallery.html` (in this suite)
shows 31 patterns with "use when" and the rule each follows. Mimic it.

## 5. Words

Active voice, plain words, short sentences. Dates as "Oct 1" (with the
year only when it differs). Never show Markdown symbols to a reader who
won't see them rendered. No AI flavor ("AI-powered", "Here's your
insight"). Headings say what the section holds; the lead says what to do.

## 6. Honesty (see `truth-objectivity-efficiency-guard.md`)

- Each claim or value a reader may act on carries its basis: artifact,
  retrieved, user_context, memory, model_knowledge, inference or unknown
  (`claim-basis.schema.json`). "Verified" or "corroborated" requires a
  source from this run; a quote names its source.
- Facts, numbers, dates, rules and "current" statements that rest only on
  general knowledge are tagged "From general knowledge, not checked
  against a source" (and "May be out of date" when they can change).
  Wording, structure and method are not tagged.
- Inference says what it was inferred from.
- "I don't know" is a result: "Not known: <question>", what would settle
  it, and whether it can be fetched. "Partly done" says what was and
  wasn't done. "Nothing needs you" is a result; never pad with minor
  issues or generic caveats.
- A request about tone changes wording, never a status, an evidence label
  or whether something is decided.
- Proposals look different from decisions. Suggestions say what they rest
  on.

## 7. Rendering by host

- **Marginalia:** send the data in a fenced `marginalia-artifact` block
  (`{"artifact": type, "id", "basis", "task", "data"}`); Marginalia lays it
  out. See each plugin's `io.marginalia.knowledge-work-suite/adapters/
  marginalia/artifact-render.md`.
- **Claude Code and any host with Python:** write a page spec and run
  `knowledge-work/scripts/kw_render.py` (`page-spec.md`). It produces the
  standalone page below in the house style, opens it per the profile's
  `artifacts.mode`, and writes a Markdown fallback with `--md`. Don't
  hand-write HTML for work pages.
- **Hosts that show pages** (ChatGPT canvas, Claude artifacts, Cowork):
  publish the renderer's HTML when possible; otherwise produce one
  standalone HTML page that follows sections 3 to 6. Inline
  all CSS and script (no network); define colours as CSS variables with a
  `prefers-color-scheme: dark` variant; use `<details>` for folded
  sections with a summary that previews the first entry; keep the
  accent for what needs the reader.
- **Text-only hosts:** the same order in Markdown: bold lead line, the
  "Based on" line in italics, the open sections in full, and folded
  sections collapsed into a short "More" list at the end.

## 8. Types and their data

| Type | Data | Lead |
| --- | --- | --- |
| frame | purpose, audience, outcome, horizon, evidence_standard, constraints, authorities, definition_of_done, assumptions, unknowns, next_stage | Done when… |
| loop-state | stage, next_action, done, open, stale, actions, specialist_work | Next: … |
| decision-record | question, state, decision, decided_by, authority.decision_owner, proposal, reasoning_summary, alternatives_considered, uncertainties, evidence_refs, revisit_trigger | Decision needed from … / Decided: … |
| actions | items [{text, owner, due, status, done, source}] | N overdue and N due today. First: … |
| evidence-ledger | question, claims (claim-basis + quotes, stance, confidence), gaps | Check the N marked claims… |
| email-catch-up | period, coverage, do_first, changes, follow_ups, read_next (each with source emails) | First thing to do, from whom |
| day-ahead-brief, scheduling-queue, delegated-inbox, commitments-ledger, trip-itinerary, stakeholder-card | See `productivity/references/assistant-artifacts.md`. Each names the executive and marks who handles each item: the executive, the assistant, or neither | |

Any other type: a generic page that keeps every field.
