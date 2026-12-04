"""
Unit & API integration tests for Phase 5 — Simulation Engine, Adaptive 5-Minute Sync,
Phase 2.8 Diurnal & Weather State Machine, 10 Ecological Wildlife Zones, and FastAPI
`/api/v2/simulation/*` endpoints (`backend/engine/`, `backend/api/`).
"""

from __future__ import annotations

import asyncio

from fastapi.testclient import TestClient

from backend.api.main import app
from backend.engine import AdaptiveRetrievalScheduler, SimulationEngine
from backend.persona import DiurnalPhase, WeatherCondition


def test_adaptive_scheduler_5min_refresh_and_weather_transitions() -> None:
    sched = AdaptiveRetrievalScheduler(map_refresh_interval_s=300.0, time_scale=1.0)
    assert sched.map_refresh_interval_s == 300.0
    assert sched.seconds_until_map_refresh() == 300.0
    assert sched.environment_state.weather == WeatherCondition.SHINY

    # Trigger weather transition to THUNDERSTORM over 4.0s
    env0 = sched.set_weather(WeatherCondition.THUNDERSTORM, transition_duration_s=4.0)
    assert env0.weather == WeatherCondition.THUNDERSTORM
    assert env0.previous_weather == WeatherCondition.SHINY
    assert env0.transition_progress == 0.0

    # Advance 2s real time -> transition_progress reaches 0.5
    _, sim_dt_a, _ = sched.advance_clock(2.0)
    assert sim_dt_a == 2.0
    assert sched.environment_state.transition_progress == 0.5

    # Advance 148s -> total 150s, transition_progress reaches 1.0, not yet due for 5-min global refresh
    _, sim_dt, global_due = sched.advance_clock(148.0)
    assert sim_dt == 148.0
    assert not global_due
    assert sched.seconds_until_map_refresh() == 150.0
    assert sched.environment_state.transition_progress == 1.0

    # Advance another 150s -> reaches 300s (5 minutes), triggers global map refresh!
    _, _, global_due_2 = sched.advance_clock(150.0)
    assert global_due_2
    assert sched.global_sync_count == 1
    assert sched.seconds_until_map_refresh() == 300.0


def test_simulation_engine_concurrent_ticks_3d_movement_and_ecology() -> None:
    async def _run() -> None:
        sim = SimulationEngine(map_refresh_interval_s=300.0, time_scale=1.0)
        frame1 = await sim.tick(real_dt_seconds=1.0, force_global_sync=True)
        assert frame1.frame_id == 1
        assert frame1.last_global_sync_triggered is True
        assert frame1.map_refresh_interval_s == 300.0
        assert len(frame1.personas) == 8
        assert len(frame1.schedules) == 8
        assert len(frame1.ecological_zones) == 10
        assert len(frame1.recent_retrievals) >= 8

        # Advance 30 seconds -> personas walk along their 3D road/driveway waypoints
        # and ecological fauna advance along their closed habitat routes
        initial_positions = {
            p.identity.persona_id: (p.current_x, p.current_z) for p in frame1.personas
        }
        initial_eco = {
            z.zone_id: (z.current_x, z.current_z) for z in frame1.ecological_zones
        }
        frame2 = await sim.tick(real_dt_seconds=30.0, force_global_sync=False)
        moved_count = sum(
            1
            for p in frame2.personas
            if (p.current_x, p.current_z) != initial_positions[p.identity.persona_id]
        )
        assert moved_count >= 5

        moved_eco = sum(
            1
            for z in frame2.ecological_zones
            if (z.current_x, z.current_z) != initial_eco[z.zone_id]
        )
        assert moved_eco == 10

        # Verify each persona has a valid activity-dependent retrieval cadence
        for sched_item in frame2.schedules:
            assert 15.0 <= sched_item.retrieval_cadence_s <= 900.0
            assert sched_item.retrievals_per_map_refresh > 0.0

    asyncio.run(_run())


def test_fastapi_v2_simulation_endpoints() -> None:
    client = TestClient(app)

    # 1. GET /api/v2/simulation/state
    resp = client.get("/api/v2/simulation/state?dt_seconds=2.0")
    assert resp.status_code == 200
    data = resp.json()
    assert data["map_refresh_interval_s"] == 300.0
    assert len(data["personas"]) == 8
    assert len(data["ecological_zones"]) == 10

    # 2. POST /api/v2/simulation/config (set time_scale to 30x)
    resp_cfg = client.post(
        "/api/v2/simulation/config",
        json={"map_refresh_interval_s": 300.0, "time_scale": 30.0},
    )
    assert resp_cfg.status_code == 200
    assert resp_cfg.json()["time_scale"] == 30.0

    # 3. POST /api/v2/simulation/weather (set Phase 2.8 weather to snowy + night)
    resp_wx = client.post(
        "/api/v2/simulation/weather",
        json={
            "weather": "snowy",
            "transition_duration_s": 3.5,
            "diurnal_phase": DiurnalPhase.NIGHT.value,
        },
    )
    assert resp_wx.status_code == 200
    wx_data = resp_wx.json()
    assert wx_data["environment"]["weather"] == "snowy"
    assert wx_data["environment"]["diurnal_phase"] == "night"

    # 4. POST /api/v2/simulation/sync-now (force 5-minute map sync pulse)
    resp_sync = client.post("/api/v2/simulation/sync-now")
    assert resp_sync.status_code == 200
    sync_data = resp_sync.json()
    assert sync_data["last_global_sync_triggered"] is True
    assert sync_data["global_sync_count"] >= 1

    # 5. GET /api/v2/simulation/personas/{persona_id}
    resp_persona = client.get("/api/v2/simulation/personas/linh_tay")
    assert resp_persona.status_code == 200
    p_data = resp_persona.json()
    assert p_data["state"]["identity"]["persona_id"] == "linh_tay"
    assert p_data["total_memory_nodes"] >= 3


