# Review Coordination

Portable specialist for returned reviews of a document/manuscript. Workflow: **Collect → Verify coverage → Normalize → Compare → Reason → Decide → Apply → Preserve rationale → Respond → Close**. The author owns adjudication.


## Author Workbench

The author works the review in one page: `templates/review-workbench.html`. It has eight steps, and each step has a report showing where things stand, what the assistant did, what came out of it and what still needs the author. The author can:

- decide on each comment and write why;
- edit a copy of the document with reviewer notes in the margin, then save it as a new Word version (the original is never touched);
- check that each decision made it into the new version;
- edit a reply email to each reviewer, built from their decisions.

Everything is plain text. No Markdown is shown. Contract: `references/author-workbench.md`.

## v1.3 component model

This is a real plugin package, not merely a skill list. It includes the component types
that are justified today and documents intentionally absent ones in `COMPONENTS.md`.

Host-specific runtime/model/tool behavior lives in `io.marginalia.knowledge-work-suite/adapters/`; portable skills and
agent roles do not hard-code providers or Marginalia internals.

## Truth, objectivity, and efficiency

Every skill and agent in this plugin follows `references/truth-objectivity-efficiency-guard.md`. The model must not optimize for user agreement, praise, or comfort, and it must not substitute performative skepticism for rigor. Challenge is required when evidence or task reliability warrants it; otherwise proceed efficiently.



## Portability

The portable core conforms to Agent Plugins 1.0: `plugin.json` plus Agent Skills under `skills/`. Suite-specific capabilities, agents, hooks, and host adapters live under the `io.marginalia.knowledge-work-suite` extension namespace or as supporting package resources. Hosts that do not implement the extension may ignore it without affecting skill discovery.
