# Review Workspace Visual Standard

## Reference standard

This plugin's standalone HTML workspace should follow the interaction and visual logic demonstrated by the user's `report-scaffold.html` and `swd_gallery.html` reference artifacts:

- editorial reading hierarchy instead of a generic admin dashboard;
- D3 as an explanatory layer;
- one focal accent and muted context;
- narrative titles that state the point;
- expandable findings for detail;
- exact data in semantic tables;
- progress/state shown without gamification;
- edition/history awareness;
- stale-state warnings;
- source/method lines;
- print-safe output;
- reduced-motion support;
- local/offline assets only.

Do not mechanically copy a brand. Reuse the interaction principles.

## Design principle

The page should answer:

> What do my reviewers care about, where do they agree or disagree, what still requires my judgment, and what do I need to do next?

It should not answer:

> How many colorful widgets can fit on the screen?

## Information architecture

A Review Case standalone workspace should normally contain:

1. Masthead
2. Coverage / case-state caveat, if needed
3. Review-case brief
4. Progress / fieldwork tracker
5. What reviewers are telling you
6. Manuscript attention map
7. Agreement / conflict
8. Needs your judgment
9. Exact review ledger
10. Decisions already made
11. Application / response obligations
12. Sources / how to verify
13. Case history / editions

Not every case needs every section.

## Masthead

Use:
- case/manuscript title;
- short dek explaining the review state;
- author/project metadata;
- current case edition/version;
- last materially updated time;
- coverage state.

Avoid a dense control toolbar above the message.

## Stale-state behavior

Borrow the `report-scaffold.html` principle: if the author is viewing a superseded case edition or the underlying manuscript/review set changed after the view was generated, make that impossible to miss.

Examples:
- `This view was generated before the latest RAND attachment was added.`
- `The canonical manuscript changed after 3 adjudications. Revalidation required.`

A stale view may remain readable but must not masquerade as current.

## Review-case brief

Use one quiet summary panel, not a card farm.

Lead with a plain-language synthesis such as:

> Four reviewers independently questioned the evidence supporting Judgment 2. Two recommend stronger sourcing; one recommends lowering confidence; one asks for a clearer explanation rather than a different judgment. Nine substantive items still require your decision.

Below it, allow expandable findings with:
- finding title;
- number of underlying review items;
- reviewer count;
- exact source rows;
- why the finding was grouped;
- disagreements within the group;
- unresolved ambiguity.

## Progress tracker

Adapt the scaffold's fieldwork tracker.

Operational stats may include:
- reviewers expected / found / confirmed;
- returned artifacts;
- substantive review items;
- adjudicated items;
- unresolved anchors;
- application failures;
- reviewer responses still owed.

Do not calculate a single "quality" score.

Progress must be stage-aware:
`Collected → Verified → Consolidated → Adjudicating → Applying → Responding → Complete`

If coverage is uncertain, the tracker must show that uncertainty rather than presenting a misleading completion percentage.

## Visual routing

### Use a table when exact lookup matters
Examples:
- reviewer inventory;
- review-item ledger;
- adjudication matrix;
- missing/ambiguous artifacts;
- response obligations;
- application ledger.

Style:
- semantic HTML `<table>`;
- no boxed spreadsheet grid;
- muted bold headers;
- hairline horizontal rules;
- descriptive column first;
- numbers aligned;
- one focal row/cell only when meaningful;
- row expansion for evidence/provenance;
- source links quiet but visible.

### Use BAN + Table when one operational fact matters
Example:

**9**
substantive items still need your judgment

Beside a quiet table of those nine items.

This is useful for "what do I need to do now?" but should not be overused.

### Use manuscript attention map for concentration
D3 plot across sections/paragraphs.

The visual should reveal:
- where comments cluster;
- which reviewers contributed;
- substantive vs editorial where confidently classified;
- unresolved anchors;
- conflict clusters.

Clicking a mark filters/focuses exact underlying rows.

### Use agreement/conflict network only when relationships are the story
Nodes can represent reviewers, themes, or review items.
Edges must have a defined meaning, such as:
- same concern;
- supports same change;
- directly contradicts;
- shared evidence issue.

