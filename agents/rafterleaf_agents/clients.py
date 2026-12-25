"""Protocol clients: an MCP session over stdio and an A2A client for the procurement agent."""

from __future__ import annotations

import asyncio
import json
import sys
import time
from asyncio.subprocess import Process
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta

import httpx
from a2a.client import A2ACardResolver, ClientConfig, create_client
from a2a.client.client import ClientCallContext
from a2a.client.errors import A2AClientError
from a2a.helpers import get_data_parts, new_data_message
from a2a.types import AgentCard, Role, SendMessageRequest, TaskState
from a2a.utils.errors import A2AError
from mcp import ClientSession, McpError, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.types import TextContent

from . import grants
from .procurement_service import AGENT_NAME, SKILL
from .records import Json
from .settings import (
    A2A_DELAY,
    A2A_PORT,
    CALLER,
    DATA,
    DATABASE,
    EMBEDDER,
    GRANT_KEY,
    LOOPBACK,
    PROJECT,
    Session,
    child_environment,
)


class ToolRefused(Exception):
    """The tool answered, and the answer was no."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class ToolUnavailable(Exception):
    """The tool could not be reached or did not answer in time."""


class RecordsClient:
    def __init__(self, session: ClientSession, timeout: float = 30) -> None:
        self.session = session
        self.timeout = timedelta(seconds=timeout)

    async def call(self, name: str, arguments: Json) -> Json:
        try:
            result = await self.session.call_tool(name, arguments, self.timeout)
        except McpError as error:
            raise ToolUnavailable(f"{name} did not answer.") from error
        if result.isError:
            text = next((c.text for c in result.content if isinstance(c, TextContent)), "")
            try:
                problem = json.loads(text)
                code, message = problem["error"], problem["message"]
            except (ValueError, TypeError, KeyError):
                code, message = "refused", "The arguments were not accepted."
            if code == "unavailable":
                raise ToolUnavailable(message)
            raise ToolRefused(code, message)
        if result.structuredContent is None:
            raise ToolUnavailable(f"{name} returned no structured result.")
        return result.structuredContent


@asynccontextmanager
async def records_client(session: Session | None) -> AsyncIterator[RecordsClient]:
    """Start the MCP server as a child process bound to one project and caller."""
    scope = {PROJECT: session.project, CALLER: session.caller} if session else {}
    server = StdioServerParameters(
        command=sys.executable,
        args=["-m", "rafterleaf_agents.mcp_server"],
        env=child_environment(DATA, EMBEDDER, *DATABASE, **scope),
    )
    async with stdio_client(server) as (reader, writer), ClientSession(reader, writer) as client:
        await client.initialize()
        yield RecordsClient(client)


def _http_status(error: BaseException | None) -> int | None:
    """Find the HTTP status behind an SDK error, which wraps the original exception."""
    while error is not None:
        if isinstance(error, httpx.HTTPStatusError):
            return error.response.status_code
        error = error.__cause__
    return None


class ProcurementClient:
    def __init__(self, port: int, key: str, session: Session, timeout: float = 10) -> None:
        self.url = f"http://{LOOPBACK}:{port}"
        self.key, self.session, self.timeout = key, session, timeout

    async def card(self, http: httpx.AsyncClient) -> AgentCard:
        card = await A2ACardResolver(http, self.url).get_agent_card()
        interfaces = [(i.protocol_binding, i.url) for i in card.supported_interfaces]
        if (
            card.name != AGENT_NAME
            or SKILL not in [s.id for s in card.skills]
            or interfaces != [("JSONRPC", f"{self.url}/")]
        ):
            raise ToolRefused("refused", "The agent card is not the expected procurement agent.")
        return card

    async def delivery_variance(
        self, order_id: str, po_number: str, grant: str | None = None
    ) -> Json:
        """Send one A2A message. A failure is reported; there is no local fallback."""
        token = grant or grants.issue(
            self.key,
            project=self.session.project,
            caller=self.session.caller,
            order_id=order_id,
            po_number=po_number,
        )
        data = {"skill": SKILL, "orderId": order_id, "poNumber": po_number}
        request = SendMessageRequest(message=new_data_message(data, role=Role.ROLE_USER))
        context = ClientCallContext(service_parameters={"Authorization": f"Bearer {token}"})
        try:
            async with (
                asyncio.timeout(self.timeout),
                httpx.AsyncClient(trust_env=False, timeout=self.timeout) as http,
            ):
                card = await self.card(http)
                config = ClientConfig(streaming=False, httpx_client=http)
                client = await create_client(card, client_config=config)
                events = [e async for e in client.send_message(request, context=context)]
        except (TimeoutError, httpx.HTTPError, A2AClientError, A2AError) as error:
            if _http_status(error) in (401, 403):
                raise ToolRefused("refused", "The procurement agent refused the grant.") from error
            raise ToolUnavailable("Delivery status is unavailable.") from error
        task = events[-1].task
        if task.status.state == TaskState.TASK_STATE_REJECTED:
            raise ToolRefused("refused", "The procurement agent refused the request.")
        results = [d for a in task.artifacts for d in get_data_parts(a.parts)]
        if task.status.state != TaskState.TASK_STATE_COMPLETED or len(results) != 1:
            raise ToolUnavailable("Delivery status is unavailable.")
        result: Json = results[0]
        days = result["varianceDays"]
        return result | {"varianceDays": None if days is None else int(days)}


@asynccontextmanager
async def procurement_service(
    session: Session, port: int, key: str, delay: float = 0
) -> AsyncIterator[None]:
    """Run the procurement agent as its own process until the block ends."""
    env = child_environment(
        DATA,
        **{PROJECT: session.project, CALLER: session.caller, GRANT_KEY: key},
        **{A2A_PORT: str(port), A2A_DELAY: str(delay)},
    )
    process = await asyncio.create_subprocess_exec(
        sys.executable, "-m", "rafterleaf_agents.procurement_service", env=env
    )
    try:
        await _wait_until_ready(process, port)
        yield
    finally:
        if process.returncode is None:
            process.terminate()
        await process.wait()


async def _wait_until_ready(process: Process, port: int) -> None:
    deadline = time.monotonic() + 30
    async with httpx.AsyncClient(trust_env=False) as http:
        while time.monotonic() < deadline:
            if process.returncode is not None:
                raise ToolUnavailable("The procurement agent stopped while starting.")
            try:
                await A2ACardResolver(http, f"http://{LOOPBACK}:{port}").get_agent_card()
                return
            except (A2AClientError, httpx.HTTPError):
                await asyncio.sleep(0.2)
    raise ToolUnavailable("The procurement agent did not start.")
