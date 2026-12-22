# Career record and brag sheet format

A person's own long-term record of their work: what they accomplished, the
feedback they received, the training they did, their goals (if they have
them) and their job jar. It covers a whole career if needed. It grows
continuously and can be exported for any range at any time. It's kept as
plain Markdown so it works in any editor and any agent host. The person owns
it, reads it and edits it. Marginalia reads and writes this format, and any
host that follows it produces the same files.

It's the person's record of their own work, not a monitoring log. It holds
only what they approved. It never counts activity (emails sent, meetings
attended, hours online) as accomplishment.

## Folder

The person names the folder; the default is `Career/` at the vault root.

```text
Career/
  Career record.md        long-lived: roles, training, skills, goals by year, index
  Brag sheet FY2026.md    this fiscal year: goals, job jar, entries, shares
  Brag sheet FY2025.md    earlier fiscal years stay as they were
  Hours FY2026.csv        weekly hours, one file per fiscal year
```

Everything is **grouped by fiscal year, never limited to one**. Views,
shares and exports can span any number of years; each year stays in its own
file so the record stays easy to read and edit.

- **Fiscal year:** the career record's front matter holds
  `fiscal_year_start` (the month it starts, 1 to 12; default 10, the US
  federal year). A fiscal year is named by the calendar year it ends in:
  with an October start, Oct 2025 to Sep 2026 is FY2026. Quarters and
  halves sit inside it (FY2026 Q1 is Oct to Dec 2025).
- **Career record** is never closed. New roles, training and years are
  added to it.
- **Brag sheet `FY<year>`** holds one fiscal year. At the year's end,
  unfinished job jar items and goals that still apply are carried into the
  next year's sheet, and the new sheet says so. The old sheet isn't edited
  after that, except to fix a mistake.

## Career record

```markdown
---
marginalia: career-record
person: Jordan Lee
started: 2019-06-03
fiscal_year_start: 10
pay_period_start: 2026-09-20
pay_period_days: 14
pay_period_hours: 80
---
# Career record · Jordan Lee

## Now
Senior analyst, Planning Office · manager: Sam Ortiz · since 2024-02-12

## Roles
- 2024-02-12 to now · Senior analyst, Planning Office · manager: Sam Ortiz
- 2021-03-01 to 2024-02-09 · Analyst, Budget Division · manager: Pat Kim
- 2019-06-03 to 2021-02-26 · Junior analyst, Budget Division

## Training and certifications
- 2026-08-12 · Course · Advanced forecasting · provider: agency academy · 16 h · G2 · certificate: [pdf](Career/certs/forecasting.pdf) · source: told by Jordan <!-- train:a1s2d3 -->
- 2025-04-30 · Certification · PMP · provider: PMI · expires 2028-04-30 · source: email, PMI, Apr 30 2025 <!-- train:f4g5h6 -->

## Suggested training
- Data storytelling (G2) · why: Sam's feedback asked for shorter briefs, Sep 15 · source: agency catalog · status: suggested 2026-10-06 <!-- sug:j7k8l9 -->

## Skills
- Forecasting: built the Q4 planning model (2026); Advanced forecasting course (2026)
- Briefing senior leaders: three program briefs (2026)

## Goals by year
- FY2026: G1 Ship the Q4 planning model · G2 Grow as a briefer (see Brag sheet FY2026)
- FY2025: G1 Automate the monthly budget report (see Brag sheet FY2025)

## Years
- [[Brag sheet FY2026]] · 14 entries · 3 shares
- [[Brag sheet FY2025]] · 22 entries · closed 2025-09-30
```

- **Now** is the current role. When it changes, the old one moves to
  **Roles** with its end date.
- **Training and certifications:** one line each:
  `date · Course|Certification|Conference|Workshop|Self-study|Mentoring · name · provider · hours (if known) · goal id (if any) · certificate link (if any) · expiry (if any) · source`.
  `source` is `told by <person>`, or the email, calendar event or file it
  came from.
- **Suggested training:** suggestions Marginalia made, each with why
  (the goal, feedback or gap it serves), where it came from, and a status
  of `suggested`, `accepted` (moved to the job jar), `done` (moved to
  Training) or `declined`. Suggestions taken from general knowledge rather
  than the organization's own catalog or email say `source: general
  knowledge, not checked`. A declined suggestion isn't offered again.
- **Skills:** each skill with the evidence for it (entries, training).
  Only skills backed by something in the record.
- **Goals by year** and **Years** are an index; the detail stays in each
  year's brag sheet.

## Brag sheet

```markdown
---
marginalia: brag-sheet
person: Jordan Lee
manager: Sam Ortiz
fiscal_year: FY2026
last_swept: 2026-09-30
---
# Brag sheet FY2026 · Jordan Lee

