#!/usr/bin/env bash
# One command that runs every check on whatever is in the working tree and writes a report to docs/gate-reports/.
# Usage: scripts/gate.sh [label]                  (exit code 0 only if every check passed)
#        scripts/gate.sh [label] --suites "a b"   (QUICK: tsc, vite build, named suites only; not a full gate)
#        scripts/gate.sh --verify-merge <branch>  (after a --no-ff merge: passes only if HEAD has the same tree as the branch tip and the
#                                                  branch's last full gate report for that tip says ALL PASSED; otherwise a full gate on main is needed)
# Two lanes. Lane A (shared database): pytest, then the server e2e suites, then the real-Keycloak login. Lane B (no database): the demo
# e2e suites against the standalone build; it starts as soon as the vite build is done and runs at the same time as lane A. Every row
# stays and the report keeps one order; each lane writes its own log; any failing row in either lane fails the gate.
# It never prints or stores the demo password. It never edits .env. Suites run with CREDIBL_MODE=replay
# and every product switch and the health poll off; the owner's Credibl settings are restored at the end
# (also on failure or Ctrl-C). It leaves the API in Keycloak mode with the test endpoints off.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
# a value left in the shell must not change suite or compose behaviour
unset DEMO_USER_PASSWORD AUTH_MODE TEST_ENDPOINTS \
  CREDIBL_MODE CREDIBL_HEALTH_ENABLED \
  CREDIBL_C01_ENABLED CREDIBL_C02_ENABLED CREDIBL_C03_ENABLED \
  CREDIBL_C04_ENABLED CREDIBL_C05_ENABLED CREDIBL_C07_ENABLED CREDIBL_C09_ENABLED CREDIBL_C08_ENABLED CREDIBL_C11_ENABLED CREDIBL_C12_ENABLED 2>/dev/null || true
# shellcheck source=scripts/gate-lock.sh
. "$ROOT/scripts/gate-lock.sh"

DEV_ALL="menu p1 p2 p3 p4 gaps gap-closers tables journey comparison sanctions c09 exports market-view why bestchoice filters store-loading signin server many credibl-read bands labels assay source-alerts c07-version licence-exports folds"
# Suites that are timed, so they run against the production build and not the dev server (whose on-demand compiling makes the time depend on machine load).
BUILT_SUITES="journey"
DEMO_ALL="standalone walkthrough reference databasis delivery c07 credibl pilot network theme requirement story bestchoice filters many-demo"

LABEL=manual; QUICK=""; NAMED=""; VERIFY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --suites) NAMED="${2-}"; QUICK=1; shift 2 ;;
    --verify-merge) VERIFY="${2-}"; [ -n "$VERIFY" ] || { echo "usage: scripts/gate.sh --verify-merge <branch>" >&2; exit 2; }; shift 2 ;;
    *) LABEL="$1"; shift ;;
  esac
done

