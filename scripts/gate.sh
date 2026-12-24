#!/usr/bin/env bash
# One command that runs every check on whatever is in the working tree and writes a report to docs/gate-reports/.
# Usage: scripts/gate.sh [label]                  (exit code 0 only if every check passed)
#        scripts/gate.sh [label] --suites "a b"   (QUICK: tsc, vite build, named suites only; not a full gate)
# It never prints or stores the demo password. It never edits .env. Suites run with CREDIBL_MODE=replay
# and every product switch and the health poll off; the owner's Credibl settings are restored at the end
# (also on failure or Ctrl-C). It leaves the API in Keycloak mode with the test endpoints off.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
# a value left in the shell must not change suite or compose behaviour
unset DEMO_USER_PASSWORD AUTH_MODE TEST_ENDPOINTS \
  CREDIBL_MODE CREDIBL_HEALTH_ENABLED \
  CREDIBL_C01_ENABLED CREDIBL_C02_ENABLED CREDIBL_C03_ENABLED \
  CREDIBL_C04_ENABLED CREDIBL_C05_ENABLED CREDIBL_C07_ENABLED CREDIBL_C09_ENABLED 2>/dev/null || true
# shellcheck source=scripts/gate-lock.sh
. "$ROOT/scripts/gate-lock.sh"

DEV_ALL="menu p1 p2 p3 p4 gaps gap-closers tables journey comparison sanctions c09 why bestchoice filters store-loading signin server many credibl-read bands"
DEMO_ALL="standalone walkthrough reference databasis delivery c07 credibl pilot network theme requirement story bestchoice filters many-demo"

LABEL=manual; QUICK=""; NAMED=""
while [ $# -gt 0 ]; do
  case "$1" in
    --suites) NAMED="${2-}"; QUICK=1; shift 2 ;;
    *) LABEL="$1"; shift ;;
  esac
done

gate_lock_acquire "gate $LABEL"
export GATE_LOCK_HELD="$$"

TS="$(date +%Y%m%d-%H%M%S)"
OUT="$ROOT/docs/gate-reports"; mkdir -p "$OUT"; REPORT="$OUT/$TS-$LABEL.md"; LOG="$OUT/$TS-$LABEL.log"
STARTED_VITE=""
gate_restore() {
  if [ -n "${STARTED_VITE:-}" ] && [ -f "$OUT/.vite.pid" ]; then
    # vite runs in its own process group (started below), so killing the group takes npm, vite and any child with it
    kill -- "-$(cat "$OUT/.vite.pid")" 2>/dev/null || kill "$(cat "$OUT/.vite.pid")" 2>/dev/null || true
    rm -f "$OUT/.vite.pid"
    STARTED_VITE=""
  fi
  unset CREDIBL_MODE CREDIBL_HEALTH_ENABLED \
    CREDIBL_C01_ENABLED CREDIBL_C02_ENABLED CREDIBL_C03_ENABLED \
    CREDIBL_C04_ENABLED CREDIBL_C05_ENABLED CREDIBL_C07_ENABLED CREDIBL_C09_ENABLED \
    AUTH_MODE TEST_ENDPOINTS 2>/dev/null || true
  AUTH_MODE=keycloak TEST_ENDPOINTS=0 docker compose up -d --no-deps api worker >>"${LOG:-/dev/null}" 2>&1 || true
  gate_lock_release
}
trap 'gate_restore' EXIT INT TERM
echo "Gate runs Credibl in replay; .env not changed."
SUITES="${GATE_SUITES:-$DEV_ALL}"
DEMO_RUN="${GATE_DEMO_SUITES:-$DEMO_ALL}"
if [ -n "$QUICK" ]; then
  SUITES=""; DEMO_RUN=""
  in_list() { local w="$1" x; for x in $2; do [ "$x" = "$w" ] && return 0; done; return 1; }
  for s in $NAMED; do
    found=""
    if in_list "$s" "$DEV_ALL"; then SUITES="$SUITES $s"; found=1; fi
    if in_list "$s" "$DEMO_ALL"; then DEMO_RUN="$DEMO_RUN $s"; found=1; fi
    if [ -z "$found" ]; then echo "unknown suite: $s" >&2; exit 1; fi
  done
  SUITES="${SUITES# }"; DEMO_RUN="${DEMO_RUN# }"
fi
tmo() { perl -e 'alarm shift; exec @ARGV' "$@"; }  # macOS has no timeout command
FAILED=0; ROWS=""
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
echo "gate $LABEL $TS on $(git branch --show-current) $(git rev-parse --short HEAD), $(git status --short | grep -vc codex-design) changed files${QUICK:+, QUICK}" >"$LOG"
echo "Gate runs Credibl in replay; .env not changed." >>"$LOG"

# the saved Credibl answers are copied (read-only from docs/) into the gitignored backend folder the tests read; a missing pack fails the gate
run "credibl samples copied" scripts/sync-credibl-backend-samples.sh
if [ -n "$(git ls-files backend/seed/credibl-samples)" ]; then row "credibl samples untracked" FAIL "a file under backend/seed/credibl-samples is tracked by git"; else row "credibl samples untracked" PASS "none tracked"; fi

