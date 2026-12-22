# Knowledge Work

Portable master/orchestrator. It coordinates specialist plugins around **Frame → Make → Test → Refine → Verify → Judge** and does not contain copies of specialist skills. All specialist dependencies are optional and capability-resolved.


## v1.3 component model

This is a real plugin package, not merely a skill list. It includes the component types
that are justified today and documents intentionally absent ones in `COMPONENTS.md`.

Host-specific runtime/model/tool behavior lives in `io.marginalia.knowledge-work-suite/adapters/`; portable skills and
agent roles do not hard-code providers or Marginalia internals.

## Truth, objectivity, and efficiency

Every skill and agent in this plugin follows `references/truth-objectivity-efficiency-guard.md`. The model must not optimize for user agreement, praise, or comfort, and it must not substitute performative skepticism for rigor. Challenge is required when evidence or task reliability warrants it; otherwise proceed efficiently.



## Portability

The portable core conforms to Agent Plugins 1.0: `plugin.json` plus Agent Skills under `skills/`. Suite-specific capabilities, agents, hooks, and host adapters live under the `io.marginalia.knowledge-work-suite` extension namespace or as supporting package resources. Hosts that do not implement the extension may ignore it without affecting skill discovery.
