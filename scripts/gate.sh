#!/usr/bin/env bash
# One command that runs every check on whatever is in the working tree and writes a report to docs/gate-reports/.
# Usage: scripts/gate.sh [label]        (exit code 0 only if every check passed)
# It never prints or stores the demo password. It leaves the API in Keycloak mode with the test endpoints off.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
LABEL="${1:-manual}"; TS="$(date +%Y%m%d-%H%M%S)"
OUT="$ROOT/docs/gate-reports"; mkdir -p "$OUT"; REPORT="$OUT/$TS-$LABEL.md"; LOG="$OUT/$TS-$LABEL.log"
SUITES="${GATE_SUITES:-menu p1 p2 p3 p4 gaps gap-closers tables journey comparison sanctions why bestchoice filters store-loading signin server many}"
tmo() { perl -e 'alarm shift; exec @ARGV' "$@"; }  # macOS has no timeout command
FAILED=0; ROWS=""; STARTED_VITE=""
row() { ROWS="$ROWS| $1 | $2 | $3 |\n"; [ "$2" = "PASS" ] || FAILED=1; }
run() { # name, command...
  local name="$1"; shift; local t0=$(date +%s)
  if "$@" >>"$LOG" 2>&1; then row "$name" PASS "$(( $(date +%s) - t0 )) s"; else row "$name" FAIL "$(( $(date +%s) - t0 )) s"; fi
}
suite() { # e2e suite: pass only if it prints "N/N checks passed" with no FAIL
  local s="$1" t0=$(date +%s) out
  out="$(cd e2e && APP_URL=http://127.0.0.1:5180 tmo 900 node "$s.mjs" 2>&1)"; echo "=== e2e $s ===" >>"$LOG"; echo "$out" >>"$LOG"
  local line; line="$(echo "$out" | grep -E 'checks passed' | tail -1)"
  if [ -n "$line" ] && ! echo "$out" | grep -q '^FAIL'; then row "e2e $s" PASS "$line"; else row "e2e $s" FAIL "$(echo "$out" | grep -E '^FAIL|Error' | head -1 | cut -c1-90)"; fi
}
echo "gate $LABEL $TS on $(git branch --show-current) $(git rev-parse --short HEAD), $(git status --short | grep -vc codex-design) changed files" >"$LOG"

# the saved Credibl answers are copied (read-only from docs/) into the gitignored backend folder the tests read; a missing pack fails the gate
run "credibl samples copied" scripts/sync-credibl-backend-samples.sh
if [ -n "$(git ls-files backend/seed/credibl-samples)" ]; then row "credibl samples untracked" FAIL "a file under backend/seed/credibl-samples is tracked by git"; else row "credibl samples untracked" PASS "none tracked"; fi

# pip inside the container times out on a slow network; give it time (it is passed into the container, an outer variable would not reach it)
run "pytest" docker compose run --rm --no-deps -T -u root -e PIP_DEFAULT_TIMEOUT=300 -v "$PWD/backend:/srv" -w /srv api sh -c "pip install -q -r requirements-dev.txt && python -m pytest -q"
run "tsc" bash -c 'cd frontend && npx tsc -b --noEmit'
run "vite build" bash -c 'cd frontend && npm run build'

# browser suites need the API in dev mode with the test reset endpoint, and the dev server
AUTH_MODE=dev TEST_ENDPOINTS=1 docker compose up -d --no-deps api >>"$LOG" 2>&1
for i in $(seq 1 40); do curl -sf http://127.0.0.1:8100/api/health >/dev/null 2>&1 && break; sleep 3; done
if ! curl -sf http://127.0.0.1:5180/ >/dev/null 2>&1; then (cd frontend && nohup npm run dev >>"$LOG" 2>&1 & echo $! >"$OUT/.vite.pid"); STARTED_VITE=1; sleep 8; fi
for s in $SUITES; do [ -f "e2e/$s.mjs" ] && suite "$s"; done

# the demo-build suites (standalone, walkthrough, reference, databasis, delivery, c07) run against the standalone build
while read -r res name detail; do [ -n "$res" ] && row "demo e2e $name" "$res" "$detail"; done < <(scripts/gate-demo.sh 2>>"$LOG")

# back to the real configuration, then the real sign-in checks
docker compose up -d --no-deps api >>"$LOG" 2>&1
for i in $(seq 1 40); do curl -sf http://127.0.0.1:8100/api/health >/dev/null 2>&1 && break; sleep 3; done
if [ -f .env ] && [ -f e2e/login.mjs ]; then
  PW="$(python3 -c "import re;print(re.search(r'^DEMO_USER_PASSWORD=(.*)\$',open('.env').read(),re.M).group(1).strip().strip('\"'))" 2>/dev/null)"
  out="$(cd e2e && DEMO_USER_PASSWORD="$PW" APP_URL=http://127.0.0.1:5180 tmo 600 node login.mjs 2>&1)"; echo "=== e2e login ===" >>"$LOG"; echo "$out" >>"$LOG"
  line="$(echo "$out" | grep -E 'checks passed' | tail -1)"
  if [ -n "$line" ] && ! echo "$out" | grep -q '^FAIL'; then row "e2e login (real Keycloak)" PASS "$line"; else row "e2e login (real Keycloak)" FAIL "see log"; fi
fi
if [ -n "$STARTED_VITE" ] && [ -f "$OUT/.vite.pid" ]; then kill "$(cat "$OUT/.vite.pid")" 2>/dev/null; rm -f "$OUT/.vite.pid"; fi

# a secret scan of everything changed
PW2="$(python3 -c "import re;print(re.search(r'^DEMO_USER_PASSWORD=(.*)\$',open('.env').read(),re.M).group(1).strip().strip('\"'))" 2>/dev/null)"
if [ -n "$PW2" ] && (git diff HEAD; git ls-files -o --exclude-standard | grep -v '^.codex' | grep -v '^docs/' | xargs cat 2>/dev/null) | grep -qF -- "$PW2"; then row "secret scan" FAIL "the demo password appears in the changes"; else row "secret scan" PASS "clean"; fi

{ echo "# Gate report: $LABEL"; echo; echo "$TS, branch $(git branch --show-current), commit $(git rev-parse --short HEAD), $(git status --short | grep -vc codex-design) changed files"; echo
  echo "**Result: $([ $FAILED = 0 ] && echo ALL PASSED || echo FAILED)**"; echo; echo "| Check | Result | Detail |"; echo "|---|---|---|"; printf "%b" "$ROWS"; echo; echo "Full log: \`$LOG\`"; } >"$REPORT"
echo "$REPORT"; exit $FAILED
