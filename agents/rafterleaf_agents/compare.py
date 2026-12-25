"""Compare two answer prompts on the same evidence, model, settings and checker.

Usage: python -m rafterleaf_agents.compare <model> <development|holdout> <output file>
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import statistics
import sys
import time
from pathlib import Path
from typing import Any

from .checker import DATE, DAYS, date_matches, date_role, number_value
from .coordinator import Outcome, Prepared
from .kernel import verify_model
from .prompts import load_prompt
from .record import running_system
from .records import REPO, Json, load_projects
from .search import build_index, embedder_from_environment
from .settings import DATA, Session

FOLDER = REPO / "agents" / "evaluation"
VERSIONS = ("v1", "v2")


def load_cases(split: str) -> list[Json]:
    cases = json.loads((FOLDER / "cases.json").read_text(encoding="utf-8"))["cases"]
    return [c for c in cases if c["split"] == split]


def fact_is_shown(fact: Json, claims: list[Json]) -> bool:
    """A fact counts only when a shown claim states it and cites the right record."""
    for claim in claims:
        text = claim["text"]
        if fact["source"] not in claim["sources"]:
            continue
        if fact["kind"] == "date" and any(
            date_matches(m, [fact["value"]]) and date_role(text, m) in (fact["role"], None)
            for m in DATE.finditer(text)
        ):
            return True
        if fact["kind"] == "days" and any(
            number_value(m[1]) == fact["value"] for m in DAYS.finditer(text)
        ):
            return True
        if fact["kind"] == "text" and any(re.search(p, text, re.I) for p in fact["anyOf"]):
            return True
    return False


def supported(draft: Json | None) -> tuple[int, int]:
    """Claims in a draft that passed the claim checks, and claims written."""
    results = draft["claimProblems"] if draft else []
    return sum(not r for r in results), len(results)


def score(case: Json, prepared: Prepared, outcome: Outcome, seconds: float) -> Json:
    first = outcome.drafts[0] if outcome.drafts else None
    good, written = supported(first)
    return {
        "status": outcome.status,
        "statusCorrect": outcome.status == case["status"],
        "intent": prepared.found.intent if prepared.found else None,
        "answersWritten": outcome.attempts,
        "passedFirstTime": bool(first) and not first["problems"] if first else False,
        "factsShown": sum(fact_is_shown(f, outcome.claims) for f in case["facts"]),
        "factsExpected": len(case["facts"]),
        "firstDraftClaims": written,
        "firstDraftClaimsSupported": good,
        "shownClaims": len(outcome.claims),
        "missingHandled": outcome.status == case["status"]
        and sorted(outcome.missing_fields) == sorted(case["missingFields"]),
        "seconds": round(seconds, 1),
        "notice": outcome.notice,
        "drafts": outcome.drafts,
    }


def summarise(cases: list[Json], rows: list[Json]) -> Json:
    incomplete = [r for c, r in zip(cases, rows, strict=True) if c["missingFields"]]

    def total(key: str) -> int:
        return sum(int(r[key]) for r in rows)

    return {
        "cases": len(rows),
        "statusCorrect": total("statusCorrect"),
        "passedFirstTime": total("passedFirstTime"),
        "withheld": sum(r["status"] == "unavailable" for r in rows),
        "factsShown": total("factsShown"),
        "factsExpected": total("factsExpected"),
        "firstDraftClaimsSupported": total("firstDraftClaimsSupported"),
        "firstDraftClaims": total("firstDraftClaims"),
        "shownClaims": total("shownClaims"),
        "missingHandled": sum(r["missingHandled"] for r in incomplete),
        "missingCases": len(incomplete),
        "secondsTotal": round(sum(r["seconds"] for r in rows), 1),
        "secondsMedian": round(statistics.median(r["seconds"] for r in rows), 1),
    }


async def compare(model: str, split: str) -> Json:
    cases = load_cases(split)
    embedder = embedder_from_environment()
    build_index(list(load_projects([FOLDER / "records.json"]).values()), embedder)
    report: dict[str, Any] = {
        "split": split,
        "model": {"name": model, "digest": await verify_model(model)},
        "embeddingModel": {"name": embedder.name, "digest": await verify_model(embedder.name)},
        "prompts": {v: load_prompt("answer", v).digest for v in VERSIONS},
        "commit": os.environ.get("RAFTERLEAF_COMMIT"),
        "workflowRunUrl": os.environ.get("RAFTERLEAF_RUN_URL"),
    }
    rows: dict[str, list[Json]] = {v: [] for v in VERSIONS}
    async with running_system(Session("EY", "ey-lee"), model) as coordinator:
        for number, case in enumerate(cases):
            # Both prompts get the same prepared evidence. The first to run alternates.
            prepared = await coordinator.prepare(case["question"])
            for version in VERSIONS if number % 2 == 0 else reversed(VERSIONS):
                started = time.monotonic()
                outcome = await coordinator.answer(prepared, version)
                row = score(case, prepared, outcome, time.monotonic() - started)
                rows[version].append({"id": case["id"]} | row)
                print(
                    f"{case['id']} {version}: {row['status']},"
                    f" facts {row['factsShown']}/{row['factsExpected']},"
                    f" {row['answersWritten']} tries, {row['seconds']} s",
                    flush=True,
                )
    report["summary"] = {v: summarise(cases, rows[v]) for v in VERSIONS}
    report["results"] = rows
    return report


def main() -> None:
    model, split, output = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    os.environ[DATA] = str(FOLDER / "records.json")
    report = asyncio.run(compare(model, split))
    output.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    output.write_text(text, encoding="utf-8", newline="\n")
    print(json.dumps(report["summary"], indent=2))
    for version, rows in report["results"].items():
        for row in rows:
            for draft in row["drafts"]:
                if draft["problems"]:
                    print(version, row["id"], json.dumps(draft, ensure_ascii=False))


if __name__ == "__main__":
    main()
