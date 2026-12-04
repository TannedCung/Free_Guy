"""
Adaptive-Cadence Hybrid Retrieval Module (`retrieve.py`) for Free Guy 2.
Constructs focal queries from perceived events and current goals, executes hybrid
4-factor retrieval against `AssociativeMemory`, and logs cadence telemetry.
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from ..memory.associative import AssociativeMemory
from ..memory.scratch import Scratchpad
from ..models import (
    EnvironmentState3D,
    PerceivedEvent,
    PersonaIdentity,
    RetrievalResult,
)


def retrieve_focused_memories(
    identity: PersonaIdentity,
    scratch: Scratchpad,
    memory: AssociativeMemory,
    perceived_events: List[PerceivedEvent],
    now: Optional[datetime] = None,
    top_k: int = 6,
    env_state: Optional[EnvironmentState3D] = None,
    environment: Optional[EnvironmentState3D] = None,
) -> RetrievalResult:
    """
    Builds a focal retrieval query combining the highest-salience perceived event
    and the persona's current goals, updates the persona's adaptive retrieval schedule,
    and queries `AssociativeMemory` with 3D spatial context (`focal_xz`).
    """
    active_env = environment or env_state
    max_salience = max((ev.poignancy for ev in perceived_events), default=3.5)
    wx_tag = f" {active_env.weather.value}" if active_env is not None else ""
    if perceived_events:
        top_event = max(perceived_events, key=lambda e: e.poignancy)
        query = f"{top_event.subject} {top_event.predicate} {top_event.obj} {identity.occupation}{wx_tag}"
        focal_lm = top_event.landmark_id or scratch.current_landmark_id
    else:
        goal_str = (
            identity.daily_goals[0] if identity.daily_goals else identity.occupation
        )
        query = f"{identity.name} {goal_str} at {scratch.current_landmark_id}{wx_tag}"
        focal_lm = scratch.current_landmark_id

    if now is not None:
        cadence_s = scratch.update_retrieval_schedule(
            now, max_perceived_poignancy=max_salience
        )
    else:
        cadence_s = scratch.retrieval_cadence_s

    return memory.retrieve(
        query=query,
        top_k=top_k,
        now=now,
        focal_landmark_id=focal_lm,
        focal_xz=(scratch.current_x, scratch.current_z),
        activity_state=scratch.activity_state,
        cadence_seconds=cadence_s,
    )
