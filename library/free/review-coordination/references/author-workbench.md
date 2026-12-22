# Author Workbench

The Author Workbench (`templates/review-workbench.html`) is the default surface the author works in. It is one self-contained page that shows every step of the review, lets the author decide and edit inline, saves a new version of the document, checks the edits, and drafts replies to reviewers.

Other templates (overview, matrix, attention map, timeline) remain available for reporting and handoff. When the author is *doing* the review, give them the Workbench.

## Who it is for

Authors who are not technical. Assume they do not know Markdown, JSON, file formats, or plugin vocabulary.

- Every string in the case data is plain text. Do not put Markdown (`**`, `#`, `-` bullets, links) in it. The page strips stray Markdown, but write it clean.
- Use the author's words, not workflow jargon. Say "comment", not "review item"; "keep the original", not "decline"; "Paragraph 3", not "anchor p7".
- Never ask the author to edit a file by hand, open a JSON block, or run a command.

## Design rules

The page follows Storytelling with Data and Economist chart conventions. Keep any change inside these rules.

- **Inverted pyramid.** The masthead always shows one "Next for you" action, chosen in this order:
  1. remind an overdue reviewer;
  2. meet the author's own reply deadline;
  3. decide the next open comment;
  4. put approved changes into the document;
  5. save the new version;
  6. confirm the edits;
  7. settle parked comments;
  8. reply to reviewers;
  9. close out.

  When nothing is waiting on the author, it says who they're waiting on and until when.
- **Headlines state the takeaway.** Each step's headline leads with the count that matters ("5 comments need your decision"). The sidebar number is the same count.
- **One accent.** Everything is grey unless it needs the author. Red marks only: needs you now, overdue, today, and the "Next for you" action.
- **Progressive disclosure.** Comments and edit checks are one-line rows, and only the row in focus expands. The step report is folded away on working steps.
- **Active voice, plain words.** No Markdown, no jargon. Write `summary`, `assistant_note`, `plan_note`, and `relations[].note` the same way.
- **Charts (D3, animated, offline).** Each chart has:
  - a red tag;
  - a title that states the point;
  - a line saying what it shows;
  - a source line;
  - direct labels;
  - horizontal rules only;
  - numbered markers keyed to a table.

  Animation shows only state, never decoration, and respects reduced motion.
- **Desktop only.** No phone layout.

## Pages beyond the steps

- **Calendar.** The review's own calendar. It shows:
  - the author's dates (sent for review, the reviewers' suspense, the author's own reply-by date, finish-by) and any custom dates;
  - an animated timeline of who replied, who is waiting and who is overdue, plus the days the author worked;
  - a numbered date list;
  - a button that saves an `.ics` file, which works with any calendar app.

  Reviewers past their due date get a reminder draft.
- **Your original plan.** Shows:
  - the purpose, the audience, and the points that must survive review;
  - links to the original folder and outline the author points to.

  Comments that pull against the plan carry `plan_note` and are flagged where the author decides.

## The eight steps

Each step has a report with the same three parts, plus the author's own notes and a status (Not started / In progress / Waiting on someone / Done).

| Step (as shown) | Skills that feed it | What the author does there |
|---|---|---|
| 1 Who answered | collect-reviews, coverage-check, review-intake | Confirms who replied; marks anyone missing |
| 2 What they asked for | extract-review-items, review-lineage | Scans every comment in one list |
| 3 Where they agree or disagree | consolidate-reviews, cross-reviewer-reasoning | Sees overlap and conflict per passage |
| 4 Your decisions | adjudication-coach, rule-check, precedent-check, context-finder | Accepts, changes, keeps the original, defers, or asks; writes why |
| 5 Edit the document | apply-adjudications, edit-intent | Edits a copy with margin notes; saves a new version (.docx) |
| 6 Check your edits | apply-adjudications (verification), consistency-check | Confirms each decision landed and the comment is addressed |
| 7 Reply to reviewers | response-composer, rationale-ledger | Edits one email per reviewer; marks ready/sent |
| 8 Wrap up | closeout, review-status | Sees what is open; saves the decision record |

