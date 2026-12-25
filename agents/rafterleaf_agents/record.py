"""Run the four guided cases with the real model and save the results exactly as produced.

It refuses to start outside a GitHub run, so a local trial can never pass for a recorded run.
Usage: python -m rafterleaf_agents.record <model> <prompt version> <output folder>
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

from . import grants
from .clients import ProcurementClient, procurement_service, records_client
from .contract import validate_run
from .coordinator import Coordinator, Outcome
from .kernel import verify_model
from .records import Json, load_projects
from .search import build_index, embedder_from_environment
from .settings import DEFAULT_A2A_PORT, Session, data_files

CASES = {
    "delivery-1042": ("What is holding up WO-1042?", "needs_input"),
    "revision-rc07": ("What must a delivery follow-up include?", "answered"),
    "conflict-1048": ("Where should the spare seal kits for WO-1048 be stored?", "conflict"),
    "no-date-1044": ("When will the valve actuator for WO-1044 arrive?", "insufficient_evidence"),
}


@asynccontextmanager
async def running_system(session: Session, model: str) -> AsyncIterator[Coordinator]:
    """Start the MCP server and the A2A service, and connect a coordinator to both."""
    key = grants.new_key()
    project = load_projects(data_files())[session.project]
    async with (
        procurement_service(session, DEFAULT_A2A_PORT, key),
        records_client(session) as records,
    ):
        yield Coordinator(
            project, records, ProcurementClient(DEFAULT_A2A_PORT, key, session), model
        )


def as_run(case_id: str, outcome: Outcome, details: Json, duration_ms: int) -> Json:
    return {
        "schemaVersion": 1,
        "runId": f"{case_id}-{os.environ['GITHUB_RUN_ID']}-{os.environ['GITHUB_RUN_ATTEMPT']}",
        "caseId": case_id,
        "question": outcome.question,
        "orderId": outcome.order_id,
        "status": outcome.status,
        "claims": outcome.claims,
        "missingFields": outcome.missing_fields,
        "followUpQuestion": outcome.follow_up_question,
        "steps": [
            {"n": n, "kind": s.kind, "name": s.name, "outcome": s.outcome}
            | {"ms": s.ms, "sources": s.sources}
            for n, s in enumerate(outcome.steps, 1)
        ],
        **details,
        "recordedAt": datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "commit": os.environ["RAFTERLEAF_COMMIT"],
        "workflowRunUrl": os.environ["RAFTERLEAF_RUN_URL"],
        "durationMs": duration_ms,
    }


async def main(model: str, version: str, folder: Path) -> int:
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit("Recorded runs are only made on GitHub.")
    embedder = embedder_from_environment()
    build_index(list(load_projects(data_files()).values()), embedder)
    details: Json = {
        "model": {"name": model, "digest": await verify_model(model)},
        "embeddingModel": {"name": embedder.name, "digest": await verify_model(embedder.name)},
        "promptVersion": version,
    }
    failures = 0
    async with running_system(Session("CY", "cy-alex"), model) as coordinator:
        for case_id, (question, expected) in CASES.items():
            started = time.monotonic()
            outcome = await coordinator.ask(question, version)
            run = as_run(case_id, outcome, details, round((time.monotonic() - started) * 1000))
            validate_run(run)
            text = json.dumps(run, indent=2, ensure_ascii=False) + "\n"
            (folder / f"{case_id}.json").write_text(text, encoding="utf-8", newline="\n")
            print(f"{case_id}: {outcome.status} (expected {expected}), {outcome.attempts} tries")
            print(text)
            if outcome.status != expected:
                failures += 1
                print("Drafts:", json.dumps(outcome.drafts, indent=2))
    return failures


if __name__ == "__main__":
    Path(sys.argv[3]).mkdir(parents=True, exist_ok=True)
    sys.exit(min(1, asyncio.run(main(sys.argv[1], sys.argv[2], Path(sys.argv[3])))))
