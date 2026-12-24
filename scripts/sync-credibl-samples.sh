#!/bin/bash
# Copies the Credibl sample answers the frontend reads from docs/ (local only, gitignored) into
# frontend/src/data/credibl/samples/ (also gitignored). The samples are not committed: they come from the supplier's draft pack.
# Usage: scripts/sync-credibl-samples.sh [docs-folder]      The folder defaults to docs/Credibl-10Dec/samples.
# The build (vite), the unit loaders and the e2e runner stop with a clear message if the copy is missing.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${1:-$ROOT/docs/Credibl-10Dec/samples}"
DEST="$ROOT/frontend/src/data/credibl/samples"

# One line per file, kept in step with the loaders in frontend/src/data/credibl/. Add a line when a loader starts using a new file.
FILES=(
  # C-01 commodity reference: versions, checksum and checks; the health check across products
  c01/c01-02-current-reference.json
  c01/c01-03-list-versions.json
  c01/c01-06-get-form-apt.json
  c01/c01-09-version-checks.json
  health/health.json
  # C-02 country supply: production, reserves, editions
  c02/c02-01-countries-2025.json
  c02/c02-02-country-CN.json
  c02/c02-03-production-2021-2025.json
  c02/c02-04-concentration-2021-2025.json
  c02/c02-05-reserves.json
  c02/c02-06-editions.json
  c02/c02-01-countries-2021.json
  # C-04 price references: EU import unit-value proxies (the samples hold three months per series)
  c04/c04-01-list-series.json
  c04/c04-02-months-ferro-tungsten.json
  c04/c04-02b-months-tungstates-thin-trade.json
  c04/c04-03-volatility-ferro-tungsten.json
  c04/c04-03b-volatility-benchmark-not-covered.json
  # C-05 producer and asset registry (real records)
  c05/c05-01-list-assets.json
  c05/c05-03-summary.json
  c05/c05-02-site-gb-hemerdon.json
  c05/c05-02-site-kr-sangdong.json
  c05/c05-02-site-cn-shizhuyuan.json
  c05/c05-02-site-vn-nui-phao-refinery.json
  # C-07 risk scores (shape only: not in the sandbox)
  # C-03 trade flows: partners and dependency (real 2025 data, derived from UN Comtrade; not in the sandbox)
  c03/c03-01-partners-US-imports-apt-2025.json
  c03/c03-01b-partners-CN-imports-concentrate-2025.json
  c03/c03-03-dependency-apt-2025-source-CN.json
  c03/c03-05-coverage-CN.json
  c07/c07-01-country-scores.json
  c07/c07-05-history-country-CN.json
  c07/c07-05-history-country-RU.json
  c07/c07-06-methodology.json
  c07/c07-03-producer-scores.json
  c07/c07-04-producer-gb-hemerdon.json
  # The demo bundle keeps the 10 Dec file under the old id: its C-05 list still uses that id. Credibl renamed it cn-xingluokeng on 23 Dec;
  # the replay copy under the new id is made by sync-credibl-backend-samples.sh. Do not touch the bundled samples.
  c07/c07-04-producer-cn-xinglukeng.json
  c07/c07-02-country-CN.json
  c07/c07-02-country-RU.json
  c07/c07-02-country-KR.json
)

if [ ! -d "$SRC" ]; then
  echo "sync-credibl-samples: the sample folder is missing: $SRC" >&2
  echo "  It comes from the supplier's draft pack (docs/Credibl-10Dec). Put the pack there, or pass the folder as an argument." >&2
  exit 1
fi
mkdir -p "$DEST"
missing=0
for f in "${FILES[@]}"; do
  if [ -f "$SRC/$f" ]; then cmp -s "$SRC/$f" "$DEST/$(basename "$f")" 2>/dev/null || cp "$SRC/$f" "$DEST/$(basename "$f")"; else  # copy only a file that differs: a dev server watching this folder (the other lane) is not disturbed by a run that changed nothing
    echo "sync-credibl-samples: not in the pack: $f" >&2; missing=1; fi
done
[ "$missing" = 0 ] || exit 1
# drop copies no longer on the list, so the folder is exactly what the loaders use
for have in "$DEST"/*.json; do
  [ -e "$have" ] || continue
  keep=0; for f in "${FILES[@]}"; do [ "$(basename "$f")" = "$(basename "$have")" ] && keep=1; done
  [ "$keep" = 1 ] || rm -f "$have"
done
echo "sync-credibl-samples: ${#FILES[@]} files in $DEST"
