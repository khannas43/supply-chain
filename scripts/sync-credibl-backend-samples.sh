#!/bin/bash
# Copies what the backend's replay mode and contract tests read from docs/ (local only, gitignored) into
# backend/seed/credibl-samples/ (also gitignored, never committed). It only READS docs/ and never writes there.
# Usage: scripts/sync-credibl-backend-samples.sh [10dec-folder] [13dec-folder]
#   defaults: docs/Credibl-10Dec and docs/Credibl-13Dec
# Result:   samples/<every saved answer>, postman-10dec.json, postman-13dec.json, openapi.json
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
D10="${1:-$ROOT/docs/Credibl-10Dec}"
D13="${2:-$ROOT/docs/Credibl-13Dec}"
DEST="$ROOT/backend/seed/credibl-samples"

need() { [ -e "$1" ] || { echo "sync-credibl-backend-samples: missing $1" >&2; echo "  It comes from the data supplier's draft pack and sandbox collection. Put them under docs/ (or pass the folders), then run this again." >&2; exit 1; }; }
need "$D10/samples"; need "$D10/openapi/credibl-api-v1-draft.json"
need "$D10/postman/credibl-api-v1-draft.postman_collection.json"
need "$D13/Credibl API - C-01 and C-02 (sandbox).postman_collection.json"

# the destination must be ignored by git before anything is copied into it
if ! git -C "$ROOT" check-ignore -q "$DEST/probe.json"; then echo "sync-credibl-backend-samples: $DEST is not gitignored; refusing to copy" >&2; exit 1; fi

mkdir -p "$DEST/samples"
rm -rf "$DEST/samples"; mkdir -p "$DEST/samples"
cp -R "$D10/samples/." "$DEST/samples/"
cp "$D10/openapi/credibl-api-v1-draft.json" "$DEST/openapi.json"
cp "$D10/postman/credibl-api-v1-draft.postman_collection.json" "$DEST/postman-10dec.json"
cp "$D13/Credibl API - C-01 and C-02 (sandbox).postman_collection.json" "$DEST/postman-13dec.json"
# Credibl renamed three site ids on 23 Dec (cn-xinglukeng -> cn-xingluokeng, at-sandvik-mine -> at-mittersill, at-st-martin-refinery -> at-st-martin-im-sulmtal).
# Keep each saved answer as it is and add a copy under the new id for replay. Local only: the destination is gitignored.
for f in "$DEST"/samples/*/*; do
  case "$f" in *cn-xinglukeng*|*at-sandvik-mine*|*at-st-martin-refinery*)
    g="$(printf '%s' "$f" | sed -e 's/cn-xinglukeng/cn-xingluokeng/' -e 's/at-sandvik-mine/at-mittersill/' -e 's/at-st-martin-refinery/at-st-martin-im-sulmtal/')"
    sed -e 's/cn-xinglukeng/cn-xingluokeng/g' -e 's/at-sandvik-mine/at-mittersill/g' -e 's/at-st-martin-refinery/at-st-martin-im-sulmtal/g' "$f" > "$g";;
  esac
done
LIVE="$ROOT/docs/Credibl-20Dec-live"
if [ -f "$LIVE/index.json" ]; then
  rm -rf "$DEST/live"; mkdir -p "$DEST/live"
  cp -R "$LIVE/." "$DEST/live/"
  echo "sync-credibl-backend-samples: live fixtures copied ($(find "$DEST/live" -type f | wc -l | tr -d ' ') files)"
else
  echo "sync-credibl-backend-samples: live fixtures missing at $LIVE; replay needs them" >&2
  exit 1
fi
echo "sync-credibl-backend-samples: $(find "$DEST/samples" -type f | wc -l | tr -d ' ') answer files, the draft API file and 2 request collections in $DEST"
