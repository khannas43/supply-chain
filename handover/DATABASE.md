# Database

PostgreSQL 16 with PostGIS (`db/` image). Host port 5442 (`127.0.0.1`). Application schema is Alembic (`backend/alembic/versions/`, head `0013_credibl_wave1` at `93b3efd`), not the PostGIS init script.

Copy of the design pack as of 19 Dec 2026 (our extract, not a client file):

| File | What it is |
| --- | --- |
| `handover/db/Database-Design-19Dec26.docx` | Table-by-table design note |
| `handover/db/schema-extract-19Dec26.json` | Machine-readable column list from that date |

Models: `backend/app/models.py`. Credibl answers: `credibl_response` (raw envelope, mode, checksum, dataset version) and `credibl_figure` (extracted values; missing is null with a reason). Audit: append-only, hash chain (`prev_hash` / `hash`).

After `docker compose up`: `alembic upgrade head`, then `python -m app.seed`.
