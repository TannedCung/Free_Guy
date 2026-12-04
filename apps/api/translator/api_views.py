"""
Django REST Framework API views for simulation and demo endpoints.

Endpoints:
  GET   /api/v1/simulations/                        - list all simulations
  POST  /api/v1/simulations/                        - create or fork a simulation
  GET   /api/v1/simulations/:id/                    - get simulation details
  PATCH /api/v1/simulations/:id/                    - update simulation settings (admin)
  GET   /api/v1/simulations/:id/state/              - get current world state
  GET   /api/v1/simulations/:id/agents/             - list agents with current state
  GET   /api/v1/simulations/:id/agents/:agent_id/   - get detailed agent state
  GET   /api/v1/demos/                              - list available demos
  GET   /api/v1/demos/:id/step/:step/               - get demo data for a step
"""

import asyncio
import json
import logging
import string

import qdrant_utils
from asgiref.sync import sync_to_async
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse, StreamingHttpResponse
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from translator.models import (
    ConceptNode,
    Demo,
    DemoMovement,
    EnvironmentState,
    KeywordStrength,
    Map,
    MovementRecord,
    Persona,
    PersonaScratch,
    Simulation,
    SimulationMembership,
    SimulationStepCache,
    SpatialMemory,
)

# ---------------------------------------------------------------------------
# DB-based helpers
# ---------------------------------------------------------------------------


logger = logging.getLogger(__name__)


class SimStepScopedThrottle(ScopedRateThrottle):
    scope = "sim_step"


def _can_view_simulation(user: object, sim: Simulation) -> bool:
    if sim.visibility == Simulation.Visibility.PUBLIC:
        return True
    if not getattr(user, "is_authenticated", False):
        return False
    if sim.owner_id == getattr(user, "pk", None):
        return True
    return SimulationMembership.objects.filter(
        simulation=sim,
        user=user,
        status=SimulationMembership.MemberStatus.ACTIVE,
    ).exists()


def _can_admin_simulation(user: object, sim: Simulation) -> bool:
    if not getattr(user, "is_authenticated", False):
        return False
    if sim.owner_id == getattr(user, "pk", None):
        return True
    return SimulationMembership.objects.filter(
        simulation=sim,
        user=user,
        role=SimulationMembership.Role.ADMIN,
        status=SimulationMembership.MemberStatus.ACTIVE,
    ).exists()


def _normalize_location(pos: dict | None) -> dict | None:
    """Normalize agent position to {x, y, maze} expected by the frontend.

    EnvironmentState written by run_execute stores {movement: [x, y]}.
    EnvironmentState written by the frontend submitEnvironmentState posts {x, y}.
    This function handles both formats.
    """
    if not pos:
        return None
    if "movement" in pos:
        mv = pos["movement"]
        return {"x": mv[0], "y": mv[1], "maze": ""}
    if "x" in pos and "y" in pos:
        return {"x": pos["x"], "y": pos["y"], "maze": pos.get("maze", "")}
    return None


def _sim_summary_from_orm(sim: Simulation) -> dict:
    """Return summary dict from a Simulation ORM object."""
    persona_names = list(sim.personas.values_list("name", flat=True))
    return {
        "id": sim.name,
        "name": sim.name,
        "fork_sim_code": sim.fork_sim_code,
        "start_date": sim.start_date.isoformat() if sim.start_date else None,
        "curr_time": sim.curr_time.isoformat() if sim.curr_time else None,
        "sec_per_step": sim.sec_per_step,
        "maze_name": sim.maze_name,
        "persona_names": persona_names,
        "step": sim.step,
        "map_id": sim.map_id_id,
        "visibility": sim.visibility,
        "owner": sim.owner_id,
        "status": sim.status,
    }


