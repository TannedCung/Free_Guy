"""
Strongly-typed Pydantic v2 data models for the Free Guy 2 Core Persona Library.
Replaces legacy untyped JSON dictionaries and 2D tile coordinates with:
- 3D world-space vectors (x, y, z) on the Hồ thủy điện Na Hang (996X+4RX, QL279) terrain-integrated road map (`ROAD_SURFACE_OFFSET = 0.0m`)
- 7-dimension Phase 2.7 character appearance rigs (`PersonaAppearance3D`)
- Phase 2.8 Diurnal Day/Night (`DiurnalPhase`) & 12-Weather (`WeatherCondition`) atmospheric state vectors (`EnvironmentState3D`)
- 10 Ecological Fauna Habitat Zones (`EcologicalZone3D`) with live multi-waypoint routes
- Adaptive retrieval cadence telemetry (`RetrievalCadenceConfig`) synced with the 5-minute (`300s`) map refresh rate
"""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Dict, List, Literal, Optional, Tuple
from uuid import uuid4

from pydantic import BaseModel, Field


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ActivityState(str, Enum):
    """High-level cognitive/activity mode that governs a persona's memory retrieval frequency."""

    SLEEPING = "sleeping"
    ROUTINE = "routine"
    COMMUTING = "commuting"
    EXPLORING = "exploring"
    SOCIALIZING = "socializing"
    REACTING = "reacting"


class MemoryNodeType(str, Enum):
    EVENT = "event"
    THOUGHT = "thought"
    CHAT = "chat"


class DiurnalPhase(str, Enum):
    """Phase 2.8 diurnal presets across the 24-hour solar/lunar orbital cycle."""

    DAWN = "dawn"
    DAY = "day"
    SUNSET = "sunset"
    NIGHT = "night"


class WeatherCondition(str, Enum):
    """Phase 2.8 12 atmospheric weather states."""

    CLEAR = "clear"
    SHINY = "shiny"
    CLOUDY = "cloudy"
    WINDY = "windy"
    MISTY = "misty"
    DRIZZLING = "drizzling"
    RAIN = "rain"
    SHOWERING = "showering"
    THUNDERY = "thundery"
    THUNDERSTORM = "thunderstorm"
    SNOWY = "snowy"
    BLIZZARD = "blizzard"


