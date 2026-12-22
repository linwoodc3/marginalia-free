# Editable Report → DOCX Mapping Contract

## Goal

A Review Coordination report is not complete if it can only be viewed as HTML. the host should be able to turn the current report into an editable DOCX suitable for circulation, handoff, archival, or continued editing.

## Source of truth

The DOCX must be generated from structured Review Case/report data, not by scraping pixels from the preview.

The preview and DOCX are two renderings of the same underlying report model.

## Report model

Recommended fields:

```text
Report
  title
  dek
  edition
  generatedAt
  coverageState
  sections[]
    id
    title
    standfirst
    narrativeBlocks[]
    tables[]
    visuals[]
    findings[]
    sourceNotes[]
```

Author edits to narrative/report fields persist back to this model.

Computed data remains derived from Review Case.

## Editable vs computed

### Author-editable
- titles/headings;
- synthesis prose;
- concern summaries;
- author notes;
- adjudication rationale;
- disposition explanation;
- response language;
- caveats written by the author.

### Computed / protected
- reviewer identity from source;
- extracted comment text;
- tracked-change text;
- source hashes;
- counts derived from ReviewItems;
- case-state version;
- source provenance;
- application validation;
- completion state.

A user can correct computed data through an explicit correction workflow, but ordinary prose editing should not silently rewrite extracted evidence.

## DOCX structural mapping

| Report element | DOCX element |
|---|---|
| Title | Title / Heading 1 |
| Dek | Intro paragraph |
| Section | Heading 2 |
| Subsection | Heading 3 |
| Narrative | Normal paragraph |
| Pull finding | Emphasized paragraph or quote style |
| Organization matrix | Word table |
| Review ledger | Word table |
| Adjudication record | Word table or structured subsection |
| Caveat | Note paragraph / bordered table cell |
| D3 visual | SVG or high-resolution PNG |
| Source line | Caption/source paragraph |
| Hyperlink | Word hyperlink |
| Expanded evidence | Appendix, footnote, endnote, or supporting paragraph |
| Case metadata | Front matter / document properties |

## Tables

Use real DOCX tables.
- repeat header rows;
- avoid splitting important rows where possible;
- allow landscape only when necessary;
- remove low-value columns before shrinking font;
- keep reviewer/org columns readable;
- preserve hyperlinks and source identifiers.

## Visuals

Prefer SVG if the DOCX toolchain preserves it reliably; otherwise use high-resolution PNG.

Every visual inserted into DOCX must include:
- narrative title;
- optional subtitle;
- source/method line;
- alt text or descriptive caption where supported.

The chart is supplementary. Exact review records must remain available as text/table where needed.

## Tracked-change verification

If the host can show tracked changes in DOCX preview, the report may link from a row/item to the review source while in the app. A standalone exported DOCX should preserve enough source detail (file/reviewer/comment/location) for later verification even if that interactive jump cannot survive export.

## Export modes

Recommended:
- `Working report.docx` — editable, full detail.
- `Review brief.docx` — concise case-level summary.
- `Adjudication record.docx` — full issue-by-issue decisions and rationale.
- `Reviewer response package.docx` — reviewer-specific response artifact.

## Validation

After DOCX generation:
1. reopen through the host DOCX preview;
2. verify headings/tables/visuals/source links;
3. verify no narrative sections were dropped;
4. verify reviewer attribution is intact;
5. verify author rationale text matches current report state;
6. verify computed values against Review Case;
7. ensure source documents remain unchanged.

The plugin should never claim successful DOCX export without this validation step when host capabilities allow it.

## Non-negotiable table rule

Organization matrices, review ledgers, and adjudication tables must export as a **real Word table**, not as a screenshot or flattened image.
