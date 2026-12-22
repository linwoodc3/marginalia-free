# Component Decisions

- Skills: yes.
- Subagent: `translation-reviewer`.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: optional terminology/search capabilities only; no bundled server required.
- Monitors: none.
- LSP: none.
