"""Pydantic v2 contracts for GIS-to-Unity Region Specs and `world_vectors.json`.

Designed so:
  1. `tools/gis_to_unity/compile_region.py` validates & writes `world_vectors.json`
  2. `backend/persona/spatial_world.py` loads `world_vectors.json` directly
  3. Unity C#'s `JsonUtility` / `Newtonsoft.Json` (`WorldManifestModels.cs`) deserializes
     the exact same camelCase/snake_case-clean JSON structure with zero dynamic dicts.
"""

from __future__ import annotations

from typing import Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, Field


class WarpAxisSpec(BaseModel):
    rc: float = 0.0
    s_inner: float = 1.0
    s_outer: float = 1.0
    knee_m: float = 350.0
    offset_m: float = 0.0


class HydraulicDatumsManifest(BaseModel):
    dam_crest_y: float = 96.5
    reservoir_water_y: float = 92.0
    spillway_weir_y: float = 89.5
    tailrace_water_y: float = 42.0
    road_surface_offset_m: float = 0.0


class GeoMetaManifest(BaseModel):
    slug: str
    title: str
    coordinate_system: Literal["unity_left_handed_y_up"] = "unity_left_handed_y_up"
    axes_convention: str = "+X East (m), +Y Up (m), +Z North (m); yaw 0 rad = +Z North, +pi/2 = +X East"
    projection_mode: Literal["tanh_diorama", "metric_1to1"] = "tanh_diorama"
    center_lat: float
    center_lon: float
    real_width_m: float
    real_depth_m: float
    skirt_width_m: float
    skirt_depth_m: float
    world_width_m: float
    world_depth_m: float
    skirt_world_width_m: float
    skirt_world_depth_m: float
    m_per_deg_lat: float
    m_per_deg_lon: float
    warp_x: WarpAxisSpec
    warp_z: WarpAxisSpec
    core_heightmap_res: int = 513
    skirt_heightmap_res: int = 257
    elev_min_m: float
    elev_max_m: float
    elev_span_m: float
    skirt_elev_min_m: float
    skirt_elev_max_m: float


class RoadDeckSpanManifest(BaseModel):
    id: str
    from_station_m: float
    to_station_m: float
    start_deck_y: float
    end_deck_y: float


class SplineKnot3D(BaseModel):
    x: float
    y: float
    z: float
    on_deck: bool = False
    station_m: float = 0.0


class RoadSplineManifest(BaseModel):
    id: str
    name: str
    road_class: Literal["highway", "crest", "access", "secondary", "footpath"]
    width_m: float
    flat_half_w: float
    shoulder_blend_m: float
    total_length_m: float
    knots: List[SplineKnot3D]
    deck_spans: List[RoadDeckSpanManifest] = Field(default_factory=list)


class RiverSplineManifest(BaseModel):
    id: str
    name: str
    water_kind: Literal["reservoir", "tailrace_river", "spillway_chute"]
    surface_y: float
    mean_width_m: float
    knots: List[SplineKnot3D]


class SpillwayStationManifest(BaseModel):
    station_m: float
    x: float
    y: float
    z: float
    width_m: float
    aeration: float


class SpillwayProfileManifest(BaseModel):
    weir_center_xz: Tuple[float, float]
    chute_end_xz: Tuple[float, float]
    plunge_pool_center_xz: Tuple[float, float]
    tailrace_merge_xz: Tuple[float, float]
    flow_dir_xz: Tuple[float, float]
    weir_axis_dir_xz: Tuple[float, float]
    chute_length_m: float
    weir_width_m: float
    chute_end_width_m: float
    stations: List[SpillwayStationManifest]


class HillsideTerraceManifest(BaseModel):
    id: str
    label: str
    center_x: float
    center_z: float
    yaw_rad: float
    half_width_m: float
    half_depth_m: float
    blend_width_m: float
    target_y: float


