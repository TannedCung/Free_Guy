"""Character generation & auto-rigging backend adapters (local GPU $0 + strictly gated paid APIs)."""

from tools.character_pipeline.backends.base import (
    CharacterBackend,
    PaidApiGuardError,
    PreflightError,
    require_paid_opt_in,
)
from tools.character_pipeline.backends.local_gpu import (
    LocalHunyuan3DMiniBackend,
    LocalTrellis2Backend,
)
from tools.character_pipeline.backends.paid_apis import (
    MeshyApiBackend,
    TripoApiBackend,
)

__all__ = [
    "CharacterBackend",
    "LocalHunyuan3DMiniBackend",
    "LocalTrellis2Backend",
    "MeshyApiBackend",
    "PaidApiGuardError",
    "PreflightError",
    "TripoApiBackend",
    "require_paid_opt_in",
]
