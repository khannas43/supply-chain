# Backlog for the development team (20 Dec 2026)

Priority: **P1** before any client use, **P2** before UAT, **P3** later.

| # | Item | Priority | Depends on | Notes |
|---|---|---|---|---|
| 1 | Secret scan of the full git history, and rotate anything found | P1 | none | The repository was public for a time. Run a history scanner (for example gitleaks) before inviting more people. |
| 2 | Credibl production credentials and key rotation | P1 | Credibl | The sandbox key is temporary. Keep keys only in `.env`, never in code or docs. |
| 3 | Credibl hardening | P1 | none | Retries with back-off, rate limits, alerting when a product goes stale, contract checks on every live answer. |
| 4 | Confirm the C-07 shape is final and take the updated OpenAPI file | P1 | Credibl | Shape changed on 20 Dec; parsers accept the live shape. |
| 5 | Readers for C-09 (sanctions) and C-12 (hazards) | P2 | Credibl API documents | Both are published; Source health already shows their sources. |
| 6 | Readers for C-08, C-10, C-11 | P2 | Credibl delivery | Screens already show "Not available" with a reason. |
| 7 | Match method and licence tiers from Credibl | P2 | Credibl | C-07 numbers show only to steward and admin unless the licence tier is business. |
| 8 | UAT: run the 64 cases, fix findings | P2 | items 1 to 4 | Test cases kept by the owner (UAT workbook). |
| 9 | Demo path and talking points | P2 | UAT | Owner-led. |
| 9a | Supplier assay on the Requirement screen | P2 | none | Conversions and landed cost would use the assay the buyer enters; today they use the 0.885 minimum specification, labelled as the minimum (23 Dec). |
| 10 | Single-file demo build | P3 | none | Branch archived as tag `archive/feat/single-file-demo`. |
| 11 | Hide the demo-accounts list in production | P3 | owner decision | Visible behind a setting for now, by the owner's choice. |
| 12 | Production deployment (hosting, TLS, backups, monitoring, Keycloak hardening) | P3 | items 1 to 3 | Today the app runs on Docker Compose locally. |
| 13 | Client-facing documents | P3 | UAT | Kept outside the repository. |
