# Generic Host Adapter

## Purpose

Map the portable plugin contract into any host without changing the method encoded in `skills/`.

## Required behavior

1. Discover skills by declared skill/plugin ID rather than absolute filesystem path.
2. Read `plugin.json` and `capabilities/capabilities.json` to determine provided, consumed, and optional capabilities.
3. Resolve each required capability to a host-native tool, connector, command, runtime, MCP server, plugin, or equivalent.
4. Preserve portable schemas and semantic result states. A host may wrap them, but should not silently reinterpret status values.
5. Persist user-owned state outside the installed plugin directory. Installed plugin files are code/reference material, not a user database.
6. Enforce host permissions at the moment of use. Role/profile metadata is context, never authorization.
7. Distinguish actions actually executed from actions only proposed. Unavailable capabilities degrade to `unavailable`/`pending`; they are never simulated.
8. Use the richest persistent artifact surface available when it materially helps; fall back to structured Markdown/JSON without losing provenance.
9. Preserve the plugin's human-judgment boundary and `truth-objectivity-efficiency-guard` even when invoking a single skill out of context.

## Capability resolution result

For each requested capability, the adapter should be able to report: capability ID, resolved implementation, permission state, execution result/status, produced artifact/state references, and any host-specific limitation.

## Failure rule

Fail narrowly. If one optional capability is absent, continue with the parts that remain valid and state the limitation. Do not make the whole plugin appear unavailable unless a required capability for the requested operation is missing.

## Epistemic source handling

The adapter must preserve the distinction between task artifacts, retrieved evidence, user context, memory, parametric model knowledge, and inference. Host memory/personalization may restore continuity but must not be surfaced as independent evidence. Tool/retrieval execution status must be truthfully recorded so the model cannot describe parametric knowledge as if a source was opened. Where the host can expose citations/artifact references, preserve them through handoffs and output.

## Daily-work capability mapping

Read `../../../../references/internal-answer.md` for operation-specific inputs, output states, verification and missing-capability behavior. Resolve only tools actually exposed by this host. Saved drafts, calendar writes and source approval are not inferred from connector presence. Preserve the host authorization rules and existing explicit user instructions.
