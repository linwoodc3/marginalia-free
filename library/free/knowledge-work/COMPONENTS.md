# Component Decisions

- Skills: yes — shared loop/orchestration methods.
- Subagent: `specialist-planner` — complex routing benefits from isolated planning.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: none bundled — this plugin discovers specialist capabilities rather than owning external services.
- Monitors: none.
- LSP: none.
