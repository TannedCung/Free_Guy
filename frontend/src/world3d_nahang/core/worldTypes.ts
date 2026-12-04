import type { BiomeSample } from '../contracts'

export type { BiomeSample }

/** 2D horizontal point `[x, z]` in right-handed Three.js meters (`+X = East`, `-Z = North`). */
export type Vec2XZ = [number, number]

/** 3D point or normal `[x, y, z]` (`+Y = Up`). */
export type Vec3XYZ = [number, number, number]

export type WaterBodyKind = 'reservoir' | 'plunge_pool' | 'tailrace' | 'gam_river' | null

export type LandmarkId =
  | 'cfrd_dam'
  | 'spillway_chute'
  | 'dividing_mole'
  | 'powerhouse'
  | 'substation_220kv'
  | 'gam_river_bridge'
  | 'la_ca_quan_cafe'
  | 'na_hang_camping'
  | 'hao_nam_pier'
  | 'lang_chai_floating_village'
  | 'be_ca_fish_cages'
  | 'tay_homestead_west_1'
  | 'tay_homestead_west_2'
  | 'tay_homestead_west_3'
  | 'tay_homestead_west_4'
  | 'tay_homestead_south_1'
  | 'tay_homestead_south_2'
  | 'tay_homestead_south_3'
  | 'se_dam_viewpoint'
  | 'forested_eastern_island'
  | 'diem_cau_ca_fishing_spot'

export type LandmarkCategory =
  | 'hydro_engineering'
  | 'infrastructure'
  | 'social_hub'
  | 'waterfront'
  | 'vernacular_homestead'
  | 'natural_feature'

export interface LandmarkAnchor {
  id: LandmarkId
  realWorldName: string
  category: LandmarkCategory
  /** Compressed Living Diorama world coordinates `[x, z]` in `[-720..720, -560..560]` */
  x: number
  z: number
  /** Ground / water / terrace seating elevation `Y` in world meters */
  y: number
  /** Orientation yaw in radians (`0 = +Z South`, `+pi/2 = +X East`, matching Three.js `rotation.y`) */
  yawRad: number
  /** Suggested clear courtyard / footprint `[widthX, depthZ]` in meters */
  footprintM: [number, number]
  /** Uncompressed real metric offset `[rx, rz]` from ROI center for audit traceability */
  realXZ: Vec2XZ
  /** Nearest road or pier access point `[x, z]` */
  accessXZ: Vec2XZ
  notes: string
}

export type RoadCorridorId =
  | 'ql279_main'
  | 'dam_crest_road'
  | 'powerhouse_road'
  | 'tran_nhat_duat'
  | 'pier_access_road'

export interface RoadDeckSpan {
  id: string
  fromStationM: number
  toStationM: number
  startDeckY: number
  endDeckY: number
}

export interface RoadSamplePoint {
  x: number
  z: number
  y: number
  stationM: number
  dirX: number
  dirZ: number
  onDeck: boolean
}

export interface RoadCorridor {
  id: RoadCorridorId
  name: string
  roadClass: 'highway' | 'crest' | 'access' | 'secondary'
  /** Paved / traveled surface width in meters */
  widthM: number
  /** Zero-cross-slope graded bench half-width (`>= widthM * 0.5 + curb`) */
  flatHalfW: number
  /** Quintic C^2 shoulder blend width (`28m–40m`) — zero sharp V-trenches */
  shoulderBlendM: number
  /** Control polyline in diorama coordinates */
  points: Vec2XZ[]
  /** Dense arc-length samples (~2.5m spacing) with longitudinal elevation profile */
  samples: RoadSamplePoint[]
  totalLengthM: number
  /** Structural spans over water/chutes where terrain grading yields to 3D decks */
  deckSpans: RoadDeckSpan[]
  bbox: [number, number, number, number]
}

export interface RoadQueryHit {
  corridorId: RoadCorridorId | null
  distanceM: number
  stationM: number
  roadY: number
  closestXZ: Vec2XZ
  tangentXZ: Vec2XZ
  onDeck: boolean
}

export interface HillsideTerraceSpec {
  id: string
  label: string
  centerX: number
  centerZ: number
  yawRad: number
  /** Flat inner courtyard half-extents `[halfWidth, halfDepth]` */
  halfWidthM: number
  halfDepthM: number
  /** Wide C^2 quintic blend skirt (`40m–55m`) — zero volcano pimples */
  blendWidthM: number
  targetY: number
}

export interface SpillwayHydraulicProfile {
  weirCenter: Vec2XZ
  chuteEnd: Vec2XZ
  plungePoolCenter: Vec2XZ
  tailraceMergeXZ: Vec2XZ
  /** Unit horizontal flow vector from weir down the ski-jump chute (`SW`) */
  flowDir: Vec2XZ
  /** Unit vector along the spillway weir crest (`NW -> SE`) */
  weirAxisDir: Vec2XZ
  chuteLengthM: number
  weirWidthM: number
  chuteEndWidthM: number
  /** Strictly decreasing chute water/floor elevation for `t in [0, 1]` (`SPILLWAY_WEIR_Y -> TAILRACE_WATER_Y`) */
  sampleChuteY(tNormalized: number): number
  /** Continuous end-to-end hydraulic profile `Y(s)` from upstream reservoir (`s < 0`) to tailrace (`s > chuteLengthM`) */
  sampleHydraulicChainY(stationFromWeirM: number): {
    y: number
    zone: 'reservoir' | 'weir' | 'chute' | 'plunge_pool' | 'tailrace'
  }
}

