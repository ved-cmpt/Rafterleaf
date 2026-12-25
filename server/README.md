# Rafterleaf API

Work orders, the records behind them, and supervisor review. Python, FastAPI and PostgreSQL. All data is fictional, and no AI is used here.

## Run it

You need [uv](https://docs.astral.sh/uv/) and a PostgreSQL 18 server. From `server/`:

```sh
docker run -d --name rafterleaf-db -p 5436:5432 -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=rafterleaf postgres:18-alpine
uv sync
uv run alembic upgrade head
uv run python -m rafterleaf_api.seed     # safe to run again
RAFTERLEAF_HOST=127.0.0.1 uv run python -m rafterleaf_api.start   # http://127.0.0.1:8020
```

The database settings default to that container: host `127.0.0.1`, port `5436`, user `postgres`, database `rafterleaf`.

`live_test_api.py` serves the API on a fresh database for the website's live-mode browser tests. Run those from the repository root with `npm run test:live`.

`sh check.sh` runs lint, format, types and every test group side by side. The tests need the PostgreSQL server; each group makes and removes its own database. After changing a route, run `uv run python -m rafterleaf_api.openapi` to update `openapi.json`, then `npm run api:types` in the repository root to update the website's types.

## Where things are

| File | What it holds |
|---|---|
| `rafterleaf_api/rules.py` | Variance, current revision, conflicts, missing fields, source keys. No database or web code. |
| `rafterleaf_api/findings.py` | What the records say about one order, with a source for each claim |
| `rafterleaf_api/access.py` | Demo sessions, roles and history |
| `rafterleaf_api/followups.py` | Draft, submit, approve or return |
| `rafterleaf_api/delivery.py` | Hands an approval to the business service |
| `rafterleaf_api/importing.py` | Local import of CSV, XLSX and PDF files |
| `business_service/` | A separate small app that stands in for that service, for tests |

## Using it from a website

1. `POST /api/v1/demo/sessions` returns a token. Send it as `Authorization: Bearer …`. No cookies are used, because the website and API have different addresses.
2. `PUT /api/v1/session/persona` with `{"personId": "cy-jo"}` switches between Alex (coordinator), Jo (supervisor) and Sam (auditor).
3. Each visitor has a separate workspace for two hours. After that the API answers 401, and the website offers a new one or its built-in demo.

The project and role come from the database on every request. Anything the browser says about them is ignored.

Every error looks like this, and `traceId` is also in the `X-Trace-Id` header:

```json
{ "code": "stale_version", "message": "…", "traceId": "…", "fields": [] }
```

| Status | When |
|---|---|
| 401 | No token, or the session has ended |
| 403 | The role may not do this, or it is the person's own follow-up |
| 404 | No such record in this project, including records of other projects |
| 409 | A stale version, a locked follow-up, or a source record that changed after submission |
| 413, 422, 429 | Too large, not valid, too many requests |
| 503 | The database is not reachable, or the demo is full |

## How the review stays safe

- A submitted version cannot be edited. Database triggers refuse changes to versions, decisions and history.
- The source values are saved with each submission. If one changes, approval is refused, and `evidenceChanges` lists the old and new values. The supervisor returns it and the coordinator submits a new version.
- The decision and one outbox record are saved in one transaction.
- Delivery uses one fixed key and at most three automatic tries. Before each retry it looks for a follow-up already saved under that key, so a lost reply does not create a second one. A supervisor can then ask for one more try at a time.

## Importing files

This works only from the command line on your own computer. The API has no upload route, and the command stops on Render.

```sh
uv run python -m rafterleaf_api.importing deliveries deliveries.xlsx
uv run python -m rafterleaf_api.importing orders orders.csv
uv run python -m rafterleaf_api.importing document rc-07.pdf --id RC-07 --title "Receiving procedure" --revision 4
```

- Column names are the same as in `data/seed.json`. A sheet must be the whole sheet, because the row is part of a source key.
- Every bad cell is listed with its row and column. If anything is wrong, nothing is saved.
- Formulas are refused, not calculated. Workbooks with macros, protected PDFs and scanned pages are refused too.
- Limits: 1 MB and 2,000 rows for a sheet, 2 MB and 50 pages for a PDF.
- Running the seed command again puts the shared records back.

If `RAFTERLEAF_BLOB_URL`, `RAFTERLEAF_BLOB_ACCOUNT` and `RAFTERLEAF_BLOB_KEY` are set, the original file is kept through the Azure Blob Storage SDK. This is tested against the free Azurite emulator on port 10010. It has not been run on Azure.

## Measured

`load_test.py` sends 100 reads, 10 at a time, then completes one review. December 25, 2026:

| Where | Median | 95th | Slowest | Failed | Peak memory |
|---|---|---|---|---|---|
| Image with a 512 MB limit, GitHub runner, Linux, 4 processors | 62 ms | 98 ms | 139 ms | 0 | 75 MB |
| Windows laptop, 12 logical processors, 16 GB, without the image | 51 ms | 93 ms | 113 ms | 0 | 100 MB |

The database was on the same computer both times. Render and Neon will be slower, above all on the first request after sleeping.

## Hosting on Render and Neon

The API runs at https://rafterleaf-api.onrender.com, on a free Render web service with a free Neon database. It sleeps after 15 minutes without a request, so the first answer after that can take about a minute. These are the settings, for setting it up again.

**Neon:** create a project with PostgreSQL 18 in the region nearest to the Render service. Copy the host, database, user and password.

**Render web service**

| Setting | Value |
|---|---|
| Name | `rafterleaf-api` |
| Language | Docker |
| Branch | `main` |
| Root Directory | leave empty |
| Dockerfile Path | `./server/Dockerfile` |
| Docker Build Context Directory | `.` |
| Docker Command, Pre-Deploy Command | leave empty |
| Instance Type | Free |
| Health Check Path | `/health/live` |
| Build Filters, Included Paths | `server/**`, `data/**` |

Do not use `/health/ready` as the health check. It asks the database, so regular checks would stop the free database from sleeping.

| Environment variable | Value |
|---|---|
| `PORT` | `10000` |
| `PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | From Neon, each on its own |
| `PGPORT` | `5432` |
| `PGSSLMODE` | `require` |
| `RAFTERLEAF_ALLOWED_ORIGINS` | `https://rafterleaf.onrender.com` |
| `RAFTERLEAF_VISITOR_KEY` | Any long random value, using Render's Generate button |
| `RAFTERLEAF_CLIENT_IP_HEADER` | `CF-Connecting-IP`, after the check below |
| `RAFTERLEAF_BUSINESS_URL` | Leave out. Approvals then show the delivery status `not_connected`. |

The container migrates the database and loads `data/seed.json` each time it starts, then serves with one worker and at most five database connections. If the database cannot be reached, it starts anyway and answers 503 until the next restart finds it. The website keeps its built-in demo for that case.

**Not done yet: check the visitor address on the hosted service.** Limits for each visitor need the real address, and Render's documentation does not promise which header has it. `X-Forwarded-For` can be faked by the visitor, so it is not used. Send a request with a made-up `CF-Connecting-IP` and confirm that the limit still follows the real address. If it does not, leave the variable out. The limits for everyone together (600 requests a minute and 200 live workspaces) work either way.
