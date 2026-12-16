#!/usr/bin/env bash
# Rebuilds and restarts the web container only. The Credibl samples are copied in first (they are not committed, so the image build needs them).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
scripts/sync-credibl-samples.sh
docker compose build web
docker compose up -d --no-deps web