HeightClass3D = Literal["child", "short", "average", "tall"]
BuildType3D = Literal["skinny", "slender", "athletic", "stocky", "plump"]
AgeTier3D = Literal["child", "youth", "adult", "elder"]
GenderPresentation3D = Literal["feminine", "masculine", "neutral"]
HairLength3D = Literal["short", "medium", "long"]
HairStyle3D = Literal[
    # Legacy Phase 2.7 / world3d values (100% backward-compatible)
    "long_twin_braids",
    "wavy_bob",
    "high_bun_with_tendrils",
    "short_side_part",
    "cropped_captain_with_mustache",
    "elder_topknot_and_long_beard",
    "ponytail_with_headband",
    # Consolidated Character Studio & Unity 6 Humanoid values
    "tay_chignon_bun",
    "short_parted",
    "cropped_neat",
    "braided_pigtails",
    "windswept_fringe",
    "dao_shaved_forehead",
    "elder_silver_bun",
    "long_indigo_braid",
    "bun",
]
HatType3D = Literal[
    "none",
    # Consolidated Na Hang Tày & Red Dao + Occupational Headgear
    "khan_do_dao_turban",
    "dao_ritual_crown",
    "khan_cham_tay",
    "conical_non_la",
    "non_la_conical",
    "engineer_helmet",
    "evn_hard_hat",
    "skipper_visored_cap",
    "sun_hat",
    "canvas_sun_hat",
    "tay_headscarf",
    # Legacy Phase 2.7 / world3d values (100% backward-compatible)
    "tay_indigo_headscarf",
    "engineer_hard_hat",
    "artist_beret",
    "captain_non_la",
    "traditional_khan_xep",
    "baker_kerchief",
    "red_dao_headdress",
    "tay_bamboo_hat",
]
ClothingStyle3D = Literal[
    # Consolidated Na Hang Tày & Red Dao + Occupational Attire Styles
    "tay_cham_indigo_tunic",
    "dao_do_ceremonial_tunic",
    "dao_shaman_ritual_robe",
    "shan_tea_harvester_tunic",
    "evn_inspector_vest",
    "hv_grid_coveralls",
    "barista_linen_apron",
    "river_fisher_shirt",
    "skipper_life_vest",
    "plein_air_smock",
    "school_scarf_uniform",
    # Legacy Phase 2.7 / world3d values (100% backward-compatible)
    "tay_indigo_tunic",
    "hydro_engineer_vest",
    "barista_apron_blouse",
    "boat_captain_vest",
    "temple_ao_dai_robe",
    "baker_bib_apron",
    "red_dao_embroidered",
    "tay_brocade_musician",
]
HeldProp3D = Literal[
    "none",
    # Consolidated Character Studio & Unity 6 Cultural/Occupational Held & Worn Props
    "dan_tinh_lute",
    "shan_tea_gui_basket",
    "bamboo_flute_sao",
    "phin_coffee_tray",
    "dam_clipboard_gauge",
    "woven_brocade_basket",
    "hv_insulated_meter",
    "bamboo_fish_trap",
    "coiled_mooring_rope",
    "plein_air_sketchbook",
    "school_satchel_pinwheel",
    "bamboo_wine_ladle",
    "dao_drum_beater_bell",
    "loom_shuttle_beater",
    "forging_tongs_hammer",
    "tea_roasting_paddle",
    # Legacy socket aliases
    "clipboard",
    "tea_basket",
    "fishing_net",
    "bamboo_pole",
    "lantern",
    "camera",
]
CraftArtisanRole3D = Literal[
    "tay_hat_then_singer",
    "tay_ruou_distiller",
    "tay_brocade_weaver",
    "dao_ritual_drummer",
    "shan_tea_roaster",
    "buffalo_flute_child",
    "tay_dao_blacksmith",
]
CharacterActivityPose3D = Literal[
    "locomotion",
    "conversing",
    "waving",
    "inspecting_clipboard",
    "serving_phin_coffee",
    "fishing_trap",
    "sketching_easel",
    "playing_flute",
    "playing_dan_tinh",
    "weaving_loom",
    "distilling_wine",
    "drumming_ritual",
    "roasting_tea",
    "forging_iron",
    "riding_scooter",
    "seated_rest",
]
FacialExpression3D = Literal["warm_smile", "focused", "cheerful", "serene"]
GlassesStyle3D = Literal["round_wire", "safety_clear", "none"]
FacialHairStyle3D = Literal["wispy_beard", "mustache", "none"]
EyeShape3D = Literal["round_warm", "almond_gentle", "wise_narrow", "bright_child"]
BrowArch3D = Literal["soft_arch", "determined", "kind_droop"]
NoseProfile3D = Literal["button", "straight_bridge", "broad_warm"]
EarringStyle3D = Literal["silver_hoop", "dao_tassel_stud", "none"]


_CANONICAL_HEADGEAR_MAP: Dict[str, HatType3D] = {
    "none": "none",
    "khan_do_dao_turban": "khan_do_dao_turban",
    "red_dao_headdress": "khan_do_dao_turban",
    "dao_ritual_crown": "dao_ritual_crown",
    "traditional_khan_xep": "dao_ritual_crown",
    "khan_cham_tay": "khan_cham_tay",
    "tay_indigo_headscarf": "khan_cham_tay",
    "tay_headscarf": "khan_cham_tay",
    "baker_kerchief": "khan_cham_tay",
    "conical_non_la": "conical_non_la",
    "non_la_conical": "conical_non_la",
    "captain_non_la": "conical_non_la",
    "tay_bamboo_hat": "conical_non_la",
    "engineer_helmet": "engineer_helmet",
    "evn_hard_hat": "engineer_helmet",
    "engineer_hard_hat": "engineer_helmet",
    "skipper_visored_cap": "skipper_visored_cap",
    "sun_hat": "sun_hat",
    "canvas_sun_hat": "sun_hat",
    "artist_beret": "sun_hat",
}