export interface BiomeSampler {
  sampleBiome(x: number, z: number): BiomeSample
  sampleNdvi(x: number, z: number): number
  sampleWorldCoverClass(x: number, z: number): number
}

export interface BlueprintJsonData {
  meta: {
    center_lat: number
    center_lon: number
    real_width_m: number
    real_depth_m: number
    skirt_width_m: number
    skirt_depth_m: number
    m_per_deg: { lat: number; lon: number }
  }
  copernicus_dem: {
    core_n: number
    core_min_m: number
    core_max_m: number
    core_elev_m: number[][]
    skirt_n: number
    skirt_min_m: number
    skirt_max_m: number
    skirt_elev_m: number[][]
  }
  sentinel2: {
    item_id: string
    width: number
    height: number
    ndvi_grid: number[][]
    ndwi_grid: number[][]
    water_mask_grid: number[][]
  }
  esa_worldcover: {
    width: number
    height: number
    class_grid: number[][]
  }
  openstreetmap: {
    dams: { id: number; name?: string; points: Vec2XZ[] }[]
    roads: { id: number; name?: string; highway: string; bridge?: boolean; points: Vec2XZ[] }[]
    water_areas: { id: number; rings: { role: string; points: Vec2XZ[] }[] }[]
    power: { id: number; name?: string; tags: Record<string, string>; points: Vec2XZ[] }[]
    buildings: { id: number; name?: string; points: Vec2XZ[] }[]
    pois: { id: number; name?: string; tags: Record<string, string>; real_xz: Vec2XZ }[]
  }
}

export interface NaHangWorldModel {
  readonly WORLD_WIDTH_M: number
  readonly WORLD_DEPTH_M: number
  readonly HALF_WORLD_W: number
  readonly HALF_WORLD_D: number
  readonly SKIRT_HALF_EXTENT_M: number
  readonly RESERVOIR_WATER_Y: number
  readonly DAM_CREST_Y: number
  readonly SPILLWAY_WEIR_Y: number
  readonly TAILRACE_WATER_Y: number
  readonly ROAD_SURFACE_OFFSET: number

  /** Pre-baked `257 x 257` `Float32Array` heightfield LUT (`row 0 = North z=-560`, `row 256 = South z=+560`) */
  readonly heightLut: Float32Array
  readonly heightLutN: number

  /** O(1) bilinear terrain elevation inside core (`[-720..720, -560..560]`), smoothly blending into horizon skirt outside */
  getTerrainHeight(x: number, z: number): number
  /** Analytical central-difference unit surface normal `[nx, ny, nz]`; writes into `out` when supplied (zero-GC) */
  getTerrainNormal(
    x: number,
    z: number,
    out?: Vec3XYZ | { x: number; y: number; z: number },
  ): Vec3XYZ
  /** Dimensionless slope magnitude `|grad h|` (`tan(theta)`) */
  getTerrainSlope(x: number, z: number): number
  /** Outer `2.4x` Copernicus DEM horizon skirt height out to `+-1800m` (zero synthetic bowls) */
  getSkirtTerrainHeight(x: number, z: number): number

  /** True strictly upstream of the NW-SE CFRD waterproof face where reservoir bathymetry sits below `RESERVOIR_WATER_Y` */
  isReservoirWater(x: number, z: number): boolean
  /** True inside NW plunge pool, SE powerhouse tailrace channel (excluding dividing mole!), or downstream Sông Gâm */
  isTailraceWater(x: number, z: number): boolean
  getWaterKind(x: number, z: number): WaterBodyKind
  getWaterSurfaceY(x: number, z: number): number | null
  getWaterDepth(x: number, z: number): number
  getRiverFlowVector(x: number, z: number): Vec2XZ

  /** Walkable elevation including 3D bridge / dam-crest / spillway deck spans */
  getWalkableHeight(x: number, z: number): number
  queryRoadNearest(x: number, z: number): RoadQueryHit

  /** Coordinate warps (invertible C^2-monotonic Living Diorama compression) */
  projectWgs84ToWorld(lat: number, lon: number): Vec2XZ
  unprojectWorldToWgs84(x: number, z: number): { lat: number; lon: number }
  projectRealMetersToDiorama(rx: number, rz: number): Vec2XZ
  unprojectDioramaToRealMeters(x: number, z: number): Vec2XZ

  readonly damWaterproofPolyline: Vec2XZ[]
  readonly damCrestPolyline: Vec2XZ[]
  readonly dividingMolePolygon: Vec2XZ[]
  readonly spillwayProfile: SpillwayHydraulicProfile
  readonly landmarks: Record<LandmarkId, LandmarkAnchor>
  readonly roads: Record<RoadCorridorId, RoadCorridor>
  readonly terraces: HillsideTerraceSpec[]
  readonly biomeSampler: BiomeSampler
}
