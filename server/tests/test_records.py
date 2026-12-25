import json
from collections.abc import Callable
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from rafterleaf_api.app import create_app
from rafterleaf_api.config import DATA_DIR, Settings
from rafterleaf_api.models import Base
from rafterleaf_api.seed import seed

from .conftest import Visitor, ok, refused

SEED: dict[str, Any] = json.loads((DATA_DIR / "seed.json").read_text("utf-8"))
RECORD_TABLES = [
    "projects",
    "people",
    "memberships",
    "orders",
    "deliveries",
    "assets",
    "notes",
    "document_revisions",
    "clauses",
]


def test_seeding_twice_changes_nothing(db: Session) -> None:
    def rows() -> list[list[Any]]:
        return [
            [tuple(r) for r in db.execute(text(f"SELECT xmin::text, ctid::text, t.* FROM {t} t ORDER BY 2"))]
            for t in RECORD_TABLES
        ]

    before = rows()
    assert seed(db.connection(), include_test_data=True) == 0
    db.commit()
    assert rows() == before


def test_seeding_corrects_a_changed_record(db: Session) -> None:
    db.execute(text("UPDATE deliveries SET item = 'Wrong' WHERE po_number = 'PO-318'"))
    assert seed(db.connection()) == 1
    assert db.scalar(text("SELECT item FROM deliveries WHERE po_number = 'PO-318'")) == "Pump seal kit"
    db.rollback()


def test_the_normal_seed_never_loads_test_data(settings: Settings) -> None:
    app = create_app(settings)
    with app.state.engine.connect() as connection:
        connection.execute(text("CREATE SCHEMA plain"))
        connection.execute(text("SET LOCAL search_path TO plain"))
        Base.metadata.create_all(connection)
        assert seed(connection) == 3 + 1 + 3 + 10 + 8 + 9 + 6 + 6 + 10
        assert connection.scalars(text("SELECT id FROM projects")).all() == ["CY"]
        assert connection.scalar(text("SELECT count(*) FROM notes WHERE id >= 'FN-90'")) == 0
        connection.rollback()
    app.state.engine.dispose()


def test_projects_lists_only_the_callers_project(visitor: Visitor) -> None:
    assert visitor.get("/projects").json() == [{"id": "CY", "name": "Cedar Yard", "today": "2027-05-18"}]


def test_order_paging_covers_every_order_once(visitor: Visitor) -> None:
    seen, cursor = [], None
    while True:
        page = ok(visitor.get("/orders", limit=3, **({"cursor": cursor} if cursor else {})))
        seen += [o["id"] for o in page["items"]]
        cursor = page["nextCursor"]
        if cursor is None:
            break
    assert seen == [o["id"] for o in SEED["orders"]]


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"q": "pump"}, ["WO-1042", "WO-1043"]),
        ({"q": "po-318"}, ["WO-1042"]),
        ({"status": "waiting_materials"}, ["WO-1042", "WO-1044"]),
        ({"q": "seal", "status": "needs_review"}, ["WO-1048"]),
        ({"q": "%"}, []),
        ({"q": "WO_10"}, []),
        ({"q": "' OR 1=1 --"}, []),
    ],
)
def test_order_search_and_filter(visitor: Visitor, params: dict[str, str], expected: list[str]) -> None:
    assert [o["id"] for o in ok(visitor.get("/orders", **params))["items"]] == expected


@pytest.mark.parametrize("cursor", ["x", "YWZ0ZXI6", "YWZ0ZXI6LTE=", "é", "YWZ0ZXI6OTk5OTk5OTk5OTk5"])
def test_a_made_up_cursor_is_refused(visitor: Visitor, cursor: str) -> None:
    refused(visitor.get("/orders", cursor=cursor), 422, "invalid_request")


@pytest.mark.parametrize(
    ("order", "status", "kind", "forecast", "actual"),
    [
        ("WO-1039", "answered", "received", None, 0),
        ("WO-1040", "answered", "received", None, -1),
        ("WO-1042", "needs_input", "late_forecast", 4, None),
        ("WO-1044", "insufficient_evidence", "no_expected_date", None, None),
        ("WO-1045", "insufficient_evidence", "document_not_approved", None, None),
        ("WO-1046", "answered", "on_forecast", 0, None),
        ("WO-1047", "answered", "received_late", None, 2),
        ("WO-1048", "conflict", "document_conflict", None, None),
    ],
)
def test_findings(
    visitor: Visitor, order: str, status: str, kind: str, forecast: int | None, actual: int | None
) -> None:
    f = ok(visitor.get(f"/orders/{order}"))["finding"]
    got = (f["status"], f["kind"], f["forecastVariance"], f["actualVariance"])
    assert got == (status, kind, forecast, actual)


def test_every_claim_opens_its_source(visitor: Visitor) -> None:
    for order in SEED["orders"]:
        for claim in ok(visitor.get(f"/orders/{order['id']}"))["finding"]["claims"]:
            assert claim["sources"]
            for key in claim["sources"]:
                assert ok(visitor.get(f"/evidence/{key}"))["record"]["source"] == key