Report parts:
- **Where things stand** — computed by the page from case data. Never write counts into `steps.*.summary`; the page derives them so they never go stale.
- **What the assistant did** — `steps.<id>.summary`: one to three plain sentences in first person saying what you did and what you could not do ("I found replies from 3 of 4 reviewers. I could not open the PDF from Legal.").
- **What came out of it** — `steps.<id>.outputs`: short plain phrases naming outputs ("Reviewer list with how each one replied").
- **Needs you** — computed by the page.

## Data contract

The assistant fills `<script type="application/json" id="case-data">`. Everything else renders from it. Escape `<` as `<` inside the JSON.

```
schema            "review-workbench/1"
case_id, title, author_name, generated_at (ISO)
manuscript        { name, paragraphs: [ { id, text, heading? } ] }   // the original, in order
reviewers         [ { id, name, organization, email, responded: yes|not_yet|declined|unsure, how, received, due?, reminded_at?, note? } ]
items             [ { id, reviewer_id, paragraph_id, kind, original_text, suggested_text, comment_text,
                      reviewer_reason, substantive, assistant_note, suggested_fix, plan_note?, needs_visual? } ]
relations         [ { paragraph_id, kind: conflict|agree|different, note } ]
schedule          { sent, suspense, reply_by, target, events: [ { title, date, done? } ] }   // ISO dates (YYYY-MM-DD)
plan              { purpose, audience, must_keep[], folder, outline, assistant_summary }
whats_new         { at, reviewers[], items[], note?, seen? }   // set by the build script
reminders         { <reviewer id>: { body, sent_at } }
steps             { <step id>: { summary, outputs[], status?, note? } }
decisions         { <item id>: { decision: accept|modify|decline|defer|discuss, wording, why, at, decided_by, history[] } }
checks            { <item id>: { assistant_verdict: yes|partly|no, assistant_reason, author_verdict, author_why, at } }
emails            { <reviewer id>: { subject, body, status: draft|ready|sent, edited, edited_at } }
versions          [ { label, saved_at, texts: { <paragraph id>: text } } ]
working           { <paragraph id>: text }    // the author's current edited copy
log               [ { at, text } ]           // newest first, plain sentences
ui                page state; leave as is
```

Field rules:
- `items` map to `schemas/review-item.schema.json`: `kind`, `original_text`, `suggested_text`, `comment_text`, `reviewer_reason` carry over; `paragraph_id` is the resolved anchor. An item whose anchor is ambiguous gets `paragraph_id: null` and shows under "Needs you". Do not guess.
- `original_text` must be an exact substring of the paragraph, or empty. The page highlights it and uses it for "Put my wording in".
- `assistant_note` and `suggested_fix` are yours and are always shown as the assistant's suggestion. Never write into `decisions.*.why` or `decisions.*.wording`. Those belong to the author.
- `decisions` map to `schemas/adjudication.schema.json`: `why` → `author_reasoning`, `wording` (modify) → `approved_replacement_text`. Labels shown to the author: accept = "Accept as written", modify = "Accept with my changes", decline = "Keep the original", defer = "Decide later", discuss = "Ask the reviewer".
- `needs_visual: true` marks a comment that asks for a new or changed figure ("a chart would carry this", "the chart has no axis label"). Set it only when the reviewer's words ask for a visual change. The Edit step then offers "Redraw the figure", which hands the request to writing-deliverables:visual-storytelling.
- `review_copy` is written by the host, never by the assistant or the build script: a mechanical summary of the review copy (see "The review copy" below). Leave it as it is.
- Paragraph-level manuscripts are enough. For long documents, keep paragraphs as the unit and use `heading: true` for headings.

## Building and refreshing the page

Always build with the script; never hand-edit the page:

```
python3 scripts/build_workbench.py --case case.json --out "<title> – review workbench.html"
python3 scripts/build_workbench.py --case case.json --previous "<latest progress file>" --out "<title> – review workbench.html"
```

`--case` holds only assistant-owned data. With `--previous`, the script carries every author-owned field forward unchanged. Those fields are:

- decisions, checks, emails, versions and the edited copy;
- reminders, the log, and step status and notes;
- reviewer due dates and notes;
- the plan and schedule fields the author set.

The script never moves a reply from "replied" back to "waiting" and never drops a comment the author decided. It also writes `whats_new`, which lists replies and comments that weren't there before. It inlines D3 so the file works offline. The page itself applies the same rule to work held in the browser that is newer than the build.

