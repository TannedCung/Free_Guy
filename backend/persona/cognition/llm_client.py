"""
Async Structured LLM Client for Free Guy 2.
Supports OpenAI / Ollama JSON-mode completion when configured via environment variables,
with automatic deterministic context-aware fallback for fast local runs and CI tests.
"""

from __future__ import annotations

import asyncio
import json
import os
import urllib.request
from typing import Any, Callable, Dict, Optional, Type, TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class StructuredLLMClient:
    """
    Single-pass structured JSON LLM client.
    Eliminates legacy multi-pass regex prompt parsing by validating responses directly
    against Pydantic v2 schemas.
    """

    def __init__(
        self,
        model: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        max_concurrency: int = 6,
    ) -> None:
        self.api_key = api_key or os.environ.get("OPENAI_API_KEY", "")
        self.base_url = base_url or os.environ.get(
            "LLM_BASE_URL", "https://api.openai.com/v1"
        )
        self.model = model or os.environ.get("LLM_MODEL", "gpt-4o-mini")
        self._concurrency = asyncio.Semaphore(max(1, max_concurrency))

    def _post_completion_sync(self, payload_bytes: bytes) -> str:
        req = urllib.request.Request(
            f"{self.base_url.rstrip('/')}/chat/completions",
            data=payload_bytes,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
        )
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            body: Dict[str, Any] = json.loads(resp.read().decode("utf-8"))
            return str(body["choices"][0]["message"]["content"])

    async def complete_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_model: Type[T],
        fallback_factory: Callable[[], T],
    ) -> T:
        if not self.api_key:
            return fallback_factory()

        try:
            payload = {
                "model": self.model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "response_format": {"type": "json_object"},
                "temperature": 0.4,
            }
            payload_bytes = json.dumps(payload).encode("utf-8")
            async with self._concurrency:
                content = await asyncio.to_thread(
                    self._post_completion_sync, payload_bytes
                )
            return response_model.model_validate_json(content)
        except Exception:
            return fallback_factory()
