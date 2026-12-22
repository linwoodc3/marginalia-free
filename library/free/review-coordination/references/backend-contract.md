# Review Backend Contract

The plugin separates deterministic extraction/mutation from reasoning.

## Required conceptual operations

### `test_backend()`
Detect availability/version and warnings. No mutation.

### `inspect_review_document(input_path, metadata)`
Read comments, tracked changes, reviewer/date metadata, anchors, stories/ranges, fingerprints, and warnings. Never accept/reject/save over source.

### `compare_documents(original_path, revised_path, reviewer_name, output_path)`
Use native Word comparison when available. Inputs immutable; output new DOCX.

### `apply_review_decisions(reviewed_path, adjudications, output_path)`
Require expected source hash. Apply only explicit author-approved actions. Ambiguous/unmatched items remain unresolved.

### `export_document(input_path, output_path, format, markup_mode)`
Export using native app when available. Markup inclusion must be explicit.

### `validate_output(source_path, output_path, expected)`
Reopen output, verify expected review state, hashes, readability, and source immutability.

## Backend priority

1. Windows + Microsoft Word: Word COM automation.
2. macOS + Word: best reliable Word-native automation available.
3. macOS/other without a reliable Word-native automation path: direct OOXML inspection + Python.
4. python-docx supports ordinary document construction/editing, not sole authority for Word review semantics.

## Invariants

- Original review artifacts are immutable.
- Every applied change traces to ReviewItem + author adjudication.
- Revision indexes are not persistent identifiers.
- Native application interpretation is paired with OOXML structural sanity checks.
- Never describe an unresolved match as successfully applied.

## No LibreOffice dependency

The plugin must not require LibreOffice/UNO/soffice. PDF/DOCX preview/export should use the host host capabilities or platform-native document facilities.

## Human verification

When host DOCX preview can render tracked changes/comments, expose a jump/open action from ReviewItem to the corresponding source review where practical. Visual verification complements extraction; it does not replace provenance or structured state.