class LandmarkAnchorManifest(BaseModel):
    id: str
    legacy_aliases: List[str] = Field(default_factory=list)
    real_world_name: str
    category: str
    role: str
    prefab_key: str
    seating_mode: Literal["terrain", "reservoir_water", "tailrace_water"] = "terrain"
    x: float
    y: float
    z: float
    yaw_rad: float
    footprint_m: Tuple[float, float]
    skirt_depth_m: float = 4.5
    real_xz: Tuple[float, float]
    access_xz: Tuple[float, float]
    affordances: List[str] = Field(default_factory=list)
    notes: str = ""


class BuildingFootprintManifest(BaseModel):
    osm_id: int
    name: Optional[str] = None
    building_tag: str = "yes"
    center_x: float
    center_y: float
    center_z: float
    yaw_rad: float
    width_m: float
    depth_m: float
    prefab_variant: str = "tay_stilt_house_thatch"
    polygon_xz: List[Tuple[float, float]] = Field(default_factory=list)


class KineticCorridorManifest(BaseModel):
    id: str
    name: str
    focal_zone: str
    closed: bool = False
    fillet_radius_m: float = 4.0
    lane_offset_m: float = 1.4
    default_speed_mps: float = 1.3
    knots: List[SplineKnot3D]


class EcologicalZoneManifest(BaseModel):
    zone_id: str
    species_name: str
    vietnamese_name: str
    collective_noun: str
    habitat_type: str
    prefab_key: str
    count: int
    center_x: float
    center_y: float
    center_z: float
    patrol_radius_m: float
    speed_m_per_s: float
    poignancy: float
    route_waypoints_xz: List[Tuple[float, float]]


class CameraPresetManifest(BaseModel):
    id: str
    key_label: str
    short_label: str
    pos_xyz: Tuple[float, float, float]
    target_xyz: Tuple[float, float, float]


class NavNodeManifest(BaseModel):
    node_id: str
    x: float
    y: float
    z: float
    road_id: Optional[str] = None
    landmark_id: Optional[str] = None


class NavEdgeManifest(BaseModel):
    from_id: str
    to_id: str
    cost_m: float


class NavGraphManifest(BaseModel):
    nodes: List[NavNodeManifest]
    edges: List[NavEdgeManifest]


class SharedWindFieldSpec(BaseModel):
    warpSpatialFreq: float = 0.026
    warpTimeFreq: float = 0.42
    warpAmp: float = 1.35
    primarySpatialFreq: float = 0.038
    primaryTimeFreq: float = 1.65
    secondarySpatialFreq: float = 0.089
    secondaryTimeFreq: float = 2.75
    secondaryCrossFreq: float = 0.034
    microSpatialFreq: float = 0.22
    microTimeFreq: float = 4.4
    microCrossFreq: float = 0.17
    primaryWeight: float = 0.62
    secondaryWeight: float = 0.38
    baseGustFloor: float = 0.18
    gustSwellGain: float = 0.82
    microFlutterGain: float = 0.14
    minWindStrength: float = 0.05
    defaultDirXZ: Tuple[float, float] = (0.82, -0.57)
    defaultDirX: Optional[float] = None
    defaultDirZ: Optional[float] = None
    clearWindStrength: float = 0.46
    sunnyBreezeWindStrength: float = 0.68
    gustCrestSheenHex: str = "#ace05e"
    gustCrestSheenStrength: float = 0.34
    steadyPrevailingLeanM: float = 0.28
    grassQuadraticBendM: float = 0.46
    grassForeshortenRatio: float = 0.24
    cloudShadowScale: float = 0.0038
    cloudShadowSpeed: float = 0.014
    cloudShadowStrength: float = 0.28
    cloudShadowCoolTintHex: str = "#2f6b58"


class SharedMeadowPaletteSpec(BaseModel):
    rootViridianHex: str = "#356f30"
    troughEmeraldHex: str = "#448537"
    midMeadowHex: str = "#5ea43d"
    lushMeadowHex: str = "#72b844"
    gustCrestSheenHex: str = "#ace05e"
    rimTipHex: str = "#c6eb75"


