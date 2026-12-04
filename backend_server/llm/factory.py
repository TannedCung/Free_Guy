"""
LLM provider factory.

Usage::

    from llm.factory import get_provider, get_default_config

    config = get_default_config()   # reads env vars
    provider = get_provider(config) # returns an LLMProvider instance
"""

from __future__ import annotations

import os

from llm.protocol import LLMConfig, LLMProvider

# ---------------------------------------------------------------------------
# Default configuration (env-driven)
# ---------------------------------------------------------------------------

_DEFAULT_PROVIDER = "vllm"
_DEFAULT_MODEL = "llm"
_DEFAULT_EMBEDDING_MODEL_OPENAI = "text-embedding-ada-002"
_DEFAULT_EMBEDDING_MODEL_OLLAMA = "nomic-embed-text"


def get_default_config() -> LLMConfig:
    """Build an :class:`LLMConfig` from environment variables.

    Environment variables (all optional with fallback defaults):

    * ``LLM_PROVIDER``         — ``"openai"`` | ``"ollama"`` (default: ``"ollama"``)
    * ``LLM_MODEL``            — chat model id (default: ``"gemma2"``)
    * ``LLM_BASE_URL``         — custom base URL (e.g. Ollama endpoint)
    * ``OPENAI_API_KEY``       — API key for OpenAI
    * ``EMBEDDING_PROVIDER``   — defaults to ``LLM_PROVIDER``
    * ``EMBEDDING_MODEL``      — embedding model id

    Returns:
        A fully populated :class:`LLMConfig`.
    """
    provider = os.environ.get("LLM_PROVIDER", _DEFAULT_PROVIDER).lower()
    model = os.environ.get("LLM_MODEL", _DEFAULT_MODEL)
    api_key = os.environ.get("OPENAI_API_KEY", "")
    base_url = os.environ.get("LLM_BASE_URL", "")

    embedding_provider = os.environ.get("EMBEDDING_PROVIDER", provider).lower()
    default_embed_model = (
        _DEFAULT_EMBEDDING_MODEL_OPENAI if embedding_provider == "openai" else _DEFAULT_EMBEDDING_MODEL_OLLAMA
    )
    embedding_model = os.environ.get("EMBEDDING_MODEL", default_embed_model)
    # When EMBEDDING_PROVIDER=ollama, default the base URL to the Ollama service.
    _default_embed_base = "http://ollama:11434/v1" if embedding_provider == "ollama" else ""
    embedding_base_url = os.environ.get("EMBEDDING_BASE_URL", _default_embed_base)

    return LLMConfig(
        provider=provider,
        model=model,
        api_key=api_key,
        base_url=base_url,
        embedding_provider=embedding_provider,
        embedding_model=embedding_model,
        embedding_base_url=embedding_base_url,
    )


# ---------------------------------------------------------------------------
# Provider factory
# ---------------------------------------------------------------------------


def get_provider(config: LLMConfig) -> LLMProvider:
    """Instantiate and return the :class:`LLMProvider` described by *config*.

    Currently supported providers:

    * ``"openai"``  — implemented in :mod:`llm.openai_provider`
    * ``"ollama"``  — implemented in :mod:`llm.ollama_provider`

    Args:
        config: Provider configuration.

    Returns:
        An :class:`LLMProvider` instance.

    Raises:
        ValueError: If *config.provider* is not a recognised provider name.
    """
    provider = config.provider.lower()

    if provider == "openai":
        from llm.openai_provider import OpenAIProvider

        return OpenAIProvider(config)

    if provider == "ollama":
        from llm.ollama_provider import OllamaProvider

        return OllamaProvider(config)

    if provider == "vllm":
        # vLLM exposes an OpenAI-compatible /v1 endpoint — reuse OpenAIProvider.
        # LLM_BASE_URL must point at the vLLM server (e.g. http://vllm:8000/v1).
        # A dummy key is required by the OpenAI client even though vLLM ignores it.
        from llm.openai_provider import OpenAIProvider

        if not config.base_url:
            raise ValueError("LLM_BASE_URL must be set when using LLM_PROVIDER=vllm (e.g. http://vllm:8000/v1)")
        config = LLMConfig(
            provider=config.provider,
            model=config.model,
            api_key=config.api_key or "vllm-no-key",
            base_url=config.base_url,
            embedding_provider=config.embedding_provider,
            embedding_model=config.embedding_model,
            embedding_base_url=config.embedding_base_url,
            # Disable Qwen3 / DeepSeek-R1 extended thinking to avoid filling
            # max_tokens with <think> content before producing any real output.
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
        )
        return OpenAIProvider(config)

    raise ValueError(f"Unknown LLM provider: {config.provider!r}. Supported values: 'openai', 'ollama', 'vllm'.")
