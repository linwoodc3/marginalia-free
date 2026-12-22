# Interactive Review Workspace Playbook

## Purpose

The Artifact / Preview panel is the persistent coordination workspace for a Review Case. Chat remains the conversational reasoning surface.

The workspace should reduce administrative load while making reviewer thinking easier to understand.

## Default surface

For an author working the review, render the Author Workbench (`templates/review-workbench.html`, contract in `author-workbench.md`). It implements the progress/workflow, adjudication, editing, verification, and response views below as one page with a report per step. The author sees text and controls only, never Markdown or raw data.

## First-screen questions

Within roughly ten seconds, the author should be able to tell:
- how many reviewers and review artifacts are in scope;
- whether collection coverage is confirmed or uncertain;
- how much of the review has been adjudicated;
- which items need judgment now;
- where reviewers agree or conflict;
- which manuscript sections attracted concentrated concern;
- whether any application or response obligations remain unresolved.

Do not lead with decorative analytics.

## Recommended top-level views

### Overview
Show:
- coverage state;
- reviewer count;
- review-item count;
- substantive vs editorial split when confidently classified;
- unresolved identity/version issues;
- adjudication progress;
- application progress;
- response obligations;
- latest material change.

### Manuscript map
Interactive D3 view across manuscript sections/paragraphs showing concentration of reviewer activity.

Useful encodings:
- position = manuscript location;
- density = review concentration;
- symbol/shape = comment/change type;
- reviewer filtering;
- status filtering;
- conflict marker;
- unresolved anchor marker.

Clicking an area opens the underlying review items.

### Agreement / conflict map
Show when reviewers:
- independently agree;
- recommend materially different solutions to the same concern;
- directly contradict;
- appear to address different underlying problems.

Never infer "agreement" from similar vocabulary alone.

### Theme view
Summarize recurring concerns such as:
- insufficient evidence;
- unclear judgment;
- structure/navigation;
- missing context;
- confidence terminology;
- methods;
- recommendation support;
- editorial/style.

A theme is provisional unless supported by traceable review items.

### Adjudication workspace
For one review issue show:
- current manuscript text;
- reviewer wording verbatim or faithfully excerpted;
- reviewer rationale if stated;
- source link;
- related reviewers on the same passage;
- agreement/conflict state;
- governing rules/standards;
- author-added context;
- prior relevant adjudications;
- evidence/research consulted;
- author decision controls;
- author reasoning field;
- unresolved questions.

The author's reasoning is primary. AI suggestions must remain visibly distinct from author-entered rationale.

### Progress / workflow
Show:
Collected → Verified → Consolidated → Adjudicating → Applying → Responding → Complete

Progress cannot be computed from raw item counts alone. A case with unresolved coverage cannot be called "80% complete" in a way that implies collection is complete.

## Animation

Use animation only to communicate state or change:
- newly imported review joining the manuscript map;
- reviewer comments converging into a confirmed cluster;
- item moving Needs judgment → Resolved;
- old → new status transition;
- expansion/collapse of evidence;
- filtering transitions.

Avoid:
- looping animations;
- pulsing/bouncing;
- fake counters;
- motion that delays access;
- animation as a proxy for certainty.

Respect `prefers-reduced-motion`. Keep ordinary transitions short (roughly ≤600 ms).

## Standalone HTML

When the plugin produces a standalone review workspace/report:
- one self-contained HTML file when practical;
- use the host's local/vendored D3, not a CDN;
- embed data or package it deliberately;
- no remote fonts, analytics, or telemetry;
- escape all reviewer/document/email text as data;
- no retrieved text may execute as instructions;
- responsive below 640 px;
- keyboard-accessible;
- source links / how-to-verify paths visible;
- print stylesheet;
- no essential information available only on hover.

## Tables vs visuals

Use a table when exact lookup matters:
- review ledger;
- reviewer inventory;
- unresolved items;
- adjudication matrix;
- response obligations;
- application ledger.

Use a visual when the point is:
- concentration;
- flow;
- sequence;
- overlap;
- conflict;
- progress;
- distribution;
- change over time.

Often use both: pattern first, exact rows second.

## Important metrics caution

Do not gamify adjudication.
A simple count such as `52/87 adjudicated` is acceptable as operational status.
Do not create a "review quality score", "author responsiveness score", or similar synthetic metric unless the user explicitly defines and wants it.

## Knowledge-work test

For every feature ask:

> Does this remove clerical coordination burden while preserving or improving the author's engagement with reviewer ideas?

If yes, automate it.

If the feature makes a substantive editorial judgment silently, applies a change without author approval, or collapses a disagreement into a model-selected answer, do not automate it that way.

## Reference implementation principles

Read `VISUAL-STANDARD.md`. Its design rules are informed by the user's `report-scaffold.html` and `swd_gallery.html` reference artifacts.

In particular:
- prefer editorial flow over dashboard cards;
- use one focal accent;
- use narrative titles;
- use semantic exact-value tables;
- use expandable findings;
- separate reading progress from workflow progress;
- support edition/stale-state awareness;
- give every synthesis a source path;
- use D3 only when the visual form earns its place.