if [ -n "$VERIFY" ]; then
  # No gate runs here: it only compares the merged tree with the tree that was gated.
  sha="$(git rev-parse --verify -q "$VERIFY^{commit}")" || { echo "No such branch or tag: $VERIFY" >&2; exit 2; }
  short="$(git rev-parse --short=7 "$sha")"
  if ! git diff --quiet "$sha" HEAD; then echo "Merge tree differs from $VERIFY ($short): a full gate on main is needed."; exit 1; fi
  rep=""
  for f in $(ls -1 "$ROOT"/docs/gate-reports/*.md 2>/dev/null | sort -r); do
    head -1 "$f" | grep -q "(QUICK)" && continue
    sed -n 3p "$f" | grep -q ", commit $short," || continue
    rep="$f"; break
  done
  [ -n "$rep" ] || { echo "No full gate report for $VERIFY at $short: a full gate on main is needed."; exit 1; }
  grep -q '^\*\*Result: ALL PASSED\*\*' "$rep" || { echo "The last full gate report for $short ($rep) does not say ALL PASSED: a full gate on main is needed."; exit 1; }
  if grep -q '^Tracked changes:' "$rep" && ! grep -q '^Tracked changes: none' "$rep"; then echo "The gate for $short ran with changes to tracked files ($rep): a full gate on main is needed."; exit 1; fi
  echo "Merge tree identical to gated commit $sha; gate report $rep"
  exit 0
fi

gate_lock_acquire "gate $LABEL"
export GATE_LOCK_HELD="$$"

TS="$(date +%Y%m%d-%H%M%S)"
OUT="$ROOT/docs/gate-reports"; mkdir -p "$OUT"; REPORT="$OUT/$TS-$LABEL.md"; LOG="$OUT/$TS-$LABEL.log"; LOG_B="$OUT/$TS-$LABEL-lane-b.log"
ROWDIR="$(mktemp -d)"; T_START="$(date +%s)"
STARTED_VITE=""; STARTED_PREVIEW=""; LANE_B_PID=""
BUILT_PORT=5185  # the production build (vite preview) for the suites in BUILT_SUITES
# A failed row: keep what the API and worker said, before the containers are recreated and their logs are lost.
save_service_logs() { # name of the moment
  [ "${FAILED:-0}" = 1 ] && [ -n "${LOG:-}" ] || return 0
  python3 "$ROOT/scripts/save-service-logs.py" "${LOG%.log}-api-worker-$1.log" >>"$LOG" 2>&1 || true
}
gate_restore() {
  if [ -n "${LANE_B_PID:-}" ]; then pkill -P "$LANE_B_PID" 2>/dev/null; kill "$LANE_B_PID" 2>/dev/null; LANE_B_PID=""; fi
  rm -rf "${ROWDIR:-/nonexistent}" 2>/dev/null || true
  if [ -n "${STARTED_PREVIEW:-}" ] && [ -f "$OUT/.preview.pid" ]; then
    kill -- "-$(cat "$OUT/.preview.pid")" 2>/dev/null || kill "$(cat "$OUT/.preview.pid")" 2>/dev/null || true
    rm -f "$OUT/.preview.pid"
    STARTED_PREVIEW=""
  fi
  if [ -n "${STARTED_VITE:-}" ] && [ -f "$OUT/.vite.pid" ]; then
    # vite runs in its own process group (started below), so killing the group takes npm, vite and any child with it
    kill -- "-$(cat "$OUT/.vite.pid")" 2>/dev/null || kill "$(cat "$OUT/.vite.pid")" 2>/dev/null || true
    rm -f "$OUT/.vite.pid"
    STARTED_VITE=""
  fi
  unset CREDIBL_MODE CREDIBL_HEALTH_ENABLED \
    CREDIBL_C01_ENABLED CREDIBL_C02_ENABLED CREDIBL_C03_ENABLED \
    CREDIBL_C04_ENABLED CREDIBL_C05_ENABLED CREDIBL_C07_ENABLED CREDIBL_C09_ENABLED CREDIBL_C08_ENABLED CREDIBL_C11_ENABLED CREDIBL_C12_ENABLED \
    AUTH_MODE TEST_ENDPOINTS 2>/dev/null || true
  save_service_logs end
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
FAILED=0
# A row is one file named by its place in the report (so the report keeps one order whichever lane finished first): key, name, result, detail, seconds.
row() { printf '| %s | %s | %s | %s |\n' "$2" "$3" "$4" "$5" >"$ROWDIR/$1"; [ "$3" = "PASS" ] || FAILED=1; }
run() { # key, name, command...
  local key="$1" name="$2"; shift 2; local t0; t0=$(date +%s)
  if "$@" >>"$LOG" 2>&1; then row "$key" "$name" PASS "-" "$(( $(date +%s) - t0 )) s"; else row "$key" "$name" FAIL "see the lane A log" "$(( $(date +%s) - t0 )) s"; fi
}
suite() { # key, e2e suite: pass only if it prints "N/N checks passed" with no FAIL
  local key="$1" s="$2" t0 out; t0=$(date +%s)
  local port=5180; case " $BUILT_SUITES " in *" $s "*) port=$BUILT_PORT ;; esac
  out="$(cd e2e && APP_URL=http://127.0.0.1:$port tmo 900 node "$s.mjs" 2>&1)"; echo "=== e2e $s (port $port) ===" >>"$LOG"; echo "$out" >>"$LOG"
  local line; line="$(echo "$out" | grep -E 'checks passed' | tail -1)"
  if [ -n "$line" ] && ! echo "$out" | grep -q '^FAIL'; then row "$key" "e2e $s" PASS "$line" "$(( $(date +%s) - t0 )) s"; else row "$key" "e2e $s" FAIL "$(echo "$out" | grep -E '^FAIL|Error' | head -1 | cut -c1-90)" "$(( $(date +%s) - t0 )) s"; fi
}
# Lane B: the demo suites run against the standalone build, with no API and no database, at the same time as lane A.
start_lane_b() {
  [ -n "$DEMO_RUN" ] || return 0
  ( GATE_DEMO_SUITES="$DEMO_RUN" GATE_DEMO_LOG="$LOG_B" GATE_DEMO_TIMES=1 scripts/gate-demo.sh >"$ROWDIR/laneb.out" 2>>"$LOG_B"; echo $? >"$ROWDIR/laneb.exit" ) &
  LANE_B_PID=$!; LANE_B_T0=$(date +%s)
}
collect_lane_b() {
  [ -n "$LANE_B_PID" ] || return 0
  wait "$LANE_B_PID" 2>/dev/null; LANE_B_PID=""; LANE_B_SECS=$(( $(date +%s) - LANE_B_T0 ))
  local res name detail secs idx n seen=""
  while read -r res name detail; do
    [ -n "$res" ] || continue
    secs="-"; case "$detail" in *"(time "*" s)") secs="${detail##*(time }"; secs="${secs%)}"; detail="${detail%% (time *}" ;; esac
    idx=0; n=0; for d in $DEMO_RUN; do n=$((n+1)); [ "$d" = "$name" ] && idx=$n; done
    row "$(printf '05%02d' "$idx")-$name" "demo e2e $name" "$res" "$detail" "$secs"; seen=1
  done <"$ROWDIR/laneb.out"
  if [ "$(cat "$ROWDIR/laneb.exit" 2>/dev/null || echo 1)" != 0 ] && ! grep -lq "| FAIL |" "$ROWDIR"/05* 2>/dev/null; then
    row "0599" "demo e2e (lane B)" FAIL "lane B exited with an error and no suite said why; see the lane B log" "$LANE_B_SECS s"
  fi
}
echo "gate $LABEL $TS on $(git branch --show-current) $(git rev-parse --short HEAD), $(git status --short | grep -vc codex-design) changed files${QUICK:+, QUICK}" >"$LOG"
echo "Lane A log (shared database). Lane B (demo suites, no database) writes $LOG_B" >>"$LOG"
echo "Gate runs Credibl in replay; .env not changed." >>"$LOG"

# the saved Credibl answers are copied (read-only from docs/) into the gitignored backend folder the tests read; a missing pack fails the gate
run 010 "credibl samples copied" scripts/sync-credibl-backend-samples.sh
if [ -n "$(git ls-files backend/seed/credibl-samples)" ]; then row 011 "credibl samples untracked" FAIL "a file under backend/seed/credibl-samples is tracked by git" "0 s"; else row 011 "credibl samples untracked" PASS "none tracked" "0 s"; fi

# the frontend checks do not need the database, so they run first: lane B can start as soon as the vite build is done
run 030 "tsc" bash -c 'cd frontend && npx tsc -b --noEmit'
run 031 "vite build" bash -c 'cd frontend && npm run build'
run 032 "credibl samples not in non-demo bundle" bash -c '! grep -R -E "c02-01-countries-2025|c03-01-partners-US-imports-apt-2025|c05-01-list-assets|c07-01-country-scores" frontend/dist --include="*.js" >/dev/null'
run 033 "no fake Credibl price panel" bash -c '! grep -R -E "prices/references|usd_per_mtu|428\\.5" frontend/src frontend/dist --include="*.ts" --include="*.tsx" --include="*.js" >/dev/null'
start_lane_b

if [ -z "$QUICK" ]; then
  HASH="$(cat "$ROOT/backend/requirements.txt" "$ROOT/backend/requirements-dev.txt" | shasum -a 256 | awk '{print $1}')"
  HASHFILE="$OUT/.pytest-image.hash"
  if ! docker image inspect supplychain-api:test >/dev/null 2>&1 || [ ! -f "$HASHFILE" ] || [ "$(cat "$HASHFILE")" != "$HASH" ]; then
    docker compose --profile test build api-test >>"$LOG" 2>&1
    echo "$HASH" >"$HASHFILE"
  fi
  run 020 "pytest" docker compose run --rm --no-deps -T api-test
fi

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
  CREDIBL_C08_ENABLED=false \
  CREDIBL_C11_ENABLED=false \
  CREDIBL_C12_ENABLED=false \
  AUTH_MODE="$1" TEST_ENDPOINTS="$2" \
  docker compose up -d --build --no-deps api worker >>"$LOG" 2>&1
}

if [ -n "$NEED_DEV" ]; then
  credibl_gate_up dev 1
  for i in $(seq 1 40); do curl -sf http://127.0.0.1:8100/api/health >/dev/null 2>&1 && break; sleep 3; done
  if ! curl -sf http://127.0.0.1:5180/ >/dev/null 2>&1; then python3 -c 'import subprocess,sys; p=subprocess.Popen(["npm","run","dev"],cwd="frontend",stdout=open(sys.argv[2],"a"),stderr=subprocess.STDOUT,start_new_session=True); open(sys.argv[1],"w").write(str(p.pid))' "$OUT/.vite.pid" "$LOG"; STARTED_VITE=1; sleep 8; fi
  NEED_BUILT=""; for s in $SUITES; do case " $BUILT_SUITES " in *" $s "*) NEED_BUILT=1 ;; esac; done
  if [ -n "$NEED_BUILT" ]; then
    # the production build that "vite build" just made, served on a fixed port in its own process group; /api goes to the same API as the dev server
    python3 -c 'import subprocess,sys; p=subprocess.Popen(["npx","vite","preview","--host","127.0.0.1","--port",sys.argv[3],"--strictPort"],cwd="frontend",stdout=open(sys.argv[2],"a"),stderr=subprocess.STDOUT,start_new_session=True); open(sys.argv[1],"w").write(str(p.pid))' "$OUT/.preview.pid" "$LOG" "$BUILT_PORT"; STARTED_PREVIEW=1
    for i in $(seq 1 20); do curl -sf "http://127.0.0.1:$BUILT_PORT/" >/dev/null 2>&1 && break; sleep 1; done
  fi
  n=0; for s in $SUITES; do n=$((n+1)); [ -f "e2e/$s.mjs" ] && suite "$(printf '04%02d' "$n")" "$s"; done
fi

if [ -z "$QUICK" ]; then
  save_service_logs dev-suites
  credibl_gate_up keycloak 0
  for i in $(seq 1 40); do curl -sf http://127.0.0.1:8100/api/health >/dev/null 2>&1 && break; sleep 3; done
  if [ -f .env ] && [ -f e2e/login.mjs ]; then
    t0=$(date +%s)
    PW="$(python3 -c "import re;print(re.search(r'^DEMO_USER_PASSWORD=(.*)\$',open('.env').read(),re.M).group(1).strip().strip('\"'))" 2>/dev/null)"
    out="$(cd e2e && DEMO_USER_PASSWORD="$PW" APP_URL=http://127.0.0.1:5180 tmo 600 node login.mjs 2>&1)"; echo "=== e2e login ===" >>"$LOG"; echo "$out" >>"$LOG"
    line="$(echo "$out" | grep -E 'checks passed' | tail -1)"
    if [ -n "$line" ] && ! echo "$out" | grep -q '^FAIL'; then row 060 "e2e login (real Keycloak)" PASS "$line" "$(( $(date +%s) - t0 )) s"; else row 060 "e2e login (real Keycloak)" FAIL "see the lane A log" "$(( $(date +%s) - t0 )) s"; fi
  fi
fi
LANE_A_SECS=$(( $(date +%s) - T_START ))

# lane B is waited for here; its rows go into the report in the same place as before
collect_lane_b

if [ -z "$QUICK" ]; then
  PW2="$(python3 -c "import re;print(re.search(r'^DEMO_USER_PASSWORD=(.*)\$',open('.env').read(),re.M).group(1).strip().strip('\"'))" 2>/dev/null)"
  if [ -n "$PW2" ] && (git diff HEAD; git ls-files -o --exclude-standard | grep -v '^.codex' | grep -v '^docs/' | xargs cat 2>/dev/null) | grep -qF -- "$PW2"; then row 070 "secret scan" FAIL "the demo password appears in the changes" "0 s"; else row 070 "secret scan" PASS "clean" "0 s"; fi
fi

RESULT="ALL PASSED"; [ "$FAILED" = 0 ] || RESULT="FAILED"
[ -n "$QUICK" ] && RESULT="QUICK $RESULT"
T_TOTAL=$(( $(date +%s) - T_START ))
fmt() { printf '%d min %02d s' $(( $1 / 60 )) $(( $1 % 60 )); }
TRACKED="none"; [ -z "$(git status --porcelain --untracked-files=no)" ] || TRACKED="$(git status --porcelain --untracked-files=no | wc -l | tr -d ' ') file(s) changed"
{ echo "# Gate report: $LABEL${QUICK:+ (QUICK)}"; echo; echo "$TS, branch $(git branch --show-current), commit $(git rev-parse --short HEAD), $(git status --short | grep -vc codex-design) changed files${QUICK:+, QUICK}"
  echo "Tracked changes: $TRACKED"; echo
  echo "**Total time: $(fmt "$T_TOTAL")** (lane A, shared database: $(fmt "$LANE_A_SECS")${LANE_B_SECS:+; lane B, demo suites: $(fmt "$LANE_B_SECS"), run at the same time})"; echo
  echo "**Result: $RESULT**"; echo; echo "| Check | Result | Detail | Time |"; echo "|---|---|---|---|"
  for f in $(ls -1 "$ROWDIR" | grep -E '^[0-9]' | sort); do cat "$ROWDIR/$f"; done
  echo; echo "Lane A log: \`$LOG\`"; [ -f "$LOG_B" ] && echo "Lane B log: \`$LOG_B\`"; } >"$REPORT"
echo "$REPORT"; exit $FAILED
