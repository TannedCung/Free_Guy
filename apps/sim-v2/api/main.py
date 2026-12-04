"""
FastAPI + Asyncio Unified 3D Simulation API (`apps/sim-v2/api/main.py`) for Free Guy 2.

Serves both:
  1. Singleton 3D routes (`/api/v2/simulation/*`)
  2. Multi-simulation 3D routes (`/api/v2/simulations/{sim_id}/*`) keyed by Django `sim_id`
     for seamless Unity 6 Web (`FreeGuyWebBridge.jslib`) and React SPA integration.
"""

from __future__ import annotations

import asyncio
import base64
from collections import OrderedDict
import hashlib
import hmac
import json
import logging
import os
import time
from typing import Any, Dict, List, Optional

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

logger = logging.getLogger(__name__)

_DEFAULT_DEV_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def _get_cors_origins() -> List[str]:
    raw = os.environ.get("CORS_ALLOWED_ORIGINS", "").strip()
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]
    if os.environ.get("ENV", "development").lower() == "production":
        return []
    return list(_DEFAULT_DEV_ORIGINS)


def _is_jwt_required() -> bool:
    default = (
        "1" if os.environ.get("ENV", "development").lower() == "production" else "0"
    )
    return os.environ.get("FASTAPI_REQUIRE_JWT", default) == "1"


def _get_jwt_secret() -> str:
    return os.environ.get("JWT_VERIFY_SECRET") or os.environ.get(
        "DJANGO_SECRET_KEY", ""
    )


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
    allow_origins=_get_cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

shared_world = SpatialWorld3D()
engine = SimulationEngine(
    map_refresh_interval_s=300.0,
    time_scale=1.0,
    world=shared_world.clone_for_simulation(),
)
_engines_by_sim_id: "OrderedDict[str, SimulationEngine]" = OrderedDict(
    {"default": engine}
)
_engine_last_access: Dict[str, float] = {"default": time.monotonic()}


class _SimStreamHub:
    """Runs one 1 Hz async ticker per active SimulationEngine and fans out frames."""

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


def _max_active_engines() -> int:
    return max(2, int(os.environ.get("SIM_V2_MAX_ENGINES", "20")))


def _engine_ttl_seconds() -> float:
    return max(60.0, float(os.environ.get("SIM_V2_ENGINE_TTL_SECONDS", "1800")))


def _evict_idle_engines() -> None:
    now = time.monotonic()
    ttl = _engine_ttl_seconds()
    max_engines = _max_active_engines()

    for key in list(_engines_by_sim_id.keys()):
        if key == "default":
            continue
        eng = _engines_by_sim_id[key]
        hub = _hubs_by_engine_id.get(id(eng))
        if hub and hub.subscribers:
            continue
        if now - _engine_last_access.get(key, now) > ttl:
            _engines_by_sim_id.pop(key, None)
            _engine_last_access.pop(key, None)
            _hubs_by_engine_id.pop(id(eng), None)

    while len(_engines_by_sim_id) >= max_engines:
        evicted = False
        for key in list(_engines_by_sim_id.keys()):
            if key == "default":
                continue
            eng = _engines_by_sim_id[key]
            hub = _hubs_by_engine_id.get(id(eng))
            if hub and hub.subscribers:
                continue
            _engines_by_sim_id.pop(key, None)
            _engine_last_access.pop(key, None)
            _hubs_by_engine_id.pop(id(eng), None)
            evicted = True
            break
        if not evicted:
            break


def _try_save_engine_snapshot(sim_id: str, sim_engine: SimulationEngine) -> None:
    """Persist lightweight environment snapshot to Redis when REDIS_URL is set."""
    redis_url = os.environ.get("REDIS_URL")
    if not redis_url:
        return
    try:
        import redis  # noqa: PLC0415

        frame = sim_engine.build_sync_frame(last_global_sync_triggered=False)
        snapshot = {
            "weather": frame.environment.weather.value,
            "diurnal_phase": frame.environment.diurnal_phase.value,
            "time_of_day_hours": frame.environment.time_of_day_hours,
        }
        client = redis.Redis.from_url(
            redis_url, socket_connect_timeout=1, socket_timeout=1
        )
        client.setex(f"sim_v2:snapshot:{sim_id}", 3600, json.dumps(snapshot))
    except Exception:
        logger.debug("Redis snapshot save skipped for sim=%s", sim_id)