def _fork_simulation(src_name: str, new_name: str) -> Simulation:
    """Deep-copy a simulation including all personas, memory, and Qdrant embeddings."""
    src_sim = Simulation.objects.get(name=src_name)
    with transaction.atomic():
        new_sim = Simulation.objects.create(
            name=new_name,
            description=src_sim.description,
            status=Simulation.Status.PENDING,
            fork_sim_code=src_name,
            start_date=src_sim.start_date,
            curr_time=src_sim.curr_time,
            sec_per_step=src_sim.sec_per_step,
            maze_name=src_sim.maze_name,
            step=src_sim.step,
            config=src_sim.config,
        )
        for persona in src_sim.personas.all():
            old_pk = persona.pk
            new_persona = Persona.objects.create(
                simulation=new_sim,
                name=persona.name,
                first_name=persona.first_name,
                last_name=persona.last_name,
                age=persona.age,
                innate=persona.innate,
                learned=persona.learned,
                currently=persona.currently,
                lifestyle=persona.lifestyle,
                living_area=persona.living_area,
                daily_plan_req=persona.daily_plan_req,
                status=persona.status,
            )
            # Copy PersonaScratch
            try:
                s = PersonaScratch.objects.get(persona=persona)
                PersonaScratch.objects.create(
                    persona=new_persona,
                    vision_r=s.vision_r,
                    att_bandwidth=s.att_bandwidth,
                    retention=s.retention,
                    curr_time=s.curr_time,
                    curr_tile=s.curr_tile,
                    concept_forget=s.concept_forget,
                    daily_reflection_time=s.daily_reflection_time,
                    daily_reflection_size=s.daily_reflection_size,
                    overlap_reflect_th=s.overlap_reflect_th,
                    kw_strg_event_reflect_th=s.kw_strg_event_reflect_th,
                    kw_strg_thought_reflect_th=s.kw_strg_thought_reflect_th,
                    recency_w=s.recency_w,
                    relevance_w=s.relevance_w,
                    importance_w=s.importance_w,
                    recency_decay=s.recency_decay,
                    importance_trigger_max=s.importance_trigger_max,
                    importance_trigger_curr=s.importance_trigger_curr,
                    importance_ele_n=s.importance_ele_n,
                    thought_count=s.thought_count,
                    daily_req=s.daily_req,
                    f_daily_schedule=s.f_daily_schedule,
                    f_daily_schedule_hourly_org=s.f_daily_schedule_hourly_org,
                    act_address=s.act_address,
                    act_start_time=s.act_start_time,
                    act_duration=s.act_duration,
                    act_description=s.act_description,
                    act_pronunciatio=s.act_pronunciatio,
                    act_event=s.act_event,
                    act_obj_description=s.act_obj_description,
                    act_obj_pronunciatio=s.act_obj_pronunciatio,
                    act_obj_event=s.act_obj_event,
                    chatting_with=s.chatting_with,
                    chat=s.chat,
                    chatting_with_buffer=s.chatting_with_buffer,
                    chatting_end_time=s.chatting_end_time,
                    act_path_set=s.act_path_set,
                    planned_path=s.planned_path,
                )
            except PersonaScratch.DoesNotExist:
                pass
            # Copy SpatialMemory
            try:
                sm = SpatialMemory.objects.get(persona=persona)
                SpatialMemory.objects.create(persona=new_persona, tree=sm.tree)
            except SpatialMemory.DoesNotExist:
                pass
            # Bulk copy ConceptNodes
            src_nodes = list(ConceptNode.objects.filter(persona=persona))
            if src_nodes:
                ConceptNode.objects.bulk_create(
                    [
                        ConceptNode(
                            persona=new_persona,
                            node_id=n.node_id,
                            node_count=n.node_count,
                            type_count=n.type_count,
                            node_type=n.node_type,
                            depth=n.depth,
                            created=n.created,
                            expiration=n.expiration,
                            last_accessed=n.last_accessed,
                            subject=n.subject,
                            predicate=n.predicate,
                            object=n.object,
                            description=n.description,
                            embedding_key=n.embedding_key,
                            poignancy=n.poignancy,
                            keywords=n.keywords,
                            filling=n.filling,
                        )
                        for n in src_nodes
                    ]
                )
            # Bulk copy KeywordStrengths
            src_kws = list(KeywordStrength.objects.filter(persona=persona))
            if src_kws:
                KeywordStrength.objects.bulk_create(
                    [
                        KeywordStrength(
                            persona=new_persona,
                            keyword=kw.keyword,
                            strength_type=kw.strength_type,
                            strength=kw.strength,
                        )
                        for kw in src_kws
                    ]
                )
            # Copy Qdrant embeddings
            qdrant_utils.copy_persona_embeddings(old_pk, new_persona.pk, new_sim.pk)
    return new_sim


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def simulations_list(request: Request) -> Response:
    """
    GET  - list simulations accessible to the requesting user (owned, active member, or public).
    POST - create a new simulation or fork from an accessible existing one.
    """
    if request.method == "GET":
        accessible = (
            Simulation.objects.filter(
                Q(owner=request.user)
                | Q(visibility=Simulation.Visibility.PUBLIC)
                | Q(
                    memberships__user=request.user,
                    memberships__status=SimulationMembership.MemberStatus.ACTIVE,
                )
            )
            .distinct()
            .order_by("-created_at")
        )
        sims = [_sim_summary_from_orm(s) for s in accessible]
        return Response({"simulations": sims})

    # POST — create or fork
    sim_name: str = str(request.data.get("name", "")).strip()
    fork_from: str = str(request.data.get("fork_from", "")).strip()
    map_id_val: str = str(request.data.get("map_id", "the_ville")).strip() or "the_ville"
    visibility_val: str = str(request.data.get("visibility", Simulation.Visibility.PRIVATE))
    valid_visibilities = {c[0] for c in Simulation.Visibility.choices}
    if visibility_val not in valid_visibilities:
        return Response(
            {"visibility": [f"Must be one of: {', '.join(sorted(valid_visibilities))}."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not sim_name:
        return Response(
            {"error": "name is required"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # Sanitise: allow alphanumerics, hyphens, underscores
    allowed = set(string.ascii_letters + string.digits + "-_")
    if not all(c in allowed for c in sim_name):
        return Response(
            {"error": "name may only contain letters, digits, hyphens, and underscores"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if Simulation.objects.filter(name=sim_name).exists():
        return Response(
            {"error": f"simulation '{sim_name}' already exists"},
            status=status.HTTP_409_CONFLICT,
        )

    # Validate map_id
    try:
        map_obj = Map.objects.get(pk=map_id_val)
    except Map.DoesNotExist:
        return Response(
            {"error": f"map '{map_id_val}' not found"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if fork_from:
        try:
            source_sim = Simulation.objects.get(name=fork_from)
        except Simulation.DoesNotExist:
            return Response(
                {"error": f"fork_from simulation '{fork_from}' not found"},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not _can_view_simulation(request.user, source_sim):
            return Response(
                {"detail": "You do not have permission to fork this simulation."},
                status=status.HTTP_403_FORBIDDEN,
            )
        new_sim = _fork_simulation(fork_from, sim_name)
        new_sim.owner = request.user  # type: ignore[assignment]
        new_sim.map_id = map_obj  # type: ignore[assignment]
        new_sim.visibility = visibility_val
        new_sim.save(update_fields=["owner", "map_id", "visibility"])
    else:
        new_sim = Simulation.objects.create(
            name=sim_name,
            fork_sim_code=None,
            sec_per_step=10,
            maze_name=map_obj.maze_name,
            owner=request.user,
            map_id=map_obj,
            visibility=visibility_val,
        )

    # Create admin membership for the creating user
    SimulationMembership.objects.get_or_create(
        simulation=new_sim,
        user=request.user,
        defaults={"role": SimulationMembership.Role.ADMIN, "status": SimulationMembership.MemberStatus.ACTIVE},
    )

    return Response(
        _sim_summary_from_orm(new_sim),
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def simulation_detail(request: Request, sim_id: str) -> Response:
    """
    GET  /api/v1/simulations/:id/ — simulation metadata (owner/member/public).
    PATCH /api/v1/simulations/:id/ — update simulation settings (admin only).
    """
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response(
            {"error": f"simulation '{sim_id}' not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    if request.method == "PATCH":
        if not _can_admin_simulation(request.user, sim):
            return Response({"detail": "Only simulation admins can update settings."}, status=status.HTTP_403_FORBIDDEN)

        if "visibility" in request.data:
            visibility = request.data["visibility"]
            valid = [c[0] for c in Simulation.Visibility.choices]
            if visibility not in valid:
                return Response(
                    {"visibility": [f"Must be one of: {', '.join(valid)}."]}, status=status.HTTP_400_BAD_REQUEST
                )
            sim.visibility = visibility
            sim.save(update_fields=["visibility"])
        return Response(_sim_summary_from_orm(sim))

    if not _can_view_simulation(request.user, sim):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    return Response(_sim_summary_from_orm(sim))


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def simulation_state(request: Request, sim_id: str) -> Response:
    """
    GET  /api/v1/simulations/:id/state/  — returns the latest EnvironmentState.
    POST /api/v1/simulations/:id/state/  — upserts an EnvironmentState (admin only).
    """
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response(
            {"error": f"simulation '{sim_id}' not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    if request.method == "POST":
        if not _can_admin_simulation(request.user, sim):
            return Response({"detail": "Only simulation admins can update state."}, status=status.HTTP_403_FORBIDDEN)
        step_raw = request.data.get("step")
        agent_positions = request.data.get("agent_positions", {})
        if step_raw is None:
            return Response({"error": "'step' is required"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            step = int(step_raw)
        except (TypeError, ValueError):
            return Response({"error": "'step' must be an integer"}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(agent_positions, dict):
            return Response({"error": "'agent_positions' must be an object"}, status=status.HTTP_400_BAD_REQUEST)
        EnvironmentState.objects.update_or_create(
            simulation=sim,
            step=step,
            defaults={"agent_positions": agent_positions},
        )
        return Response({"simulation_id": sim_id, "step": step, "agents": agent_positions})

    if not _can_view_simulation(request.user, sim):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    env = EnvironmentState.objects.filter(simulation=sim).order_by("-step").first()
    return Response(
        {
            "simulation_id": sim_id,
            "step": env.step if env else None,
            "agents": env.agent_positions if env else {},
        }
    )


# ---------------------------------------------------------------------------
# Agent endpoints
# ---------------------------------------------------------------------------


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def simulation_agents(request: Request, sim_id: str) -> Response:
    """
    GET /api/v1/simulations/:id/agents/

    Returns all agents with their current position and basic persona info.
    """
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response(
            {"error": f"simulation '{sim_id}' not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    if not _can_view_simulation(request.user, sim):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    env = EnvironmentState.objects.filter(simulation=sim).order_by("-step").first()
    positions: dict = env.agent_positions if env else {}
    latest_step: int | None = env.step if env else None

    personas = sim.personas.select_related("scratch").all()
    agents = []
    for p in personas:
        agents.append(
            {
                "id": p.name,
                "name": p.name,
                "first_name": p.first_name,
                "last_name": p.last_name,
                "age": p.age,
                "innate": p.innate,
                "currently": p.currently,
                "location": _normalize_location(positions.get(p.name)),
            }
        )

    return Response(
        {
            "simulation_id": sim_id,
            "step": latest_step,
            "agents": agents,
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def simulation_agent_detail(request: Request, sim_id: str, agent_id: str) -> Response:
    """
    GET /api/v1/simulations/:id/agents/:agent_id/

    Returns detailed agent state: persona info, current location, plan, memory summary.
    """
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response(
            {"error": f"simulation '{sim_id}' not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    if not _can_view_simulation(request.user, sim):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    try:
        persona = sim.personas.select_related("scratch").get(name=agent_id)
    except Persona.DoesNotExist:
        return Response(
            {"error": f"agent '{agent_id}' not found in simulation '{sim_id}'"},
            status=status.HTTP_404_NOT_FOUND,
        )

    scratch = getattr(persona, "scratch", None)

    env = EnvironmentState.objects.filter(simulation=sim).order_by("-step").first()
    latest_step: int | None = env.step if env else None
    positions: dict = env.agent_positions if env else {}
    position = positions.get(agent_id)

    curr_time_str = scratch.curr_time.isoformat() if scratch and scratch.curr_time else None

    # Last 5 concept nodes by created date
    recent_concepts = list(
        persona.concept_nodes.order_by("-created").values(
            "node_id", "node_type", "subject", "predicate", "object", "description", "created"
        )[:5]
    )

    return Response(
        {
            "simulation_id": sim_id,
            "step": latest_step,
            "id": agent_id,
            "name": persona.name,
            "first_name": persona.first_name,
            "last_name": persona.last_name,
            "age": persona.age,
            "innate": persona.innate,
            "learned": persona.learned,
            "currently": persona.currently,
            "lifestyle": persona.lifestyle,
            "living_area": persona.living_area,
            "daily_plan_req": persona.daily_plan_req,
            "curr_time": curr_time_str,
            "vision_r": scratch.vision_r if scratch else None,
            "att_bandwidth": scratch.att_bandwidth if scratch else None,
            "location": _normalize_location(position),
            "act_description": scratch.act_description if scratch else None,
            "daily_req": scratch.daily_req if scratch else [],
            "chatting_with": scratch.chatting_with if scratch else None,
            "recent_concepts": recent_concepts,
        }
    )


# ---------------------------------------------------------------------------
# Debug endpoint
# ---------------------------------------------------------------------------


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def simulation_debug_step(request: Request, sim_id: str) -> Response:
    """
    GET /api/v1/simulations/:id/debug/?step=N

    Returns cached cognitive-stage data for a given simulation step.
    Response: { step: N, stages: { perceive: {<agent>: <data>}, ... } }
    Defaults to the simulation's current step if step param is omitted.
    Returns 404 if no cache rows exist for that step.
    """
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response({"detail": f"Simulation '{sim_id}' not found."}, status=status.HTTP_404_NOT_FOUND)

    # Access check: owner, active member, or public simulation
    is_owner = sim.owner == request.user
    is_member = SimulationMembership.objects.filter(
        simulation=sim, user=request.user, status=SimulationMembership.MemberStatus.ACTIVE
    ).exists()
    is_public = sim.visibility == Simulation.Visibility.PUBLIC
    if not (is_owner or is_member or is_public):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    step_param = request.query_params.get("step")
    if step_param is not None:
        try:
            step = int(step_param)
        except ValueError:
            return Response({"detail": "step must be an integer."}, status=status.HTTP_400_BAD_REQUEST)
    else:
        step = sim.step

    caches = SimulationStepCache.objects.filter(simulation=sim, step=step)
    if not caches.exists():
        return Response({"detail": f"No cache data for step {step}."}, status=status.HTTP_404_NOT_FOUND)

    stages: dict = {}
    for cache in caches:
        stages[cache.stage] = cache.data

    return Response({"step": step, "stages": stages})


# ---------------------------------------------------------------------------
# Demo helpers
# ---------------------------------------------------------------------------


def _demo_summary_from_orm(demo: Demo) -> dict:
    """Return summary dict from a Demo ORM object."""
    return {
        "id": demo.name,
        "name": demo.name,
        "fork_sim_code": demo.fork_sim_code,
        "start_date": demo.start_date.isoformat() if demo.start_date else None,
        "curr_time": demo.curr_time.isoformat() if demo.curr_time else None,
        "sec_per_step": demo.sec_per_step,
        "maze_name": demo.maze_name,
        "persona_names": demo.persona_names,
        "step": demo.step,
        "total_steps": demo.total_steps,
    }


# ---------------------------------------------------------------------------
# Demo endpoints
# ---------------------------------------------------------------------------


@api_view(["GET"])
@permission_classes([AllowAny])
def demos_list(request: Request) -> Response:
    """GET /api/v1/demos/ — list all available demos."""
    demos = [_demo_summary_from_orm(d) for d in Demo.objects.all()]
    return Response({"demos": demos})


@api_view(["GET"])
@permission_classes([AllowAny])
def demo_step(request: Request, demo_id: str, step: int) -> Response:
    """
    GET /api/v1/demos/:id/step/:step/

    Returns the world state at a given simulation step from DemoMovement.
    Each agent entry has: movement [x, y], pronunciatio (emoji), description, chat.
    """
    try:
        demo = Demo.objects.get(name=demo_id)
    except Demo.DoesNotExist:
        return Response(
            {"error": f"demo '{demo_id}' not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    try:
        dm = DemoMovement.objects.get(demo=demo, step=step)
    except DemoMovement.DoesNotExist:
        return Response(
            {"error": f"step {step} not found in demo '{demo_id}'"},
            status=status.HTTP_404_NOT_FOUND,
        )

    return Response(
        {
            "demo_id": demo_id,
            "step": step,
            "sec_per_step": demo.sec_per_step,
            "agents": dm.agent_movements,
        }
    )


# ---------------------------------------------------------------------------
# SSE polling endpoint — used by the Vercel Edge Function stream
# ---------------------------------------------------------------------------


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def simulation_latest_movement(request: Request, sim_id: str) -> Response:
    """
    GET /api/v1/simulations/:id/movements/latest/?after_step=N

    Returns the most recent MovementRecord whose step > after_step.
    Used by the Vercel Edge Function SSE stream to poll for new steps.

    Returns 204 (no content) when no newer step exists yet.
    """
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response({"detail": f"Simulation '{sim_id}' not found."}, status=status.HTTP_404_NOT_FOUND)

    if not _can_view_simulation(request.user, sim):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    try:
        after_step = int(request.query_params.get("after_step", -1))
    except (TypeError, ValueError):
        return Response({"detail": "after_step must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

    record = MovementRecord.objects.filter(simulation=sim, step__gt=after_step).order_by("-step").first()
    if record is None:
        return Response(status=status.HTTP_204_NO_CONTENT)

    return Response(
        {
            "step": record.step,
            "sim_curr_time": record.sim_curr_time.isoformat() if record.sim_curr_time else None,
            "persona_movements": record.persona_movements,
        }
    )


# ---------------------------------------------------------------------------
# SSE stream endpoint — replaces the Vercel Edge Function for self-hosted use
# ---------------------------------------------------------------------------


async def simulation_sse_stream(request, sim_id: str):
    """GET /api/simulations/:id/stream

    Server-Sent Events stream that pushes new MovementRecord rows to the
    browser as they are written by the step/execute stage.  Replaces the
    Vercel Edge Function (api/simulations/[id]/stream.ts) for self-hosted
    deployments.

    Auth: reads the 'access_token' httpOnly JWT cookie (same cookie used by
    all other endpoints).  EventSource sends same-origin cookies automatically.
    """
    from django.contrib.auth.models import User
    from rest_framework_simplejwt.exceptions import TokenError
    from rest_framework_simplejwt.tokens import AccessToken
    from translator.authentication import AUTH_COOKIE_ACCESS

    raw_token = request.COOKIES.get(AUTH_COOKIE_ACCESS)
    if not raw_token:
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if auth_header.startswith("Bearer "):
            raw_token = auth_header[7:]
    if not raw_token:
        return HttpResponse("Unauthorized", status=401)

    try:
        token = AccessToken(raw_token)
        user = await sync_to_async(User.objects.get)(id=token["user_id"])
    except (TokenError, User.DoesNotExist, Exception):
        return HttpResponse("Unauthorized", status=401)

    try:
        sim = await sync_to_async(Simulation.objects.get)(name=sim_id)
    except Simulation.DoesNotExist:
        return HttpResponse("Not Found", status=404)

    is_owner = await sync_to_async(lambda: sim.owner_id == user.pk)()
    is_member = await sync_to_async(
        SimulationMembership.objects.filter(
            simulation=sim,
            user=user,
            status=SimulationMembership.MemberStatus.ACTIVE,
        ).exists
    )()
    is_public = await sync_to_async(lambda: sim.visibility == Simulation.Visibility.PUBLIC)()
    if not (is_owner or is_member or is_public):
        return HttpResponse("Forbidden", status=403)

    async def event_stream():
        yield "event: connected\ndata: {}\n\n"
        after_step = -1
        try:
            while True:
                record = await sync_to_async(
                    MovementRecord.objects.filter(simulation=sim, step__gt=after_step).order_by("step").first
                )()
                if record is not None:
                    after_step = record.step
                    payload = {
                        "step": record.step,
                        "sim_curr_time": record.sim_curr_time.isoformat() if record.sim_curr_time else None,
                        "persona_movements": record.persona_movements,
                    }
                    yield f"data: {json.dumps(payload)}\n\n"
                else:
                    yield ": keepalive\n\n"
                await asyncio.sleep(2)
        except asyncio.CancelledError:
            pass

    response = StreamingHttpResponse(event_stream(), content_type="text/event-stream")
    response["Cache-Control"] = "no-cache"
    response["X-Accel-Buffering"] = "no"
    return response


# ---------------------------------------------------------------------------
# Simulation step stage views — Vercel serverless microservices (Phase 5)
# ---------------------------------------------------------------------------
# Each view runs one cognitive stage for all personas. The frontend calls
# these sequentially to drive a full simulation step.
#
# Execution order: perceive → retrieve → plan → reflect → execute
# ---------------------------------------------------------------------------


def _run_stage(request: Request, sim_id: str, stage_fn_name: str) -> Response:
    """Shared implementation: load ReverieServer, run one stage, return result."""
    import sys  # noqa: PLC0415
    from pathlib import Path  # noqa: PLC0415

    # Ensure apps/sim-legacy is on sys.path (or installed as package) so reverie imports work.
    backend_dir = str(Path(__file__).resolve().parents[2] / "sim-legacy")
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)

    try:
        from reverie import ReverieServer  # noqa: PLC0415
    except ImportError as exc:
        return Response(
            {"detail": f"Could not import ReverieServer: {exc}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

    # Verify simulation exists and requester has access.
    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response({"detail": f"Simulation '{sim_id}' not found."}, status=status.HTTP_404_NOT_FOUND)

    if not _can_admin_simulation(request.user, sim):
        return Response(
            {"detail": "Only simulation admins can advance simulation stages."}, status=status.HTTP_403_FORBIDDEN
        )

    try:
        stage_fn = getattr(ReverieServer, stage_fn_name)
        result = stage_fn(sim_id)
        return Response(result)
    except RuntimeError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
    except Exception:
        logger.exception("Simulation stage %s failed for sim=%s", stage_fn_name, sim_id)
        return Response({"detail": "Simulation stage execution failed."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def simulation_ws_ticket(request: Request, sim_id: str) -> Response:
    """POST /api/v1/simulations/:id/ws-ticket/ — mint short-lived WS ticket."""
    from translator.ws_auth import WS_TICKET_TTL_SECONDS, create_ws_ticket  # noqa: PLC0415

    try:
        sim = Simulation.objects.get(name=sim_id)
    except Simulation.DoesNotExist:
        return Response({"detail": f"Simulation '{sim_id}' not found."}, status=status.HTTP_404_NOT_FOUND)

    if not _can_view_simulation(request.user, sim):
        return Response({"detail": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    ticket = create_ws_ticket(user_id=request.user.pk, sim_id=sim.name)  # type: ignore[arg-type]
    return Response({"ticket": ticket, "expires_in": WS_TICKET_TTL_SECONDS})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([SimStepScopedThrottle])
def simulation_step_perceive(request: Request, sim_id: str) -> Response:
    """POST /api/v1/simulations/:id/step/perceive/ — run perceive stage."""
    return _run_stage(request, sim_id, "run_perceive")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([SimStepScopedThrottle])
def simulation_step_retrieve(request: Request, sim_id: str) -> Response:
    """POST /api/v1/simulations/:id/step/retrieve/ — run retrieve stage."""
    return _run_stage(request, sim_id, "run_retrieve")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([SimStepScopedThrottle])
def simulation_step_plan(request: Request, sim_id: str) -> Response:
    """POST /api/v1/simulations/:id/step/plan/ — run plan stage (LLM-intensive)."""
    return _run_stage(request, sim_id, "run_plan")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([SimStepScopedThrottle])
def simulation_step_reflect(request: Request, sim_id: str) -> Response:
    """POST /api/v1/simulations/:id/step/reflect/ — run reflect stage."""
    return _run_stage(request, sim_id, "run_reflect")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([SimStepScopedThrottle])
def simulation_step_execute(request: Request, sim_id: str) -> Response:
    """POST /api/v1/simulations/:id/step/execute/ — finalize step, write MovementRecord."""
    return _run_stage(request, sim_id, "run_execute")
