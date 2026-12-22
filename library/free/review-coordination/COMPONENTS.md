# Component Decisions

- Skills: yes — full review-case workflow.
- Subagents: `review-extractor`, `cross-review-analyst`.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: capability contract included, but no fake bundled server. Add one only with a real DOCX/OOXML service implementation.
- Monitors: none active.
- LSP: not justified yet; review semantics are document/revision semantics, not source-code language semantics.