def test_fastapi_v2_multi_simulation_and_websocket_unity_bridge() -> None:
    client = TestClient(app)

    # 1. Health check confirms Unity left-handed coordinate system + 21 landmarks
    health = client.get("/api/v2/health").json()
    assert health["status"] == "ok"
    assert health["coordinate_system"] == "unity_left_handed_y_up"
    assert health["landmarks"] == 21

    # 2. Multi-sim state & player-pose override (spawns/moves explorer in Unity XZ)
    sim_id = "na_hang_unity_test_sim"
    pose_resp = client.post(
        f"/api/v2/simulations/{sim_id}/player-pose",
        json={
            "persona_id": "unity_explorer",
            "x": -548.5,
            "z": -404.5,
            "facing_yaw": 1.25,
            "is_controlled": True,
            "display_name": "Unity Explorer",
        },
    )
    assert pose_resp.status_code == 200
    pose_frame = pose_resp.json()
    exp_list = [
        p
        for p in pose_frame["personas"]
        if p["identity"]["persona_id"] == "unity_explorer"
    ]
    assert len(exp_list) == 1
    assert exp_list[0]["is_player_controlled"] is True
    assert exp_list[0]["current_y"] >= 42.0
    assert 0 <= exp_list[0]["tile_x"] <= 139
    assert 0 <= exp_list[0]["tile_y"] <= 99

    # 3. WebSocket `/api/v2/simulations/{sim_id}/ws` stream + `player_override` command
    with client.websocket_connect(f"/api/v2/simulations/{sim_id}/ws") as ws:
        ws.send_json(
            {
                "type": "player_override",
                "persona_id": "kien_kysu",
                "x": -22.0,
                "z": 76.0,
                "facing_yaw": 0.5,
                "is_controlled": True,
            }
        )
        ws_frame = ws.receive_json()
        assert ws_frame["frame_id"] >= 1
        assert len(ws_frame["personas"]) >= 9


def test_multi_sim_world_isolation_and_nonblocking_llm() -> None:
    from backend.api.main import get_or_create_sim_engine
    from backend.persona.cognition.llm_client import StructuredLLMClient
    from pydantic import BaseModel
    import time

    eng_a = get_or_create_sim_engine("iso_sim_a")
    eng_b = get_or_create_sim_engine("iso_sim_b")
    assert eng_a.world is not eng_b.world
    assert eng_a.world.heights_m is eng_b.world.heights_m
    assert eng_a.world.ecological_zones[0] is not eng_b.world.ecological_zones[0]

    eng_a.world.advance_ecological_zones(dt_seconds=12.0)
    assert (
        eng_a.world.ecological_zones[0].current_x
        != eng_b.world.ecological_zones[0].current_x
    )

    class _DummyOut(BaseModel):
        ok: bool

    async def _run_concurrent() -> None:
        client = StructuredLLMClient(api_key="test-key", base_url="http://127.0.0.1:9")

        async def _slow_async(_payload: dict) -> str:
            await asyncio.sleep(0.06)
            return '{"ok": true}'

        client._post_completion_async = _slow_async  # type: ignore[method-assign]
        t0 = time.perf_counter()
        results = await asyncio.gather(
            *(
                client.complete_structured(
                    "sys", "usr", _DummyOut, lambda: _DummyOut(ok=False)
                )
                for _ in range(4)
            )
        )
        elapsed = time.perf_counter() - t0
        assert all(r.ok for r in results)
        # 4 sequential 60ms calls would take >= 0.24s; concurrent async awaits finish in ~0.06-0.12s
        assert elapsed < 0.20

    asyncio.run(_run_concurrent())


def test_fastapi_v2_fail_closed_auth_and_lru_eviction(monkeypatch) -> None:
    import time as _time
    from backend.api import main as v2_main

    monkeypatch.setenv("FASTAPI_REQUIRE_JWT", "1")
    monkeypatch.delenv("JWT_VERIFY_SECRET", raising=False)
    monkeypatch.delenv("DJANGO_SECRET_KEY", raising=False)
    client = TestClient(app)

    # Fail-closed 503 when JWT required and secret is absent
    assert client.get("/api/v2/simulation/state").status_code == 503

    # With secret configured, unauthenticated calls return 401 across singleton & multi-sim routes
    monkeypatch.setenv("JWT_VERIFY_SECRET", "unit-test-secret-key-at-least-32-bytes")
    assert client.get("/api/v2/simulation/state").status_code == 401
    assert client.get("/api/v2/simulations/sim-a/state").status_code == 401

    # Valid Bearer JWT passes
    import jwt as pyjwt

    tok = pyjwt.encode(
        {"user_id": 1, "exp": int(_time.time()) + 60},
        "unit-test-secret-key-at-least-32-bytes",
        algorithm="HS256",
    )
    assert (
        client.get(
            "/api/v2/simulation/state?dt_seconds=0",
            headers={"Authorization": f"Bearer {tok}"},
        ).status_code
        == 200
    )

    # Health endpoints always accessible
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200

    # LRU cap prevents unbounded _engines_by_sim_id growth
    monkeypatch.setenv("SIM_V2_MAX_ENGINES", "3")
    for idx in range(5):
        v2_main.get_or_create_sim_engine(f"lru_test_{idx}")
    assert len(v2_main._engines_by_sim_id) <= 3
