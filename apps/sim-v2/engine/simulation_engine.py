"""
Unified 3D Simulation Engine (`simulation_engine.py`) for Free Guy 2.

Coordinates:
- The 3D Na Hang spatial world (`SpatialWorld3D` at `996X+4RX, QL279, Nà Hang, Tuyên Quang`)
  with 12 landmarks, 35 road graph nodes (`ROAD_SURFACE_OFFSET = 0.0m`), and 10 moving
  `EcologicalZone3D` wildlife habitats
- All 8 signature autonomous `PersonaAgent` instances with full Phase 2.7 `PersonaAppearance3D` rigs
- The `AdaptiveRetrievalScheduler` (default `300.0s` / 5-minute whole-map refresh rate +
  activity-adaptive per-persona retrieval frequencies + Phase 2.8 Diurnal/Weather state machine)
- Smooth 3D waypoint movement along QL279, the Dam Crest, Sông Gâm Bridge, and driveways
- Automatic inter-persona dialogue when two agents come within proximity on the 3D map
"""

from __future__ import annotations

import asyncio
import math
from datetime import datetime
from typing import Dict, List, Optional, Tuple
from uuid import uuid4

from pydantic import BaseModel, Field

from ..persona import (
    ActivityState,
    DialogueTurn,
    DiurnalPhase,
    EcologicalZone3D,
    EnvironmentState3D,
    MemoryNode,
    PersonaAgent,
    PersonaAppearance3D,
    PersonaIdentity,
    PersonaState,
    ReflectionInsight,
    SpatialWorld3D,
    WeatherCondition,
    create_default_na_hang_personas,
)
from ..persona.models import utc_now
from .scheduler import AdaptiveRetrievalScheduler, PersonaScheduleTelemetry


class RetrievalEventLog(BaseModel):
    event_id: str = Field(default_factory=lambda: f"ret_{uuid4().hex[:8]}")
    persona_id: str
    persona_name: str
    activity_state: ActivityState
    cadence_seconds: float
    query: str
    top_memory: str
    latency_ms: float
    timestamp: datetime = Field(default_factory=utc_now)


class PersonaCognitiveDetail(BaseModel):
    """
    Deep cognitive inspection payload for a single `PersonaAgent` (memory stream,
    evidence-linked reflections, spatial familiarity tree, and peer relationships).
    """

    state: PersonaState
    schedule: PersonaScheduleTelemetry
    total_memory_nodes: int
    recent_memory_nodes: List[MemoryNode] = Field(default_factory=list)
    reflections: List[ReflectionInsight] = Field(default_factory=list)
    visited_landmark_counts: Dict[str, int] = Field(default_factory=dict)
    observed_fauna_counts: Dict[str, int] = Field(default_factory=dict)
    relationships: Dict[str, float] = Field(default_factory=dict)


class WorldSyncFrame(BaseModel):
    """
    Complete 3D simulation state broadcast to the Three.js frontend.
    Includes global 5-minute map refresh telemetry, Phase 2.8 diurnal & weather state,
    moving 3D ecological fauna zones, per-persona 3D coordinates, 3D road waypoint splines,
    adaptive retrieval frequencies, and active dialogues.
    """

    frame_id: int
    step: int = 0
    location_title: str = "Hồ thủy điện Na Hang (996X+4RX, QL279, Tuyên Quang)"
    sim_time: datetime
    sim_time_iso: str = ""
    diurnal_phase: str = "day"
    weather: str = "shiny"
    map_refresh_interval_s: float = 300.0
    seconds_until_map_refresh: float = 300.0
    time_scale: float = 1.0
    global_sync_count: int = 0
    last_global_sync_triggered: bool = False
    environment: EnvironmentState3D = Field(default_factory=EnvironmentState3D)
    ecological_zones: List[EcologicalZone3D] = Field(default_factory=list)
    personas: List[PersonaState] = Field(default_factory=list)
    schedules: List[PersonaScheduleTelemetry] = Field(default_factory=list)
    recent_retrievals: List[RetrievalEventLog] = Field(default_factory=list)
    recent_dialogues: List[DialogueTurn] = Field(default_factory=list)

    def model_post_init(self, __context: object) -> None:
        if self.step == 0 and self.frame_id != 0:
            self.step = self.frame_id
        if not self.sim_time_iso:
            self.sim_time_iso = self.sim_time.isoformat()
        self.diurnal_phase = self.environment.diurnal_phase.value
        self.weather = self.environment.weather.value


