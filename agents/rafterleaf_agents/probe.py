"""Small real checks of every integration, printed as JSON. Fails on the first broken piece."""

from __future__ import annotations

import asyncio
import json
import sys
import time

from . import grants
from .clients import ProcurementClient, procurement_service, records_client
from .kernel import add_prompt, create_kernel, prompt_arguments, verify_model
from .records import Json, load_projects
from .search import build_index, embedder_from_environment
from .settings import DEFAULT_A2A_PORT, Session, data_files

SESSION = Session("CY", "cy-alex")
QUERIES = (
    "What must a delivery follow-up include?",
    "Where should spare seal kits be stored?",
    "Who does receiving reply to?",
    "What did the seal kit cost?",
    "What is the capital of France?",
)
SCHEMA: Json = {
    "type": "object",
    "properties": {"days_late": {"type": "integer"}, "sentence": {"type": "string"}},
    "required": ["days_late", "sentence"],
    "additionalProperties": False,
}


async def measure_model(name: str, evidence: Json) -> Json:
    digest = await verify_model(name)
    kernel = create_kernel(name)
    add_prompt(kernel, "probe", "describe", SCHEMA, 120)
    instructions = "Say in one sentence how late the delivery is expected. Use only the record."
    runs = []
    for _ in range(3):
        started = time.monotonic()
        result = await kernel.invoke(
            plugin_name="probe",
            function_name="describe",
            arguments=prompt_arguments(instructions, evidence),
        )
        if result is None:
            raise RuntimeError("The kernel returned nothing.")
        raw = result.value[0].inner_content
        runs.append(
            {
                "seconds": round(time.monotonic() - started, 1),
                "answer": json.loads(str(result)),
                "promptTokens": raw.prompt_eval_count,
                "answerTokensPerSecond": round(raw.eval_count / raw.eval_duration * 1e9, 1),
            }
        )
    return {"model": name, "digest": digest, "runs": runs}


async def main() -> None:
    report: Json = {}
    report["indexed"] = build_index(
        list(load_projects(data_files()).values()), embedder_from_environment()
    )
    async with records_client(SESSION) as records:
        tools = (await records.session.list_tools()).tools
        report["mcpTools"] = [t.name for t in tools]
        report["mcpCall"] = await records.call("orders.get", {"order_id": "WO-1042"})
        report["search"] = {}
        for query in QUERIES:
            hits = await records.call("documents.search", {"query": query, "limit": 5})
            report["search"][query] = hits["ranking"]
    key = grants.new_key()
    async with procurement_service(SESSION, DEFAULT_A2A_PORT, key):
        client = ProcurementClient(DEFAULT_A2A_PORT, key, SESSION)
        report["a2a"] = await client.delivery_variance("WO-1042", "PO-318")
    report["models"] = [await measure_model(name, report["a2a"]) for name in sys.argv[1:]]
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
