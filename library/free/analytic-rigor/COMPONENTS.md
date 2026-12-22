# Component Decisions

- Skills: yes.
- Subagents: `challenger`, `evidence-adjudicator`.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: consumes `analysis-runtime` or other execution capabilities; no duplicate runtime server is bundled.
- Monitors: none.
- LSP: deferred. Knowledge-work diagnostics may eventually justify an LSP-like service, but that is not proven yet.

- Corpus-scale consistency/reconciliation: implemented as skills; optional computation may shortlist candidates, but source-grounded semantic adjudication remains in the skills.
