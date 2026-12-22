# Review findings (the review template in Marginalia)

**When someone says "review this document" in Marginalia, the result is the Review findings panel: what needs the writer, in the order to fix it, with a fix button on every passage.** It is built for a busy writer who wants to reach a good draft, not read a report. Outside Marginalia, use the draft review page instead (`draft-review.md`).

Reader, objective, action, impression:

- **Reader:** the author, short on time, wants the good draft.
- **Objective:** know what to fix, why, and in what order.
- **Action:** fix the argument first, then the numbers, then the house rules. Accept or reject each fix.
- **Impression:** short, calm, in control. Nothing changes until the writer accepts.

## What the agent sends

**One fenced `marginalia-findings` block holding a JSON array. Marginalia renders it; the agent never lays out the panel itself.**

```
{ "id", "testType": "conformance" | "inquiry" | "execution",
  "standard",   // the rule or question checked, as a plain question or rule
  "source",     // REQUIRED: where the rule comes from, or "House convention — not independently sourced"
  "status": "pass" | "fail" | "open" | "external_unavailable",
  "detail",     // REQUIRED: why — what is wrong in THIS passage, what was checked
  "documentPath", "blockRef", "location", "suggestion"?, "sourceExcerpt"?, "sourcePath"? }
```

- **Every finding points to its reason.** `detail` says why this passage fails; `source` says where the rule comes from. A finding without both is a verdict, not a correction. If no authority exists, say so in `source`.
- `blockRef` is the exact passage, so Show in document can highlight it and Fix this passage can rewrite it. Give it on every fail or open finding in a Word review.
- Lead `detail` with the problem. Round status ("Re-check: unchanged") is noise in a one-line summary; the panel skips it, but write the problem first anyway.
- Keep `standard` stable across rounds: the next review is compared rule by rule, so a reworded standard reads as a new check.

## Which section a check belongs in

| Section (as shown) | `testType` | finalize-deliverable kinds |
|---|---|---|
| Does the argument hold up? (Inquiry — gaps, assumptions, counterevidence) | `inquiry` | argument, evidence |
| Do the numbers check out? (Execution — calculations, reruns, robustness checks) | `execution` | recomputed figures, tables, arithmetic |
| Does it follow the house rules? (Conformance — style, structure, sourcing rules) | `conformance` | style, structure, required sections, source line, figures, clean file |

## How the panel reads (the design rules)

- **Headline states the state:** "11 of 12 checks need you" on a first review; "6 fixed, 7 still failing" on a later round of the same document (a fixed copy such as "Draft (v2).docx" counts as the same document). Reopening the same review is not a new round.
- **Subtitle says where to start:** "Start with the argument: 3 to fix, then 8 more."
- **One line of reassurance:** "Fixes go into a copy. Nothing changes until you accept."
- **One filled button:** Fix all N passages. Everything else is quieter.
- **Work order:** argument, numbers, house rules. Polishing a sentence the argument fix will rewrite is wasted work.
- **Section headers stand out:** a plain question in full text colour, the original test label beneath, the count on the right. Every section folds; passed sections start folded.
- **Rows fold to one line:** status, rule, gist. Only the first finding that needs the writer is open. An open row shows Why, Basis, the passage behind a toggle, then Fix this passage (button) and Show in document · Fix it my way · Dismiss (text links).
- **Colour:** taken from the active Obsidian theme, light and dark. One accent marks what needs the writer: the status word, the count, the open row's rule, and the one filled button. No tinted boxes.

Source of truth for the rendering: `marginalia/src/previewView.ts` (`renderFindings`, `renderFindingRow`, `findingsHeadline`, `findingsSubtitle`) and the `.marginalia-findings-report` rules in `marginalia/styles.css`; tests in `marginalia/test/findingsPanel.test.mjs`.