_CANONICAL_ATTIRE_MAP: Dict[str, ClothingStyle3D] = {
    "tay_cham_indigo_tunic": "tay_cham_indigo_tunic",
    "tay_indigo_tunic": "tay_cham_indigo_tunic",
    "tay_brocade_musician": "tay_cham_indigo_tunic",
    "dao_do_ceremonial_tunic": "dao_do_ceremonial_tunic",
    "red_dao_embroidered": "dao_do_ceremonial_tunic",
    "dao_shaman_ritual_robe": "dao_shaman_ritual_robe",
    "temple_ao_dai_robe": "dao_shaman_ritual_robe",
    "shan_tea_harvester_tunic": "shan_tea_harvester_tunic",
    "evn_inspector_vest": "evn_inspector_vest",
    "hydro_engineer_vest": "evn_inspector_vest",
    "hv_grid_coveralls": "hv_grid_coveralls",
    "barista_linen_apron": "barista_linen_apron",
    "barista_apron_blouse": "barista_linen_apron",
    "baker_bib_apron": "barista_linen_apron",
    "river_fisher_shirt": "river_fisher_shirt",
    "skipper_life_vest": "skipper_life_vest",
    "boat_captain_vest": "skipper_life_vest",
    "plein_air_smock": "plein_air_smock",
    "school_scarf_uniform": "school_scarf_uniform",
}

_BUILD_SCALAR_MAP: Dict[str, float] = {
    "skinny": -0.68,
    "slender": -0.35,
    "athletic": 0.12,
    "stocky": 0.58,
    "plump": 0.85,
}


def infer_held_prop_from_label(label: str) -> HeldProp3D:
    lower = (label or "").lower()
    if not lower or lower == "none":
        return "none"
    if "đàn tính" in lower or "dan tinh" in lower or "lute" in lower:
        return "dan_tinh_lute"
    if "gùi" in lower or "shan tuyết" in lower or "tea" in lower or "trà" in lower:
        return "shan_tea_gui_basket"
    if "sáo" in lower or "flute" in lower:
        return "bamboo_flute_sao"
    if (
        "cà phê" in lower
        or "coffee" in lower
        or "phin" in lower
        or "ấm cổ ngỗng" in lower
    ):
        return "phin_coffee_tray"
    if "bảng kẹp" in lower or "clipboard" in lower or "hồ sơ" in lower:
        return "dam_clipboard_gauge"
    if "đèn lồng" in lower or "chuông" in lower or "trống" in lower or "drum" in lower:
        return "dao_drum_beater_bell"
    if (
        "mái chèo" in lower
        or "dây neo" in lower
        or "mooring" in lower
        or "oar" in lower
    ):
        return "coiled_mooring_rope"
    if (
        "phác thảo" in lower
        or "sketch" in lower
        or "ống nhòm" in lower
        or "bản đồ" in lower
    ):
        return "plein_air_sketchbook"
    if "rượu" in lower or "wine" in lower or "ladle" in lower:
        return "bamboo_wine_ladle"
    if "khung cửi" in lower or "shuttle" in lower or "loom" in lower:
        return "loom_shuttle_beater"
    if "rèn" in lower or "búa" in lower or "forging" in lower:
        return "forging_tongs_hammer"
    if "sao chè" in lower or "roasting paddle" in lower:
        return "tea_roasting_paddle"
    if "cá" in lower or "fish" in lower or "lờ tre" in lower:
        return "bamboo_fish_trap"
    if "giỏ" in lower or "mâm" in lower or "mẹt" in lower or "basket" in lower:
        return "woven_brocade_basket"
    return "none"


