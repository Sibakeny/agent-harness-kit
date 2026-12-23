#!/usr/bin/env bash
# One command that says pass or fail for the whole app.
# Used locally and by CI:  bash scripts/check.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== UI: types, tests, build"
(
  cd ui
  if [ ! -d node_modules ] || [ "${CI:-}" = "true" ]; then
    npm ci --no-audit --no-fund
  fi
  npm run typecheck
  npm test
  npm run build
)

echo "== tests"
python3 -m unittest discover -s tests -p 'test_*.py' -v

if [ "${CI:-}" = "true" ]; then
  echo "== committed UI bundle is fresh"
  if [ -n "$(git status --porcelain -- ui/dist)" ]; then
    echo "ui/dist is stale or not committed: run 'npm run build' in ui/ and commit ui/dist" >&2
    git status --porcelain -- ui/dist >&2
    exit 1
  fi
fi

if command -v kirocrew >/dev/null 2>&1; then
  echo "== agent specs"
  kirocrew agent validate kit/agents
  kirocrew agent validate agents
  kirocrew agent validate dev-agents
fi

echo "== all checks passed"
