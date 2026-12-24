#!/usr/bin/env bash
# One command that says pass or fail for the whole app.
# Used locally and by CI:  bash scripts/check.sh
set -euo pipefail
cd "$(dirname "$0")/.."

# The UI checks and the Python tests run at the same time. Each writes to a file of its own, and the two are printed
# one after the other, so their lines never mix.
ui_log="$(mktemp)"
tests_log="$(mktemp)"
trap 'rm -f "$ui_log" "$tests_log"' EXIT

(
  cd ui
  if [ ! -d node_modules ] || [ "${CI:-}" = "true" ]; then
    npm ci --no-audit --no-fund
  fi
  npm run typecheck
  npm test
  npm run build
) >"$ui_log" 2>&1 &
ui_pid=$!

python3 scripts/run_tests.py >"$tests_log" 2>&1 &
tests_pid=$!

ui_status=0
wait "$ui_pid" || ui_status=$?
echo "== UI: types, tests, build"
cat "$ui_log"

tests_status=0
wait "$tests_pid" || tests_status=$?
echo "== tests"
cat "$tests_log"

if [ "$ui_status" -ne 0 ] || [ "$tests_status" -ne 0 ]; then
  echo "failed: UI checks exit $ui_status, Python tests exit $tests_status" >&2
  exit 1
fi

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
