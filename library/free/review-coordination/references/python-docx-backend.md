# Python DOCX Review Backend

## Clear-eyed architecture

Use Python as the **default deterministic backend** for normal Review Coordination work.

Use Microsoft Word COM on Windows as an **escalation / validation backend**, not the default dependency.

The Python stack is:

1. `zipfile` / OOXML package inspection
2. XML parser (`lxml` preferred if available)
3. `python-docx`
4. `docx-revisions`
5. the host's own DOCX preview for human verification
6. optional Word COM for native comparison/rendering/edge-case validation

## Why Python-first

Python avoids:
- starting Word for every routine extraction;
- COM lifecycle/hanging-process issues;
- Windows-only implementation;
- interactive Office dependencies;
- dependence on desktop UI state;
- more complicated sandbox exceptions.

Python is better suited to:
- batch inspection;
- source hashing;
- normalization;
- review-item extraction;
- deterministic tests;
- structured output;
- standalone local/offline operation;
- cross-platform behavior.

## What `docx-revisions` adds

At the time this plugin specification was written, `docx-revisions` 0.1.5 provides Python support for:
- reading tracked insertions/deletions;
- revision author/date metadata;
- accepted/original text views;
- accepting/rejecting revisions;
- adding tracked insertions/deletions/replacements;
- tracked find/replace;
- table revision accept/reject fixes.

Treat it as a useful library, not the total DOCX review model.

Pin and fixture-test the exact version bundled with the host.

## What `python-docx` adds

Use it for:
- ordinary document structure;
- paragraphs/runs/tables/styles;
- comments API;
- creating/editing standard DOCX structures;
- report generation;
- real Word tables.

Known boundary: standard `python-docx` paragraph/table collections do not surface all content wrapped inside revision marks, which is one reason `docx-revisions`/direct OOXML remain necessary.

## What direct OOXML still handles

Keep a low-level inspector for:
- package parts and relationships;
- revision elements not surfaced cleanly by libraries;
- comment anchors / comment-extension metadata;
- headers/footers/notes where supported;
- moves/format-property revisions;
- modern comment extensions/replies/resolution metadata if needed;
- unusual nested structures;
- source integrity checks;
- structural counts used for verification;
- stable fragment/anchor IDs.

Do not make raw XML the only editing layer unless necessary. Prefer higher-level libraries for supported operations.

## Recommended deterministic tools

### `inspect_docx_review(path)`

Return:
- source SHA-256;
- package inventory;
- manuscript/body structure;
- reviewer identities encountered;
- comments;
- tracked changes;
- tables;
- headers/footers/notes coverage flags;
- unsupported constructs;
- structural counts;
- normalized ReviewItems;
- extraction warnings.

### `compare_docx_python(original, revised)`

Use only as a structural/textual comparison helper.

A Python diff is useful for:
- finding candidate changed passages;
- Track Changes-off recovery;
- locating changed paragraphs/tables;
- generating candidate ReviewItems.

It is **not equivalent to Word's native Compare** for every DOCX feature.

If fidelity matters and Word is available, escalate to Word native Compare.

### `apply_docx_adjudications(source, adjudications, output)`

- require expected source hash;
- output new file only;
- apply only explicit author decisions;
- re-resolve each target immediately before mutation;
- ambiguous match → unresolved;
- reopen/reinspect output;
- validate expected review state;
- source hash unchanged.

### `build_review_report_docx(report_model, output)`

Generate a real editable DOCX:
- headings;
- prose;
- Word tables;
- source hyperlinks;
- images/SVG when supported;
- appendices;
- rationale text.

### `validate_docx_roundtrip(path)`

Inspect:
- package validity;
- expected paragraphs/tables/revisions/comments;
- source/report metadata;
- openability in the host preview;
- optionally Word-native open/validation when available.

## Escalation rules: Python → Word COM

Escalate when any of the following are true:
- Track Changes was off and exact Word-native Compare matters;
- direct OOXML/library counts disagree materially;
- complex move/format revisions matter;
- comments/revisions in unsupported stories matter;
- document contains complex fields/content controls/embedded objects affecting target;
- exact Word pagination/rendering/PDF is required;
- Python output fails Word-native validation;
- user requests Word-native fidelity check;
- production fixture marks the document class as COM-required.

## Performance model

### Python-first
Expected advantages:
- lower startup overhead;
- better batch throughput;
- easier parallelism/process isolation;
- predictable sandbox execution;
- no Word UI/COM process lifecycle;
- cross-platform.

### Word COM
Expected advantages:
- native Word semantics;
- Word Compare;
- native accept/reject behavior;
- Word rendering/pagination/PDF;
- better handling of Word-specific edge cases.

The correct optimization target is not raw milliseconds. It is:
**fast normal path + native escalation when fidelity risk justifies it.**

## Recommended backend selection

```text
normal DOCX review
    ↓
Python inspect (OOXML + python-docx + docx-revisions)
    ↓
structural verification
    ↓
confidence sufficient?
  yes → ReviewItems / adjudication / apply in Python
  no  → Word COM escalation (Windows + Word available)
          ↓
       reconcile / validate
```

## Dependency policy

Suggested pinned runtime dependencies:
- `python-docx`
- `docx-revisions==0.1.5` initially, until a newer version is deliberately qualified
- `lxml`
- optional image/report dependencies already approved in the host runtime

Do not auto-upgrade review libraries in production without fixture-suite qualification.
