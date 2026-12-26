# Supply Chain Risk

Tungsten supply-chain risk MVP. The app maps a supply chain, scores suppliers against a shared taxonomy, records a buying decision, and keeps an audit trail. Credibl is the data partner: commodity reference, country supply, trade, prices, producer sites and country risk scores (draft v0.1). The client’s own quotes and settings sit beside those answers. Demo and replayed Credibl answers are labelled Sample or Simulated; only a live Credibl call is labelled Sandbox (or Production, once production credentials are in use; `CREDIBL_ENVIRONMENT`). Credibl World Monitor (C-07) scores show as bands only for every role until a display licence is confirmed (`C07_SHOW_NUMBERS`, off).

This repository is what a development team clones. Planning documents stay local (`docs/` is gitignored). Technical handover notes are in `handover/`.

## Prerequisites

- Docker Desktop (Compose v2). The API, worker, database and Keycloak run in containers. Python is not installed on the host; it lives in the images (`python:3.12-slim` for the API and worker).
- Node.js 22 and npm 10 (matches the web image). Needed for the Vite dev server (5180), the standalone demo (5190) and the Playwright suites. Chrome must be installed for the browser checks.

## Setup

```
git clone <this-repo>
cd Supply-chain
cp .env.example .env
```

Put the clone in a directory Docker Desktop can bind-mount. On a Mac that is under your home directory. A path such as `/tmp/...` is not shared, so Keycloak will not see `keycloak/supplychain-realm.json` and `keycloak-setup` will not see `setup.py`.

Fill `.env` (names only here; never commit the file):

- `POSTGRES_PASSWORD` — required; Compose will not start the database without it.
- `KEYCLOAK_ADMIN_PASSWORD` — Keycloak admin console.
- `DEMO_USER_PASSWORD` — first-time password for the seed users. After that, change passwords in Keycloak; setup never overwrites a password that was already set.
- `KEYCLOAK_ADMIN_CLIENT_SECRET` — confidential client the API uses to manage users. Placeholder in the example; set a real secret for this stack.
- Credibl live calls (optional): `CREDIBL_BASE_URL`, `CREDIBL_CLIENT_ID`, `CREDIBL_CLIENT_SECRET`, then `CREDIBL_MODE=http`. Leave them empty and `CREDIBL_MODE=off` until you mean to call Credibl.

Credibl sample answers and live fixtures are gitignored (they are Credibl’s data). A clone does not contain them. Get these folders from the owner and put them under `docs/` before the sync scripts or the gate will run:

- `docs/Credibl-10Dec` — draft sample answers, OpenAPI file, Postman collection
- `docs/Credibl-13Dec` — sandbox collection
- `docs/Credibl-20Dec-live` — captured live answers (`index.json` and page files)

Then:

```
scripts/sync-credibl-backend-samples.sh
scripts/sync-credibl-samples.sh
cd frontend && npm install && cd ..
cd e2e && npm install && cd ..
```

`frontend/node_modules` is required for `tsc`, Vite and the 5180/5190 servers. `e2e/node_modules` is required for the Playwright suites.

One-click account switching on the sign-in page, and the `login` browser suite, need a gitignored local file that holds the same first-time password as `DEMO_USER_PASSWORD` in `.env`. Ask the owner for that first-time password (it is not in git) and create `frontend/src/auth/demo-passwords.local.ts` with `export const DEMO_PASSWORD = "<that value>";`. Never commit it. Without the file, switching a signed-in user returns to the sign-in page with the name filled in.

Start the stack:

```
docker compose up -d --build
docker compose exec api alembic upgrade head
docker compose exec api python -m app.seed
```

A second clone on the same machine must use a different Compose project so it does not share the database volume, and must not bind the same host ports (the gate uses 5180, 5190, 8095, 8100 and 8180):

```
COMPOSE_PROJECT_NAME=supplychain-fresh docker compose up -d --build
```

