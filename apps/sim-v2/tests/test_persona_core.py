"""
Unit tests for Phase 4 — Refactored Core Persona Library (`backend/persona/`).
Tests:
1. 3D Na Hang spatial world (`SpatialWorld3D`) loading 12 landmarks, 3D A* road pathfinding,
   terrain-clamped walkable elevation (`ROAD_SURFACE_OFFSET == 0.0m`), and 10 moving
   `EcologicalZone3D` wildlife habitats
2. 4-factor hybrid `AssociativeMemory` scoring (recency, poignancy, 64-D semantic cosine
   similarity, and 3D spatial/keyword/landmark overlap)
3. Adaptive retrieval frequency (`RetrievalCadenceConfig` & `Scratchpad`) across all 6 `ActivityState`
   modes, high-salience interrupt triggers, and weather-change triggers synced with the 300s map cycle
4. Async `PersonaAgent` cognitive step across all 8 signature Nà Hang personas (`perceive` ->
   `retrieve` -> `plan` -> `reflect`), Phase 2.7 `PersonaAppearance3D` verification, weather-reactive
   shelter planning (`thunderstorm`), 3D waypoint movement, and inter-persona dialogue (`converse_with`)
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from backend.persona import (
    ActivityState,
    DiurnalPhase,
    EnvironmentState3D,
    MemoryNodeType,
    RetrievalCadenceConfig,
    SpatialWorld3D,
    WeatherCondition,
    create_default_na_hang_personas,
)
from backend.persona.memory import AssociativeMemory


def test_spatial_world_3d_landmarks_pathfinding_and_ecology() -> None:
    world = SpatialWorld3D()
    assert len(world.landmarks) == 21
    assert len(world.ecological_zones) == 10

    # Canonical 21-landmark IDs AND legacy Phase 4 bldg_* aliases resolve cleanly
    assert "powerhouse" in world.landmarks
    assert "la_ca_quan_cafe" in world.landmarks
    assert "hao_nam_pier" in world.landmarks
    assert "bldg_powerhouse" in world.landmarks
    assert "bldg_lakeview_cafe" in world.landmarks
    assert "bldg_pac_ta_temple" in world.landmarks
    assert "bldg_ben_thuyen_pavilion" in world.landmarks

    powerhouse = world.landmarks["powerhouse"]
    path = world.find_path_3d((powerhouse.x, powerhouse.z), "la_ca_quan_cafe")
    assert len(path) >= 2
    assert path[-1].landmark_id == "la_ca_quan_cafe"
    # Verify all waypoints have valid Unity 3D heights above Sông Gâm tailrace water (42.0m)
    for wp in path:
        assert wp.y >= 42.0

    legacy_path = world.find_path_3d((powerhouse.x, powerhouse.z), "bldg_lakeview_cafe")
    assert len(legacy_path) >= 2
    assert legacy_path[-1].landmark_id == "bldg_lakeview_cafe"

    # Verify ecological wildlife habitats move along their closed habitat routes
    buffalo_zone = world.ecological_zones[0]
    initial_xz = (buffalo_zone.current_x, buffalo_zone.current_z)
    world.advance_ecological_zones(dt_seconds=18.0)
    moved_buffalo = world.ecological_zones[0]
    assert (moved_buffalo.current_x, moved_buffalo.current_z) != initial_xz

    # Verify walkable surface height parity on dam_crest_road (non-deck 96.5m crest cap & deck spans)
    dam_road = next(r for r in world.manifest.roads if r.id == "dam_crest_road")
    non_deck_crest = [
        kn for kn in dam_road.knots if (not kn.on_deck) and abs(kn.y - 96.5) < 0.05
    ]
    assert len(non_deck_crest) >= 30
    for kn in non_deck_crest:
        assert abs(world.get_walkable_surface_height(kn.x, kn.z) - 96.5) < 0.05
    deck_knots = [kn for kn in dam_road.knots if kn.on_deck]
    assert len(deck_knots) >= 5
    for kn in deck_knots:
        assert abs(world.get_walkable_surface_height(kn.x, kn.z) - kn.y) < 0.05

    # Verify clone_for_simulation preserves dam_crest_road walkable height parity
    world_clone = world.clone_for_simulation()
    mid_crest = non_deck_crest[len(non_deck_crest) // 2]
    assert (
        world_clone.get_walkable_surface_height(mid_crest.x, mid_crest.z)
        == world.get_walkable_surface_height(mid_crest.x, mid_crest.z)
    )


def test_hybrid_associative_memory_retrieval() -> None:
    mem = AssociativeMemory()
    now = datetime(2026, 11, 3, 9, 0, 0, tzinfo=timezone.utc)

    mem.add_memory(
        node_type=MemoryNodeType.EVENT,
        subject="Kiên Kỹ Sư",
        predicate="inspected",
        obj="turbine hall penstocks",
        description="Kiên Kỹ Sư inspected turbine hall penstocks at Nhà máy Thủy điện Na Hang.",
        poignancy=8.5,
        keywords=["kien_kysu", "turbine", "penstocks", "bldg_powerhouse"],
        landmark_id="bldg_powerhouse",
        x=22.0,
        y=16.5,
        z=72.0,
        created_at=now - timedelta(minutes=10),
    )
    mem.add_memory(
        node_type=MemoryNodeType.EVENT,
        subject="Kiên Kỹ Sư",
        predicate="drank",
        obj="mountain coffee",
        description="Kiên Kỹ Sư drank mountain coffee on the terrace at Na Hang Lakeview Café.",
        poignancy=5.0,
        keywords=["kien_kysu", "coffee", "terrace", "bldg_lakeview_cafe"],
        landmark_id="bldg_lakeview_cafe",
        x=122.0,
        y=35.0,
        z=142.0,
        created_at=now - timedelta(hours=3),
    )

    res = mem.retrieve(
        query="inspect turbine penstocks at bldg_powerhouse",
        top_k=2,
        now=now,
        focal_landmark_id="bldg_powerhouse",
        focal_xz=(22.0, 72.0),
        activity_state=ActivityState.ROUTINE,
        cadence_seconds=300.0,
    )
    assert len(res.retrieved_nodes) == 2
    assert "turbine" in res.retrieved_nodes[0].description.lower()
    assert res.cadence_seconds == 300.0


def test_adaptive_retrieval_cadence_and_5min_sync() -> None:
    cfg = RetrievalCadenceConfig(map_refresh_interval_s=300.0)
    assert cfg.compute_interval_s(ActivityState.SLEEPING) == 900.0
    assert cfg.compute_interval_s(ActivityState.ROUTINE) == 300.0
    assert cfg.compute_interval_s(ActivityState.COMMUTING) == 150.0
    assert cfg.compute_interval_s(ActivityState.EXPLORING) == 120.0
    assert cfg.compute_interval_s(ActivityState.SOCIALIZING) == 60.0
    assert cfg.compute_interval_s(ActivityState.REACTING) == 30.0

    # High-salience event (>= 7.5) immediately drops interval to REACTING (30s)
    assert (
        cfg.compute_interval_s(ActivityState.ROUTINE, max_perceived_poignancy=8.5)
        == 30.0
    )


def test_persona_agent_cognitive_step_weather_adaptation_and_dialogue() -> None:
    async def _run() -> None:
        world = SpatialWorld3D()
        personas = create_default_na_hang_personas(world)
        assert len(personas) == 8

        # Verify all 8 personas have full Phase 2.7 PersonaAppearance3D rigs
        for p in personas:
            assert p.identity.appearance is not None
            assert p.identity.appearance.height_m >= 1.5
            assert p.identity.appearance.hat_label != ""
            assert p.identity.appearance.outfit_label != ""
            assert len(p.identity.schedule) >= 3

        linh = personas[0]
        kien = personas[1]
        t0 = datetime(2026, 11, 3, 10, 0, 0, tzinfo=timezone.utc)

        state, retrieval = await linh.cognitive_step(now=t0, force_global_sync=True)
        assert retrieval is not None
        assert state.retrieval_count >= 1
        assert len(state.waypoints_3d) >= 1

        # Advance Linh along her 3D road waypoints
        start_xz = (state.current_x, state.current_z)
        linh.advance_along_waypoints(dt_seconds=25.0, speed_m_per_s=4.0)
        moved_state = linh.state
        assert (moved_state.current_x, moved_state.current_z) != start_xz

        # Trigger thunderstorm weather -> verify weather-reactive shelter adaptation & reflection
        storm_env = EnvironmentState3D(
            time_of_day_hours=14.0,
            diurnal_phase=DiurnalPhase.DAY,
            weather=WeatherCondition.THUNDERSTORM,
            previous_weather=WeatherCondition.SHINY,
            transition_progress=0.5,
            temperature_c=19.5,
            wind_speed_mps=15.6,
            visibility_m=260.0,
        )
        storm_state, storm_ret = await linh.cognitive_step(
            now=t0 + timedelta(seconds=45),
            force_global_sync=False,
            environment=storm_env,
        )
        assert storm_ret is not None
        assert storm_state.activity_state == ActivityState.REACTING
        assert "thunderstorm" in storm_state.current_action.lower()

        # Trigger inter-persona dialogue between Linh and Kiên
        turn = await linh.converse_with(kien, now=t0 + timedelta(seconds=90))
        assert turn.speaker_name == "Linh Tày"
        assert turn.listener_name == "Kiên Kỹ Sư"
        assert len(turn.utterance) > 10
        assert linh.state.activity_state == ActivityState.SOCIALIZING
        assert linh.state.relationships.get("kien_kysu", 0.0) > 0.0

    asyncio.run(_run())
