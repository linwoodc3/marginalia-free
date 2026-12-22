# Dependency profile validation — 2026-10-17

**Completion criterion is not met.** Policy/isolation tooling and a reproducible
Current baseline are implemented. Current security and full-suite validation
are not passing/complete; Mirror has no configured endpoint or approved locks.
No working dependency lock, installed environment or application architecture was
replaced to hide these limitations. No live Obsidian plugin was deployed.

## Files changed

- `scripts/version-policy.mjs`: replaces the 90/14-day rule with conditional
  Current/Mirror candidate selection, calendar cutoff/fixed dates and preserved
  security/functional floors. Default Current versions come from the actual
  working lock. `--write` writes a proposal, never the working manifest/lock.
- `scripts/dependency-profile.mjs` (new): isolated candidate resolution and npm
  preparation using standard npm locks, strict peer checks, family alignment,
  complete-tree and asset coverage checks, immutable-cutoff installation,
  mirror-only transport, integrity verification, offline Mirror npm installs,
  isolated configs/caches and preparation-state guards.
- `scripts/lock-analysis-profile.mjs` (new): converts a real pip resolution
  report into exact hash-checked wheel locks, with per-file publication/source
  checks and advisory records. Mirror requires its own metadata; no PyPI fallback.
- `scripts/build-standalone-python.mjs`: opt-in profile-bound runtime inputs,
  hash-locked wheelhouse installation without indexes, controlled download
  origins, locked cutoff checks and profile stamping. Existing unprofiled build
  remains available; it is not evidence of strict-profile compliance.
- `runtime/python-standalone.json`: replaces the mutable NLTK data branch URL
  with an immutable commit URL, after checking the same existing SHA256.
  Interpreter versions, archive hashes and package constraints are unchanged.
- `dependency-profiles/current/` (new): independently exact app and video-toolkit
  manifests/locks, asset hashes (including Node and Python archives), copied
  Python pin inputs, full macOS x64 wheel hash lock/manifest and audit records.
- `dependency-profiles/mirror/profile.json` (new): explicit blocked state and
  reasons. It deliberately does not fabricate a Mirror lock from Current.
- `test/versionPolicy.test.mjs`: 19 replacement/extended regressions for the new
  policy, source isolation, transitive/native eligibility, hash failures,
  unavailable packages, paired packages, Python closure, partial preparation,
  locked cutoffs, build-asset coverage and preservation of the Current graph.
- `.github/workflows/test.yml`: pins the tested Node release and enforces the
  high/critical npm audit gate. Existing typecheck/build/full tests remain.
- `.github/workflows/version-policy.yml`: proposal-only updates; no automatic
  lock rewrite or misleading claim that proposed upgrades were tested.
- `video-toolkit/render.mjs`: profile-bound rendering refuses an unpinned
  browser or incomplete preparation instead of selecting/downloading another
  browser. Unprofiled rendering remains unchanged.
- `VERSIONS.md`: policy, build instructions, exceptions, source configuration,
  candidate workflow and explicit unverified/blocked states.

Working root `package.json`, `package-lock.json`, video-toolkit manifests/locks,
Python requirements/constraints and legacy Windows lock/hash files are unchanged.
Unrelated concurrent source edits were preserved.

## Executed checks

Backend: `/usr/local/bin/node` **22.22.2**, npm **10.9.7**, existing host Python
3.12/pip for wheel resolution, and freshly built standalone Python **3.12.15**.
Official Node metadata confirms npm 10.9.7 is included in the pinned Node archives.

