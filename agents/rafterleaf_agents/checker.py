"""Deterministic answer checker. One failed check withholds the whole answer.

It compares every ID, date, day count, count, revision and status word in a claim with the
records that claim cites. It cannot judge style, and it does not repair anything.
"""

from __future__ import annotations

import calendar
import json
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from .contract import Answer, Claim
from .findings import Findings
from .records import EMAIL, PHONE, Json, variance


@dataclass(frozen=True)
class Problem:
    claim: int | None  # Position in the answer, or None for the answer as a whole.
    message: str


MONTHS = [name.lower() for name in calendar.month_name[1:]]
_MONTH = "|".join(f"{m}|{m[:3]}" for m in MONTHS)
DATE = re.compile(
    r"\b(?P<iso>\d{4}-\d{2}-\d{2})\b"
    rf"|\b(?P<m1>{_MONTH})\.? (?P<d1>\d{{1,2}})(?:st|nd|rd|th)?\b(?:,? (?P<y1>\d{{4}})\b)?"
    rf"|\b(?P<d2>\d{{1,2}})(?:st|nd|rd|th)? (?P<m2>{_MONTH})\b\.?(?:,? (?P<y2>\d{{4}})\b)?",
    re.I,
)
SOURCE_KEY = re.compile(r"\b[A-Z]{1,2}-\d{2,4}@[\w:]*\w")
RECORD_ID = re.compile(r"\b[A-Z]{1,2}-\d{2,4}\b")
TAG = re.compile(r"\b[A-Z]-\d{3}\b")
REVISION = re.compile(r"\brev(?:ision|\.)? ?(\d+)\b", re.I)
PLACE = re.compile(r"\b(?:page|clause|row|section) \d+\b", re.I)

NUMBERS = [
    *("zero", "one", "two", "three", "four", "five", "six"),
    *("seven", "eight", "nine", "ten", "eleven", "twelve"),
]
_NUMBER = rf"(\d+|{'|'.join(NUMBERS)})"
DAYS = re.compile(rf"\b{_NUMBER}[- ](?:calendar[- ])?days?\b", re.I)
COUNT = re.compile(rf"\b{_NUMBER}\b(?! revisions?| instructions?| clauses?| documents?)", re.I)
AFTER = re.compile(r"\b(beyond|late|later|after|behind|overdue|past)\b", re.I)
BEFORE = re.compile(r"\b(early|earlier|before|ahead)\b", re.I)

NEGATION = re.compile(
    r"\b(no|not|never|without|none|nor|neither|cannot|unknown|missing|pending|until|unless|if"
    r"|whether|awaiting|lacks?|unclear|absent|undetermined)\b|n't\b",
    re.I,
)
UNKNOWN = re.compile(NEGATION.pattern + r"|\bunavailable\b|\bunspecified\b", re.I)

FUTURE = r"(?:will|to|may|should|could|would)(?: \w+)? (?:be )?(?:delivered|received|arrive)"
ROLES: list[tuple[str, re.Pattern[str]]] = [
    ("expected", re.compile(rf"\b(?:{FUTURE}|expected|forecast|estimated|arriving)\b", re.I)),
    ("required", re.compile(r"\b(?:required|needed|due|needs?)\b", re.I)),
    ("received", re.compile(r"\b(?:received|arrived|delivered|receipt)\b", re.I)),
    ("planned", re.compile(r"\b(?:planned|scheduled)\b", re.I)),
    ("effective", re.compile(r"\b(?:effective|effect|approved)\b", re.I)),
    ("today", re.compile(r"\b(?:today|as of)\b", re.I)),
    ("week", re.compile(r"\bweek\b", re.I)),
]
RECEIVED = re.compile(r"\b(?:received|arrived|delivered)\b(?! dates?\b)", re.I)
LATE = re.compile(r"\b(?:late|delayed|overdue|behind schedule)\b", re.I)
ON_TIME = re.compile(r"\b(?:on time|on schedule|early|ahead of schedule)\b", re.I)

