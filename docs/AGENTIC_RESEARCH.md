# Agentic research: implementation and validation

The governing [agent debate philosophy](PHILOSOPHY.md#agent-debate-is-a-discovery-and-revision-loop)
defines Discover, Construct, Challenge, Investigate, Revise, and Judge, and
the standard for demonstrating a materially new, traceable finding.

This branch adds a working research workflow to the existing Obsidian plugin and native OpenCode runtime. It persists evidence, hypotheses, discoveries, fixed objections, responses, independent judgments and report versions. Agents receive task-scoped forum tools and authorized source snapshots. Existing chat and research skill behavior remains separate.

**Readiness: ready for a controlled desktop pilot, with human review. Full live cross-family validation remains incomplete.** Gemini completed a real native-runtime investigation. GPT could not participate because the configured account had no credits. Automated two- and four-family workflows passed, but those model adapters are deterministic fixtures. Neither better conclusions than a single-model baseline nor model-driven Python hypothesis testing has been demonstrated live. This is not a claim that every part of the requested definition of done has been established in production.

## Start and use

1. Build with `npm run build`. Install the resulting plugin using the existing installation instructions, including `main.js`, `manifest.json`, `styles.css`, `doc-tools.cjs`, `marginalia-analysis-mcp.cjs`, **`marginalia-research-mcp.cjs`** and **`sql-wasm.wasm`**, plus the existing runtime/package assets. This implementation was not deployed into the user's installed vault.
2. Configure working provider credentials and models in Marginalia Settings. Open the command palette and choose **Marginalia: Agentic research**.
3. Enter a question and project, select source files and choose one model per distinct family. The form initially selects up to four recognized families when available. Four distinct families produce three independent challenges and verifications per report. One family is permitted but cannot establish independent verification.
4. Adjust rounds, concurrency, task deadline, total invocation/time limits and context/output characters. Optional sandboxed Python is off by default. Starting authorizes the selected snapshots to be sent to the configured models.
5. Inspect findings, evidence, discoveries/hypotheses, challenge threads, report comparisons, proposed branches, gaps, task errors or the full forum. Source expansion shows the immutable snapshot; the current vault file may differ.
6. Pause, resume or stop as needed. Closing the modal leaves research running; plugin unload pauses it. A failed provider leaves completed work intact. Correct provider configuration and resume, or explicitly remove an unavailable family; the latter records reduced independence.
7. Add a human challenge with fixed resolution criteria or a note. Human contributions are separate records. Approve a report explicitly when appropriate. Approval is human authorization, not independent verification of its claims.
8. Export the Markdown report and full JSON record explicitly to `Marginalia Research/` in the vault. Proposed branches open a prefilled new investigation and run only after the user selects sources/families and starts it.
9. Delete an inactive investigation through the confirmation control when required. A retention tombstone remains; original vault documents and exported files are not deleted.

## Architecture and runtime integration

The integration map is in [AGENTIC_RESEARCH_ARCHITECTURE.md](AGENTIC_RESEARCH_ARCHITECTURE.md). `src/main.ts` registers the `agentic-research` command, lazily opens one service per plugin instance and disposes it on unload. The production modal calls that service. The service captures sources before execution, owns the forum/gateway and connects the deterministic orchestrator to `OpenCodeRuntime`.

The existing multi-model orchestrator shares vault access, so research uses existing runtime instances directly with fresh isolated task workspaces and bounded workers. Each receives neutral `source-<UUID>.txt` filenames, a new session, no inherited skills, no native reading/search/delegation/shell/editor/network permissions and only forum/data tools. Optional Python uses the existing analysis sandbox; private roots are denied and interpreter library grants are canonicalized to reject ancestry through symlinks. Ordinary runtime callers do not supply this research policy.

The bundled stdio MCP client calls a temporary authenticated loopback gateway. Cryptographically random, revocable task tokens bind thread, family, role, round and target. The host holds the only database writer. It rejects browser Origin requests, forged identity arguments, overlarge bodies, expired capabilities and unauthorized phase tools. Agents never receive SQL or database access. This is local per-vault isolation, not a multiuser authorization service.

## SQLite and migrations

`<installed-plugin-directory>/research.sqlite` is separate from the existing run database. Current `PRAGMA user_version` and new export envelopes are version **2**. Version 0 installs the base schema; version 1 migrates by adding `retention_log` and setting version 2. Newer schemas fail closed. Historical live example exports retain their original version-1 envelope.

| Table | Purpose |
| --- | --- |
| `projects`, `threads` | Project ownership, question, configured families/limits, workflow phase, round, elapsed time and stopping outcome |
| `tasks` | Stable deterministic task IDs, assignments, attempts, status, prompts, output and errors |
| `items` | Typed immutable sources, evidence, claims, hypotheses, challenges, responses, judgments, discoveries, branches, reports, annotations and gaps |
| `links` | Same-thread source/evidence/target references enforced by composite foreign keys |
| `events` | Append-only submissions, sealing, status changes, family changes, round baselines/metrics, final assessments and recovery |
| `submissions` | Task/idempotency-key mapping; changed retry payloads are rejected |
| `checkpoints`, `invocations` | Workflow reconstruction and raw execution provenance/errors |
| `retention_log` | Explicit authorized deletion tombstones |

Logical research questions live on threads; messages, report versions and domain ledgers use typed `items` instead of separate tables. Revisions append `previous` links. Original items/events have immutable triggers. Current statuses and sealing reconstruct from events. Final epistemic assessment is a distinct `final_assessment` event exposed as `thread.epistemic`; workflow completion and stopping outcome are separate.

The existing `sql.js` integration supplies SQLite in Electron. It has no disk WAL. A PID lock rejects simultaneous writers; stale dead-process locks can recover. Each accepted mutation runs synchronously in a transaction, exports to an fsynced temporary file and atomically renames it. Persistence failures restore the prior in-memory image and reject success. Foreign keys are re-enabled after sql.js exports. Reopening preserves submissions and makes interrupted running tasks pending. Interrupted time is conservatively charged up to the task deadline, excluding already checkpointed time. Application downtime cannot be distinguished perfectly from interrupted execution; this may reduce the remaining budget.

## Workflow and knowledge checks

Independent initial research is sealed per family. After all initial tasks complete, each other configured family challenges each report. Authors respond, independent families verify, then authors revise. Current-round reviewer critiques/judgments remain hidden from other reviewers through search, history, changes, context and record expansion. Reports/claims cite ledger IDs rather than replacing the ledger with conversation text.

Grounded evidence requires an exact quote present in an authorized immutable source; this checks quotation fidelity, not source truth. Equivalent quote/source hashes do not count as independent new evidence. Hypotheses require assumptions, alternatives, a falsifier, a test and limitations. Discoveries require evidence, method, significance, alternatives, novelty qualification and limitations. Authors cannot mark their own discovery independently verified.

Discovery verification requires every other active configured family to review it, primary evidence and consistent verdicts. Hypotheses additionally require evidence explicitly marked as testing that hypothesis. Quantitative findings require structured code/input/parameter/result/limitation records and a successful matching actual Python tool completion; a prompt mentioning Python, an attempted tool call or a failed execution cannot satisfy it. This provenance path is tested with runtime-event fixtures, not a live model-driven Python demonstration.

Challenges retain their original target and criteria. Responses and verdicts require substantive justification; conflicting decisions remain contested. A closed objection cannot reopen merely because a reviewer persists. `reopen_challenge` requires linked new primary evidence and creates a new linked objection with the original standard. A demonstrated verification defect can be raised as a new explicit linked challenge; automatic defect-based reopening is not implemented.

Report changes record the supplied change category/rationale plus deterministic text/reference differences and a possible thesis-change flag. These heuristics support human review and are not a semantic proof of materiality. Exact branch questions deduplicate; semantic equivalents are not reliably deduplicated.

Round metrics track independent new evidence, objections, resolutions/reopenings, substantive revisions, hypotheses, verified discoveries and thesis changes against a persisted baseline. Two rounds without material progress can end at bounded equilibrium only when no recorded actionable path remains. Maximum rounds/time/invocations stop work with uncertainty retained; exhaustion aborts active siblings. Exact token use, billing caps and internal provider retries are unavailable through the current runtime contract. Limits count task starts, elapsed time and characters; they do not guarantee a monetary cap.

Final assessments incorporate independent report judgments and current claim dissent. Unsupported author declarations do not create supported outcomes. Exact unchanged report revisions may inherit an earlier independent assessment; changed unreviewed revisions remain insufficiently verified. Operational errors remain operational errors, never evidence that no answer exists.

## Forum tools

All tools appear in the native runtime as `research_<name>`. Write arguments use an idempotency `key`, readable `text`, structured `data`, linked `refs` and optional author-owned `previous`. The host validates visible references, active identity, role and domain constraints. Read operations have bounded `limit`, `chars`, optional `query`, record `id` and expansion `offset`.

| Tools | Behavior |
| --- | --- |
| `get_research_state`, `retrieve_relevant_memory`, `search_forum` | Bounded, phase-filtered state and exact-ID/text retrieval |
| `inspect_source`, `inspect_record` | Paginated immutable source passages or complete visible ledger JSON; long reports remain reconstructible |
| `get_open_challenges`, `get_claim_history`, `get_research_changes` | Fixed objection ledger, version chains and visible record history |
| `checkpoint_research` | Confirms already durable submissions; no delayed save dependency |
| `post_evidence`, `post_claim` | Quote-grounded evidence and qualified interpretations |
| `propose_hypothesis`, `record_discovery` | Falsifiable hypotheses and qualified evidence-linked discoveries |
| `raise_challenge`, `reopen_challenge` | Material fixed-criterion objections and evidence-based linked reopening |
| `respond_to_challenge`, `verify_response` | Author responses and independent justified judgments |
| `revise_claim`, `submit_report` | Append-only claim/report versions and explicit epistemic limitations |
| `propose_research_branch`, `request_additional_context` | Value/effort/gap proposals; neither expands authorization nor spawns work |

`create_research` is deliberately a human-authorized service/UI operation rather than an agent-accessible tool. Agents propose linked branches; they cannot silently create investigations.

## UI verification and complete real example

The actual production `ResearchModal` was bundled into Chromium with adapted Obsidian host APIs and deterministic data. Checks covered source selection, start, challenges/notes, source snapshots/current-file opening, report diff, export, discovery/hypothesis filtering, linked investigation and responsive layout. Six renders were checked automatically across light/dark themes and 390/1024/1440 widths; representative mobile and desktop screenshots were visually inspected. This does not establish native Obsidian window integration or installed-plugin behavior.

The retained [actual Gemini report](examples/agentic-research/gemini-live-report.md) and [full live research record](examples/agentic-research/gemini-live-record.json) contain the complete single-family investigation, source snapshots, submissions, invocation prompts and tool activity. Only host-specific path prefixes were substituted in the record; source content and model findings remain unchanged. Credentials were checked absent before committing it. The example sources are also readable beside those files.

Gemini `models/gemini-3-flash-preview`, using the native runtime and real MCP gateway, completed one task with **3 grounded evidence records, 1 claim, 1 hypothesis, 1 discovery and 1 report**. It inferred `output = 3 × input + 1` from six synthetic CSV samples and identified the conflicting note reporting sample C as 18 rather than 19. It proposed checking note authority and retained transcription-error/anomaly alternatives. The hypothesis remained `HYPOTHESIS`, discovery remained `UNVERIFIED`, and the thread stopped with insufficient independent evidence. No cross-family challenges/judgments or Python tests occurred in this run.

The raw claim contains inconsistent wording about “5 of 6” versus “all six”; it is intentionally retained as an example of why independent review matters. The host grounded quotes but did not certify every inference. Several invented tool/reference names were rejected before the model corrected them. A separate two-provider attempt retained Gemini partial evidence and GPT's “no credits remaining” error, then failed rather than fabricating completion. Four-family scheduling and judgment logic are tested automatically; live four-family effectiveness and superiority over a single-model baseline remain unverified.

## Validation results

Final counts and commands are recorded below after verification. Paid provider validation is opt-in and is never part of `npm test`.

- `npm run typecheck`: passed.
- `npm run build`: passed; includes the MCP bundle and SQLite WASM.
- Full suite: `npm test` — **462 passed, 0 failed, 0 skipped**.
- Production-modal Chromium: **66 assertions passed**, six layouts (390/1024/1440, light/dark), no page/console/request errors.
- Independent adversarial review found budget cancellation, final judgment handling, oversized-record retrieval, crash time accounting and symlink isolation weaknesses. Corrections and regression tests were added. The reviewer confirmed those corrections by follow-up inspection and requested no further changes. Review was bounded to material risks; it did not independently rerun the suite or live providers.

Reproduce the optional live example with `node scripts/validate-research-live.mjs /path/to/plugin/data.json /temporary/output-directory`. It uses configured credentials and can incur provider charges. `MARGINALIA_LIVE_SINGLE_FAMILY=1` and `MARGINALIA_LIVE_GEMINI_MODEL=models/gemini-3-flash-preview` reproduce the single-family configuration, subject to provider availability. The normal default attempts configured GPT and Gemini and visibly fails/degrades if unavailable.

## Capability status and remaining risks

| Capability | Status and practical limit |
| --- | --- |
| Native-runtime research + persistent SQLite forum | Implemented; real Gemini execution and automated restart/transaction tests passed |
| Independent sealed multi-family research + all-other-family review | Implemented; deterministic two-/four-family tests passed; live independent validation blocked by GPT credits |
| Hypotheses and qualified discoveries | Implemented; demonstrated in real Gemini run; global novelty is not established |
| Computational testing/provenance | Implemented; analysis regression tests and provenance fixtures passed; model-driven verified Python finding not demonstrated live |
| Bounded stopping + uncertainty + resumption | Implemented and automated; stopping value/materiality remain heuristics dependent on agent declarations |
| Production modal | Implemented and Chromium tested; native Obsidian installation/reload not exercised |
| Binary source readers | Existing readers integrated; actual DOCX extraction tested; no new OCR, images/layout fidelity or every-format live research proof |
| Exact token/cost budgeting | Unimplemented in the existing runtime event contract; invocation/time/character limits explicitly shown |
| Semantic duplicate detection and automatic semantic adjudication | Partial heuristics only; exact deduplication and human inspection are available |
| Better-supported results than a single-model baseline | Not established by this small synthetic example; requires a substantive comparative evaluation |

Selected sources can contain sensitive material and are transmitted to the providers the user selects. The local database/export is not encrypted by this feature. No arbitrary external research/browsing connector is enabled; missing evidence is recorded as a gap and scope expands through a new human-authorized investigation. Source limits are 100 files, 1 MB/file and 20 MB original bytes total. Extractions preserve original bytes and hashes, but plain text/cell extraction can miss images, layout and scanned content. A crashed source capture remains non-runnable rather than using a partial corpus. Simultaneous plugin windows fail clearly on the single-writer lock instead of sharing a background service. Runtime cancellation depends on the existing native runtime/sandbox's process cancellation semantics.

## Exact files

Added:

- `src/research/forum.ts`: schema, migrations, durable ledger, visibility, retention and recovery.
- `src/research/tools.ts`: schemas and host-enforced research domain rules.
- `src/research/gateway.ts`: task-capability loopback gateway.
- `src/research/mcpClient.ts`: bundled stdio MCP transport.
- `src/research/engine.ts`: task contexts, phases, judgments, budgets and stopping.
- `src/research/runtime.ts`: isolated native runtime executor and provenance.
- `src/research/service.ts`: Obsidian source capture and service ownership.
- `src/research/config.ts`: source extensions and family inference.
- `src/research/sources.ts`: existing binary-reader snapshot extraction.
- `src/research/report.ts`: readable report/export synthesis.
- `src/research/researchModal.ts`: production research interface.
- `test/research.test.mjs`: forum/security/reliability/workflow regressions.
- `scripts/check-research-ui.cjs`: real Chromium modal checks.
- `scripts/validate-research-live.mjs`: explicit native live-provider validation.
- `docs/AGENTIC_RESEARCH_ARCHITECTURE.md`, `docs/AGENTIC_RESEARCH.md`: architecture, usage, validation and limits.
- `docs/examples/agentic-research/{gemini-live-record.json,gemini-live-report.md,measurements-a.csv,measurements-b.csv,notes.md}`: actual complete synthetic provider example.

Modified:

- `src/main.ts`: command/service lifecycle.
- `src/agent/types.ts`: optional research runtime policy.
- `src/agent/openCodeBridge.ts`: research-only restrictive permissions and environment.
- `src/agent/openCodeRuntime.ts`: forwards that optional policy.
- `src/agent/analysisRuntime.ts`: research-only canonical private-root protection.
- `test/analysisRuntime.test.mjs`: symlink/private-root regression alongside existing analysis tests.
- `esbuild.config.mjs`, `scripts/package-handoff.mjs`: build/watch/package research MCP asset.
- `styles.css`: scoped theme-responsive research styles.
- `README.md`: installation assets and research entry documentation.
- `.gitignore`: generated research bundles/workspaces.

The preexisting dirty repository was preserved as checkpoint commit `6048251` on `artifact-previews` before creating `agentic-research`. This feature does not reset or rewrite that work. No push, installed-vault deployment or provider funding change was performed.

## Required task and copy review

Primary user task: enter a bounded question, choose authorized sources/models, then inspect findings and their evidence. The question and source chooser are the first visual targets; Start research is the primary action. Advanced budgets/Python sit in a collapsed section. After starting, findings and the record filter are the verification path; evidence links expand in place. Scoped typography/theme colors avoid a second visual system. Mobile controls wrap without horizontal overflow; desktop findings retain readable spacing.

Copy uses Choose sources, Start research, Pause, Resume, Stop, Approve these findings and Export report and record rather than internal orchestration terms. The progress label uses Evidence assessment; detailed machine statuses remain in provenance for audit. Character limits, source transmission, unverified discovery and the distinction between model output and human approval are explicit; there is no invented calibrated confidence score. The term model family is necessary and explained beside configuration.

Accepted UX tension: existing-investigation controls expose several equal-weight actions; on narrow widths these occupy substantial space above findings. They remain task-relevant and wrap correctly, but native desktop pilot feedback is needed before changing their hierarchy. Native Obsidian modal focus/keyboard behavior and actual host theme integration remain untested. No additional layout action was justified by the automated and representative visual evidence.

Verification backend: `/usr/local/bin/node` v22.22.2, npm10.9.7, repository TypeScript/esbuild/sql.js and installed Playwright Chromium. Local edit/data-processing helper: `/usr/local/bin/python3`. No packages were installed for this task. mTLS is not applicable to this Obsidian modal; no cert-dependent access flow changed.
