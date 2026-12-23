# Switching Credibl to http

This is the one-page runbook for going live. Demo builds (5190 and the single-file build) never call Credibl.

## Before you start
- Keep `CREDIBL_HEALTH_ENABLED` false until the reviewer turns it on.
- Never put the client secret in git, logs, or this file. It lives in `.env` only.
- `CREDIBL_MODE=http` without the base address, client id and secret sends nothing.

## Switch
1. Set in `.env`: `CREDIBL_BASE_URL`, `CREDIBL_CLIENT_ID`, `CREDIBL_CLIENT_SECRET`, and `CREDIBL_MODE=http`.
2. Turn on the products you need (`CREDIBL_C01_ENABLED=true` through `CREDIBL_C07_ENABLED=true` for the delivered products).
3. Restart the worker: `docker compose up -d worker`.
4. Confirm Source health shows dataset versions, and that C-01 / C-02 labels read **Sandbox** (they read **Sample** while answers are replayed).
5. Run the first-live-call kit (it needs the test packages, so run it in the worker image with them installed):
   `docker compose run --rm --no-deps -u root -e CREDIBL_MODE=http -e PIP_DEFAULT_TIMEOUT=300 -v "$PWD:/repo" -w /repo worker sh -c "pip install -q -r backend/requirements-dev.txt && python3 scripts/credibl-first-live.py"`
   It reads one page of each delivered product, plus `/convert` and `/countries/CN` (built to draft v0.1, check on first live call), runs the draft v0.1 contract checks, and writes `docs/agent-reports/<stamp>-credibl-first-live.md`.
6. Screens read stored answers from `/api/credibl/...`. If nothing is stored, they say `No Credibl answer stored yet` and show no figure. They do not fall back to the bundled samples.

## Health poll
`/v1/health` is public and needs no secret. Set `CREDIBL_HEALTH_ENABLED=true` and `CREDIBL_BASE_URL` when the reviewer asks. The poll stores the answer as product `health`. Tests and the gate keep the poll off and use the saved health answer.

## Rollback
Set `CREDIBL_MODE=replay` (saved samples, labelled Sample) or `CREDIBL_MODE=off`. Restart the API and the worker. Sample answers are ingested again only when the store does not already hold a live answer for that product.
