/**
 * Na Hang V2 — typed views over the Phase 1 blueprint and the layout JSON.
 * Pure TypeScript (no three.js) so it can be executed by Node for validators.
 */

export type XZ = [number, number]

export interface BlueprintJson {
  meta: { world_size_m: number; center_lat: number; center_lon: number }
  copernicus_dem: { grid_n: number; elevation_grid_m: number[][]; min_m: number; max_m: number }
  sentinel2: {
    item_id: string
    ndvi_grid_n: number
    ndvi_grid: number[][]
    biome_palette: Record<string, { class: number; ghibli_hex: string; median_ndvi: number }>
  }
  esa_worldcover: { grid_n: number; class_grid: number[][] }
}

export interface RoadJson {
  id: string
  name: string
  class: 'primary' | 'secondary' | 'driveway'
  width_m: number
  points: XZ[]
  bridge_spans?: { from_station: number; to_station: number; deck_y: number; id: string }[]
}

export interface BuildingJson {
  id: string
  name: string
  role: string
  x: number
  z: number
  yaw: number
  access_road_xz: XZ
  access_road_id: string
  footprint: [number, number]
  height_m: number
  ground_elev_m: number
}

export interface SpillwayJson {
  weir_center: XZ
  flow_dir: XZ
  weir_width_m: number
  chute_length_m: number
  end_width_m: number
  sill_y: number
  basin_y: number
  bays: number
  open_bays: number[]
}

export interface PowerhouseJson {
  id: string
  name: string
  role: string
  x: number
  z: number
  yaw: number
  w: number
  d: number
  h: number
  pad_y?: number
  intake_xz: XZ
  tailrace: XZ[]
  access_road_xz: XZ
}

export interface LayoutJson {
  version: number
  datum: {
    base_elev_m: number
    vertical_exaggeration: number
    RESERVOIR_WATER_Y: number
    RIVER_WATER_Y: number
    DAM_CREST_Y: number
  }
  dam: { axis: XZ[]; spillway_bridge: XZ[]; water_divide: XZ[] }
  spillway: SpillwayJson & { centerline: XZ[]; weir_dir: XZ }
  roads: RoadJson[]
  buildings: BuildingJson[]
  powerhouse: PowerhouseJson
  substation: { id: string; name: string; polygon: XZ[] }
  [key: string]: unknown
}
