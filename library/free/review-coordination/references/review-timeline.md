# Review Timeline

## Purpose

The timeline is a durable view over Review Case events, not a decorative activity feed.

It should answer:
- What happened?
- When?
- Who/what changed?
- Why did the case state change?
- What now needs the author's attention?
- Which manuscript/report edition was current at the time?

## Two conceptual timelines

### Coordination timeline
Events such as:
- manuscript sent for review;
- expected reviewer added/removed;
- response received;
- off-thread message found;
- attachment superseded;
- coverage changed;
- revised draft produced;
- response obligation created/completed;
- case closed/reopened.

### Reasoning / adjudication timeline
Events such as:
- substantive issue created;
- evidence/rule added;
- author decision recorded;
- author changed decision;
- approved edit applied;
- decision reopened due to new evidence;
- response rationale prepared.

A single visual may show both using lanes, but they remain semantically distinct.

## Timeline lanes

Recommended:
- Reviewers
- Sources / coverage
- Evidence / rules
- Author reasoning
- Manuscript
- Responses

## Visual behavior

Use D3 only when sequence/change is easier to understand visually than in a table.

- neutral marks for routine events;
- focal accent for selected/material event;
- filter by organization, reviewer, issue, event type, or lane;
- click event to show source/provenance/details;
- show case/report edition boundaries;
- visibly mark provisional or superseded events;
- reduced-motion support;
- exact chronological event table always available.

## Report integration

Every generated report edition records the Review Case event watermark/version used to build it.

If later events exist, older reports become stale/superseded but remain readable.

## Good Morning integration

The Productivity plugin can ask Review Coordination for events after the last successful status check.

Review Coordination returns:
- material changes;
- attention-required changes;
- report/timeline update status;
- cases ready to close;
- closed cases excluded from routine active status.

Good Morning does not reconstruct review state itself.
