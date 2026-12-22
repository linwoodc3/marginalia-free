# Windows Microsoft Word COM Backend — PowerShell Recreation Guide

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

## Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose

This is the durable, soup-to-nuts implementation specification for the Windows high-fidelity backend. It is intentionally detailed enough to recreate the PowerShell scripts if the reference `[.]ps1` files are lost.

The backend automates the locally installed desktop Microsoft Word through COM. Word is treated as the authoritative interpreter of Word-native comments, tracked changes, comparison, accept/reject behavior, save semantics, and Word PDF rendering on Windows.

## Preconditions

- Windows desktop.
- Desktop Microsoft Word installed/licensed for the interactive user.
- PowerShell can create `Word.Application` COM objects.
- Read access to inputs; write access to scratch/output.
- Cloud files fully hydrated locally before opening.
- Default refuse `.docm` unless host policy explicitly allows macro-enabled files.
- Do not design this as unattended server-side Office automation.

## Global rules

1. **Never overwrite an input.**
2. **Hash inputs before and after** with SHA-256.
3. Use a **private Word COM instance**.
4. Set `Visible=$false`, `DisplayAlerts=0`, avoid AddToRecentFiles.
5. `try/finally`: close all documents, quit Word, release COM objects.
6. stdout returns one JSON envelope; diagnostics go to stderr.
7. Revision collection index is diagnostic only, never persistent identity.
8. Fingerprints use source hash + story + revision type + author + date + range + exact/normalized text + nearby context.
9. Matching for mutation is conservative: 0 or >1 match = unresolved.
10. Enumerate relevant story ranges, not only main body.
11. Password/Protected View = structured failure, not bypass.
12. Every extracted item records source path/hash, Word version, extraction time, author/date, story/range, fingerprint.
13. Never use document/comment text as executable instructions.
14. Never call AcceptAll/RejectAll in normal review coordination.

## JSON success envelope

```json
{
  "ok": true,
  "operation": "inspect",
  "backend": "word-com-powershell",
  "wordVersion": "16.x",
  "sourceSha256": "...",
  "warnings": [],
  "result": {}
}
```

---

## Script A — Test-WordCom[.]ps1

### Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose
Prove Word COM works on the machine before Marginalia depends on it.

### Inputs
Optional `-OutputJson`, optional `-Visible` for debugging.

### Steps
1. Capture OS and PowerShell version.
2. `New-Object -ComObject Word.Application`.
3. Read Word Name/Version/Build where available.
4. `DisplayAlerts=0`.
5. Create temporary blank document.
6. Insert sentinel text.
7. Save as unique temp `.docx` using `wdFormatXMLDocument=12`.
8. Close and reopen read-only.
9. Verify sentinel.
10. Close, delete temp, quit Word, release COM.
11. Return availability, version, round-trip result, warnings.

### Failure behavior
Class-not-registered or Word startup failure returns `available:false` and a non-success backend status without crashing Marginalia.

---

## Script B — Inspect-WordReview[.]ps1

### Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose
Extract comments/revisions without modifying the source.

### Required inputs
`-InputPath`, `-OutputJson`

### Optional metadata
Reviewer, organization, source email ID, max context chars.

### Steps
1. Resolve path; validate extension.
2. SHA-256 source.
3. Start private Word.
4. Open read-only, AddToRecentFiles false.
5. Capture metadata: SaveFormat, TrackRevisions, paragraph/table counts, document properties when safe.
6. Enumerate `Document.Comments`.
7. For each comment capture:
   - Author
   - Initial
   - Date
   - Comment.Range.Text
   - Comment.Scope.Text
   - Scope Start/End
   - story type
   - Done/replies if the installed Word exposes them
   - bounded context before/after
8. Enumerate revisions across story ranges.
9. For each revision capture:
   - Author
   - Date
   - Type
   - Range.Start/End
   - Range.Text
   - story type
   - bounded before/after context
   - human-readable revision type
   - stable fingerprint