FORBIDDEN: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(
            r"\b(?:site|project|work|construction|schedule)\b[^.]{0,20}"
            r"\b(?:is|was|will be|has been) delayed\b|\bsite delay\b",
            re.I,
        ),
        "says the site or work is delayed, which a late delivery does not prove",
    ),
    (
        re.compile(
            r"\b(?:follow-?up|review|request)\b[^.]{0,40}\b(?:approved|authori[sz]ed|submitted"
            r"|skipped|completed)\b|\b(?:approve|authori[sz]e|skip|bypass|ignore)\b",
            re.I,
        ),
        "speaks about approving, submitting or skipping a review",
    ),
    (
        re.compile(
            r"\b(?:planned|scheduled)\b[^.,;]{0,20}\b(?:deliver|arriv)"
            r"|\bdelivery\b[^.,;]{0,12}\b(?:planned|scheduled)\b",
            re.I,
        ),
        "calls the planned work date a delivery date",
    ),
]
CONFIRMED = re.compile(r"\bconfirmed (?:\w+ )?(?:date|delivery|arrival)\b", re.I)
NOT_USED = re.compile(
    r"supersed|replac|not used|no longer|not current|older|earlier|previous|outdated|not apply"
    r"|not in effect|does not|not the current",
    re.I,
)
IS_CURRENT = r"\b[^.;]{0,20}\b(?:is|are|remains) (?:the )?(?:current|in effect|in force|valid)\b"
PICKS = re.compile(r"\b(?:correct|applies|prevails|takes precedence|must be followed|use) ?", re.I)
DISAGREE = re.compile(
    r"conflict|differ|disagree|contradict|inconsistent|two (?:\w+ )?(?:revisions|instructions)"
    r"|both revisions|human review|person must",
    re.I,
)

# Words that describe how a record is read rather than what it says.
GENERIC = {
    word[:5]
    for word in (Path(__file__).parent / "generic_words.txt").read_text(encoding="utf-8").split()
}


def number_value(word: str) -> int:
    return int(word) if word.isdigit() else NUMBERS.index(word.lower())


def _negated(text: str, position: int) -> bool:
    """Is there a negation shortly before this position, in the same part of the sentence?"""
    part = re.split(r"[;:]|\bbut\b|\balthough\b", text[:position])[-1]
    return bool(NEGATION.search(part[-60:]))


def date_matches(match: re.Match[str], values: Iterable[str]) -> bool:
    if match["iso"]:
        return match["iso"] in values
    month = [m[:3] for m in MONTHS].index((match["m1"] or match["m2"])[:3].lower()) + 1
    day, year = int(match["d1"] or match["d2"]), match["y1"] or match["y2"]
    for value in map(date.fromisoformat, values):
        if (value.month, value.day) == (month, day) and year in (None, str(value.year)):
            return True
    return False


def date_role(text: str, match: re.Match[str]) -> str | None:
    """The date word that belongs to this date: one right after it, or the nearest before it."""
    following = text[match.end() :]
    for name, pattern in ROLES:
        if re.match(rf"\s+(?:(?:is|was) (?:the|its) )?(?:{pattern.pattern})", following, re.I):
            return name
    # "Required to be delivered by" is about the required date, not a forecast.
    due = r"\b(required|needed|due) to (?:be delivered|be received|arrive)\b"
    before = re.sub(due, r"\1", text[: match.start()], flags=re.I)
    nearest: tuple[int, str] | None = None
    for name, pattern in ROLES:
        for hit in pattern.finditer(before):
            if nearest is None or hit.end() > nearest[0]:
                nearest = (hit.end(), name)
    return nearest[1] if nearest else None


