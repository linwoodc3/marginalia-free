# Dependency profiles

The old 90-day/14-day selection heuristic is replaced by **Current** and
**Mirror**. Release age is an availability constraint, not evidence of security.
A resolved/installed profile is not approved until its audits and functional
checks pass. The working root manifests, locks and node_modules are not swapped
or automatically upgraded by these tools.

## Policy

- **Current:** prefer the newest stable compatible candidate, retaining the
  actual locked working version until an upgrade is justified and validated.
  `--upgrade` produces candidates; it does not promote them. Direct dependency
  pins and overrides in the profile manifest are exact; npm locks the full tree.
- **Mirror:** choose the newest compatible stable version published on or before
  the cutoff and actually present at the configured mirror. The default cutoff
  is six **calendar months** before evaluation, clamped at month end, inclusive
  through the end of that UTC date. On 2026-10-17 it is **2026-04-17**. Use
  `--date=YYYY-MM-DD --cutoff=YYYY-MM-DD` to reproduce an evaluation. A persisted
  Mirror lock records its cutoff; a different cutoff requires a new resolution.
- Compatibility defaults to the working major release line. This is only a
  candidate filter: npm resolves peers/engines and the existing tests establish
  actual functional compatibility. React/React DOM and all Remotion packages
  must agree within and across the app and video toolkit. Major/alternative API
  changes require explicit review and tests, not an automatic global downgrade.
- Every transitive/optional package, including esbuild/canvas/Remotion platform
  binaries, needs an exact locked version, strong integrity, and, for Mirror,
  eligible publication dates and matching mirror artifact metadata. Vendored
  tarballs, fonts, build assets, interpreters and wheels need hashes and cutoff
  provenance too; an unknown date blocks Mirror.
- Explicitly unavailable or insecure packages are blockers. Overrides need a
  reason and cannot bypass publication, source or integrity checks. The preserved
  `marked` and `pdfjs-dist` protections below are not relaxed to satisfy a date.

## Files and isolation

`dependency-profiles/current/` contains its own npm-supported `package.json` and
`package-lock.json` for the app and `video-toolkit/`, plus `runtime/` Python
inputs and `assets.lock.json`. Its package graph is the working root graph,
with direct manifest ranges replaced by the already resolved exact versions.
The root development workflow (`npm ci`, typecheck, build, tests) remains intact.
The checked-in Mirror directory contains an explicit blocked record, **not a
copy of Current's locks masquerading as a mirror resolution**. Its real locks
cannot be produced or approved without the future mirror and compatible inputs.

The Python equivalent is a full pip-resolved `requirements-<platform>.lock.txt`
with a SHA256 on every exact pin, plus `wheels-<platform>.json` identifying wheel
URLs, publication dates and hashes. The builder downloads/validates those wheels
then installs with `--no-index --find-links ... --require-hashes`. Dependencies
not in the closure fail rather than resolving silently. The strict Current
Python profile is presently locked and exercised for **darwin-x64**. Existing
Windows lock/hash inputs are retained separately; other strict platform locks
must be generated and verified on their targets. Missing profile/platform inputs
are errors, never a fallback to the old Windows lock or another profile.

`runtime/python-standalone.json` retains Python **3.12.15 / 20261013** and its
six interpreter archive hashes. NLTK's dictionary now uses an immutable GitHub
commit with the **same verified SHA256**. The asset lock also records the tested
Node **22.22.2** archive hashes. npm **10.9.7** was used in local validation.
Building on another Node version is rejected by profile preparation.
The normal, unprofiled Python build remains available for the existing workflow;
strict profile validation must explicitly use `--profile current` or `mirror`.

Mirror sources must be explicitly configured with HTTPS endpoints:

```shell
export MARGINALIA_NPM_MIRROR=https://mirror.example/npm/
export MARGINALIA_PYTHON_MIRROR=https://mirror.example/python/simple/
export MARGINALIA_ASSET_MIRROR=https://mirror.example/assets/
```

These are examples, not configured/verified servers. Trust a company CA through
`NODE_EXTRA_CA_CERTS`; never disable TLS validation. Do not put credentials in
URLs or committed files. Missing mirror settings fail before registry access.
Prepared workspaces use isolated npm configs/caches, so user/scope configuration
cannot add another registry. Mirror tarballs are fetched only through validated
mirror URLs/redirects and checked against locked integrity; `npm ci --offline
--ignore-scripts` then installs from local tarballs. Lifecycle download scripts
are not run. No public-registry fallback is attempted. Python installs only its
prefetched mirror wheelhouse; extra pip indexes/configuration cannot participate.

Profile-bound MP4 rendering additionally requires a locally present browser
executable listed in the asset lock with its hash. Automatic browser-cache and
public-download selection is disabled in that path. No browser has yet been
pinned/verified for these profiles, so profile MP4 rendering remains blocked;
the normal unprofiled renderer is unchanged. Runtime assets in a future Mirror
inventory must use that mirror and have cutoff provenance.

## Commands

Read-only direct/dev dependency proposals (no registry queries on module import):

