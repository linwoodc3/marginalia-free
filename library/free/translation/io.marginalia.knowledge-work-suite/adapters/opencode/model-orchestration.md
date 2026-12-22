# OpenCode Model/Agent Orchestration Adapter

## Current host capability

OpenCode supports specialized agents and model selection. In the current Marginalia
integration, one OpenCode run uses one provider/model, so multi-model work is implemented
as separate runs and then combined.

## Mapping

Portable agent role:
- role definition remains in `agents/`;
- provider/model is selected from host/user configuration;
- each independent role should run in a fresh OpenCode session/turn when independence matters;
- parallelizable roles may fan out concurrently;
- the adjudicator runs only after required candidate outputs settle.

## Suggested role configuration

```yaml
roles:
  primary:
    provider: null
    model: null
    fresh_context: true
  challenger:
    provider: null
    model: null
    fresh_context: true
    must_differ_from: [primary]
  adjudicator:
    provider: null
    model: null
    fresh_context: true
    must_differ_from: [primary]
fallback:
  allow_same_model_fresh_context: true
  allow_sequential_single_agent: true
```

Null means inherit/choose from the user's available configured models.

## Do not

- hard-code Claude/GPT/Gemini in the portable skill;
- assume a different model is automatically more correct;
- pass only the primary answer to the challenger;
- call a sequential self-critique "independent".
