"""Recorded runs are checked again here against the shared records, without a model."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema
import pytest

from rafterleaf_agents import records
from rafterleaf_agents.checker import check_claims
from rafterleaf_agents.contract import Answer, validate_run
from rafterleaf_agents.findings import Findings
from rafterleaf_agents.record import CASES
from rafterleaf_agents.records import REPO, SEED, Json, load_projects

FILES = sorted((REPO / "data" / "runs").glob("*.json"))


def load(path: Path) -> Json:
    run: Json = json.loads(path.read_text(encoding="utf-8"))
    return run


def test_there_is_one_run_for_each_guided_case() -> None:
    assert [f.stem for f in FILES] == sorted(CASES)


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.stem)
def test_recorded_run_is_valid_and_supported(path: Path) -> None:
    run = load(path)
    validate_run(run)
    assert run["caseId"] == path.stem
    assert (run["question"], run["status"]) == CASES[path.stem]
    assert sum(s["kind"] in ("mcp", "a2a") for s in run["steps"]) <= 6

    project = load_projects([SEED])["CY"]
    keys = {k for s in run["steps"] for k in s["sources"]}
    evidence = {k: records.resolve(project, k) for k in keys}
    found = Findings(
        run["question"], "", project.today, run["status"], run["orderId"], evidence=evidence
    )
    answer = Answer.model_validate(
        {k: run[k] for k in ("claims", "missingFields", "followUpQuestion")}
    )
    assert check_claims(answer, found) == [[] for _ in answer.claims]


def test_the_schema_rejects_claims_on_an_unavailable_run() -> None:
    if not FILES:
        pytest.skip("no recorded runs yet")
    run = load(FILES[0])
    with pytest.raises(jsonschema.ValidationError):
        validate_run(run | {"status": "unavailable"})
    with pytest.raises(jsonschema.ValidationError):
        validate_run(run | {"prompt": "text"})