class PersonaAppearance3D(BaseModel):
    """
    Consolidated 7D+ Studio Ghibli / Nintendo + Nà Hang Tày–Dao Cultural Character Rig Schema.
    Shared 1:1 across FastAPI v2 (`backend/persona/`), Three.js Character Studio
    (`CharacterStudioContracts.ts`), and Unity 6 URP (`PersonaAppearancePayload` /
    `CharacterAppearanceBinder.cs`), with 100% backward compatibility.
    """

    height_m: float = Field(ge=1.05, le=2.5)
    height_class: HeightClass3D
    height_scale: float = Field(ge=0.68, le=1.25)
    build_type: BuildType3D
    width_scale: float = Field(ge=0.65, le=1.50)
    skin_tone: str
    skin_label: str = "Warm Highland Ivory"
    hair_color: str
    hair_color_label: str = "Raven Black"
    hair_length: HairLength3D = "medium"
    hair_style: HairStyle3D
    hat_type: HatType3D
    hat_color: str
    hat_label: str = ""
    clothing_style: ClothingStyle3D
    primary_cloth_color: str
    secondary_cloth_color: str
    pants_color: str
    shoe_color: str
    outfit_label: str = ""
    held_prop_label: str = ""
    has_glasses: bool = False
    initial_spawn_xz: Tuple[float, float] = (0.0, 0.0)
    initial_facing_yaw: float = 0.0

    # Consolidated Character Studio & Unity 6 Humanoid 7D+ fields
    age_tier: AgeTier3D = "adult"
    gender_presentation: GenderPresentation3D = "neutral"
    body_build: float = Field(default=0.0, ge=-1.0, le=1.0)
    accent_cloth_color: str = ""
    held_prop: HeldProp3D = "none"
    hand_prop: HeldProp3D = "none"
    studio_headgear: HatType3D = "none"
    studio_attire_style: ClothingStyle3D = "tay_cham_indigo_tunic"
    outfit_set: str = ""
    skin_tone_hex: str = ""
    hair_color_hex: str = ""
    primary_cloth_hex: str = ""
    accent_cloth_hex: str = ""
    iris_color: str = "#35241b"
    blush_color: str = "#e48c80"
    expression: FacialExpression3D = "warm_smile"
    glasses_style: GlassesStyle3D = "none"
    facial_hair: FacialHairStyle3D = "none"
    eye_shape: EyeShape3D = "round_warm"
    brow_arch: BrowArch3D = "soft_arch"
    nose_profile: NoseProfile3D = "button"
    earrings: EarringStyle3D = "none"
    craft_artisan_role: Optional[CraftArtisanRole3D] = None

    def model_post_init(self, __context: object) -> None:
        if abs(self.body_build) < 1e-6:
            self.body_build = _BUILD_SCALAR_MAP.get(self.build_type, 0.0)
        if not self.accent_cloth_color:
            self.accent_cloth_color = self.secondary_cloth_color
        if self.studio_headgear == "none" and self.hat_type != "none":
            self.studio_headgear = _CANONICAL_HEADGEAR_MAP.get(
                self.hat_type, self.hat_type
            )
        canonical_attire = _CANONICAL_ATTIRE_MAP.get(
            self.clothing_style, self.clothing_style
        )
        if (
            self.studio_attire_style == "tay_cham_indigo_tunic"
            and canonical_attire != "tay_cham_indigo_tunic"
        ):
            self.studio_attire_style = canonical_attire
        if not self.outfit_set:
            self.outfit_set = self.studio_attire_style
        if self.held_prop == "none" and self.hand_prop != "none":
            self.held_prop = self.hand_prop
        elif self.held_prop == "none" and self.held_prop_label:
            self.held_prop = infer_held_prop_from_label(self.held_prop_label)
        self.hand_prop = self.held_prop
        if not self.skin_tone_hex:
            self.skin_tone_hex = self.skin_tone
        if not self.hair_color_hex:
            self.hair_color_hex = self.hair_color
        if not self.primary_cloth_hex:
            self.primary_cloth_hex = self.primary_cloth_color
        if not self.accent_cloth_hex:
            self.accent_cloth_hex = self.accent_cloth_color
        if self.has_glasses and self.glasses_style == "none":
            self.glasses_style = "round_wire"


