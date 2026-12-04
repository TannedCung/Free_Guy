"""
Single-Pass Structured Reflection Module (`reflect.py`) for Free Guy 2.
Synthesizes high-level thoughts (`MemoryNodeType.THOUGHT`) linked via `evidence_ids`
whenever a persona's accumulated poignancy crosses the reflection threshold.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from ..memory.associative import AssociativeMemory
from ..models import (
    EnvironmentState3D,
    MemoryNodeType,
    PersonaIdentity,
    ReflectionInsight,
)
from .llm_client import StructuredLLMClient


async def generate_reflection(
    identity: PersonaIdentity,
    memory: AssociativeMemory,
    llm_client: Optional[StructuredLLMClient] = None,
    env_state: Optional[EnvironmentState3D] = None,
    environment: Optional[EnvironmentState3D] = None,
    now: Optional[datetime] = None,
) -> Optional[ReflectionInsight]:
    recent_events = [
        n for n in memory.nodes[-12:] if n.node_type != MemoryNodeType.THOUGHT
    ]
    if len(recent_events) < 2:
        return None

    top_evidence = sorted(recent_events, key=lambda n: n.poignancy, reverse=True)[:3]
    evidence_ids = [n.node_id for n in top_evidence]
    client = llm_client or StructuredLLMClient()
    active_env = environment or env_state

    def _fallback_insight() -> ReflectionInsight:
        places = list({n.landmark_id for n in top_evidence if n.landmark_id})
        place_str = ", ".join(places) if places else "Hồ thủy điện Na Hang"
        summary = "; ".join(n.description for n in top_evidence[:2])
        wx_note = f" during {active_env.weather.value} weather" if active_env else ""
        return ReflectionInsight(
            insight=(
                f"{identity.name} reflects that recent experiences around {place_str}{wx_note} "
                f"({summary}) deepen their commitment to {identity.occupation}."
            ),
            poignancy=8.2,
            keywords=[identity.persona_id, "reflection", *places],
            evidence_node_ids=evidence_ids,
            depth=max(n.depth for n in top_evidence) + 1,
        )

    insight_obj = await client.complete_structured(
        system_prompt="Synthesize a high-level persona reflection in JSON matching ReflectionInsight.",
        user_prompt=f"Persona: {identity.name}\nEvidence: {[n.description for n in top_evidence]}",
        response_model=ReflectionInsight,
        fallback_factory=_fallback_insight,
    )

    ref_lm = top_evidence[0].landmark_id
    memory.add_memory(
        node_type=MemoryNodeType.THOUGHT,
        subject=identity.name,
        predicate="reflects that",
        obj=insight_obj.insight,
        description=insight_obj.insight,
        poignancy=insight_obj.poignancy,
        keywords=insight_obj.keywords,
        landmark_id=ref_lm,
        x=top_evidence[0].x,
        y=top_evidence[0].y,
        z=top_evidence[0].z,
        depth=max(n.depth for n in top_evidence) + 1,
        evidence_ids=insight_obj.evidence_node_ids or evidence_ids,
        created_at=now,
    )
    return insight_obj