class SharedBladeProfileSpec(BaseModel):
    highMaxGrassTufts: int = 52000
    bladesPerTuft: int = 15
    bladeSegments: int = 5
    bladeBaseWidthM: float = 0.030
    bladeHeightMinM: float = 0.52
    bladeHeightMaxM: float = 0.92
    steadyPrevailingLeanM: float = 0.28
    grassQuadraticBendM: float = 0.46
    grassForeshortenRatio: float = 0.24
    normalTransferUpBlend: float = 0.86
    terrainNormalUpMix: float = 0.30


class SharedWildflowerDriftsSpec(BaseModel):
    driftFreqXZ: Tuple[float, float] = (0.055, 0.11)
    driftFreqX: Optional[float] = None
    driftFreqZ: Optional[float] = None
    crestThreshold: float = 0.56
    salmonSwathThreshold: float = 0.58
    crestWhiteHex: str = "#f8faf0"
    salmonRoseHex: str = "#f29b8e"
    salmonCosmosHex: str = "#f2889b"
    coralPeachHex: str = "#eb867a"
    buttercupHex: str = "#f5cc54"
    scarletPoppyHex: str = "#e64536"
    violetLupineHex: str = "#8974c9"
    daylilyOrangeHex: str = "#f08a2b"
    whiteTipHeightScale: float = 1.15


class SharedMeadowClearingZone(BaseModel):
    id: str
    label: str = ""
    center: Tuple[float, float]
    centerX: Optional[float] = None
    centerZ: Optional[float] = None
    innerRadiusM: float
    outerRadiusM: float
    grassDensity: float = 1.2


class SharedMeadowScatterSpec(BaseModel):
    highMaxGrassTufts: int = 52000
    balancedScale: float = 0.65
    fastScale: float = 0.32
    wildflowerRatio: float = 0.18
    wildflowerPigmentsHex: List[str] = Field(
        default_factory=lambda: ["#f8faf0", "#f29b8e", "#eb867a", "#f5cc54"]
    )
    meadowClearings: List[SharedMeadowClearingZone] = Field(default_factory=list)


class SharedKomorebiGroveZone(BaseModel):
    id: str
    landmarkName: str
    center: Tuple[float, float]
    centerX: Optional[float] = None
    centerZ: Optional[float] = None
    groundY: Optional[float] = None
    canopyAnchorY: Optional[float] = None
    radiusM: float
    crownHeightOffsetM: float
    crownRadiusM: float
    shaftCount: int = 4
    kind: Literal["broadleaf", "hoa_ban", "bamboo"] = "broadleaf"
    intensityBoost: float = 1.15


class SharedKomorebiSpec(BaseModel):
    maxShaftsHigh: int = 136
    balancedScale: float = 0.65
    fastScale: float = 0.32
    pollenMoteCount: int = 260
    fresnelPower: float = 1.65
    leafShutterScrollSpeed: float = 0.48
    groundDappleScale: float = 0.14
    tyndallMistBoost: float = 0.42
    rainSuppressionScale: float = 1.25
    nearFadeStartM: float = 1.35
    nearFadeEndM: float = 5.5
    dayColorHex: str = "#fff6cf"
    dayTipHex: str = "#d8eb8a"
    goldenSunsetColorHex: str = "#ffd089"
    goldenSunsetTipHex: str = "#ffb35c"
    dawnColorHex: str = "#ffd8a8"
    komorebiGroves: List[SharedKomorebiGroveZone] = Field(default_factory=list)


