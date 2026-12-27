#!/usr/bin/env bash
# Runs the same steps as .github/workflows/test.yml on a clean copy of the committed code,
# for when GitHub Actions is unavailable. Uncommitted changes are NOT tested: commit first.
#
#   scripts/local-ci.sh linux     the Ubuntu job, inside Docker (node 22)
#   scripts/local-ci.sh mac       the macOS job, on this computer
#   scripts/local-ci.sh all       both, one after the other
#
# Windows: in the Windows VM, from a clean clone of the branch, run the same steps by hand:
#   npm ci; node scripts/audit-check.mjs; npm run typecheck; npm run lint; npm run build; npm test
# Set MARGINALIA_EDITION to match the repo variable (dev repo: personal; Free repo: free).
set -euo pipefail
cd "$(dirname "$0")/.."
which="${1:-all}"
edition="${MARGINALIA_EDITION:-personal}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git archive HEAD | tar -x -C "$work"
echo "Testing commit $(git rev-parse --short HEAD) as the $edition edition."
steps='npm ci && node scripts/audit-check.mjs && npm run typecheck && npm run lint && npm run build && npm test'
case "$which" in linux|mac|all) ;; *) echo "Use linux, mac or all." >&2; exit 2;; esac
if [ "$which" = linux ] || [ "$which" = all ]; then
  echo "== Linux (Docker)"
  docker run --rm -e MARGINALIA_EDITION="$edition" -v "$work":/src -w /work node:22 bash -c "cp -r /src/. /work/ && $steps"
fi
if [ "$which" = mac ] || [ "$which" = all ]; then
  echo "== macOS (this computer)"
  (cd "$work" && MARGINALIA_EDITION="$edition" bash -c "$steps")
fi
echo "Local CI passed."
