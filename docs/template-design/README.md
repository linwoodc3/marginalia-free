# Daily work templates: the standard

Every page Marginalia and the knowledge-work suite show a person about their
own work follows this standard. New templates reuse it. A new layout needs a
reason stated in plain terms, written here.

`design/*.dc.html` are the design canvas boards (layout, copy, states). They
are specs, not app code: they reference a `support.js` and web fonts that are
not shipped. `HANDOFF.md` is the original brief. `episode-format.md` is the
proposed episode note format.

## Native first, same answers everywhere

Everything here runs in Marginalia's own TypeScript, with no Python or other
runtime, so the experience is the same on any machine Marginalia runs on.
The knowledge-work suite's Python (`kw_render.py`, `obligation_store.py`) is
the fallback for other hosts. Each rule lives once per language and is held
to the same shared cases (for the calendar,
`knowledge-work/scripts/calendar_parity_cases.json`), so the two cannot
drift apart unnoticed.

## Every page moves the work

A page is for acting, not admiring. Each row has one main action named for
what it opens (in the default app: Outlook, Word, Excel, the browser, the
vault note), Done at the front, and Move date and Hand off under More, all
written to the ledger. Every question answers in one click: an answer that
is a routing rule is kept natively (`routingRules.ts`) and is never asked
again; other answers and next steps (Raise my hand, Not this time, Keep for
my brag sheet, Close the day, Find the source) put a filled-in request in
Marginalia's chat for the person to send. Waiting rows offer Remind as an
unsent draft. Nothing is sent by the agent. A saved copy opened outside
Marginalia hides these buttons and says how to answer instead; a control
that cannot act is never drawn as a button. Display-only blocks are kept
for context the reader needs (evidence by week, the story), not as the end
of the page.

## Familiar signs before keys

Use signs people already know from Outlook, paper calendars and road signs;
explain only what a label cannot say.

| Meaning | Sign | Why it needs no training |
| --- | --- | --- |
| Needs you | **!** before the item, plus the accent and the reason in words | Outlook's high-importance mark; a warning sign. Works in greyscale and for colour-blind readers. |
| Copied or optional | Diagonal stripes, grey, "(copied)" | Outlook draws tentative time striped. |
| Free time | White, labelled "open" | Outlook's free/busy view. |
| Today | Outlined day | Every wall and phone calendar circles today. |
| Done | Struck through | A crossed-off list. |
| Showing | ✓ on a filter | A ticked box. |
| Your own time block | Outlined box | A pencilled-in hold. |

Never rely on colour alone, and never on hover alone: everything a tooltip
says is also on the page (the agenda, the day panel).

## One page grammar

Six slots, in this order, on every daily page:

1. **Header**: page, date, who it is for, how fresh, lane counts, and the
   one-line calendar strip.
2. **One line**: the first thing to do, naming the item. Never a topic.
3. **Focus band**: at most three items that are the person's own (To you).
   The only tinted surface on the page.
4. **Working list**: the shared item row.
5. **Folded groups**: copied, team on track, waiting, done. One line each
   with a count and the reason it is folded.
6. **Sources**: what was read, linked; what was not checked, named.

The level (individual contributor, manager, manager of managers, executive)
changes what fills the slots, never the layout.

## Item row

Done control · title in the person's words, verb first · lane label and a
reason in words · source as a link that opens the original in its own app
(or "source not recorded") · due in words near today · history hint only
when something happened · goal tag only when one is set · one main action
named for what it opens. Done, Move date, Hand off, Edit here and Open in
Word sit under More. Drafts open unsent; nothing is sent by the agent.

## Lanes

Every item carries `lane` (`to_you`, `team`, `copied`) and a one-line
`lane_reason`, assigned from routing facts (To, Cc, List-Id, invite size,
assignment, the person's own notes), never from tone. Copied items never
become due outs without the person's yes. See `design/Lanes.dc.html` for the
promotion rules and the priority ladder.

Built in `src/services/routing.ts` (the classifier) and
`src/services/routingRules.ts` (the person's answers, kept as rules in a
`routing_rules` table inside `Marginalia/Work state/obligations.sqlite`).
Rules beat routing, most specific first: thread, file, sender, list. One
rule per list, sender, file or thread; a newer answer replaces the older.
A copied item that names the person is never guessed: it carries one
question whose answer becomes a rule. Ledger records accept optional
`lane` and `lane_reason`. The suite's `productivity/scripts/routing_rules.py`
mirrors all of it; both read `productivity/scripts/lane_cases.json`.

## Questions

At most two per page, each skippable with a default, asked only when the
answer changes the page, never asking what the record already says. Answers
become rules and are not asked again.

## Calendar block

Collapsed by default: a one-line day strip (or work-week cells) and a short
agenda with full titles. Expand opens the shared renderer
(`src/agent/viz/calendar.ts`). Copied or optional items are hatched and grey,
never red, and never count as double-booked.

| Page | Views |
| --- | --- |
| Good morning | day, work week, month |
| Due outs | 2 weeks, month |
| End of day | tomorrow (day), work week |
| Brag sheet | month, quarter |

## House style

Tokens from `src/agent/viz/viz.ts`, never hard-coded colours. The accent
(`--focus`) is only for what needs attention; it can be changed by the person,
so call it the accent, not red. Grey (`--muted`, `--wash`, `--grid`) for
context. Neutral buttons; links in ink, underlined.

| Design file colour | Token |
| --- | --- |
| `#E3120B` | `--focus` |
| `#FDECEB` | `--focus-soft` |
| `#B00D08` (accent text) | `--focus` |
| `#1F2328` | `--ink` |
| `#59606A` | `--muted` |
| `#3D434B` | `--ink-soft` |
| `#E3E5E8`, `#D0D4D9` | `--grid` |
| `#F3F4F6`, `#ECEEF1` | `--wash` |
| `#B8BDC4`, `#8C939C` | `--context-2` |
| `#FFFFFF` | `--panel` |

## Career pages

The brag sheet keeps its layout and gains the design's parts: evidence by
week per goal, one question for a quiet goal, chances that serve a goal,
a timeline aligned to goals and competencies (only those given; shown only
when confirmed), and the episodes behind entries. The episode page
(`episodeArtifact.ts`) leads with the bottom line and asks about open
claims to back. Both rest on `careerPlan.ts`, matched by the suite's
`career_plan.py` on `career_plan_cases.json`.

## Decisions recorded

- **Names.** The daily evening page is **End of day** (skill
  `end-of-day-rollup`), with a **Close the day** button. Review
  Coordination's `closeout` keeps its id and is shown as **Close the review**.
  No ids change.
- **One ledger, no data moves.** `obligations.sqlite` is the item ledger.
  Brag sheet job jar items keep their `jar:` ids and gain a link to the
  ledger record; nothing is copied or merged.
- **The person's own record is Markdown.** Brag sheets, the career record
  and episodes stay Markdown files in `Career/` (where the person keeps it),
  following `brag-sheet-format.md`. Native Year Notes stays the manager's
  store of notes about other people; drafts there cite brag entries and
  episodes by id. One store per kind of record, so nothing is written twice.
- **Markdown is the store; people work in pages, Word and Outlook.** Edits
  coming back from Word are proposed changes, never a silent overwrite.