```shell
node scripts/version-policy.mjs --profile=current --dry-run
node scripts/version-policy.mjs --profile=mirror --date=2026-10-17 --cutoff=2026-04-17 --dry-run
# --write writes only dependency-profiles/<profile>/proposals.json.
```

Prepare an isolated Current install; the existing source lock/install is untouched:

```shell
node scripts/dependency-profile.mjs prepare --profile=current --out=/tmp/marginalia-current
cd /tmp/marginalia-current
npm run typecheck
npm run build
npm test
npm audit --audit-level=high
(cd video-toolkit && npm audit --audit-level=high)
node scripts/build-standalone-python.mjs --profile current --out /tmp/marginalia-python-current
```

`check --profile=current` reports the recorded security blockers and exits nonzero;
it is not a waiver just because installation/build succeeds. Audits must be
rerun against both npm trees, Python release/advisory data and runtime assets
before approval; an offline or unavailable audit remains unverified.

Generate a **new candidate** rather than overwriting any active lock:

```shell
node scripts/dependency-profile.mjs resolve --profile=current --upgrade=true --out=/tmp/current-candidate
# Mirror needs its independently reviewed runtime/wheel inputs and asset inventory:
node scripts/dependency-profile.mjs resolve --profile=mirror --date=2026-10-17 --cutoff=2026-04-17 \
  --assets=/path/to/mirror-assets.lock.json --runtime=/path/to/mirror-runtime-inputs \
  --out=/tmp/mirror-candidate
```

npm performs peer-aware resolution (`--before` for Mirror), followed by explicit
complete-tree publication/source/hash checks. npm's `--before` alone is not the
proof. Candidates are not promoted automatically. Review/audit them, prepare a
fresh install, and pass typecheck/build/tests/runtime checks before installing
that candidate under its matching profile directory. Do not point Mirror at
Current just to get a build. Current `marked`/PDF safety floors may block the
six-month cutoff; older alternatives need new evidence and regression coverage.

For Python, use a suitable host pip to resolve wheels for the chosen interpreter
and target with `--dry-run --ignore-installed --only-binary=:all: --target ...
--report ...`, the chosen requirements and exact constraints. Then:

```shell
node scripts/lock-analysis-profile.mjs --profile=current --platform=darwin-x64 \
  --report=/tmp/pip-report.json --out=/tmp/python-lock-candidate
```

Mirror conversion additionally requires `--metadata=/path/to/mirror-release-data.json`,
keyed by `Name==version`, with the selected wheel's URL/hash/upload time and known
advisories. Missing metadata or any reported advisory blocks approval; there is
no PyPI fallback. Copy only a verified candidate's files into its matching
profile runtime directory. The script never changes a working lock silently.

## Preserved exceptions and current blockers (2026-10-17)

- **marked 18.0.14:** preserved security fix for
  [GHSA-6v9c-7cg6-27q7](https://github.com/advisories/GHSA-6v9c-7cg6-27q7).
  Publication 2026-09-22 is later than the default Mirror cutoff.
- **pdfjs-dist 6.3.289:** preserved verified text-extraction fix; 6.2.108
  reproduced `DOMMatrix is not defined`. Publication 2026-08-29 is also too late.
  The existing real PDF tests are retained. Optional native canvas packages are
  kept in the locks; globally omitting optionals would break esbuild binaries.
- **SheetJS 0.20.3:** existing `vendor/npm/xlsx-0.20.3.tgz`, not a mutable
  `xlsx-latest` URL or the stale npm package. Both npm integrity and the local
  asset SHA256 are checked. Historical mirror availability is not established.
- **node-forge 1.4.0:** current npm audit reports high-severity
  [GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv), propagated
  through sandbox-runtime 0.0.77. Registry latest node-forge is still 1.4.0;
  latest sandbox-runtime 0.0.80 still depends on it. No removal/downgrade or
  unverified substitute was made. This **blocks security approval**.
- **Python:** per-version PyPI metadata reports six advisory records against
  cryptography 48.0.1 (fixes listed in 49/50) and one against nltk 3.10.3
  ([GHSA-8mgp-746c-j5xp](https://osv.dev/vulnerability/GHSA-8mgp-746c-j5xp), no fix
  listed). These are **not waived**. See the persisted runtime audit JSON.
- Existing moderate npm findings (esbuild dev server, moment/Obsidian and
  sprintf-js/argparse/mammoth) remain visible. No audit suppression or test
  weakening was added; the high/critical CI gate remains mandatory.

Current is a reproducible **working baseline under validation, not a secure
approved profile**. Mirror remains **unresolved/unverified** until the future
mirror, secure compatible resolutions, platform wheel locks, runtime/browser
assets and all required checks are available. Do not label either profile
fully verified while those blockers remain.

## Mechanism references

[npm ci](https://docs.npmjs.com/cli/v10/commands/npm-ci/) provides frozen installs
and rejects manifest/lock mismatch. [npm before](https://docs.npmjs.com/cli/v10/using-npm/config/#before)
is a resolver input, supplemented here by complete-tree checks.
[pip hash-checking mode](https://pip.pypa.io/en/stable/topics/secure-installs/)
requires every dependency to be pinned and hashed. These mechanisms do not
replace security audits or application tests.
