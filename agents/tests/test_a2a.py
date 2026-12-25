"""Real A2A exchanges: the procurement agent runs as a separate process on loopback."""

from __future__ import annotations

import asyncio
import os

import httpx
import pytest

from rafterleaf_agents import grants
from rafterleaf_agents.clients import (
    ProcurementClient,
    ToolRefused,
    ToolUnavailable,
    procurement_service,
)
from rafterleaf_agents.records import Json

from .conftest import COORDINATOR

PORT = int(os.environ.get("RAFTERLEAF_TEST_A2A_PORT", "8021"))


def grant(key: str, **changes: object) -> str:
    values: dict[str, object] = {
        "project": "CY",
        "caller": "cy-alex",
        "order_id": "WO-1042",
        "po_number": "PO-318",
    }
    return grants.issue(key, **(values | changes))  # type: ignore[arg-type]


def test_card_message_and_refusals() -> None:
    key = grants.new_key()

    async def run() -> tuple[Json, Json]:
        async with procurement_service(COORDINATOR, PORT, key):
            client = ProcurementClient(PORT, key, COORDINATOR)
            async with httpx.AsyncClient(trust_env=False) as http:
                card = await client.card(http)
                assert [s.id for s in card.skills] == ["delivery_variance"]
                anonymous = await http.post(f"{client.url}/", json={})
                assert anonymous.status_code == 401
            late = await client.delivery_variance("WO-1042", "PO-318")
            unknown = await client.delivery_variance("WO-1044", "PO-319")

            once = grant(key)
            await client.delivery_variance("WO-1042", "PO-318", once)
            refused = {
                "used twice": ("PO-318", once),
                "other project": ("PO-318", grant(key, project="PY")),
                "expired": ("PO-318", grant(key, lifetime=-1)),
                "too long": ("PO-318", grant(key, lifetime=3600)),
                "wrong key": ("PO-318", grant(grants.new_key())),
                "altered": ("PO-318", grant(key) + "0"),
                "unrelated purchase order": ("PO-319", grant(key, po_number="PO-319")),
                "not what was granted": ("PO-319", grant(key)),
            }
            for reason, (po_number, token) in refused.items():
                with pytest.raises(ToolRefused):
                    await client.delivery_variance("WO-1042", po_number, token)
                    pytest.fail(reason)
            return late, unknown

    late, unknown = asyncio.run(run())
    assert (late["status"], late["varianceKind"], late["varianceDays"]) == (
        "expected_late",
        "forecast",
        4,
    )
    assert late["evidence"][0]["source"] == "PO-318@v1:Deliveries:8"
    assert (unknown["status"], unknown["varianceDays"]) == ("no_date", None)


def test_a_slow_or_absent_agent_is_unavailable() -> None:
    key = grants.new_key()

    async def run() -> None:
        async with procurement_service(COORDINATOR, PORT, key, delay=5):
            with pytest.raises(ToolUnavailable, match="Delivery status is unavailable"):
                await ProcurementClient(PORT, key, COORDINATOR, timeout=1).delivery_variance(
                    "WO-1042", "PO-318"
                )
        with pytest.raises(ToolUnavailable):
            await ProcurementClient(PORT, key, COORDINATOR, timeout=2).delivery_variance(
                "WO-1042", "PO-318"
            )

    asyncio.run(run())
