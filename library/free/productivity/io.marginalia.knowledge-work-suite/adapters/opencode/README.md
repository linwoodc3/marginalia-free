# OpenCode Adapter

## Purpose

Use OpenCode as an orchestration/runtime host while preserving the plugin's portable skill, capability, state, and human-judgment contracts.

## Mapping rules

1. Expose `skills/` through the supported discovery mechanism and resolve by skill ID.
2. Resolve shell, Python, MCP servers, plugins/connectors, and filesystem operations as capabilities; do not embed those implementations into the core skill text.
3. Honor the active OpenCode filesystem, command, and network permission model on every run.
4. Store persistent user/project state outside the installed plugin package and normalize durable results into the suite's portable schemas where one exists.
5. For multi-model work, map plugin-owned roles to user-configured provider/model pairs. Models are host configuration; they are not bundled inside the plugin.
6. Prefer a fresh isolated run for independence-sensitive roles; if the same model is reused, report reduced independence rather than pretending otherwise.
7. Record whether tools/search/execution actually ran and preserve relevant output/artifact references.
8. Keep the truth/objectivity/efficiency guard in every routed role. Challenger roles seek material weaknesses; they do not perform ritual opposition.

## Degradation

If an OpenCode capability is not installed or authorized, keep the requested operation pending/unavailable and continue only with steps that remain epistemically valid.

## Epistemic source handling

The adapter must preserve the distinction between task artifacts, retrieved evidence, user context, memory, parametric model knowledge, and inference. Host memory/personalization may restore continuity but must not be surfaced as independent evidence. Tool/retrieval execution status must be truthfully recorded so the model cannot describe parametric knowledge as if a source was opened. Where the host can expose citations/artifact references, preserve them through handoffs and output.

## Daily-work capability mapping

Read `../../../../references/daily-execution.md` for operation-specific inputs, output states, verification and missing-capability behavior. Resolve only tools actually exposed by this host. Saved drafts, calendar writes and source approval are not inferred from connector presence. Preserve the host authorization rules and existing explicit user instructions.
