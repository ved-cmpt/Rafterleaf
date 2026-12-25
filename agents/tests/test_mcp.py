"""Real MCP sessions: the server runs as a child process and talks over stdio."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable

import pytest

from rafterleaf_agents.clients import RecordsClient, ToolRefused, ToolUnavailable, records_client
from rafterleaf_agents.records import Json
from rafterleaf_agents.settings import Session

from .conftest import COORDINATOR


def with_session[T](
    use: Callable[[RecordsClient], Awaitable[T]], session: Session | None = COORDINATOR
) -> T:
    async def run() -> T:
        async with records_client(session) as client:
            return await use(client)

    return asyncio.run(run())


def refused(session: Session | None, name: str, arguments: Json) -> ToolRefused:
    async def use(client: RecordsClient) -> ToolRefused:
        with pytest.raises(ToolRefused) as problem:
            await client.call(name, arguments)
        return problem.value

    return with_session(use, session)


def test_only_the_five_read_tools_are_listed() -> None:
    async def use(client: RecordsClient) -> list[tuple[str, bool | None, bool]]:
        tools = (await client.session.list_tools()).tools
        return [
            (
                t.name,
                t.annotations.readOnlyHint if t.annotations else None,
                t.inputSchema["additionalProperties"],
            )
            for t in tools
        ]

    names = ["assets.list_for_zone", "documents.search", "evidence.get", "orders.get"]
    expected = [(n, True, False) for n in [*names, "orders.weekly_counts"]]
    assert sorted(with_session(use)) == expected


def test_reads_return_records_with_source_keys() -> None:
    async def use(client: RecordsClient) -> list[Json]:
        return [
            await client.call("orders.get", {"order_id": "WO-1042"}),
            await client.call("assets.list_for_zone", {"zone": "B"}),
            await client.call("evidence.get", {"source": "RC-07@2:p2:c4"}),
            await client.call("orders.weekly_counts", {}),
        ]

    order, assets, clause, week = with_session(use)
    assert [e["source"] for e in order["evidence"]] == ["WO-1042@v1:Orders:5", "FN-41@v1"]
    assert [e["fields"]["tag"] for e in assets["evidence"]] == ["P-204", "P-205"]
    assert clause["evidence"][0]["authority"] == "superseded"
    assert week["metrics"]["overdue"]["count"] == 1


@pytest.mark.parametrize(
    ("session", "name", "arguments", "code"),
    [
        (None, "orders.get", {"order_id": "WO-1042"}, "refused"),
        (Session("CY", "py-rae"), "orders.get", {"order_id": "WO-1042"}, "refused"),
        (Session("ZZ", "cy-alex"), "orders.weekly_counts", {}, "refused"),
        (COORDINATOR, "orders.get", {"order_id": "WO-1042", "project": "PY"}, "refused"),
        (COORDINATOR, "orders.get", {"order_id": "' OR 1=1"}, "refused"),
        (COORDINATOR, "evidence.get", {"source": "../data/seed.json"}, "refused"),
        (COORDINATOR, "documents.search", {"query": "x" * 301}, "refused"),
        (COORDINATOR, "documents.search", {"query": "dock", "limit": 500}, "refused"),
        (COORDINATOR, "orders.approve", {"order_id": "WO-1042"}, "refused"),
        (COORDINATOR, "orders.get", {"order_id": "WO-2001"}, "not_found"),
        (COORDINATOR, "evidence.get", {"source": "PO-401@v1:Deliveries:2"}, "not_found"),
        (COORDINATOR, "documents.search", {"query": "dock", "document_id": "PY-01"}, "not_found"),
    ],
)
def test_requests_outside_the_session_are_refused(
    session: Session | None, name: str, arguments: Json, code: str
) -> None:
    problem = refused(session, name, arguments)
    assert problem.code == code
    assert "PY-ONLY" not in str(problem)


def test_exact_document_reads_mark_conflicts_and_old_revisions() -> None:
    async def use(client: RecordsClient) -> list[Json]:
        return [
            await client.call("documents.search", {"query": "storage", "document_id": d})
            for d in ("ST-09", "RC-07", "IC-12")
        ]

    storage, receiving, draft = with_session(use)
    assert {e["authority"] for e in storage["evidence"]} == {"conflict"}
    assert {e["fields"]["revision"] for e in receiving["evidence"]} == {3}
    assert receiving["notUsed"] == [
        {
            "documentId": "RC-07",
            "revision": 2,
            "effective": "2026-09-01",
            "reason": "superseded",
        }
    ]
    assert draft["evidence"] == []


def test_search_without_a_database_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PGHOST", "127.0.0.1")
    monkeypatch.setenv("PGPORT", "1")

    async def use(client: RecordsClient) -> None:
        with pytest.raises(ToolUnavailable):
            await client.call("documents.search", {"query": "delivery follow-up"})

    with_session(use)


@pytest.mark.database
def test_hybrid_search_uses_current_revisions_only(index: None) -> None:
    async def use(client: RecordsClient) -> Json:
        query = "What must a delivery follow-up include? purchase order number"
        return await client.call("documents.search", {"query": query, "limit": 5})

    result = with_session(use)
    assert result["mode"] == "hybrid"
    assert result["evidence"][0]["source"] == "RC-07@3:p2:c4"
    assert result["ranking"][0]["keywordRank"] == 1
    assert result["ranking"][0]["vectorRank"] == 1
    assert {e["authority"] for e in result["evidence"]} <= {"current", "conflict"}


@pytest.mark.database
def test_search_never_crosses_projects(index: None) -> None:
    query = {"query": "Pine Yard deliveries go to the east dock", "limit": 5}

    async def use(client: RecordsClient) -> Json:
        return await client.call("documents.search", query)

    assert "PY-ONLY" not in json.dumps(with_session(use))
    other = with_session(use, Session("PY", "py-rae"))
    assert other["evidence"][0]["source"] == "PY-01@1:p1:c1"


@pytest.mark.database
def test_search_refuses_an_index_from_another_model(
    index: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    from rafterleaf_agents import search
    from rafterleaf_agents.records import load_projects
    from rafterleaf_agents.settings import data_files

    embedder = search.HashEmbedder()
    embedder.name = "another-model"
    with pytest.raises(search.SearchUnavailable):
        search.search(load_projects(data_files())["CY"], embedder, "delivery", 3)
