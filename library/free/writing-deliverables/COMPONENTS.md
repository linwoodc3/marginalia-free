# Component Decisions

- Skills: yes.
- Subagent: `deliverable-reviewer`.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: consumes document/artifact tools provided by the host.
- Monitors: none.
- LSP: deferred until document diagnostics have a stable schema and editor integration.