Stop that clone with `COMPOSE_PROJECT_NAME=supplychain-fresh docker compose down -v`.

Replay Credibl samples (labelled Sample) after the sync scripts:

```
# CREDIBL_MODE=replay in .env, then:
docker compose up -d api worker
```

Open http://127.0.0.1:8095 and sign in. Keycloak (realm `supplychain`) is part of the stack. On first start it imports `keycloak/supplychain-realm.json`. The one-shot `keycloak-setup` service then sets a password for any seed user who has none, using `DEMO_USER_PASSWORD` from `.env`. Seed user names (not passwords) are in that realm file: `executive.viewer`, `risk.analyst.a`, `risk.analyst.b`, `procurement.manager`, `data.steward`, `platform.admin`, `tungsten.analyst`. Roles are `viewer`, `analyst`, `manager`, `steward`, `admin`. Passwords are never in git; they come from `.env` and then from Keycloak.

| Service | URL |
| --- | --- |
| Web (nginx + `/api`) | http://127.0.0.1:8095 |
| API docs | http://127.0.0.1:8100/api/docs |
| Keycloak admin | http://localhost:8180 (user `KEYCLOAK_ADMIN`) |
| PostgreSQL | `127.0.0.1:5442` |

Health: `curl http://127.0.0.1:8095/api/health`. Stop with `docker compose down` (`-v` also drops the database volume).

## Running

Story mode is not in the menu; open it at `/story`.

**Dev server (5180).** API in Docker, Vite on the host. Identity switch in the top bar (`?as=u-admin`). Local only; never on a network.

```
AUTH_MODE=dev TEST_ENDPOINTS=1 docker compose up -d --no-deps api
cd frontend && npm install && npm run dev    # http://127.0.0.1:5180
```

**Deployed web build (8095).** What `docker compose` serves. After frontend changes: `scripts/web-rebuild.sh` (rebuilds the web image only).

**Demo build (5190).** No API, no Docker. Data stays in the browser. Never calls Credibl.

```
cd frontend
npm install
npm run build:demo
npm run preview:demo    # http://127.0.0.1:5190
```

Persona picker on first visit. `e2e/standalone.mjs` blocks every `/api` request.

## Theme (Light, Dark, System)

The theme tokens (every colour in the app, as CSS variables) live at the top of `frontend/src/styles.css`: a light set on `:root`, and a dark set under `:root[data-theme='dark']`. To add a colour, add a token to both sets and use `var(--name)` everywhere else; never write a hex, `rgb()` or named colour in a screen, a component or the rest of the stylesheet. The theme suite (`e2e/theme.mjs`) scans for literal colours and fails on any it finds. The user's choice (Light, Dark or System) is kept in this browser only, under `proto.theme.v1`; `frontend/src/theme.ts` and the small script in `frontend/index.html` apply it.

## Credibl data

Live mode works against Credibl’s sandbox. `CREDIBL_MODE` in `.env`:

| Mode | What happens | Label on screen |
| --- | --- | --- |
| `off` | Nothing is fetched; Credibl sources are hidden | — |
| `mock` | A few invented answers in the real shape | Simulated |
| `replay` | Saved sample answers (needs the sync scripts above) | Sample |
| `http` | Credibl sandbox or production API. Needs base URL, client id and secret; sends nothing without them | Sandbox or Production |

Every product is off until its own switch is true (`CREDIBL_C01_ENABLED` … `CREDIBL_C07_ENABLED`). The health poll (`/v1/health`) is public and needs no secret. It may be on in this stack (`CREDIBL_HEALTH_ENABLED=true`) once live credentials are set. Tests and the gate keep it off. Demo builds (5190 and the single-file build) never call the network.

Owner lines for live sandbox running (names only; values stay in `.env`):