def _try_restore_engine_snapshot(sim_id: str, sim_engine: SimulationEngine) -> None:
    redis_url = os.environ.get("REDIS_URL")
    if not redis_url:
        return
    try:
        import redis  # noqa: PLC0415

        client = redis.Redis.from_url(
            redis_url, socket_connect_timeout=1, socket_timeout=1
        )
        raw = client.get(f"sim_v2:snapshot:{sim_id}")
        if not raw:
            return
        data = json.loads(raw)
        sim_engine.update_environment(
            weather=WeatherCondition(data["weather"]) if data.get("weather") else None,
            diurnal_phase=DiurnalPhase(data["diurnal_phase"])
            if data.get("diurnal_phase")
            else None,
            time_of_day_hours=data.get("time_of_day_hours"),
        )
    except Exception:
        logger.debug("Redis snapshot restore skipped for sim=%s", sim_id)


def get_or_create_sim_engine(sim_id: str) -> SimulationEngine:
    key = (sim_id or "default").strip() or "default"
    inst = _engines_by_sim_id.get(key)
    if inst is not None:
        _engines_by_sim_id.move_to_end(key)
        _engine_last_access[key] = time.monotonic()
        return inst

    _evict_idle_engines()
    inst = SimulationEngine(
        map_refresh_interval_s=300.0,
        time_scale=1.0,
        world=shared_world.clone_for_simulation(),
    )
    _try_restore_engine_snapshot(key, inst)
    _engines_by_sim_id[key] = inst
    _engine_last_access[key] = time.monotonic()
    return inst


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _verify_hmac_ws_ticket(
    ticket: str, *, expected_sim_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    secret = _get_jwt_secret()
    if not secret or not ticket or "." not in ticket:
        return None
    try:
        payload_b64, sig_b64 = ticket.split(".", 1)
        expected_sig = hmac.new(
            secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(expected_sig, _b64url_decode(sig_b64)):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict):
        return None
    if expected_sim_id is not None and payload.get("sim") != expected_sim_id:
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    return payload


def _verify_auth(raw_token: Optional[str]) -> Optional[Dict[str, Any]]:
    """
    Fail-closed JWT validator when FASTAPI_REQUIRE_JWT=1 (default in ENV=production).
    Never silently skips verification when JWT is required and secret is missing.
    """
    require_jwt = _is_jwt_required()
    secret = _get_jwt_secret()
    if require_jwt and not secret:
        raise HTTPException(
            status_code=503, detail="JWT verification secret is not configured."
        )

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
            raise HTTPException(
                status_code=401, detail=f"Invalid JWT token: {exc}"
            ) from exc
        return None


def _is_ws_origin_allowed(ws: WebSocket) -> bool:
    origin = ws.headers.get("origin")
    if not origin:
        return os.environ.get("ENV", "development").lower() != "production"
    allowed = _get_cors_origins()
    if not allowed:
        return os.environ.get("ENV", "development").lower() != "production"
    return origin in allowed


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


@app.get("/health/live")
async def health_live() -> Dict[str, Any]:
    return {"status": "ok"}


@app.get("/health/ready")
async def health_ready() -> Dict[str, Any]:
    redis_status = "disabled"
    redis_url = os.environ.get("REDIS_URL")
    if redis_url:
        try:
            import redis  # noqa: PLC0415

            client = redis.Redis.from_url(
                redis_url, socket_connect_timeout=2, socket_timeout=2
            )
            client.ping()
            redis_status = "ok"
        except Exception as exc:
            raise HTTPException(
                status_code=503, detail=f"Redis unavailable: {exc}"
            ) from exc
    return {
        "status": "ok",
        "region": shared_world.manifest.meta.slug,
        "redis": redis_status,
        "active_simulations": len(_engines_by_sim_id),
    }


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
# Singleton `/api/v2/simulation/*` Endpoints (Protected by JWT in prod)
# ============================================================================


@app.get("/api/v2/simulation/state", response_model=WorldSyncFrame)
async def get_simulation_state(
    dt_seconds: float = Query(default=1.0, ge=0.0, le=120.0),
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
    await engine.ensure_initialized()
    if dt_seconds > 0.0:
        return await engine.tick(real_dt_seconds=dt_seconds, force_global_sync=False)
    return engine.build_sync_frame(last_global_sync_triggered=False)


@app.post("/api/v2/simulation/step", response_model=WorldSyncFrame)
async def step_simulation(
    req: StepRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
    await engine.ensure_initialized()
    return await engine.tick(
        real_dt_seconds=req.dt_seconds,
        force_global_sync=req.force_global_sync,
    )


@app.post("/api/v2/simulation/sync-now", response_model=WorldSyncFrame)
async def force_global_map_sync(
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
    await engine.ensure_initialized()
    return await engine.tick(real_dt_seconds=1.0, force_global_sync=True)


@app.post("/api/v2/simulation/config", response_model=WorldSyncFrame)
async def update_simulation_config(
    req: ConfigUpdateRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
    await engine.ensure_initialized()
    return engine.update_config(
        map_refresh_interval_s=req.map_refresh_interval_s,
        time_scale=req.time_scale,
    )


@app.post("/api/v2/simulation/weather", response_model=WorldSyncFrame)
async def update_simulation_weather(
    req: WeatherUpdateRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
    await engine.ensure_initialized()
    frame = engine.update_environment(
        weather=req.weather,
        transition_duration_s=req.transition_duration_s,
        time_of_day_hours=req.time_of_day_hours,
        diurnal_phase=req.diurnal_phase,
    )
    _try_save_engine_snapshot("default", engine)
    return frame


@app.get(
    "/api/v2/simulation/personas/{persona_id}",
    response_model=PersonaCognitiveDetail,
)
async def get_persona_cognitive_detail(
    persona_id: str,
    authorization: Optional[str] = Header(default=None),
) -> PersonaCognitiveDetail:
    _verify_auth(authorization)
    await engine.ensure_initialized()
    detail = engine.get_persona_detail(persona_id)
    if detail is None:
        raise HTTPException(
            status_code=404,
            detail=f"Persona '{persona_id}' not found in Na Hang 3D simulation.",
        )
    return detail


@app.websocket("/api/v2/simulation/ws")
async def simulation_websocket(
    ws: WebSocket,
    ticket: Optional[str] = Query(default=None),
) -> None:
    if not _is_ws_origin_allowed(ws):
        await ws.close(code=4403)
        return
    if _is_jwt_required():
        if (
            not ticket
            or _verify_hmac_ws_ticket(ticket, expected_sim_id="default") is None
        ):
            try:
                _verify_auth(ws.headers.get("authorization"))
            except HTTPException:
                await ws.close(code=4401)
                return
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
    _verify_auth(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    if dt_seconds > 0.0:
        return await sim_engine.tick(
            real_dt_seconds=dt_seconds, force_global_sync=False
        )
    return sim_engine.build_sync_frame(last_global_sync_triggered=False)


@app.post("/api/v2/simulations/{sim_id}/step", response_model=WorldSyncFrame)
async def step_multi_simulation(
    sim_id: str,
    req: StepRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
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
    _verify_auth(authorization)
    sim_engine = get_or_create_sim_engine(sim_id)
    await sim_engine.ensure_initialized()
    frame = sim_engine.update_environment(
        weather=req.weather,
        transition_duration_s=req.transition_duration_s,
        time_of_day_hours=req.time_of_day_hours,
        diurnal_phase=req.diurnal_phase,
    )
    _try_save_engine_snapshot(sim_id, sim_engine)
    return frame


@app.post("/api/v2/simulations/{sim_id}/player-pose", response_model=WorldSyncFrame)
async def update_multi_simulation_player_pose(
    sim_id: str,
    req: PlayerPoseUpdateRequest,
    authorization: Optional[str] = Header(default=None),
) -> WorldSyncFrame:
    _verify_auth(authorization)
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
    _verify_auth(authorization)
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
    ticket: Optional[str] = Query(default=None),
) -> None:
    if not _is_ws_origin_allowed(ws):
        await ws.close(code=4403)
        return

    if _is_jwt_required():
        valid_ticket = bool(
            ticket and _verify_hmac_ws_ticket(ticket, expected_sim_id=sim_id)
        )
        if not valid_ticket:
            try:
                _verify_auth(ws.headers.get("authorization"))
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