class EnvironmentState3D(BaseModel):
    """
    Phase 2.8 Diurnal Day/Night & 12-Weather Atmospheric State shared between
    the backend `SimulationEngine` and the Three.js `SkyAndLighting` system.
    """

    time_of_day_hours: float = Field(default=10.3, ge=0.0, le=24.0)
    diurnal_phase: DiurnalPhase = DiurnalPhase.DAY
    current_weather: WeatherCondition = WeatherCondition.SHINY
    weather: WeatherCondition = WeatherCondition.SHINY
    previous_weather: WeatherCondition = WeatherCondition.SHINY
    transition_progress: float = Field(default=1.0, ge=0.0, le=1.0)
    is_transitioning: bool = False
    temperature_c: float = 25.0
    wind_speed_mps: float = 2.5
    visibility_m: float = 1000.0
    wind_multiplier: float = Field(default=1.0, ge=0.5, le=4.0)
    wave_multiplier: float = Field(default=1.0, ge=0.5, le=3.5)
    rain_intensity: float = Field(default=0.0, ge=0.0, le=1.0)
    snow_intensity: float = Field(default=0.0, ge=0.0, le=1.0)
    wetness: float = Field(default=0.0, ge=0.0, le=1.0)
    snow_frost: float = Field(default=0.0, ge=0.0, le=1.0)
    visibility_radius_m: float = Field(default=95.0, ge=25.0, le=150.0)
    is_sheltering_weather: bool = False
    scenic_phenomenon: Optional[str] = None

    def model_post_init(self, __context: object) -> None:
        if (
            self.weather != WeatherCondition.SHINY
            and self.current_weather == WeatherCondition.SHINY
        ):
            self.current_weather = self.weather
        elif (
            self.current_weather != WeatherCondition.SHINY
            and self.weather == WeatherCondition.SHINY
        ):
            self.weather = self.current_weather
        self.is_sheltering_weather = self.weather in (
            WeatherCondition.THUNDERSTORM,
            WeatherCondition.BLIZZARD,
        )


class EcologicalZone3D(BaseModel):
    """
    Represents one of the 10 collective local fauna habitats on the 3D Na Hang map
    (water buffaloes, spotted deer, highland horses, mountain goats, Tonkin snub-nosed monkeys,
    wading egrets, soaring bird flocks, swimming ducks, golden carp schools, butterfly swarms).
    """

    zone_id: str
    species_name: str
    vietnamese_name: str
    collective_noun: str
    habitat_type: str
    prefab_key: str = ""
    count: int
    center_x: float
    center_y: float
    center_z: float
    patrol_radius_m: float
    route_waypoints_xz: List[Tuple[float, float]] = Field(default_factory=list)
    speed_m_per_s: float = 3.5
    current_x: float = 0.0
    current_y: float = 0.0
    current_z: float = 0.0
    heading_yaw: float = 0.0
    poignancy: float = 6.4

    @property
    def species(self) -> str:
        return self.species_name.lower().replace(" ", "_")

    @property
    def species_label(self) -> str:
        return f"{self.species_name} ({self.vietnamese_name})"

    @property
    def behavior_summary(self) -> str:
        return f"moving in a {self.collective_noun} across their {self.habitat_type} habitat"


class Waypoint3D(BaseModel):
    """A 3D navigation waypoint on the Na Hang terrain-integrated road/bridge/dam surface."""

    x: float
    y: float
    z: float
    landmark_id: Optional[str] = None
    road_id: Optional[str] = None


