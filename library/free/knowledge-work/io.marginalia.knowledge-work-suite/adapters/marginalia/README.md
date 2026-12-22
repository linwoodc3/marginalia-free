# Marginalia Host Adapter

Marginalia is an enhanced host, not a dependency of the portable plugin. The model remains outside the plugin; the plugin supplies methods, roles, schemas, and capability contracts.

## Plugin contract

- Provides: `knowledge-work-orchestration`, `loop-state`, `decision-record`.
- Consumes: `profile-store`, `work-state-store`, `artifact-render`.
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

## Agent forum and shared state

`agent-forum` resolves to `marginalia_forum_read`, `marginalia_forum_post`, `marginalia_forum_check_source` and `marginalia_forum_update`: one SQLite forum per vault, shared by every conversation and by the suite's `scripts/agent_forum.py` when it is pointed at the vault file. Research on the forum follows strict sourcing: two agents other than a claim's author re-read every ref and record a source check before the claim counts as verified. For multi-agent or multi-model work (orchestrate-work, adversarial review, debates), open a topic for the job (sub-topics with `parent`), have workers post `result`/`finding` with refs, challengers post `challenge` replies, workers post `response`, and resolve each challenge with a note naming what settled it. The adjudicator reads the thread and the original evidence, not just the posts. Decisions stay with the person; a `decision` post only records one they made. `work-state-store` and `data-query` resolve to vault SQLite through `marginalia_query_database` and `marginalia_run_python` with `databases`.
