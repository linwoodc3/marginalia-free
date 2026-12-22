# Marginalia Run Persistence Adapter

**Implemented.** Portable capability ID: `run-persistence`. Current implementation: `src/agent/runDatabase.ts` (sql.js — SQLite compiled to WebAssembly; neither `better-sqlite3` nor the Node built-in `node:sqlite` work in Obsidian's Electron renderer process — this was verified live, not assumed, and is the reason this specific dependency exists). Used by `summarize-corpus` and `investigate`'s Marginalia realizations.

## What it gives the host
- **Resume**: a deterministic run id (same skill + same target = same run) means an interrupted run — crash, closed app, provider quota/rate-limit error — picks up at the next un-done unit of work on its next identical invocation, never silently repeating already-completed, already-paid-for model calls.
- **Quota handling**: a task outcome matching a provider rate-limit/quota error pattern stops the run from starting further new tasks immediately (already-running tasks finish), rather than letting every remaining task fail identically against an exhausted quota.
- **Cross-run ranking**: every citation check across every run of every skill accumulates in one table — "which source is cited across the most distinct drafts/questions" is answerable across the whole corpus of past work, not just one run's own memory. Ranked by DISTINCT draft count, not raw citation rows, so one draft citing the same source five times doesn't outrank a source cited once each across three drafts.

## Current limitations
Do **not** claim features not present in the current implementation:
- resumability checkpoints at the unit-of-work level the calling skill defines (one round, one file) — not mid-unit;
- no automatic retry/backoff on a quota error, only a clean stop-and-report;
- the database lives per-vault (Marginalia) — it is not shared across separate hosts/sessions unless both point at the same file.

## Non-Marginalia hosts
A host with Python reachable (`python3`, or on Windows `python`/`py`) can use the bundled
stdlib-only `scripts/analyst_db.py` (same directory as this file) —
same schema, same resume/quota/ranking semantics, zero install. Tested (`scripts/test_analyst_db.py`,
same directory, run via `python3 -m unittest test_analyst_db`). A host with neither SQLite
option reachable falls back to a flat JSON ledger (one file per run, rewritten after each
unit of work) — resume still works, cross-run ranking does not without reading every ledger
file.