if [ -z "$QUICK" ]; then
  HASH="$(cat "$ROOT/backend/requirements.txt" "$ROOT/backend/requirements-dev.txt" | shasum -a 256 | awk '{print $1}')"
  HASHFILE="$OUT/.pytest-image.hash"
  if ! docker image inspect supplychain-api:test >/dev/null 2>&1 || [ ! -f "$HASHFILE" ] || [ "$(cat "$HASHFILE")" != "$HASH" ]; then
    docker compose --profile test build api-test >>"$LOG" 2>&1
    echo "$HASH" >"$HASHFILE"
  fi
  run "pytest" docker compose run --rm --no-deps -T api-test
fi
run "tsc" bash -c 'cd frontend && npx tsc -b --noEmit'
run "vite build" bash -c 'cd frontend && npm run build'
run "credibl samples not in non-demo bundle" bash -c '! grep -R -E "c02-01-countries-2025|c03-01-partners-US-imports-apt-2025|c05-01-list-assets|c07-01-country-scores" frontend/dist --include="*.js" >/dev/null'
run "no fake Credibl price panel" bash -c '! grep -R -E "prices/references|usd_per_mtu|428\\.5" frontend/src frontend/dist --include="*.ts" --include="*.tsx" --include="*.js" >/dev/null'

NEED_DEV=""
for s in $SUITES; do [ -f "e2e/$s.mjs" ] && NEED_DEV=1 && break; done
credibl_gate_up() {
  CREDIBL_MODE=replay \
  CREDIBL_HEALTH_ENABLED=false \
  CREDIBL_C01_ENABLED=false \
  CREDIBL_C02_ENABLED=false \
  CREDIBL_C03_ENABLED=false \
  CREDIBL_C04_ENABLED=false \
  CREDIBL_C05_ENABLED=false \
  CREDIBL_C07_ENABLED=false \
  CREDIBL_C09_ENABLED=false \
  AUTH_MODE="$1" TEST_ENDPOINTS="$2" \
  docker compose up -d --build --no-deps api worker >>"$LOG" 2>&1
}

if [ -n "$NEED_DEV" ]; then
  credibl_gate_up dev 1
  for i in $(seq 1 40); do curl -sf http://127.0.0.1:8100/api/health >/dev/null 2>&1 && break; sleep 3; done
  if ! curl -sf http://127.0.0.1:5180/ >/dev/null 2>&1; then python3 -c 'import subprocess,sys; p=subprocess.Popen(["npm","run","dev"],cwd="frontend",stdout=open(sys.argv[2],"a"),stderr=subprocess.STDOUT,start_new_session=True); open(sys.argv[1],"w").write(str(p.pid))' "$OUT/.vite.pid" "$LOG"; STARTED_VITE=1; sleep 8; fi
  for s in $SUITES; do [ -f "e2e/$s.mjs" ] && suite "$s"; done
fi

if [ -z "$QUICK" ] || [ -n "$DEMO_RUN" ]; then
  while read -r res name detail; do [ -n "$res" ] && row "demo e2e $name" "$res" "$detail"; done < <(GATE_DEMO_SUITES="$DEMO_RUN" scripts/gate-demo.sh 2>>"$LOG")
fi

if [ -z "$QUICK" ]; then
  credibl_gate_up keycloak 0
  for i in $(seq 1 40); do curl -sf http://127.0.0.1:8100/api/health >/dev/null 2>&1 && break; sleep 3; done
  if [ -f .env ] && [ -f e2e/login.mjs ]; then
    PW="$(python3 -c "import re;print(re.search(r'^DEMO_USER_PASSWORD=(.*)\$',open('.env').read(),re.M).group(1).strip().strip('\"'))" 2>/dev/null)"
    out="$(cd e2e && DEMO_USER_PASSWORD="$PW" APP_URL=http://127.0.0.1:5180 tmo 600 node login.mjs 2>&1)"; echo "=== e2e login ===" >>"$LOG"; echo "$out" >>"$LOG"
    line="$(echo "$out" | grep -E 'checks passed' | tail -1)"
    if [ -n "$line" ] && ! echo "$out" | grep -q '^FAIL'; then row "e2e login (real Keycloak)" PASS "$line"; else row "e2e login (real Keycloak)" FAIL "see log"; fi
  fi
fi

if [ -z "$QUICK" ]; then
  PW2="$(python3 -c "import re;print(re.search(r'^DEMO_USER_PASSWORD=(.*)\$',open('.env').read(),re.M).group(1).strip().strip('\"'))" 2>/dev/null)"
  if [ -n "$PW2" ] && (git diff HEAD; git ls-files -o --exclude-standard | grep -v '^.codex' | grep -v '^docs/' | xargs cat 2>/dev/null) | grep -qF -- "$PW2"; then row "secret scan" FAIL "the demo password appears in the changes"; else row "secret scan" PASS "clean"; fi
fi

RESULT="ALL PASSED"; [ "$FAILED" = 0 ] || RESULT="FAILED"
[ -n "$QUICK" ] && RESULT="QUICK $RESULT"
{ echo "# Gate report: $LABEL${QUICK:+ (QUICK)}"; echo; echo "$TS, branch $(git branch --show-current), commit $(git rev-parse --short HEAD), $(git status --short | grep -vc codex-design) changed files${QUICK:+, QUICK}"; echo
  echo "**Result: $RESULT**"; echo; echo "| Check | Result | Detail |"; echo "|---|---|---|"; printf "%b" "$ROWS"; echo; echo "Full log: \`$LOG\`"; } >"$REPORT"
echo "$REPORT"; exit $FAILED