```
CREDIBL_MODE=http
CREDIBL_C01_ENABLED=true
CREDIBL_C02_ENABLED=true
CREDIBL_C03_ENABLED=true
CREDIBL_C04_ENABLED=true
CREDIBL_C05_ENABLED=true
CREDIBL_C07_ENABLED=true
CREDIBL_HEALTH_ENABLED=true
```

Also set `CREDIBL_BASE_URL`, `CREDIBL_CLIENT_ID` and `CREDIBL_CLIENT_SECRET`. Never commit them.

Going live: `handover/credibl-http.md`. First-live-call kit (one page of each delivered product, draft v0.1 contract checks, report under `docs/agent-reports/`):

```
docker compose run --rm --no-deps -u root -e CREDIBL_MODE=http -e PIP_DEFAULT_TIMEOUT=300 \
  -v "$PWD:/repo" -w /repo worker sh -c \
  "pip install -q -r backend/requirements-dev.txt && python3 scripts/credibl-first-live.py"
```

Capture live answers once as gitignored fixtures (`docs/Credibl-20Dec-live/`; never commit them):

```
docker compose run --rm --no-deps -u root -e CREDIBL_MODE=http -e PIP_DEFAULT_TIMEOUT=300 \
  -v "$PWD:/repo" -w /repo worker sh -c \
  "pip install -q -r backend/requirements-dev.txt && python3 scripts/credibl-capture-live.py"
```

Screens read stored answers from `/api/credibl/...`. If nothing is stored they say so and show no figure; they do not fall back to bundled samples.

After going live, with stored live answers and the API in `AUTH_MODE=dev`: `cd e2e && APP_URL=http://127.0.0.1:5180 node live-sweep.mjs`. It opens every menu route as analyst and as steward and fails on a page or console error. It is not part of the gate.

See `handover/CREDIBL.md`.

## Tests

The gate is `scripts/gate.sh <label>`. It is real: never skip, loosen or delete a check to make it pass. A full run writes `docs/gate-reports/<timestamp>-<label>.md` (one row per check) and a log. Exit code 0 only if every row passed. The gate talks to Compose and to ports 5180, 5190 and 8100; in a second clone export the same `COMPOSE_PROJECT_NAME` you used to start the stack, and stop any other stack using those ports.

- QUICK (tsc, Vite build, named suites only): `scripts/gate.sh <label> --suites "why credibl-read"`
- One agent, one gate: the lock is `/tmp/supplychain-gate.lock` so two worktrees cannot share the API and ports. Check `pgrep -f "gate.sh|e2e/"` before starting.
- While fixing, run only what failed. Dev suite: API in `AUTH_MODE=dev TEST_ENDPOINTS=1`, Vite on 5180, then `cd e2e && APP_URL=http://127.0.0.1:5180 node <suite>.mjs`. Demo suites: `GATE_DEMO_SUITES="<suite>" scripts/gate-demo.sh`. Backend: `docker compose run --rm --no-deps -T api-test python -m pytest -q` (or a single file).
- At most two full gates per task. If a suite passes alone but fails in the full gate, leftover state is the cause; fix that, never the check.

`e2e/` is Playwright against Chrome. Backend tests need the stack’s PostgreSQL (they create throwaway databases).

## Layout

| Path | Content |
| --- | --- |
| `frontend/` | React, TypeScript, Vite. Screens, prototype stores, Credibl data modules, demo builds |
| `backend/` | FastAPI, SQLAlchemy models, Alembic, Credibl connector, tests |
| `db/` | PostgreSQL 16 + PostGIS image |
| `e2e/` | Browser suites (Playwright) |
| `scripts/` | Gate, demo gate, web rebuild, Credibl sample sync, first live call, live capture |
| `keycloak/` | Realm `supplychain` (roles, clients, seed users) and setup |
| `handover/` | Architecture, database pointer, Credibl, working rules |
| `.env.example` | Settings names; copy to `.env` |

More: `handover/ARCHITECTURE.md`, `handover/WORKING-RULES.md`.
