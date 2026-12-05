"""Base backend interface and strict zero-accidental-spend safety guard."""

from __future__ import annotations

import os
from abc import ABC, abstractmethod
from collections.abc import Mapping
from pathlib import Path

from tools.character_pipeline.models import (
    BackendKind,
    CharacterTargetSpec,
    EnvironmentAudit,
    PipelinePlan,
)


class PaidApiGuardError(RuntimeError):
    """Raised whenever a paid 3rd-party API is invoked without explicit opt-in & budget approval."""


class PreflightError(RuntimeError):
    """Raised when local GPU, disk space, model weights, or input files fail preflight checks."""


def require_paid_opt_in(
    *,
    backend_name: str,
    required_env_var: str,
    estimated_cost_usd: float,
    allow_paid: bool,
    max_budget_usd: float,
    env: Mapping[str, str] | None = None,
) -> str:
    """Enforce hard multi-layer safety gate before any paid 3rd-party API call.

    Checks (in strict order, NEVER leaking secret values in errors):
    1. Explicit ``allow_paid=True`` (CLI ``--allow-paid``).
    2. ``max_budget_usd >= estimated_cost_usd`` (and ``max_budget_usd > 0``).
    3. Required environment variable is set and non-empty.

    Returns the validated secret token ONLY after all guards pass.
    """
    if not allow_paid:
        raise PaidApiGuardError(
            f"BLOCKED: '{backend_name}' is a paid 3rd-party API (est. ${estimated_cost_usd:.2f}). "
            "Pass --allow-paid AND --max-budget-usd <USD> after explicit user approval, "
            "or run with --dry-run / --backend local-trellis2 ($0)."
        )

    if max_budget_usd <= 0.0 or estimated_cost_usd > max_budget_usd + 1e-9:
        raise PaidApiGuardError(
            f"BLOCKED: '{backend_name}' estimated cost (${estimated_cost_usd:.2f}) exceeds "
            f"approved --max-budget-usd (${max_budget_usd:.2f}). Increase budget cap only after "
            "explicit user approval."
        )

    env_map = env if env is not None else os.environ
    secret = env_map.get(required_env_var, "").strip()
    if not secret:
        raise PaidApiGuardError(
            f"BLOCKED: Missing required credential env var '{required_env_var}' for "
            f"'{backend_name}'. Configure it in your environment before live execution."
        )

    return secret


class CharacterBackend(ABC):
    """Abstract interface for local-GPU and optional paid-API character generation backends."""

    kind: BackendKind
    is_paid: bool = False
    required_env_var: str | None = None

    @abstractmethod
    def build_plan(
        self,
        target: CharacterTargetSpec,
        output_dir: Path,
        audit: EnvironmentAudit,
        *,
        dry_run: bool = True,
        allow_paid: bool = False,
        max_budget_usd: float = 0.0,
        input_image: Path | None = None,
    ) -> PipelinePlan:
        """Build a transparent, zero-side-effect execution plan for `target`."""

    @abstractmethod
    def execute(
        self,
        target: CharacterTargetSpec,
        output_dir: Path,
        audit: EnvironmentAudit,
        *,
        dry_run: bool = True,
        allow_paid: bool = False,
        max_budget_usd: float = 0.0,
        input_image: Path | None = None,
    ) -> PipelinePlan:
        """Execute (or dry-run) the generation stage."""