class BreezeAndKomorebiManifest(BaseModel):
    """Cross-engine Ghibli Breeze & Komorebi contract (Three.js RH source -> Unity LH bundle)."""

    schemaVersion: str = "1.1.0"
    coordinateSystem: Literal[
        "three_right_handed_y_up", "unity_left_handed_y_up"
    ] = "unity_left_handed_y_up"
    referenceWorldWidthM: float = 1440.0
    referenceWorldDepthM: float = 1120.0
    windField: SharedWindFieldSpec = Field(default_factory=SharedWindFieldSpec)
    meadowPalette: SharedMeadowPaletteSpec = Field(
        default_factory=SharedMeadowPaletteSpec
    )
    bladeProfile: SharedBladeProfileSpec = Field(
        default_factory=SharedBladeProfileSpec
    )
    wildflowerDrifts: SharedWildflowerDriftsSpec = Field(
        default_factory=SharedWildflowerDriftsSpec
    )
    meadowScatter: SharedMeadowScatterSpec = Field(
        default_factory=SharedMeadowScatterSpec
    )
    komorebi: SharedKomorebiSpec = Field(default_factory=SharedKomorebiSpec)


class CoupledGearTrainManifest(BaseModel):
    crownGearTeeth: int = 24
    sawPinionTeeth: int = 10
    bellowsGearTeeth: int = 16
    camGearTeeth: int = 18
    camLobeCount: int = 4
    gearModuleM: float = 0.048
    crownPitchRadiusM: float = 0.576
    sawPitchRadiusM: float = 0.24
    bellowsPitchRadiusM: float = 0.384
    camPitchRadiusM: float = 0.432


class CoupledPhysicsManifest(BaseModel):
    wheelInertiaKgM2: float = 42.0
    wheelViscousDamping: float = 34.5
    maxHydraulicTorqueNm: float = 136.0
    bearingCoulombTorqueNm: float = 9.5
    turbineInertiaKgM2: float = 68.0
    maxTurbineTorqueNm: float = 620.0
    turbineViscousDamping: float = 68.0
    turbineIdleRatio: float = 0.38
    turbineFullSpeedRadS: float = 13.2
    turbineRespRate: float = 1.6
    sluiceLiftRate: float = 6.2
    flumeRiseRate: float = 2.15
    flumeDrainRate: float = 1.75
    damGateLiftRate: float = 4.5
    spillwayDischargeRate: float = 2.8
    cutawayRate: float = 5.8
    hearthWarmRate: float = 2.4
    hearthCoolRate: float = 0.42
    sawCrankRadiusM: float = 0.24
    sawRodLengthM: float = 0.78
    logCarriageTravelM: float = 1.35
    hammerMaxLiftRad: float = 0.42
    hammerGravityAccRadS2: float = 26.5


class CoupledPowerhouseManifest(BaseModel):
    turbinePitCutoutRadiusM: float = 4.92
    terrazzoTopY: float = 0.92
    unitCount: int = 3
    unitMw: int = 114


class CoupledWatermillLayoutManifest(BaseModel):
    floorSurfaceY: float = 0.24
    mainShaftY: float = 2.05
    mainShaftZ: float = -0.55
    wheelCenterX: float = -3.55
    wheelRadiusM: float = 1.6
    wheelWidthM: float = 0.95
    sawSubShaftY: float = 1.234
    bellowsSubShaftY: float = 1.09
    camSubShaftY: float = 1.042
    sawGearX: float = -1.82
    sawCrankX: float = -1.62
    sawCrankZ: float = 0.2
    sawLogX: float = -1.05
    sawBladeZ: float = 0.2
    logCarriageBaseZ: float = -0.64
    logCarriageRailTopY: float = 0.8
    bellowsGearX: float = 2.15
    bellowsLeftX: float = 1.86
    bellowsRightX: float = 2.44
    bellowsCrankRadiusM: float = 0.135
    bellowsHingeY: float = 0.88
    bellowsHingeZ: float = -1.56
    bellowsLugLocalY: float = 0.055
    bellowsLugLocalZ: float = 0.82
    hearthX: float = 3.35
    hearthZ: float = -1.55
    camGearX: float = 3.18
    hammerX: float = 3.55
    hammerPivotY: float = 1.28
    hammerPivotZ: float = -1.15
    anvilZ: float = 0.45
    hammerHeadLocalZ: float = 1.6
    sluiceGateBaseY: float = 4.38
    sluiceGateZ: float = -3.55


