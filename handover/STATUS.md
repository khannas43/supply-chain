# Status at handover (24 Dec 2026)

## In one paragraph
The tungsten supply-chain risk MVP runs end to end on `main`: sign-in through Keycloak (five roles), Market overview, Supplier dashboard and profile, Requirement, Comparison (many suppliers), Stress test, Decision pack, Supply network with a company layer, Watchlist, Risk event, Data review, Supplier master, Source health, Light and Dark themes (Dark by default) and the globe sign-in page. Credibl, the data partner, is connected on a temporary sandbox key for C-01 to C-05, C-07 and C-09; the screens label this data **Sandbox**. Credibl opens production only after UAT sign-off, with a separate set of credentials. The full gate passes on `main`.

## Credibl products
| Product | Feeds | State |
|---|---|---|
| C-01 Reference | forms, units, codes, conversion | Connected (Sandbox) |
| C-02 Country supply | reserves, production, shares | Connected (Sandbox) |
| C-03 Trade flows | imports, exports, dependency | Connected (Sandbox); tungsten covers 2023 and 2024 (2025 shown as not yet published, never 0) |
| C-04 Price references | EU import proxies, trend only | Connected (Sandbox); APT and ferro-tungsten benchmarks listed without figures (licence needed) |
| C-05 Registry | sites, owners, products | Connected (Sandbox), v3 |
| C-07 Risk scores | bands and the Why panel | Connected (Sandbox); **bands only for every role** (Credibl, 22 Dec); confidence shown with missing indicators |
| C-08 Export controls | export-risk column, Stress test evidence | Published 21 Dec; reader in the next slice (`docs/agent-tasks/20261224-c08-c11-c12.md`) |
| C-09 Entities and sanctions | sanctions flag, supplier matching | Connected (Sandbox) 24 Dec; a flag, never a removal; a name match needs a person |
| C-10 Tariffs | duties in landed cost | Not published (Credibl target 28 Dec) |
| C-11 Sea routes | route column | Published 23 Dec; read-only column in the next slice |
| C-12 Site hazards | profile and network | Published 23 Dec; reader in the next slice |
| C-06 Change events | alerts | Phase 2; interim: a new C-05 publication version raises a watchlist notice |

Credibl's API documents (23 Dec) cover C-01 to C-05, C-07 and C-09. C-08, C-11 and C-12 are built from Credibl's public OpenAPI file until their documents arrive.

## How quality is kept
- `scripts/gate.sh <label>` runs pytest and every e2e suite. Every merge to `main` passed a full gate. The gate always runs Credibl in replay, whatever `.env` says.
- `e2e/live-sweep.mjs` opens every screen on sandbox data after a merge.
- Data rules are enforced by tests: sanctions are a flag, never a withhold; a name alone never confirms a match; a missing figure is null with a reason, never 0; C-07 shows bands only; labels Sandbox, Production, Sample, Representative and Simulated are never mixed.
- See `handover/WORKING-RULES.md`.

## Not in the MVP yet
See `handover/BACKLOG.md`.