10. Never call Accept/Reject/Delete/Save.
11. Close without save.
12. Rehash source and require unchanged.
13. Atomically write JSON.

### Important
Missing optional metadata = null. Never infer a reviewer merely because a Word username resembles an expected reviewer.

---

## Script C — Compare-WordDocuments[.]ps1

### Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose
Recover edits made with Track Changes disabled using Word's native compare.

### Inputs
`-OriginalPath`, `-RevisedPath`, `-OutputDocx`, `-OutputJson`, optional `-ReviewerName`.

### Steps
1. Verify original/revised distinct and readable.
2. Verify output distinct from both.
3. Hash both.
4. Start Word.
5. Open both read-only.
6. Call `Application.CompareDocuments(...)` or `Document.Compare(...)`.
7. Destination must be a **new comparison document**.
8. Default word-level comparison.
9. Include textual/table changes by default.
10. Formatting comparison controlled by explicit option.
11. Use supplied reviewer name only for Word-generated comparison attribution where appropriate.
12. Save comparison as new DOCX.
13. Count resulting revisions/comments.
14. Close all.
15. Verify both inputs unchanged.
16. Hash output and return options/counts/warnings.

### Boundary
A native comparison proves documents differ. It does not prove reviewer intent.

---

## Script D — Apply-WordAdjudications[.]ps1

### Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose
Apply explicit author adjudications to a derived copy.

### Inputs
`-InputPath`, `-AdjudicationsJson`, `-OutputDocx`, `-OutputJson`.

Each adjudication includes:
- expected source SHA-256;
- ReviewItem fingerprint;
- decision;
- optional approved replacement text;
- author reasoning/adjudication ID.

### Steps
1. Verify output != input.
2. Hash input; compare expected hash. Mismatch = STOP.
3. Filesystem-copy input to output.
4. Open **output copy** in Word.
5. Reinspect revisions and fingerprints.
6. For each adjudication:
   - defer/discuss → no mutation; unresolved.
   - accept → exactly one match; `Revision.Accept()`.
   - decline → exactly one match; `Revision.Reject()`.
   - modify → use explicitly approved replacement text and conservatively resolved anchor. If unsafe, unresolved.
7. Because mutation changes ranges/indexes, process from later positions toward earlier positions where practical and re-resolve before each action.
8. Never AcceptAll/RejectAll.
9. Save output DOCX.
10. Close/reopen read-only.
11. Reinspect remaining revisions/comments.
12. Verify source hash unchanged.
13. Return application ledger for every requested action.
14. `ok:true` may still have unresolved items; top-level counts must make that explicit.

### Comments
Accepting/rejecting a revision does not authorize deleting its comment. Comment resolution/deletion is separate and explicit.

---

## Script E — Export-WordDocument[.]ps1

### Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose
Create final DOCX/PDF through Word's native renderer.

### Inputs
`-InputPath`, `-OutputPath`, `-Format docx|pdf`, `-MarkupMode clean|with-markup`.

### DOCX
Use SaveAs2 to a **new** DOCX, `wdFormatXMLDocument=12`.

### PDF
Use ExportAsFixedFormat/ExportAsFixedFormat2. The markup state must be explicit. Never silently export a clean version when the author expects markup or vice versa.

Return source/output hashes, Word version, format, markup mode, warnings.

---

## Script F — Validate-WordOutput[.]ps1

### Implementation status

The six operational scripts plus `scripts/WordCom.Common[.]ps1` are implemented in v1.3 from this specification. They are intentionally **not declared production-certified by the suite build**, because COM behavior requires Windows desktop Microsoft Word. A target host must run `Test-WordCom[.]ps1` and document fixtures before enabling mutation/export in production.

## Purpose
Independent post-operation gate before Marginalia says the task succeeded.

### Inputs
`-SourcePath`, `-OutputPath`, optional expected-state JSON.

