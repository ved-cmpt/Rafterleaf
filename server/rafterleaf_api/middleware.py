"""Runs before any route: trace ID, request limits, body limit and one log line."""

import json
import logging
import time
from collections import OrderedDict
from collections.abc import Callable
from uuid import uuid4

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .config import Settings
from .errors import ApiError, error_response

log = logging.getLogger("rafterleaf")
TRACKED_VISITORS = 5000


class Buckets:
    """Token buckets in memory. The service runs as one process, so nothing is shared."""

    def __init__(self, per_minute: int, clock: Callable[[], float] = time.monotonic) -> None:
        self.size = per_minute
        self.clock = clock
        self.levels: OrderedDict[str, tuple[float, float]] = OrderedDict()

    def take(self, key: str) -> int:
        """Returns 0 when allowed, otherwise how many seconds to wait."""
        now = self.clock()
        level, seen = self.levels.pop(key, (float(self.size), now))
        level = min(self.size, level + (now - seen) * self.size / 60)
        allowed = level >= 1
        self.levels[key] = (level - 1 if allowed else level, now)
        if len(self.levels) > TRACKED_VISITORS:
            self.levels.popitem(last=False)
        return 0 if allowed else max(1, round((1 - level) * 60 / self.size))


def visitor_address(scope: Scope, settings: Settings) -> str:
    if settings.client_ip_header:
        found = Headers(scope=scope).get(settings.client_ip_header)
        if found:
            return found.strip()[:64]
    client = scope.get("client")
    return str(client[0]) if client else "unknown"


class Gatekeeper:
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.settings = settings
        self.visitors = Buckets(settings.visitor_requests_per_minute)
        self.everyone = Buckets(settings.total_requests_per_minute)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        trace_id = uuid4().hex
        visitor = visitor_address(scope, self.settings)
        scope.setdefault("state", {}).update(trace_id=trace_id, visitor=visitor)
        started = time.perf_counter()
        status = 0

        async def send_marked(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Trace-Id"] = trace_id
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Cache-Control"] = "no-store"
            await send(message)

        try:
            if not scope["path"].startswith("/health/"):
                self.limit(visitor)
            body = await self.read_body(scope, receive)
            await self.app(scope, replay(body, receive), send_marked)
        except ApiError as error:
            await error_response(trace_id, error)(scope, receive, send_marked)
        except Exception:
            log.exception("unhandled error, trace %s", trace_id)
            if status:
                raise
            hidden = ApiError(500, "internal_error", "Something went wrong on the server.")
            await error_response(trace_id, hidden)(scope, receive, send_marked)
        # The route pattern, never the raw path, so requested IDs stay out of the log.
        route = getattr(scope.get("route"), "path", "unmatched")
        ms = round((time.perf_counter() - started) * 1000)
        entry = {"trace": trace_id, "method": scope["method"], "route": route, "status": status, "ms": ms}
        log.info(json.dumps(entry))

    def limit(self, visitor: str) -> None:
        # The visitor comes first, so one noisy visitor cannot use up everyone's share.
        wait = self.visitors.take(visitor) or self.everyone.take("all")
        if wait:
            raise ApiError(429, "too_many_requests", "Too many requests. Wait a moment.", retry_after=wait)

    async def read_body(self, scope: Scope, receive: Receive) -> bytes:
        too_large = ApiError(413, "too_large", "The request is too large.")
        declared = Headers(scope=scope).get("content-length", "0")
        if declared.isdigit() and int(declared) > self.settings.body_limit:
            raise too_large
        body = b""
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return body
            body += bytes(message.get("body", b""))
            if len(body) > self.settings.body_limit:
                raise too_large
            if not message.get("more_body"):
                return body


def replay(body: bytes, receive: Receive) -> Receive:
    sent = False

    async def again() -> Message:
        nonlocal sent
        if sent:
            return await receive()
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    return again
