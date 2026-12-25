#!/bin/sh
# Every check, side by side. Each test group uses its own database.
cd "$(dirname "$0")" || exit 1
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
start() { name=$1; shift; ("$@" >"$out/$name" 2>&1 || echo "$name" >>"$out/failed") & }
start lint uv run --no-sync ruff check .
start format uv run --no-sync ruff format --check .
start types uv run --no-sync mypy
start tests-records uv run --no-sync pytest tests/test_rules.py tests/test_records.py
start tests-access uv run --no-sync pytest tests/test_access.py
start tests-review uv run --no-sync pytest tests/test_review.py
start tests-delivery uv run --no-sync pytest tests/test_delivery.py
start tests-importing uv run --no-sync pytest tests/test_importing.py
start tests-service uv run --no-sync pytest tests/test_service.py
wait
for log in "$out"/*; do
  [ "$log" = "$out/failed" ] || { echo "== $(basename "$log")"; tail -"${LINES_SHOWN:-25}" "$log"; }
done
if [ -f "$out/failed" ]; then echo "FAILED: $(tr '\n' ' ' <"$out/failed")"; exit 1; fi
echo "All checks passed"
