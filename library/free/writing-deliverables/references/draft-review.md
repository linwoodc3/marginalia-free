# Draft review (before it goes out)

**The draft review page answers one question for the author: can this file go out now, and if not, what stops it?** It serves the *finish* stage — check and clear — after coordination and revision are done, and before dissemination.

- `templates/draft-review.html` is the page; `scripts/build_draft_review.py` fills it from the Word file and the skill's findings.
- The page leads with a verdict, then review leftovers, content blockers, suggestions, every check (including checks that did not run), clearance and the release decision.
- The author decides everything that matters: fix or accept each blocker, record sign-offs, release or hold. The page never sends anything.

## What the builder checks by itself

**Mechanical checks read the file and nothing else; each one is listed with its result and "Automatic check".**

- **Review leftovers (blockers):** tracked changes, comments (counting notes from "Marginalia" separately), placeholder text such as "(draft)", "TBD" or "[insert …]"; names other than the author's in the file properties (`--author`) are a suggestion.
- **Figures:** every image needs a caption; figure content (axis labels, units, source line) is listed as **Not run**, because images are not read automatically.
- **House style** (`--style house`, the default): at most two paragraphs; each opens with a bold claim, followed by one or two framing sentences and at most three bullets; possible passive voice is a note, labelled as a pattern match.

## What the skill adds

`finalize-deliverable` writes a findings file and passes it with `--findings`:

```
{ "findings": [ { severity: "blocker" | "should" | "note", dimension, problem, passage?, rule?, source?, suggested_fix? } ],
  "checks":   [ { id, label, dimension, status: "passed" | "failed" | "not_run", detail } ] }
// dimension: argument | evidence | style | figures | clean
```

- A check that only confirms something is present (for example, that a source line exists) carries `partial: true`; a heading whose checks are all partial shows **Partly checked**, never Passed.
- `dimension` puts each finding and check under one of the page's five headings: Argument, Evidence and facts, Structure and style, Figures, Clean file. A heading with no checks shows **Not checked**.
- `problem` is one plain sentence naming what is wrong; `passage` is the exact text from the document (it is matched to a paragraph only when it occurs once).
- A blocker is something that must not go out unaddressed: an unsupported consequential claim, a wrong fact, a missing required section, a release requirement not met. Style preferences are never blockers unless the stated standard makes them mandatory.
- List every check you were asked to run. If you could not run one, record it as `not_run` with the reason; a check that did not run is not a pass.
- `suggested_fix` is shown as the assistant's suggestion. Never mark a finding fixed or accepted for the author.

## Clearance and release

Pass required sign-offs with `--clearance` as `[{ "role": "Editor", "name": "…", "required": true }]`. Release stays disabled until every blocker is fixed or accepted with a reason and every required sign-off is recorded. Holding is always available. A release decision applies to the exact file it was made on: rebuilding for a changed file (`--previous`) keeps decisions and sign-offs for findings that still exist but clears the release decision.

## Data contract (`draft-review/1`)

```
schema      "draft-review/1"
title, checked_at
document    { name, hash, version_label?, paragraphs: [ { id, text } ] }
findings    [ { id, check_id, dimension, severity, problem, passage, paragraph_id, location, rule, source, suggested_fix, by: tool|assistant } ]
checks      [ { id, label, dimension, status: passed|failed|not_run, by: tool|assistant|author, detail } ]
clearance   [ { role, name, required } ]
decisions   { <finding id>: { status: open|fixed|accepted, why, at } }      // the author's
approvals   { <role>: { name, note, at } }                                  // the author's
release     { decision: release|hold, why, by, at } | null                 // the author's
```

Finding ids are stable for the same check, problem and passage, so a rebuild keeps the author's decisions. Decisions for findings that no longer exist are reported in a note, never applied to new findings.

## Coming from the review workbench

When Wrap up in the review workbench is signed off, its next step is "Check the draft before it goes out". In Marginalia that starts this review on the review copy; standalone, ask the assistant to run `finalize-deliverable` on the final file. A review copy that still holds reviewers' changes, comments or Marginalia's notes will show them as leftovers to clean before release.
