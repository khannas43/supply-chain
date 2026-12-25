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
  # C-09 and the registry's published versions (23 Dec): the saved sandbox answers in the Postman collection, added to the replay set. Local only.
  PM="$ROOT/docs/Credibl-23Dec/5. Postman/Credibl API (sandbox).postman_collection.json"
  if [ -f "$PM" ]; then
    python3 - "$PM" "$DEST/live" <<'PY'
import json, sys
from urllib.parse import urlsplit
pm, dest = sys.argv[1], sys.argv[2]
index = json.load(open(f"{dest}/index.json"))
def walk(items):
    for i in items:
        if "item" in i: yield from walk(i["item"])
        else: yield i
n = 0
for it in walk(json.load(open(pm))["item"]):
    req = it["request"]; raw = req["url"]["raw"] if isinstance(req["url"], dict) else req["url"]
    if "/entities" not in raw and "/entity-matches" not in raw and "/publications" not in raw: continue
    if "{{" in raw.replace("{{base_url}}", ""): continue  # a request that needs a bookmark from an earlier answer
    ok = next((r for r in it.get("response", []) if r.get("code") == 200 and r.get("body")), None)
    if ok is None: continue
    u = urlsplit(raw.replace("{{base_url}}", "http://x"))
    n += 1; name = f"c09-{n:02d}.json"
    open(f"{dest}/{name}", "w").write(ok["body"])
    row = {"method": req["method"], "path": u.path, "query": u.query, "file": name}
    if req["method"] == "POST":
        if "entity-matches" not in u.path or "id" not in req["body"]["raw"]: continue
        rq = f"c09-{n:02d}-request.json"; open(f"{dest}/{rq}", "w").write(req["body"]["raw"]); row["request_file"] = rq
    index["answers"].append(row)
json.dump(index, open(f"{dest}/index.json", "w"), indent=2)
print(f"sync-credibl-backend-samples: {n} C-09 and publication answers added to the replay set")
PY
  else
    echo "sync-credibl-backend-samples: no Postman collection at docs/Credibl-23Dec; C-09 replay answers not added" >&2
  fi
  # The 25 Dec capture: trade for the year Credibl actually has and the C-02 country years. Its trade answers replace the empty 2025 ones;
  # C-02 years already saved on 20 Dec are kept as they were. Local only.
  TRADE="$ROOT/docs/Credibl-25Dec-live"
  if [ ! -f "$TRADE/index.json" ]; then echo "sync-credibl-backend-samples: missing $TRADE; replay needs it (scripts/credibl-capture-trade.py)" >&2; exit 1; fi
  python3 - "$TRADE" "$DEST/live" <<'PY'
import json, shutil, sys
src, dest = sys.argv[1], sys.argv[2]
index = json.load(open(f"{dest}/index.json"))
new = json.load(open(f"{src}/index.json"))["answers"]
key = lambda a: (a.get("method") or "GET", a["path"], a.get("query") or "")
have = {key(a) for a in index["answers"]}
new = [a for a in new if "/trade/" in a["path"] or key(a) not in have]
drop = {key(a) for a in new}
# the empty 2025 partner lists stay: they are Credibl's "not yet published" answer, and no screen asks for that year
index["answers"] = [a for a in index["answers"] if key(a) not in drop and not a["path"].endswith(("/trade/dependency", "/trade/world"))]
for a in new:
    name = "t" + a["file"]
    shutil.copy(f"{src}/{a['file']}", f"{dest}/{name}")
    index["answers"].append({**a, "file": name})
json.dump(index, open(f"{dest}/index.json", "w"), indent=2)
print(f"sync-credibl-backend-samples: {len(new)} trade and country-year answers from 25 Dec")
PY
else
  echo "sync-credibl-backend-samples: live fixtures missing at $LIVE; replay needs them" >&2
  exit 1
fi
echo "sync-credibl-backend-samples: $(find "$DEST/samples" -type f | wc -l | tr -d ' ') answer files, the draft API file and 2 request collections in $DEST"
