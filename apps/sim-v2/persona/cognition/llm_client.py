"""
Async Structured LLM Client for Free Guy 2.
Uses httpx.AsyncClient with support for OpenAI, vLLM, and Ollama endpoints,
plus automatic deterministic context-aware fallback for fast local runs and CI tests.
"""

from __future__ import annotations

import asyncio
import logging
import os
from typing import Any, Callable, Dict, Optional, Type, TypeVar

import httpx
from pydantic import BaseModel

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class StructuredLLMClient:
    """
    Single-pass structured JSON LLM client.
    Eliminates blocking urllib calls and supports OpenAI, vLLM, and Ollama providers.
    """

    def __init__(
        self,
        model: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        provider: Optional[str] = None,
        max_concurrency: int = 6,
        timeout_s: float = 15.0,
    ) -> None:
        self.provider = (
            (provider or os.environ.get("LLM_PROVIDER", "openai")).strip().lower()
        )
        self.api_key = (
            api_key if api_key is not None else os.environ.get("OPENAI_API_KEY", "")
        )
        default_url = (
            "http://ollama:11434/v1"
            if self.provider == "ollama"
            else (
                "http://vllm:8000/v1"
                if self.provider == "vllm"
                else "https://api.openai.com/v1"
            )
        )
        self.base_url = (
            base_url or os.environ.get("LLM_BASE_URL") or default_url
        ).rstrip("/")
        self.model = model or os.environ.get("LLM_MODEL", "gpt-4o-mini")
        self.timeout_s = timeout_s
        self._concurrency = asyncio.Semaphore(max(1, max_concurrency))

    async def _post_completion_async(self, payload: Dict[str, Any]) -> str:
        headers: Dict[str, str] = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        elif self.provider in {"vllm", "ollama"}:
            headers["Authorization"] = "Bearer local-unused"

        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                json=payload,
                headers=headers,
            )
            resp.raise_for_status()
            body: Dict[str, Any] = resp.json()
            return str(body["choices"][0]["message"]["content"])

    async def complete_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_model: Type[T],
        fallback_factory: Callable[[], T],
    ) -> T:
        # OpenAI requires a non-empty API key; vLLM/Ollama work with empty/local key when LLM_BASE_URL is set.
        if self.provider == "openai" and not self.api_key:
            return fallback_factory()
        if (
            self.provider in {"vllm", "ollama"}
            and not os.environ.get("LLM_BASE_URL")
            and not self.api_key
        ):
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
            async with self._concurrency:
                content = await self._post_completion_async(payload)
            return response_model.model_validate_json(content)
        except Exception as exc:
            logger.debug(
                "StructuredLLMClient fallback triggered (%s): %s", self.provider, exc
            )
            return fallback_factory()
