# Productivity

Portable specialist for Individual Contributors, Managers, Managers of Managers, and Executives. It owns productivity/management jobs, not the entire knowledge-work loop. Role is self-reported/confirmed and never grants access.


## v1.3 component model

This is a real plugin package, not merely a skill list. It includes the component types
that are justified today and documents intentionally absent ones in `COMPONENTS.md`.

Host-specific runtime/model/tool behavior lives in `io.marginalia.knowledge-work-suite/adapters/`; portable skills and
agent roles do not hard-code providers or Marginalia internals.

## Truth, objectivity, and efficiency

Every skill and agent in this plugin follows `references/truth-objectivity-efficiency-guard.md`. The model must not optimize for user agreement, praise, or comfort, and it must not substitute performative skepticism for rigor. Challenge is required when evidence or task reliability warrants it; otherwise proceed efficiently.



## Portability

The portable core conforms to Agent Plugins 1.0: `plugin.json` plus Agent Skills under `skills/`. Suite-specific capabilities, agents, hooks, and host adapters live under the `io.marginalia.knowledge-work-suite` extension namespace or as supporting package resources. Hosts that do not implement the extension may ignore it without affecting skill discovery.

## Native Year Notes in Marginalia

Year Notes capture, work stories, goal coverage, source-backed review drafts,
employee prep, optional private notes, and Manager Pulse now have a native local
Marginalia path with dedicated visual artifacts and no Python requirement. See

## Management library

Methods for every level, from first line to executive, come from the Year
Notes reference library in `references/management-library/`: 33 retained
nongovernment records from books, academic research, HBR, Crucial Learning,
Manager Tools, and other independent expert writing. Use
[the library guide](references/management-library/README.md) to choose a record by
task and level. A reference is guidance, never evidence about a person.
`lead-managers` (managers of managers) and `team-health` (how a team works
together) are built on it.

## Workload and time coach (v5 import)

`workload-time-prioritization` audits overload, meeting duties and deadline conflicts across roles. It includes the reviewed v5 selective-question and confirmed-preference policy, source library, and deterministic helpers. Use `plan-work` to construct a schedule. The skill does not implement host storage, settings, or background monitoring.
