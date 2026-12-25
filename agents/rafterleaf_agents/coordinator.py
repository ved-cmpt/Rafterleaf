"""The coordinator: a Semantic Kernel run with bounded reads, serial model calls and a checker.

The model picks an intent and writes claims. Python plans the reads, enforces the limits,
decides the status and withholds any answer that fails the checker.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from pydantic import ValidationError
from semantic_kernel.filters import FilterTypes, FunctionInvocationContext
from semantic_kernel.functions import KernelArguments, kernel_function

from .checker import Problem, check, check_claims
from .clients import ProcurementClient, RecordsClient, ToolRefused, ToolUnavailable
from .contract import Answer, answer_schema, intent_schema
from .findings import Findings, by_kind, decide
from .kernel import SERVICE, add_prompt, chat_settings, create_kernel, prompt_arguments
from .prompts import load_prompt
from .records import DOCUMENT_ID, ORDER_ID, Json, Project

MAX_TOOL_CALLS = 6
MAX_ATTEMPTS = 2  # The first answer and one repair.
DEADLINE_SECONDS = 420
FOLLOW_UP_QUERY = "What must a delivery follow-up include?"
INTENTS = {
    "delivery_blocker": "Why a work order is held up, waiting, or what it still needs.",
    "delivery_date": "When an order's item will arrive, or whether it has arrived.",
    "procedure_or_instruction": "What a rule, procedure or instruction says: what to do, "
    "who does it, where things go or how long to keep them.",
    "weekly_counts": "How many deliveries or orders this week.",
    "other": "Anything else, such as cost, people or suppliers.",
}
# Kernel functions that may run, with the step kind and name they are recorded under.
ALLOWED = {
    ("intent", "choose"): ("model", "choose_intent"),
    ("planner", "plan_reads"): ("kernel", "plan_reads"),
    ("records", "orders_get"): ("mcp", "orders.get"),
    ("records", "assets_list_for_zone"): ("mcp", "assets.list_for_zone"),
    ("records", "documents_search"): ("mcp", "documents.search"),
    ("records", "evidence_get"): ("mcp", "evidence.get"),
    ("records", "orders_weekly_counts"): ("mcp", "orders.weekly_counts"),
    ("procurement", "delivery_variance"): ("a2a", "delivery_variance"),
    ("answer", "write"): ("model", "write_answer"),
    ("checker", "check_answer"): ("validation", "check_answer"),
}


class LimitReached(Exception):
    """The run used up its tool calls or its time, or asked for a function it may not call."""


@dataclass
class Step:
    kind: str
    name: str
    outcome: str
    ms: int
    sources: list[str]


@dataclass
class Budget:
    """Limits and the step log for one run. Installed as a kernel filter, so nothing skips it."""

    deadline: float
    steps: list[Step] = field(default_factory=list)
    tool_calls: int = 0
    model: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def guard(
        self,
        context: FunctionInvocationContext,
        proceed: Callable[[FunctionInvocationContext], Awaitable[None]],
    ) -> None:
        target = (context.function.plugin_name or "", context.function.name)
        if target not in ALLOWED:
            raise LimitReached(f"{target[1]} is not an allowed function.")
        kind, name = ALLOWED[target]
        if kind in ("mcp", "a2a"):
            if self.tool_calls >= MAX_TOOL_CALLS:
                raise LimitReached("The run reached its limit of tool calls.")
            self.tool_calls += 1
        step = Step(kind, name, "failed", 0, [])
        self.steps.append(step)
        started = time.monotonic()
        try:
            async with asyncio.timeout(self.deadline - started):
                if kind == "model":
                    async with self.model:
                        await proceed(context)
                else:
                    await proceed(context)
            value = context.result.value if context.result else None
            if isinstance(value, dict):
                step.sources = [e["source"] for e in value.get("evidence", [])]
            passed = kind != "validation" or not value
            step.outcome = "ok" if passed else "failed"
        except ToolRefused:
            step.outcome = "refused"
            raise
        except TimeoutError as error:
            raise LimitReached("The run reached its deadline.") from error
        finally:
            step.ms = round((time.monotonic() - started) * 1000)


class RecordsPlugin:
    """Typed kernel functions over the MCP session."""

    def __init__(self, client: RecordsClient) -> None:
        self.client = client

    @kernel_function(description="Read one work order and its field notes.")
    async def orders_get(self, order_id: str) -> dict[str, Any]:
        return await self.client.call("orders.get", {"order_id": order_id})

    @kernel_function(description="List equipment tags in one zone.")
    async def assets_list_for_zone(self, zone: str) -> dict[str, Any]:
        return await self.client.call("assets.list_for_zone", {"zone": zone})

    @kernel_function(description="Search current approved procedures.")
    async def documents_search(
        self, query: str, document_id: str = "", limit: int = 3
    ) -> dict[str, Any]:
        arguments: Json = {"query": query, "limit": limit}
        if document_id:
            arguments["document_id"] = document_id
        return await self.client.call("documents.search", arguments)

    @kernel_function(description="Read the record behind one source key.")
    async def evidence_get(self, source: str) -> dict[str, Any]:
        return await self.client.call("evidence.get", {"source": source})

    @kernel_function(description="Count deliveries and orders for the report week.")
    async def orders_weekly_counts(self) -> dict[str, Any]:
        return await self.client.call("orders.weekly_counts", {})


class ProcurementPlugin:
    """A typed kernel function over the A2A agent. There is no local fallback."""

    def __init__(self, client: ProcurementClient) -> None:
        self.client = client

    @kernel_function(description="Compare one purchase order's delivery dates.")
    async def delivery_variance(self, order_id: str, po_number: str) -> dict[str, Any]:
        return await self.client.delivery_variance(order_id, po_number)


class PlannerPlugin:
    @kernel_function(description="Turn an intent into an ordered list of allowed reads.")
    def plan_reads(self, intent: str, order_id: str = "") -> list[str]:
        order = ["order"] if order_id else []
        plans = {
            "delivery_blocker": [*order, "delivery", "follow_up_rule", "zone_tags"],
            "delivery_date": [*order, "delivery"],
            "procedure_or_instruction": [*order, "documents", "old_revision"],
            "weekly_counts": ["week"],
            "other": order,
        }
        if not order_id and intent in ("delivery_blocker", "delivery_date"):
            return []
        return plans[intent]


class CheckerPlugin:
    @kernel_function(description="List every reason an answer may not be shown.")
    def check_answer(self, answer: Answer, found: Findings) -> list[Problem]:
        return check(answer, found)


@dataclass
class Prepared:
    """The evidence for one question, before any answer is written."""

    question: str
    order_id: str | None
    found: Findings | None
    steps: list[Step]
    tool_calls: int
    notice: str | None = None


@dataclass
class Outcome:
    question: str
    order_id: str | None
    status: str
    claims: list[Json]
    missing_fields: list[str]
    follow_up_question: str | None
    steps: list[Step]
    notice: str | None = None
    # Kept for the prompt comparison and never written to a recorded run.
    attempts: int = 0
    drafts: list[Json] = field(default_factory=list)


class Coordinator:
    def __init__(
        self,
        project: Project,
        records: RecordsClient,
        procurement: ProcurementClient,
        model: str,
        deadline: float = DEADLINE_SECONDS,
    ) -> None:
        self.today = project.today
        self.deadline = deadline
        self.kernel = create_kernel(model)
        self.kernel.add_plugin(RecordsPlugin(records), "records")
        self.kernel.add_plugin(ProcurementPlugin(procurement), "procurement")
        self.kernel.add_plugin(PlannerPlugin(), "planner")
        self.kernel.add_plugin(CheckerPlugin(), "checker")
        add_prompt(self.kernel, "intent", "choose", intent_schema(), 20)
        add_prompt(self.kernel, "answer", "write", {}, 600)
        self.budget = Budget(0)
        self.kernel.add_filter(FilterTypes.FUNCTION_INVOCATION, self._guard)

    async def _guard(
        self,
        context: FunctionInvocationContext,
        next: Callable[[FunctionInvocationContext], Awaitable[None]],
    ) -> None:
        """The kernel passes `next` by keyword, so the name is fixed."""
        await self.budget.guard(context, next)

    async def _call(self, plugin: str, function: str, arguments: KernelArguments) -> Any:
        """Invoke a kernel function and surface our own errors instead of the kernel's wrapper."""
        try:
            result = await self.kernel.invoke(
                plugin_name=plugin, function_name=function, arguments=arguments
            )
        except Exception as error:
            cause: BaseException | None = error
            while cause is not None:
                if isinstance(cause, ToolRefused | ToolUnavailable | LimitReached):
                    raise cause from error
                cause = cause.__cause__
            raise
        return result

    async def _read(self, plugin: str, function: str, **arguments: Any) -> Json:
        result: Json = (await self._call(plugin, function, KernelArguments(**arguments))).value
        return result

    async def ask(self, question: str, version: str) -> Outcome:
        return await self.answer(await self.prepare(question), version)

    async def prepare(self, question: str) -> Prepared:
        """Choose the intent, plan the reads and collect the evidence."""
        budget = self.budget = Budget(time.monotonic() + self.deadline)
        match = ORDER_ID.search(question)
        order_id = match[0] if match else None
        prepared = Prepared(question, order_id, None, budget.steps, 0)
        try:
            prompt = load_prompt("intent", "v1")
            payload = {"question": question, "intents": INTENTS}
            chosen = await self._call("intent", "choose", prompt_arguments(prompt.text, payload))
            intent = _intent(str(chosen))
            plan = await self._read("planner", "plan_reads", intent=intent, order_id=order_id or "")
            prepared.found = await self._collect(question, intent, order_id, list(plan))
        except ToolRefused as error:
            prepared.notice = str(error)
            prepared.found = decide(question, "other", self.today, order_id, [])
        except (ToolUnavailable, LimitReached) as error:
            prepared.notice = str(error)
        prepared.tool_calls = budget.tool_calls
        return prepared

    async def _collect(
        self, question: str, intent: str, order_id: str | None, plan: list[str]
    ) -> Findings:
        items: list[Json] = []
        weekly: Json | None = None
        order: Json = {}
        for read in plan:
            if read == "order":
                items += (await self._read("records", "orders_get", order_id=order_id))["evidence"]
                order = items[0]["fields"]
            elif read == "delivery" and order["poNumber"]:
                result = await self._read(
                    "procurement",
                    "delivery_variance",
                    order_id=order_id,
                    po_number=order["poNumber"],
                )
                items += result["evidence"]
            elif read == "follow_up_rule":
                result = await self._read(
                    "records", "documents_search", query=FOLLOW_UP_QUERY, limit=1
                )
                items += result["evidence"]
            elif read == "zone_tags" and not order["equipmentTag"]:
                # Shows a person which tags are possible. The model never sees them.
                await self._read("records", "assets_list_for_zone", zone=order["zone"])
            elif read == "documents":
                named = DOCUMENT_ID.search(question)
                document_id = named[0] if named else order.get("documentId") or ""
                items += await self._documents(question, document_id)
            elif read == "old_revision":
                items += await self._old_revision(by_kind(items, "clause"))
            elif read == "week":
                weekly = await self._read("records", "orders_weekly_counts")
                items += weekly["evidence"]
        return decide(question, intent, self.today, order_id, items, weekly)

    async def _documents(self, question: str, document_id: str) -> list[Json]:
        result = await self._read(
            "records", "documents_search", query=question, document_id=document_id
        )
        self._not_used = result["notUsed"]
        evidence: list[Json] = result["evidence"]
        # A conflict or an exact match on the best document is enough. Other documents distract.
        best = evidence[0]["fields"]["documentId"] if evidence else None
        return [e for e in evidence if e["fields"]["documentId"] == best]

    async def _old_revision(self, clauses: list[Json]) -> list[Json]:
        """Read the same clause in the newest superseded revision, to explain why it is not used."""
        if not clauses or clauses[0]["authority"] != "current":
            return []
        top = clauses[0]["fields"]
        old = [
            n["revision"]
            for n in self._not_used
            if n["documentId"] == top["documentId"] and n["reason"] == "superseded"
        ]
        if not old:
            return []
        source = f"{top['documentId']}@{max(old)}:p{top['page']}:c{top['clause']}"
        result = await self._read("records", "evidence_get", source=source)
        evidence: list[Json] = result["evidence"]
        return evidence

    async def answer(self, prepared: Prepared, version: str) -> Outcome:
        """Write and check one answer. Only a checked answer leaves this function."""
        found = prepared.found
        budget = self.budget = Budget(time.monotonic() + self.deadline)
        budget.steps += prepared.steps
        budget.tool_calls = prepared.tool_calls
        outcome = Outcome(
            prepared.question, prepared.order_id, "unavailable", [], [], None, budget.steps
        )
        outcome.notice = prepared.notice
        if found is None:
            return outcome
        if not found.evidence:
            outcome.status = "insufficient_evidence"
            outcome.notice = "The records available to this session do not cover the question."
            return outcome

        prompt = load_prompt("answer", version)
        schema = answer_schema(list(found.evidence))
        payload = found.payload()
        for outcome.attempts in range(1, MAX_ATTEMPTS + 1):
            arguments = prompt_arguments(prompt.text, payload)
            arguments.execution_settings = {SERVICE: chat_settings(schema, 600)}
            try:
                raw = str(await self._call("answer", "write", arguments))
                draft, problems = await self._check(raw, found)
            except LimitReached as error:
                outcome.notice = str(error)
                return outcome
            written = draft.model_dump() if draft else {"invalid": raw[:500]}
            reasons = [_describe(p) for p in problems]
            by_claim = check_claims(draft, found) if draft else []
            outcome.drafts.append(
                {"answer": written, "problems": reasons, "claimProblems": by_claim}
            )
            budget.steps[-2].sources = _cited(draft, found)
            if draft and not problems:
                outcome.status = found.status
                outcome.claims = [c.model_dump() for c in draft.claims]
                outcome.missing_fields = list(draft.missingFields)
                outcome.follow_up_question = draft.followUpQuestion
                return outcome
            payload = found.payload() | {
                "correction": {
                    "previousAnswer": written,
                    "problems": reasons,
                    "task": "Write a new answer that fixes every problem listed.",
                }
            }
        outcome.notice = "The answer did not pass the checker, so it is not shown."
        return outcome

    async def _check(self, raw: str, found: Findings) -> tuple[Answer | None, list[Problem]]:
        try:
            draft = Answer.model_validate_json(raw)
        except ValidationError:
            self.budget.steps.append(Step("validation", "check_answer", "failed", 0, []))
            return None, [Problem(None, "the answer is not valid for the response schema")]
        result = await self._call(
            "checker", "check_answer", KernelArguments(answer=draft, found=found)
        )
        return draft, list(result.value)


def _intent(raw: str) -> str:
    """The schema only allows known intents, but a cut-off reply still has to land somewhere."""
    return next((name for name in INTENTS if f'"{name}"' in raw), "other")


def _describe(problem: Problem) -> str:
    where = "answer" if problem.claim is None else f"claim {problem.claim + 1}"
    return f"{where}: {problem.message}"


def _cited(draft: Answer | None, found: Findings) -> list[str]:
    keys = [s for c in draft.claims for s in c.sources] if draft else []
    return [k for k in dict.fromkeys(keys) if k in found.evidence]