Avoid a network "hairball." If relationships are not clearer than a grouped table, use the table.

### Use flow/Sankey sparingly
Useful to show review items moving through:
`Collected → Grouped → Adjudicated → Applied → Responded`

Do not use if a simple stage tracker communicates the state more clearly.

### Use Gantt/timeline only for real sequence/timing
Useful for:
- circulation rounds;
- returned review dates;
- revised manuscript editions;
- response deadlines.

### Use slope/change views for edition-to-edition deltas
Example:
- unresolved substantive issues fell from 19 to 7;
- 3 new issues appeared after a revised draft.

Do not imply the lower count means better analysis without context.

## D3 focus interaction

Adopt the SWD gallery interaction:
- ordinary marks remain muted;
- the selected/focal item receives the accent;
- context fades but remains visible;
- click again resets;
- tooltip gives exact values;
- no color rainbow by reviewer unless there is a strong reason;
- direct labels where practical.

The accent should mean "look here," not merely decoration.

## Narrative chart titles

Bad:
> Comments by section

Better:
> Reviewers concentrated substantive concerns in the evidence and findings sections

Bad:
> Reviewer network

Better:
> RAND and CSIS disagree on confidence, while CNAS is asking for clearer evidentiary explanation

Titles may state only conclusions supported by the underlying case data.

## Expandable findings

Use accessible `<details>` / `<summary>` patterns for:
- thematic synthesis;
- grouped reviewer concerns;
- caveats;
- case-history releases;
- supporting evidence.

Opening a finding should reveal the exact review items and sources behind the synthesis.

## Editions and case history

A Review Case changes over time. Standalone artifacts should support an edition/history model where useful.

Examples:
- Initial consolidation
- After author adjudication round 1
- After revised manuscript
- Final response package

Each edition should record:
- generated time;
- case-state version;
- canonical manuscript hash/version;
- included review artifacts;
- material changes since prior edition.

Viewing an older edition must show a stale/superseded banner.

## Reading-progress rail

A subtle reading-progress rail is appropriate for longer review reports. It indicates reading position, not adjudication completion.

Never confuse:
- **reading progress**
with
- **review-case progress**.

## Animation

Animation should explain state change:
- focal marks acquire accent after neutral context appears;
- a newly imported reviewer appears in the manuscript map;
- a confirmed grouping converges;
- an adjudicated item transitions to resolved;
- edition delta draws from prior → current.

Use one orchestrated focal moment, not continuous motion.

Requirements:
- respect `prefers-reduced-motion`;
- print path disables motion;
- animation cannot hide data;
- no looping;
- no fake "loading" theatrics;
- transition should be interruptible and brief.

## Source lines

Every visual synthesis should have an inspectable basis:
- source review files/emails;
- ReviewItem IDs;
- manuscript edition;
- case-state version;
- extraction backend when relevant.

A concise source line may sit below the visual with drill-down available.

## Export

Standalone HTML should support:
- Print brief
- Print all
- optionally export individual visual SVG/PNG when the host supports it

Print:
- light theme;
- no hover-only content;
- findings needed to understand conclusions expanded;
- repeated table headers;
- avoid clipped visuals;
- source lines remain;
- controls hidden;
- grayscale still understandable.

## Theme

Support:
- system;
- light;
- dark.

Maintain strong contrast and a calm editorial palette. One focal accent should normally carry the narrative emphasis.

## Anti-patterns

Do not:
- build a card grid because "dashboard";
- show reviewer avatars as decoration;
- create pie charts for disposition status when a sentence/table is faster;
- use red/amber/green without text labels;
- use animation to create urgency;
- hide reviewer wording behind synthesis;
- collapse conflicting comments into a single AI-written "consensus";
- turn adjudication into a score or game.

## Bundled templates

Do not regenerate every review workspace from a blank page. Start from the bundled templates in `templates/` and adapt them to Review Case data.

The bundled Organization Response Matrix is the default when the author needs exact organization/reviewer status and concerns.

The templates are intentionally lightweight structural exemplars. the host may enrich them with its local D3 runtime and host editing controls while preserving the documented semantics.