## Staying on schedule (daily or weekly)

When the author sets a suspense, the clock runs on the reviewers until every reply is in, then on the author's reply-by date. On each scheduled or requested check:

1. Search whatever email the host provides for new replies on this case (Gmail, Outlook or another connector; the workbench does not depend on one provider).
2. Extract new comments, update `reviewers[].responded` and `received`, and rebuild with `--previous`.
3. Report in plain words what changed, who is late, and the one next action. Draft reminders for late reviewers only when asked, and never send them.
4. If the host has a calendar capability, offer to add the workbench dates to it. Add them only on the author's yes. The `.ics` button covers every other case.

## Reading the author's work back

The author's decisions, edits, checks, and email drafts live in the page. They reach you two ways:
1. **Progress file** — "Save progress file" writes the whole page with current state embedded. Read the `#case-data` JSON from that file. This is the authoritative copy to resume from.
2. **New version** — "Save as new version" writes `<document name> – <version label>.docx` beside the original. The original file is never touched.

On resume, read the most recent progress file, then persist decisions, checks, and versions into the Review Case and emit `ReviewEvent`s for material changes (see `case-state-model.md`). When you regenerate the Workbench, carry `decisions`, `checks`, `emails`, `versions`, `working`, `log`, `steps.*.status`, and `steps.*.note` forward unchanged. Regenerating must never erase author work.

## Checking edits (step 6)

The page runs a mechanical check: did the approved wording land, or did the paragraph change at all. It cannot judge whether a comment is answered in substance. When the author asks you to check:
- compare each acted-on item against the latest version text;
- write `checks.<id>.assistant_verdict` and a one- or two-sentence plain `assistant_reason` that names the evidence ("The new sentence gives the 9 of 14 figure Okafor asked for, but it isn't sourced yet");
- do not set `author_verdict`. The author confirms.
- say "partly" or "no" when that is the truth. Do not soften it to please the author.

## Replies (step 7)

The page builds a draft per reviewer from decisions and the author's `why`. The draft updates automatically until the author edits it. After that, the page warns when a decision changes. If asked to improve a draft, rewrite `emails.<id>.body` in the author's voice, keep every decision accurate, and never name another reviewer or their organization unless the author has explicitly authorized it. Create an email-client draft (for example in Gmail) only when the author asks. Never send.

## Host notes

- Works standalone in any browser and in the Marginalia preview panel. No network access; no CDN.
- Saving uses the system save dialog where available, otherwise the browser's downloads folder. The page also posts `{type: 'review-workbench:file', name, mime}` to its parent window so a host can offer a better save location; hosts may ignore it.
- Work also autosaves in the browser for convenience. Treat that as a cache, not the record. The progress file is the record.

## Connected review in Marginalia

The workbench exposes `window.__reviewWorkbench` with `state()`, `restore(state)`,
`refresh()` and `flush()`. On an author-state save it dispatches
`review-workbench:changed`. The Marginalia preview host connects only pages with
this interface and schema `review-workbench/1`. Standalone work remains available.

The workflow identifies the original from the author's sent message and its
attachment; do not ask the author to register a file that is already identifiable.
Populate `manuscript.path` with its exact vault path and `manuscript.source` with
`thread_id`, `message_id`, and `attachment_path` when available. Never substitute
a returned revision for the version the author sent. Marginalia connects that
reference automatically; a unique exact `manuscript.name` is the fallback. If the
attachment is unavailable or ambiguous, explain the gap and ask the author to
locate or distinguish it. The picker is an exception, not onboarding.

The connected panel lets the author inspect a returned Word version and its
reviewer, and source emails/documents from vault files. Identifying the original
preserves a byte snapshot and hash. Returned versions preserve their
bytes, explicit Word comments, recorded revisions and text differences. A detected
difference is a proposal, never an author decision; ambiguous or multi-paragraph
locations remain unresolved rather than guessing an anchor. Formatting changes
remain in the source and event detail; paragraph comparison does not assess them.

