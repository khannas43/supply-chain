#!/usr/bin/env bash
# Self-test for `scripts/gate.sh --verify-merge <branch>`. It builds a throwaway git repository in a temp folder (no gate, no docker, no network)
# and checks that the command passes on a merge whose tree equals the gated tip, and refuses in each other case.
# Usage: scripts/test-gate-verify-merge.sh        Prints PASS or FAIL per case; exit code 0 only if every case is right.
set -u
SRC="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
FAILED=0
ok() { if [ "$2" = 1 ]; then echo "PASS $1"; else echo "FAIL $1  ${3:-}"; FAILED=1; fi; }

cd "$T" && git init -q -b main . && git config user.email t@example.invalid && git config user.name t
mkdir -p scripts docs/gate-reports && cp "$SRC/gate.sh" "$SRC/gate-lock.sh" scripts/
echo one >a.txt && git add -A && git commit -qm base
git checkout -q -b feat && echo two >a.txt && git commit -qam change
TIP="$(git rev-parse HEAD)"; SHORT="$(git rev-parse --short=7 HEAD)"
report() { # file, title-suffix, result, tracked, commit
  { echo "# Gate report: x$2"; echo; echo "20261224-000000, branch feat, commit $5, 0 changed files"; echo "Tracked changes: $4"; echo; echo "**Result: $3**"; } >"docs/gate-reports/$1.md"; }
verify() { scripts/gate.sh --verify-merge "${1:-feat}" 2>&1; }

git checkout -q main && git merge -q --no-ff feat -m merge
out="$(verify)"; rc=$?
ok "no report for the tip: refused" "$([ $rc = 1 ] && echo "$out" | grep -q 'No full gate report' && echo 1 || echo 0)" "$out"

report 20261224-000001-q " (QUICK)" "QUICK ALL PASSED" none "$SHORT"
out="$(verify)"; rc=$?
ok "only a QUICK report: refused" "$([ $rc = 1 ] && echo "$out" | grep -q 'No full gate report' && echo 1 || echo 0)" "$out"

report 20261224-000002 "" "FAILED" none "$SHORT"
out="$(verify)"; rc=$?
ok "last full report says FAILED: refused" "$([ $rc = 1 ] && echo "$out" | grep -q 'does not say ALL PASSED' && echo 1 || echo 0)" "$out"

report 20261224-000003 "" "ALL PASSED" "2 file(s) changed" "$SHORT"
out="$(verify)"; rc=$?
ok "gate ran with changes to tracked files: refused" "$([ $rc = 1 ] && echo "$out" | grep -q 'tracked files' && echo 1 || echo 0)" "$out"

report 20261224-000004 "" "ALL PASSED" none "$SHORT"
out="$(verify)"; rc=$?
ok "identical tree and ALL PASSED: passes and names the commit and the report" "$([ $rc = 0 ] && echo "$out" | grep -q "^Merge tree identical to gated commit $TIP; gate report .*20261224-000004.md" && echo 1 || echo 0)" "$out"

report 20261224-000005 "" "ALL PASSED" none "0000000"
out="$(verify)"; rc=$?
ok "a later report for another commit does not count" "$([ $rc = 0 ] && echo "$out" | grep -q '20261224-000004.md' && echo 1 || echo 0)" "$out"

echo three >a.txt && git commit -qam "main moved"
out="$(verify)"; rc=$?
ok "a changed tree: refused, a full gate on main is needed" "$([ $rc = 1 ] && echo "$out" | grep -q 'Merge tree differs from feat' && echo "$out" | grep -q 'full gate on main is needed' && echo 1 || echo 0)" "$out"

out="$(verify nosuchbranch)"; rc=$?
ok "an unknown branch: refused" "$([ $rc = 2 ] && echo 1 || echo 0)" "$out"
exit $FAILED
