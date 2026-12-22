# Review Workspace Template Guide

These templates are part of the Review Coordination plugin because presentation affects whether the author can understand and adjudicate distributed review efficiently.

They are not decorative exports. They are working views over Review Case data and, where the host supports editing, should behave as editable report surfaces.

## Selection rule

Default to the simplest representation that helps the author do the work.

- **Organization Response Matrix** — Who responded, what did they say, and what do I need to do?
- **Review Overview** — Where does the whole coordination process stand?
- **Manuscript Attention Map** — Where are reviewers concentrating concern?
- **Adjudication Workspace** — What should I do with this specific review issue, and why?

A Review Case report may combine these modules.

## Editable report requirement

The report shown in the host's Artifact / Preview panel should be editable where the host supports editable HTML/report artifacts.

Editable content includes:
- report title/dek;
- synthesis prose;
- section headings;
- organization/reviewer rows;
- concern summaries;
- author notes;
- adjudication rationale;
- disposition explanations;
- response-obligation notes;
- caveats;
- source notes that the author explicitly edits.

Derived visual marks and computed counts should not become free-text truth. If a user edits underlying structured rows, the visual should regenerate from that data. If a user edits narrative prose, preserve it as author-authored report text.

## DOCX output requirement

The report must be exportable as a **real, editable DOCX**, not a screenshot of the HTML.

Mapping:
- report title → Heading 1 / title;
- section title → Heading 2;
- subsection → Heading 3;
- dek/standfirst → introductory body text;
- organization response matrix → real Word table;
- exact review ledger → real Word table;
- adjudication rationale → editable paragraphs/table cells;
- source hyperlinks → Word hyperlinks where possible;
- expandable HTML evidence → expanded supporting text, appendix, footnote, or endnote;
- D3/SVG chart → vector/high-resolution image with title, takeaway, source/method line;
- caveat/stale warning → visible note box or paragraph;
- case edition/version → document metadata/front matter;
- reviewer response obligations → real Word table or section.

Do not rasterize text or tables merely to preserve HTML appearance.

## Template 0 — Author Workbench (default for doing the review)

File: `templates/review-workbench.html` · Contract: `references/author-workbench.md`

Use this whenever the author is working the review, not just looking at it. It covers all eight steps (who answered, what they asked for, agreement/conflict, decisions, editing a new version with margin notes, checking edits, replying to reviewers, wrap up), each with a step report and status. It is plain text throughout, built for authors who do not know Markdown.

The templates below are for reporting, printing, and handoff.

## Template 1 — Organization Response Matrix

File: `templates/org-response-matrix.html`

### Why it exists
This should often be the default coordination view because exact lookup matters more than a chart.

The author needs to know:
- reviewer / organization;
- whether a response was found;
- what form it took;
- high-level concerns;
- whether comments were substantive or editorial;
- response obligation;
- unresolved completeness/identity/version issues.

### Recommended columns
- Organization
- Reviewer
- Response state
- Main concern(s)
- Substantive items
- Editorial items
- Response obligation
- Status

Keep only 5–8 visible columns by default. Put full provenance, filenames, message references, and notes in expandable row detail.

### Interaction
- filter by response state;
- filter by org/reviewer;
- show only substantive;
- expand row for source evidence;
- click org/reviewer to focus related ReviewItems;
- sort by status/outstanding work;
- edit author-facing synthesis/notes without changing extracted source evidence.

### DOCX mapping
Export the matrix as a real Word table. Preserve organization/reviewer identity, concern summary, status, and obligation columns. Detailed provenance can follow as a supporting section.

## Template 2 — Review Overview

File: `templates/review-overview.html`

Use for:
- first look when reopening a case;
- status check before returning to adjudication;
- printable coordination brief;
- handoff to coauthor/editor.

Should include:
- coverage state;
- expected/found/confirmed reviewers;
- substantive review items;
- items still requiring judgment;
- conflicts;
- unresolved anchors;
- response obligations;
- short synthesis of what reviewers are collectively reacting to.

The author may edit the synthesis prose. Derived counts remain generated from case data.

## Template 3 — Manuscript Attention Map

File: `templates/manuscript-attention-map.html`

Use D3 when the author needs to see where reviewer attention clusters across the manuscript.

The exact review table remains available below the visual.

DOCX export should include:
- narrative title/takeaway;
- exported SVG/PNG chart;
- short explanatory paragraph;
- underlying exact table when useful;
- source/method line.

## Template 4 — Adjudication Workspace

File: `templates/adjudication-workspace.html`

This is the author-judgment surface for one issue.

Show:
- manuscript text;
- reviewer comments/changes;
- related reviewer views;
- explicit disagreement;
- rules/standards;
- author-added context;
- precedent;
- evidence;
- author decision;
- author reasoning;
- source verification links;
- revision history of the adjudication.

AI-proposed reasoning must never be inserted into the author-reasoning field as though the author wrote it.

### DOCX mapping
For a consolidated adjudication report, each issue should export as a structured section or table row with:
- issue/location;
- reviewer(s);
- proposed change;
- author decision;
- author rationale;
- applied change;
- source/provenance;
- response implication.

## Preview-panel use

When the host renders standalone HTML in the Artifact / Preview panel:
1. derive template data from current Review Case;
2. stamp case-state version and manuscript hash/version;
3. render smallest useful template or composed report;
4. show stale warning if source state changes;
5. preserve user filters locally without mutating Review Case;
6. allow edits only in designated author-editable fields;
7. persist author edits back to structured Review Case/report state;
8. provide source/jump actions back to DOCX/email/files where supported.

## Standalone report use

For a saved report:
- embed the data needed for the view;
- use local/vendored D3;
- no CDN/network requirement;
- include print CSS;
- include sources/how-to-verify;
- no essential hover-only information;
- mark edition/generated timestamp;
- warn when viewing superseded edition.

## Visual style

Follow `report-scaffold.html` / `swd_gallery.html` principles:
- editorial page, not card farm;
- narrative headline;
- one focal accent;
- muted context;
- semantic tables;
- thin hairlines;
- direct labels;
- expandable findings;
- source line;
- strong print behavior;
- reduced motion;
- D3 only when pattern is easier to see than read.
