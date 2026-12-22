# Review Case State Model

## Why this exists

A review case can span days or weeks. Chat history is not the authoritative state store.

## Case stages

1. `intake`
2. `collecting`
3. `coverage_review`
4. `lineage_resolution`
5. `extraction`
6. `consolidation`
7. `adjudication`
8. `application`
9. `response_preparation`
10. `closeout`
11. `closed`

Stages may overlap, but transitions are recorded.

## Material events

Persist events such as:
- reviewer added/removed;
- email/file included/excluded;
- reviewer identity resolved;
- lineage decision made;
- review item extracted;
- review items grouped/ungrouped;
- user correction;
- rule/context source added;
- adjudication created/revised;
- author rationale changed;
- application attempted/succeeded/failed;
- response obligation created/resolved;
- reviewer response draft produced;
- case reopened.

## Decision history

Adjudications are append/update-with-history, not destructive replacement.

When the author changes a decision:
- retain prior decision;
- retain prior reasoning;
- record timestamp;
- record reason for change if supplied;
- identify evidence/rule/context that changed;
- mark current decision explicitly.

## Derived views

Preview/D3 views are derived from Review Case data.
They must be reproducible from case state and must not become the sole storage location for decisions.

## Event log

Every material state transition should emit a `ReviewEvent` matching `schemas/review-event.schema.json`.

The event log allows:
- timeline rendering;
- incremental Good Morning status;
- report edition deltas;
- audit/reconstruction;
- identifying what changed after an adjudication;
- stale-view detection.

The current case state is a projection over persistent records plus events; the event log must not be the sole store for large source payloads.
