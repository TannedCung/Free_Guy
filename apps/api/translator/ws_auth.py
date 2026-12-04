"""
Short-lived, simulation-scoped WebSocket ticket helpers.

Avoids passing long-lived JWTs in WebSocket query parameters or localStorage.
Tickets are HMAC-SHA256 signed (shared with FastAPI sim-v2 via JWT_VERIFY_SECRET
or DJANGO_SECRET_KEY) and expire in 30 seconds.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any

from django.conf import settings
from django.core.cache import cache

WS_TICKET_TTL_SECONDS = 30


def _ticket_secret() -> bytes:
    secret = os.environ.get("JWT_VERIFY_SECRET") or settings.SECRET_KEY
    return secret.encode("utf-8")


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_ws_ticket(*, user_id: int, sim_id: str, ttl_seconds: int = WS_TICKET_TTL_SECONDS) -> str:
    """Mint a short-lived HMAC-signed WebSocket ticket scoped to (user_id, sim_id)."""
    now = int(time.time())
    payload = {
        "uid": user_id,
        "sim": sim_id,
        "iat": now,
        "exp": now + ttl_seconds,
        "jti": secrets.token_urlsafe(12),
    }
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = hmac.new(_ticket_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def verify_ws_ticket(ticket: str, *, expected_sim_id: str, consume: bool = True) -> dict[str, Any] | None:
    """Validate signature, expiration, sim_id scope, and optional single-use nonce."""
    if not ticket or "." not in ticket:
        return None
    try:
        payload_b64, sig_b64 = ticket.split(".", 1)
        expected_sig = hmac.new(_ticket_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return None

    if not isinstance(payload, dict):
        return None
    if payload.get("sim") != expected_sim_id:
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None

    jti = payload.get("jti")
    if consume and jti:
        cache_key = f"ws_ticket_used:{jti}"
        if not cache.add(cache_key, 1, timeout=WS_TICKET_TTL_SECONDS + 5):
            return None

    return payload
