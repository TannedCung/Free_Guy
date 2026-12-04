"""
Single-Pass Structured 3D Action Planner (`plan.py`) for Free Guy 2.
Selects the next semantic landmark on the Na Hang 3D map, determines the persona's
`ActivityState` (which governs retrieval frequency), adapts to Phase 2.8 weather and
diurnal schedules (`DailyScheduleBlock`), and computes a 3D A* road/driveway waypoint
spline (`List[Waypoint3D]`).
"""

from __future__ import annotations

from typing import List, Optional

from ..models import (
    ActionPlan,
    ActivityState,
    DailyScheduleBlock,
    EnvironmentState3D,
    PerceivedEvent,
    PersonaIdentity,
    RetrievalResult,
    WeatherCondition,
)
from ..spatial_world import SpatialWorld3D
from .llm_client import StructuredLLMClient

ROLE_EMOJI = {
    "hydro_station": "⚡",
    "cafe": "☕",
    "marina_pavilion": "⛵",
    "temple": "🏮",
    "homestay": "🏡",
    "bakery": "🥐",
    "town_hall": "🏛️",
    "farmhouse": "🌾",
    "cottage": "🌿",
    "lookout_pavilion": "🔭",
}

SHELTER_LANDMARKS = (
    "bldg_lakeview_cafe",
    "bldg_ql279_town_hall",
    "bldg_ql279_bakery_shop",
    "bldg_pac_ta_temple",
    "bldg_powerhouse",
)


def _match_schedule_block(
    identity: PersonaIdentity,
    hour_of_day: float,
) -> Optional[DailyScheduleBlock]:
    for block in identity.schedule:
        if block.start_hour <= block.end_hour:
            if block.start_hour <= hour_of_day < block.end_hour:
                return block
        else:
            if hour_of_day >= block.start_hour or hour_of_day < block.end_hour:
                return block
    return None


