# Research & Evidence

Portable evidence acquisition/provenance specialist. It finds, extracts, checks, and organizes evidence; it does not own final analytic judgment.


## Start with a question

[research-prep](skills/research-prep/SKILL.md) helps a person move from topic to research question, significance, original evidence, outline and tool-specific searches. Its [standalone workspace](skills/research-prep/assets/research-prep.html) works offline and exports an editable Word DOCX brief, prepares a PDF through Save as PDF in the print dialog, and saves HTML, Markdown or a JSON backup. The maintained [search syntax library](references/search-syntax/README.md) currently covers EBSCOhost, ProQuest, PubMed, Google Scholar and Google Search; add verified tool rules there and rebuild the page.

Use `research-plan` for a deeper retrieval plan once the question is usable, then `source-discovery` to find evidence. Preparation does not claim any searches have run.

[so-what-questions](skills/so-what-questions/SKILL.md) builds decision-grade questions. Each one pairs a WHAT (what to find) with a SO WHAT (what the answer would change for a named reader). It covers key questions for leaders, follow-on and challenge questions from a judgment, and search-ready queries that keep the payoff beside the query rather than inside it. The method is adapted from Ragamuffin's question-architect agents.

## v1.3 component model

This is a real plugin package, not merely a skill list. It includes the component types
that are justified today and documents intentionally absent ones in `COMPONENTS.md`.

Host-specific runtime/model/tool behavior lives in `io.marginalia.knowledge-work-suite/adapters/`; portable skills and
agent roles do not hard-code providers or Marginalia internals.

## Truth, objectivity, and efficiency

Every skill and agent in this plugin follows `references/truth-objectivity-efficiency-guard.md`. The model must not optimize for user agreement, praise, or comfort, and it must not substitute performative skepticism for rigor. Challenge is required when evidence or task reliability warrants it; otherwise proceed efficiently.



## Portability

The portable core conforms to Agent Plugins 1.0: `plugin.json` plus Agent Skills under `skills/`. Suite-specific capabilities, agents, hooks, and host adapters live under the `io.marginalia.knowledge-work-suite` extension namespace or as supporting package resources. Hosts that do not implement the extension may ignore it without affecting skill discovery.
