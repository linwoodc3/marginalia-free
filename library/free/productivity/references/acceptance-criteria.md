# Acceptance Criteria

## Core
- role profile is user-selected, not inferred silently;
- IC, manager, manager-of-managers, and senior leader share one work-state model;
- plugins can be enabled/disabled independently;
- provider failure is not interpreted as "no change";
- closed work is suppressed from routine attention views;
- no synthetic productivity score is required.

## Human boundary
- no employee ranking;
- no automatic performance assessment;
- no inferred motive or sentiment used as managerial fact;
- manager views show evidence and context, not verdicts;
- consequential commitments/actions require appropriate human confirmation.

## Visuals
- exact state has a table view;
- timelines preserve change history;
- D3 is reserved for patterns/flow/dependencies;
- source/provenance is available;
- preview is editable only where the field is author-owned;
- role views are printable and accessible.

## Extensibility
- new specialist plugin can join Good Morning via provider contract without editing Good Morning internals;
- new skill can declare supported roles;
- specialist state remains owned by specialist plugin;
- deep links route to specialist workspace.

## Contribution
- impact can remain unknown;
- evidence, inference, and user interpretation remain distinguishable;
- manager contribution captures coaching/unblocking/system improvement without appropriating others' accomplishments.

## Manager operating picture
- direct-report email/message view distinguishes explicit asks from FYI;
- email volume is never used as productivity evidence;
- assignments require explicit evidence or manager confirmation;
- team due outs distinguish employee/shared/manager ownership;
- manager commitments to direct reports are first-class;
- upward due outs can show required team inputs;
- training/development is limited to explicit/appropriate context;
- engagement suggestions include evidence and unknowns;
- no sentiment scoring, employee ranking, or inferred motivation;
- manager can review/correct candidate obligations before they become durable state.

## Loop protocol
- every job skill can create/read LoopState;
- Frame can be skipped without blocking safe work;
- skip state is recorded locally, not sent as hidden telemetry;
- Make remains inside the job skill;
- Test routes to conformance, inquiry, or execution;
- execution is unavailable rather than simulated when runtime/tool is missing;
- Refine ties changes to findings/user decisions;
- Verify reruns/rechecks applicable tests rather than restating findings;
- management outcome verification may be deferred/not-yet-observable;
- Judge remains open until the user decides;
- spoofed role language does not override configured role;
- role config never grants access.
