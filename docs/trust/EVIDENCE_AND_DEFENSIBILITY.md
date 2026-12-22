# Claim basis: evidence, inference, model knowledge and assumptions

Implemented October 25, 2026. This document covers the four-category claim-basis change, not the separate security and organizational-policy mandate.

## Contract

| Basis | Meaning | Required distinction |
|---|---|---|
| `evidence` | Material actually inspected in a source or tool result | Name the source/passage. Existence and quote fidelity do not establish source truth or claim support. |
| `inference` | A conclusion drawn from named evidence | Link evidence IDs; expose the material connection, assumptions and alternatives where relevant. A citation does not turn an inference into an observation. |
| `model_knowledge` | Parametric background recalled from model training | Not retrieved or independently checked in this task. It must not supply fabricated source references or certify its own support. |
| `assumption` | A provisional premise used to proceed | State the premise, why it is needed, and how changing it could affect the conclusion. Do not infer user acceptance. |

Legacy `general_knowledge` is retained as an alias for model knowledge. Conversation memory and user assertions are not silently promoted to independently verified evidence. Missing labels in historical or uncited answers remain unrecorded; they are not guessed to be model knowledge.

Basis is independent of claim support. `support_status` accepts `directly_supported`, `supported_by_inference`, `contested`, `unsupported` or `unverified`. It is explicitly displayed as an **agent assessment**. Source checks never set it to supported merely because a file exists or a quote matches. A separate human review or approval is not implied by either field.

The internal legacy source-check status `verified` means only that a local file exists and the quoted text matches. `web_seen` means that a tool opened or returned the address; its content is not machine-checked against the live page. `inference_ok` means the referenced evidence passed the listed source checks; it does not certify inferential validity. `ok` means that the basis record passes its applicable checks, not that the claim is true. These boundaries are shown in the tool result and Show basis.

## Existing mechanisms extended

- `src/agent/sourceCheck.ts`: shared record parser, four bases, separate support assessment, assumption requirements, check timestamps, duplicate-ID rejection, and conversation-wide guidance. No source-access permissions changed.
- `src/agent/analysisMcpServer.ts`: tool schema and report provenance use the same records. Successful source checks no longer announce that all claims “check out.”
- `src/docTools/docTools.ts`: native document provenance preserves basis, reasoning summary, assumptions, sensitivity and the agent's support assessment.
- `src/agent/viz/artifacts.ts`: assumptions are explicit; mixed evidence/inference keeps its inference label; model knowledge, memory and assumptions cannot self-verify. Evidence-ledger wording identifies agent assessments.
- `src/ui/sourceBasis.ts`, `src/view.ts`, `src/types.ts`: a collapsed **Show basis** disclosure receives completed source-check tool results. Records are attached to that assistant bubble and saved with its activity in the existing SQLite transcript. They replay after reopening; stopped replies preserve available records too. The record includes the original checked claim, not a generated explanation of private model reasoning.
- `src/research/tools.ts`, `src/research/researchModal.ts`: research claims retain basis separately from epistemic status and support. Explicit model knowledge and assumptions must remain UNVERIFIED. Old observation/inference inputs retain those categories; unclassified old records are not guessed. Existing research exports already include claim metadata.

Example source-check input:

```json
{"items":[
  {"id":"e1","basis":"evidence","claim":"The register contains a critical item","source":"register.csv","quote":"C-013,Washington Post,Critical"},
  {"id":"i1","basis":"inference","claim":"This item may need attention first","from":["e1"],"rationale":"Its recorded priority is critical","assumptions":["The register is complete"],"support_status":"supported_by_inference"},
  {"id":"m1","basis":"model_knowledge","claim":"Priority often guides sequencing","support_status":"unverified"},
  {"id":"a1","basis":"assumption","claim":"The register is complete","rationale":"No other register was supplied","sensitivity":"Missing items could change the order"}
]}
```

Artifact ClaimBasis uses `basis_classes` and `source_refs` as before, with added `assumption`, `support_status`, `rationale`, `assumptions`, `assumption_rationale` and `assumption_sensitivity`. Existing names and document inputs remain compatible.

## Verification and limits

Tests cover four-category records, missing evidence, invalid verification claims, duplicate IDs, linked evidence, backward compatibility, native document provenance, research constraints, SQLite reopening, and source-tool integration. Browser checks exercise collapsed/expanded Show basis, four headings, source callbacks, escaped untrusted text, replacement without duplication, and narrow/wide layouts in both themes.

Source labels and reasons are agent declarations checked against the structural rules and available source checks. The implementation does not automatically extract every consequential claim from arbitrary prose, independently judge every support assessment, authenticate a source's authority or currency, or guarantee that an agent calls the source tool. The disclosure explicitly says coverage may be incomplete. Prompt guidance requires recording material factual conclusions while keeping routine drafting lightweight. No live-provider compliance rate or universal verification guarantee is claimed.

Opening Show basis performs no source retrieval. Opening a source uses the existing source-opening paths. Records and source excerpts are local conversation content subject to existing history retention and export behavior; this change adds no remote service, telemetry, or independent storage system. A saved check is historical, not an assertion that the current source is unchanged.

Dedicated security controls, OS enforcement, organizational transmission policy, comprehensive evidence benchmarks and human usability studies are outside this scoped change.


### Executed checks

- TypeScript: `npm run typecheck` passed.
- Source checking and native Word provenance: `test/sourceCheck.test.mjs`, 9 passed.
- Artifact basis labels and constraints: `test/artifacts.test.mjs`, 19 passed.
- SQLite history, including basis records across reopening: `test/sessionStore.test.mjs`, 7 passed.
- Source-tool and report integration: `test/analysisMcp.test.mjs`, 19 passed.
- Research records and existing research behavior: `test/research.test.mjs`, 48 passed with required localhost access.
- Parser and Chromium Show basis checks: `test/sourceBasis.test.mjs`, 2 passed with the existing cached Playwright module; 390/1280px in light/dark themes, no page or request failures.
- Source-only whitespace check passed. Generated bundles contain third-party whitespace and are excluded from that source check.

A restricted research test run initially failed to bind its localhost gateway; the host-authorized rerun passed. Adding guidance to the fixed research prompt initially exceeded the 4,000-character regression fixture; placing the basis details in the existing claim tool description preserved the context budget and the 48 research tests passed. One new parser test initially compared JSON-decoded records against objects with explicit undefined fields; correcting the fixture comparison passed without weakening the parser behavior.

No live-provider answer-quality/compliance evaluation or real Obsidian interaction was performed for this change. Browser checks use the repository's adapted Obsidian host. Native Word XML provenance is checked; visual Office rendering is not established by that check.
