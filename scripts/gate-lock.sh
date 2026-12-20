# Shared lock for scripts/gate.sh and scripts/gate-demo.sh. Sourced; ROOT must be set.
# File: PID on line 1, label on line 2. A live PID holds the lock; a dead PID is cleared.
# GATE_LOCK_HELD=<parent pid> lets gate-demo.sh skip acquire when gate.sh already holds it.
# One file on the machine (/tmp, not the repo folder and not $TMPDIR) so a git worktree
# cannot start a second gate on the same API, database and ports.
GATE_LOCK="${GATE_LOCK:-/tmp/supplychain-gate.lock}"

gate_lock_held_by_parent() {
  [ -n "${GATE_LOCK_HELD:-}" ] || return 1
  [ -f "$GATE_LOCK" ] || return 1
  local pid
  pid="$(head -1 "$GATE_LOCK" 2>/dev/null || true)"
  [ "$pid" = "$GATE_LOCK_HELD" ] || return 1
  kill -0 "$GATE_LOCK_HELD" 2>/dev/null
}

gate_lock_release() {
  if [ -f "$GATE_LOCK" ]; then
    local pid
    pid="$(head -1 "$GATE_LOCK" 2>/dev/null || true)"
    if [ "$pid" = "$$" ]; then
      rm -f "$GATE_LOCK"
    fi
  fi
}

gate_lock_acquire() {
  local label="$1"
  mkdir -p "$(dirname "$GATE_LOCK")"
  if gate_lock_held_by_parent; then
    return 0
  fi
  local i pid held
  for i in 1 2; do
    if [ -f "$GATE_LOCK" ]; then
      pid="$(head -1 "$GATE_LOCK" 2>/dev/null || true)"
      held="$(sed -n '2p' "$GATE_LOCK" 2>/dev/null || true)"
      if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
        echo "refusing: ${held:-another gate} (pid $pid) is running" >&2
        exit 1
      fi
      rm -f "$GATE_LOCK"
    fi
    if ( set -C; printf '%s\n%s\n' "$$" "$label" > "$GATE_LOCK" ) 2>/dev/null; then
      trap 'gate_lock_release' EXIT INT TERM
      return 0
    fi
  done
  pid="$(head -1 "$GATE_LOCK" 2>/dev/null || true)"
  held="$(sed -n '2p' "$GATE_LOCK" 2>/dev/null || true)"
  echo "refusing: ${held:-another gate} (pid ${pid:-?}) is running" >&2
  exit 1
}
