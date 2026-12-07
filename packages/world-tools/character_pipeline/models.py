"""Typed data models for the Free Guy character generation & VRM 1.0 validation pipeline."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any


class BackendKind(str, Enum):
    """Supported 3D character generation & rigging backend identifiers."""

    LOCAL_TRELLIS2 = "local-trellis2"
    LOCAL_HUNYUAN3D_MINI = "local-hunyuan3d-mini"
    HYBRID_LOCAL_TRIPO_RIG = "hybrid-local-tripo-rig"
    TRIPO_API = "tripo"
    MESHY_API = "meshy"
    RODIN_API = "rodin"


@dataclass(frozen=True)
class GpuInfo:
    """Detected GPU device summary (NVIDIA CUDA or AMD ROCm)."""

    vendor: str  # "AMD" | "NVIDIA" | "NONE"
    name: str
    architecture: str | None = None
    vram_total_gb: float = 0.0
    vram_free_gb: float = 0.0
    compute_runtime: str = "none"  # e.g. "ROCm 7.0 / hip 7.1" or "CUDA 12.4"
    torch_rocm_or_cuda_ready: bool = False
    torch_python_path: str | None = None


@dataclass(frozen=True)
class DiskInfo:
    """Filesystem capacity snapshot."""

    mount: str
    total_gb: float
    used_gb: float
    free_gb: float
    used_percent: float
    low_space_warning: bool = False


@dataclass(frozen=True)
class LocalModelStatus:
    """Presence and size of a local open-source 3D model on disk."""

    model_id: str
    display_name: str
    present: bool
    model_path: str | None = None
    venv_python: str | None = None
    approx_vram_gb: float = 8.0
    notes: str = ""


@dataclass(frozen=True)
class ToolStatus:
    """Availability and version of a local CLI/DCC tool."""

    name: str
    available: bool
    path: str | None = None
    version: str | None = None
    extras: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class EnvironmentAudit:
    """Complete local compute, DCC, cached-model, and API-key-presence audit.

    SECURITY INVARIANT: ``api_key_presence`` stores ONLY booleans keyed by env var name.
    Secret values are NEVER stored, returned, or logged.
    """

    gpu: GpuInfo
    disk_root: DiskInfo
    cpu_cores: int
    ram_total_gb: float
    ram_available_gb: float
    python_version: str
    blender: ToolStatus
    node: ToolStatus
    gltf_transform: ToolStatus
    local_models: list[LocalModelStatus]
    api_key_presence: dict[str, bool]
    recommendations: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class CharacterTargetSpec:
    """Canonical specification for a Na Hang character asset to generate/rig/validate."""

    character_id: str
    display_name: str
    full_name: str
    role_title: str
    culture_group: str  # "red_dao" | "tay" | "evn_staff" | "highland_villager"
    height_m: float
    age_tier: str
    body_build: str
    headgear: str
    attire_style: str
    primary_color_hex: str
    secondary_color_hex: str
    accent_color_hex: str
    held_prop: str
    concept_prompt: str
    negative_prompt: str
    reference_photos: list[str] = field(default_factory=list)
    vrm_required_expressions: list[str] = field(
        default_factory=lambda: ["aa", "ih", "ou", "blink", "happy", "relaxed"]
    )
    target_triangle_budget: int = 22_000
    roughness_floor: float = 0.74
    metallic_ceiling: float = 0.08
    is_hero_vertical_slice: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class PipelineOptionCost:
    """Transparent cost and feasibility estimate for one pipeline option."""

    option_id: str
    label: str
    backend: BackendKind
    is_paid: bool
    required_env_vars: list[str]
    monthly_subscription_usd: float
    per_character_base_usd: float
    per_character_with_retries_usd: float
    cast_size: int
    cast_base_usd: float
    cast_with_retries_usd: float
    estimated_total_out_of_pocket_usd: float
    credit_breakdown: str
    rigging_quality: str
    local_vram_required_gb: float
    extra_disk_required_gb: float
    notes: str

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["backend"] = self.backend.value
        return data


@dataclass(frozen=True)
class CostEstimateReport:
    """Full comparison report across local ($0) and 3rd-party API options."""

    cast_size: int
    retry_factor: float
    include_concept_art_2d: bool
    options: list[PipelineOptionCost]

    def to_dict(self) -> dict[str, Any]:
        return {
            "cast_size": self.cast_size,
            "retry_factor": self.retry_factor,
            "include_concept_art_2d": self.include_concept_art_2d,
            "options": [opt.to_dict() for opt in self.options],
        }


@dataclass(frozen=True)
class PipelineStageStep:
    """One planned or executed stage in the character generation pipeline."""

    stage: str
    description: str
    command_preview: list[str] = field(default_factory=list)
    estimated_cost_usd: float = 0.0
    requires_paid_opt_in: bool = False
    ready: bool = True
    notes: str = ""


@dataclass(frozen=True)
class PipelinePlan:
    """Execution plan produced in dry-run mode (or before execution)."""

    target: CharacterTargetSpec
    backend: BackendKind
    dry_run: bool
    allow_paid: bool
    estimated_cost_usd: float
    output_dir: str
    stages: list[PipelineStageStep]
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "target": self.target.to_dict(),
            "backend": self.backend.value,
            "dry_run": self.dry_run,
            "allow_paid": self.allow_paid,
            "estimated_cost_usd": self.estimated_cost_usd,
            "output_dir": self.output_dir,
            "stages": [asdict(s) for s in self.stages],
            "warnings": list(self.warnings),
        }


@dataclass(frozen=True)
class ValidationCheck:
    """Single validation invariant check result."""

    name: str
    passed: bool
    severity: str  # "error" | "warning" | "info"
    detail: str


@dataclass(frozen=True)
class ValidationReport:
    """Validation report for a `.glb` or `.vrm` character asset."""

    asset_path: str
    file_size_bytes: int
    is_valid_glb: bool
    is_skinned: bool
    vrm_spec_version: str | None  # "1.0" | "0.x" | None
    triangle_count: int
    node_count: int
    mesh_count: int
    skin_count: int
    joint_count: int
    material_count: int
    morph_target_names: list[str]
    vrm_expression_names: list[str]
    humanoid_bones_found: list[str]
    min_y: float | None
    max_y: float | None
    height_m: float | None
    checks: list[ValidationCheck]
    passed: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
