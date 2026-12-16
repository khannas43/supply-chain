#!/usr/bin/env bash
# Watches the working tree while Cursor works. When the tree has not changed for IDLE minutes (Cursor has stopped) and has not been
# checked yet, it runs scripts/gate.sh once and moves on. It never edits code, never commits, never pushes.
# Usage: caffeinate -i scripts/overnight.sh [hours]     (default 9)   Stop with: pkill -f scripts/overnight.sh
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
HOURS="${1:-9}"; IDLE="${IDLE:-12}"; END=$(( $(date +%s) + HOURS*3600 ))
LAST=""; SEEN=""; STABLE=0
fp() { (git status --short | grep -v codex-design; git diff HEAD | shasum; git ls-files -o --exclude-standard | grep -v '^.codex' | grep -v '^docs/' | xargs shasum 2>/dev/null) | shasum | cut -c1-16; }
echo "$(date '+%F %T') overnight watch started, idle threshold ${IDLE} min" >>docs/gate-reports/overnight.log 2>/dev/null || { mkdir -p docs/gate-reports; echo "started" >docs/gate-reports/overnight.log; }
while [ "$(date +%s)" -lt "$END" ]; do
  NOW="$(fp)"
  if [ "$NOW" = "$LAST" ]; then STABLE=$((STABLE+1)); else STABLE=0; LAST="$NOW"; fi
  if [ "$STABLE" -ge "$IDLE" ] && [ "$NOW" != "$SEEN" ]; then
    echo "$(date '+%F %T') tree idle for ${IDLE} min, running the gate on $NOW" >>docs/gate-reports/overnight.log
    scripts/gate.sh "auto-$NOW" >>docs/gate-reports/overnight.log 2>&1; echo "$(date '+%F %T') gate finished (exit $?)" >>docs/gate-reports/overnight.log
    SEEN="$NOW"; STABLE=0
  fi
  sleep 60
done
echo "$(date '+%F %T') overnight watch ended" >>docs/gate-reports/overnight.log
