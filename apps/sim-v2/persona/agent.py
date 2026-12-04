"""
Clean-Sheet Async 3D PersonaAgent (`agent.py`) for Free Guy 2.
Orchestrates:
- 3D spatial perception (landmarks, peers, 10 moving ecological fauna zones, and Phase 2.8 weather/diurnal state)
- Adaptive-cadence 4-factor hybrid memory retrieval synchronized with the 5-minute (`300s`) global map refresh rate
- Diurnal + weather-reactive structured 3D action/waypoint planning along terrain-integrated roads (`ROAD_SURFACE_OFFSET = 0.0m`)
- Evidence-linked reflection synthesis (`MemoryNodeType.THOUGHT`, `depth >= 1`)
- Context-aware inter-persona dialogue (`converse_with`) & mutual relationship affinity
- All 8 signature Nà Hang personas with full 7-dimension Phase 2.7 `PersonaAppearance3D` rigs
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import List, Optional, Sequence, Tuple

from .cognition import (
    StructuredLLMClient,
    generate_dialogue_turn,
    generate_reflection,
    perceive_environment_3d,
    plan_next_action_3d,
    retrieve_focused_memories,
)
from .memory import AssociativeMemory, Scratchpad, SpatialMemoryTree
from .models import (
    ActivityState,
    DailyScheduleBlock,
    DialogueTurn,
    EnvironmentState3D,
    MemoryNodeType,
    PersonaAppearance3D,
    PersonaIdentity,
    PersonaState,
    ReflectionInsight,
    RetrievalCadenceConfig,
    RetrievalResult,
    utc_now,
)
from .spatial_world import SpatialWorld3D


class PersonaAgent:
    """
    Autonomous 3D generative agent living in the Hồ thủy điện Na Hang 3D world.
    """

    def __init__(
        self,
        identity: PersonaIdentity,
        world: SpatialWorld3D,
        cadence_config: Optional[RetrievalCadenceConfig] = None,
        llm_client: Optional[StructuredLLMClient] = None,
    ) -> None:
        self.identity = identity
        self.world = world
        self.llm_client = llm_client or StructuredLLMClient()

        start_lm_id = (
            identity.home_landmark_id
            if identity.home_landmark_id in world.landmarks
            else next(iter(world.landmarks.keys()))
        )
        start_lm = world.landmarks[start_lm_id]
        if identity.appearance and identity.appearance.initial_spawn_xz != (0.0, 0.0):
            sx, sz = identity.appearance.initial_spawn_xz
            sy = world.get_walkable_surface_height(sx, sz)
            syaw = identity.appearance.initial_facing_yaw
        else:
            sx, sy, sz = start_lm.x, start_lm.y, start_lm.z
            syaw = start_lm.yaw

        self.memory = AssociativeMemory()
        self.spatial_memory = SpatialMemoryTree(world)
        self.scratch = Scratchpad(
            initial_landmark_id=start_lm.id,
            x=sx,
            y=sy,
            z=sz,
            facing_yaw=syaw,
            cadence_config=cadence_config,
        )
        self.reflections: List[ReflectionInsight] = []
        self._step_counter: int = 0
        self.is_player_controlled: bool = False

        # Seed core biographical & occupational memories into AssociativeMemory
        self.memory.add_memory(
            node_type=MemoryNodeType.THOUGHT,
            subject=identity.name,
            predicate="is",
            obj=identity.occupation,
            description=f"{identity.name} ({identity.occupation}): {identity.backstory}",
            poignancy=7.8,
            keywords=[
                identity.persona_id,
                identity.name.lower(),
                identity.home_landmark_id,
                identity.workplace_landmark_id,
                *identity.traits,
            ],
            landmark_id=start_lm.id,
            x=sx,
            y=sy,
            z=sz,
            depth=1,
        )
        for goal in identity.daily_goals:
            self.memory.add_memory(
                node_type=MemoryNodeType.EVENT,
                subject=identity.name,
                predicate="plans to",
                obj=goal,
                description=f"{identity.name} aims to {goal} around Hồ thủy điện Na Hang.",
                poignancy=6.4,
                keywords=[identity.persona_id, *goal.lower().split()],
                landmark_id=identity.workplace_landmark_id,
                x=sx,
                y=sy,
                z=sz,
            )

    @property
    def state(self) -> PersonaState:
        """Returns a strongly-typed, JSON-serializable 3D snapshot of the agent."""
        lm = self.world.landmarks.get(self.scratch.current_landmark_id)
        lm_name = lm.name if lm else self.scratch.current_landmark_id
        plan = self.scratch.current_plan
        recent_mem_texts = [n.description for n in self.memory.nodes[-5:]]
        tx, ty = self.world.unity_xz_to_reverie_tile(
            self.scratch.current_x, self.scratch.current_z
        )
        return PersonaState(
            identity=self.identity,
            current_x=round(self.scratch.current_x, 2),
            current_y=round(self.scratch.current_y, 2),
            current_z=round(self.scratch.current_z, 2),
            facing_yaw=round(self.scratch.facing_yaw, 3),
            tile_x=tx,
            tile_y=ty,
            is_player_controlled=self.is_player_controlled,
            current_landmark_id=self.scratch.current_landmark_id,
            current_landmark_name=lm_name,
            activity_state=self.scratch.activity_state,
            current_action=(
                plan.status_description
                if plan
                else f"At {lm_name} ({self.identity.occupation})"
            ),
            current_emoji=plan.emoji if plan else "🌿",
            target_landmark_id=plan.target_landmark_id
            if plan
            else self.scratch.current_landmark_id,
            waypoints_3d=list(self.scratch.waypoints_3d),
            retrieval_cadence_s=self.scratch.retrieval_cadence_s,
            last_retrieval_at=self.scratch.last_retrieval_at,
            next_retrieval_at=self.scratch.next_retrieval_at,
            retrieval_count=self.scratch.retrieval_count,
            reflection_count=self.scratch.reflection_count,
            recent_memories=recent_mem_texts,
            recent_reflections=list(self.scratch.recent_reflections[-3:]),
            active_dialogue=list(self.scratch.active_dialogue[-4:]),
            relationships=dict(self.scratch.relationships),
        )

    async def cognitive_step(
        self,
        now: Optional[datetime] = None,
        peer_states: Sequence[PersonaState] = (),
        env_state: Optional[EnvironmentState3D] = None,
        environment: Optional[EnvironmentState3D] = None,
        force_global_sync: bool = False,
    ) -> Tuple[PersonaState, Optional[RetrievalResult]]:
        """
        Executes one cognitive perception-retrieval-planning-reflection cycle:
        1. Perceives 3D environment within vision radius (`perceive_environment_3d`),
           including landmarks, peers, moving ecological fauna, and Phase 2.8 weather.
        2. Evaluates whether the persona is due for associative memory retrieval based on:
           - their activity-dependent retrieval cadence (`retrieval_cadence_s`),
           - high-salience perceived events (`poignancy >= high_salience_threshold`),
           - weather shifts (`weather_changed`), or
           - the 5-minute whole-map refresh pulse (`force_global_sync=True`).
        3. When triggered, executes `retrieve_focused_memories`, `plan_next_action_3d`,
           and (if accumulated poignancy crosses threshold) `generate_reflection`.
        """
        now_dt = now or utc_now()
        env = environment or env_state or EnvironmentState3D()
        current_state = self.state

        weather_key = f"{env.current_weather.value}:{env.diurnal_phase.value}"
        weather_changed = (
            self.scratch.last_weather_seen is not None
            and self.scratch.last_weather_seen != weather_key
        )
        self.scratch.last_weather_seen = weather_key

        perceived = perceive_environment_3d(
            state=current_state,
            world=self.world,
            memory=self.memory,
            peer_states=peer_states,
            env_state=env,
            spatial_memory=self.spatial_memory,
            now=now_dt,
        )
        max_salience = max((ev.poignancy for ev in perceived), default=0.0)
        for ev in perceived:
            self.scratch.accumulated_poignancy += ev.poignancy * 0.38

        should_retrieve = self.scratch.is_due_for_retrieval(
            now=now_dt,
            max_perceived_poignancy=max_salience,
            force_global_sync=force_global_sync,
            weather_changed=weather_changed,
        )

        retrieval_result: Optional[RetrievalResult] = None
        if should_retrieve or self.scratch.current_plan is None:
            if max_salience >= self.scratch.cadence_config.high_salience_threshold:
                self.scratch.activity_state = ActivityState.REACTING

            retrieval_result = retrieve_focused_memories(
                identity=self.identity,
                scratch=self.scratch,
                memory=self.memory,
                perceived_events=perceived,
                env_state=env,
                now=now_dt,
            )

            if (
                not self.scratch.waypoints_3d
                or force_global_sync
                or weather_changed
                or self.scratch.current_plan is None
                or max_salience >= self.scratch.cadence_config.high_salience_threshold
            ):
                self._step_counter += 1
                plan = await plan_next_action_3d(
                    identity=self.identity,
                    current_landmark_id=self.scratch.current_landmark_id,
                    current_xz=(self.scratch.current_x, self.scratch.current_z),
                    world=self.world,
                    retrieval=retrieval_result,
                    perceived_events=perceived,
                    step_index=self._step_counter,
                    env_state=env,
                    llm_client=self.llm_client,
                )
                self.scratch.current_plan = plan
                self.scratch.activity_state = plan.activity_state
                self.scratch.waypoints_3d = list(plan.waypoints_3d)
                self.scratch.retrieval_cadence_s = (
                    self.scratch.cadence_config.compute_interval_s(
                        self.scratch.activity_state,
                        max_perceived_poignancy=max_salience,
                    )
                )

            if self.scratch.accumulated_poignancy >= self.scratch.reflection_threshold:
                reflection = await generate_reflection(
                    identity=self.identity,
                    memory=self.memory,
                    env_state=env,
                    llm_client=self.llm_client,
                    now=now_dt,
                )
                if reflection is not None:
                    self.reflections.append(reflection)
                    self.scratch.reflection_count += 1
                    self.scratch.recent_reflections.append(reflection.insight)
                self.scratch.accumulated_poignancy = 0.0

        return self.state, retrieval_result

    def apply_player_pose(
        self,
        x: float,
        z: float,
        facing_yaw: Optional[float] = None,
        is_controlled: bool = True,
    ) -> PersonaState:
        """Applies a live Unity/React player pose override in left-handed Unity XZ."""
        self.is_player_controlled = is_controlled
        self.scratch.current_x = x
        self.scratch.current_z = z
        self.scratch.current_y = self.world.get_walkable_surface_height(x, z)
        if facing_yaw is not None:
            self.scratch.facing_yaw = facing_yaw
        if is_controlled:
            self.scratch.waypoints_3d.clear()
        nearest = self.world.get_nearest_landmark(x, z)
        if math.hypot(nearest.x - x, nearest.z - z) <= 42.0:
            self.scratch.current_landmark_id = nearest.id
        return self.state

    def advance_along_waypoints(
        self,
        dt_seconds: float,
        speed_m_per_s: float = 3.6,
    ) -> None:
        """
        Smoothly advances the persona's 3D position `(current_x, current_y, current_z)`
        and `facing_yaw` along their planned 3D road/driveway waypoint spline on the
        terrain-integrated road surface (`ROAD_SURFACE_OFFSET = 0.0m`).
        """
        if (
            self.is_player_controlled
            or dt_seconds <= 0.0
            or not self.scratch.waypoints_3d
        ):
            return

        remaining_dist = dt_seconds * speed_m_per_s
        while remaining_dist > 0.0 and self.scratch.waypoints_3d:
            target_wp = self.scratch.waypoints_3d[0]
            dx = target_wp.x - self.scratch.current_x
            dz = target_wp.z - self.scratch.current_z
            seg_dist = math.hypot(dx, dz)

            if seg_dist > 0.01:
                self.scratch.facing_yaw = math.atan2(dx, dz)

            if seg_dist <= remaining_dist or seg_dist < 0.25:
                self.scratch.current_x = target_wp.x
                self.scratch.current_z = target_wp.z
                self.scratch.current_y = self.world.get_walkable_surface_height(
                    target_wp.x, target_wp.z
                )
                if (
                    target_wp.landmark_id
                    and target_wp.landmark_id in self.world.landmarks
                ):
                    self.scratch.current_landmark_id = target_wp.landmark_id
                    self.spatial_memory.record_visit(target_wp.landmark_id)
                self.scratch.waypoints_3d.pop(0)
                remaining_dist -= seg_dist
            else:
                ratio = remaining_dist / seg_dist
                nx = self.scratch.current_x + dx * ratio
                nz = self.scratch.current_z + dz * ratio
                self.scratch.current_x = nx
                self.scratch.current_z = nz
                self.scratch.current_y = self.world.get_walkable_surface_height(nx, nz)
                remaining_dist = 0.0

        if not self.scratch.waypoints_3d and self.scratch.current_plan:
            target_id = self.scratch.current_plan.target_landmark_id
            if target_id in self.world.landmarks:
                self.scratch.current_landmark_id = target_id
                self.spatial_memory.record_visit(target_id)

    async def converse_with(
        self,
        peer: "PersonaAgent",
        now: Optional[datetime] = None,
        env_state: Optional[EnvironmentState3D] = None,
    ) -> DialogueTurn:
        """
        Initiates a context-aware dialogue exchange with a nearby peer on the 3D Na Hang map,
        updating both personas' `AssociativeMemory`, `active_dialogue`, and mutual affinity.
        """
        now_dt = now or utc_now()
        retrieval = retrieve_focused_memories(
            identity=self.identity,
            scratch=self.scratch,
            memory=self.memory,
            perceived_events=[],
            env_state=env_state,
            now=now_dt,
        )
        turn = await generate_dialogue_turn(
            speaker=self.state,
            listener=peer.state,
            speaker_retrieval=retrieval,
            speaker_memory=self.memory,
            listener_memory=peer.memory,
            env_state=env_state,
            turn_index=0,
            llm_client=self.llm_client,
            now=now_dt,
        )
        self.scratch.active_dialogue.append(turn)
        peer.scratch.active_dialogue.append(turn)
        self.scratch.activity_state = ActivityState.SOCIALIZING
        peer.scratch.activity_state = ActivityState.SOCIALIZING

        # Update mutual relationship affinity (0..1)
        pid_a, pid_b = self.identity.persona_id, peer.identity.persona_id
        self.scratch.relationships[pid_b] = round(
            min(1.0, self.scratch.relationships.get(pid_b, 0.35) + 0.08), 3
        )
        peer.scratch.relationships[pid_a] = round(
            min(1.0, peer.scratch.relationships.get(pid_a, 0.35) + 0.08), 3
        )
        return turn


def create_default_na_hang_personas(
    world: SpatialWorld3D,
    cadence_config: Optional[RetrievalCadenceConfig] = None,
) -> List[PersonaAgent]:
    """
    Creates all 8 signature generative personas inhabiting Hồ thủy điện Na Hang
    (`996X+4RX, QL279, Nà Hang, Tuyên Quang, Vietnam`), each with its complete
    7-dimension Phase 2.7 `PersonaAppearance3D` rig matching `AgentAvatar3D.ts`.
    """
    profiles = [
        # 1. Linh Tày — Tày Stilt Homestay Host & Indigo Weaver
        PersonaIdentity(
            persona_id="linh_tay",
            name="Linh Tày",
            age=27,
            occupation="Tày Stilt Homestay Host & Indigo Weaver",
            traits=["warm", "observant", "artistic", "hospitable"],
            backstory=(
                "Born in Nà Hang, Linh hosts eco-travelers at Bản Tày Homestay overlooking "
                "the emerald reservoir, weaves traditional indigo brocade, and harvests Shan Tuyết tea."
            ),
            home_landmark_id="bldg_tay_stilt_homestay_2",
            workplace_landmark_id="bldg_tay_stilt_homestay_1",
            daily_goals=[
                "welcome eco-tourists at Bản Tày Homestay",
                "share Shan Tuyết mountain tea at Na Hang Lakeview Café",
                "offer afternoon incense at Đền Pác Tạ",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=8.5,
                    landmark_id="bldg_tay_stilt_homestay_1",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Steeping morning Shan Tuyết tea & weaving indigo brocade on the stilt veranda",
                    emoji="🍵",
                ),
                DailyScheduleBlock(
                    start_hour=8.5,
                    end_hour=13.5,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Sharing highland tea & welcoming eco-travelers at Na Hang Lakeview Café",
                    emoji="🌿",
                ),
                DailyScheduleBlock(
                    start_hour=13.5,
                    end_hour=18.5,
                    landmark_id="bldg_pac_ta_temple",
                    activity_state=ActivityState.EXPLORING,
                    activity_description="Offering afternoon incense & admiring lotus coves near Đền Pác Tạ",
                    emoji="🏮",
                ),
                DailyScheduleBlock(
                    start_hour=18.5,
                    end_hour=24.0,
                    landmark_id="bldg_tay_stilt_homestay_2",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Hosting evening cultural stories by warm lantern light at Bản Tày Homestay",
                    emoji="🏡",
                ),
            ],
            avatar_color="#f472b6",
            appearance=PersonaAppearance3D(
                height_m=1.95,
                height_class="average",
                height_scale=0.96,
                build_type="slender",
                width_scale=0.84,
                skin_tone="#f7d8bf",
                skin_label="Warm Fair Ivory",
                hair_color="#141824",
                hair_color_label="Raven Black",
                hair_length="long",
                hair_style="long_twin_braids",
                hat_type="tay_indigo_headscarf",
                hat_color="#1e3a8a",
                hat_label="Khăn Chàm Tày & Trâm Bạc",
                clothing_style="tay_indigo_tunic",
                primary_cloth_color="#1d3557",
                secondary_cloth_color="#f472b6",
                pants_color="#111827",
                shoe_color="#3f2e21",
                outfit_label="Áo Chàm Tày + Đai Lụa Hồng & Kiềng Bạc",
                held_prop_label="Gùi Mây Trà Shan Tuyết & Ấm Trà",
                has_glasses=False,
                age_tier="adult",
                gender_presentation="feminine",
                accent_cloth_color="#e2b24a",
                held_prop="shan_tea_gui_basket",
                studio_headgear="khan_cham_tay",
                studio_attire_style="shan_tea_harvester_tunic",
                earrings="silver_hoop",
                expression="warm_smile",
                initial_spawn_xz=(-85.0, 92.0),
                initial_facing_yaw=0.65,
            ),
        ),
        # 2. Kiên Kỹ Sư — Hydroelectric Dam & Turbine Engineer
        PersonaIdentity(
            persona_id="kien_kysu",
            name="Kiên Kỹ Sư",
            age=34,
            occupation="Hydroelectric Dam & Turbine Engineer",
            traits=["analytical", "calm", "dedicated", "curious"],
            backstory=(
                "Lead engineer at Nhà máy Thủy điện Tuyên Quang (342 MW), monitoring "
                "reservoir levels, spillway mist, and turbine hall penstocks along QL279."
            ),
            home_landmark_id="bldg_valley_cottage_1",
            workplace_landmark_id="bldg_powerhouse",
            daily_goals=[
                "inspect turbine hall telemetry at Nhà máy Thủy điện Na Hang",
                "walk the dam crest road to check reservoir water levels",
                "enjoy morning coffee at Na Hang Lakeview Café",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=12.0,
                    landmark_id="bldg_powerhouse",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Inspecting 342 MW Francis turbine telemetry & spillway gates at Nhà máy Thủy điện",
                    emoji="⚡",
                ),
                DailyScheduleBlock(
                    start_hour=12.0,
                    end_hour=15.0,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Reviewing reservoir hydrographs over Arabica coffee at Lakeview Café",
                    emoji="📋",
                ),
                DailyScheduleBlock(
                    start_hour=15.0,
                    end_hour=19.5,
                    landmark_id="bldg_powerhouse",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Checking penstock pressure & tailrace flow at Nhà máy Thủy điện",
                    emoji="🔧",
                ),
                DailyScheduleBlock(
                    start_hour=19.5,
                    end_hour=24.0,
                    landmark_id="bldg_valley_cottage_1",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Reading hydrological journals at the hillside cottage",
                    emoji="📘",
                ),
            ],
            avatar_color="#38bdf8",
            appearance=PersonaAppearance3D(
                height_m=2.22,
                height_class="tall",
                height_scale=1.09,
                build_type="athletic",
                width_scale=1.18,
                skin_tone="#dead80",
                skin_label="Sunlit Honey Tan",
                hair_color="#2d1e17",
                hair_color_label="Dark Espresso",
                hair_length="short",
                hair_style="short_side_part",
                hat_type="engineer_hard_hat",
                hat_color="#facc15",
                hat_label="Mũ Bảo Hộ Kỹ Sư Thủy Điện",
                clothing_style="hydro_engineer_vest",
                primary_cloth_color="#0284c7",
                secondary_cloth_color="#f97316",
                pants_color="#1e293b",
                shoe_color="#1c1917",
                outfit_label="Áo Kỹ Sư & Áo Phản Quang Thủy Điện",
                held_prop_label="Bảng Kẹp Hồ Sơ Kỹ Thuật Đập",
                has_glasses=True,
                age_tier="adult",
                gender_presentation="masculine",
                accent_cloth_color="#fde047",
                held_prop="dam_clipboard_gauge",
                studio_headgear="engineer_helmet",
                studio_attire_style="evn_inspector_vest",
                glasses_style="safety_clear",
                expression="focused",
                initial_spawn_xz=(22.0, 72.0),
                initial_facing_yaw=-0.80,
            ),
        ),
        # 3. Mai Café — Lakeview Specialty Coffee Roaster & Storyteller
        PersonaIdentity(
            persona_id="mai_cafe",
            name="Mai Café",
            age=25,
            occupation="Lakeview Specialty Coffee Roaster & Storyteller",
            traits=["energetic", "expressive", "creative", "sociable"],
            backstory=(
                "Runs the Na Hang Lakeview Café on the eastern ridge, roasting highland "
                "Arabica beans and sketching the mist over Núi Pác Tạ."
            ),
            home_landmark_id="bldg_valley_cottage_2",
            workplace_landmark_id="bldg_lakeview_cafe",
            daily_goals=[
                "brew highland specialty coffee on the lakeview terrace",
                "pick up fresh pastries from Tiệm Bánh & Trà QL279",
                "watch sightseeing boats at Bến Thuyền Du Lịch Na Hang",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=11.0,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Pour-over brewing highland Arabica coffee on the Lakeview Café terrace",
                    emoji="☕",
                ),
                DailyScheduleBlock(
                    start_hour=11.0,
                    end_hour=14.5,
                    landmark_id="bldg_ql279_bakery_shop",
                    activity_state=ActivityState.COMMUTING,
                    activity_description="Picking up warm Bánh Ngô corn cakes from Cô Lan at Tiệm Bánh QL279",
                    emoji="🥐",
                ),
                DailyScheduleBlock(
                    start_hour=14.5,
                    end_hour=19.0,
                    landmark_id="bldg_ben_thuyen_pavilion",
                    activity_state=ActivityState.EXPLORING,
                    activity_description="Sketching tourist boats & lotus blossoms at Bến Thuyền Marina",
                    emoji="🎨",
                ),
                DailyScheduleBlock(
                    start_hour=19.0,
                    end_hour=24.0,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Hosting acoustic evening coffee & stories under the café pergola",
                    emoji="✨",
                ),
            ],
            avatar_color="#fbbf24",
            appearance=PersonaAppearance3D(
                height_m=1.84,
                height_class="short",
                height_scale=0.90,
                build_type="skinny",
                width_scale=0.76,
                skin_tone="#f3cbb0",
                skin_label="Porcelain Peach",
                hair_color="#6b3410",
                hair_color_label="Chestnut Auburn",
                hair_length="medium",
                hair_style="wavy_bob",
                hat_type="artist_beret",
                hat_color="#be123c",
                hat_label="Mũ Nồi Beret Đỏ Nghệ Sĩ",
                clothing_style="barista_apron_blouse",
                primary_cloth_color="#fffbeb",
                secondary_cloth_color="#059669",
                pants_color="#374151",
                shoe_color="#78350f",
                outfit_label="Áo Sơ Mi Kem & Tạp Dề Barista Xanh Ngọc",
                held_prop_label="Ấm Cổ Ngỗng Pha Cà Phê Đồng & Túi Da",
                has_glasses=False,
                age_tier="youth",
                gender_presentation="feminine",
                accent_cloth_color="#d97706",
                held_prop="phin_coffee_tray",
                studio_headgear="sun_hat",
                studio_attire_style="barista_linen_apron",
                expression="cheerful",
                initial_spawn_xz=(148.0, 128.0),
                initial_facing_yaw=-0.55,
            ),
        ),
        # 4. Bác Hùng — Na Hang Reservoir Eco-Boat Captain
        PersonaIdentity(
            persona_id="bac_hung",
            name="Bác Hùng",
            age=52,
            occupation="Na Hang Reservoir Eco-Boat Captain",
            traits=["seasoned", "storyteller", "protective", "jovial"],
            backstory=(
                "Veteran boat captain at Bến Thuyền Du Lịch Na Hang who knows every "
                "limestone karst island, Cọc Vài Phạ legend, and Thác Mơ cove."
            ),
            home_landmark_id="bldg_valley_farmhouse_1",
            workplace_landmark_id="bldg_ben_thuyen_pavilion",
            daily_goals=[
                "prepare green-canopy tourist boats at Bến Thuyền",
                "guide visitors across Hồ thủy điện Na Hang to Đền Pác Tạ",
                "coordinate eco-tours at Nhà Văn Hóa Thị Trấn Nà Hang",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=12.5,
                    landmark_id="bldg_ben_thuyen_pavilion",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Preparing sightseeing boats & guiding eco-tourists at Bến Thuyền Marina",
                    emoji="⛵",
                ),
                DailyScheduleBlock(
                    start_hour=12.5,
                    end_hour=16.5,
                    landmark_id="bldg_pac_ta_temple",
                    activity_state=ActivityState.EXPLORING,
                    activity_description="Sharing legends of Cọc Vài Phạ & Núi Pác Tạ with visitors",
                    emoji="🧭",
                ),
                DailyScheduleBlock(
                    start_hour=16.5,
                    end_hour=19.5,
                    landmark_id="bldg_ql279_town_hall",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Coordinating lake safety & eco-tourism schedules at Nhà Văn Hóa",
                    emoji="⚓",
                ),
                DailyScheduleBlock(
                    start_hour=19.5,
                    end_hour=24.0,
                    landmark_id="bldg_valley_farmhouse_1",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Resting by the Sông Gâm valley farmhouse veranda",
                    emoji="🏡",
                ),
            ],
            avatar_color="#34d399",
            appearance=PersonaAppearance3D(
                height_m=2.04,
                height_class="average",
                height_scale=1.00,
                build_type="stocky",
                width_scale=1.34,
                skin_tone="#b57449",
                skin_label="Weathered Sun-Bronzed",
                hair_color="#475569",
                hair_color_label="Salt-and-Pepper Charcoal",
                hair_length="short",
                hair_style="cropped_captain_with_mustache",
                hat_type="captain_non_la",
                hat_color="#e5c99b",
                hat_label="Nón Lá Thuyền Trưởng Lòng Hồ",
                clothing_style="boat_captain_vest",
                primary_cloth_color="#0f766e",
                secondary_cloth_color="#ea580c",
                pants_color="#1e293b",
                shoe_color="#292524",
                outfit_label="Áo Khoác Thuyền Trưởng & Phao Cứu Sinh",
                held_prop_label="Mái Chèo Gỗ Bến Thuyền Na Hang",
                has_glasses=False,
                age_tier="adult",
                gender_presentation="masculine",
                accent_cloth_color="#facc15",
                held_prop="coiled_mooring_rope",
                studio_headgear="skipper_visored_cap",
                studio_attire_style="skipper_life_vest",
                facial_hair="mustache",
                expression="warm_smile",
                initial_spawn_xz=(174.0, 56.0),
                initial_facing_yaw=-0.75,
            ),
        ),
        # 5. Thầy Tâm — Keeper of Đền Pác Tạ & Local Historian
        PersonaIdentity(
            persona_id="thay_tam",
            name="Thầy Tâm",
            age=61,
            occupation="Keeper of Đền Pác Tạ & Local Historian",
            traits=["serene", "wise", "reflective", "kind"],
            backstory=(
                "Historian and custodian of Đền Pác Tạ at the foot of Pác Tạ Mountain, "
                "preserving Tuyên Quang folklore and tending the temple lanterns."
            ),
            home_landmark_id="bldg_pac_ta_temple",
            workplace_landmark_id="bldg_pac_ta_temple",
            daily_goals=[
                "light morning lanterns and incense at Đền Pác Tạ",
                "record local oral history at Nhà Văn Hóa Thị Trấn Nà Hang",
                "stroll along the eastern lakeside promenade",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=11.5,
                    landmark_id="bldg_pac_ta_temple",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Lighting morning incense & tending ancient lanterns at Đền Pác Tạ",
                    emoji="🏮",
                ),
                DailyScheduleBlock(
                    start_hour=11.5,
                    end_hour=15.5,
                    landmark_id="bldg_ql279_town_hall",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Archiving Tuyên Quang & Sông Gâm folklore at Nhà Văn Hóa",
                    emoji="📜",
                ),
                DailyScheduleBlock(
                    start_hour=15.5,
                    end_hour=19.0,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.EXPLORING,
                    activity_description="Strolling the lakeside promenade & observing Voọc mũi hếch on the cliffs",
                    emoji="⛰️",
                ),
                DailyScheduleBlock(
                    start_hour=19.0,
                    end_hour=24.0,
                    landmark_id="bldg_pac_ta_temple",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Evening meditation beneath the illuminated Tam Quan gate of Đền Pác Tạ",
                    emoji="🕯️",
                ),
            ],
            avatar_color="#a78bfa",
            appearance=PersonaAppearance3D(
                height_m=2.16,
                height_class="tall",
                height_scale=1.06,
                build_type="skinny",
                width_scale=0.78,
                skin_tone="#e6ba95",
                skin_label="Warm Sandalwood Beige",
                hair_color="#e2e8f0",
                hair_color_label="Silver-White Elder",
                hair_length="long",
                hair_style="elder_topknot_and_long_beard",
                hat_type="traditional_khan_xep",
                hat_color="#4c1d95",
                hat_label="Khăn Xếp Truyền Thống Đền Pác Tạ",
                clothing_style="temple_ao_dai_robe",
                primary_cloth_color="#5b21b6",
                secondary_cloth_color="#eab308",
                pants_color="#f8fafc",
                shoe_color="#1e1b4b",
                outfit_label="Áo Dài Khăn Đóng Thêu Kim Tuyến Vàng",
                held_prop_label="Gậy Gỗ Đầu Rồng & Đèn Lồng Đỏ",
                has_glasses=True,
                age_tier="elder",
                gender_presentation="masculine",
                accent_cloth_color="#eab308",
                held_prop="dao_drum_beater_bell",
                studio_headgear="dao_ritual_crown",
                studio_attire_style="dao_shaman_ritual_robe",
                glasses_style="round_wire",
                facial_hair="wispy_beard",
                eye_shape="wise_narrow",
                expression="serene",
                initial_spawn_xz=(-234.0, -228.0),
                initial_facing_yaw=0.78,
            ),
        ),
        # 6. Cô Lan — Highland Artisan Baker & Herbal Tea Brewer
        PersonaIdentity(
            persona_id="co_lan",
            name="Cô Lan",
            age=41,
            occupation="Highland Artisan Baker & Herbal Tea Brewer",
            traits=["generous", "early-riser", "meticulous", "cheerful"],
            backstory=(
                "Bakes golden corn pastries (bánh ngô Nà Hang) and brews forest honey tea "
                "at Tiệm Bánh & Trà QL279 near the Sông Gâm valley bridge."
            ),
            home_landmark_id="bldg_tay_stilt_homestay_1",
            workplace_landmark_id="bldg_ql279_bakery_shop",
            daily_goals=[
                "bake fresh bánh ngô and honey bread at Tiệm Bánh & Trà QL279",
                "deliver warm pastries to Na Hang Lakeview Café",
                "gather community news at Nhà Văn Hóa Thị Trấn Nà Hang",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=12.0,
                    landmark_id="bldg_ql279_bakery_shop",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Baking golden Bánh Ngô corn cakes & brewing forest honey tea on QL279",
                    emoji="🥐",
                ),
                DailyScheduleBlock(
                    start_hour=12.0,
                    end_hour=15.5,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.COMMUTING,
                    activity_description="Delivering warm pastries & chatting with Mai at Na Hang Lakeview Café",
                    emoji="🧺",
                ),
                DailyScheduleBlock(
                    start_hour=15.5,
                    end_hour=19.0,
                    landmark_id="bldg_ql279_town_hall",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Sharing herbal tea with neighbors at Nhà Văn Hóa Thị Trấn Nà Hang",
                    emoji="🍵",
                ),
                DailyScheduleBlock(
                    start_hour=19.0,
                    end_hour=24.0,
                    landmark_id="bldg_tay_stilt_homestay_1",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Preparing cornmeal dough for tomorrow's dawn bake at Bản Tày",
                    emoji="🌾",
                ),
            ],
            avatar_color="#fb7185",
            appearance=PersonaAppearance3D(
                height_m=1.78,
                height_class="short",
                height_scale=0.87,
                build_type="plump",
                width_scale=1.36,
                skin_tone="#f0c4a2",
                skin_label="Warm Rosy Peach",
                hair_color="#3e2723",
                hair_color_label="Warm Dark Cocoa",
                hair_length="long",
                hair_style="high_bun_with_tendrils",
                hat_type="baker_kerchief",
                hat_color="#e11d48",
                hat_label="Khăn Buộc Đầu Bếp Bánh Ngô",
                clothing_style="baker_bib_apron",
                primary_cloth_color="#be185d",
                secondary_cloth_color="#fef3c7",
                pants_color="#334155",
                shoe_color="#451a03",
                outfit_label="Áo Bà Ba Hồng Sen & Tạp Dề Bột Bánh",
                held_prop_label="Mâm Tre Bánh Ngô Nướng Vàng",
                has_glasses=False,
                age_tier="adult",
                gender_presentation="feminine",
                accent_cloth_color="#fbbf24",
                held_prop="woven_brocade_basket",
                studio_headgear="khan_cham_tay",
                studio_attire_style="barista_linen_apron",
                expression="cheerful",
                initial_spawn_xz=(-86.0, 228.0),
                initial_facing_yaw=-1.22,
            ),
        ),
        # 7. Em Pà — Red Dao Herbalist & Mountain Forest Forager
        PersonaIdentity(
            persona_id="em_pa",
            name="Em Pà",
            age=19,
            occupation="Red Dao Herbalist & Forest Forager",
            traits=["nimble", "curious", "gentle", "botanical"],
            backstory=(
                "Young Red Dao herbalist who gathers rare medicinal leaves along the "
                "Sông Gâm limestone slopes and shares forest remedies at the village market."
            ),
            home_landmark_id="bldg_valley_farmhouse_1",
            workplace_landmark_id="bldg_ql279_town_hall",
            daily_goals=[
                "forage medicinal forest herbs along the Sông Gâm valley trail",
                "display Red Dao herbal remedies at Nhà Văn Hóa market plaza",
                "watch the Cọn nước bamboo waterwheels along Sông Gâm",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=11.0,
                    landmark_id="bldg_valley_farmhouse_1",
                    activity_state=ActivityState.EXPLORING,
                    activity_description="Foraging rare medicinal leaves & watching Cọn nước waterwheels in Sông Gâm valley",
                    emoji="🌿",
                ),
                DailyScheduleBlock(
                    start_hour=11.0,
                    end_hour=15.5,
                    landmark_id="bldg_ql279_town_hall",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Sharing Red Dao herbal remedies at Nhà Văn Hóa market plaza",
                    emoji="🌺",
                ),
                DailyScheduleBlock(
                    start_hour=15.5,
                    end_hour=19.0,
                    landmark_id="bldg_pac_ta_temple",
                    activity_state=ActivityState.EXPLORING,
                    activity_description="Observing spotted deer & medicinal ferns around Đền Pác Tạ sanctuary",
                    emoji="🦌",
                ),
                DailyScheduleBlock(
                    start_hour=19.0,
                    end_hour=24.0,
                    landmark_id="bldg_valley_farmhouse_1",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Drying forest herbs under the farmhouse eaves",
                    emoji="🏡",
                ),
            ],
            avatar_color="#ef4444",
            appearance=PersonaAppearance3D(
                height_m=1.73,
                height_class="short",
                height_scale=0.85,
                build_type="skinny",
                width_scale=0.74,
                skin_tone="#ce9265",
                skin_label="Sun-Kissed Highland Amber",
                hair_color="#0f172a",
                hair_color_label="Jet Black",
                hair_length="long",
                hair_style="long_twin_braids",
                hat_type="red_dao_headdress",
                hat_color="#dc2626",
                hat_label="Khăn Đỏ Dao Đỏ Đính Bông Len & Chuông Bạc",
                clothing_style="red_dao_embroidered",
                primary_cloth_color="#1e293b",
                secondary_cloth_color="#ef4444",
                pants_color="#0f172a",
                shoe_color="#422006",
                outfit_label="Áo Thêu Dao Đỏ Cổ Đính Bông Len Đỏ",
                held_prop_label="Giỏ Mây Lá Thuốc Rừng Nà Hang",
                has_glasses=False,
                age_tier="youth",
                gender_presentation="feminine",
                accent_cloth_color="#f5e9d3",
                held_prop="bamboo_flute_sao",
                studio_headgear="khan_do_dao_turban",
                studio_attire_style="dao_do_ceremonial_tunic",
                earrings="dao_tassel_stud",
                expression="warm_smile",
                initial_spawn_xz=(-168.0, 122.0),
                initial_facing_yaw=0.85,
            ),
        ),
        # 8. Anh Đạo — Tày Đàn Tính Musician & Lồng Tông Festival Organizer
        PersonaIdentity(
            persona_id="anh_dao",
            name="Anh Đạo",
            age=29,
            occupation="Tày Đàn Tính Musician & Festival Organizer",
            traits=["musical", "poetic", "charismatic", "spirited"],
            backstory=(
                "Master of the two-stringed gourd lute (Đàn Tính) and Hát Then folk songs, "
                "performing by the Cây Còn festival pole and lakeside promenade."
            ),
            home_landmark_id="bldg_tay_stilt_homestay_2",
            workplace_landmark_id="bldg_ben_thuyen_pavilion",
            daily_goals=[
                "perform Hát Then melodies on the Đàn Tính at Bến Thuyền plaza",
                "rehearse Lồng Tông festival songs near Cây Còn",
                "compose evening ballads overlooking Hồ thủy điện Na Hang",
            ],
            daily_schedule=[
                DailyScheduleBlock(
                    start_hour=5.5,
                    end_hour=11.5,
                    landmark_id="bldg_ben_thuyen_pavilion",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Playing Hát Then melodies on the Đàn Tính gourd lute near Cây Còn at Bến Thuyền",
                    emoji="🪕",
                ),
                DailyScheduleBlock(
                    start_hour=11.5,
                    end_hour=15.5,
                    landmark_id="bldg_lakeview_cafe",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Performing acoustic highland ballads beside the Carp-Dragon monument",
                    emoji="🎶",
                ),
                DailyScheduleBlock(
                    start_hour=15.5,
                    end_hour=19.0,
                    landmark_id="bldg_ql279_town_hall",
                    activity_state=ActivityState.ROUTINE,
                    activity_description="Rehearsing Lồng Tông festival songs at Nhà Văn Hóa plaza",
                    emoji="🎏",
                ),
                DailyScheduleBlock(
                    start_hour=19.0,
                    end_hour=24.0,
                    landmark_id="bldg_tay_stilt_homestay_2",
                    activity_state=ActivityState.SOCIALIZING,
                    activity_description="Singing nocturnal Hát Then folk songs by firefly light at Bản Tày",
                    emoji="🌙",
                ),
            ],
            avatar_color="#8b5cf6",
            appearance=PersonaAppearance3D(
                height_m=2.14,
                height_class="tall",
                height_scale=1.05,
                build_type="slender",
                width_scale=0.88,
                skin_tone="#c8895c",
                skin_label="Warm Copper Tan",
                hair_color="#3b2314",
                hair_color_label="Deep Chestnut Brown",
                hair_length="medium",
                hair_style="ponytail_with_headband",
                hat_type="tay_bamboo_hat",
                hat_color="#d97706",
                hat_label="Nón Tre Đan Vùng Cao & Dải Thổ Cẩm",
                clothing_style="tay_brocade_musician",
                primary_cloth_color="#312e81",
                secondary_cloth_color="#c084fc",
                pants_color="#1e1b4b",
                shoe_color="#27272a",
                outfit_label="Áo Chàm Nghệ Nhân Đàn Tính Viền Thổ Cẩm Tím",
                held_prop_label="Đàn Tính Bầu Hồ Lô 2 Dây",
                has_glasses=False,
                age_tier="adult",
                gender_presentation="masculine",
                accent_cloth_color="#e2b24a",
                held_prop="dan_tinh_lute",
                studio_headgear="conical_non_la",
                studio_attire_style="tay_cham_indigo_tunic",
                craft_artisan_role="tay_hat_then_singer",
                expression="cheerful",
                initial_spawn_xz=(198.0, 74.0),
                initial_facing_yaw=-1.10,
            ),
        ),
    ]
    for idx_p, prof in enumerate(profiles):
        anchor = world.landmarks.get(prof.workplace_landmark_id) or world.landmarks.get(
            prof.home_landmark_id
        )
        if anchor is not None and prof.appearance is not None:
            ax, az = anchor.access_road_xz
            ang = idx_p * 0.85
            prof.appearance.initial_spawn_xz = (
                round(ax + math.cos(ang) * 3.2, 2),
                round(az + math.sin(ang) * 3.2, 2),
            )
            prof.appearance.initial_facing_yaw = round(anchor.yaw, 3)

    return [
        PersonaAgent(
            identity=prof,
            world=world,
            cadence_config=cadence_config,
        )
        for prof in profiles
    ]
