# Multi-Model and Adversarial Orchestration

## Principle

Agent roles are part of the method; model assignments are configuration.

A plugin may request:
- fresh isolated context;
- a different model/provider if available;
- parallel execution;
- an independent adjudicator.

It must not require a named vendor/model unless the user explicitly configured one.

## Preferred pattern

```text
original frame + evidence
        |
        +--> primary worker
        |
        +--> independent challenger / alternative worker
        |
        +--> counterevidence worker (when useful)
                    |
                    v
          evidence adjudicator
                    |
                    v
             user judgment
```

The adjudicator receives the original frame/evidence plus candidate outputs. It compares
support, contradictions, omissions, and uncertainty. It does not decide the user's
consequential action.

## Independence rules

Prefer:
1. different provider/model;
2. otherwise a fresh isolated session of the same model;
3. otherwise a sequential adversarial pass, explicitly labeled as less independent.

Do not give the challenger only the primary answer. Give it the original task/evidence
so it can form an independent view before comparison.

Where practical, label candidate outputs A/B rather than by model brand during
adjudication to reduce brand anchoring.
