"""SOTA AI Character Generation, Auto-Rigging, and VRM 1.0 Validation Pipeline for Free Guy.

This package provides:
- Local compute, GPU (AMD ROCm / NVIDIA CUDA), disk, Blender, and API key-name auditing.
- Transparent per-character and 31-villager cast cost estimation ($0 local vs paid APIs).
- Hero vertical-slice catalog targeting Na Hang villagers (Red Dao festival woman, Tày weaver, etc.).
- Local-GPU ($0) backend adapters for pre-cached TRELLIS.2 GGUF & Hunyuan3D-2mini.
- Strictly gated optional Meshy / Tripo API adapters requiring explicit ``--allow-paid`` opt-in.
- Headless Blender inspection/optimization helpers and pure-Python VRM 1.0 / SkinnedMesh validation.
"""

from tools.character_pipeline.models import (
    BackendKind,
    CharacterTargetSpec,
    CostEstimateReport,
    EnvironmentAudit,
    PipelinePlan,
    ValidationReport,
)

__all__ = [
    "BackendKind",
    "CharacterTargetSpec",
    "CostEstimateReport",
    "EnvironmentAudit",
    "PipelinePlan",
    "ValidationReport",
]