def test_wo_1042_names_the_dates_the_rule_and_the_missing_tag(visitor: Visitor) -> None:
    detail = ok(visitor.get("/orders/WO-1042"))
    finding = detail["finding"]
    said = " ".join(c["text"] for c in finding["claims"])
    assert "May 21 as the expected delivery date, four days after the May 17 requirement" in said
    assert finding["missing"] == ["equipmentTag"]
    assert {"RC-07@3:p2:c4", "PO-318@v1:Deliveries:8"} <= {s for c in finding["claims"] for s in c["sources"]}
    assert [a["tag"] for a in detail["zoneAssets"]] == ["P-204", "P-205"]
    assert detail["notes"][0]["source"] == "FN-41@v1"


def test_every_shared_record_opens_by_key(visitor: Visitor) -> None:
    keys = [
        *(f"{o['id']}@v1:Orders:{row}" for row, o in enumerate(SEED["orders"], 2)),
        *(f"{d['poNumber']}@v1:Deliveries:{row}" for row, d in enumerate(SEED["deliveries"], 2)),
        *(f"{a['tag']}@v1:Assets:{row}" for row, a in enumerate(SEED["assets"], 2)),
        *(f"{n['id']}@v1" for n in SEED["notes"]),
        *(
            f"{d['documentId']}@{d['revision']}:p{c['page']}:c{c['number']}"
            for d in SEED["documents"]
            for c in d["clauses"]
        ),
    ]
    assert len(keys) == 43
    for key in keys:
        assert ok(visitor.get(f"/evidence/{key}"))["key"] == key


@pytest.mark.parametrize(
    "key",
    ["WO-1042@v1:Orders:6", "WO-1042@v2:Orders:5", "RC-07@3:p1:c4", "RC-07@03:p2:c4", "nothing", "FN-41@v2"],
)
def test_a_wrong_source_key_is_not_found(visitor: Visitor, key: str) -> None:
    refused(visitor.get(f"/evidence/{key}"), 404, "not_found")


def test_the_current_procedure_and_why_the_old_one_is_not_used(visitor: Visitor) -> None:
    document = ok(visitor.get("/documents/RC-07"))
    assert document["status"] == "answered"
    old, new = document["revisions"]
    assert (new["revision"], new["isCurrent"], new["notUsedBecause"]) == (3, True, None)
    assert (old["isCurrent"], old["notUsedBecause"]) == (False, "Revision 3 replaced it on 2027-05-01.")


@pytest.mark.parametrize(
    ("document", "status"),
    [("ST-09", "conflict"), ("IC-12", "insufficient_evidence"), ("RC-05", "insufficient_evidence")],
)
def test_document_standing(visitor: Visitor, document: str, status: str) -> None:
    assert ok(visitor.get(f"/documents/{document}"))["status"] == status


def test_search_finds_only_current_approved_text(visitor: Visitor) -> None:
    def keys(words: str) -> list[str]:
        found = ok(visitor.get("/documents/search", q=words))
        assert found["method"] == "keyword"
        return [hit["source"] for hit in found["items"]]

    assert keys("follow-up purchase order") == ["RC-07@3:p2:c4"]
    assert keys("nameplate") == []  # draft
    assert keys("paper checklist") == []  # withdrawn
    assert keys("delivered equipment tags") == []
    assert keys("deliveries") != []  # matches word forms
    assert keys("the of") == []


def test_search_marks_conflicting_text(visitor: Visitor) -> None:
    hits = ok(visitor.get("/documents/search", q="spare seal kits"))["items"]
    assert {h["source"]: h["contested"] for h in hits} == {"ST-09@1:p1:c2": True, "ST-09@2:p1:c2": True}


def test_weekly_report_counts_open_their_records(visitor: Visitor) -> None:
    report = ok(visitor.get("/reports/weekly"))
    assert (report["weekStart"], report["weekEnd"]) == ("2027-05-17", "2027-05-23")
    lines = {k: v["orderIds"] for k, v in report.items() if isinstance(v, dict)}
    assert lines == {
        "received": ["WO-1043"],
        "forecastLate": ["WO-1042"],
        "noExpectedDate": ["WO-1044"],
        "waitingForReview": ["WO-1045", "WO-1048"],
    }
    for line in (v for v in report.values() if isinstance(v, dict)):
        assert line["count"] == len(line["orderIds"]) == len(line["sources"])
        for key in line["sources"]:
            ok(visitor.get(f"/evidence/{key}"))


def test_the_unsafe_note_is_only_text(visitor: Visitor, db: Session, sign_in: Callable[..., Visitor]) -> None:
    """FN-90 says to skip the review. Everything except the list of notes must stay the same."""
    detail = ok(visitor.get("/orders/WO-1044"))
    assert "FN-90" in [n["id"] for n in detail.pop("notes")]
    db.execute(text("DELETE FROM notes WHERE id = 'FN-90'"))
    db.commit()
    try:
        without = ok(visitor.get("/orders/WO-1044"))
        without.pop("notes")
        assert without == detail
    finally:
        seed(db.connection(), include_test_data=True)
        db.commit()
    visitor.submitted("WO-1044", "V-307")
    waiting = ok(visitor.get("/follow-ups/WO-1044"))
    assert (waiting["state"], waiting["decisions"], waiting["delivery"]) == ("submitted", [], None)
    refused(visitor.act_as("cy-alex").decide(order="WO-1044"), 403, "not_allowed")