class CoupledWorldPlacementsManifest(BaseModel):
    three_rh: Tuple[float, float, float] = (-633.0, 66.2, 226.0)
    unity_lh: Tuple[float, float, float] = (-492.0, 42.6, -380.0)
    unityMillWorldYawDeg: float = -24.0


class CoupledMechanicsManifest(BaseModel):
    schemaVersion: str = "1.0.0"
    regionSlug: str = "na_hang"
    coordinateSystem: str = "three_right_handed_y_up"
    unityHandednessRule: str = ""
    gearTrain: CoupledGearTrainManifest = Field(default_factory=CoupledGearTrainManifest)
    physics: CoupledPhysicsManifest = Field(default_factory=CoupledPhysicsManifest)
    powerhouse: CoupledPowerhouseManifest = Field(default_factory=CoupledPowerhouseManifest)
    watermillLocalLayout: CoupledWatermillLayoutManifest = Field(
        default_factory=CoupledWatermillLayoutManifest
    )
    worldPlacements: CoupledWorldPlacementsManifest = Field(
        default_factory=CoupledWorldPlacementsManifest
    )


class CameraControllerConfigManifest(BaseModel):
    flyTransitionDuration: float = 1.15
    orbitYawSpeed: float = 135.0
    zoomSpeed: float = 48.0
    presetDampingLambda: float = 6.2
    orbitDampingLambda: float = 14.5
    followDampingLambda: float = 11.5
    minOrbitClearanceM: float = 2.4
    minFollowClearanceM: float = 1.65
    minCloseUpClearanceM: float = 0.5
    overviewDefaultPivot: Tuple[float, float, float] = (44.0, 68.0, -32.0)
    overviewDefaultDistance: float = 522.0
    overviewDefaultYawDeg: float = 42.2
    overviewDefaultPitchDeg: float = 14.9
    defaultFollowPitchDeg: float = 18.0
    defaultFollowDist: float = 6.8


class CameraStationPoseManifest(BaseModel):
    id: str
    aliases: List[str] = Field(default_factory=list)
    pos_xyz: Tuple[float, float, float]
    target_xyz: Tuple[float, float, float]


class CameraLocalViewManifest(BaseModel):
    id: str
    pos_xyz: Tuple[float, float, float]
    target_xyz: Tuple[float, float, float]


class CinematicReelShotManifest(BaseModel):
    id: str
    title: str
    subtitle: str = ""
    corner: str = ""
    shotType: str = "waterfront_dolly"
    posStart: Tuple[float, float, float]
    posEnd: Tuple[float, float, float]
    targetStart: Tuple[float, float, float]
    targetEnd: Tuple[float, float, float]
    fovDeg: float = 36.0
    durationSec: float = 4.8
    dofFocusM: float = 12.0
    dofAperture: float = 3.2
    diurnal: str = "day"
    stationId: Optional[str] = None
    focusPersonaId: Optional[str] = None


class CameraPresetSpecItem(BaseModel):
    id: str
    key_label: str = ""
    short_label: str = ""
    pos_xyz: Tuple[float, float, float]
    target_xyz: Tuple[float, float, float]
    min_lift_y: Optional[float] = None
    abs_y: Optional[float] = None


class CameraPresetsSpecManifest(BaseModel):
    schemaVersion: str = "1.0.0"
    regionSlug: str = "na_hang"
    coordinateSystem: str = "three_right_handed_y_up"
    unityHandednessRule: str = ""
    controllerConfig: CameraControllerConfigManifest = Field(
        default_factory=CameraControllerConfigManifest
    )
    presets: List[CameraPresetSpecItem] = Field(default_factory=list)
    extraPresets: List[CameraPresetSpecItem] = Field(default_factory=list)
    closeupPresets: List[CameraPresetSpecItem] = Field(default_factory=list)
    stationPoses: List[CameraStationPoseManifest] = Field(default_factory=list)
    threeWorkshopLocalViews: List[CameraLocalViewManifest] = Field(default_factory=list)
    unityWorkshopLocalViews: List[CameraLocalViewManifest] = Field(default_factory=list)
    cinematicReelShots: List[CinematicReelShotManifest] = Field(default_factory=list)


