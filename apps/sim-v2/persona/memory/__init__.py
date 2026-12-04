"""
Memory subsystems for Free Guy 2 PersonaAgent:
- `AssociativeMemory`: Hybrid Recency + Poignancy + Semantic Cosine + 3D Spatial/Keyword Graph retrieval
- `DeterministicSemanticEmbedder`: 64-D unit-norm semantic concept + n-gram embedder
- `SpatialMemoryTree`: 3D semantic knowledge of Na Hang landmarks, affordances, & fauna sightings
- `Scratchpad`: Short-term working state, relationship affinity, & adaptive retrieval cadence tracking
"""

from .associative import (
    AssociativeMemory,
    DeterministicSemanticEmbedder,
    compute_text_embedding,
)
from .scratch import Scratchpad
from .spatial import SpatialMemoryTree

__all__ = [
    "AssociativeMemory",
    "DeterministicSemanticEmbedder",
    "Scratchpad",
    "SpatialMemoryTree",
    "compute_text_embedding",
]
