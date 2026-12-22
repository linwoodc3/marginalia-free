# Migration Note

The current Marginalia analyst bundle contains challenge/debate/reframe methods that overlap with this plugin. `analytic-rigor` should become the canonical portable home for explicit testing/stress-testing. Avoid duplicate same-purpose skills; migrate or alias deliberately.

## Completed (v1.2.0)

Marginalia's standalone `marginalia-analyst-skills` bundle (9 skills: investigate, debate, refine-question, challenge-questions, reframe, reground-citations, draft-review, source-mining, summarize-corpus) was reconciled into this suite rather than kept as a parallel, overlapping plugin:

- **`debate`** — retired as a standalone skill. Its real, working implementation (`src/agent/adversarialWorkflow.ts`, a Marginalia command) is now the concrete Marginalia realization of this plugin's existing `challenger`/`evidence-adjudicator` agents — see `io.marginalia.knowledge-work-suite/adapters/marginalia/model-orchestration.md`, updated from a proposed mapping to a documented, implemented one.
- **`reframe`** — retired. Its distinct contribution (an explicit adjudication test — the one piece of evidence that would most clearly decide between two readings) was merged into `skills/alternative-explanations/SKILL.md`, which previously lacked it. `competing-hypotheses` was otherwise already a full match.
- **`draft-review`** — retired as a monolithic bundle. Its checklist items decompose onto this plugin's existing, more granular skills (`conformance-test`, `inquiry-test`, `confidence-calibration`, `execution-test`) — a better decomposition than the original bundle, not a loss of coverage.
- **`investigate`** — added as a new skill (`skills/investigate/SKILL.md`), genuinely novel: a bounded, resumable, rubric-fixed multi-round research loop with a real Marginalia implementation. Cross-references `analysis-stop-check` (the per-round judgment) and `citation-grounding` (per-round verification) rather than re-implementing either.
- Citation-verification and unused-evidence-finding content was merged into `research-evidence`'s existing `citation-grounding`/`source-mining`/`counterevidence-search` (see that plugin's own MIGRATION note) — not duplicated here.

No skill in this plugin now has a same-purpose duplicate in the former Marginalia bundle.

## Added (v1.5.1)

Added corpus-scale cross-source consistency plus temporal, quantitative, definition/scope, and internal-claim reconciliation. These are analytic tests, not retrieval replacements. They consume grounded evidence from Research & Evidence and may use optional host computation for mechanical candidate generation.
