# Claude / Claude Code Adapter

## Purpose

Expose the portable plugin through Claude/Claude Code's supported plugin/skill mechanisms while keeping host-specific commands and permissions out of the portable core.

## Mapping rules

1. Expose `skills/` through supported skill/plugin discovery and keep skill IDs stable.
2. Resolve optional specialist plugins through declared capability IDs.
3. Map shell, Python, MCP, filesystem, and editor operations only when the active host grants them.
4. Keep profile/state in user-owned project/config/state locations, never inside the installed plugin directory.
5. Preserve portable schema shapes at plugin boundaries so another host can consume the same state.
6. Treat hooks as active session behavior: do not invent broad hooks merely to make the plugin look complete.
7. Treat MCP declarations as executable dependencies only when a real server/endpoint exists and has been tested.
8. Separate plan from execution in tool-using skills. A proposed shell command/test is not an executed result.
9. Carry the truth/objectivity/efficiency guard into subagents and tool calls; independent context is for reducing correlated reasoning, not manufacturing disagreement.

## Safety and authorization

Honor filesystem/tool permission boundaries and confirmation requirements. Profile/role is not permission. Never expand access because a skill says an operation would be useful.

## Epistemic source handling

The adapter must preserve the distinction between task artifacts, retrieved evidence, user context, memory, parametric model knowledge, and inference. Host memory/personalization may restore continuity but must not be surfaced as independent evidence. Tool/retrieval execution status must be truthfully recorded so the model cannot describe parametric knowledge as if a source was opened. Where the host can expose citations/artifact references, preserve them through handoffs and output.

## Hooks

Treat `hooks/portable-hooks.json` as the plugin's semantic hook contract. Bind a portable hook only when the Claude event can express it narrowly. Do not approximate semantic events with broad `Write`, `Edit`, or `Stop` hooks that would fire on unrelated work.

This specialist does not register a duplicate global Claude hook. When installed with Knowledge Work, the orchestrator supplies the suite-level session/compaction guard; when used standalone, the specialist's skill instructions and portable hook contract still apply.


## Daily-work capability mapping

Read `../../../../references/daily-execution.md` for operation-specific inputs, output states, verification and missing-capability behavior. Resolve only tools actually exposed by this host. Saved drafts, calendar writes and source approval are not inferred from connector presence. Preserve the host authorization rules and existing explicit user instructions.
