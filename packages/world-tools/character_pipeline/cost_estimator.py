"""Transparent cost estimator for Free Guy's 3D character & auto-rigging pipeline.

Pricing figures are grounded in published 2025-2026 API credit schedules:
- Local GPU (AMD W7900 48 GB ROCm + pre-cached TRELLIS.2 / Hunyuan3D-2mini + Blender 4.5.3): $0.00
- Tripo 3D API ($0.01/credit pay-as-you-go):
    * Model import: 0 credits
    * Image-to-Model (v2.5/v3.0): 30 credits ($0.30)
    * Smart Low-Poly retopo: 10 credits ($0.10)
    * Auto-Rig (Mixamo/Unity/VRM-compatible biped): 25 credits ($0.25)
- Meshy API (requires Pro plan >= $20/mo = 1,000 credits -> $0.02/credit):
    * Image-to-3D textured (meshy-6 / meshy-7.1): 30 credits ($0.60)
    * Rigging API v2: 5 credits ($0.10)
- Hyper3D Rodin Gen-2 / Gen-2.5 (direct bundle ~$1.50/credit; Business $120/mo lowers unit cost):
    * Standard Gen-2: 0.5 credits (~$0.75 direct)
    * HighPack hero character: 1.5 credits (~$2.25 direct)
- Optional 2D full-body A-pose concept art (e.g. OpenAI gpt-image-1 / Flux Pro): ~$0.06/image
"""

from __future__ import annotations

import math

from tools.character_pipeline.models import (
    BackendKind,
    CostEstimateReport,
    PipelineOptionCost,
)

DEFAULT_NA_HANG_CAST_SIZE = 31
CONCEPT_ART_2D_UNIT_USD = 0.06


