#!/usr/bin/env bash
# The demo-build browser suites: they run against the standalone build (no backend), so scripts/gate.sh's dev server cannot run them.
#   standalone walkthrough reference databasis delivery c07 credibl pilot network theme requirement story bestchoice filters      (set GATE_DEMO_SUITES to run fewer)
# Usage: scripts/gate-demo.sh        Prints one line per suite, "PASS|FAIL <suite> <detail>"; exit code 0 only if every suite passed.
# It starts the preview server on port 5190 only if nothing is listening there, and stops only the one it started.
# GATE_DEMO_LOG=<file> appends each suite's full output there (lane B log of scripts/gate.sh); GATE_DEMO_TIMES=1 adds " (time N s)" to each line.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
unset DEMO_USER_PASSWORD AUTH_MODE TEST_ENDPOINTS 2>/dev/null || true
# shellcheck source=scripts/gate-lock.sh
. "$ROOT/scripts/gate-lock.sh"
gate_lock_acquire "demo"
SUITES="${GATE_DEMO_SUITES:-standalone walkthrough reference databasis delivery c07 credibl pilot network theme requirement story bestchoice filters many-demo}"
PORT=5190; FAILED=0; STARTED=""
tmo() { perl -e 'alarm shift; exec @ARGV' "$@"; }  # macOS has no timeout command

"$ROOT/scripts/sync-credibl-samples.sh" >/dev/null || { echo "FAIL samples the Credibl sample files could not be copied (see scripts/sync-credibl-samples.sh)"; exit 1; }
if ! (cd frontend && npm run -s build:demo >/tmp/gate-demo-build.log 2>&1); then echo "FAIL build:demo $(grep -m1 -E 'error' /tmp/gate-demo-build.log | cut -c1-120)"; exit 1; fi

# stop only the preview server this script started (the process and anything it spawned), also when the script is stopped
stop_preview() { if [ -n "$STARTED" ] && [ -f /tmp/gate-demo-preview.pid ]; then pkill -P "$(cat /tmp/gate-demo-preview.pid)" 2>/dev/null; kill "$(cat /tmp/gate-demo-preview.pid)" 2>/dev/null; rm -f /tmp/gate-demo-preview.pid; STARTED=""; fi; }
trap 'stop_preview' EXIT INT TERM
if ! lsof -i :$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  (cd frontend && nohup npx vite preview --host 127.0.0.1 --port $PORT --outDir dist-demo >/dev/null 2>&1 & echo $! >/tmp/gate-demo-preview.pid); STARTED=1
  for i in $(seq 1 20); do curl -sf http://127.0.0.1:$PORT/ >/dev/null 2>&1 && break; sleep 1; done
fi

for s in $SUITES; do
  [ -f "e2e/$s.mjs" ] || { echo "FAIL $s no such suite"; FAILED=1; continue; }
  t0=$(date +%s)
  out="$(cd e2e && APP_URL=http://127.0.0.1:$PORT tmo 600 node "$s.mjs" 2>&1)"
  [ -n "${GATE_DEMO_LOG:-}" ] && { echo "=== demo e2e $s ==="; echo "$out"; } >>"$GATE_DEMO_LOG"
  tm=""; [ -n "${GATE_DEMO_TIMES:-}" ] && tm=" (time $(( $(date +%s) - t0 )) s)"
  line="$(echo "$out" | grep -E 'checks passed' | tail -1)"
  if [ -n "$line" ] && ! echo "$out" | grep -q '^FAIL'; then echo "PASS $s $line$tm"; else echo "FAIL $s $(echo "$out" | grep -E '^FAIL|Error' | head -1 | cut -c1-100)$tm"; FAILED=1; fi
done

exit $FAILED
