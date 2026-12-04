"""
FastAPI + Asyncio Unified 3D Simulation API (`backend/api/main.py`) for Free Guy 2.

Serves both:
  1. Singleton 3D routes (`/api/v2/simulation/*`)
  2. Multi-simulation 3D routes (`/api/v2/simulations/{sim_id}/*`) keyed by Django `sim_id`
     for seamless Unity 6 Web (`FreeGuyWebBridge.jslib`) and React SPA integration.
"""

from __future__ import annotations

import asyncio
import json
import os
from typing import Any, Dict, Optional

from fastapi import (
    FastAPI,
    Header,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
import jwt
from pydantic import BaseModel, Field

from ..engine import PersonaCognitiveDetail, SimulationEngine, WorldSyncFrame
from ..persona import DiurnalPhase, SpatialWorld3D, WeatherCondition

app = FastAPI(
    title="Free Guy 2 — Unified Unity 6 + FastAPI 3D Generative Agents Engine",
    version="2.2.0",
    description=(
        "Unified Asyncio + FastAPI 3D simulation engine in left-handed Unity coordinates "
        "(+X East, +Y Up, +Z North) on Hồ Thủy Điện Tuyên Quang (Na Hang), featuring "
        "21 canonical landmarks, 8 autonomous personas, 10 moving ecological fauna zones, "
        "diurnal/weather state machine, and multi-simulation WebSocket streaming."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

shared_world = SpatialWorld3D()
engine = SimulationEngine(
    map_refresh_interval_s=300.0,
    time_scale=1.0,
    world=shared_world.clone_for_simulation(),
)
_engines_by_sim_id: Dict[str, SimulationEngine] = {"default": engine}


class _SimStreamHub:
    """
    Runs a single 1 Hz async ticker per active SimulationEngine and fans out
    one serialized WorldSyncFrame JSON payload to all subscribed WebSocket tabs.
    Prevents N connected tabs from running the simulation N times too fast!
    """

    def __init__(self, sim_engine: SimulationEngine) -> None:
        self.sim_engine = sim_engine
        self.subscribers: set[asyncio.Queue[Dict[str, Any]]] = set()
        self.ticker_task: Optional[asyncio.Task[None]] = None

    @staticmethod
    def push_latest(
        q: asyncio.Queue[Dict[str, Any]],
        payload: Dict[str, Any],
    ) -> None:
        if q.full():
            try:
                q.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            pass

    def broadcast(self, payload: Dict[str, Any]) -> None:
        for q in tuple(self.subscribers):
            self.push_latest(q, payload)

    async def _run_ticker(self) -> None:
        try:
            while self.subscribers:
                frame = await self.sim_engine.tick(
                    real_dt_seconds=1.0, force_global_sync=False
                )
                self.broadcast(frame.model_dump(mode="json"))
                await asyncio.sleep(1.0)
        except asyncio.CancelledError:
            pass

    def subscribe(self) -> asyncio.Queue[Dict[str, Any]]:
        q: asyncio.Queue[Dict[str, Any]] = asyncio.Queue(maxsize=2)
        self.subscribers.add(q)
        if self.ticker_task is None or self.ticker_task.done():
            self.ticker_task = asyncio.create_task(self._run_ticker())
        return q

    async def unsubscribe(self, q: asyncio.Queue[Dict[str, Any]]) -> None:
        self.subscribers.discard(q)
        if not self.subscribers and self.ticker_task is not None:
            task = self.ticker_task
            self.ticker_task = None
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


_hubs_by_engine_id: Dict[int, _SimStreamHub] = {}


def _get_sim_hub(sim_engine: SimulationEngine) -> _SimStreamHub:
    key = id(sim_engine)
    hub = _hubs_by_engine_id.get(key)
    if hub is None or hub.sim_engine is not sim_engine:
        hub = _SimStreamHub(sim_engine)
        _hubs_by_engine_id[key] = hub
    return hub


def get_or_create_sim_engine(sim_id: str) -> SimulationEngine:
    key = (sim_id or "default").strip() or "default"
    inst = _engines_by_sim_id.get(key)
    if inst is None:
        inst = SimulationEngine(
            map_refresh_interval_s=300.0,
            time_scale=1.0,
            world=shared_world.clone_for_simulation(),
        )
        _engines_by_sim_id[key] = inst
    return inst


def _verify_optional_jwt(raw_token: Optional[str]) -> Optional[Dict[str, Any]]:
    """
    Validates Django SimpleJWT tokens using `DJANGO_SECRET_KEY` when provided or
    when `FASTAPI_REQUIRE_JWT=1` is enabled in production.
    """
    require_jwt = os.environ.get("FASTAPI_REQUIRE_JWT", "0") == "1"
    secret = os.environ.get("DJANGO_SECRET_KEY", "")
    if not raw_token:
        if require_jwt:
            raise HTTPException(status_code=401, detail="Missing Bearer JWT token.")
        return None
    token = raw_token.removeprefix("Bearer ").strip()
    if not secret:
        return None
    try:
        return dict(jwt.decode(token, secret, algorithms=["HS256"]))
    except jwt.PyJWTError as exc:
        if require_jwt:
            raise HTTPException(status_code=401, detail=f"Invalid JWT token: {exc}") from exc
        return None


class StepRequest(BaseModel):
    dt_seconds: float = Field(default=5.0, ge=0.1, le=600.0)
    force_global_sync: bool = False


class ConfigUpdateRequest(BaseModel):
    map_refresh_interval_s: Optional[float] = Field(default=None, ge=5.0, le=3600.0)
    time_scale: Optional[float] = Field(default=None, ge=0.1, le=300.0)


class WeatherUpdateRequest(BaseModel):
    weather: Optional[WeatherCondition] = None
    transition_duration_s: float = Field(default=3.8, ge=0.2, le=60.0)
    time_of_day_hours: Optional[float] = Field(default=None, ge=0.0, le=24.0)
    diurnal_phase: Optional[DiurnalPhase] = None


class PlayerPoseUpdateRequest(BaseModel):
    persona_id: str
    x: float
    z: float
    facing_yaw: Optional[float] = None
    is_controlled: bool = True
    display_name: Optional[str] = None


@app.get("/api/v2/health")
async def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "version": "2.2.0",
        "coordinate_system": shared_world.manifest.meta.coordinate_system,
        "region": shared_world.manifest.meta.slug,
        "landmarks": len(shared_world.landmarks),
        "ecological_zones": len(shared_world.ecological_zones),
        "active_simulations": len(_engines_by_sim_id),
    }


# ============================================================================
# Singleton `/api/v2/simulation/*` Endpoints (Backwards Compatible)
# ============================================================================


@app.get("/api/v2/simulation/state", response_model=WorldSyncFrame)
async def get_simulation_state(
    dt_seconds: float = Query(default=1.0, ge=0.0, le=120.0),
) -> WorldSyncFrame:
    await engine.ensure_initialized()
    if dt_seconds > 0.0:
        return await engine.tick(real_dt_seconds=dt_seconds, force_global_sync=False)
    return engine.build_sync_frame(last_global_sync_triggered=False)


@app.post("/api/v2/simulation/step", response_model=WorldSyncFrame)
async def step_simulation(req: StepRequest) -> WorldSyncFrame:
    await engine.ensure_initialized()
    return await engine.tick(
        real_dt_seconds=req.dt_seconds,
        force_global_sync=req.force_global_sync,
    )


@app.post("/api/v2/simulation/sync-now", response_model=WorldSyncFrame)
async def force_global_map_sync() -> WorldSyncFrame:
    await engine.ensure_initialized()
    return await engine.tick(real_dt_seconds=1.0, force_global_sync=True)


@app.post("/api/v2/simulation/config", response_model=WorldSyncFrame)
async def update_simulation_config(req: ConfigUpdateRequest) -> WorldSyncFrame:
    await engine.ensure_initialized()
    return engine.update_config(
        map_refresh_interval_s=req.map_refresh_interval_s,
        time_scale=req.time_scale,
    )


@app.post("/api/v2/simulation/weather", response_model=WorldSyncFrame)
async def update_simulation_weather(req: WeatherUpdateRequest) -> WorldSyncFrame:
    await engine.ensure_initialized()
    return engine.update_environment(
        weather=req.weather,
        transition_duration_s=req.transition_duration_s,
        time_of_day_hours=req.time_of_day_hours,
        diurnal_phase=req.diurnal_phase,
    )


@app.get(
    "/api/v2/simulation/personas/{persona_id}",
    response_model=PersonaCognitiveDetail,
)
async def get_persona_cognitive_detail(persona_id: str) -> PersonaCognitiveDetail:
    await engine.ensure_initialized()
    detail = engine.get_persona_detail(persona_id)
    if detail is None:
        raise HTTPException(
            status_code=404,
            detail=f"Persona '{persona_id}' not found in Na Hang 3D simulation.",
        )
    return detail


@app.websocket("/api/v2/simulation/ws")
async def simulation_websocket(ws: WebSocket) -> None:
    await _serve_sim_websocket(ws, engine)


# ============================================================================
# Multi-Simulation `/api/v2/simulations/{sim_id}/*` Endpoints (Unity 6 + React)
# ============================================================================


@app.get("/api/v2/simulations/{sim_id}/state", response_model=WorldSyncFrame)
async def get_multi_simulation_state(
    sim_id: str,
    dt_seconds: float = Query(default=0.0, ge=0.0, le=120.0),
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_optional_jwt(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    if dt_seconds > 0.0:
        return await sim_engine.tick(real_dt_seconds=dt_seconds, force_global_sync=False)
    return sim_engine.build_sync_frame(last_global_sync_triggered=False)


@app.post("/api/v2/simulations/{sim_id}/step", response_model=WorldSyncFrame)
async def step_multi_simulation(
    sim_id: str,
    req: StepRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_optional_jwt(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    return await sim_engine.tick(
        real_dt_seconds=req.dt_seconds,
        force_global_sync=req.force_global_sync,
    )


@app.post("/api/v2/simulations/{sim_id}/weather", response_model=WorldSyncFrame)
async def update_multi_simulation_weather(
    sim_id: str,
    req: WeatherUpdateRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_optional_jwt(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    return sim_engine.update_environment(
        weather=req.weather,
        transition_duration_s=req.transition_duration_s,
        time_of_day_hours=req.time_of_day_hours,
        diurnal_phase=req.diurnal_phase,
    )


@app.post("/api/v2/simulations/{sim_id}/player-pose", response_model=WorldSyncFrame)
async def update_multi_simulation_player_pose(
    sim_id: str,
    req: PlayerPoseUpdateRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_optional_jwt(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    return sim_engine.apply_player_pose(
        persona_id=req.persona_id,
        x=req.x,
        z=req.z,
        facing_yaw=req.facing_yaw,
        is_controlled=req.is_controlled,
        display_name=req.display_name,
    )


@app.get(
    "/api/v2/simulations/{sim_id}/personas/{persona_id}",
    response_model=PersonaCognitiveDetail,
)
async def get_multi_persona_cognitive_detail(
    sim_id: str,
    persona_id: str,
    authorization: Optional[str] = Header(default=None),
) -> PersonaCognitiveDetail:
    _verify_optional_jwt(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    detail = sim_engine.get_persona_detail(persona_id)
    if detail is None:
        raise HTTPException(
            status_code=404,
            detail=f"Persona '{persona_id}' not found in simulation '{sim_id}'.",
        )
    return detail


@app.websocket("/api/v2/simulations/{sim_id}/ws")
async def multi_simulation_websocket(
    ws: WebSocket,
    sim_id: str,
    token: Optional[str] = Query(default=None),
) -> None:
    try:
        _verify_optional_jwt(token)
    except HTTPException:
        await ws.close(code=4401)
        return
    sim_engine = get_or_create_sim_engine(sim_id)
    await _serve_sim_websocket(ws, sim_engine)


async def _serve_sim_websocket(ws: WebSocket, sim_engine: SimulationEngine) -> None:
    await ws.accept()
    await sim_engine.ensure_initialized()
    hub = _get_sim_hub(sim_engine)
    queue = hub.subscribe()

    async def _recv_client_commands() -> None:
        try:
            while True:
                raw = await ws.receive_text()
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                mtype = msg.get("type")
                if mtype == "player_override":
                    frame = sim_engine.apply_player_pose(
                        persona_id=str(msg.get("persona_id", "explorer")),
                        x=float(msg.get("x", 0.0)),
                        z=float(msg.get("z", 0.0)),
                        facing_yaw=(
                            float(msg["facing_yaw"])
                            if msg.get("facing_yaw") is not None
                            else None
                        ),
                        is_controlled=bool(msg.get("is_controlled", True)),
                        display_name=msg.get("display_name"),
                    )
                    _SimStreamHub.push_latest(queue, frame.model_dump(mode="json"))
                elif mtype == "weather_update":
                    w_val = msg.get("weather")
                    d_val = msg.get("diurnal_phase")
                    frame = sim_engine.update_environment(
                        weather=WeatherCondition(w_val) if w_val else None,
                        diurnal_phase=DiurnalPhase(d_val) if d_val else None,
                        time_of_day_hours=(
                            float(msg["time_of_day_hours"])
                            if msg.get("time_of_day_hours") is not None
                            else None
                        ),
                    )
                    _SimStreamHub.push_latest(queue, frame.model_dump(mode="json"))
        except WebSocketDisconnect:
            return

    recv_task = asyncio.create_task(_recv_client_commands())
    try:
        while not recv_task.done():
            get_task = asyncio.create_task(queue.get())
            done, _ = await asyncio.wait(
                {get_task, recv_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            if get_task in done:
                await ws.send_json(get_task.result())
            else:
                get_task.cancel()
                await asyncio.gather(get_task, return_exceptions=True)
                break
    except WebSocketDisconnect:
        pass
    finally:
        recv_task.cancel()
        await asyncio.gather(recv_task, return_exceptions=True)
        await hub.unsubscribe(queue)
