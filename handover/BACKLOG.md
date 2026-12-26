# Backlog for the development team (25 Dec 2026)

Priority: **P1** before any client use, **P2** before UAT, **P3** later.

| # | Item | Priority | Depends on | Notes |
|---|---|---|---|---|
| 1 | Secret scan of the full git history, and rotate anything found, including the database password and the Credibl sandbox key | P1 | none | The repository was public for a time. Run a history scanner (for example gitleaks) before inviting more people. |
| 2 | Credibl production credentials | P1 | Credibl, UAT sign-off | Credibl opens production only after UAT sign-off, with separate credentials. Keys only in `.env`. Set `CREDIBL_ENVIRONMENT=production`; labels then read Production. |
| 5 | Reader for C-10 tariffs (duties in landed cost) | P2 | Credibl delivery (target 28 Dec) | Screens show Not available until then. |
| 7 | C-07 numbers, if Credibl grants a display licence | P3 | Credibl | Bands only for now; `C07_SHOW_NUMBERS` stays false. |
| 8 | UAT: run the 90 cases (UAT workbook v0.3), fix findings | P2 | items 1 and 2 | Test cases kept by the owner. Confirm with the client before UAT that real supplier names may be sent to Credibl for matching. |
| 9 | Demo path and talking points | P2 | UAT | Owner-led. |
| 11 | `e2e/roles.mjs` has a stale /network expectation and is not in the gate | P3 | none | Fix the expectation and add it to the gate, or remove it. |
| 12 | Single-file demo build | P3 | none | Branch archived as tag `archive/feat/single-file-demo`. |
| 13 | Hide the demo-accounts list in production | P3 | owner decision | Visible behind a setting for now, by the owner's choice. |
| 14 | Production deployment (hosting, TLS, backups, monitoring, Keycloak hardening) | P3 | items 1 to 3 | The development environment on GCP is being set up with the IIP team. |
| 15 | Wheat as a second commodity (Credibl reference, supply, trade and prices are on the sandbox; no registry) | Phase 2 | none | |
| 16 | Client-facing documents | P3 | UAT | Kept outside the repository. |
| 17 | Count single GET reads against the 600-a-minute budget | P3 | none | Today only batch (POST) calls spend the budget; a full poll is 66 calls, worst case 2,400, so there is room (see handover/credibl-http.md). |
| 18 | Alert badge in the menu for Data Steward and Platform Admin (email alerts are Phase 2) | P3 | none | Source health already shows the alert card; this adds a badge on the menu entry. |
| 19 | Product documents for C-08, C-11 and C-12 from Credibl; check the readers against them | P2 | Credibl, through the client | The readers are built from the public OpenAPI file and captured answers. |
| 20 | Deadlock seen while sample answers are seeded and the worker polls at the same time | P3 | none | Development and demo only: sample seeding does not run on the sandbox or in production. |
| 21 | Source health: the C-03 usual-delay figure sits awkwardly inside its sentence | P3 | none | Screen review, 26 Dec. |
| 22 | Supply network: the page description is cut off with "..." | P3 | none | Screen review, 26 Dec. |
| 23 | Market overview: the strip note says "real figures" while the label reads Sample (replay) | P3 | none | Screen review, 26 Dec. |
| 24 | Data review: seeded registry matches say "Credibl returned candidates"; they are invented (marked stand-in above) | P3 | none | Screen review, 26 Dec. |
