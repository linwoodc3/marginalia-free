# Plugin Acceptance Criteria

The plugin is not ready because the happy path works. It is ready only when omission, ambiguity, and state changes are handled without silent corruption.

## Required demonstrations

### Collection
- finds a normal reply with returned attachment;
- finds off-thread review by expected reviewer;
- finds email-only "no changes";
- detects missing expected reviewer;
- surfaces two plausible returned attachments instead of picking one;
- allows user exclusion/correction and persists it.

### Lineage
- identifies same-draft review;
- flags older-draft review;
- handles Track Changes off through native compare when baseline known;
- refuses confident mapping when baseline uncertain.

### Extraction
- comments and revisions attributed correctly;
- multiple reviewers in one DOCX preserved;
- tables/headers/footnotes tested;
- unsupported review structures become warnings, not omissions.

### Consolidation
- same passage / same concern grouped;
- same passage / different concern kept distinguishable;
- reversible grouping;
- conflict and agreement both trace to source items.

### Adjudication
- author can add their own reasoning;
- AI reasoning never masquerades as author reasoning;
- rule/evidence/context provenance visible;
- author can revisit a decision;
- earlier rationale remains available;
- consistency check can point to analogous earlier adjudications without forcing uniformity.

### Application
- originals immutable;
- stale source hash stops mutation;
- ambiguous fingerprint stops mutation;
- only author-approved actions applied;
- output reopens and validates.

### Response
- internal reasoning can be excluded from external response;
- reviewer identity privacy respected;
- "no need to return" preserved;
- point-by-point response supported;
- contradictory reviewers handled without disclosing names unless authorized.

### Preview workspace
- usable with keyboard;
- print-safe;
- reduced-motion compliant;
- sources accessible;
- filters do not change underlying case state;
- progress never hides unresolved coverage.

## Trust regression rule

Any bug that:
- silently drops a review item,
- misattributes a reviewer,
- applies an unapproved edit,
- overwrites an original,
- falsely marks coverage complete,
- or invents rationale

is a release-blocking defect.

### Visual / preview
- current and stale case editions visibly distinguishable;
- reading progress cannot be mistaken for workflow completion;
- manuscript attention map links to exact ReviewItems;
- conflict visual cannot hide minority/contradictory items;
- a semantic table exists for exact review work even when a visual summary exists;
- one-click focus/filter is reversible;
- reduced-motion removes nonessential transitions;
- print brief and print all retain provenance/caveats;
- derived page records case-state version and manuscript version/hash;
- tracked-change source preview, when host-supported, can be used to visually verify a consolidated ReviewItem.

### Host capability
- plugin runs without LibreOffice installed;
- absence of Word native automation falls back to OOXML/Python extraction;
- DOCX tracked-change preview is feature-detected rather than assumed;
- display-only tracked-change support is never misrepresented as structured extraction.

### Editable report / DOCX
- organization response matrix template renders from Review Case data;
- author can edit designated narrative fields without rewriting extracted evidence;
- computed counts regenerate after case-state change;
- stale report is visibly marked;
- report can export to a real editable DOCX;
- organization/reviewer matrix becomes a Word table, not an image;
- adjudication rationale remains editable text;
- D3 visuals export as visual objects plus title/source, not as a substitute for exact rows;
- exported DOCX reopens in the host and preserves required structure;
- source reviewer documents remain unchanged.

### Timeline / Productivity integration
- every material state transition can emit a ReviewEvent;
- timeline distinguishes reviewer/source events from author reasoning/manuscript events;
- report edition records its event/case-state watermark;
- Good Morning review-status is incremental;
- failed source scan cannot become "no change";
- closed cases are suppressed;
- case ready-to-close can surface without auto-closing;
- report/timeline updates before compact status is returned.

### Python DOCX backend
- docx-revisions pinned version passes fixture suite;
- common insertion/deletion/replacement round-trip through Word-compatible DOCX;
- comments extracted through python-docx/direct OOXML as needed;
- tracked revisions in tables fixture-tested;
- Python extraction structurally cross-checks OOXML;
- unsupported constructs produce warnings;
- Track Changes-off comparison can escalate to Word native Compare;
- Python output can optionally be Word-native validated on Windows.
