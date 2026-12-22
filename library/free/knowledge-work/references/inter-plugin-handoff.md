# Inter-Plugin Handoff

A handoff is a typed request between plugins, not a conversational hint. Use plugin/capability IDs and portable state references; never depend on another plugin's absolute skill path.

## Minimum handoff

Include:
- originating work/LoopState reference;
- requested capability and purpose;
- bounded inputs/evidence/source references;
- constraints/authorities and relevant definition of done;
- expected result/state type;
- mutation permission (read-only, derived-copy, or explicitly authorized write);
- whether user confirmation is required before a consequential action.

## Ownership

The specialist owns **how** its method runs. The orchestrator owns **why/when**, sequencing, state integration, and preventing duplicate work. The receiving plugin must preserve provenance and return failures/unknowns explicitly rather than smoothing them into a success-shaped answer.

## Behavioral continuity

The receiving plugin inherits the suite truth/objectivity/efficiency invariant. A handoff must not turn a challenger into a ritual contrarian or a drafting plugin into an approval-seeking completer.
