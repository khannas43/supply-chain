# Working rules

How this repository is built. Cursor copies live in `.cursor/rules/`; this file is the tracked version for a development team.

## How work is run

- A reviewer writes each task as a brief in `docs/agent-tasks/` (that tree is gitignored). Do exactly what the brief scopes. If something outside it needs changing, stop and ask.
- If a brief says PLAN FIRST: write a plan report and change no code until the reviewer approves.
- Each task ends with a report in `docs/agent-reports/` using `docs/agent-reports/TEMPLATE.md`. The reviewer reads the file, not chat. Chat is a five-line summary and the report path.
- Work on the branch the brief names, cut from the commit it names.
- Small commits per slice. Do not push, open a PR, or merge into `main` unless the brief says so.

## The gate is real

- `scripts/gate.sh <label>` is the acceptance run. A failing run is real: never loosen, skip or delete a check to make it pass.
- If an expected number must change, put `CHANGED (expected, not loosened): <reason>` beside it and list it in the report.
- A full gate writes `docs/gate-reports/<timestamp>-<label>.md` (one row per check). Exit 0 only if every row passed.
- While fixing, run only what failed (one e2e file, `GATE_DEMO_SUITES`, or the pytest files you changed). Find the cause before the next run.
- The full gate runs once when every changed and failing suite already passes alone. At most two full gates per task. If the second still fails, stop and report each failing row with its cause or "cause not found".
- Never run two gates, or a gate and a suite, at the same time. They share the API, Vite, ports 5180 and 5190, and the test data. Before starting: `pgrep -f "gate.sh|e2e/"`. The lock file is `/tmp/supplychain-gate.lock` (shared across worktrees).
- A failing row is caused by the current change until shown otherwise. "Environmental", "flaky", "likely shutdown" and "harness success" are not causes.
- Forced failures: for each new rule a brief lists, break it on purpose, show the test goes red, restore the file, and record the file hash before and after.
- Do not rename screen wording, ids or settings unless the brief asks. Many suites check exact text and ids.
- Never run `scripts/web-rebuild.sh` unless the brief says so. For reviews, rebuild only the 5190 demo.

## Build-phase rules

- The React prototype is the approved UI. Do not change screen behaviour or copy unless the brief asks. Keep every store's exported function and hook signatures; only the backing (localStorage vs API) changes.
- `e2e/` is the acceptance tests (`menu`, `p1`, `p2`, `p3`, `p4`, `gaps`, `gap-closers`, `tables`, `journey`, `signin`, `login`, and later suites). Add a suite for new behaviour; never weaken an existing check.
- **Server enforces; the UI only reflects.** Role, customer and commodity scope on every request. Refusal is 403 plus an audit event.
- Audit is append-only. No UPDATE or DELETE on the audit table. Hash chain matches `frontend/src/prototype/audit.ts`. Provide a verify endpoint.
- Every score carries the rule version (settings snapshot and taxonomy version) that produced it.
- Roles: `viewer`, `analyst`, `manager`, `steward`, `admin` only (`frontend/src/auth/roles.ts`, `backend/app/auth.py`).
- Leave `docs/` and `.codex-design-build/` untouched except reports (`docs/agent-reports/`, `docs/gate-reports/`).

## Data rules

- Sanctions are a flag, never a withhold.
- A missing figure is null with a reason, never 0.
- Data labels: **Sandbox** (or **Production**), **Representative**, **Simulated**, and **Sample** for replayed Credibl answers (never Sandbox or Production).
- Quotes are in USD.
- APT minimum specification 0.885 (from Credibl C-01).

## Credibl

- Connector follows draft v0.1 (OAuth client credentials, `data` / `meta` / `pagination`, `next_cursor`, figures as text parsed to Decimal).
- No network call to Credibl unless the brief says so.
- Demo builds (5190 and the single-file build) never call the network.

## Secrets and confidentiality

- Never print, log, paste or commit a value from `.env`, a token, the Credibl secret or a demo password.
- Passwords come from `.env`. Do not touch `frontend/src/auth/demo-passwords.local.ts`.
- Never send the 5190 or 8095 builds outside the team (they can contain the demo sign-in password).
- Never name the consulting firm or any real client in code, comments, tests, commits or reports. Write "the client". Credibl may be named. "Tungsten" is a commodity.
