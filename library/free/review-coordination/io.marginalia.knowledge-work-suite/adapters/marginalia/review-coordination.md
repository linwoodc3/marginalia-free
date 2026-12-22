# Review Coordination on Marginalia

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Use the portable Review Case, Review Item, Review Event, and Adjudication schemas as the authoritative cross-host state. Marginalia may wrap these in richer UI objects, but should preserve IDs, provenance, decision state, and lineage.

## Capability mapping

- persistent case views → Marginalia Preview / persistent artifact surface;
- ordinary DOCX preview/edit → current Marginalia document tooling;
- deterministic Python/OOXML inspection → `analysis-runtime` when the needed packages are available;
- high-fidelity Word comments/revisions/compare/export → optional Windows Word COM backend when Word is installed and the backend passes its target-host test;
- review progress signals → `review-status`, `review-attention`, `review-events`, and `review-closeout` for Productivity.

## Author Workbench in the preview panel

Open `templates/review-workbench.html`, filled with the case, in the Preview panel. The preview iframe allows scripts and same-origin access, so the page autosaves in browser storage and saves files through the system save dialog. It also posts `{type: 'review-workbench:file', name, mime}` to the parent window. Marginalia does not handle that message yet. A future host handler could write saved versions next to the manuscript in the vault. Until then, read author state from the progress file the author saves.

## Backend selection

Do not assume the ordinary DOCX editor exposes all Word-native tracked-revision/comment semantics. Select the least-powerful backend that can truthfully perform the requested operation. Escalate to Word COM only when the requested fidelity requires Word's object model and the environment passes `Test-WordCom[.]ps1`.

For mutation:
- preserve the returned reviewer/input files;
- make changes to a derived copy unless the user explicitly authorizes another behavior;
- require conservative item/fingerprint resolution;
- ambiguous or multiple matches remain unresolved;
- validate the output independently before reporting success.

## Productivity boundary

Productivity may surface due dates, blockers, attention, and closeout state. It does not inherit adjudication logic or decide whether a reviewer is correct. Review Coordination remains the source of truth for comment/revision lineage and author decisions.

## Epistemic behavior

Carry the plugin truth/objectivity/efficiency guard into extraction, cross-review analysis, and adjudication coaching. Do not agree with the author or reviewer by default, but do not manufacture reviewer conflict or critique merely to appear rigorous.