## Goals
- **G1 Ship the Q4 planning model** — measure: board approves by Nov 14 · from: Sam, 2026-01-20
- **G2 Grow as a briefer** — measure: lead three program briefs · from: Sam, 2026-01-20

## Job jar
- [ ] Draft the data-retention memo (G1) · due 2026-10-17 · from: email, Sam, 2026-10-02 <!-- jar:q7w8e9 -->
- [ ] Data storytelling course (G2) · someday · from: suggested training <!-- jar:r1t2y3 -->
- [x] Send Legal the revised timeline (G1) · done 2026-10-03 <!-- jar:u4i5o6 -->

## Entries
### 2026-10-03 · Delivered · G1
Got Legal and Finance to agree on the planning timeline in one meeting; the board date held.
Evidence: [email: "Timeline agreed"](https://mail.example/msg/abc) · [calendar: Timeline sync, Oct 3]
Episode: ep:q4pl
<!-- brag:k3j2a1 -->

### 2026-09-28 · Praise · G2
Sam: "That brief was the clearest we've had all year." (email, Sep 28)
Evidence: [email: "Re: Program brief"](https://mail.example/msg/def)
<!-- brag:m4n5b6 -->

### 2026-09-15 · Feedback · private
Asked to send drafts 48 hours earlier so reviewers have time.
Evidence: [one-on-one notes, Sep 15]
<!-- brag:p7o8i9 -->

An optional `Episode: ep:<id>` line points an entry at the story behind it
(`episode-format.md`): the entry keeps its dated claim, the episode holds the
story, and no sentence is written in both. Entries from threads the person was
only copied on are never added.

## Shared
- 2026-10-03 · Weekly · Sep 29 to Oct 3 · sent to Sam
- 2026-09-30 · Quarterly · Q3 · sent to Sam
```

The end-of-day roll-up's job jar section shows how each day's time went
across the job jar's items. That estimate is never written to the brag
sheet or to the Hours file; hours come only from timesheets.

- **Entry heading:** `### YYYY-MM-DD · Kind · Goal-id | none | private`.
  Use the date it happened, not the date it was recorded. If the date isn't
  known, use the date it was recorded and add the line `Date: assumed`.
- **Kind** is one of these:
  - `Delivered`: a finished product, decision, fix, analysis or answer.
  - `Led`: chaired, presented, briefed, organized, represented the team.
  - `Enabled`: helped, trained, mentored or unblocked someone else.
  - `Praise`: specific thanks or recognition from someone.
  - `Feedback`: guidance, positive or constructive.
  - `Training`: a course, certification or conference finished. Also added
    to the career record's Training list.
  - `Learned`: a new skill or understanding gained on the job.
  - `Milestone`: a step toward a goal, not yet the outcome.
- **Text:** what happened and its effect, in one or two sentences, outcome
  first. No adjectives about the person ("brilliantly") unless they're in a
  quote. Praise keeps the giver's name and a short exact quote.
- **Evidence:** one or more links or named sources (email subject and date,
  meeting and date, file path, published page). One accomplishment seen in
  several sources is one entry with several pieces of evidence.
- **`private`** keeps an entry out of anything shared unless the person
  includes it for that share. Constructive feedback is private by default.
- **Goals** are optional. Each has a short id (`G1`), the goal in the
  manager's words, a measure if one was given, and who set it and when.
  Without goals, entries use `none`, and nothing is reported as off-goal.
- **Job jar:** open items the person owns or chose to keep: commitments
  they made, asks made of them, accepted training, ideas to come back to.
  Each can link a goal, carry a due date or `someday`, and name its source.
  The goal id links the same item in the end-of-day wrap-up (its job jar
  slices and done items) and on the brag sheet page (Goals: what in the
  job jar serves each goal). Estimated time per goal stays on the day's
  wrap-up; it is never written here (hours come only from timesheets).
- **`last_swept`** is the end date of the last sweep. The next sweep starts
  the day after it.
- **Shared** logs each share sent to the manager: date, cadence, period and
  recipient. It stops the same period being sent twice and shows where the
  next share starts.

## Hours worked

Weekly hours are kept as context for the person's own workload: a
heavy quarter, overtime during a crunch, time away. They are **activity,
not accomplishment**. They never count as an entry, never score the person,
and stay out of anything shared unless the person includes them for that
share.

```text
Career/
  Hours FY2026.csv
```

One row per day, or per week when the source gives only weekly totals:

```csv
date,week_start,hours,leave_hours,leave_type,category,source,imported
2026-09-29,2026-09-28,8.5,0,,Planning model,timesheet,2026-10-06
2026-09-30,2026-09-28,9.0,0,,Planning model,timesheet,2026-10-06
2026-10-02,2026-09-28,0,8,annual leave,,timesheet,2026-10-06
2026-10-16,2026-10-12,,8,annual leave,,planned,2026-10-06
```

- `week_start` is the Monday of the week (or the person's own week start,
  recorded as `week_starts_on` in the career record's front matter). A week
  belongs to the fiscal year its `week_start` falls in.
- `category` is the source's charge code or project, kept in its own
  words. Leave and holidays stay in, as leave hours with their type, so a
  short week isn't mistaken for missing data.
- `source` names where the row came from. `imported` is the date it was
  read. Re-importing the same dates replaces those rows; it never doubles
  them.
- Weeks with no rows are **missing**, not zero, and are shown as gaps.
- Leave goes in its own columns, `leave_hours` and `leave_type`, so a day
  can hold both worked and leave hours. Planned leave ahead is entered
  before it happens, with `source` set to `planned`, and is replaced when
  the timesheet is imported.

**Pay periods.** The career record's front matter holds
`pay_period_start` (the first day of any pay period, for example
`2026-09-20`), `pay_period_days` (default 14) and `pay_period_hours`
(default 80, the US federal biweekly). Pay periods are counted forward
and back from that date; without it, there is no pay period view, and the
person is asked for the date rather than given a guess.

For **this pay period and the previous one**, the page shows each day as a
timesheet (weeks as rows, days as columns, worked plus leave), a day-by-day
chart with the standard day (target divided by the period's weekdays) as a
reference line, and the totals against the target. For the current period
it adds the **plan**: hours still needed to reach the target, the workdays
left (from today, skipping days with leave already entered), and the pace
per day. Past workdays with nothing entered are flagged so the timesheet
can be fixed. The previous period shows how far over or under it ended.

**Source.** The timesheet web page is not configured yet. Until it is,
these all work:

- the page saved as `.html` or `.mhtml` (read with the host's HTML table
  reader; in Marginalia, `marginalia_html_page`);
- an export as `.csv`, `.xlsx` or `.xls`;
- a table or totals pasted into chat.

When the page is named, record it in the career record's front matter as
`hours_source: <name or address>` along with the column that holds the
date, hours and category, so each import reads the same columns.

**Visual and report.** Weekly totals as bars, the person's own typical
week (their median over the range) as a reference line, leave weeks in a
muted color, missing weeks as gaps, and categories as a stacked or small
multiple view when there are several. The report states the range read,
the total and typical week, the heaviest weeks, and puts them beside what
was happening in the brag sheet those weeks ("the 52-hour weeks were the
Q4 model's final fortnight"). It does not compare the person with anyone
else.

## Export

Export never changes the files. Any range can be exported: a week, a
quarter, a year, several years, or the whole career. Formats:

| Export | Contents |
| --- | --- |
| Manager share (weekly, monthly, fiscal quarter) | Outcomes first, grouped by goal; praise; training finished; next focus. Private entries left out. |
| Fiscal year in review | The year's goals with the evidence for each, top accomplishments as STAR vignettes, training, feedback the person chooses to include |
| Career summary | Roles, the strongest accomplishments of each role, training and certifications, skills with evidence, grouped by fiscal year |
| Promotion or job packet | Career summary aimed at a stated role or criteria, with each criterion matched to evidence or marked as not yet shown |
| Hours report | Weekly hours chart and summary for a range, set beside that period's entries. Only when the person asks, or includes it in a share. |
| Full archive | Every file in the folder joined in date order, unchanged |

Markdown always works. Word and PDF use the host's export (Marginalia:
Share → Export as Word or PDF) or a document skill.

## Both files

- HTML comment ids (`brag:`, `jar:`, `train:`, `sug:`) stop an item being
  saved twice. Never change or reuse one.
- A text line that starts with `#` or a field word (`Evidence:`, `Date:`)
  is prefixed with a backslash.
