# ChatGPT / Work Adapter

## Purpose

Treat ChatGPT/Work as a host that may expose files, connected apps/plugins, browser/research, analysis runtimes, persistent workspaces, and artifact creation. Do not assume a filesystem-style package loader is present.

## Mapping rules

1. Load or adapt the requested skill and its referenced method files without changing the method itself.
2. Map declared capabilities to the host's current native tools/plugins: file access → file tools; connected sources → the relevant connector/plugin; public current information → browser/research; deterministic analysis → available analysis runtime; persistent deliverables → Work/artifact surfaces when available.
3. Resolve specialist plugins by capability rather than by hard-coded tool name.
4. Preserve portable JSON/state fields when moving information between skills, even if the host stores the state in its own workspace format.
5. Treat tool permissions and connection state as authoritative. Never imply a connected source was searched when it was not.
6. Do not put durable user state into an installed skill/reference bundle. Use the host's persistent workspace or user-controlled artifact/state surface.
7. When a task requires an external action or mutation, require the host's normal authorization/confirmation behavior.
8. Carry the plugin's truth/objectivity/efficiency guard into delegated model/tool calls; a secondary model is an independent worker, not an automatic dissenter.

## Degradation

If a capability is unavailable, return the valid non-tool portion plus the missing capability and what remains unverified. Do not invent browser results, file contents, execution, or connector data.

## Epistemic source handling

The adapter must preserve the distinction between task artifacts, retrieved evidence, user context, memory, parametric model knowledge, and inference. Host memory/personalization may restore continuity but must not be surfaced as independent evidence. Tool/retrieval execution status must be truthfully recorded so the model cannot describe parametric knowledge as if a source was opened. Where the host can expose citations/artifact references, preserve them through handoffs and output.

## Daily-work capability mapping

Read `../../../../references/internal-answer.md` for operation-specific inputs, output states, verification and missing-capability behavior. Resolve only tools actually exposed by this host. Saved drafts, calendar writes and source approval are not inferred from connector presence. Preserve the host authorization rules and existing explicit user instructions.