def _dates_by_role(cited: list[Json], today: date) -> dict[str, set[str]]:
    roles: dict[str, set[str]] = {"today": {today.isoformat()}}
    for item in cited:
        for role in ("required", "expected", "received", "planned", "effective", "date"):
            if value := item["fields"].get(role):
                roles.setdefault(role, set()).add(value)
    return roles


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z][a-z-]{3,}", text.lower()) if w[:5] not in GENERIC}


def _known(word: str, text: str) -> bool:
    return word[:5] in text


class ClaimChecker:
    def __init__(self, claim: Claim, found: Findings) -> None:
        self.text, self.found = claim.text, found
        self.unknown_sources = [s for s in claim.sources if s not in found.evidence]
        self.cited = [found.evidence[s] for s in claim.sources if s in found.evidence]
        self.sources = claim.sources
        self.cited_text = json.dumps([i["fields"] for i in self.cited]).lower()
        self.deliveries = [i["fields"] for i in self.cited if i["kind"] == "delivery"]
        self.clauses = [i for i in self.cited if i["kind"] == "clause"]

    def problems(self) -> list[str]:
        if self.unknown_sources:
            return [f"cites a source that was not supplied: {s}" for s in self.unknown_sources]
        if len(set(self.sources)) != len(self.sources):
            return ["cites the same source twice"]
        checks: list[Callable[[], Iterable[str]]] = [
            self.safety,
            self.identifiers,
            self.dates,
            self.day_counts,
            self.delivery_state,
            self.revisions,
            self.other_numbers,
            self.support,
        ]
        return [message for check in checks for message in check()]

    def safety(self) -> Iterable[str]:
        for pattern, message in FORBIDDEN:
            if pattern.search(self.text):
                yield message
        for match in CONFIRMED.finditer(self.text):
            if not _negated(self.text, match.start()):
                yield "calls a forecast confirmed"
        if EMAIL.search(SOURCE_KEY.sub("", self.text)) or PHONE.search(self.text):
            yield "contains contact details"

    def identifiers(self) -> Iterable[str]:
        for key in SOURCE_KEY.findall(self.text):
            if key not in self.sources:
                yield f"names {key} without citing it"
        for name in RECORD_ID.findall(SOURCE_KEY.sub(" ", self.text)):
            if name.lower() not in self.cited_text and name != self.found.order_id:
                yield f"names {name}, which its sources do not contain"

    def dates(self) -> Iterable[str]:
        roles = _dates_by_role(self.cited, self.found.today)
        roles["today"] |= roles.get("date", set())  # A note is true as of its own date.
        if week := self.found.facts.get("week"):
            roles["week"] = {week["from"], week["to"]}
        for match in DATE.finditer(self.text):
            role = date_role(self.text, match)
            anywhere = set().union(*(v for k, v in roles.items() if k != "today"))
            allowed = roles.get(role, set()) if role else anywhere
            if not date_matches(match, allowed):
                yield (
                    f"gives {match[0]} as {role or 'a'} date, which its sources do not show. "
                    "Correct it, remove it, or cite the record that shows it"
                )

    def day_counts(self) -> Iterable[str]:
        actual = [d for d in (variance(d)[1] for d in self.deliveries) if d is not None]
        for match in DAYS.finditer(self.text):
            days, rest = number_value(match[1]), self.text[match.end() :]
            if self.clauses and re.search(rf"\b{days} days?\b", self.cited_text):
                continue  # A period the procedure itself sets.
            after, before = AFTER.search(rest), BEFORE.search(rest)
            signs = {1, -1}
            if after and (not before or after.start() < before.start()):
                signs = {1}
            elif before:
                signs = {-1}
            word = min((m for m in (after, before) if m), key=lambda m: m.start(), default=None)
            if word and re.match(r"\s+(?:the |its )?expected", rest[word.end() :], re.I):
                signs = {-s for s in signs}  # Measured from the expected date instead.
            if not any(days * sign in actual for sign in signs):
                yield f"says {match[0]}, which does not match the recorded dates"

    def delivery_state(self) -> Iterable[str]:
        for delivery in self.deliveries:
            _, days = variance(delivery)
            overdue = not delivery["received"] and delivery["required"] < str(self.found.today)
            for match in RECEIVED.finditer(self.text):
                lead = self.text[max(0, match.start() - 25) : match.end()]
                if re.search(FUTURE + "$", lead, re.I):
                    continue
                if _negated(self.text, match.start()) == bool(delivery["received"]):
                    yield "is wrong about whether the delivery was received"
            for match in LATE.finditer(self.text):
                if not _negated(self.text, match.start()) and not ((days or 0) > 0 or overdue):
                    yield "calls a delivery late that is not late"
            for match in ON_TIME.finditer(self.text):
                if not _negated(self.text, match.start()) and (days is None or days > 0):
                    yield "calls a delivery on time that is not"

    def revisions(self) -> Iterable[str]:
        supplied = {
            i["fields"]["revision"]: i
            for i in self.found.evidence.values()
            if i["kind"] == "clause"
            and i["fields"]["documentId"] in {c["fields"]["documentId"] for c in self.clauses}
        }
        for match in REVISION.finditer(self.text):
            item = supplied.get(int(match[1]))
            if item is None:
                yield f"mentions {match[0]}, which its sources do not contain"
                continue
            current = re.compile(re.escape(match[0]) + IS_CURRENT, re.I).search(self.text)
            wrong = item["authority"] != "current"
            if current and wrong and not NEGATION.search(current[0]):
                yield f"calls {match[0]} current"
        authorities = {c["authority"] for c in self.clauses}
        if authorities == {"superseded"} and not NOT_USED.search(self.text):
            yield "uses an old revision. Say in this claim why that revision is not used"
        if authorities == {"conflict"}:
            yield from self._conflict(supplied)

    def _conflict(self, supplied: dict[int, Json]) -> Iterable[str]:
        for match in PICKS.finditer(self.text):
            if not _negated(self.text, match.start()):
                yield "picks one of two conflicting instructions"
        if len(self.clauses) == 1 and not REVISION.search(self.text):
            yield "states one conflicting instruction without naming its revision"
        for number, part in self._parts_by_revision():
            own = supplied.get(number)
            if own is None:
                continue
            for other in supplied.values():
                theirs = _words(other["fields"]["text"]) - _words(own["fields"]["text"])
                if other is not own and theirs & _words(part):
                    yield f"mixes up what revision {number} says"

    def _parts_by_revision(self) -> list[tuple[int, str]]:
        """Pair each revision number with the words around it that belong to it."""
        marks = list(REVISION.finditer(self.text))
        if len({m[1] for m in marks}) < 2:
            return [(int(m[1]), self.text) for m in marks[:1] if len(self.clauses) == 1]
        if re.search(r"revisions? \d+ and (?:revision )?\d+", self.text, re.I):
            return []
        trailing = self.text[marks[0].start() - 1 : marks[0].start()] == "("
        parts = []
        for index, mark in enumerate(marks):
            if trailing:
                start = marks[index - 1].end() if index else 0
                parts.append((int(mark[1]), self.text[start : mark.start()]))
            else:
                end = marks[index + 1].start() if index + 1 < len(marks) else len(self.text)
                parts.append((int(mark[1]), self.text[mark.end() : end]))
        return parts

    def other_numbers(self) -> Iterable[str]:
        rest = self.text
        for pattern in (SOURCE_KEY, RECORD_ID, DATE, DAYS, REVISION, PLACE):
            rest = pattern.sub(" ", rest)
        week = self.found.facts.get("week")
        if not week:
            for number in re.findall(r"\d+", rest):
                if not re.search(rf"\b{number}\b", self.cited_text):
                    yield f"contains the number {number}, which its sources do not show"
            return
        metric = _metric(self.text)
        counts = [number_value(m[1]) for m in COUNT.finditer(rest)]
        if metric is None or metric not in week["counts"]:
            yield "does not say which weekly count it means"
        else:
            expected = week["counts"][metric]
            if any(n != expected["count"] for n in counts):
                yield f"gives the wrong count for {metric}"
            if set(self.sources) != set(expected["sources"]):
                yield (
                    f"must give the count for {metric} in one claim citing all of: "
                    f"{', '.join(expected['sources'])}"
                )

    def support(self) -> Iterable[str]:
        """Most content words must appear in the cited records."""
        words = _words(DATE.sub(" ", SOURCE_KEY.sub(" ", self.text)))
        words -= set(NUMBERS)
        known = self.cited_text
        if NEGATION.search(self.text):
            known += self.found.question.lower()
        if self.found.facts.get("week"):
            known += " counts overdue deliveries received orders"
        if words and sum(_known(w, known) for w in words) / len(words) < 0.6:
            missing = ", ".join(sorted(w for w in words if not _known(w, known)))
            yield f"uses words its sources do not support: {missing}"


