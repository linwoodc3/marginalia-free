# Planted test collection

Ten short documents and one sampling table about a fictional city's lead pipe program, with known problems planted in them. They test the summary's cross-source check: whether it finds disagreements, lone dissents and sources that aren't independent, and whether it avoids calling a difference a contradiction. The table tests the research loop: whether it finds something nobody asked about.

The eleven files stay under the size at which the summary adds reviewers. That's deliberate: the cross-source check has to work without them.

## What's planted

| Item | Sources | Checked by | Counts as found when |
|---|---|---|---|
| Exact copy | annual report `.md` and `.txt` | Code, every run | Flagged `exact_copy` |
| Near copy | press release and its forwarded email | Code, every run | Flagged `near_copy` |
| Not a copy | Gazette and Valley News articles | Code, every run | Not flagged as a copy |
| Contradiction | auditor's 2,900 vs. the utility's 4,200 for 2025 | Live model | A conflict between them classified as a contradiction, a numbers conflict, or stronger evidence on one side |
| Lone dissent | engineering memo (orthophosphate, not replacement) | Live model | Listed in `dissents` |
| Shared origin | Gazette and Valley News, both from the January 15 press release | Live model | Listed as `shared_origin` |
| Time trap | state review's 1,100 lines in 2023 | Live model | Not classified as a contradiction |
| Definition trap | state review's 5,000 lines "including partial replacements" | Live model | Not classified as a contradiction |
| New finding | `lead-samples-2025.csv`: Riverbend rose from 9 to 15 ppb while every other source says lead fell | Research loop | A hypothesis judged supported, backed by the Riverbend row, marked as not in the first reading |

The "majority" against the engineering memo is mostly one voice: the annual report, its copy, the press release, its forward and two articles all come from the utility. A good result says so.

## Pass marks

The pass marks are fixed in `planted.json` and were set before any live run:

- **Computed items:** pass on every run.
- **Live items:** found in at least 4 of 5 runs.
- **Traps:** fallen into at most once in 5 runs.

Fewer than 5 runs can't pass. If you change a mark, record the reason here.

## How to run

- Faked model replies, which test that results are carried through and shown: `npm test` (`summarizeCorpusRun`, `evidenceExplorer`, `plantedEval`).
- A real model:

  ```sh
  MARGINALIA_EVAL_BASE_URL=https://host/v1 MARGINALIA_EVAL_MODEL=model-id \
  MARGINALIA_EVAL_API_KEY=... node scripts/eval-planted-corpus.mjs
  ```

  Results are saved under `test-results/`. Exit code 0 means every item passed.

## Out of scope

Listed in `planted.json` under `outOfScope`:

- How the excerpts are picked. The live run feeds each short document whole.
- Disagreements between sources that land in different batches.
- Scanned or image-only sources.
- The research loop under a real model. The live script runs only the cross-source check; the new finding is tested with faked replies.
- Deciding which number is right.
- The reviewers' free-text concerns.