class RetrievalCadenceConfig(BaseModel):
    """
    Configures how frequently each persona queries its AssociativeMemory relative to
    the global 3D map refresh cycle (`map_refresh_interval_s`, default 300s / 5 minutes).
    """

    map_refresh_interval_s: float = Field(default=300.0, ge=5.0)
    state_multipliers: Dict[ActivityState, float] = Field(
        default_factory=lambda: {
            ActivityState.SLEEPING: 3.0,  # 900s (every 15 mins when sleeping)
            ActivityState.ROUTINE: 1.0,  # 300s (1:1 sync with 5-min global map refresh)
            ActivityState.COMMUTING: 0.5,  # 150s (twice per 5-min cycle while walking QL279)
            ActivityState.EXPLORING: 0.4,  # 120s (active sightseeing around Na Hang lake)
            ActivityState.SOCIALIZING: 0.2,  # 60s (rapid retrieval during conversations)
            ActivityState.REACTING: 0.1,  # 30s (immediate high-salience interrupt mode)
        }
    )
    high_salience_threshold: float = Field(default=7.5, ge=1.0, le=10.0)
    min_interval_s: float = Field(default=15.0, ge=1.0)

    def compute_interval_s(
        self,
        activity_state: ActivityState,
        max_perceived_poignancy: float = 0.0,
    ) -> float:
        """
        Computes the persona's adaptive retrieval interval (in seconds) based on
        their current activity state and the salience (poignancy) of perceived events.
        """
        if max_perceived_poignancy >= self.high_salience_threshold:
            mult = self.state_multipliers[ActivityState.REACTING]
        else:
            mult = self.state_multipliers.get(activity_state, 1.0)
            if max_perceived_poignancy >= 5.5:
                salience_boost = min(0.4, (max_perceived_poignancy - 5.0) * 0.1)
                mult = max(0.1, mult * (1.0 - salience_boost))

        return max(self.min_interval_s, round(self.map_refresh_interval_s * mult, 2))


class PerceivedEvent(BaseModel):
    """A spatial event perceived within the persona's 3D vision radius on the Na Hang map."""

    event_id: str = Field(default_factory=lambda: f"evt_{uuid4().hex[:10]}")
    subject: str
    predicate: str
    obj: str
    description: str
    x: float
    y: float
    z: float
    landmark_id: Optional[str] = None
    poignancy: float = Field(default=4.0, ge=1.0, le=10.0)
    keywords: List[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utc_now)


class MemoryNode(BaseModel):
    """A single node in the persona's long-term AssociativeMemory stream."""

    node_id: str = Field(default_factory=lambda: f"mem_{uuid4().hex[:10]}")
    node_type: MemoryNodeType
    depth: int = 0
    created_at: datetime = Field(default_factory=utc_now)
    last_accessed_at: datetime = Field(default_factory=utc_now)
    expiration_at: Optional[datetime] = None
    subject: str
    predicate: str
    obj: str
    description: str
    poignancy: float = Field(default=5.0, ge=1.0, le=10.0)
    keywords: List[str] = Field(default_factory=list)
    embedding: List[float] = Field(default_factory=list)
    evidence_ids: List[str] = Field(default_factory=list)
    landmark_id: Optional[str] = None
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0


class RetrievalResult(BaseModel):
    """Structured output from a hybrid associative memory retrieval pass."""

    query: str
    retrieved_nodes: List[MemoryNode] = Field(default_factory=list)
    scores_by_id: Dict[str, float] = Field(default_factory=dict)
    component_scores_by_id: Dict[str, Dict[str, float]] = Field(default_factory=dict)
    retrieval_latency_ms: float = 0.0
    cadence_seconds: float = 300.0
    activity_state: ActivityState = ActivityState.ROUTINE


class ActionPlan(BaseModel):
    """Single-pass structured action plan targeting a 3D Na Hang landmark."""

    action_id: str = Field(default_factory=lambda: f"act_{uuid4().hex[:8]}")
    activity_state: ActivityState = ActivityState.ROUTINE
    target_landmark_id: str
    target_landmark_name: str
    emoji: str = "🚶"
    status_description: str
    duration_minutes: int = Field(default=15, ge=5, le=240)
    waypoints_3d: List[Waypoint3D] = Field(default_factory=list)
    reasoning: str = ""
    weather_adapted: bool = False


class DialogueTurn(BaseModel):
    """A single structured utterance in an inter-persona conversation."""

    speaker_id: str
    speaker_name: str
    listener_id: str
    listener_name: str
    utterance: str
    emotion: str = "warm"
    thought: str = ""
    landmark_id: Optional[str] = None
    weather_context: Optional[str] = None
    timestamp: datetime = Field(default_factory=utc_now)


class ReflectionInsight(BaseModel):
    """A high-level synthesized thought produced during persona reflection."""

    insight: str
    poignancy: float = Field(default=7.5, ge=1.0, le=10.0)
    keywords: List[str] = Field(default_factory=list)
    evidence_node_ids: List[str] = Field(default_factory=list)
    depth: int = 1


