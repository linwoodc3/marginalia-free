# Review reports: evidence beside the decision

The user selected `chiefs_simulation_review_report.html` as a preferred
example on October 4, 2026. Reproduce its connection between an issue,
attributed source quotations and a proposed resolution. Choose the content
and layout for the current question rather than copying its subject or counts.

Lead with useful coverage and current status. Organize the main report around
substantive tensions or decisions. For each issue, include:

1. The relevant manuscript excerpt and its location.
2. A concise explanation of the issue, clearly distinguished from source text.
3. Direct reviewer quotations, each with the reviewer/source name, comment ID
   and available source file/version/location beside it.
4. A separately labeled proposed resolution, its rationale and the decision
   still needed from the author. Show an approved disposition only when recorded.

Place quotations beside the claims they support. Quote only wording checked
against the supplied source. Mark omissions and label paraphrases. Never
invent source names, IDs or locations; identify missing attribution plainly.
Label simulations and simulated reviewers so a named publication is not
presented as having actually reviewed the work.

Provide links to underlying sources and an exact review matrix as supporting
detail. Use expandable evidence when the artifact surface supports it, but
keep each issue and its decision status easy to scan. Add visuals when they
explain a review pattern; the attributed evidence remains directly accessible.

Marginalia's runtime report guidance carries this preference. Reports made
with `marginalia_make_report` can represent issues as sections, excerpts and
quotations as labeled notes, and the review matrix as a structured table.
Keep report-specific evidence out of the reusable guidance.

## One layout for every review-style report

The report library (`src/agent/viz/viz.ts`) has `issue`, `details` and
`links` blocks. An issue renders as an accordion item, one open at a time:
the excerpt and its location, the problem, attributed quotes, then a
separately boxed proposed resolution and the decision still needed. These
reports use it:

- Review coordination and paper reviews written by the agent, through
  `marginalia_make_report` (runtime guidance describes the issue fields).
- The saved paper-review report (`findingsToHtml`): each fail/open finding
  is an issue. Findings may carry `location` and `suggestion`.
- Investigate: evidence grouped by source, each quote beside the claim it
  supports, quotes not found in their source flagged in red.
- Debate: the adjudicator's synthesis labelled as a proposal, each material
  disagreement an issue pending the reader's judgment, and a ledger of
  unsupported, missing, uncertain and agreed points.

Investigate, Debate and review findings open in the preview without writing a file; the reader keeps one with "Save to Marginalia Exports", and saving the same page twice reuses the file. Knowledge-work outputs (evidence ledgers, decision records, action lists, frames, state of work) use the artifact builders in `src/agent/viz/artifacts.ts`; see `plans/ARTIFACT_PREVIEWS_PLAN.md`.
