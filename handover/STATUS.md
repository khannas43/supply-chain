# Status at handover (20 Dec 2026)

## In one paragraph
The tungsten supply-chain risk MVP runs end to end on `main`: sign-in through Keycloak (five roles), Market overview, Requirement, Comparison (many suppliers), Decision pack, Risk event, Supply network, Source health, Light and Dark themes (Dark by default), and the globe sign-in page. Credibl, the data partner, is live in the sandbox for C-01 to C-05 and C-07. The full gate passes on `main` (pytest 730 passed, 1 skipped; every e2e suite green).

## Credibl products
| Product | What it feeds | State |
|---|---|---|
| C-01 Reference | countries, units, codes | Live (sandbox), reader built |
| C-02 Country supply | reserves, production, shares | Live (sandbox), reader built |
| C-03 Trade flows | imports and exports | Live (sandbox), reader built; 2025 not yet published (shown as not published, never 0) |
| C-04 Price references | price proxies, volatility | Live (sandbox), reader built; volatility window not yet published |
| C-05 Registry | facilities, sources, releases | Live (sandbox), reader built |
| C-07 Risk scores | country ratings and the Why panel | Live (sandbox), reader built; shape changed once on 20 Dec, final shape to be confirmed by Credibl |
| C-08 Export controls | export-control signal | Not delivered; screens say "Not available" |
| C-09 Sanctions lists | sanctions flag | Published by Credibl, no reader yet (API documents awaited); sources shown on Source health |
| C-10 Trade codes | HS code detail | Not delivered; trade-code view partly built |
| C-11 | | Not delivered |
| C-12 Hazards | site hazards | Published by Credibl, no reader yet (API documents awaited); sources shown on Source health |

The sandbox key is temporary. Production credentials, licences and the match method are still awaited from Credibl.

## How quality is kept
- `scripts/gate.sh <label>` runs pytest and every e2e suite (about 15 to 18 minutes). Every merge to `main` passed a full gate.
- Data rules are enforced by tests: sanctions are a flag, never a withhold; a missing figure is null with a reason, never 0; labels Real, Representative, Simulated and Sample are never mixed.
- See `handover/WORKING-RULES.md`.

## Not in the MVP yet
See `handover/BACKLOG.md`.
