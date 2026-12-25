import json
from datetime import date

import pytest

from rafterleaf_api import rules
from rafterleaf_api.config import DATA_DIR
from rafterleaf_api.findings import finding_for
from rafterleaf_api.rules import Asset, Clause, Delivery, Order, Revision

TODAY = date(2027, 5, 18)


def delivery(expected: str | None, received: str | None, required: str = "2027-05-17") -> Delivery:
    def day(value: str | None) -> date | None:
        return date.fromisoformat(value) if value else None

    return Delivery("PO-1", 2, "Kit", "kit", date.fromisoformat(required), day(expected), day(received))


def revision(
    number: int, effective: str | None, wording: str = "Same", approval: str = "approved"
) -> Revision:
    when = date.fromisoformat(effective) if effective else None
    return Revision("D-1", "Doc", number, approval, when, 1, (Clause(4, 1, wording),))  # type: ignore[arg-type]


def order(tag: str | None = None, zone: str = "B") -> Order:
    return Order("WO-1", 2, "Job", zone, "waiting_materials", "PO-1", tag, None, TODAY)


@pytest.mark.parametrize(
    ("expected", "received", "forecast", "actual"),
    [
        ("2027-05-21", None, 4, None),
        ("2027-05-17", None, 0, None),
        ("2027-05-15", None, -2, None),
        (None, None, None, None),
        ("2027-05-21", "2027-05-19", None, 2),
        (None, "2027-05-16", None, -1),
    ],
)
def test_variance(
    expected: str | None, received: str | None, forecast: int | None, actual: int | None
) -> None:
    d = delivery(expected, received)
    assert rules.forecast_variance(d) == forecast
    assert rules.actual_variance(d) == actual


def test_variance_counts_calendar_days_across_a_clock_change() -> None:
    assert rules.forecast_variance(delivery("2027-03-15", None, required="2027-03-13")) == 2


def test_latest_effective_approved_revision_is_current() -> None:
    old, new = revision(2, "2026-09-01", "Old"), revision(3, "2027-05-01", "New")
    current = rules.current_revision([new, old], TODAY)
    assert (current.state, current.revisions) == ("current", (new,))
    assert rules.why_not_used(old, current, TODAY) == "Revision 3 replaced it on 2027-05-01."
    assert rules.why_not_used(new, current, TODAY) is None


def test_effective_today_counts_but_tomorrow_does_not() -> None:
    today, tomorrow = revision(1, "2027-05-18"), revision(2, "2027-05-19", "Later")
    current = rules.current_revision([today, tomorrow], TODAY)
    assert current.revisions == (today,)
    assert "2027-05-19" in (rules.why_not_used(tomorrow, current, TODAY) or "")


@pytest.mark.parametrize("approval", ["draft", "withdrawn"])
def test_drafts_and_withdrawn_revisions_never_count(approval: str) -> None:
    assert rules.current_revision([revision(9, "2027-05-02", approval=approval)], TODAY).state == "none"


def test_same_date_with_different_text_is_a_conflict() -> None:
    a, b = revision(1, "2027-05-10", "Crib"), revision(2, "2027-05-10", "Cabinet")
    current = rules.current_revision([b, a], TODAY)
    assert (current.state, current.revisions) == ("conflict", (a, b))


def test_same_date_with_the_same_text_is_not_a_conflict() -> None:
    a, b = revision(1, "2027-05-10"), revision(2, "2027-05-10")
    assert rules.current_revision([a, b], TODAY) == rules.CurrentRevision("current", (b,))


def test_an_older_tie_does_not_matter() -> None:
    tied = [revision(1, "2027-05-01", "A"), revision(2, "2027-05-01", "B")]
    newest = revision(3, "2027-05-02", "C")
    assert rules.current_revision([*tied, newest], TODAY).revisions == (newest,)


def test_missing_fields() -> None:
    assert rules.missing_fields("PO-318", None) == ["equipmentTag"]
    assert rules.missing_fields(None, "") == ["poNumber", "equipmentTag"]
    assert rules.missing_fields("PO-318", "P-204") == []


def test_a_tag_must_be_in_the_zone_of_the_order() -> None:
    assert rules.tag_allowed(order(), Asset("P-204", 5, "B", "Pump"))
    assert not rules.tag_allowed(order(), Asset("C-110", 2, "A", "Conveyor"))
    assert not rules.tag_allowed(order(), None)


def test_a_missing_tag_is_asked_for_and_never_guessed() -> None:
    current = rules.current_revision([revision(3, "2027-05-01")], TODAY)
    late = delivery("2027-05-21", None)
    assert finding_for(order(), late, [], current, TODAY).status == "needs_input"
    assert finding_for(order(), late, [], current, TODAY).missing == ["equipmentTag"]
    assert finding_for(order("P-204"), late, [], current, TODAY).status == "answered"


def test_week_runs_monday_to_sunday() -> None:
    week = (date(2027, 5, 17), date(2027, 5, 23))
    assert [rules.week_of(date(2027, 5, d)) for d in (17, 18, 23)] == [week] * 3


def test_source_keys_match_the_shared_examples() -> None:
    data = json.loads((DATA_DIR / "seed.json").read_text("utf-8"))
    orders, deliveries, assets = (
        [r[key] for r in data[name]]
        for name, key in (("orders", "id"), ("deliveries", "poNumber"), ("assets", "tag"))
    )
    wo = Order("WO-1042", orders.index("WO-1042") + 2, "", "", "", None, None, None, TODAY)
    po = Delivery("PO-318", deliveries.index("PO-318") + 2, "", "", TODAY, None, None)
    assert rules.order_key(wo) == "WO-1042@v1:Orders:5"
    assert rules.delivery_key(po) == "PO-318@v1:Deliveries:8"
    assert rules.asset_key(Asset("P-204", assets.index("P-204") + 2, "B", "")) == "P-204@v1:Assets:5"
    rc07 = Revision("RC-07", "", 3, "approved", TODAY, 3, ())
    assert rules.clause_key(rc07, Clause(4, 2, "")) == "RC-07@3:p2:c4"


def test_snapshot_changes_show_old_and_new_values() -> None:
    procedure = rules.current_revision([revision(3, "2027-05-01")], TODAY)
    asset = Asset("P-204", 5, "B", "Pump")
    before = rules.snapshot(order(), delivery("2027-05-21", None), asset, procedure)
    after = rules.snapshot(order(), delivery("2027-05-24", None), asset, procedure)
    assert rules.changes(before, before) == []
    assert rules.changes(before, after) == [rules.Change("delivery.expected", "2027-05-21", "2027-05-24")]