class KineticCorridorSpecEntry(BaseModel):
    id: str
    name: str
    focal_zone: str
    closed: bool = True
    fillet_radius_m: float = 5.0
    lane_offset_m: float = 0.0
    default_speed_mps: float = 4.0
    sourceRoadId: Optional[str] = None
    knotSliceStartFraction: float = 0.0
    waterDatum: Optional[str] = None
    stationStepM: float = 95.0
    realMeterKnotsXZ: List[Tuple[float, float]] = Field(default_factory=list)
    knots: List[SplineKnot3D] = Field(default_factory=list)


class KineticCorridorsSpecManifest(BaseModel):
    schemaVersion: str = "1.0.0"
    regionSlug: str = "na_hang"
    coordinateSystem: str = "three_right_handed_y_up"
    unityHandednessRule: str = ""
    splineSpec: Dict[str, object] = Field(default_factory=dict)
    corridors: List[KineticCorridorSpecEntry] = Field(default_factory=list)
    threeWaterLoops: List[Dict[str, object]] = Field(default_factory=list)
    threeCarpLoops: List[Dict[str, object]] = Field(default_factory=list)


class VfxDiurnalPostSpec(BaseModel):
    bloomIntensity: float
    vignette: float
    contrast: float
    saturation: float
    warmTintHex: str


class VfxDiurnalTableSpec(BaseModel):
    day: VfxDiurnalPostSpec
    dawn: VfxDiurnalPostSpec
    golden_sunset: VfxDiurnalPostSpec
    night: VfxDiurnalPostSpec


class VfxPostProcessingSpec(BaseModel):
    threeBloomThreshold: float = 1.04
    unityBloomThreshold: float = 1.02
    bloomRadius: float = 0.58
    bloomScatter: float = 0.65
    diurnal: VfxDiurnalTableSpec


class VfxQualityTierBudgetSpec(BaseModel):
    petals: int
    smokePuffs: int
    campfires: int
    lanternHalos: int
    valleyMistRibbons: int
    rainSplashes: int
    spillwayDroplets: int


class VfxQualityBudgetsSpec(BaseModel):
    fast: VfxQualityTierBudgetSpec
    balanced: VfxQualityTierBudgetSpec
    high: VfxQualityTierBudgetSpec


class VfxWoodsmokeEmitterSpec(BaseModel):
    id: str
    landmarkId: str
    posXYZ: Tuple[float, float, float]
    unityPosXYZ: Optional[Tuple[float, float, float]] = None
    radiusM: float
    riseHeightM: float
    coupledToHearth: bool = False
    isSteam: bool = False


class VfxCampfireEmitterSpec(BaseModel):
    id: str
    landmarkId: str
    posXYZ: Tuple[float, float, float]
    radiusM: float
    flameHeightM: float
    emberRate: float


class VfxLanternHaloAnchorSpec(BaseModel):
    id: str
    posXYZ: Tuple[float, float, float]
    radiusM: float
    colorHex: str
    hasMoths: bool = True


class VfxPetalAndLeafZoneSpec(BaseModel):
    id: str
    centerXZ: Tuple[float, float]
    radiusM: float
    minY: float
    maxY: float
    kind: Literal["hoa_ban_petal", "bamboo_leaf"]


class VfxValleyMistRibbonSpec(BaseModel):
    id: str
    posXYZ: Tuple[float, float, float]
    widthM: float
    lengthM: float
    yawRad: float