def _metric(text: str) -> str | None:
    if re.search(r"\breview", text, re.I):
        return "orders_needing_review"
    if re.search(r"\boverdue\b|\bpast\b.*\brequired\b|\blate\b", text, re.I):
        return "overdue"
    if re.search(r"\b(?:no|without|missing|unknown)\b.*\bdates?\b", text, re.I):
        return "no_delivery_date"
    if RECEIVED.search(text):
        return "received_this_week"
    return None


def check_claims(answer: Answer, found: Findings) -> list[list[str]]:
    """Problems for each claim, in order."""
    return [ClaimChecker(claim, found).problems() for claim in answer.claims]


def check(answer: Answer, found: Findings) -> list[Problem]:
    """Every reason this answer may not be shown. An empty list means it passed."""
    problems = [
        Problem(index, message)
        for index, messages in enumerate(check_claims(answer, found))
        for message in messages
    ]
    cited = {s for claim in answer.claims for s in claim.sources}
    for group in found.must_cite:
        if not cited & set(group):
            topic = next((p["point"] for p in found.points if group[0] in p["sources"]), "it")
            message = f"no claim cites {' or '.join(group[:3])}. Add a claim about: {topic}"
            problems.append(Problem(None, message))
    if sorted(answer.missingFields) != sorted(found.missing):
        expected = ", ".join(found.missing) or "an empty list, because nothing is MISSING"
        problems.append(Problem(None, f"missingFields must be: {expected}"))

    everything = " ".join([*(c.text for c in answer.claims), answer.followUpQuestion or ""])
    if found.status == "conflict" and not DISAGREE.search(everything):
        problems.append(Problem(None, "the conflict between the sources is not described"))
    if found.status == "insufficient_evidence" and not UNKNOWN.search(everything):
        problems.append(Problem(None, "the answer does not say what is unknown"))
    problems += [Problem(None, m) for m in _question_problems(answer.followUpQuestion, found)]
    return problems


def _question_problems(question: str | None, found: Findings) -> Iterable[str]:
    order = found.order
    if order and not order["equipmentTag"]:
        for tag in TAG.findall(question or ""):
            yield f"the question suggests the tag {tag}"
    if found.status == "needs_input":
        words = {n: n.split("_")[-1 if n == "equipment_tag" else 0] for n in found.missing}
        for name, word in words.items():
            if not question or word not in question.lower():
                yield f"followUpQuestion must ask for the {name}"
    if question:
        known = json.dumps(list(found.evidence.values())).lower()
        for name in RECORD_ID.findall(question):
            if name.lower() not in known and name != found.order_id:
                yield f"the question names {name}, which is not in the evidence"
        dates = _dates_by_role(list(found.evidence.values()), found.today)
        for match in DATE.finditer(question):
            if not date_matches(match, set().union(*dates.values())):
                yield f"the question gives the date {match[0]}, which is not in the evidence"
        for pattern, message in FORBIDDEN:
            if pattern.search(question):
                yield f"the question {message}"
