from __future__ import annotations

from datetime import date

import pytest

from rafterleaf_agents import records
from rafterleaf_agents.records import Json, NotFound, Project


def delivery(**dates: str | None) -> Json:
    return {"required": "2027-05-17", "expected": None, "received": None} | dates


@pytest.mark.parametrize(
    ("dates", "result"),
    [
        ({"expected": "2027-05-21"}, ("forecast", 4)),
        ({"expected": "2027-05-15"}, ("forecast", -2)),
        ({"expected": "2027-05-21", "received": "2027-05-18"}, ("actual", 1)),
        ({"expected": "2027-05-17"}, ("forecast", 0)),
        ({}, ("unknown", None)),
        ({"required": None, "expected": "2027-05-21"}, ("unknown", None)),
    ],
)
def test_variance(dates: Json, result: tuple[str, int | None]) -> None:
    assert records.variance(delivery(**dates)) == result


@pytest.mark.parametrize(
    "key",
    ["WO-1042@v1:Orders:5", "PO-318@v1:Deliveries:8", "P-204@v1:Assets:5", "FN-41@v1"],
)
def test_source_keys_match_the_shared_format(cedar: Project, key: str) -> None:
    assert records.resolve(cedar, key)["source"] == key


@pytest.mark.parametrize(
    "key",
    [
        "WO-1042@v1:Orders:6",
        "WO-2001@v1:Orders:2",
        "PO-318@v1:Orders:8",
        "RC-07@3:p1:c4",
        "RC-07@9:p2:c4",
        "IC-12@1:p1:c1",
        "RC-05@1:p1:c1",
        "FN-99@v1",
        "nonsense",
    ],
)
def test_wrong_rows_drafts_and_other_projects_do_not_resolve(cedar: Project, key: str) -> None:
    with pytest.raises(NotFound):
        records.resolve(cedar, key)


def authorities(project: Project, document_id: str) -> dict[int, str]:
    found = records.revisions(project, document_id)
    return {r.document["revision"]: r.authority for r in found}


def test_revision_authority(cedar: Project) -> None:
    assert authorities(cedar, "RC-07") == {2: "superseded", 3: "current"}
    assert authorities(cedar, "ST-09") == {1: "conflict", 2: "conflict"}
    assert authorities(cedar, "IC-12") == {1: "draft"}
    assert authorities(cedar, "RC-05") == {1: "withdrawn"}
    assert records.resolve(cedar, "RC-07@2:p2:c4")["authority"] == "superseded"


def test_future_revisions_and_identical_wording() -> None:
    def document(revision: int, effective: str, text: str) -> Json:
        clause = {"number": 1, "page": 1, "text": text}
        return {
            "documentId": "AA-01",
            "title": "T",
            "revision": revision,
            "approval": "approved",
            "effective": effective,
            "clauses": [clause],
        }

    same = [document(1, "2027-05-01", "Same."), document(2, "2027-05-01", "Same.")]
    later = document(3, "2027-05-19", "Later.")
    project = Project("AA", "A", date(2027, 5, 18), documents=[*same, later])
    assert authorities(project, "AA-01") == {1: "superseded", 2: "current", 3: "future"}


def test_contact_details_are_removed(cedar: Project) -> None:
    text = records.resolve(cedar, "FN-91@v1")["fields"]["text"]
    assert "780-555-0142" not in text
    assert "@" not in text


def test_weekly_counts_list_their_rows(cedar: Project) -> None:
    week = records.weekly_counts(cedar)
    assert (week["weekStart"], week["weekEnd"]) == ("2027-05-17", "2027-05-23")
    assert week["metrics"] == {
        "received_this_week": {"count": 1, "sources": ["PO-315@v1:Deliveries:5"]},
        "overdue": {"count": 1, "sources": ["PO-318@v1:Deliveries:8"]},
        "no_delivery_date": {"count": 1, "sources": ["PO-319@v1:Deliveries:9"]},
        "orders_needing_review": {
            "count": 2,
            "sources": ["WO-1045@v1:Orders:8", "WO-1048@v1:Orders:11"],
        },
    }
