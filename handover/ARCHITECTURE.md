# Architecture

Tungsten supply-chain risk MVP at `93b3efd` (same tip as `main` when this note was written). Compose project name `supplychain`. Every host port binds to `127.0.0.1`.

## Services

| Service | Image / build | Role |
| --- | --- | --- |
| `db` | `db/` → PostgreSQL 16 + PostGIS | Application data. Volume `pgdata`. Host port `DB_PORT` (5442). Init enables PostGIS only; schema comes from Alembic. |
| `api` | `backend/` target `runtime`, Python 3.12 | FastAPI. Host port `API_PORT` (8100) inside the network; browsers use nginx on 8095. Lifespan ingests Credibl replay samples when `CREDIBL_SEED_ON_START` is true. It does not run migrations or seed. |
| `api-test` | same Dockerfile, target `test`, profile `test` | pytest with source mounted. |
| `worker` | same image as `api` | Outbox consumer: parse, validate, score, alert. Credibl polls in `http` / `replay` / `mock` when products are enabled. |
| `keycloak` | `quay.io/keycloak/keycloak:26.0` | Realm `supplychain` imported from `keycloak/supplychain-realm.json` on first start. Host `8180`. Theme in `keycloak/themes/supplychain`. |
| `keycloak-setup` | `python:3.12-slim`, one-shot | Sets `DEMO_USER_PASSWORD` for any seed user who has none. Never overwrites a password that was already set. |
| `web` | `frontend/` → Node 22 build, nginx 1.27 | Static SPA and `/api` proxy to the API. Host port `WEB_PORT` (8095). |

Volumes: `pgdata`, `evidence` (`EVIDENCE_DIR`), `keycloak_data`.

First-time data: `docker compose exec api alembic upgrade head` then `docker compose exec api python -m app.seed`.

## Frontend (`frontend/`)

Story mode is not in the menu; open it at `/story`.

React 18, TypeScript, Vite 5.

| Path | What it is |
| --- | --- |
| `src/screens/` | One component per screen, plus `registry.ts` (ids, paths, labels) and `Guard.tsx`. |
| `src/prototype/` | Stores and rules. Exported hooks and functions are the screen contract. On 5180 they talk to the API; the 5190 demo keeps the same signatures and writes to `localStorage`. |
| `src/data/` | Shared types, product table (`products.ts`), figure helpers, Credibl adapters under `src/data/credibl/`. |
| `src/auth/` | Roles (`viewer`, `analyst`, `manager`, `steward`, `admin` — do not invent others), Keycloak session, demo user names. Passwords are not in git. |
| `src/api/` | HTTP client, standalone flag. |
| `src/components/` | Chrome, sign-in card, landing globe. |

**Builds**

- `npm run dev` — Vite on 5180 (`127.0.0.1`).
- `npm run build` — production assets for the nginx image (8095). Rebuild with `scripts/web-rebuild.sh`.
- `npm run build:demo` / `preview:demo` — 5190. No API. Persona picker. `e2e/standalone.mjs` blocks `/api`.

## Backend (`backend/`)

| Path | What it is |
| --- | --- |
| `app/main.py` | FastAPI app, health, router mount, lifespan. |
| `app/routers/` | One module per area (workspace, network, quotes, decision, credibl, access, audit, …). `testreset` only when `TEST_ENDPOINTS=1`. |
| `app/auth.py` | Roles mirrored from `frontend/src/auth/roles.ts`. `AUTH_MODE=keycloak` requires a token; `dev` reads `X-Actor-*`. |
| `app/credibl/` | Draft v0.1 connector: OAuth client credentials, `data` / `meta` / `pagination`, `next_cursor`, figures as text parsed to Decimal. |
| `app/models.py` | SQLAlchemy models, including `credibl_response` and `credibl_figure`. |
| `alembic/` | Migrations `0001` … `0013` (Wave 1 Credibl store). |
| `app/seed.py` | Demo workspace data after migrate. |
| `tests/` | pytest. Needs the Compose database. |

The server enforces role, customer and commodity scope on every request. A refusal is 403 and an audit event. Audit is append-only (hash chain; verify endpoint). Every score stores the rule version that produced it.

## Credibl data flow

1. **Connector** (`app/credibl/client.py`, `poll.py`, `factory.py`) talks to Credibl or to saved samples, according to `CREDIBL_MODE`.
2. **Store:** each answer is kept byte-for-byte in the evidence volume. `credibl_response` records product, path, params, mode, checksum, dataset version. `credibl_figure` holds extracted figures (`value_text` plus optional `value_num`; a missing figure is null with a reason, never 0). An unchanged answer only updates `last_checked_at`.
3. **Read API** (`/api/credibl/answers`, `/api/credibl/figures`, …): role and commodity scoped. C-07 numbers are withheld when the licence tier does not allow them. Empty store → `No Credibl answer stored yet`; screens do not fall back to bundled files.
4. **Screens** read that API through `frontend/src/data/credibl/` and the prototype stores. Demo 5190 never calls the network.

Worker env in Compose carries the Credibl switches; the API service currently interpolates mode, base URL, health switch and seed-on-start (replay ingest). Product polls run in the worker.

## Sign-in

Keycloak realm `supplychain`. The web app uses the **password grant** against the token endpoint (`grant_type=password`, public client) and stores the same session the redirect flow would. `oidc-client-ts` is present for that session.

Roles: `viewer`, `analyst`, `manager`, `steward`, `admin`. Screen access and capabilities live in `frontend/src/auth/roles.ts` and `backend/app/auth.py`. Entitlement (role, customer, commodity, account enabled) is stored in the app and checked in the API; `KEYCLOAK_ADMIN_MODE=http` also syncs user writes to Keycloak.

Seed usernames (not passwords): `executive.viewer`, `risk.analyst.a`, `risk.analyst.b`, `procurement.manager`, `data.steward`, `platform.admin`, `tungsten.analyst`. Passwords come from `.env` (`DEMO_USER_PASSWORD`) on first setup, then from Keycloak.

`AUTH_MODE=dev` is local only (identity switch, `?as=u-admin`). Never on a network.

## Data labels

| Label | Meaning |
| --- | --- |
| **Sandbox** | Live Credibl answers (`CREDIBL_MODE=http`) while `CREDIBL_ENVIRONMENT=sandbox` (the default). |
| **Production** | The same, once production credentials are in use (`CREDIBL_ENVIRONMENT=production`). Opens after UAT sign-off. |
| **Sample** | Replayed or bundled Credibl answers. Never labelled Sandbox or Production. |
| **Simulated** | Invented mock answers, or in-app simulations (risk event, stress test). |
| **Representative** | Invented client-shaped records (candidates, quotes, network links). No real source, date, licence or credit. |

Sanctions are a flag, never a withhold. Quotes are USD. APT minimum specification 0.885 (Credibl C-01).