def build_cost_estimate_report(
    cast_size: int = DEFAULT_NA_HANG_CAST_SIZE,
    retry_factor: float = 1.25,
    include_concept_art_2d: bool = False,
) -> CostEstimateReport:
    """Compute per-character and full-cast cost estimates across local ($0) and paid APIs."""
    if cast_size < 1:
        raise ValueError("cast_size must be >= 1")
    if retry_factor < 1.0:
        raise ValueError("retry_factor must be >= 1.0")

    concept_addon = CONCEPT_ART_2D_UNIT_USD if include_concept_art_2d else 0.0
    concept_env = ["OPENAI_API_KEY"] if include_concept_art_2d else []

    def _r(val: float) -> float:
        return round(val, 2)

    options: list[PipelineOptionCost] = []

    # 1. 100% Local GPU ($0) — TRELLIS.2 GGUF (pre-cached) + Blender 4.5.3 Rigify / Weight Transfer
    options.append(
        PipelineOptionCost(
            option_id="local_trellis2_blender",
            label="100% Local GPU: TRELLIS.2 GGUF (cached) + Blender 4.5.3 Rig/VRM",
            backend=BackendKind.LOCAL_TRELLIS2,
            is_paid=False,
            required_env_vars=[],
            monthly_subscription_usd=0.0,
            per_character_base_usd=0.0,
            per_character_with_retries_usd=0.0,
            cast_size=cast_size,
            cast_base_usd=0.0,
            cast_with_retries_usd=0.0,
            estimated_total_out_of_pocket_usd=0.0,
            credit_breakdown="0 credits — 100% local ROCm GPU (48 GB W7900) + Blender 4.5.3 LTS",
            rigging_quality=(
                "Good for clean A-pose base meshes; layered Dao/Tày cloth hems benefit from "
                "UniRig (~4 GB) or Blender manual weight-transfer refinement"
            ),
            local_vram_required_gb=10.0,
            extra_disk_required_gb=0.05,  # ~5 MB VRM addon + output GLBs
            notes=(
                "READY IMMEDIATELY at $0. TRELLIS.2 (11 GB) and Hunyuan3D-2mini (8 GB) weights "
                "are already cached under ~/.modly/models/."
            ),
        )
    )

    # 2. Hybrid: Local TRELLIS.2 mesh ($0) + Tripo Auto-Rig API ONLY ($0.25/char)
    hybrid_base = 0.25 + concept_addon
    hybrid_retry = hybrid_base * retry_factor
    hybrid_cast_base = hybrid_base * cast_size
    hybrid_cast_retry = hybrid_retry * cast_size
    options.append(
        PipelineOptionCost(
            option_id="hybrid_local_mesh_tripo_rig",
            label="Hybrid: Local TRELLIS.2 Mesh ($0) + Tripo Auto-Rig API",
            backend=BackendKind.HYBRID_LOCAL_TRIPO_RIG,
            is_paid=True,
            required_env_vars=["TRIPO_API_KEY", *concept_env],
            monthly_subscription_usd=0.0,
            per_character_base_usd=_r(hybrid_base),
            per_character_with_retries_usd=_r(hybrid_retry),
            cast_size=cast_size,
            cast_base_usd=_r(hybrid_cast_base),
            cast_with_retries_usd=_r(hybrid_cast_retry),
            estimated_total_out_of_pocket_usd=_r(hybrid_cast_retry),
            credit_breakdown=(
                "Tripo import (0 cr) + Auto-Rig (25 cr @ $0.01/cr = $0.25)"
                + (f" + 2D concept (${concept_addon:.2f})" if concept_addon else "")
            ),
            rigging_quality="High (automated humanoid skin weights + VRM/Unity/Mixamo hierarchy)",
            local_vram_required_gb=10.0,
            extra_disk_required_gb=0.05,
            notes=(
                "Best low-cost upgrade over local Blender auto-weights: keeps 3D sculpting 100% "
                "local at $0 and pays only $0.25/char for production humanoid auto-rigging."
            ),
        )
    )

    # 3. Tripo 3.0 Full Cloud API (Image-to-3D + Smart Low-Poly + Auto-Rig)
    tripo_base = 0.65 + concept_addon  # 30 + 10 + 25 = 65 credits @ $0.01
    tripo_retry = tripo_base * retry_factor
    tripo_cast_base = tripo_base * cast_size
    tripo_cast_retry = tripo_retry * cast_size
    options.append(
        PipelineOptionCost(
            option_id="tripo_full_api",
            label="Tripo 3.0 Full Cloud API (Image-to-3D + Retopo + Auto-Rig)",
            backend=BackendKind.TRIPO_API,
            is_paid=True,
            required_env_vars=["TRIPO_API_KEY", *concept_env],
            monthly_subscription_usd=0.0,
            per_character_base_usd=_r(tripo_base),
            per_character_with_retries_usd=_r(tripo_retry),
            cast_size=cast_size,
            cast_base_usd=_r(tripo_cast_base),
            cast_with_retries_usd=_r(tripo_cast_retry),
            estimated_total_out_of_pocket_usd=_r(tripo_cast_retry),
            credit_breakdown=(
                "Image-to-3D (30 cr) + Smart Low-Poly (10 cr) + Auto-Rig (25 cr) = 65 cr ($0.65)"
                + (f" + 2D concept (${concept_addon:.2f})" if concept_addon else "")
            ),
            rigging_quality="High (consistent quad/low-poly game topology + clean humanoid weights)",
            local_vram_required_gb=0.0,
            extra_disk_required_gb=0.05,
            notes=(
                "Pay-as-you-go with no mandatory monthly subscription; fastest path to clean "
                "retopologized + rigged game-ready GLB/VRM characters."
            ),
        )
    )

    # 4. Meshy 6 / 7.1 Full Cloud API (Image-to-3D + Rigging v2; Pro $20/mo = 1,000 cr minimum)
    meshy_credits_per_char = 35  # 30 textured image-to-3D + 5 rigging v2
    meshy_base = meshy_credits_per_char * 0.02 + concept_addon  # $0.70
    meshy_retry = meshy_base * retry_factor
    meshy_cast_base = meshy_base * cast_size
    meshy_cast_retry = meshy_retry * cast_size
    total_meshy_credits = math.ceil(meshy_credits_per_char * cast_size * retry_factor)
    # Pro plan is $20/mo for 1,000 credits (minimum commitment to unlock API access)
    meshy_plan_out_of_pocket = max(20.0, _r(meshy_cast_retry))
    options.append(
        PipelineOptionCost(
            option_id="meshy_full_api",
            label="Meshy 6/7.1 Full Cloud API (Image-to-3D + Rigging v2)",
            backend=BackendKind.MESHY_API,
            is_paid=True,
            required_env_vars=["MESHY_API_KEY", *concept_env],
            monthly_subscription_usd=20.0,
            per_character_base_usd=_r(meshy_base),
            per_character_with_retries_usd=_r(meshy_retry),
            cast_size=cast_size,
            cast_base_usd=_r(meshy_cast_base),
            cast_with_retries_usd=_r(meshy_cast_retry),
            estimated_total_out_of_pocket_usd=_r(meshy_plan_out_of_pocket),
            credit_breakdown=(
                f"Image-to-3D textured (30 cr) + Rigging v2 (5 cr) = 35 cr @ $0.02/cr ($0.70); "
                f"est. {total_meshy_credits} cr for {cast_size} chars w/ {retry_factor:.2f}x retries"
                + (f" + 2D concept (${concept_addon:.2f})" if concept_addon else "")
            ),
            rigging_quality="High (biped rig + bundled walk/run animations; strong stylized PBR)",
            local_vram_required_gb=0.0,
            extra_disk_required_gb=0.05,
            notes=(
                "Requires Meshy Pro ($20/mo, 1,000 cr) minimum to unlock API access; "
                "31 chars w/ retries slightly exceeds 1,000 cr (1 Pro month + small top-up or Studio)."
            ),
        )
    )

    # 5. Hyper3D Rodin Gen-2 / Gen-2.5 (Hero sculpting + local Blender or Tripo rig)
    rodin_base = 0.75 + concept_addon  # 0.5 cr @ ~$1.50/cr direct (up to $2.25 HighPack)
    rodin_retry = rodin_base * retry_factor
    rodin_cast_base = rodin_base * cast_size
    rodin_cast_retry = rodin_retry * cast_size
    options.append(
        PipelineOptionCost(
            option_id="rodin_gen2_hero",
            label="Hyper3D Rodin Gen-2 Standard (Mesh/Texture; Rig via Blender/Tripo)",
            backend=BackendKind.RODIN_API,
            is_paid=True,
            required_env_vars=["RODIN_API_KEY", *concept_env],
            monthly_subscription_usd=0.0,
            per_character_base_usd=_r(rodin_base),
            per_character_with_retries_usd=_r(rodin_retry),
            cast_size=cast_size,
            cast_base_usd=_r(rodin_cast_base),
            cast_with_retries_usd=_r(rodin_cast_retry),
            estimated_total_out_of_pocket_usd=_r(rodin_cast_retry),
            credit_breakdown=(
                "Gen-2 Standard (0.5 cr @ ~$1.50/cr direct = $0.75; HighPack 1.5 cr = $2.25); "
                "Business ($120/mo) reduces unit cost to ~$0.29-$0.50"
            ),
            rigging_quality="Mesh-only (SOTA quad topology/garment folds; pair w/ Blender or Tripo rig)",
            local_vram_required_gb=0.0,
            extra_disk_required_gb=0.05,
            notes="Best reserved for 2-4 marquee hero portraits rather than full 31-villager batch.",
        )
    )

    return CostEstimateReport(
        cast_size=cast_size,
        retry_factor=retry_factor,
        include_concept_art_2d=include_concept_art_2d,
        options=options,
    )


def estimate_single_backend_usd(
    backend: BackendKind,
    count: int = 1,
    retry_factor: float = 1.0,
) -> float:
    """Return estimated USD cost for running `count` characters on `backend`."""
    report = build_cost_estimate_report(cast_size=count, retry_factor=retry_factor)
    for opt in report.options:
        if opt.backend == backend:
            return opt.cast_with_retries_usd
    if backend == BackendKind.LOCAL_HUNYUAN3D_MINI:
        return 0.0
    raise ValueError(f"Unsupported backend for cost estimation: {backend}")
