# Productivity page review

The 33 sample pages come from [`scripts/build-artifact-catalogue.mjs`](../../scripts/build-artifact-catalogue.mjs). This review uses each page's generated HTML and the builders behind it. It checks the reader, the result the page must deliver, the next action, and the impression it should leave (ROAM). It is a code and content review, not a browser visual sign-off.

## Rules applied

- Lead with the finding, decision, or first action. A caveat goes first only when acting before reading it would mislead the reader.
- Show a calendar when dates must be planned together. A single date belongs beside its item. Day detail suits the person doing the work; wider spans suit managers and executives.
- Use a figure when comparison, sequence, or density is faster to see than to read. Keep exact numbers in the table twin. Do not add a chart to repeat a short list.
- Keep the source and any decision-changing gap visible. Fold methods, history, extra talking points, and supporting detail with a useful summary.
- Open linked originals in the system's default app. For a reply draft with a source email, show that original beside Copy so the person can reply in the existing conversation when the email app supports it. A generic Open in email draft starts a new message and must say so.
- The accent marks what needs attention. Titles and chart headlines state a finding; they do not merely name a topic when a finding is known.

## Page-by-page decisions

| Sample page | Reader (R) | Result and action (O/A) | Impression (M) | Time and visual decision |
| --- | --- | --- | --- | --- |
| `actions` | Person with assigned work | Do the overdue item first. | Direct | Keep the dated list and folded calendar; the list carries the exact owner and date. |
| `brag-sheet-share` | Person sending a weekly share | Review the entries, then send the share. | Evidence bound | Keep the calendar folded; it supports chronology but does not precede the entries. |
| `brag-sheet` | Person managing career evidence | Pursue the named next opportunity and verify the goal evidence. | Grounded | Keep evidence-by-week figures and timeline; the charts reveal gaps across weeks, with exact entries below. |
| `commitments-ledger` | Assistant or executive | Resolve the overdue commitment. | Accountable | Keep the folded due-date calendar after the owed lists. |
| `day-ahead-brief` | Executive preparing for tomorrow | Decide on the 2:00 item and get the missing pre-reads. | Prepared | Keep the day calendar and meeting-by-meeting detail; fold logistics and later context. |
| `decision-record` | Named decision maker | Choose a launch date or state what would change the choice. | Careful | One revisit date needs a label, not a calendar; alternatives and evidence can fold. |
| `delegated-inbox` | Executive and assistant | Decide the two messages reserved for the executive. | Clear ownership | No extra calendar for two dated requests; keep drafts and coverage distinct. |
| `email-catch-up` | Person returning to mail | Approve the first blocked item, then check the incomplete coverage. | Honest | Put the action before the caveat while retaining the gap; two due dates do not earn a calendar. |
| `evidence-ledger` | Analyst checking claims | Check the three unsupported or unknown claims. | Calibrated | Keep claim and gap tables; no time view without dated work. |
| `frame` | Person starting an assignment | Agree the definition of done. | Focused | Plain facts beat a chart; fold assumptions and unknowns. |
| `generic-glossary` | Contract reader | Find the translation of a term. | Precise | Keep the term table; remove the empty “Results are below” lead. |
| `loop-state` | Person resuming work | Check the cost-table totals next. | Oriented | Keep stage and open-work summaries; no calendar in the sample. |
| `managers-overview` | Manager of managers | Answer the first staffing ask. | Decisive | Keep asks and risks ahead of development context; two asks do not need a grid. |
| `morning-rollup-executive` | Board chair | Address workbench adoption and the funding decision. | Strategic | Month or quarter on request; fold the calendar and extra talking points. |
| `morning-rollup-ic` | Individual contributor | Resolve the cost-data blocker and plan today's work. | Practical | Show a compact day calendar; Day, Work week, and Month remain available. |
| `morning-rollup-manager-of-managers` | Manager of managers | Clear the reviewer tooling decision. | At the right altitude | Fold the fortnight/month calendar; keep the ask before optional talking points. |
| `morning-rollup-senior` | Chief operating officer | Decide on shared data-skills funding. | Concise | Fold the month/quarter calendar; dates remain in the due-out rows. |
| `morning-rollup` | Manager | Approve or reject the contract-analyst ask. | Actionable | Show a compact day calendar; put the ask before extra talking points. |
| `one-on-one` | Manager meeting Ana | Agree a heads-up rule for late work. | Fair | The meeting date in the title is enough; keep prior notes folded. |
| `org-brief` | Executive | Decide whether to fund the data-skills program. | Strategic | Keep the deadline beside the decision; no standalone calendar or decorative chart. |
| `person-record-employee` | Employee reading own record | Understand the stated objectives, ratings, and reasons. | Fair and transparent | Keep the category view and journal; no calendar or ranking. |
| `person-record` | Manager reviewing a record | Follow up on the overdue agreement before rating. | Evidence bound | Keep the category view; fold older years and supporting notes. |
| `production-tracker` | Manager unblocking delivery | Approve costs and review the next waiting item. | Operational | Keep stage bars and a folded Gantt; calendar sits after obligations and before comparisons. |
| `scheduling-queue` | Assistant arranging time | Get the executive's yes or no and resolve conflicts. | Reliable | Keep the deadline calendar folded; request and conflict lists carry the immediate action. |
| `stakeholder-card` | Executive before a meeting | Listen on renewal and avoid committing before Legal responds. | Prepared | The meeting time belongs in the heading; relationship history stays folded. |
| `state-failed-checks` | Person checking an invalid preview | Supply a source or mark the claim unverified. | Candid | Keep the warning visible; the generic table preserves the claim without certifying it. |
| `state-not-known` | Person needing an answer | Obtain the Legal reply or tracked-changes file. | Honest | No chart or calendar can fill an evidence gap. |
| `state-nothing-needs-you` | Person checking a list | Stop; all items are done. | Reassuring without filler | No calendar or chart; the clean state is the result. |
| `state-partly-done` | Person checking progress | Connect or supply the missing March email thread. | Specific | Keep the incomplete-work notice; no time visual for one open item. |
| `team-goals` | Manager enabling a team goal | Get Finance's cost data. | Outcome focused | Keep goal status and the folded due-date calendar. |
| `team-overview` | Manager checking record coverage | Make the overdue follow-up and inspect thin notes. | Fair | Keep the coverage figure, which counts evidence rather than scoring people. |
| `trip-itinerary` | Traveler and assistant | Confirm the one missing dinner booking. | Dependable | Keep day-by-day times and a folded calendar; contacts and logistics remain secondary. |
| `upward-report` | Manager receiving a report | Decide on the analyst request. | Direct | Keep dated commitments and a folded calendar; delivered results stay visible after the ask. |

The sample pages still need a real-browser pass for layout, keyboard interaction, and both themes. Do not treat this review as proof of rendered appearance.
