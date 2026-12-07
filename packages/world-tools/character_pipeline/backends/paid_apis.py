"""Strictly gated optional 3rd-party API adapters (Meshy & Tripo).

CRITICAL COST SAFETY GUARANTEE:
- Neither adapter will EVER perform an HTTP request unless ALL of the following hold:
  1. ``dry_run=False``
  2. ``allow_paid=True`` (explicit CLI ``--allow-paid`` flag)
  3. ``max_budget_usd >= estimated_cost_usd`` (explicit CLI ``--max-budget-usd``)
  4. Required API key env var (``MESHY_API_KEY`` / ``TRIPO_API_KEY``) is set & non-empty.
- Secret API keys are NEVER logged, returned in plans, or included in exception messages.
"""

from __future__ import annotations

import os
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from tools.character_pipeline.backends.base import (
    CharacterBackend,
    PaidApiGuardError,
    require_paid_opt_in,
)
from tools.character_pipeline.blender_rig_optimize import build_blender_optimize_command
from tools.character_pipeline.cost_estimator import estimate_single_backend_usd
from tools.character_pipeline.models import (
    BackendKind,
    CharacterTargetSpec,
    EnvironmentAudit,
    PipelinePlan,
    PipelineStageStep,
)


class _BasePaidApiBackend(CharacterBackend):
    """Base adapter for paid 3rd-party character APIs with mandatory safety gates."""

    is_paid: bool = True
    api_base_url: str = ""
    display_name: str = ""
    required_env_var: str = ""

    def __init__(
        self,
        *,
        http_client: Callable[..., Any] | None = None,
        env: Mapping[str, str] | None = None,
    ) -> None:
        self._http_client = http_client
        self._env = env

    def _estimated_cost(self) -> float:
        return estimate_single_backend_usd(self.kind, count=1, retry_factor=1.0)

    def _check_key_present(self, audit: EnvironmentAudit) -> bool:
        if self._env is not None:
            return bool(self._env.get(self.required_env_var, "").strip())
        if self.required_env_var in audit.api_key_presence:
            return audit.api_key_presence[self.required_env_var]
        return bool(os.environ.get(self.required_env_var, "").strip())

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
        est_usd = self._estimated_cost()
        key_present = self._check_key_present(audit)
        warnings: list[str] = []

        if not allow_paid:
            warnings.append(
                f"PAID API GUARD ACTIVE: {self.display_name} requires --allow-paid AND "
                f"--max-budget-usd >= {est_usd:.2f} before live execution."
            )
        if not key_present:
            warnings.append(
                f"Credential env var '{self.required_env_var}' is NOT set. "
                "Ask user for approval & key setup before live execution."
            )
        if allow_paid and max_budget_usd < est_usd:
            warnings.append(
                f"Approved --max-budget-usd (${max_budget_usd:.2f}) is below estimated "
                f"single-character cost (${est_usd:.2f})."
            )

        raw_glb = output_dir / f"{target.character_id}_{self.kind.value}_rigged.glb"
        opt_glb = output_dir / f"{target.character_id}_vrm_ready.glb"
        ref_img = (
            str(input_image)
            if input_image
            else (target.reference_photos[0] if target.reference_photos else "<full_body_apose.png>")
        )

        stages = [
            PipelineStageStep(
                stage="1_paid_api_image_to_3d_and_rig",
                description=(
                    f"[PAID ~${est_usd:.2f}] Submit {target.display_name} ({ref_img}) to "
                    f"{self.display_name} ({self.api_base_url}) for mesh + texture + biped auto-rig"
                ),
                command_preview=[],
                estimated_cost_usd=est_usd,
                requires_paid_opt_in=True,
                ready=bool(allow_paid and key_present and max_budget_usd >= est_usd),
                notes=(
                    f"Dry-run performs ZERO network calls and spends $0.00. "
                    f"Requires {self.required_env_var}."
                ),
            ),
            PipelineStageStep(
                stage="2_blender_post_normalize",
                description=(
                    f"Headless Blender Kazuo Oga matte clamp (roughness>={target.roughness_floor}), "
                    f"sole y=0.000m flush, height={target.height_m:.2f}m normalization"
                ),
                command_preview=build_blender_optimize_command(
                    blender_path=audit.blender.path,
                    input_glb=raw_glb,
                    output_glb=opt_glb,
                    target_height_m=target.height_m,
                    target_tris=target.target_triangle_budget,
                    roughness_floor=target.roughness_floor,
                    metallic_ceiling=target.metallic_ceiling,
                ),
                estimated_cost_usd=0.0,
                requires_paid_opt_in=False,
                ready=audit.blender.available,
            ),
            PipelineStageStep(
                stage="3_validate_vrm_skinned_glb",
                description="Validate SkinnedMesh joints, humanoid bones, and Kazuo Oga materials",
                command_preview=[
                    "python3",
                    "-m",
                    "tools.character_pipeline",
                    "validate",
                    str(opt_glb),
                ],
                estimated_cost_usd=0.0,
                requires_paid_opt_in=False,
                ready=True,
            ),
        ]

        return PipelinePlan(
            target=target,
            backend=self.kind,
            dry_run=dry_run,
            allow_paid=allow_paid,
            estimated_cost_usd=est_usd,
            output_dir=str(output_dir),
            stages=stages,
            warnings=warnings,
        )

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
        plan = self.build_plan(
            target=target,
            output_dir=output_dir,
            audit=audit,
            dry_run=dry_run,
            allow_paid=allow_paid,
            max_budget_usd=max_budget_usd,
            input_image=input_image,
        )
        if dry_run:
            return plan

        # Hard multi-layer cost safety gate — raises PaidApiGuardError before ANY network I/O
        token = require_paid_opt_in(
            backend_name=self.display_name,
            required_env_var=self.required_env_var,
            estimated_cost_usd=self._estimated_cost(),
            allow_paid=allow_paid,
            max_budget_usd=max_budget_usd,
            env=self._env,
        )

        # Even when all gates pass, live submission requires an injected/approved HTTP transport
        # so automated tests or accidental invocations cannot spend money silently.
        if self._http_client is None:
            raise PaidApiGuardError(
                f"Safety lock: '{self.display_name}' credentials and budget "
                f"(${max_budget_usd:.2f}) validated, but live HTTP submission is disabled "
                "until an explicit transport client is enabled by the operator."
            )

        payload = self._build_request_payload(target, input_image)
        self._http_client(
            method="POST",
            url=self.api_base_url,
            headers={"Authorization": f"Bearer {token}"},
            json=payload,
        )
        return plan

    def _build_request_payload(
        self,
        target: CharacterTargetSpec,
        input_image: Path | None,
    ) -> dict[str, Any]:
        return {
            "character_id": target.character_id,
            "prompt": target.concept_prompt,
            "negative_prompt": target.negative_prompt,
            "target_polycount": target.target_triangle_budget,
            "input_image": str(input_image) if input_image else None,
            "enable_pbr": True,
            "auto_rig": True,
        }


class MeshyApiBackend(_BasePaidApiBackend):
    """Optional Meshy 6/7.1 Image-to-3D + Rigging v2 API adapter (strictly gated)."""

    kind = BackendKind.MESHY_API
    display_name = "Meshy 6/7.1 API (Image-to-3D + Rigging v2)"
    required_env_var = "MESHY_API_KEY"
    api_base_url = "https://api.meshy.ai/openapi/v1/image-to-3d"


class TripoApiBackend(_BasePaidApiBackend):
    """Optional Tripo 3.0 Image-to-3D + Retopo + Auto-Rig API adapter (strictly gated)."""

    kind = BackendKind.TRIPO_API
    display_name = "Tripo 3.0 API (Image-to-3D + Smart Low-Poly + Auto-Rig)"
    required_env_var = "TRIPO_API_KEY"
    api_base_url = "https://api.tripo3d.ai/v2/openapi/task"
