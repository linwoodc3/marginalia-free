# Component Decisions

- Skills: yes.
- Subagents: `source-finder`, `source-miner`, `counterevidence-seeker`.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: consumes search/retrieval capabilities from the host; no universal search server is fabricated.
- Monitors: none active; future watched-source monitoring should be opt-in and connector-specific.
- LSP: none.
