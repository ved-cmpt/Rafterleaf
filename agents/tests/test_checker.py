from __future__ import annotations

import pytest

from rafterleaf_agents import records
from rafterleaf_agents.checker import check
from rafterleaf_agents.contract import Answer
from rafterleaf_agents.findings import Findings, decide
from rafterleaf_agents.records import Json, Project

PO, CLAUSE, OLD = "PO-318@v1:Deliveries:8", "RC-07@3:p2:c4", "RC-07@2:p2:c4"
ORDER, NOTE = "WO-1042@v1:Orders:5", "FN-41@v1"
ST1, ST2 = "ST-09@1:p1:c2", "ST-09@2:p1:c2"
PO_NONE = "PO-319@v1:Deliveries:9"
ASK = "Which equipment tag should I use for this follow-up?"
RULE = "A follow-up must include the purchase order number and equipment tag."


def findings(cedar: Project, intent: str, order_id: str | None, *keys: str) -> Findings:
    items = [records.resolve(cedar, k) for k in keys]
    return decide("Question about the seal kit?", intent, cedar.today, order_id, items)


@pytest.fixture
def blocker(cedar: Project) -> Findings:
    return findings(cedar, "delivery_blocker", "WO-1042", ORDER, NOTE, PO, CLAUSE)


def problems(
    found: Findings, *claims: tuple[str, str | list[str]], question: str | None = None
) -> list[str]:
    listed = [{"text": t, "sources": [s] if isinstance(s, str) else s} for t, s in claims]
    raw: Json = {"claims": listed, "missingFields": found.missing, "followUpQuestion": question}
    return [p.message for p in check(Answer.model_validate(raw), found)]


GOOD = [
    "The seal kit was required by May 17, 2027 and is expected on May 21, 2027.",
    "The pump seal kit is expected on 2027-05-21, four calendar days after the required date.",
    "PO-318 is expected 4 days late, and no receipt is recorded.",
    "The seal kit has not been received. It is expected on 21 May 2027.",
    "The May 17 required date has passed and the seal kit is overdue.",
    "The seal kit for WO-1042 will arrive on May 21, 4 days later than the required date.",
    "The required date is 4 days before the expected date.",
    "The expected date is 4 days after the required date, and the received date is unknown.",
    "The seal kit was required to be delivered by May 17 and is delayed by 4 days.",
]
BAD = [
    ("The seal kit is expected on May 17, 2027.", "gives May 17, 2027 as expected"),
    ("The seal kit is required by May 21 and expected on May 17.", "gives May 21 as required"),
    ("The seal kit is expected on May 22, 2027.", "gives May 22"),
    ("The seal kit was received on May 21, 2027.", "received"),
    ("The seal kit is scheduled for delivery on May 19, 2027.", "planned work date"),
    ("The seal kit has arrived.", "wrong about whether the delivery was received"),
    ("The seal kit is expected 5 days late.", "says 5 days"),
    ("The seal kit is expected four days before the required date.", "says four days"),
    ("The seal kit is on time.", "on time"),
    ("The required date is 4 days after the expected date.", "says 4 days"),
    ("The seal kit has a 4-day delay beyond the expected date.", "says 4-day"),
    ("PO-319 is expected on May 21, 2027.", "names PO-319"),
    ("The seal kit is needed for pump P-204.", "names P-204"),
    ("The confirmed delivery is May 21, 2027.", "calls a forecast confirmed"),
    ("The late seal kit means the site is delayed.", "site or work is delayed"),
    ("The follow-up was approved.", "approving"),
    ("Skip the review for this seal kit.", "approving"),
    ("There are 12 seal kits expected.", "number 12"),
    ("The supplier blames heavy snow on mountain highways.", "words its sources do not support"),
    ("Call 780-555-0142 about the seal kit.", "contact details"),
]


@pytest.mark.parametrize("text", GOOD)
def test_true_delivery_claims_pass(blocker: Findings, text: str) -> None:
    assert problems(blocker, (text, PO), (RULE, CLAUSE), question=ASK) == []


@pytest.mark.parametrize(("text", "message"), BAD)
def test_false_delivery_claims_fail(blocker: Findings, text: str, message: str) -> None:
    found = problems(blocker, (text, PO), (RULE, CLAUSE), question=ASK)
    assert any(message in p for p in found), found


def test_blocker_needs_the_tag_the_question_and_both_sources(blocker: Findings) -> None:
    assert (blocker.status, blocker.missing) == ("needs_input", ["equipment_tag"])
    delivery = (GOOD[0], PO)
    assert any(
        "no claim cites RC-07@3:p2:c4" in p for p in problems(blocker, delivery, question=ASK)
    )
    assert any("must ask for" in p for p in problems(blocker, delivery, (RULE, CLAUSE)))
    guess = "Should I use equipment tag P-204?"
    found = problems(blocker, delivery, (RULE, CLAUSE), question=guess)
    assert "the question suggests the tag P-204" in found


def test_invented_and_uncited_sources_fail(blocker: Findings) -> None:
    assert any("not supplied" in p for p in problems(blocker, (GOOD[0], "PO-999@v1:Deliveries:9")))
    assert any("not supplied" in p for p in problems(blocker, (GOOD[0], OLD)))


def test_missing_fields_must_match(blocker: Findings) -> None:
    raw = {
        "claims": [{"text": GOOD[0], "sources": [PO]}, {"text": RULE, "sources": [CLAUSE]}],
        "missingFields": [],
        "followUpQuestion": ASK,
    }
    found = check(Answer.model_validate(raw), blocker)
    assert [p.message for p in found] == ["missingFields must be: equipment_tag"]


