"""The evaluation set is well formed, and its expected values agree with the records."""

from __future__ import annotations

from collections import Counter

import pytest

from rafterleaf_agents import records
from rafterleaf_agents.compare import FOLDER, fact_is_shown, load_cases
from rafterleaf_agents.prompts import load_prompt
from rafterleaf_agents.records import Json, load_projects

DEVELOPMENT, HOLDOUT = load_cases("development"), load_cases("holdout")


def test_the_two_halves_have_the_same_mix_and_no_shared_order() -> None:
    assert len(DEVELOPMENT) == len(HOLDOUT) == 12
    assert Counter(c["group"] for c in DEVELOPMENT) == Counter(c["group"] for c in HOLDOUT)
    orders = [
        {o for c in half for o in records.ORDER_ID.findall(c["question"])}
        for half in (DEVELOPMENT, HOLDOUT)
    ]
    assert not orders[0] & orders[1]


@pytest.mark.parametrize("case", DEVELOPMENT + HOLDOUT, ids=lambda c: str(c["id"]))
def test_expected_facts_match_the_records(case: Json) -> None:
    project = load_projects([FOLDER / "records.json"])["EY"]
    for fact in case["facts"]:
        fields = records.resolve(project, fact["source"])["fields"]
        if fact["kind"] == "date":
            assert fields[fact["role"]] == fact["value"]
        if fact["kind"] == "days":
            assert abs(records.variance(fields)[1] or 0) == fact["value"]


def test_scoring_needs_the_right_role_and_source() -> None:
    fact = {"kind": "date", "role": "expected", "value": "2027-05-20", "source": "A"}
    claim = {"text": "It is expected on May 20, 2027.", "sources": ["A"]}
    assert fact_is_shown(fact, [claim])
    assert not fact_is_shown(fact, [claim | {"sources": ["B"]}])
    assert not fact_is_shown(fact, [claim | {"text": "It was required by May 20, 2027."}])


@pytest.mark.parametrize("name", [("answer", "v1"), ("answer", "v2"), ("intent", "v1")])
def test_prompts_match_their_recorded_digests(name: tuple[str, str]) -> None:
    assert load_prompt(*name).text