Show in document and Edit in document open the review copy (below) in Marginalia's
Word editor at the passage. The connected Edit step uses that copy rather than a
second, independent HTML draft. Document saves capture byte snapshots, hashes and
version text. Check saved change is a mechanical comparison. The author separately
confirms whether the request is addressed and records their reason.

Records live in `Marginalia/Work state/Reviews/<case hash>/case.json`, with version
bytes beside them. Each atomic commit carries the current author state and the
append-only event history, including before/after author-state changes. Concurrent
stale views fail visibly instead of overwriting newer work. Browser storage is a
convenience cache; the connected vault record is authoritative on reopening.

An agent refreshing a connected case must read the vault record as well as the
latest progress file and preserve all author-owned state. The host does not
automatically search email or assign an uncertain source or document to a case.

### Refresh the existing workbench

"Check for new responses" is an update of the existing case, not a new artifact.
Read the connected vault record first; use its source thread and attachment
references to retrieve new replies. Keep stable case and item IDs. Add new evidence
and comments, preserve every author-owned field, and rebuild with `--previous`
pointing to the current workbench and `--out` pointing to that same path. Show what
is new and recompute the next action. If no material change is found, report that
and leave the workbench unchanged. Never send email as part of a response check.

For returned attachments already identified in the thread, populate
`returned_versions: [{document_path, reviewer_id, thread_id?, message_id?}]`.
Marginalia compares each newly seen attachment automatically on opening or refresh,
using its bytes and reviewer identity to avoid duplicate imports. The file picker
is a recovery path when a returned attachment cannot be found or attributed.

### The review calendar in Marginalia

Workbenches built from the current template carry their own review calendar (a
fold above every step, open on the Calendar page) with a timeline and a dates
table. Marginalia leaves that calendar alone. Only older workbenches without it
get Marginalia's quick calendar and review path added in preview. Either way,
dates are buttons, only recorded dates are shown as events, and historical
inspection never restores a version over the current draft. In preview,
Marginalia applies its house theme and font.

## The review copy (revise in one Word document)

**When the host connects the workbench (Marginalia), the author edits one Word copy that starts from the version they sent and already holds every reviewer's input.** The host builds it the first time the author opens the document from the workbench and adds only new comments after each refresh.

- Suggested wording becomes a real tracked change in the reviewer's own name, placed only where the quoted passage occurs exactly once. Identical wording from several reviewers is one change credited to all of them.
- Comments sit in the margin under the reviewer's name, numbered "Comment N" to match the workbench, and dated when the reviewer made them.
- Where reviewers propose different wording for the same words, none of it is tracked. A note from "Marginalia" lists every version, so "Accept all" can never pick a winner.

**The copy stays honest because each rule is checked, not assumed.**

- Only a reviewer's own words are credited to them. Detected differences, disagreement notes and placement notes are credited to "Marginalia".
- Nothing is inserted into the document body, only tracked changes and margin comments. A note at the top says what the copy is and lists every comment that could not be placed, with the reason. Nothing is dropped silently.
- The sent original is never written. Each update writes a separate file, reads it back (authors, words, untouched paragraphs) and replaces the copy only if it verifies. Updates refuse while the copy has unsaved edits and never re-place a comment that changed; they report it instead.
- Reviewers' still-pending suggestions are never counted as the author's edits: saves, versions and "Check saved change" use the author's view of the copy.

The host writes this summary to `review_copy`; the Edit and Wrap up steps read it:

```
review_copy  { path, name, at, tracked, margin, disagreements,
               not_placed: [ { item, label, reviewer, reason } ],
               pending:    [ { item, label } ],                      // tracked suggestions not yet accepted or rejected
               accepted, rejected,
               mismatches: [ { item, label, decision, status } ] }   // a decision and the document disagree
```

Wrap up cannot close while `pending` or `mismatches` is non-empty; those checks cannot be waived. Show in document and Edit in document open the review copy at the passage; "Open in Word" opens it in the default app. Check saved change stays a mechanical comparison; the author separately confirms whether the request is addressed and records why.

## Figures during revision

When a comment has `needs_visual`, the Edit step offers "Redraw the figure". The assistant drafts one version from data already in the document or its stated sources, explains the main choice, iterates with the author, applies the style the author picks, and inserts the approved image into the review copy only when the author says so — as a tracked change in the author's name. The sent original is never changed.
