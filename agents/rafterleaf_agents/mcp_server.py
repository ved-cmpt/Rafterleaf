"""Read-only MCP server over stdio.

The project and caller come from the process environment. No tool accepts a project,
a path, a URL or a query language, and unknown arguments are rejected by the schema.
"""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import Awaitable, Callable

import mcp.types as types
from mcp.server.lowlevel import Server
from mcp.server.stdio import stdio_server

from . import records
from .records import Json, NotFound, Project
from .search import SearchUnavailable, embedder_from_environment, search_async
from .settings import AccessRefused, bound_project

MAX_ROWS = 10
MAX_BYTES = 16_000


def _schema(required: list[str], **properties: Json) -> Json:
    return {
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": False,
    }


def _text(pattern: str, description: str) -> Json:
    return {"type": "string", "pattern": pattern, "maxLength": 60, "description": description}


DOCUMENT_ID = _text(r"^[A-Z]{2}-\d{2}$", "Exact document ID, for example RC-07")


async def orders_get(project: Project, arguments: Json) -> Json:
    order = records.order_evidence(project, arguments["order_id"])
    notes = records.notes_for_order(project, arguments["order_id"])
    return {"evidence": [order, *notes[: MAX_ROWS - 1]]}


async def assets_list_for_zone(project: Project, arguments: Json) -> Json:
    tags = [a["tag"] for a in project.assets if a["zone"] == arguments["zone"]]
    return {"evidence": [records.asset_evidence(project, t) for t in tags[:MAX_ROWS]]}


def _stems(text: str) -> set[str]:
    return {word[:4] for word in re.findall(r"[a-z]{4,}", text.lower())}


async def documents_search(project: Project, arguments: Json) -> Json:
    """Exact document IDs are read directly. Everything else is a ranked search."""
    limit = arguments.get("limit", 3)
    document_id = arguments.get("document_id")
    if document_id:
        usable = [
            r
            for r in records.revisions(project, document_id)
            if r.authority in ("current", "conflict")
        ]
        found = [records.clause_evidence(r, c) for r in usable for c in r.document["clauses"]]
        asked = _stems(arguments["query"])
        found.sort(key=lambda item: -len(asked & _stems(item["fields"]["text"])))
        ranking: list[Json] = []
        mode = "exact"
    else:
        ranking = await search_async(
            project, embedder_from_environment(), arguments["query"], limit
        )
        found = [records.resolve(project, hit["source"]) for hit in ranking]
        mode = "hybrid"
    found = found[:MAX_ROWS]
    others = []
    for name in dict.fromkeys(item["fields"]["documentId"] for item in found):
        for revision in records.revisions(project, name):
            if revision.authority not in ("current", "conflict"):
                others.append(
                    {
                        "documentId": name,
                        "revision": revision.document["revision"],
                        "effective": revision.document["effective"],
                        "reason": revision.authority,
                    }
                )
    return {"mode": mode, "evidence": found, "ranking": ranking, "notUsed": others}


async def evidence_get(project: Project, arguments: Json) -> Json:
    return {"evidence": [records.resolve(project, arguments["source"])]}


async def orders_weekly_counts(project: Project, arguments: Json) -> Json:
    counts = records.weekly_counts(project)
    keys = dict.fromkeys(k for m in counts["metrics"].values() for k in m["sources"])
    return counts | {"evidence": [records.resolve(project, k) for k in keys][: 2 * MAX_ROWS]}


Handler = Callable[[Project, Json], Awaitable[Json]]
TOOLS: dict[str, tuple[Handler, str, Json]] = {
    "orders.get": (
        orders_get,
        "Read one work order and its field notes.",
        _schema(["order_id"], order_id=_text(r"^WO-\d{4}$", "Work order ID")),
    ),
    "assets.list_for_zone": (
        assets_list_for_zone,
        "List equipment tags in one zone.",
        _schema(["zone"], zone=_text(r"^[A-Z]$", "Zone letter")),
    ),
    "documents.search": (
        documents_search,
        "Search current approved procedures, or read one by its exact ID.",
        _schema(
            ["query"],
            query={"type": "string", "minLength": 3, "maxLength": 300},
            document_id=DOCUMENT_ID,
            limit={"type": "integer", "minimum": 1, "maximum": 5},
        ),
    ),
    "evidence.get": (
        evidence_get,
        "Read the record behind one source key.",
        _schema(["source"], source=_text(r"^[A-Z]{1,2}-\d{2,4}@[\w:]+$", "Source key")),
    ),
    "orders.weekly_counts": (
        orders_weekly_counts,
        "Count deliveries and orders for the current report week.",
        _schema([]),
    ),
}


def refusal(code: str, message: str) -> types.CallToolResult:
    text = json.dumps({"error": code, "message": message})
    return types.CallToolResult(content=[types.TextContent(type="text", text=text)], isError=True)


def create_server() -> Server[object, object]:
    server: Server[object, object] = Server("rafterleaf-records", version="0.1.0")

    async def list_tools() -> list[types.Tool]:
        return [
            types.Tool(
                name=name,
                description=description,
                inputSchema=schema,
                annotations=types.ToolAnnotations(readOnlyHint=True, openWorldHint=False),
            )
            for name, (_, description, schema) in TOOLS.items()
        ]

    async def call_tool(name: str, arguments: Json) -> Json | types.CallToolResult:
        if name not in TOOLS:
            return refusal("refused", "Unknown tool.")
        handler, _, _ = TOOLS[name]
        try:
            project = bound_project()
            result = await handler(project, arguments)
        except AccessRefused as error:
            return refusal("refused", str(error))
        except NotFound:
            return refusal("not_found", "No such record in this project.")
        except SearchUnavailable as error:
            return refusal("unavailable", str(error))
        if len(json.dumps(result).encode()) > MAX_BYTES:
            return refusal("too_large", "The result is over the size limit.")
        return result

    server.list_tools()(list_tools)  # type: ignore[no-untyped-call]
    server.call_tool()(call_tool)
    return server


async def serve() -> None:
    server = create_server()
    async with stdio_server() as (reader, writer):
        await server.run(reader, writer, server.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(serve())
