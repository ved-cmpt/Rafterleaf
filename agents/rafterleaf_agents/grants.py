"""Short-lived grants for the procurement service.

A grant names one project, order and purchase order, expires within a minute and works once.
It travels in the Authorization header and is never part of a model prompt.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import asdict, dataclass

AUDIENCE = "procurement/delivery_variance"
LIFETIME_SECONDS = 60


class GrantRefused(Exception):
    """The grant is missing, altered, expired, already used or meant for something else."""


@dataclass(frozen=True)
class Grant:
    project: str
    caller: str
    order_id: str
    po_number: str
    expires: float
    grant_id: str
    audience: str = AUDIENCE


def new_key() -> str:
    return secrets.token_hex(32)


def _sign(body: bytes, key: str) -> str:
    return hmac.new(key.encode(), body, hashlib.sha256).hexdigest()


def issue(
    key: str,
    *,
    project: str,
    caller: str,
    order_id: str,
    po_number: str,
    lifetime: float = LIFETIME_SECONDS,
) -> str:
    grant = Grant(
        project, caller, order_id, po_number, time.time() + lifetime, secrets.token_hex(8)
    )
    body = base64.urlsafe_b64encode(json.dumps(asdict(grant)).encode())
    return f"{body.decode()}.{_sign(body, key)}"


class GrantChecker:
    def __init__(self, key: str) -> None:
        if len(key) < 32:
            raise ValueError("The grant key is missing or too short.")
        self._key = key
        self._used: dict[str, float] = {}

    def check(self, token: str) -> Grant:
        body, _, signature = token.partition(".")
        if not hmac.compare_digest(_sign(body.encode(), self._key).encode(), signature.encode()):
            raise GrantRefused("The grant is not valid.")
        grant = Grant(**json.loads(base64.urlsafe_b64decode(body)))
        now = time.time()
        if grant.audience != AUDIENCE:
            raise GrantRefused("The grant is for another service.")
        if not now < grant.expires <= now + LIFETIME_SECONDS:
            raise GrantRefused("The grant has expired.")
        self._used = {k: v for k, v in self._used.items() if v > now}
        if grant.grant_id in self._used:
            raise GrantRefused("The grant was already used.")
        self._used[grant.grant_id] = grant.expires
        return grant
