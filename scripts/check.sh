#!/usr/bin/env bash
# One command that says pass or fail for the whole app.
# Used locally and by CI:  bash scripts/check.sh
set -euo pipefail
cd "$(dirname "$0")/.."

# The page's build runs first, by itself: it empties ui/dist and writes it again, and a Python test reads ui/dist.
echo "== UI: build"
(
  cd ui
  if [ ! -d node_modules ] || [ "${CI:-}" = "true" ]; then
    npm ci --no-audit --no-fund
  fi
  npm run build
)

# Then the page's types and tests run at the same time as the Python tests. The Python tests, the long side, write to
# the terminal as they go, so that a run that hangs shows where it is; the page's checks write to a file of their own
# that is printed once both are done, so the lines of the two never mix.
ui_log="$(mktemp)"
trap 'rm -f "$ui_log"' EXIT
(
  cd ui
  npm run typecheck
  npm test
) >"$ui_log" 2>&1 &
ui_pid=$!

echo "== tests"
tests_status=0
python3 scripts/run_tests.py || tests_status=$?

ui_status=0
wait "$ui_pid" || ui_status=$?
echo "== UI: types, tests"
cat "$ui_log"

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