class SimulationEngine:
    """
    Async-first simulation engine for Free Guy 2.
    Replaces the legacy file-polling `backend_server/reverie.py` + `frontend_server` bridge.
    """

    def __init__(
        self,
        map_refresh_interval_s: float = 300.0,
        time_scale: float = 1.0,
        world: Optional[SpatialWorld3D] = None,
    ) -> None:
        self.world = world or SpatialWorld3D()
        self.scheduler = AdaptiveRetrievalScheduler(
            map_refresh_interval_s=map_refresh_interval_s,
            time_scale=time_scale,
        )
        self.personas: Dict[str, PersonaAgent] = {
            agent.identity.persona_id: agent
            for agent in create_default_na_hang_personas(
                self.world, cadence_config=self.scheduler.cadence_config
            )
        }
        self.frame_id: int = 0
        self.recent_retrievals: List[RetrievalEventLog] = []
        self.recent_dialogues: List[DialogueTurn] = []
        self._dialogue_cooldowns: Dict[Tuple[str, str], datetime] = {}
        self._lock = asyncio.Lock()
        self._initialized: bool = False

    async def ensure_initialized(self) -> None:
        if not self._initialized:
            await self.tick(real_dt_seconds=0.5, force_global_sync=True)
            self._initialized = True

    async def tick(
        self,
        real_dt_seconds: float = 1.0,
        force_global_sync: bool = False,
    ) -> WorldSyncFrame:
        """
        Advances the 3D Na Hang simulation by `real_dt_seconds * time_scale`, advances
        the 10 ecological wildlife habitats along their closed habitat routes, moves
        all 8 personas along their 3D road/driveway waypoints, executes due adaptive
        memory retrievals (or full-map 5-minute sync when due), and triggers nearby
        inter-persona conversations.
        """
        async with self._lock:
            sim_now, sim_dt, clock_refresh_due = self.scheduler.advance_clock(
                real_dt_seconds
            )
            if force_global_sync and not clock_refresh_due:
                self.scheduler.mark_global_refresh(sim_now)

            is_global_sync = clock_refresh_due or force_global_sync
            env_state = self.scheduler.environment_state

            # 1. Advance all 10 ecological wildlife zones along their 3D habitat loops
            self.world.advance_ecological_zones(dt_seconds=max(0.5, sim_dt))

            # 2. Advance all 8 personas smoothly along their 3D road/driveway waypoints
            for agent in self.personas.values():
                agent.advance_along_waypoints(dt_seconds=sim_dt, speed_m_per_s=3.6)

            # 3. Snapshot peer states for 3D spatial perception
            peer_snapshots = [agent.state for agent in self.personas.values()]

            # 4. Run concurrent async cognitive steps across all 8 personas
            results = await asyncio.gather(
                *(
                    agent.cognitive_step(
                        now=sim_now,
                        peer_states=peer_snapshots,
                        force_global_sync=is_global_sync,
                        environment=env_state,
                    )
                    for agent in self.personas.values()
                )
            )

            for (_, retrieval_res), agent in zip(results, self.personas.values()):
                if retrieval_res is not None:
                    top_mem = (
                        retrieval_res.retrieved_nodes[0].description
                        if retrieval_res.retrieved_nodes
                        else "Exploring Hồ thủy điện Na Hang"
                    )
                    self.recent_retrievals.append(
                        RetrievalEventLog(
                            persona_id=agent.identity.persona_id,
                            persona_name=agent.identity.name,
                            activity_state=agent.scratch.activity_state,
                            cadence_seconds=agent.scratch.retrieval_cadence_s,
                            query=retrieval_res.query,
                            top_memory=top_mem,
                            latency_ms=retrieval_res.retrieval_latency_ms,
                            timestamp=sim_now,
                        )
                    )
            self.recent_retrievals = self.recent_retrievals[-24:]

            # 5. Trigger inter-persona conversation when two agents are within 34m on the 3D map
            # Collect non-overlapping eligible pairs first so independent dialogues run concurrently!
            agents_list = list(self.personas.values())
            busy_ids = set()
            pending_pairs = []
            for i in range(len(agents_list)):
                a = agents_list[i]
                if a.identity.persona_id in busy_ids:
                    continue
                for j in range(i + 1, len(agents_list)):
                    b = agents_list[j]
                    if b.identity.persona_id in busy_ids:
                        continue
                    dist = math.hypot(
                        a.scratch.current_x - b.scratch.current_x,
                        a.scratch.current_z - b.scratch.current_z,
                    )
                    if dist <= 34.0:
                        pair_key = (
                            min(a.identity.persona_id, b.identity.persona_id),
                            max(a.identity.persona_id, b.identity.persona_id),
                        )
                        last_chat = self._dialogue_cooldowns.get(pair_key)
                        if (
                            last_chat is None
                            or (sim_now - last_chat).total_seconds() >= 90.0
                        ):
                            busy_ids.add(a.identity.persona_id)
                            busy_ids.add(b.identity.persona_id)
                            pending_pairs.append((pair_key, a, b))
                            break

            if pending_pairs:
                turns = await asyncio.gather(
                    *(a.converse_with(b, now=sim_now) for _, a, b in pending_pairs)
                )
                for (pair_key, _, _), turn in zip(pending_pairs, turns):
                    self._dialogue_cooldowns[pair_key] = sim_now
                    self.recent_dialogues.append(turn)

            self.recent_dialogues = self.recent_dialogues[-16:]
            self.frame_id += 1
            return self.build_sync_frame(
                last_global_sync_triggered=is_global_sync,
            )

    def build_sync_frame(
        self,
        last_global_sync_triggered: bool = False,
    ) -> WorldSyncFrame:
        persona_states = [agent.state for agent in self.personas.values()]
        schedules = [
            self.scheduler.summarize_persona_schedule(
                persona_id=st.identity.persona_id,
                persona_name=st.identity.name,
                activity_state=st.activity_state,
                retrieval_cadence_s=st.retrieval_cadence_s,
                next_retrieval_at=st.next_retrieval_at,
                retrieval_count=st.retrieval_count,
            )
            for st in persona_states
        ]
        return WorldSyncFrame(
            frame_id=self.frame_id,
            sim_time=self.scheduler.sim_time,
            map_refresh_interval_s=self.scheduler.map_refresh_interval_s,
            seconds_until_map_refresh=self.scheduler.seconds_until_map_refresh(),
            time_scale=self.scheduler.time_scale,
            global_sync_count=self.scheduler.global_sync_count,
            last_global_sync_triggered=last_global_sync_triggered,
            environment=self.scheduler.environment_state,
            ecological_zones=list(self.world.ecological_zones),
            personas=persona_states,
            schedules=schedules,
            recent_retrievals=list(reversed(self.recent_retrievals[-10:])),
            recent_dialogues=list(reversed(self.recent_dialogues[-8:])),
        )

    def update_config(
        self,
        map_refresh_interval_s: Optional[float] = None,
        time_scale: Optional[float] = None,
    ) -> WorldSyncFrame:
        self.scheduler.set_config(
            map_refresh_interval_s=map_refresh_interval_s,
            time_scale=time_scale,
        )
        for agent in self.personas.values():
            agent.scratch.cadence_config = self.scheduler.cadence_config
            agent.scratch.retrieval_cadence_s = (
                self.scheduler.cadence_config.compute_interval_s(
                    agent.scratch.activity_state
                )
            )
        return self.build_sync_frame(last_global_sync_triggered=False)

    def update_environment(
        self,
        weather: Optional[WeatherCondition] = None,
        transition_duration_s: float = 3.8,
        time_of_day_hours: Optional[float] = None,
        diurnal_phase: Optional[DiurnalPhase] = None,
    ) -> WorldSyncFrame:
        """
        Updates the Phase 2.8 atmospheric weather condition and/or diurnal time of day,
        allowing the 3D frontend and autonomous personas to synchronize their sky/weather
        state and weather-reactive behaviors.
        """
        if weather is not None:
            self.scheduler.set_weather(
                weather=weather,
                transition_duration_s=transition_duration_s,
            )
        if time_of_day_hours is not None or diurnal_phase is not None:
            self.scheduler.set_time_of_day(
                time_of_day_hours=time_of_day_hours,
                diurnal_phase=diurnal_phase,
            )
        return self.build_sync_frame(last_global_sync_triggered=False)

    def get_persona_detail(self, persona_id: str) -> Optional[PersonaCognitiveDetail]:
        agent = self.personas.get(persona_id)
        if agent is None:
            return None
        st = agent.state
        sched = self.scheduler.summarize_persona_schedule(
            persona_id=st.identity.persona_id,
            persona_name=st.identity.name,
            activity_state=st.activity_state,
            retrieval_cadence_s=st.retrieval_cadence_s,
            next_retrieval_at=st.next_retrieval_at,
            retrieval_count=st.retrieval_count,
        )
        return PersonaCognitiveDetail(
            state=st,
            schedule=sched,
            total_memory_nodes=len(agent.memory.nodes),
            recent_memory_nodes=list(reversed(agent.memory.nodes[-15:])),
            reflections=list(reversed(agent.reflections[-8:])),
            visited_landmark_counts=dict(agent.spatial_memory.visited_landmarks),
            observed_fauna_counts=dict(agent.spatial_memory.observed_fauna_zones),
            relationships=dict(agent.scratch.relationship_scores),
        )

    def apply_player_pose(
        self,
        persona_id: str,
        x: float,
        z: float,
        facing_yaw: Optional[float] = None,
        is_controlled: bool = True,
        display_name: Optional[str] = None,
    ) -> WorldSyncFrame:
        """
        Applies a 3D Unity/React player pose override (`+X East, +Z North`), creating
        a dropped explorer `PersonaAgent` on the fly if `persona_id` does not yet exist.
        """
        agent = self.personas.get(persona_id)
        if agent is None:
            nearest_lm = self.world.get_nearest_landmark(x, z)
            ident = PersonaIdentity(
                persona_id=persona_id,
                name=display_name or persona_id.replace("_", " ").title(),
                age=28,
                occupation="Na Hang Valley Explorer",
                traits=["curious", "observant", "friendly"],
                backstory="Visiting Hồ Thủy Điện Tuyên Quang & Bản Tày to explore the highland valley.",
                home_landmark_id=nearest_lm.id,
                workplace_landmark_id="la_ca_quan_cafe",
                daily_goals=[
                    "explore Hồ Thủy Điện Tuyên Quang",
                    "chat with local villagers",
                ],
                avatar_color="#f59e0b",
                appearance=PersonaAppearance3D(
                    height_m=1.96,
                    height_class="average",
                    height_scale=0.98,
                    build_type="athletic",
                    width_scale=1.0,
                    skin_tone="#e8be9e",
                    skin_label="Sunlit Highland Ivory",
                    hair_color="#1f2937",
                    hair_color_label="Raven Charcoal",
                    hair_length="medium",
                    hair_style="short_side_part",
                    hat_type="tay_bamboo_hat",
                    hat_color="#d97706",
                    hat_label="Nón Tre Du Lịch Nà Hang",
                    clothing_style="tay_indigo_tunic",
                    primary_cloth_color="#2e4365",
                    secondary_cloth_color="#f59e0b",
                    pants_color="#1e293b",
                    shoe_color="#3f2e21",
                    outfit_label="Áo Chàm Tày Du Lịch",
                    held_prop_label="Ống Nhòm & Bản Đồ Lòng Hồ",
                    age_tier="adult",
                    gender_presentation="neutral",
                    accent_cloth_color="#f59e0b",
                    held_prop="plein_air_sketchbook",
                    studio_headgear="conical_non_la",
                    studio_attire_style="tay_cham_indigo_tunic",
                    expression="cheerful",
                    initial_spawn_xz=(x, z),
                    initial_facing_yaw=facing_yaw or 0.0,
                ),
            )
            agent = PersonaAgent(
                identity=ident,
                world=self.world,
                cadence_config=self.scheduler.cadence_config,
            )
            self.personas[persona_id] = agent

        agent.apply_player_pose(
            x=x,
            z=z,
            facing_yaw=facing_yaw,
            is_controlled=is_controlled,
        )
        return self.build_sync_frame(last_global_sync_triggered=False)
