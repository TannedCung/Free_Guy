"""
Short-term working memory (Scratchpad) for Free Guy 2 PersonaAgent.
Tracks the active action plan, 3D waypoint queue, accumulated poignancy for reflection,
peer relationship scores, Phase 2.8 weather change awareness, and adaptive retrieval cadence
timestamps synced with the 5-minute global map refresh.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Dict, List, Optional

from ..models import (
    ActionPlan,
    ActivityState,
    DialogueTurn,
    RetrievalCadenceConfig,
    Waypoint3D,
    WeatherCondition,
    utc_now,
)


class Scratchpad:
    def __init__(
        self,
        initial_landmark_id: str,
        x: float,
        y: float,
        z: float,
        facing_yaw: float = 0.0,
        cadence_config: Optional[RetrievalCadenceConfig] = None,
    ) -> None:
        self.cadence_config = cadence_config or RetrievalCadenceConfig()
        self.current_x: float = x
        self.current_y: float = y
        self.current_z: float = z
        self.facing_yaw: float = facing_yaw
        self.current_landmark_id: str = initial_landmark_id
        self.activity_state: ActivityState = ActivityState.ROUTINE
        self.current_plan: Optional[ActionPlan] = None
        self.waypoints_3d: List[Waypoint3D] = []
        self.accumulated_poignancy: float = 0.0
        self.reflection_threshold: float = 18.0

        now = utc_now()
        self.retrieval_cadence_s: float = self.cadence_config.compute_interval_s(
            self.activity_state
        )
        self.last_retrieval_at: datetime = now - timedelta(
            seconds=self.retrieval_cadence_s
        )
        self.next_retrieval_at: datetime = now
        self.retrieval_count: int = 0
        self.reflection_count: int = 0
        self.recent_reflections: List[str] = []
        self.active_dialogue: List[DialogueTurn] = []
        self.last_perceived_weather: WeatherCondition = WeatherCondition.SHINY
        self.last_weather_seen: Optional[str] = None
        self.relationships: Dict[str, float] = {}

    @property
    def relationship_scores(self) -> Dict[str, float]:
        return self.relationships

    def update_retrieval_schedule(
        self,
        now: datetime,
        max_perceived_poignancy: float = 0.0,
    ) -> float:
        """
        Recomputes the persona's retrieval cadence (in seconds) based on current
        `activity_state` and perceived salience, and schedules `next_retrieval_at`.
        """
        self.retrieval_cadence_s = self.cadence_config.compute_interval_s(
            self.activity_state,
            max_perceived_poignancy=max_perceived_poignancy,
        )
        self.last_retrieval_at = now
        self.next_retrieval_at = now + timedelta(seconds=self.retrieval_cadence_s)
        self.retrieval_count += 1
        return self.retrieval_cadence_s

    def is_due_for_retrieval(
        self,
        now: datetime,
        max_perceived_poignancy: float = 0.0,
        force_global_sync: bool = False,
        weather_changed: bool = False,
    ) -> bool:
        """
        Returns True if:
        - A global 5-minute map refresh sync pulse occurred (`force_global_sync=True` and not sleeping),
        - High-salience interrupt event was perceived (`poignancy >= high_salience_threshold`),
        - Phase 2.8 atmospheric weather changed (`weather_changed=True`), or
        - Current simulation time `now >= next_retrieval_at`.
        """
        if max_perceived_poignancy >= self.cadence_config.high_salience_threshold:
            return True
        if weather_changed:
            return True
        if force_global_sync and self.activity_state != ActivityState.SLEEPING:
            return True
        return now >= self.next_retrieval_at

    def bump_relationship(self, other_persona_id: str, delta: float = 0.12) -> float:
        cur = self.relationships.get(other_persona_id, 0.35)
        updated = round(max(0.0, min(1.0, cur + delta)), 3)
        self.relationships[other_persona_id] = updated
        return updated