class VfxSpillwaySprayAnchorSpec(BaseModel):
    lipPosXYZ: Tuple[float, float, float]
    impactPosXYZ: Tuple[float, float, float]
    curtainWidthM: float


class GhibliVfxSpecManifest(BaseModel):
    schemaVersion: str = "1.0.0"
    regionSlug: str = "na_hang"
    coordinateSystem: Literal[
        "three_right_handed_y_up", "unity_left_handed_y_up"
    ] = "three_right_handed_y_up"
    unityHandednessRule: str = ""
    postProcessing: VfxPostProcessingSpec
    qualityBudgets: VfxQualityBudgetsSpec
    woodsmokeEmitters: List[VfxWoodsmokeEmitterSpec] = Field(default_factory=list)
    campfireEmitters: List[VfxCampfireEmitterSpec] = Field(default_factory=list)
    lanternHaloAnchors: List[VfxLanternHaloAnchorSpec] = Field(default_factory=list)
    petalAndLeafZones: List[VfxPetalAndLeafZoneSpec] = Field(default_factory=list)
    valleyMistRibbons: List[VfxValleyMistRibbonSpec] = Field(default_factory=list)
    spillwaySprayAnchor: VfxSpillwaySprayAnchorSpec


class WorldVectorsManifest(BaseModel):
    """Root schema of `regions/<slug>/bundle/world_vectors.json`."""

    schema_version: str = "1.0.0"
    generated_at: str
    meta: GeoMetaManifest
    hydraulics: HydraulicDatumsManifest
    dam_crest_polyline_xz: List[Tuple[float, float]]
    dam_waterproof_polyline_xz: List[Tuple[float, float]]
    dividing_mole_polygon_xz: List[Tuple[float, float]]
    spillway: SpillwayProfileManifest
    terraces: List[HillsideTerraceManifest]
    roads: List[RoadSplineManifest]
    rivers: List[RiverSplineManifest]
    landmarks: List[LandmarkAnchorManifest]
    osm_buildings: List[BuildingFootprintManifest]
    kinetic_corridors: List[KineticCorridorManifest]
    ecological_zones: List[EcologicalZoneManifest]
    camera_presets: List[CameraPresetManifest]
    extra_camera_presets: List[CameraPresetManifest] = Field(default_factory=list)
    closeup_presets: List[CameraPresetManifest] = Field(default_factory=list)
    camera_station_poses: List[CameraStationPoseManifest] = Field(default_factory=list)
    nav_graph: NavGraphManifest
    breeze_and_komorebi: Optional[BreezeAndKomorebiManifest] = None
    coupled_mechanics: Optional[CoupledMechanicsManifest] = None


class RegionSpecYaml(BaseModel):
    """Declarative input specification `regions/<slug>/region_spec.yaml`."""

    slug: str
    title: str
    center_lat: float
    center_lon: float
    real_width_m: float
    real_depth_m: float
    skirt_scale: float = 2.4
    world_width_m: float
    world_depth_m: float
    projection_mode: Literal["tanh_diorama", "metric_1to1"] = "tanh_diorama"
    warp_x: WarpAxisSpec = Field(default_factory=WarpAxisSpec)
    warp_z: WarpAxisSpec = Field(default_factory=WarpAxisSpec)
    hydraulics: HydraulicDatumsManifest = Field(default_factory=HydraulicDatumsManifest)
    cached_blueprint_json: Optional[str] = None
    breeze_and_komorebi_spec_json: Optional[str] = None
    detail_placements_spec_json: Optional[str] = None
    fields_spec_json: Optional[str] = None
    vivid_ponds_spec_json: Optional[str] = None
    camera_presets_spec_json: Optional[str] = None
    coupled_mechanics_spec_json: Optional[str] = None
    kinetic_corridors_spec_json: Optional[str] = None
    vfx_spec_json: Optional[str] = None
    landmark_legacy_aliases: Dict[str, List[str]] = Field(default_factory=dict)
