# Marginalia Host Adapter

Marginalia is an enhanced host, not a dependency of the portable plugin. The model remains outside the plugin; the plugin supplies methods, roles, schemas, and capability contracts.

## Plugin contract

- Provides: `work-obligations`, `work-capture`, `meeting-prep`, `meeting-closeout`, `decision-brief`, `performance-input`, `delegation`, `team-review`, `people-coaching-prep`, `portfolio-review`, `org-sensemaking`.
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

## Daily-work capability mapping

Read `../../../../references/daily-execution.md` for operation-specific inputs, output states, verification and missing-capability behavior. Resolve only tools actually exposed by this host. Saved drafts, calendar writes and source approval are not inferred from connector presence. Preserve the host authorization rules and existing explicit user instructions.

For `plan-work`, pass the helper and JSON inputs to `run_python` as copied-in files, import the helper by basename, write the result under scratch `output/`, and refer to the returned vault output path. The script cannot read arbitrary installed-package paths from the sandbox.

For obligation updates, the store is SQLite in the vault: `Marginalia/Work state/obligations.sqlite` unless the person chose another vault path. Read it with `marginalia_query_database` (the `open_obligations` view, or `events` for history). Change it with `marginalia_run_python`: pass `obligation_store.py` in `inputFiles`, the database in `databases`, and call `save_event("obligations.sqlite", event, expected_revision)`. Only a per-database status of `created` or `committed` means the change is saved; then report `saved_verified`. `unchanged` with `applied: false` is an idempotent retry. `conflict` means someone changed the database during the run and nothing was written: re-read the revision and retry once. Older JSON state moves over with `--import-json`. Never claim the person's current obligations were saved without one of those statuses.

## Capability mapping in Marginalia

- `work-state-store` → SQLite files in the vault; read with `marginalia_query_database`, change with `marginalia_run_python` + `databases`.
- `data-query` → `marginalia_query_database` for SQLite; `marginalia_describe_data` / `marginalia_run_python` for CSV and Excel; a bound connector for other databases.
- `agent-forum` → `marginalia_forum_read`, `marginalia_forum_post`, `marginalia_forum_check_source`, `marginalia_forum_update` (one SQLite forum per vault, shared by every conversation; strict sourcing enforced by `forum_check_source`).
- `email-search`, `thread-read`, `calendar-read`, `notes-read` → the profile's `tools` binding first, then Marginalia's connectors (Settings → Connectors), then saved `.eml`/`.msg`/`.ics` files and vault notes.

## Native Year Notes

proposals, source-backed drafts, coverage, Pulse, and share previews. This path
is native TypeScript and does not use Python or the SQLite adapter. See
is local UI only; no tool exposes its decrypted contents.
