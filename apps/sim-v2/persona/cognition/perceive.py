"""
3D Spatial Perception Module (`perceive.py`) for Free Guy 2.
Scans the 3D Na Hang world within the persona's perception radius (`vision_radius_m`)
for landmarks, nearby peers, the 10 moving `EcologicalZone3D` wildlife habitats, and
Phase 2.8 atmospheric weather & diurnal lighting conditions.
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import Dict, List, Optional, Sequence, Tuple

from ..memory.associative import AssociativeMemory
from ..memory.spatial import SpatialMemoryTree
from ..models import (
    EnvironmentState3D,
    PerceivedEvent,
    PersonaState,
    WeatherCondition,
)
from ..spatial_world import SpatialWorld3D

WEATHER_EVENT_SALIENCE: Dict[WeatherCondition, Tuple[float, str]] = {
    WeatherCondition.CLEAR: (
        4.2,
        "clear highland sky and gentle breeze over Hồ Na Hang",
    ),
    WeatherCondition.SHINY: (
        5.2,
        "bright golden sunbeams and crepuscular rays illuminating the lake",
    ),
    WeatherCondition.CLOUDY: (
        4.8,
        "cool overcast clouds drifting above the karst ridges",
    ),
    WeatherCondition.MISTY: (
        6.4,
        "thick valley mist and low fog blankets rolling across Sông Gâm",
    ),
    WeatherCondition.WINDY: (
        6.2,
        "strong highland gusts swaying the meadow grass and pine trees",
    ),
    WeatherCondition.DRIZZLING: (
        6.0,
        "fine mountain drizzle dampening the stone paths and roofs",
    ),
    WeatherCondition.RAIN: (
        7.0,
        "steady highland rain pattering across QL279 and the reservoir",
    ),
    WeatherCondition.SHOWERING: (
        7.4,
        "passing sun-shower with a vibrant double rainbow over the dam",
    ),
    WeatherCondition.THUNDERY: (
        7.8,
        "dark bruised storm clouds and distant rumbles of thunder",
    ),
    WeatherCondition.THUNDERSTORM: (
        8.9,
        "heavy thunderstorm with lightning flashes and torrential rain",
    ),
    WeatherCondition.SNOWY: (
        8.4,
        "rare highland snowfall frosting the roofs and pine canopies",
    ),
    WeatherCondition.BLIZZARD: (
        9.2,
        "intense mountain blizzard with swirling snow and freezing gusts",
    ),
}


def perceive_environment_3d(
    state: PersonaState,
    world: SpatialWorld3D,
    memory: AssociativeMemory,
    peer_states: Sequence[PersonaState] = (),
    vision_radius_m: float = 110.0,
    attention_bandwidth: int = 6,
    environment: Optional[EnvironmentState3D] = None,
    env_state: Optional[EnvironmentState3D] = None,
    spatial_memory: Optional[SpatialMemoryTree] = None,
    now: Optional[datetime] = None,
) -> List[PerceivedEvent]:
    """
    Perceives nearby 3D landmarks, peer personas, moving wildlife habitats (`EcologicalZone3D`),
    and Phase 2.8 atmospheric weather within `vision_radius_m` on Hồ thủy điện Na Hang (`996X+4RX`).
    """
    active_env = environment or env_state
    candidates: List[PerceivedEvent] = list(
        world.get_ambient_events_near(
            state.current_x,
            state.current_z,
            radius_m=vision_radius_m,
        )
    )

    # 1. Perceive nearby personas in 3D space
    for peer in peer_states:
        if peer.identity.persona_id == state.identity.persona_id:
            continue
        dist = math.hypot(
            peer.current_x - state.current_x,
            peer.current_y - state.current_y,
            peer.current_z - state.current_z,
        )
        if dist <= vision_radius_m:
            salience = 8.2 if dist < 30.0 else 6.8
            candidates.append(
                PerceivedEvent(
                    subject=peer.identity.name,
                    predicate="is currently",
                    obj=peer.current_action,
                    description=(
                        f"{peer.identity.name} is {dist:.0f}m away at "
                        f"{peer.current_landmark_name or peer.current_landmark_id} ({peer.current_action})."
                    ),
                    x=peer.current_x,
                    y=peer.current_y,
                    z=peer.current_z,
                    landmark_id=peer.current_landmark_id,
                    poignancy=salience,
                    keywords=[
                        peer.identity.persona_id,
                        peer.identity.name.lower(),
                        peer.current_landmark_id,
                        "social",
                        "peer",
                    ],
                )
            )

    # 2. Perceive nearby moving 3D ecological fauna habitats (buffalo, deer, horses, egrets, carp, etc.)
    if hasattr(world, "get_nearby_ecological_zones"):
        nearby_zones = world.get_nearby_ecological_zones(
            state.current_x, state.current_z, radius_m=vision_radius_m
        )
        for zone in nearby_zones:
            if spatial_memory is not None:
                spatial_memory.record_fauna_sighting(zone.zone_id)
            candidates.append(
                PerceivedEvent(
                    subject=zone.species_label,
                    predicate="are",
                    obj=zone.behavior_summary,
                    description=f"Observed {zone.species_label} ({zone.count} individuals) {zone.behavior_summary}.",
                    x=zone.current_x,
                    y=zone.current_y,
                    z=zone.current_z,
                    landmark_id=state.current_landmark_id,
                    poignancy=zone.poignancy,
                    keywords=[
                        zone.zone_id,
                        zone.species,
                        "wildlife",
                        "ecology",
                        state.current_landmark_id,
                    ],
                )
            )

    # 3. Perceive Phase 2.8 atmospheric weather & diurnal state
    if active_env is not None:
        wx_salience, wx_desc = WEATHER_EVENT_SALIENCE.get(
            active_env.weather,
            (5.0, f"{active_env.weather.value} weather across Na Hang"),
        )
        candidates.append(
            PerceivedEvent(
                subject="Na Hang Atmosphere",
                predicate="experiences",
                obj=f"{active_env.weather.value} ({active_env.diurnal_phase.value})",
                description=(
                    f"During {active_env.diurnal_phase.value} ({active_env.time_of_day_hours:.1f}h), "
                    f"Na Hang experiences {wx_desc}."
                ),
                x=state.current_x,
                y=state.current_y,
                z=state.current_z,
                landmark_id=state.current_landmark_id,
                poignancy=wx_salience,
                keywords=[
                    "weather",
                    active_env.weather.value,
                    active_env.diurnal_phase.value,
                    state.current_landmark_id,
                ],
            )
        )

    # Sort by highest poignancy and closest 3D proximity, then cap at attention_bandwidth
    candidates.sort(
        key=lambda ev: (
            ev.poignancy,
            -math.hypot(ev.x - state.current_x, ev.z - state.current_z),
        ),
        reverse=True,
    )
    perceived = candidates[:attention_bandwidth]

    for ev in perceived:
        if now is not None:
            ev.created_at = now
        memory.ingest_perceived_event(ev)

    return perceived
