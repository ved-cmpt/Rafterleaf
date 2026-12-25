"""One error shape for every failure."""

from collections.abc import Mapping
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from starlette.exceptions import HTTPException

HTTP_CODES = {404: "not_found", 405: "method_not_allowed"}


class ApiError(Exception):
    """A refusal that is safe to show. The message must never repeat hidden data."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        *,
        order_id: str | None = None,
        fields: list[dict[str, str]] | None = None,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        # Set only once the caller is known to be allowed to see this order.
        self.order_id = order_id
        self.fields = fields or []
        self.retry_after = retry_after


def not_found() -> ApiError:
    """The same answer for a record that does not exist and one the caller may not see."""
    return ApiError(404, "not_found", "There is no such record in this project.")


def error_response(trace_id: str, error: ApiError) -> JSONResponse:
    headers: Mapping[str, str] = {"Retry-After": str(error.retry_after)} if error.retry_after else {}
    body: dict[str, Any] = {
        "code": error.code,
        "message": error.message,
        "traceId": trace_id,
        "fields": error.fields,
    }
    return JSONResponse(body, error.status, dict(headers))


def unavailable() -> ApiError:
    return ApiError(503, "unavailable", "The database is not reachable right now. Try again.", retry_after=5)


def install(app: FastAPI) -> None:
    def respond(request: Request, error: ApiError) -> JSONResponse:
        return error_response(request.state.trace_id, error)

    @app.exception_handler(ApiError)
    def on_api_error(request: Request, error: ApiError) -> JSONResponse:
        return respond(request, error)

    @app.exception_handler(RequestValidationError)
    def on_invalid(request: Request, error: RequestValidationError) -> JSONResponse:
        fields = [
            {"field": ".".join(str(p) for p in e["loc"][1:]) or "body", "message": e["msg"]}
            for e in error.errors()
        ]
        return respond(request, ApiError(422, "invalid_request", "Some values are not valid.", fields=fields))

    @app.exception_handler(HTTPException)
    def on_http(request: Request, error: HTTPException) -> JSONResponse:
        if error.status_code == 400:
            return respond(request, ApiError(422, "invalid_request", "The request could not be read."))
        code = HTTP_CODES.get(error.status_code, "request_failed")
        return respond(request, ApiError(error.status_code, code, str(error.detail)))

    @app.exception_handler(OperationalError)
    @app.exception_handler(InterfaceError)
    @app.exception_handler(PoolTimeout)
    def on_database_down(request: Request, error: Exception) -> JSONResponse:
        return respond(request, unavailable())
