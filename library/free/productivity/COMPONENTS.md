# Component Decisions

- Skills: yes — obligations, meetings, team/portfolio work, role-aware routines.
- Subagents: none yet — current routines need the main conversation's work context.
- Hooks: portable semantic hook intents are defined in `hooks/portable-hooks.json`. Host adapters bind them only to narrow, meaningful lifecycle events; broad always-on automation remains disallowed.
- MCP: none bundled — email/calendar/directory are optional capability providers, not owned by Productivity.
- Monitors: none active — future email/calendar/review watchers should be explicit opt-in integrations.
- LSP: none.

- Daily-work helpers: `scripts/plan_work.py` and `scripts/obligation_store.py` are real local implementations. Connector actions are resolved by host tools; no bundled mail/calendar server or always-on monitor is implied.
