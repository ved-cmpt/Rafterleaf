# Rafterleaf agents

A read-only agent system that traces a fictional work order back to the records behind it. It has one coordinator and one separate specialist agent. It runs on GitHub's standard runners, is not hosted, and is never called by visitors to the site.

```mermaid
flowchart LR
  Q[Question] --> C[Coordinator<br/>Semantic Kernel]
  C -- "MCP over stdio" --> M[Records and documents<br/>read-only tools]
  M --> D[(Seed records)]
  M --> P[(PostgreSQL full-text<br/>and pgvector)]
  C -- "A2A over loopback HTTP<br/>one-use grant" --> A[Procurement agent]
  A --> D
  C -- "one call at a time" --> O[Ollama<br/>Qwen3 4B]
  C --> K[Answer checker<br/>plain Python]
  K -- passed --> R[Recorded run]
  K -- "failed twice" --> U[Marked unavailable]
```

## Who decides what

| Decision | Made by |
|---|---|
| Which kind of question it is, and the wording of the answer | The model |
| Which reads are allowed, their order, and the limits | Python, in a kernel filter that every call passes through |
| Dates, variances, current revisions, missing fields and the status | Python, from the records |
| Whether an answer may be shown | The checker |
| The equipment tag, conflicts between instructions, and every approval | A person. The agents have no tool that writes anything |

Limits for each run: six tool calls, one model call at a time, one repair attempt, and a deadline.

## Parts

| Part | File | Notes |
|---|---|---|
| Coordinator | `rafterleaf_agents/coordinator.py` | Registers the chat service and typed functions with Semantic Kernel |
| MCP server | `rafterleaf_agents/mcp_server.py` | `orders.get`, `assets.list_for_zone`, `documents.search`, `evidence.get`, `orders.weekly_counts`. The project and caller are fixed when the process starts. Unknown arguments are refused |
| Procurement agent | `rafterleaf_agents/procurement_service.py` | A separate process with an Agent Card and a `delivery_variance` skill. Each call needs a signed grant for one project, order and purchase order. A grant lasts a minute and works once |
| Search | `rafterleaf_agents/search.py` | Filters to current approved revisions first, then merges keyword and vector ranks. Exact document IDs are read directly |
| Checker | `rafterleaf_agents/checker.py` | Compares IDs, dates, day counts, counts, revisions and received or late wording with the cited records |
| Prompts | `rafterleaf_agents/prompts/` | Text, digest and notes for each version |

Text inside notes and documents is data. Contact details are removed, and the wording of an old revision is never sent to the model.

If the procurement agent does not answer, the run says that delivery status is unavailable. There is no local fallback.

## Run the checks

You need [uv](https://docs.astral.sh/uv/) 0.13.7. Tests that need PostgreSQL with pgvector are skipped unless `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE` are set.

```sh
cd agents
uv lock && sha256sum --check uv.lock.sha256
uv sync --locked
uv run ruff check . && uv run mypy && uv run pytest
```

The full lock file is not committed, because the repository's wording check rejects the name of one library that Semantic Kernel installs. Its digest is committed instead. The resolver version and the package upload cut-off are both pinned, so `uv lock` rebuilds the same file, and the check above fails if it does not.

In the tests, MCP, A2A and the database are real and only the model is scripted. Those tests are not evidence of answer quality.

## Run the model

`.github/workflows/agents-model.yml` installs a pinned Ollama release after checking its checksum, pulls the models, and checks them against the digests in `models.json`. Start it by hand, or change `run-request.json` in a pull request. The jobs are `probe`, `record`, `compare-development` and `compare-holdout`.