| Check | Actual result |
| --- | --- |
| `node --test test/versionPolicy.test.mjs` | **19 passed** against final policy source. |
| Current app and toolkit clean `npm ci` | Both passed in an isolated workspace, lifecycle scripts disabled. |
| Clean `npm ci --offline --ignore-scripts --strict-peer-deps --audit=false --fund=false` | Both passed again from the isolated cache; no working install overwritten. |
| `npm run typecheck` | Passed in isolated Current workspace; initial working-checkout baseline also passed. |
| `npm run build` | Passed in isolated Current workspace; existing size notices only. |
| Full `npm test`, first isolated run | **747 tests: 685 passed, 16 failed, 46 skipped.** Failures included prohibited Unix/loopback sockets, system Python without openpyxl, and persistent-runtime fixture failures. Tests were not weakened. |
| Full suite rerun with loopback permission and fresh Python | Exited nonzero without a complete final summary, after output through case 394. One observed failure assumed the checkout/package.json was under the denied home directory; the isolated workspace was under `/private/tmp`. No complete passing suite is claimed. |
| That filesystem-denial test in the normal home-directory checkout | Passed, with unchanged application sandbox rules and test assertions. This does not replace a full Current-suite pass. |
| Python resolution and hash lock | pip resolved the complete 48-wheel macOS x64 closure; release-file hashes/publication data checked against PyPI. |
| New standalone Current Python build | Clean install from the hash-checked local wheelhouse; **29 imports, chart rendering, dictionary/syllable checks, runtime path isolation passed**. Working Python untouched. |
| App `npm audit --audit-level=high` | **Failed:** 2 high, 6 moderate findings. |
| Toolkit audit | Passed: zero reported vulnerabilities. |
| Python per-version PyPI advisory check | **Failed:** six cryptography advisory records and one NLTK record. These include aliases and are not asserted to be seven distinct CVEs. |
| Current profile gate | Correctly exits 1 on recorded security blockers. |
| Mirror profile gate | Correctly exits 1 because the mirror is not configured; no public fallback. |
| Profile renderer with no pinned browser | Correctly refuses rendering before automatic browser download/selection. This is a controlled blocker, not a successful MP4 smoke test. |
| Obsidian smoke | **Not run:** existing CDP endpoint at 127.0.0.1:9333 was not reachable. No installed app was modified. |
| Mirror-only installation/availability, other OS runtimes, actual CI runners | **Not verified:** endpoints/environments unavailable here. |
| Syntax, workflow YAML and scoped whitespace | Passed. |

Detailed local logs are retained under `tmp-artifacts/dependency-policy-validation/`
(ignored build/test artifacts). Audits needed to understand the blockers are
committed-profile inputs under `dependency-profiles/current/`.

## Security and compatibility blockers

1. `node-forge@1.4.0` has high-severity GHSA-86w9-cpqp-85rv and is used by
   sandbox-runtime 0.0.77. Registry latest node-forge remains 1.4.0; latest
   sandbox-runtime 0.0.80 still depends on it. No untested sandbox removal or
   downgrade was made. A reviewed secure compatible replacement is required.
2. Python cryptography 48.0.1 has advisory fixes listed in 49/50. NLTK 3.10.3
   has GHSA-8mgp-746c-j5xp with no fixed version listed. No waiver was added.
   Secure candidate versions and their full locks still need validation before
   promotion. Existing moderate npm findings remain visible too.
3. Protected marked 18.0.14 and pdfjs-dist 6.3.289 fixes postdate the default
   2026-04-17 Mirror cutoff. The policy reports this conflict rather than silently
   installing the known-bad versions. Older alternatives need new security and
   functional evidence; none was declared verified.
4. The future mirror is absent. Its compatible npm locks, independently resolved
   Python constraints/wheel closures and release/advisory metadata must still be
   produced and tested there. The tools reject too-new Python artifacts; they
   do not invent an automatically proven older Python compatibility set.
5. Historical cutoff provenance for vendored build assets and a hash-pinned
   profile browser are missing. Strict Python locks for other platforms remain
   to be generated/verified; the legacy Windows files are not substituted.
6. Full-suite and installed-Obsidian validation remain incomplete as stated above.

**Current:** clean install, build, typecheck and fresh Python construction/imports
verified on macOS x64; **not security-approved or fully test-verified**.

**Mirror:** controls have targeted local regression coverage; **no real mirror
resolution, availability, install or build has been verified**. Both profiles
must pass their respective sources/security/tests before the completion criterion
can be claimed.
