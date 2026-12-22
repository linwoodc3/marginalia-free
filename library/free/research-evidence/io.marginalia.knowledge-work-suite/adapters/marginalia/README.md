# Marginalia Host Adapter

Marginalia is an enhanced host, not a dependency of the portable plugin. The model remains outside the plugin; the plugin supplies methods, roles, schemas, and capability contracts.

## Plugin contract

- Provides: `source-discovery`, `source-mining`, `evidence-ledger`, `counterevidence-search`, `source-independence`, `evidence-gap`, `citation-grounding`, `freshness-check`, `summarize-corpus`, `run-persistence`.
- Consumes: `file-read`, `corpus-search`, `web-search`.
- Skill discovery → Marginalia skill registry / installed agent capabilities.
- Persistent artifact surface → Marginalia Preview or the active document/work surface.
- Structured tests/findings → Marginalia `Finding` or an equivalent portable result that preserves test type/status/evidence.
- Ordinary document/file work → Marginalia's current file/document adapters.
- Deterministic analysis → `analysis-runtime` capability when the plugin requests it.
- Durable user/project state → vault/project/plugin-data storage owned by the user/host, never the installed plugin folder.

## Execution contract

1. Resolve a skill's semantic capability request to the current Marginalia implementation at runtime; never hard-code Marginalia source paths in the portable skill.
2. Preserve the suite's portable state/result schema at plugin boundaries even if Marginalia uses richer internal objects.
3. Distinguish executed actions from proposed actions. A skill cannot claim a search, analysis, edit, or export happened unless the corresponding host capability returned success.
4. For mutations, preserve original artifacts unless the skill explicitly authorizes in-place behavior; derived outputs should have traceable source references.
5. Carry `references/truth-objectivity-efficiency-guard.md` into every agent/model invocation. Multi-model work is for useful independence, not forced disagreement.
6. Keep human judgment outside the model for judgment-bearing steps even when Marginalia can automate the surrounding workflow.

## Failure/degradation

When a capability is missing, permission-denied, or fails, preserve the valid state and report the operation as unavailable/failed/pending. Do not substitute a plausible narrative for execution.

## Epistemic source handling

The adapter must preserve the distinction between task artifacts, retrieved evidence, user context, memory, parametric model knowledge, and inference. Host memory/personalization may restore continuity but must not be surfaced as independent evidence. Tool/retrieval execution status must be truthfully recorded so the model cannot describe parametric knowledge as if a source was opened. Where the host can expose citations/artifact references, preserve them through handoffs and output.

## Daily-work capability mapping

Read `../../../../references/internal-answer.md` for operation-specific inputs, output states, verification and missing-capability behavior. Resolve only tools actually exposed by this host. Saved drafts, calendar writes and source approval are not inferred from connector presence. Preserve the host authorization rules and existing explicit user instructions.