class DailyScheduleBlock(BaseModel):
    """Diurnal routine block mapping time-of-day hours to a preferred landmark & activity."""

    start_hour: float = Field(ge=0.0, le=24.0)
    end_hour: float = Field(ge=0.0, le=24.0)
    landmark_id: str
    activity_state: ActivityState
    activity_description: str
    emoji: str = "🌿"


class PersonaIdentity(BaseModel):
    """Immutable/core identity profile for a Free Guy 2 generative agent."""

    persona_id: str
    name: str
    age: int
    occupation: str
    traits: List[str]
    backstory: str
    home_landmark_id: str
    workplace_landmark_id: str
    daily_goals: List[str] = Field(default_factory=list)
    daily_schedule: List[DailyScheduleBlock] = Field(default_factory=list)
    avatar_color: str = "#34d399"
    appearance: Optional[PersonaAppearance3D] = None

    @property
    def schedule(self) -> List[DailyScheduleBlock]:
        return self.daily_schedule


class PersonaState(BaseModel):
    """Live serializable 3D spatial & cognitive state of a PersonaAgent."""

    identity: PersonaIdentity
    current_x: float
    current_y: float
    current_z: float
    facing_yaw: float = 0.0
    tile_x: int = 70
    tile_y: int = 50
    is_player_controlled: bool = False
    current_landmark_id: str
    current_landmark_name: str = ""
    activity_state: ActivityState = ActivityState.ROUTINE
    current_action: str = "Exploring Hồ thủy điện Na Hang"
    current_emoji: str = "🌿"
    target_landmark_id: Optional[str] = None
    waypoints_3d: List[Waypoint3D] = Field(default_factory=list)
    retrieval_cadence_s: float = 300.0
    last_retrieval_at: datetime = Field(default_factory=utc_now)
    next_retrieval_at: datetime = Field(default_factory=utc_now)
    retrieval_count: int = 0
    reflection_count: int = 0
    recent_memories: List[str] = Field(default_factory=list)
    recent_reflections: List[str] = Field(default_factory=list)
    active_dialogue: List[DialogueTurn] = Field(default_factory=list)
    relationships: Dict[str, float] = Field(default_factory=dict)

    # Unity 6 JsonUtility flat WebSocket sync mirror fields (auto-populated from identity & pose)
    persona_id: str = ""
    name: str = ""
    occupation: str = ""
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0
    yaw_rad: float = 0.0
    speed_m_per_s: float = 0.0
    current_activity: str = ""
    pronunciatio: str = ""
    chatting_with: str = ""
    latest_utterance: str = ""
    activity_pose: CharacterActivityPose3D = "locomotion"
    appearance: Optional[PersonaAppearance3D] = None

    def model_post_init(self, __context: object) -> None:
        if not self.persona_id:
            self.persona_id = self.identity.persona_id
        if not self.name:
            self.name = self.identity.name
        if not self.occupation:
            self.occupation = self.identity.occupation
        if abs(self.x) < 1e-6 and abs(self.current_x) >= 1e-6:
            self.x = self.current_x
        if abs(self.y) < 1e-6 and abs(self.current_y) >= 1e-6:
            self.y = self.current_y
        if abs(self.z) < 1e-6 and abs(self.current_z) >= 1e-6:
            self.z = self.current_z
        if abs(self.yaw_rad) < 1e-6 and abs(self.facing_yaw) >= 1e-6:
            self.yaw_rad = self.facing_yaw
        if (
            self.speed_m_per_s <= 0.0
            and self.waypoints_3d
            and not self.is_player_controlled
        ):
            self.speed_m_per_s = 3.6
        if not self.current_activity:
            self.current_activity = self.current_action
        if not self.pronunciatio:
            self.pronunciatio = self.current_emoji
        if self.active_dialogue and not self.latest_utterance:
            last_turn = self.active_dialogue[-1]
            self.latest_utterance = last_turn.utterance
            self.chatting_with = (
                last_turn.listener_id
                if last_turn.speaker_id == self.identity.persona_id
                else last_turn.speaker_id
            )
        if self.appearance is None and self.identity.appearance is not None:
            self.appearance = self.identity.appearance