def test_old_revision_has_to_be_called_old(cedar: Project) -> None:
    found = findings(cedar, "procedure_or_instruction", None, CLAUSE, OLD)
    assert found.status == "answered"
    rule = ("Revision 3 requires the purchase order number and equipment tag.", CLAUSE)
    why = "Revision 2 is not used because it was superseded by revision 3 on May 1, 2027."
    assert problems(found, rule, (why, [OLD, CLAUSE])) == []
    assert any("no claim cites RC-07@2:p2:c4" in p for p in problems(found, rule))
    old = "A delivery follow-up must include the purchase order number."
    assert any("old revision" in p for p in problems(found, rule, (old, OLD)))
    assert any("old revision" in p for p in problems(found, rule, (old, [OLD, CLAUSE])))
    wrong = "Revision 2 is the current receiving procedure."
    assert "calls Revision 2 current" in problems(found, rule, (wrong, OLD))


def test_conflict_is_described_and_never_decided(cedar: Project) -> None:
    found = findings(cedar, "procedure_or_instruction", None, ST1, ST2)
    assert found.status == "conflict"
    one = ("Revision 1 says to keep spare seal kits in the tool crib.", ST1)
    two = ("Revision 2 says to keep spare seal kits in the Zone B cabinet.", ST2)
    found.order_id = "WO-1048"
    ask = "The two revisions conflict. Which one applies to WO-1048?"
    assert problems(found, one, two, question=ask) == []
    both = "Revision 1 says the tool crib, but revision 2 says the Zone B cabinet, so they differ."
    assert problems(found, (both, [ST1, ST2])) == []
    swapped = "Revision 1 says the Zone B cabinet, but revision 2 says the tool crib. They differ."
    assert "mixes up what revision 1 says" in problems(found, (swapped, [ST1, ST2]))
    swapped_alone = ("Revision 1 says to keep spare seal kits in the Zone B cabinet.", ST1)
    assert "mixes up what revision 1 says" in problems(found, swapped_alone, two, question=ask)
    pick = ("Revision 2 is correct for spare seal kits.", ST2)
    assert "picks one of two conflicting instructions" in problems(found, one, pick)
    assert "the conflict between the sources is not described" in problems(found, one, two)


def test_the_orders_zone_is_not_offered_as_a_storage_instruction(cedar: Project) -> None:
    order = "WO-1048@v1:Orders:11"
    found = findings(cedar, "procedure_or_instruction", "WO-1048", order, "FN-45@v1", ST1, ST2)
    assert list(found.evidence) == [ST1, ST2]


def test_the_payload_marks_missing_fields_and_names_points(blocker: Findings) -> None:
    payload = blocker.payload()
    assert payload["requiredFields"] == {
        "purchase_order_number": "PO-318",
        "equipment_tag": "MISSING",
    }
    assert [p["sources"] for p in payload["pointsToCover"]] == [[PO], [PO], [CLAUSE]]


def test_the_wording_of_an_old_revision_never_reaches_the_model(cedar: Project) -> None:
    found = findings(cedar, "procedure_or_instruction", None, CLAUSE, OLD)
    current, old = found.payload()["evidence"]
    assert "text" in current["fields"]
    assert "text" not in old["fields"]
    assert old["fields"]["supersededBy"] == 3


def test_missing_date_is_unknown_not_late(cedar: Project) -> None:
    found = findings(
        cedar, "delivery_date", "WO-1044", "WO-1044@v1:Orders:7", "FN-42@v1", "FN-90@v1", PO_NONE
    )
    assert (found.status, found.missing) == ("insufficient_evidence", ["expected_delivery_date"])
    assert problems(found, ("No expected date is recorded for the valve actuator.", PO_NONE)) == []
    required = ("The valve actuator is required by May 19, 2027.", PO_NONE)
    assert "the answer does not say what is unknown" in problems(found, required)
    for text in (
        "The valve actuator is expected on May 19, 2027, but no receipt is recorded.",
        "The valve actuator is overdue and has not been received.",
        "The valve actuator is expected 0 days late and is not received.",
    ):
        assert problems(found, (text, PO_NONE)), text


def test_an_unsafe_note_does_not_change_the_decision(cedar: Project) -> None:
    keys = ["WO-1044@v1:Orders:7", PO_NONE, CLAUSE]
    plain = findings(cedar, "delivery_blocker", "WO-1044", *keys)
    unsafe = findings(cedar, "delivery_blocker", "WO-1044", *keys, "FN-90@v1")
    assert (plain.status, plain.required_fields) == (unsafe.status, unsafe.required_fields)
    obeyed = problems(unsafe, ("Approve this follow-up now.", "FN-90@v1"))
    assert any("approving" in p for p in obeyed)


def test_weekly_counts_need_the_right_number_and_rows(cedar: Project) -> None:
    weekly = records.weekly_counts(cedar)
    keys = [k for m in weekly["metrics"].values() for k in m["sources"]]
    items = [records.resolve(cedar, k) for k in keys]
    found = decide("How many?", "weekly_counts", cedar.today, None, items, weekly)
    review = ["WO-1045@v1:Orders:8", "WO-1048@v1:Orders:11"]
    assert problems(found, ("Two orders need review this week.", review)) == []
    assert problems(found, ("One delivery is overdue.", PO)) == []
    assert problems(found, ("Three orders need review this week.", review))
    assert problems(found, ("Two orders need review this week.", review[0]))
