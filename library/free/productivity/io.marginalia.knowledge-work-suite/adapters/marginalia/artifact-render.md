# Marginalia artifact rendering

How Marginalia satisfies the `artifact-render` capability. Other hosts ignore this file.

## The convention

A skill's output that the reader will scan, compare or act on can be sent as a
fenced block, and Marginalia lays it out:

```text
```marginalia-artifact
{"artifact": "<type>", "id": "<short id>", "basis": {"read": [...], "unavailable": [...], "not_checked": [...]},
 "task": "<task label>", "data": { ...fields in this suite's schema... }}
```
```

Send data, never layout or HTML. Reuse the same `id` when a follow-up revises
the same output, with `"change"` naming the kind of revision.

## Types with their own layout

| Type | Data follows | Skills |
| --- | --- | --- |
| `evidence-ledger` | `research-evidence/schemas/evidence-ledger.schema.json` (claims are `claim-basis`) | evidence-ledger, source-mining, citation-grounding |
| `decision-record` | `knowledge-work/schemas/decision-record.schema.json` (+ optional `proposal`) | record-decision, decision-brief |
| `loop-state` | `knowledge-work/schemas/loop-state.schema.json` (stage, next_action, done, open, stale) | resume-loop, orchestrate-work, close-loop, resume-work |
| `frame` | purpose, audience, outcome, horizon, evidence_standard, constraints, authorities, definition_of_done | frame-work, research-plan |
| `actions` | items: text, owner, due (YYYY-MM-DD), status, source | capture-work, manage-obligations, delegate, close-meeting |
| `one-on-one` | person, talk_about (at most 5), ask_them (at most 3), follow_ups both ways, objectives, recent_notes | one-on-one-prep, coach-person |
| `person-record` | person, period, objectives, job_description, categories (definition, the manager's rating and reason), notes (with original wording), follow_ups, checks, suggestions; `audience: "employee"` for a version to share | team-journal, performance-input |
| `team-overview` | people (notes by category, last note), quiet, follow_ups, suggestions with basis, calibration (rating_scale, ratings_given, rating_mismatches) | review-team |
| `team-goals` | goals (status, measure, contributors, enablers the manager owns, risks) | team-goals, review-team |
| `production-tracker` | items (owner, stage incl. waiting_on_me, due, waiting_since), owe_up | production-tracker, manage-obligations |
| `upward-report` | headline, asks first, risks, wins, themes, development, reflection | report-up |
| `managers-overview` | managers (asks, risks, themes, development, support for the manager), cross_team suggestions | org-sensemaking |
| `org-brief` | decisions_needed, change_goals, themes, capability_gaps, investments (options), risks | org-brief |
| `morning-rollup` | level, for, say_first (at most 3), asks, escalations, status rows at the level, changes, people (headlines), from_reports | morning-rollup |
| `email-catch-up` | period, coverage {searched, read, complete, gaps}, do_first, changes, follow_ups, read_next; every item names its email | email-catch-up |
| `day-ahead-brief` | executive, date, meetings (decision, pre_read status), to_do, unknowns, logistics, next_day | prepare-meeting |
| `scheduling-queue` | executive, requests (answer_by), conflicts (handler: executive or assistant), holds (expires), settling, scheduled | request-triage |
| `delegated-inbox` | executive, coverage {read, complete, not_read, gaps}, needs_executive (why only they can), drafts (never sent), handling, fyi; every item names its email | email-catch-up |
| `commitments-ledger` | executive, owed_by, owed_to (due or due_text, done, inferred), method | manage-obligations |
| `trip-itinerary` | traveller, destination, days with bookings (confirmation, status), contacts, fallbacks, bring | plan-work |
| `stakeholder-card` | person, occasion, who (with sources), open_items (waiting_on), unknowns, history, told_us; ratings of the person are refused | prepare-meeting |

Any other type name gets a generic page that keeps every field.

## Manager artifacts: rules Marginalia enforces

- Team notes and ratings are drafts (`team-note`, `team-rating`) the manager approves with one click; nothing is saved otherwise. The manager's original words are kept with each note.
- A rating needs the manager's own reason. Marginalia never proposes, computes or ranks ratings, and never counts work per person.
- Every suggestion says what notes it rests on. Records say plainly how AI was used, so a manager can show them to the person.

## Assistant artifacts: rules Marginalia enforces

- Each page names the executive and marks who handles each item; drafts are shown with a Copy button and the page says nothing was sent.
- An incomplete inbox read is partial, never "nothing needs you"; every item that needs the executive, and every draft, names its email.
- A stakeholder card refuses rating, score, sentiment and personality fields. See `productivity/references/assistant-artifacts.md`.

## When to send one

Only when it does something the chat text can't: three or more rows to work
through, owners or dates to act on, or a record to return to. The chat text
still answers on its own. A user can ask for chat only, Word or another
format, and that wins.

## What Marginalia enforces

- `verified` or `corroborated` claims must list `source_refs`; quotes must name a source.
- Values resting only on `model_knowledge` or `memory` are tagged for the reader and counted in a basis line.
- `outcome: {state: "unknown"}` and `{state: "partial"}` render as results, not errors; "nothing needs you" is a valid result.
- Tone requests change wording only, never status or evidence labels.

This keeps the suite's `truth-objectivity-efficiency-guard.md` and
`epistemic-source-policy.md` visible to the reader.