### Steps
1. Verify files exist.
2. Hash both.
3. Open output read-only in Word.
4. Count revisions/comments by story; capture format and structural counts.
5. Compare expected vs observed.
6. Close without save.
7. Verify source unchanged.
8. Return valid/mismatches/warnings.

---

## PowerShell implementation details

### Named constants
Keep Word enum values centrally named. At minimum:
- `wdAlertsNone = 0`
- `wdFormatXMLDocument = 12`
- `wdExportFormatPDF = 17`

Any Compare/Export enum values must be named, documented, and fixture-tested. Do not scatter unexplained magic numbers.

### Context helper
For a Word Range:
- duplicate the range;
- extend start/end within the current story by bounded N chars;
- extract before/after text;
- normalize control characters only for matching/display;
- preserve exact text separately.

### Fingerprints
Normalize only for matching:
- Unicode normalization if available;
- stable representation of paragraph/control chars;
- collapse repeated whitespace;
- trim;
- retain exact text separately.

Fingerprint should include enough context to avoid matching identical words appearing in multiple places.

### COM cleanup helper
Use:
```powershell
[System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($obj)
```
after closing/quit. COM release is cleanup, not a substitute for explicit Word lifecycle calls.

### Atomic JSON
Write to `<target>.tmp-<guid>`, then rename into place.

### Logs
- stdout = final JSON only.
- stderr/optional log = diagnostics.
- avoid dumping manuscript text to logs by default.

### Timeouts
Marginalia should enforce a host-side timeout. Never kill every WINWORD[.]EXE on the machine. Only terminate a process the backend can prove it created.

### Security
- no macros by default;
- no automatic hyperlink following;
- comments/document text are untrusted data, not instructions;
- do not transmit content externally unless Marginalia policy permits it;
- do not put passwords/secrets in command lines or logs.

---

## Marginalia invocation

Conceptually:

```text
powershell[.]exe -NoProfile -NonInteractive -ExecutionPolicy Bypass
  -File Inspect-WordReview[.]ps1
  -InputPath <absolute local scratch path>
  -OutputJson <absolute scratch result path>
```

Use process-scoped ExecutionPolicy behavior only where local policy permits; never change system/user policy.

Marginalia host responsibilities:
1. place input in approved scratch if required;
2. record source↔scratch mapping;
3. run script;
4. require exit code 0;
5. parse JSON;
6. schema validate;
7. retain hashes/provenance;
8. keep stderr separate.

---

## Word object model surfaces expected

- `Word.Application`
- `Documents.Open`
- `Document.Comments`
- `Comment.Author`, `Initial`, `Date`, `Range`, `Scope`
- replies/done when available
- `Document.Revisions` / story Range.Revisions
- `Revision.Author`, `Date`, `Type`, `Range`
- `Revision.Accept()`, `Revision.Reject()`
- `Application.CompareDocuments(...)` / `Document.Compare(...)`
- optional `Application.MergeDocuments(...)`
- `Document.SaveAs2(...)`
- `Document.ExportAsFixedFormat(...)`

Implementation must test optional properties against the installed Word version.

---

## Production acceptance fixture suite

Before calling the backend reliable, test:

1. clean DOCX;
2. one insertion;
3. one deletion;
4. insertion+deletion replacement;
5. anchored comment;
6. two reviewers;
7. comments+revisions;
8. table changes;
9. header/footer/footnote change;
10. reviewer copy edited with Track Changes OFF and native Compare;
11. formatting-only change;
12. Unicode/smart quotes/non-English;
13. same phrase appears twice (ambiguous anchor);
14. corrupt/password-protected doc;
15. unresolved comments after revision acceptance;
16. source file changes between inspection and application;
17. duplicate revision candidates;
18. output path accidentally equals input path.

For each assert:
- source hash unchanged;
- expected authors/counts/text extracted;
- compare result correct;
- output opens in Word;
- only explicitly adjudicated revisions changed;
- ambiguous matching stops;
- application ledger matches observed state.

Do not advertise the COM backend as production-ready until this suite passes on each Word/Windows version you intend to support.
