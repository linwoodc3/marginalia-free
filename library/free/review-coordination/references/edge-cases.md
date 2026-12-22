# Edge Cases, Gaps, and Failure Policy

This document exists because a review-coordination system loses trust faster from one silent omission than it gains from many correct summaries.

## Collection / email edge cases

- original circulation message unavailable;
- reviewer responds off-thread;
- subject line changes;
- review forwarded through an intermediary;
- reviewer uses personal email instead of organization account;
- assistant/researcher sends attachment on reviewer's behalf;
- multiple people from same organization respond;
- same person represents multiple affiliations;
- reviewer provides comments verbally but email says "as discussed";
- reviewer says "no changes" but sends an attachment anyway;
- attachment exists in a calendar/chat/file share rather than email;
- attachment filename is generic (`document.docx`);
- several attachments have same filename but different bytes;
- message contains review in body with no attachment;
- attachment is a PDF, scanned PDF, Google Doc export, or redline PDF rather than DOCX;
- encrypted/password-protected attachment;
- duplicate email ingestion;
- one email includes multiple manuscript versions.

Policy: retrieve candidates broadly, deduplicate deterministically, expose ambiguity, and ask the user for the smallest fact needed to resolve it.

## Reviewer identity edge cases

- Word author is "Office User";
- author metadata differs from email sender;
- reviewer delegates editing to an assistant;
- organization cannot be inferred safely;
- two reviewers share same display name;
- document revisions contain several authors;
- tracked changes include the original author's own edits.

Policy: reviewer identity is a resolved entity with evidence, not a string guessed from one source.

## Version / lineage edge cases

- reviewer worked from older circulated draft;
- author made edits after sending but before reviews returned;
- multiple drafts circulated to different reviewers;
- reviewer modified a previous review file and resent it;
- Track Changes was disabled;
- compare baseline is uncertain;
- document content moved sections;
- paragraph numbers/page numbers changed;
- quoted anchor text appears multiple times;
- tables/footnotes/endnotes/header text were reviewed;
- field-generated text changes due to refresh.

Policy: lineage must be explicit. Native Compare may recover differences, but it does not recover reviewer intent. Low-confidence anchors stay unresolved.

## Word review edge cases

- comments without tracked changes;
- tracked changes without comments;
- formatting-only revisions;
- moves;
- nested revisions;
- comments on deleted text;
- comment replies;
- resolved/done comments;
- revisions in headers, footers, notes, text boxes, tables;
- modern Word comment metadata not exposed uniformly by older object models;
- coauthoring artifacts;
- content controls/fields;
- equations/embedded objects;
- corrupted OOXML;
- protected documents;
- macro-enabled documents.

Policy: unsupported structures are reported explicitly. Do not flatten away evidence and then claim complete extraction.

## Consolidation edge cases

- two reviewers comment on same text for different reasons;
- same reviewer repeats one concern in several places;
- broad email concern applies across whole paper;
- one reviewer contradicts themselves;
- reviewers agree on problem but not remedy;
- reviewers suggest same remedy for different reasons;
- editorial suggestion has substantive implications;
- seemingly small wording change changes confidence/causality/scope.

Policy: grouping is reversible and traceable. Never merge away distinct rationales.

## Adjudication edge cases

- author wants to accept wording but reject rationale;
- author agrees with concern but chooses a different fix;
- rule conflicts with reviewer preference;
- two applicable rules conflict;
- prior author precedent is poor precedent;
- new evidence arrives mid-adjudication;
- author changes their decision later;
- one decision invalidates downstream decisions;
- author wants to treat similar comments consistently but not identically;
- author deliberately leaves an issue unresolved for coauthor/editor decision.

Policy: decisions are versioned. Preserve prior rationale and why it changed. Do not overwrite reasoning history.

## Applying changes edge cases

- manuscript changed after inspection;
- revision fingerprint no longer matches;
- applying one change shifts another anchor;
- accepted tracked change conflicts with manually approved replacement;
- source file is read-only/locked/synced;
- Word normalizes formatting on save;
- output opens but review state differs from expectation.

Policy: optimistic concurrency via source hash, conservative matching, derived output only, post-application validation.

## Reviewer-response edge cases

- reviewer said no response needed;
- reviewer requests revised copy;
- reviewer requests explanation for declined comments;
- comments from reviewer A affected response to reviewer B;
- revealing another reviewer identity is inappropriate;
- author's rationale contains internal/sensitive reasoning that should not be sent externally;
- reviewer made dozens of minor edits that should be summarized rather than exhaustively enumerated;
- journal response requires numbered point-by-point format;
- response must quote reviewer comment verbatim.

Policy: internal rationale and external response are separate representations. Never assume all internal reasoning is appropriate to disclose.

## Human factors / trust

- user is interrupted and returns later;
- user forgets why a prior decision was made;
- user disagrees with AI grouping;
- user wants to undo a consolidation;
- user wants to exclude one review from the case;
- user wants an AI suggestion but not save it;
- user mistakenly approves an item;
- user wants second opinion before final disposition.

Policy: persistent state, reversible grouping, visible provenance, explicit author decision, undo where technically possible.

## Completion gate

A case cannot be labeled complete unless:
- review-set coverage state is `confirmed_complete`, or user explicitly chooses to proceed despite a weaker state;
- every substantive review item has a disposition or explicit unresolved owner;
- every applied change has validation;
- source originals remain unchanged;
- reviewer-response obligations are resolved;
- unresolved extraction/version/identity issues are listed;
- the author has been shown a final exception list.

"Complete with exceptions" is allowed and preferable to false completeness.

## Preview / derived-view edge cases

- standalone HTML generated from stale case state;
- user keeps an old preview open while new reviews arrive;
- filter makes unresolved items disappear from view;
- a D3 grouping implies consensus that the underlying records do not support;
- multiple review items overlap visually at the same manuscript anchor;
- a visual cannot distinguish "no reviewer comment" from "not yet searched";
- progress percentage uses an incomplete denominator;
- reading-progress rail is mistaken for adjudication progress;
- animation implies an item was resolved when only its display state changed;
- print output omits collapsed evidence needed to interpret a finding;
- source link points to a newer file version than the one used for extraction.

Policy:
- every derived view carries case-state version and canonical manuscript version/hash;
- stale derived views display a visible warning;
- filtering never mutates underlying case state;
- operational progress denominators must state their scope;
- visual groupings remain traceable and reversible;
- print output exposes material caveats and sources.
