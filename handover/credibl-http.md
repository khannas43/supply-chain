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

## Swapping the client secret with no outage
The worker can read the secret from a file at each token request, so a new secret is picked up without a restart. Screens read stored answers, so they never wait on this. The test is `backend/tests/test_credibl_key_swap.py`.

One-time setup (before the first swap):
1. Put the secret in a file outside git, for example `./secrets/credibl_client_secret` (one line, mode 600), and add `./secrets` to `.gitignore`.
2. Mount it read-only into the worker in `docker-compose.override.yml`: `volumes: ["./secrets:/run/secrets:ro"]`.
3. Set `CREDIBL_CLIENT_SECRET_FILE=/run/secrets/credibl_client_secret` in `.env` (leave `CREDIBL_CLIENT_SECRET` empty) and run `docker compose up -d worker` once.

Each swap:
1. Ask Credibl for a second secret for the same client and confirm that the old one stays valid for an overlap (agree the length of it with them).
2. Write the new secret to the file: `printf '%s\n' "$NEW" > ./secrets/credibl_client_secret`. Do not paste it into a terminal log, a ticket or this repository. Do not restart anything.
3. The next token request uses it: within an hour (a token lasts an hour), or at once if Credibl has already retired the old one (the refused request is retried one time with the new secret).
4. Confirm: the worker log says "the client secret was swapped" and shows no error, and Source health shows no new failing source. The log never prints either secret.
5. Tell Credibl to retire the old secret only after step 4.
If something is wrong, put the old secret back in the file while it is still valid. A file that is missing or empty changes nothing: the secret in use is kept.

## How long a full poll takes (D-04)
Measured by `backend/tests/test_credibl_poll_timing.py` (25 Dec 2026, replay, no network): a full poll of every product sends 66 requests, which is 6.6 seconds at the supplier's limit of 600 calls a minute and about 66 seconds if each call took a pessimistic second one after another. The worst case, with every request in every live plan reading the client's cap of 50 pages, is 2,400 calls: 4 minutes at the limit. The shortest interval is 1,440 minutes (a day), so a poll uses well under 1% of it. The shared call budget meters only the batch (POST) calls; the single reads are not metered by us, and the supplier's own 429 answer is waited out. The numbers for the real sandbox come from the first-live kit; run the test again after any change to a plan.

## Health poll
`/v1/health` is public and needs no secret. Set `CREDIBL_HEALTH_ENABLED=true` and `CREDIBL_BASE_URL` when the reviewer asks. The poll stores the answer as product `health`. Tests and the gate keep the poll off and use the saved health answer.

## Rollback
Set `CREDIBL_MODE=replay` (saved samples, labelled Sample) or `CREDIBL_MODE=off`. Restart the API and the worker. Sample answers are ingested again only when the store does not already hold a live answer for that product.
