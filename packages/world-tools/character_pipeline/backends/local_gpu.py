"""Local GPU ($0) backend adapters for pre-cached TRELLIS.2 GGUF & Hunyuan3D-2mini.

Designed for this host's AMD Radeon PRO W7900 (48 GB VRAM, ROCm) or any >=12 GB CUDA/ROCm GPU.
NEVER downloads multi-GB weights automatically and refuses live execution if free disk space
drops below ``MIN_FREE_DISK_GB`` (default 2.0 GB).
"""

from __future__ import annotations

from pathlib import Path

from tools.character_pipeline.backends.base import CharacterBackend, PreflightError
from tools.character_pipeline.blender_rig_optimize import build_blender_optimize_command
from tools.character_pipeline.models import (
    BackendKind,
    CharacterTargetSpec,
    EnvironmentAudit,
    LocalModelStatus,
    PipelinePlan,
    PipelineStageStep,
)

MIN_FREE_DISK_GB = 2.0


def _find_local_model(audit: EnvironmentAudit, model_id: str) -> LocalModelStatus | None:
    for m in audit.local_models:
        if m.model_id == model_id:
            return m
    return None


class _BaseLocalGpuBackend(CharacterBackend):
    """Shared local-GPU preflight & plan builder for $0 open-source image-to-3D models."""

    model_id: str = ""
    min_vram_gb: float = 8.0
    is_paid: bool = False
    required_env_var: str | None = None

    def _preflight_warnings(
        self,
        audit: EnvironmentAudit,
        input_image: Path | None,
    ) -> tuple[list[str], LocalModelStatus | None]:
        warnings: list[str] = []
        model = _find_local_model(audit, self.model_id)

        if audit.gpu.vendor == "NONE" or audit.gpu.vram_total_gb < self.min_vram_gb:
            warnings.append(
                f"Local GPU VRAM ({audit.gpu.vram_total_gb:.1f} GB) is below recommended "
                f"{self.min_vram_gb:.1f} GB for {self.model_id}."
            )
        if not audit.gpu.torch_rocm_or_cuda_ready:
            warnings.append(
                "No PyTorch GPU-accelerated venv detected (CUDA/ROCm); inference will be blocked."
            )
        if audit.disk_root.free_gb < MIN_FREE_DISK_GB:
            warnings.append(
                f"Insufficient root disk headroom ({audit.disk_root.free_gb:.2f} GB < "
                f"{MIN_FREE_DISK_GB:.1f} GB)."
            )
        elif audit.disk_root.low_space_warning:
            warnings.append(
                f"Root disk is nearly full ({audit.disk_root.free_gb:.1f} GB free / "
                f"{audit.disk_root.used_percent:.0f}% used). Keep temporary outputs compact or "
                "use `/tmp` (tmpfs) for scratch intermediates."
            )
        if model is None or not model.present:
            warnings.append(
                f"Local weights for '{self.model_id}' not found on disk. Do NOT auto-download "
                "multi-GB weights without freeing disk space and getting coordinator approval."
            )
        if input_image is not None and not input_image.is_file():
            warnings.append(f"Provided input image does not exist: {input_image}")
        return warnings, model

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
        del allow_paid, max_budget_usd  # always $0
        warnings, model = self._preflight_warnings(audit, input_image)

        raw_glb = output_dir / f"{target.character_id}_raw.glb"
        opt_glb = output_dir / f"{target.character_id}_rigged_opt.glb"
        ref_img = (
            str(input_image)
            if input_image
            else (target.reference_photos[0] if target.reference_photos else "<full_body_apose.png>")
        )
        venv_py = (model.venv_python if model and model.venv_python else audit.gpu.torch_python_path) or "python3"
        model_dir = (model.model_path if model and model.model_path else f"~/.modly/models/{self.model_id}")

        stages: list[PipelineStageStep] = [
            PipelineStageStep(
                stage="1_reference_check",
                description=(
                    f"Prepare clean full-body A-pose reference for {target.display_name} "
                    f"({target.character_id}) from {ref_img}"
                ),
                command_preview=[],
                estimated_cost_usd=0.0,
                ready=True,
                notes=(
                    "For best local Image-to-3D rigging topology, use a full-body 35-deg A-pose "
                    "orthographic front view with neutral background (not a waist-up portrait)."
                ),
            ),
            PipelineStageStep(
                stage="2_local_image_to_3d",
                description=(
                    f"Generate static 3D mesh/PBR via local {self.model_id} on "
                    f"{audit.gpu.name} ($0, offline cached weights)"
                ),
                command_preview=[
                    venv_py,
                    "-m",
                    f"tools.character_pipeline.local_runner_{self.model_id.replace('-', '_')}",
                    "--model-dir",
                    model_dir,
                    "--input-image",
                    ref_img,
                    "--output-glb",
                    str(raw_glb),
                ],
                estimated_cost_usd=0.0,
                ready=bool(model and model.present and audit.gpu.torch_rocm_or_cuda_ready),
                notes=(
                    "Uses pre-cached weights at 0 bytes download and $0 API cost "
                    "(ATTN_BACKEND=sdpa on AMD ROCm)."
                ),
            ),
            PipelineStageStep(
                stage="3_blender_rig_and_optimize",
                description=(
                    f"Headless Blender sole-flush (y=0.000m), Kazuo Oga matte clamp "
                    f"(roughness>={target.roughness_floor}, metallic<={target.metallic_ceiling}), "
                    f"decimate <= {target.target_triangle_budget} tris, humanoid rig prep"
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
                ready=audit.blender.available,
                notes=(
                    "Blender 4.5.3 LTS built-in Rigify ready; install ~5 MB VRM Add-on for "
                    "native `.vrm` 1.0 export."
                ),
            ),
            PipelineStageStep(
                stage="4_validate_vrm_skinned_glb",
                description=(
                    "Validate glTF 2.0/VRM 1.0 schema, SkinnedMesh joints, humanoid bone coverage, "
                    "Kazuo Oga matte material bounds, height, and sole y=0.000m grounding"
                ),
                command_preview=[
                    "python3",
                    "-m",
                    "tools.character_pipeline",
                    "validate",
                    str(opt_glb),
                ],
                estimated_cost_usd=0.0,
                ready=True,
                notes="Pure-Python validator; works with zero GPU or network.",
            ),
        ]

        return PipelinePlan(
            target=target,
            backend=self.kind,
            dry_run=dry_run,
            allow_paid=False,
            estimated_cost_usd=0.0,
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

        model = _find_local_model(audit, self.model_id)
        if audit.disk_root.free_gb < MIN_FREE_DISK_GB:
            raise PreflightError(
                f"Refusing live local generation: only {audit.disk_root.free_gb:.2f} GB free "
                f"on {audit.disk_root.mount} (minimum {MIN_FREE_DISK_GB:.1f} GB)."
            )
        if model is None or not model.present:
            raise PreflightError(
                f"Local model '{self.model_id}' weights are not cached on disk. "
                "Refusing to auto-download multi-GB weights."
            )
        if not audit.gpu.torch_rocm_or_cuda_ready:
            raise PreflightError(
                "No ROCm/CUDA-enabled PyTorch venv detected for local GPU inference."
            )
        if input_image is None or not input_image.is_file():
            raise PreflightError(
                "Live local generation requires an existing full-body A-pose --input-image file."
            )

        raise PreflightError(
            f"Preflight passed for local '{self.model_id}' on {audit.gpu.name} ($0), "
            "but direct Modly extension invocation requires launching inside the extension venv "
            f"({model.venv_python}). Use the printed command preview or dry-run plan to invoke it."
        )


class LocalTrellis2Backend(_BaseLocalGpuBackend):
    """Local $0 adapter for pre-cached Microsoft TRELLIS.2 GGUF (shape + PBR texture)."""

    kind = BackendKind.LOCAL_TRELLIS2
    model_id = "trellis2"
    min_vram_gb = 8.0


class LocalHunyuan3DMiniBackend(_BaseLocalGpuBackend):
    """Local $0 adapter for pre-cached Tencent Hunyuan3D-2mini (fast geometry)."""

    kind = BackendKind.LOCAL_HUNYUAN3D_MINI
    model_id = "hunyuan3d-mini"
    min_vram_gb = 6.0
