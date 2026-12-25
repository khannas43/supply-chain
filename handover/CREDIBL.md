# Credibl

Draft v0.1 connector in `backend/app/credibl/`. OAuth client credentials, envelope `data` / `meta` / `pagination`, `next_cursor` paging, figures as text parsed to Decimal. Demo builds (5190 and the single-file build) never call the network. Make no live call unless a brief says so.

Product table is `frontend/src/data/products.ts` (screens) and `backend/app/credibl/products.py` (polls). C-06 is not in either table.

## Products

| Id | Name | Status | Connector |
| --- | --- | --- | --- |
| C-01 | Commodity reference | Live in the sandbox; reader built | Polled (`CREDIBL_C01_ENABLED`) |
| C-02 | Country supply and reserves | Live in the sandbox; reader built | Polled |
| C-03 | Trade flows | Live in the sandbox; reader built: asked with no year, so the newest is shown (2024 on 25 Dec); partner lists capped at 250 requests (largest importers covering 95% of imports); an unpublished figure shows its reason, never 0 | Polled |
| C-04 | Price references | Live in the sandbox; reader built (volatility window not yet published) | Polled |
| C-05 | Producer and asset registry | Live in the sandbox; reader built | Polled |
| C-07 | Country risk scores | Live in the sandbox; reader built (shape changed 20 Dec; final shape to be confirmed) | Polled; numbers withheld when the World Monitor licence tier does not allow them |
| C-08 | Export controls | Not delivered | No path in draft v0.1 |
| C-09 | Sanctions and matching | Published by Credibl; no reader yet (API documents awaited); sources on Source health | Source row only (`supported=False`) |
| C-10 | Tariffs and trade measures | Not delivered | No path in draft v0.1 |
| C-11 | Route and chokepoints | Not delivered | No path in draft v0.1 |
| C-12 | Site hazards | Published by Credibl; no reader yet (API documents awaited); sources on Source health | Source row only (`supported=False`) |
| health | Platform health | Public `/v1/health` | Polled when `CREDIBL_HEALTH_ENABLED=true` (may be on in this stack) |

## Connector and store

- Modes: see README (`off` / `mock` / `replay` / `http`). Labels: Simulated / Sample / Sandbox (or Production).
- Every product is off until its own switch is true.
- `http` sends nothing without `CREDIBL_BASE_URL`, `CREDIBL_CLIENT_ID` and `CREDIBL_CLIENT_SECRET`. The secret is never in git, logs or this file. Live mode works with the sandbox.
- Worker polls enabled products. Unchanged payload → `last_checked_at` only. Changed payload → new `credibl_response` row; earlier versions stay.
- Screens read `/api/credibl/...`. Empty store: no figure, no fallback to bundled samples.
- Replay needs `scripts/sync-credibl-backend-samples.sh` (and the frontend sync script for 5190). Sample files live under gitignored `docs/` (`Credibl-10Dec`, `Credibl-13Dec`, `Credibl-20Dec-live`) and are copied into ignored `backend/seed/credibl-samples/` and `frontend/src/data/credibl/samples/`. Get those folders from the owner; do not commit them.

## Going live

Follow `handover/credibl-http.md`. Owner lines (names only): `CREDIBL_MODE=http`, `CREDIBL_C01_ENABLED` through `CREDIBL_C07_ENABLED=true`, `CREDIBL_HEALTH_ENABLED=true`. First-live-call kit: `scripts/credibl-first-live.py`. Capture live answers once as gitignored fixtures: `scripts/credibl-capture-live.py` (writes `docs/Credibl-20Dec-live/`).

## Still awaited from Credibl

- **C-08, C-10, C-11** delivered.
- **Readers** for published C-09 and C-12 (API documents).
- **Match method** for linking client candidates to the C-05 registry and for C-09 sanctions matching.
- **Licences** for display and export (data rights, World Monitor tier, owner-name display). Until confirmed: unconfirmed items are flagged and withheld from exports; C-07 numbers may be withheld by licence tier.
- **Production credentials** (the sandbox key is temporary) and confirmation that the C-07 shape is final.
