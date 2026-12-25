# Status at handover (25 Dec 2026)

## In one paragraph
The tungsten supply-chain risk MVP runs end to end on `main`: sign-in through Keycloak (five roles), Market overview, Supplier dashboard (representative suppliers and Credibl's 9 real producers), Supplier profile, Requirement (with supplier assay), Data & quotes, Comparison (many suppliers), Stress test, Decision pack, Supply network with a company layer, Watchlist, Risk event, Data review, Supplier master, Source health with stale alerts, Commodity packs, Light and Dark themes (Dark by default) and the globe sign-in page. Every screen carries a data strip that says what it shows: Credibl Sandbox, Representative, Simulated, Client input or Computed. Credibl is connected on a temporary sandbox key for C-01 to C-05, C-07, C-08, C-09, C-11 and C-12; Credibl opens production only after UAT sign-off. The final full gate on `main` (`handover-final`, 25 Dec) passed every row, including the secret scan.

## Credibl products
| Product | Feeds | State |
|---|---|---|
| C-01 Reference | forms, units, codes, conversion | Connected (Sandbox) |
| C-02 Country supply | reserves, production, shares | Connected (Sandbox) |
| C-03 Trade flows | imports, exports, dependency | Connected (Sandbox); the newest year Credibl has (2024 on 25 Dec), all importers, partner lists for those covering 95% of imports |
| C-04 Price references | EU import proxies, trend only | Connected (Sandbox); APT and ferro-tungsten benchmarks listed without figures (licence needed) |
| C-05 Registry | sites, owners, products, Credibl producers on the dashboard | Connected (Sandbox) |
| C-07 Risk scores | bands, confidence, the Why panel | Connected (Sandbox); bands only for every role (Credibl, 22 Dec) |
| C-08 Export controls | export-risk column, Stress test evidence, profile line | Connected (Sandbox), built from Credibl's public OpenAPI file |
| C-09 Entities and sanctions | sanctions flag, supplier matching, Data review | Connected (Sandbox); a flag, never a removal; a name match needs a person |
| C-10 Tariffs | duties in landed cost | Not delivered by Credibl (target 28 Dec); screens show "Not delivered" |
| C-11 Sea routes | route column on Comparison | Connected (Sandbox), built from the OpenAPI file |
| C-12 Site hazards | profile table, network badge | Connected (Sandbox), built from the OpenAPI file |
| C-06 Change events | alerts | Phase 2; interim: a new C-05 publication version raises a watchlist notice |

Each product has its own switch in `.env` (`CREDIBL_C0x_ENABLED`, off by default). Credibl's product documents (23 Dec) cover C-01 to C-05, C-07 and C-09; the documents for C-08, C-11 and C-12 are awaited through the client.

## How quality is kept
- `scripts/gate.sh <label>` runs pytest and every e2e suite in two lanes (about 11 minutes). Every merge to `main` passed a full gate; `scripts/gate.sh --verify-merge <branch>` proves a merge is the code the gate tested. The gate always runs Credibl in replay, whatever `.env` says.
- `e2e/live-sweep.mjs` opens every screen on sandbox data after a merge.
- Data rules are enforced by tests: sanctions are a flag, never a withhold; a name alone never confirms a match; a missing figure is null with a reason, never 0; C-07 shows bands only; an issued pack never changes; data labels follow the data.
- The Credibl secret lives only in `.env` or a file under `secrets/` (ignored by git); the runbook `handover/credibl-http.md` covers a key swap with no outage.
- See `handover/WORKING-RULES.md`.

## Not in the MVP yet
See `handover/BACKLOG.md`.
