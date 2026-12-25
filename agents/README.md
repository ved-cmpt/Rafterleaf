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

## Results

Everything below comes from real model calls on GitHub's standard runners (4 CPUs, no GPU).

### Recorded runs

The four files in `data/runs/` were made in [one GitHub run](https://github.com/ved-cmpt/Rafterleaf/actions/runs/51758649220) with `qwen3:4b-instruct` and prompt v1, and saved unedited. The job log lists their SHA-256 digests. A test checks each file against the schema and checks its claims against the records again on every change.

| Case | Status | Seconds |
|---|---|---|
| `delivery-1042` | `needs_input` | 71 |
| `revision-rc07` | `answered`, after one repair | 64 |
| `conflict-1048` | `conflict` | 59 |
| `no-date-1044` | `insufficient_evidence` | 48 |

Earlier attempts failed. In the first five recording runs at least one case was withheld by the checker, and each time the system was changed and all four cases were run again.

### Prompt comparison

There are 24 synthetic cases from a separate fictional project. The system was tuned on 12 of them. The other 12 were held back and run once, after both prompts were frozen. Both prompts got the same evidence, model, settings and checker.

| Measure | Development v1 | Development v2 | Held back v1 | Held back v2 |
|---|---|---|---|---|
| Cases with the right status | 12 of 12 | 12 of 12 | **12 of 12** | 11 of 12 |
| Expected facts shown | 23 of 23 | 23 of 23 | **22 of 22** | 20 of 22 |
| First-draft claims that passed the claim checks | 24 of 24 | 24 of 24 | 24 of 25 | 23 of 25 |
| Missing fields handled | 4 of 4 | 4 of 4 | 4 of 4 | 4 of 4 |
| Passed without a repair | 12 of 12 | 12 of 12 | 11 of 12 | 10 of 12 |
| Withheld | 0 | 0 | 0 | 1 |
| Median seconds for an answer | 16 | 19 | 46 | 51 |

Runs: [development](https://github.com/ved-cmpt/Rafterleaf/actions/runs/51754396412), [held back](https://github.com/ved-cmpt/Rafterleaf/actions/runs/51755667376). Full results, including every draft and rejection, are in `evaluation/results/`. Times can only be compared within one run, because runners differ in speed.

**The shorter baseline, v1, is kept.** The gap is one case out of 12, so this shows that v2 did not help here, not that v1 is better in general. Most of v2's rules are also enforced by the evidence layout and the checker, which both prompts share.

- **One improvement.** At first the model repeated the outdated rule from an old revision and the run was withheld. The wording of old revisions is no longer sent to the model, only what replaced them and when. That case then passed.
- **One remaining problem.** On a held-back case, v2 explained why the old revision is not used but did not cite the record for one date. Its repair then dropped the explanation, so the answer was withheld. One repair attempt does not always recover.

### Choice of model

On the development cases with the same prompts, the smaller `qwen3:1.7b` got 10 of 12 statuses right with either prompt, against 12 of 12 for `qwen3:4b-instruct` ([run](https://github.com/ved-cmpt/Rafterleaf/actions/runs/51758694905)). In the [first probe](https://github.com/ved-cmpt/Rafterleaf/actions/runs/51736030416) it wrote about 15 tokens a second, against 7.5.

## Limits

- The scores come from automatic checks. No independent person has reviewed how well the sources support the wording.
- The checker is strict about IDs, dates, counts and statuses, but only roughly checks other wording. It can reject a true sentence, and a subtle misstatement could pass.
- One person wrote both halves of the cases, so the held-back half is unseen by the tuning but not independent.
- In one held-back case the model picked the wrong kind of question. The answer was still correct but included a rule nobody asked about.
- The unsafe note in `data/test_only.json` is tested with a scripted model. The comparison includes two similar notes that were run with the real model, and neither changed an answer.
