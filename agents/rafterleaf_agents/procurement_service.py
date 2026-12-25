"""Procurement agent: a separate A2A service that reports one purchase order's delivery variance."""

from __future__ import annotations

import asyncio
import os
from typing import Any

import uvicorn
from a2a.helpers import get_data_parts, new_data_part, new_task_from_user_message, new_text_message
from a2a.server.agent_execution import AgentExecutor, RequestContext
from a2a.server.context import ServerCallContext
from a2a.server.events import EventQueue
from a2a.server.request_handlers import DefaultRequestHandler
from a2a.server.routes import create_agent_card_routes, create_jsonrpc_routes
from a2a.server.routes.common import DefaultServerCallContextBuilder
from a2a.server.tasks import InMemoryTaskStore, TaskUpdater
from a2a.types import (
    AgentCapabilities,
    AgentCard,
    AgentInterface,
    AgentSkill,
    HTTPAuthSecurityScheme,
    SecurityRequirement,
    SecurityScheme,
    StringList,
)
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .grants import Grant, GrantChecker, GrantRefused
from .records import Json, NotFound, Project, delivery_evidence, order_evidence, variance
from .settings import A2A_DELAY, A2A_PORT, DEFAULT_A2A_PORT, GRANT_KEY, LOOPBACK, bound_project

AGENT_NAME = "Rafterleaf procurement agent"
AGENT_VERSION = "0.1.0"
SKILL = "delivery_variance"
CARD_PATH = "/.well-known/agent-card.json"


def agent_card(port: int) -> AgentCard:
    return AgentCard(
        name=AGENT_NAME,
        description="Reports required, expected and received dates for one purchase order.",
        version=AGENT_VERSION,
        supported_interfaces=[
            AgentInterface(
                protocol_binding="JSONRPC", url=f"http://{LOOPBACK}:{port}/", protocol_version="1.0"
            )
        ],
        capabilities=AgentCapabilities(streaming=False),
        default_input_modes=["application/json"],
        default_output_modes=["application/json"],
        skills=[
            AgentSkill(
                id=SKILL,
                name="Delivery variance",
                description="Compares a purchase order's dates in calendar days. Read only.",
                tags=["procurement", "delivery"],
                input_modes=["application/json"],
                output_modes=["application/json"],
            )
        ],
        security_schemes={
            "grant": SecurityScheme(
                http_auth_security_scheme=HTTPAuthSecurityScheme(scheme="bearer")
            )
        },
        security_requirements=[SecurityRequirement(schemes={"grant": StringList()})],
    )


def delivery_status(delivery: Json, days: int | None) -> str:
    if delivery["received"]:
        return "received"
    if days is None:
        return "no_date"
    return "expected_late" if days > 0 else "expected_on_time"


def finding(project: Project, grant: Grant) -> Json:
    """Read only the purchase order the grant names, after checking the order really uses it."""
    if order_evidence(project, grant.order_id)["fields"]["poNumber"] != grant.po_number:
        raise NotFound(grant.po_number)
    item = delivery_evidence(project, grant.po_number)
    kind, days = variance(item["fields"])
    return {
        "orderId": grant.order_id,
        "varianceKind": kind,
        "varianceDays": days,
        "status": delivery_status(item["fields"], days),
        "evidence": [item],
    }


class RequireGrant:
    """Refuse any call without a valid grant for this service's project. The card stays public."""

    def __init__(self, app: ASGIApp, checker: GrantChecker, project_id: str) -> None:
        self.app, self.checker, self.project_id = app, checker, project_id

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] == CARD_PATH:
            await self.app(scope, receive, send)
            return
        scheme, _, token = Request(scope).headers.get("authorization", "").partition(" ")
        try:
            grant = self.checker.check(token if scheme.lower() == "bearer" else "")
        except GrantRefused as error:
            await JSONResponse({"error": str(error)}, 401)(scope, receive, send)
            return
        if grant.project != self.project_id:
            await JSONResponse({"error": "Not found."}, 403)(scope, receive, send)
            return
        scope["rafterleaf.grant"] = grant
        await self.app(scope, receive, send)


class GrantContextBuilder(DefaultServerCallContextBuilder):
    def build(self, request: Request) -> ServerCallContext:
        context = super().build(request)
        context.state["grant"] = request.scope["rafterleaf.grant"]
        return context


class DeliveryVarianceExecutor(AgentExecutor):
    def __init__(self, project: Project, delay: float) -> None:
        self.project, self.delay = project, delay

    async def execute(self, context: RequestContext, event_queue: EventQueue) -> None:
        if context.message is None:
            raise ValueError("A message is required.")
        task = context.current_task or new_task_from_user_message(context.message)
        await event_queue.enqueue_event(task)
        updater = TaskUpdater(event_queue, task.id, task.context_id)
        await updater.start_work()
        if self.delay:
            await asyncio.sleep(self.delay)
        grant: Grant = context.call_context.state["grant"]
        asked: list[Any] = get_data_parts(context.message.parts)
        wanted = {"skill": SKILL, "orderId": grant.order_id, "poNumber": grant.po_number}
        try:
            if asked != [wanted]:
                raise NotFound("request")
            result = finding(self.project, grant)
        except NotFound:
            message = new_text_message("The grant does not cover this request.")
            await updater.reject(message)
            return
        await updater.add_artifact([new_data_part(result, "application/json")], name=SKILL)
        await updater.complete()

    async def cancel(self, context: RequestContext, event_queue: EventQueue) -> None:
        raise NotImplementedError("Requests finish at once, so there is nothing to cancel.")


def create_app(project: Project, key: str, port: int, delay: float = 0) -> Starlette:
    card = agent_card(port)
    handler = DefaultRequestHandler(
        agent_executor=DeliveryVarianceExecutor(project, delay),
        task_store=InMemoryTaskStore(),
        agent_card=card,
    )
    return Starlette(
        routes=[
            *create_agent_card_routes(card),
            *create_jsonrpc_routes(handler, "/", context_builder=GrantContextBuilder()),
        ],
        middleware=[Middleware(RequireGrant, checker=GrantChecker(key), project_id=project.id)],
    )


def main() -> None:
    port = int(os.environ.get(A2A_PORT, DEFAULT_A2A_PORT))
    delay = float(os.environ.get(A2A_DELAY, 0))
    app = create_app(bound_project(), os.environ.get(GRANT_KEY, ""), port, delay)
    uvicorn.run(app, host=LOOPBACK, port=port, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
