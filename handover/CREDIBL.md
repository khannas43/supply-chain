# Credibl

Draft v0.1 connector in `backend/app/credibl/`. OAuth client credentials, envelope `data` / `meta` / `pagination`, `next_cursor` paging, figures as text parsed to Decimal. Demo builds (5190 and the single-file build) never call the network. Make no live call unless a brief says so.

Product table is `frontend/src/data/products.ts` (screens) and `backend/app/credibl/products.py` (polls). C-06 is not in either table.

## Products

| Id | Name | Status at `93b3efd` | Connector |
| --- | --- | --- | --- |
| C-01 | Commodity reference | Delivered, draft v0.1 | Polled (`CREDIBL_C01_ENABLED`) |
| C-02 | Country supply and reserves | Delivered, draft v0.1 | Polled |
| C-03 | Trade flows | Delivered, draft v0.1 | Polled |
| C-04 | Price references | Delivered, draft v0.1 | Polled |
| C-05 | Producer and asset registry | Delivered, draft v0.1 | Polled |
| C-07 | Country risk scores | Delivered, draft v0.1 | Polled; numbers withheld when the World Monitor licence tier does not allow them |
| C-08 | Export controls | Not delivered (expected Sprint 2) | No path in draft v0.1 |
| C-09 | Sanctions and matching | Not delivered (expected Sprint 2) | Source row only (`supported=False`); nothing reads it |
| C-10 | Tariffs and trade measures | Not delivered (expected Sprint 2) | No path in draft v0.1 |
| C-11 | Route and chokepoints | Not delivered (expected Sprint 2) | No path in draft v0.1 |
| C-12 | Site hazards | Not delivered (expected Sprint 2) | Source row only (`supported=False`) |
| health | Platform health | Public `/v1/health` | Polled only when `CREDIBL_HEALTH_ENABLED=true` |

## Connector and store

- Modes: see README (`off` / `mock` / `replay` / `http`). Labels: Simulated / Sample / Real.
- Every product is off until its own switch is true.
- `http` sends nothing without `CREDIBL_BASE_URL`, `CREDIBL_CLIENT_ID` and `CREDIBL_CLIENT_SECRET`. The secret is never in git, logs or this file.
- Worker polls enabled products. Unchanged payload → `last_checked_at` only. Changed payload → new `credibl_response` row; earlier versions stay.
- Screens read `/api/credibl/...`. Empty store: no figure, no fallback to bundled samples.
- Replay needs `scripts/sync-credibl-backend-samples.sh` (and the frontend sync script for 5190). Sample files live under gitignored `docs/` and are copied into ignored `backend/seed/credibl-samples/` and `frontend/src/data/credibl/samples/`.

## Going live

Follow `handover/credibl-http.md` (copy of the internal runbook). First-live-call kit: `scripts/credibl-first-live.py` in the worker image with test packages (command in that file and in the README). Keep `CREDIBL_HEALTH_ENABLED=false` until asked.

## Still awaited from Credibl

- **C-08 to C-12** delivered (C-09 / C-12 have a source row only; C-08, C-10, C-11 have none).
- **Match method** for linking client candidates to the C-05 registry and for C-09 sanctions matching. Today a candidate links only on a genuine name and country match; none of the seeded candidates match.
- **Licences** for display and export (data rights, World Monitor tier, owner-name display). Until confirmed: unconfirmed items are flagged and withheld from exports; C-07 numbers may be withheld by licence tier. See `frontend/src/prototype/licence.ts` and the readiness list (`rights`, `rmi`).
