# Task experience review — October 24, 2026

## Verdict

The existing role model is sufficient for an initial pilot: it distinguishes five starting levels using actual reporting responsibilities and keeps role data on the device. It did not, by itself, provide a complete task experience. Before this change, the blank chat emphasized output formats; general task flows and their next steps were unevenly discoverable.

The changes below are implemented, but they do not establish organization-wide usability or the factual quality of generated reports. Those require observed employee tasks and source-grounded output review. A role label is neither a measure of analytical complexity nor a grant of authority.

## Implemented coverage

One shared task catalog includes the six common responsibilities: resume work; understand information; produce deliverables; reconcile feedback; prepare/close meetings; and answer evidence questions. Coordination, analysis, decision briefs, and process improvement are available to everyone.

Five role-sensitive starting orders promote relevant responsibilities without removing access to other work. Explicit user priorities override role defaults. Optional personalization asks what people produce, coordinate, support decisions about, and repeatedly get stuck on. Preferences stay on this device; the UI discloses their inclusion in guided AI requests.

Each task has a reusable report structure, source and audience inputs, applicable installed-skill suggestions, an explicit consequence level, and a related next task. Supplied organizational templates take precedence. Preparing a request does not submit it: users review it in the composer with their attachments.

Completed replies offer revision, evidence checks, handoff preparation, conversation export, and a related task. Task instructions persist with the conversation in SQLite and are reused after reopening. People can leave the guided task without deleting the conversation. Missing connectors or material call for specific input alternatives; existing runtime error handling retains retry/stop controls. No task button reports an action as completed merely because a prompt was prepared.

Decision and release tasks default to human review and request draft labeling, alternatives, evidence coverage/freshness, uncertainty, and an explicit human decision point. Their runtime permission override is Ask First, except read-only/Plan First remains read-only. This is a stronger tool-approval path, not an enterprise release or compliance approval system. Existing authorized standing grants still apply; no new send/publish action is authorized by a starter.

Onboarding now checks the selected subscription runtime rather than incorrectly requiring OpenCode and an API provider for every user.

## Reasoning verification

Protocol and browser checks cover streaming reasoning, completed-only blocks, duplicate suppression, and expansion in the existing Reasoning summary area. A real Codex subscription turn delivered reasoning through the adapter. The first Claude adapter turns returned answers without thinking; a direct installed-CLI check returned thinking only when explicit CLI thinking/display options were supplied. The adapter now requests those options. The final live Claude adapter check emitted 393 thinking characters and 551 answer characters, completed settled, and reported no errors. The live Codex adapter check emitted 30 thinking characters and 298 answer characters, also settled with no errors. These counts establish that events arrived, not that all model reasoning is visible.

Reasoning availability remains model-dependent. Marginalia displays supplied summaries; it cannot promise content the service does not expose. Protocol fixtures and a browser host do not prove the live Obsidian pane has reloaded.

## Rollout bar still to meet

Observe people across all five starting levels, including a technical individual contributor and a high-coordination support role. Use their actual recurring work, not job titles as proxies. For each task, check first useful action, time to a usable draft, unsupported claims, required inputs, successful revision, save/reopen/continue, and whether the person knows the next step. Capture confusion and failed completion rather than relying on satisfaction alone.

Review consequential outputs against sources and confirm humans understand what remains unapproved. Do not infer employee performance, impact, time saved, or readiness from tool counts or AI usage. Changes to access, retention, records policy, connector permissions, or organizational release approvals require their own scoped implementation and verification.

## Verification results

The integrated check set passed 58 tests after fixing two test-fixture errors (a missing SQLite WASM fixture and use of a nonexistent test lookup method). Browser-host checks exercised request preparation without auto-send, task follow-up controls, protection of unsent composer text, responsibility overrides, and subscription-specific onboarding at narrow/laptop/wide sizes. SQLite checks saved and reopened the task instructions. TypeScript passed. These are functional and integration checks, not a claim of full live-Obsidian usability or validated report accuracy.
