# Migration Note

The current Marginalia `marginalia-analyst-skills` bundle contains overlapping research-oriented skills such as source mining, corpus summarization, investigate, and citation regrounding. `research-evidence` is intended to become the canonical portable home. Avoid enabling duplicate same-ID copies; migrate or alias deliberately.

## Completed (v1.2.0)

- **`reground-citations`** — retired as a standalone skill; its distinct contribution (never trust a model's self-report, re-verify the current source text deterministically when that capability is available) merged into `skills/citation-grounding/SKILL.md`, which previously only said to re-open the source without that explicit discipline.
- **`source-mining`** — retired as a standalone skill (same name collision, genuinely the same purpose); its audit-direction framing (what's already in the evidence pool that a draft ISN'T using, not just "go extract evidence") merged into `skills/source-mining/SKILL.md`.
- **`challenge-questions`** — retired; its "no plausible attack found is a real result, don't manufacture a weak query to have one" discipline merged into `skills/counterevidence-search/SKILL.md`.
- **`refine-question`** — retired as a standalone skill; its broaden-before-concluding-nothing-exists technique merged into `skills/source-discovery/SKILL.md`.
- **`summarize-corpus`** — added as a new skill (`skills/summarize-corpus/SKILL.md`), genuinely novel: map-reduce synthesis across a corpus too large for one context window, no vector index assumed. Real Marginalia implementation, resumable via the new `run-persistence` capability (see `io.marginalia.knowledge-work-suite/adapters/marginalia/run-persistence.md`). Explicitly cross-references `source-mining` (the map step) and `citation-grounding` (the per-excerpt verification step) rather than re-implementing either.
- **`investigate`** — went to `analytic-rigor` instead of here, despite this file's original expectation: it's structurally a bounded Test-stage research LOOP (rubric fixed before rounds, graded each round, falsified each round) built on top of this plugin's `source-discovery`/`counterevidence-search`/`citation-grounding`, not itself an evidence-gathering primitive. See `analytic-rigor/MIGRATION.md`.
- **`run-persistence`** — added as a new capability (`io.marginalia.knowledge-work-suite/adapters/marginalia/run-persistence.md` + a portable stdlib-Python fallback script for non-Marginalia hosts), backing `summarize-corpus`'s resumability and the cross-run source-citation ranking.

No skill in this plugin now has a same-purpose duplicate in the former Marginalia bundle.
