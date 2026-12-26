# Rafterleaf

Rafterleaf helps construction teams trace a work order back to the records behind it.

A work order is stuck. The reason is spread over a purchase order, a field note and a receiving procedure with an outdated copy still on file. Rafterleaf answers what is holding the order up, shows the exact row or clause behind each sentence, and says what the records do not show. If a detail is missing it asks a person. A second person then approves the follow-up or returns it with a reason.

| | |
|---|---|
| Website | https://rafterleaf.onrender.com |
| Recorded AI runs | https://rafterleaf.onrender.com/#/runs |
| API | https://rafterleaf-api.onrender.com/health/live (sleeps when idle, so the first answer can take about a minute) |

![Work order WO-1042: the short answer and its findings on the left, and the purchase order row behind it on the right](docs/images/work-order.png)

**Try it:** [open the demo](https://rafterleaf.onrender.com/#/overview). The overview lists what needs attention first. Open the late pump seal kit, confirm the equipment tag, send the request, then switch to the supervisor and decide. It takes about two minutes. `Ctrl K` finds any work order.

## What is real, recorded and simulated

| Part | What it is |
|---|---|
| Built-in demo | **Simulated.** Runs in the browser and calls no server. Fixed rules put the answers together from the sample records. Switching person, the changed date and the lost reply are simulations, and say so. |
| AI runs | **Recorded.** Real output from a small open model, made on GitHub's runners and shown unedited, each with a link to its public run. One of the four failed its first check and was repaired, and the page shows that. |
| Live server | **Real.** A Python API with a PostgreSQL database. Each visitor gets a separate workspace for two hours. The server decides what each person may do. It runs no AI model. |
| Records | **Fictional.** Ten work orders, eight deliveries, nine assets, six field notes and six document revisions. Nobody is ever contacted. |

Four guided questions show four kinds of result: a missing detail, an answer from the current revision, two instructions that disagree, and a date no record gives.

![A recorded AI run with its failed check](docs/images/ai-run.png)

## How it fits together

```mermaid
flowchart LR
  V[Visitor] --> W[Website<br/>React, Render static site]
  W -- "only after choosing<br/>Go live" --> A[API<br/>FastAPI, Render]
  A --> D[(PostgreSQL<br/>Neon)]
  subgraph GitHub runners only
    C[Coordinator<br/>Semantic Kernel] -- MCP --> R[Record tools]
    C -- A2A --> P[Procurement agent]
    C --> M[Qwen3 4B<br/>through Ollama]
    C --> K[Answer checker]
  end
  K -- "data/runs/*.json" --> W
```

In the agent system, Python reads the records and decides dates, statuses and permissions. The model picks the kind of question and words the answer. A checker withholds answers that do not match the records.

| Part | Technology | Details |
|---|---|---|
| `apps/web` | React, TypeScript, Vite | API types are generated from `server/openapi.json` |
| `server` | Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL | [server/README.md](server/README.md) |
| `agents` | Semantic Kernel, MCP, A2A, pgvector, Ollama | [agents/README.md](agents/README.md) |
| `data` | Shared sample records and the recorded runs | Used by all three |

![An approved follow-up on the live server](docs/images/live-review.png)

## Run it

The website needs only Node 22.12 or newer:

```sh
npm ci
npm run demo
```

It uses the built-in demo. The hosted API accepts browser requests only from the hosted website, so to use live mode on your own computer, start the API as described in [server/README.md](server/README.md), then:

```sh
VITE_API_URL=http://127.0.0.1:8020 npm run demo
```

Start the API with `RAFTERLEAF_ALLOWED_ORIGINS=http://127.0.0.1:5173`, so that it accepts this address.

## Test it

| Command | What it checks | Needs |
|---|---|---|
| `npm run check:public` | API types, code types, lint, unit tests, build, and a scan for secrets and test-only data | Node |
| `npm run test:e2e` | Browser tests of the built-in demo, AI runs and live-server failures. Build first | Chromium (`npx playwright install chromium`) |
| `npm run test:live` | Browser tests against the real API and database | Chromium, uv, PostgreSQL 18 |
| `sh server/check.sh` | API lint, types and tests | uv, PostgreSQL 18 |
| `uv run pytest` in `agents/` | Agent tests with a scripted model | uv, PostgreSQL with pgvector for all of them |

GitHub runs all of these. [docs/TESTING.md](docs/TESTING.md) lists each acceptance check with its result and proof.

## Prompt comparison

Two versions of the answer prompt were run on 24 fictional cases with the same model. Twelve cases were used for tuning. The other twelve were held back and run once.

| Measure | Development v1 | Development v2 | Held back v1 | Held back v2 |
|---|---|---|---|---|
| Cases with the right status | 12 of 12 | 12 of 12 | 12 of 12 | 11 of 12 |
| Expected facts shown | 23 of 23 | 23 of 23 | 22 of 22 | 20 of 22 |
| First-draft claims that passed the checks | 24 of 24 | 24 of 24 | 24 of 25 | 23 of 25 |
| Answers withheld | 0 | 0 | 0 | 1 |

Version 1, the shorter prompt, was kept. The gap is one case, so it shows that version 2 did not help here, not that version 1 is better in general. Method, runs and one remaining problem are in [agents/README.md](agents/README.md#results).

## Known limits

- The live server and its database are on free plans. They sleep, and can pause at a monthly limit. The built-in demo keeps working.
- Approvals on the live server stop at the database. The delivery service that would receive them is used only in tests, so their status is `not_connected`.
- The limit for each visitor on the hosted API depends on an address check that has not been done yet.
- The live server searches by keyword. Vector search is only in the agent system.
- The AI scores come from automatic checks that one person wrote. Nobody independent has reviewed them.
- The simulated date change, the lost reply and the CSV report exist only in the built-in demo.

## Licence

MIT. The bundled Red Hat Display and Red Hat Text typefaces are under the SIL Open Font License 1.1, and the Lucide icons are under the ISC License.
