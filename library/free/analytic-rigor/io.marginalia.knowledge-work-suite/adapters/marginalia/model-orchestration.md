# Marginalia Multi-Model Orchestration Adapter

**Implemented, not just proposed.** Portable capability ID: `model-orchestration`. Current
implementation lives in `src/agent/multiModelOrchestrator.ts` (the fan-out primitive — one
real, separately-spawned OpenCode session per provider/model pair, never a single model
role-playing multiple perspectives) and `src/agent/adversarialWorkflow.ts` (the concrete
`challenger`/`evidence-adjudicator` realization: independent primary + independent
challenger, both given the same evidence separately, then an adjudicator comparing the two
candidates labeled **A/B only — never by model/vendor name**, matching `evidence-adjudicator.md`'s
own instruction). Role → provider/model assignment is `ModelRolesConfig` in `src/types.ts`,
persisted in Marginalia settings, surfaced via a role-picker UI — never hardcoded in plugin
logic, per `model_assignment_rule`. Core plugin skills must still not call these source
modules by path; they request `model-orchestration` and the host resolves it.

Mapping (as implemented):
- primary -> configured primary role's provider/model;
- challenger -> configured challenger role's provider/model;
- evidence adjudicator -> configured adjudicator role's provider/model;
- all three unconfigured or pointed at the same model -> still runs as fully independent
  sessions (no shared context between them), but real cross-model diversity is absent for
  that run — the host surfaces this plainly rather than presenting it as equivalent to a
  diverse run.

## Current limitations
Do **not** claim features not present in the current implementation:
- 3 fixed roles (primary/challenger/adjudicator), not the full N-model-cross-react pattern
  where every model reacts to every other model's answer sentence-by-sentence;
- no code-computed "most-challenged claim" tally across models yet (that exists only within
  a single model's own multi-round `investigate` loop, not across the 3 adversarial roles);
- adjudication is one pass, not iterative.
