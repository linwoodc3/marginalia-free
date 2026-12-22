# Marginalia Multi-Model Orchestration Adapter

Marginalia can use its OpenCode orchestration layer to fan independent tasks across
different configured provider/model pairs. The portable plugin therefore asks for
agent roles and independence requirements; Marginalia maps them to separate OpenCode
runs.

Recommended mapping:
- primary -> configured primary model;
- challenger/counterevidence -> configured alternate model when available;
- evidence adjudicator -> configured adjudicator model when available;
- otherwise use a fresh session of the same model and mark independence as reduced.

The existing Marginalia multi-model harness should remain host plumbing. Core plugin
skills must not call Marginalia source modules by path.