async def plan_next_action_3d(
    identity: PersonaIdentity,
    current_landmark_id: str,
    current_xz: tuple[float, float],
    world: SpatialWorld3D,
    retrieval: RetrievalResult,
    perceived_events: List[PerceivedEvent],
    step_index: int = 0,
    llm_client: StructuredLLMClient | None = None,
    environment: Optional[EnvironmentState3D] = None,
    env_state: Optional[EnvironmentState3D] = None,
) -> ActionPlan:
    """
    Produces a structured `ActionPlan` with 3D road/driveway waypoints (`waypoints_3d`),
    reacting to severe Phase 2.8 weather (`thunderstorm`, `blizzard`), scenic rainbows/mist,
    social encounters, and diurnal schedules.
    """
    active_env = environment or env_state
    client = llm_client or StructuredLLMClient()
    landmark_ids = list(world.landmarks.keys())

    def _deterministic_plan() -> ActionPlan:
        wx = active_env.weather if active_env else WeatherCondition.SHINY
        hour = active_env.time_of_day_hours if active_env else (8.0 + (step_index % 12))

        # 1. Severe weather adaptation: seek warm indoor shelter during thunderstorm or blizzard
        if wx in (WeatherCondition.THUNDERSTORM, WeatherCondition.BLIZZARD):
            shelter_id = (
                identity.home_landmark_id
                if identity.home_landmark_id in world.landmarks
                else SHELTER_LANDMARKS[step_index % len(SHELTER_LANDMARKS)]
            )
            if current_landmark_id in SHELTER_LANDMARKS:
                shelter_id = current_landmark_id
            target_lm = world.landmarks[shelter_id]
            act_state = ActivityState.REACTING
            emoji = "⛈️" if wx == WeatherCondition.THUNDERSTORM else "❄️"
            desc = (
                f"Taking warm indoor shelter at {target_lm.name} during the {wx.value} "
                f"and watching the highland sky"
            )
            waypoints = world.find_path_3d(current_xz, target_lm.id)
            return ActionPlan(
                activity_state=act_state,
                target_landmark_id=target_lm.id,
                target_landmark_name=target_lm.name,
                emoji=emoji,
                status_description=desc,
                duration_minutes=20,
                waypoints_3d=waypoints,
                reasoning=f"Weather-reactive adaptation to {wx.value} at {hour:.1f}h.",
                weather_adapted=True,
            )

        # 2. Check if a nearby peer triggered a high-salience social event
        social_ev = next(
            (
                ev
                for ev in perceived_events
                if "social" in ev.keywords
                and ev.poignancy >= 7.5
                and ev.landmark_id != current_landmark_id
            ),
            None,
        )
        if social_ev and social_ev.landmark_id in world.landmarks:
            target_lm = world.landmarks[social_ev.landmark_id]
            act_state = ActivityState.SOCIALIZING
            desc = f"Walking to meet {social_ev.subject} at {target_lm.name}"
            emoji = "💬"
        else:
            # 3. Rotate through workplace -> cafe/bakery/marina/temple -> home landmark logically
            sched_block = _match_schedule_block(identity, hour)
            cycle_order = [
                identity.workplace_landmark_id,
                "bldg_lakeview_cafe",
                "bldg_ben_thuyen_pavilion",
                "bldg_pac_ta_temple",
                "bldg_ql279_bakery_shop",
                "bldg_island_pavilion",
                identity.home_landmark_id,
            ]
            if sched_block and sched_block.landmark_id in world.landmarks:
                cycle_order.insert(0, sched_block.landmark_id)

            valid_cycle = [
                lid for lid in cycle_order if lid in world.landmarks
            ] or landmark_ids
            idx = (step_index + sum(ord(c) for c in identity.persona_id)) % len(
                valid_cycle
            )
            chosen_id = valid_cycle[idx]
            if chosen_id == current_landmark_id and len(valid_cycle) > 1:
                chosen_id = valid_cycle[(idx + 1) % len(valid_cycle)]

            target_lm = world.landmarks[chosen_id]
            affordance = (
                target_lm.affordances[step_index % len(target_lm.affordances)]
                if target_lm.affordances
                else "inspecting surroundings"
            )
            if chosen_id == identity.workplace_landmark_id:
                act_state = ActivityState.ROUTINE
            elif chosen_id in (
                "bldg_lakeview_cafe",
                "bldg_ql279_bakery_shop",
                "bldg_ql279_town_hall",
            ):
                act_state = ActivityState.SOCIALIZING
            elif chosen_id in (
                "bldg_ben_thuyen_pavilion",
                "bldg_pac_ta_temple",
                "bldg_island_pavilion",
            ):
                act_state = ActivityState.EXPLORING
            else:
                act_state = ActivityState.COMMUTING

            fauna_ev = next(
                (ev for ev in perceived_events if "wildlife" in ev.keywords), None
            )
            fauna_suffix = f" while admiring {fauna_ev.subject}" if fauna_ev else ""
            if wx == WeatherCondition.SHOWERING:
                fauna_suffix += " under the double rainbow"
            elif wx == WeatherCondition.MISTY:
                fauna_suffix += " through the poetic morning mist"

            desc = f"{affordance.capitalize()} at {target_lm.name}{fauna_suffix}"
            emoji = ROLE_EMOJI.get(target_lm.role, "🚶")

        waypoints = world.find_path_3d(current_xz, target_lm.id)
        mem_hint = (
            retrieval.retrieved_nodes[0].description
            if retrieval.retrieved_nodes
            else f"Following daily goal: {identity.occupation}"
        )
        return ActionPlan(
            activity_state=act_state,
            target_landmark_id=target_lm.id,
            target_landmark_name=target_lm.name,
            emoji=emoji,
            status_description=desc,
            duration_minutes=15,
            waypoints_3d=waypoints,
            reasoning=f"Guided by retrieved memory ({mem_hint}) and Na Hang spatial graph.",
        )

    sys_prompt = (
        "You are the cognitive action planner for a generative agent in Hồ thủy điện Na Hang "
        "(996X+4RX, QL279, Tuyên Quang, Vietnam). Return valid JSON matching ActionPlan."
    )
    usr_prompt = (
        f"Persona: {identity.name} ({identity.occupation})\n"
        f"Current landmark: {current_landmark_id}\n"
        f"Weather: {active_env.weather.value if active_env else 'shiny'}\n"
        f"Retrieved memories: {[n.description for n in retrieval.retrieved_nodes[:3]]}\n"
        f"Available landmarks: {landmark_ids}"
    )
    plan = await client.complete_structured(
        sys_prompt, usr_prompt, ActionPlan, _deterministic_plan
    )
    if not plan.waypoints_3d and plan.target_landmark_id in world.landmarks:
        plan.waypoints_3d = world.find_path_3d(current_xz, plan.target_landmark_id)
    return plan
