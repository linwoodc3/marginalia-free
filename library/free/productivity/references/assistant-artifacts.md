# Assistant artifacts

The pages an executive assistant (or chief of staff) makes for the person
they act for, and the pages anyone can make for themselves in the same
shape. Layout and honesty rules: `artifact-design.md` (knowledge-work

These rest on the executive's **email and calendar**, booking
confirmations, meeting folders and notes. Use the host's mail and calendar
connectors when present; otherwise saved `.eml`/`.msg`/`.oft` files and an
exported `.ics`. Every page names what it read and what was unavailable.

## Rules that hold on every page

- Name the executive, and show who handles each item: the executive, the
  assistant, or neither (for information). The assistant writes in the
  first person ("I'll settle", "I asked").
- Act only within what the executive has said the assistant can handle.
  Anything above that limit goes to the executive, with why only they can
  decide it.
- Drafts are never sent from a page; the page says nothing was sent.
  Sending, accepting, declining and booking go through the person's one
  confirmation (`autonomy-policy.md`).
- Owners, dates and confirmations come from the record, never guesses. A
  booking is confirmed only with a confirmation in hand. A promise that
  rests on wording ("I'll get you…") is marked as inferred.
- An incomplete read is partial, never "nothing needs you". A calm day,
  an empty queue or a fully confirmed trip is a valid result.
- A stakeholder card is relationship context only: what was said and
  agreed, with sources. Never rate, score or judge the person, and don't
  guess their pronouns; use their name.

## The pages

| Type | For | Answers | Lead |
| --- | --- | --- | --- |
| `day-ahead-brief` | An executive, written by their assistant | What does tomorrow need from me, meeting by meeting? | N meetings; the decision needed and missing pre-reads |
| `scheduling-queue` | An executive assistant | Which requests need my executive's yes or no, and what clashes? | N requests need a yes or no. First: … |
| `delegated-inbox` | An executive assistant, for their executive | What needs my executive personally, and what can I settle? | N emails need them personally. First: … |
| `commitments-ledger` | An executive and their assistant | What has my executive promised, and what is owed to them? | What they owe that is overdue, or what is overdue to them |
| `trip-itinerary` | Whoever is travelling | Is everything booked, and what if it goes wrong? | What isn't confirmed, or "Everything is booked and confirmed" |
| `stakeholder-card` | An executive before meeting someone outside the team | Who is this, and what is open between us? | The bottom line for the meeting (send it as the envelope `lead`) |

## Data

Dates are YYYY-MM-DD. `assistant` (optional on every page) adds
"Prepared by …" to the basis line.

- **day-ahead-brief:** `executive`, `assistant`, `date` (the day
  briefed), `time_zone`, `meetings_note`, `meetings` [{start, end, title,
  why, you_need_to, decision (what they must decide, said mid-sentence),
  pre_read: {status: ready | not_arrived | none, label, href}}] in
  calendar order, `to_do` [{text, detail, meeting (a meeting title), when,
  urgent}], `unknowns` [{question, detail}], `logistics` [{label, value}],
  `next_day` {label, summary, items}. A meeting with a decision or a
  missing pre-read needs the reader; so does a to-do tied to it.
- **scheduling-queue:** `executive`, `assistant`, `period`, `requests`
  [{request, from, proposed, suggestion, answer_by}] (only requests that
  need the executive's yes or no), `conflicts` [{when, what, suggestion,
  handler: executive | assistant, note}], `holds` [{hold, for, expires,
  expires_time, plan}], `settling` (what the assistant will settle),
  `scheduled`.
- **delegated-inbox:** `executive`, `assistant`, `date`, `coverage`
  {read, complete, not_read (left unread on purpose, such as personal
  mail), gaps}, `needs_executive` [{text, why (why only they can), by,
  sources}], `drafts` [{text, draft (the full reply), why, sources}],
  `handling` [{email, from, action}], `fyi` [{text, from, date}],
  `delegation`. `sources` are [{subject, sender, date, href}]; every
  item that needs the executive, and every draft, names its email.
- **commitments-ledger:** `executive`, `period`, `owed_by` [{text, to,
  made_in, due, due_text (when there is no date), done, inferred,
  basis}], `owed_to` [{text, from, made_in, due, due_text, done,
  inferred, basis}], `method` (how the list was built and what it can
  miss).
- **trip-itinerary:** `traveller`, `assistant`, `destination`,
  `times_note`, `days` [{date, items [{time, what, confirmation, status:
  confirmed | not_confirmed | requested | waitlisted | cancelled, note
  (what is being done about it)}]}], `contacts` [{who, role, phone}],
  `fallbacks`, `bring`.
- **stakeholder-card:** `person`, `occasion` ("before lunch on Oct 6"),
  `who` [{label, value, source}], `open_items` [{text, status,
  waiting_on: us | them | none, since, due, when}], `unknowns`
  [{question, detail}], `history` [{date, what, source}], `told_us`
  [{text, source}]. Ratings, scores, sentiment or personality fields are
  refused.

## Calendar views

An assistant's work is mostly the executive's calendar, so every page
that shows times or dates shows them on a calendar from the shared
renderer (`page-spec.md`, Calendars):

- **day-ahead-brief:** the day on a time grid ("The day at a glance")
  above the meeting-by-meeting table. Overlapping meetings are marked
  double-booked and named in the lead; a meeting with a decision or a
  missing pre-read carries the accent.
- **scheduling-queue:** answer-by dates and expiring holds on a calendar
  ("Deadlines on the calendar") when there are two or more.
- **trip-itinerary:** "Trip at a glance" across the trip (a week view for
  a short trip, a month for a long one); bookings not confirmed carry the
  accent.
- **The executive's week, month or quarter** ("what does next week look
  like", "when is she away", "show me Q4"): send a `calendar` page with
  the events as items. Set `view` when they named a span (day, work week,
  week, 2 weeks, month, quarter, year); otherwise it fits the dates. Mark
  `flag` on what needs them (no pre-read, an unanswered conflict) and a
  `note` with what to do.

Times come from the calendar as written, in the executive's time zone
(`time_zone`). An event without a readable time sits in the all-day strip.

## Which skill makes which page

| Skill | Page, when acting for an executive |
| --- | --- |
| prepare-meeting | `day-ahead-brief` for a whole day; `stakeholder-card` before meeting one outside person |
| request-triage | `scheduling-queue` for meeting requests, clashes and holds |
| email-catch-up | `delegated-inbox` when reading the executive's inbox on their behalf |
| manage-obligations | `commitments-ledger` for what the executive promised and is owed |
| plan-work | `trip-itinerary` for a trip; `calendar` for the executive's week, month or quarter |

Hosts without these layouts build the same sections, in the same order,
from generic sections (`page-spec.md`).
