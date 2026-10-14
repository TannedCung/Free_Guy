import * as THREE from 'three'
import blueprintData from './data/na_hang_blueprint.json'
import type { NaHangAssetBundle } from './AssetLoader'

export interface NaHangHeightSampler {
  /** Returns world Y height (in scene meters, relative to 40m datum) at world (x, z) */
  getTerrainHeight: (x: number, z: number) => number
  /** Returns exact walkable surface Y height (accounting for road crowns, bridge decks, dam crest & pier decks) at (x, z) */
  getWalkableSurfaceHeight: (x: number, z: number) => number
  /** Returns surface water Y height if (x, z) is in Reservoir or Sông Gâm, else null */
  getWaterHeight: (x: number, z: number) => number | null
  /** Returns local terrain slope in radians at (x, z) */
  getSlope: (x: number, z: number) => number
  /** Returns ESA WorldCover class at (x, z): 10=Forest, 30=Grassland, 40=Farmland, 50=Built-up, 80=Water */
  getWorldCoverClass: (x: number, z: number) => number
  /** Returns minimum distance to any road or driveway polyline at (x, z) */
  getRoadDistance: (x: number, z: number) => number
  /** Returns minimum distance to any building footprint center at (x, z) */
  getBuildingDistance: (x: number, z: number) => number
  /** World size in meters (1200) */
  worldSize: number
  /** Reservoir water level in scene Y units */
  reservoirWaterY: number
  /** Sông Gâm downstream river water level in scene Y units */
  riverWaterY: number
}

const WORLD_SIZE = blueprintData.world_size_m || 1200
const DATUM_ELEV_M = 40.0 // 40m real elevation -> 0m scene datum
const ELEV_SCALE = 0.52 // Scale vertical relief for balanced Nintendo/Ghibli readability

export const RESERVOIR_WATER_Y = (104.0 - DATUM_ELEV_M) * ELEV_SCALE // 33.28m
export const RIVER_WATER_Y = (54.0 - DATUM_ELEV_M) * ELEV_SCALE // 7.28m
export const DAM_CREST_Y = (122.0 - DATUM_ELEV_M) * ELEV_SCALE // 42.64m
/** Roads, driveways, junctions & turnarounds are generated directly on the terrain surface (0.0m offset) */
export const ROAD_SURFACE_OFFSET = 0.0

/**
 * Civil-engineered target terrain elevations for every OpenStreetMap road node.
 * Ensures all 4 road-to-road junctions share exact coplanar elevations (Δy = 0.00m):
 * - Dam East Junction (125, 135): 43.84m (= DAM_CREST_Y + 1.2m)
 * - Dam West Junction (-135, -135): 43.84m (= DAM_CREST_Y + 1.2m)
 * - Town North Junction (-115, 215): 35.00m
 * - Town South Junction (-150, 285): 33.00m
 */
export const ROAD_NODE_TARGET_Y: Record<string, number[]> = {
  // Note: node[0] (-95, 480) is at the southern map boundary (|z|=480) and follows the Copernicus DEM map data (96.47m)
  way_ql279_main: [96.47, 64.0, 33.0, 35.0, 38.0, 41.0, 43.84],
  way_dam_crest_road: [43.84, 43.84, 43.84],
  way_pier_branch: [43.84, 41.0, 36.28],
  way_pac_ta_north_road: [43.84, 41.2, 39.6, 38.6],
  way_song_gam_valley_road: [35.0, 26.5, 14.5, 14.5, 14.5, 14.5, 14.5, 24.5, 35.0, 43.84],
  way_song_gam_south_terrace: [33.0, 25.0, 19.0, 17.5],
}

export const TURNAROUND_PLAZAS: {
  id: string
  x: number
  z: number
  targetY: number
  innerR: number
  outerR: number
  isDeadEnd: boolean
}[] = [
  // Interior dead-end turnaround plazas (Note: map boundary (-95, 480) is excluded so it follows Copernicus DEM map data)
  { id: 'plaza_south_terrace_end', x: -365.0, z: 268.0, targetY: 17.5, innerR: 16.5, outerR: 28.0, isDeadEnd: true },
  { id: 'plaza_pac_ta_temple_end', x: -228.0, z: -222.0, targetY: 38.6, innerR: 16.5, outerR: 28.0, isDeadEnd: true },
  { id: 'plaza_pier_branch_end', x: 178.0, z: 96.0, targetY: 36.28, innerR: 16.5, outerR: 28.0, isDeadEnd: true },
  { id: 'plaza_powerhouse_turnaround', x: 2.0, z: 91.0, targetY: 11.2, innerR: 15.0, outerR: 24.0, isDeadEnd: true },
  { id: 'plaza_dam_east_junction', x: 125.0, z: 135.0, targetY: 43.84, innerR: 16.5, outerR: 28.0, isDeadEnd: false },
  { id: 'plaza_dam_west_junction', x: -135.0, z: -135.0, targetY: 43.84, innerR: 16.5, outerR: 28.0, isDeadEnd: false },
  { id: 'plaza_town_north_junction', x: -115.0, z: 215.0, targetY: 35.0, innerR: 14.0, outerR: 24.0, isDeadEnd: false },
  { id: 'plaza_town_south_junction', x: -150.0, z: 285.0, targetY: 33.0, innerR: 14.0, outerR: 24.0, isDeadEnd: false },
]

export const BUILDING_PAD_TARGET_Y: Record<string, { padY: number; accessY: number }> = {
  bldg_powerhouse: { padY: 11.2, accessY: 11.2 },
  bldg_lakeview_cafe: { padY: 43.2, accessY: 42.6 },
  bldg_ben_thuyen_pavilion: { padY: 36.28, accessY: 36.28 },
  bldg_pac_ta_temple: { padY: 38.6, accessY: 38.6 },
  bldg_tay_stilt_homestay_1: { padY: 38.9, accessY: 38.23 },
  bldg_tay_stilt_homestay_2: { padY: 38.2, accessY: 37.56 },
  bldg_ql279_bakery_shop: { padY: 35.8, accessY: 35.11 },
  bldg_ql279_town_hall: { padY: 34.0, accessY: 33.24 },
  bldg_valley_farmhouse_1: { padY: 24.9, accessY: 24.25 },
  bldg_valley_cottage_1: { padY: 64.6, accessY: 63.9 },
  bldg_valley_cottage_2: { padY: 41.6, accessY: 40.91 },
  bldg_island_pavilion: { padY: 42.0, accessY: 42.0 },
}

function pointToSegmentDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; t: number; projX: number; projZ: number } {
  const dx = bx - ax
  const dz = bz - az
  const lenSq = dx * dx + dz * dz
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - ax, pz - az), t: 0, projX: ax, projZ: az }
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq))
  const projX = ax + t * dx
  const projZ = az + t * dz
  return { dist: Math.hypot(px - projX, pz - projZ), t, projX, projZ }
}

function pointToPolylineDist(px: number, pz: number, pts: number[][]): number {
  let minDist = Infinity
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const { dist } = pointToSegmentDist2D(px, pz, a[0], a[1], b[0], b[1])
    if (dist < minDist) minDist = dist
  }
  return minDist
}

/**
 * Bilinear smoothstep interpolation of the 24x24 Copernicus DEM elevation grid (in real meters).
 * Grid row 0 is min_lat (South, z = +WORLD_SIZE/2), row 23 is max_lat (North, z = -WORLD_SIZE/2).
 */
function sampleRawCopernicusDEM(x: number, z: number): number {
  const grid = blueprintData.copernicus_dem.elevation_grid_m
  const n = grid.length
  const u = THREE.MathUtils.clamp((x + WORLD_SIZE * 0.5) / WORLD_SIZE, 0, 0.9999)
  const vLat = THREE.MathUtils.clamp((WORLD_SIZE * 0.5 - z) / WORLD_SIZE, 0, 0.9999)

  const gx = u * (n - 1)
  const gy = vLat * (n - 1)
  const j0 = Math.floor(gx)
  const i0 = Math.floor(gy)
  const j1 = Math.min(n - 1, j0 + 1)
  const i1 = Math.min(n - 1, i0 + 1)
  const fx = gx - j0
  const fy = gy - i0

  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)

  const h00 = grid[i0][j0]
  const h10 = grid[i0][j1]
  const h01 = grid[i1][j0]
  const h11 = grid[i1][j1]

  const h0 = h00 * (1 - sx) + h10 * sx
  const h1 = h01 * (1 - sx) + h11 * sx
  return h0 * (1 - sy) + h1 * sy
}

/**
 * Signed distance (in meters) from the Na Hang Dam axis ((-135, -135) to (125, 135)).
 * Positive = Northeast (Upstream Reservoir side).
 * Negative = Southwest (Downstream Sông Gâm Canyon side).
 */
export function damUpstreamSignedDistance(x: number, z: number): number {
  // Dam vector from (-135, -135) to (125, 135) is (260, 270), length = 374.83.
  // Unit normal pointing NE (into reservoir) is (270, -260) / 374.83 = (0.7203, -0.6936).
  return (x + 5.0) * 0.7203 - z * 0.6936
}

export function isUpstreamOfDam(x: number, z: number): boolean {
  // Exclude the NW Pác Tạ mountain foothill sanctuary (x < -170 && x + z < -360) from reservoir carving
  if (x < -170 && x + z < -360) return false
  return damUpstreamSignedDistance(x, z) > 0 && z < 165 && x > -275
}

export function createNaHangHeightSampler(): NaHangHeightSampler {
  const roads = blueprintData.openstreetmap.roads
  const riverWay =
    blueprintData.openstreetmap.waterways.find((w) => w.id === 'way_song_gam_tailrace')
      ?.points_xz ?? []
  const buildings = blueprintData.openstreetmap.buildings

  const getBuildingDistance = (x: number, z: number): number => {
    const damLocalX = damUpstreamSignedDistance(x, z)
    const damLocalZ = (x + 5.0) * 0.6936 + z * 0.7203
    if (damLocalX >= -82 && damLocalX <= 22 && Math.abs(damLocalZ) <= 192) {
      return 0
    }
    let minD = Infinity
    for (const b of buildings) {
      const d = Math.hypot(x - b.x, z - b.z)
      if (d < minD) minD = d
    }
    return minD
  }

  const getRoadDistance = (x: number, z: number): number => {
    let minD = Math.abs(damUpstreamSignedDistance(x, z)) < 7.5 && Math.hypot(x + 5, z) < 195 ? 0 : Infinity
    for (const r of roads) {
      const d = pointToPolylineDist(x, z, r.points_xz)
      if (d < minD) minD = d
    }
    for (const b of buildings) {
      if (b.id === 'bldg_island_pavilion') continue
      const access = (b as { access_road_xz?: number[] }).access_road_xz
      if (access && access.length === 2) {
        const { dist } = pointToSegmentDist2D(x, z, b.x, b.z, access[0], access[1])
        if (dist < minD) minD = dist
      }
    }
    return minD
  }

  const getRawCarvedHeight = (x: number, z: number): number => {
    const rawElevM = sampleRawCopernicusDEM(x, z)
    let sceneY = (rawElevM - DATUM_ELEV_M) * ELEV_SCALE

    // Add dramatic limestone karst spire relief on high mountain peaks (above 155m real elevation)
    if (rawElevM > 155) {
      const karstFactor = Math.min(1, (rawElevM - 155) / 130)
      const spire =
        Math.sin(x * 0.026) * Math.cos(z * 0.026) * 14.0 +
        Math.abs(Math.sin(x * 0.052 + z * 0.04)) * 9.5
      sceneY += karstFactor * spire
    }

    // Carve upstream Hồ thủy điện Na Hang reservoir basin where Copernicus DEM is ~104m,
    // modulated by organic cove harmonics so shorelines curve naturally rather than following grid lines
    const upstream = isUpstreamOfDam(x, z)
    const coveHarmonic =
      Math.sin(x * 0.022 + z * 0.019) * 2.2 + Math.cos(x * 0.048 - z * 0.041) * 1.4
    if (upstream && rawElevM + coveHarmonic <= 111.0) {
      const shoreT = THREE.MathUtils.clamp((111.0 - (rawElevM + coveHarmonic)) / 6.8, 0, 1)
      const smoothShore = shoreT * shoreT * (3 - 2 * shoreT)
      const lakeBedY = RESERVOIR_WATER_Y - 6.0
      sceneY = THREE.MathUtils.lerp(sceneY, lakeBedY, smoothShore)
    }

    // Natural Karst Mountain Amphitheater Rim enclosing the northern, eastern, and northwestern reservoir perimeter
    // so the lake is 100% cradled by curved mountain ridges & coves and never cuts off in a rectangular block at world bounds
    if (upstream) {
      const westRimX = -218.0 + Math.sin(z * 0.016) * 28.0 + Math.cos(z * 0.034) * 15.0
      const northRimZ = -485.0 + Math.sin(x * 0.014) * 34.0 + Math.cos(x * 0.031) * 18.0
      const eastRimX = 455.0 + Math.sin(z * 0.015) * 32.0 + Math.cos(z * 0.033) * 16.0
      const rimInsideDist = Math.min(x - westRimX, z - northRimZ, eastRimX - x)

      // Keep a scenic emerald lagoon moat around the Island Pavilion (348, -435)
      const dIsland = Math.hypot(x - 348.0, z + 435.0)
      if (dIsland >= 27.0 && dIsland <= 62.0) {
        const moatT =
          THREE.MathUtils.smoothstep(dIsland, 27.0, 34.0) *
          THREE.MathUtils.smoothstep(62.0, 50.0, dIsland)
        sceneY = THREE.MathUtils.lerp(sceneY, RESERVOIR_WATER_Y - 4.2, moatT)
      } else if (rimInsideDist < 46.0 && dIsland > 32.0) {
        const innerRise = THREE.MathUtils.smoothstep(46.0 - rimInsideDist, 0.0, 56.0)
        const westOuterTaper = THREE.MathUtils.smoothstep(x, -275.0, -235.0)
        const rimT = innerRise * (x < -218.0 ? 0.35 + 0.65 * westOuterTaper : 1.0)
        const karstPeak =
          14.0 +
          Math.abs(Math.sin(x * 0.021 + z * 0.017)) * 28.0 +
          Math.abs(Math.cos(x * 0.037 - z * 0.029)) * 18.0
        const rimTargetY = RESERVOIR_WATER_Y + 4.8 + rimT * karstPeak
        sceneY = THREE.MathUtils.lerp(sceneY, Math.max(sceneY, rimTargetY), innerRise)
      }
    }

    // Carve downstream Sông Gâm canyon channel along the river polyline with organic bank undulation
    if (!upstream && riverWay.length > 1) {
      const dRiver = pointToPolylineDist(x, z, [[-16, 16], ...riverWay])
      const dWheel1 = Math.hypot(x + 144.5, z - 105.0)
      const dWheel2 = Math.hypot(x + 159.5, z - 110.8)
      const dWheel3 = Math.hypot(x + 235.5, z - 141.5)
      const dBridge = Math.hypot(x + 205.0, z - 105.0)
      const structureTaper = THREE.MathUtils.smoothstep(
        Math.min(dWheel1, dWheel2, dWheel3, dBridge - 18.0),
        10.0,
        28.0,
      )
      const bankWave =
        (Math.sin(x * 0.036 + z * 0.029) * 3.4 + Math.cos(x * 0.072 - z * 0.058) * 1.9) *
        structureTaper
      const riverHalfWidth = 34.0 + bankWave
      const bankMinY = Math.max(
        sceneY,
        RIVER_WATER_Y + 2.8 + Math.min(8.0, Math.max(0, dRiver - riverHalfWidth) * 0.08),
      )
      if (dRiver < riverHalfWidth * 1.35) {
        const t = THREE.MathUtils.clamp(1.0 - (dRiver - 16.0) / (riverHalfWidth * 0.9), 0, 1)
        const smoothT = t * t * (3 - 2 * t)
        const riverBedY = RIVER_WATER_Y - 4.8
        sceneY = THREE.MathUtils.lerp(bankMinY, riverBedY, smoothT)
      } else {
        sceneY = bankMinY
      }
    }

    // Gentle stepped rice terrace sculpting in the downstream Sông Gâm valley (Class 40)
    if (!upstream && sceneY > RIVER_WATER_Y + 2.5 && sceneY < RIVER_WATER_Y + 18.0 && z > 120) {
      const stepSize = 2.2
      const stepped = Math.round(sceneY / stepSize) * stepSize
      sceneY = THREE.MathUtils.lerp(sceneY, stepped, 0.35)
    }

    // Phase 2.2, 2.5 & 2.6 Unified Civil-Engineered Grading for Roads, Intersections, Dead-End Turnarounds,
    // Building Pads & Driveways:
    // - Guarantees coplanar road-to-road junctions (Δy = 0.00m) with zero highway cutovers
    // - Guarantees flat turnaround plazas at the end of every way so characters never fall off a cliff
    // - Guarantees gentle building driveways (grade <= 3%) with zero steep cliff ski-jumps
    const dBridgeCenter = Math.hypot(x + 205.0, z - 105.0)
    const bridgeChannelMask = THREE.MathUtils.smoothstep(dBridgeCenter, 46.0, 52.5)
    let sumWeightedY = 0
    let sumWeight = 0
    let maxBlend = 0

    const accumulateFeature = (
      dist: number,
      targetY: number,
      innerR: number,
      outerR: number,
      mask = 1.0,
      flatHalfW = 0.0,
    ) => {
      if (dist >= outerR || mask <= 0.0001) return
      const u = THREE.MathUtils.clamp((outerR - dist) / (outerR - innerR), 0, 1)
      const s = u * u * (3 - 2 * u) * mask
      if (s > maxBlend) maxBlend = s
      const effDist = Math.max(0, dist - flatHalfW)
      const w = (s * s) / Math.pow(effDist + 0.35, 3)
      sumWeightedY += w * targetY
      sumWeight += w
    }

    // 1. Road corridors (flatHalfW = 6.2m guarantees level cross-sections across the entire road width)
    let minRoadPolylineDist = Infinity
    for (const r of roads) {
      if (r.id === 'way_dam_crest_road') continue
      const pts = r.points_xz
      const nodeTargets = ROAD_NODE_TARGET_Y[r.id]
      if (!nodeTargets || nodeTargets.length !== pts.length) continue
      const mask = r.id === 'way_song_gam_valley_road' ? bridgeChannelMask : 1.0
      for (let i = 0; i < pts.length - 1; i++) {
        const res = pointToSegmentDist2D(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
        if (res.dist < minRoadPolylineDist) minRoadPolylineDist = res.dist
        if (res.dist < 24.0) {
          const segY = nodeTargets[i] + res.t * (nodeTargets[i + 1] - nodeTargets[i])
          accumulateFeature(res.dist, segY, 13.5, 24.0, mask, 6.2)
        }
      }
    }

    // 2. Turnaround Cul-de-sacs & Intersection Plazas
    for (const plaza of TURNAROUND_PLAZAS) {
      const dPlaza = Math.hypot(x - plaza.x, z - plaza.z)
      accumulateFeature(dPlaza, plaza.targetY, plaza.innerR, plaza.outerR, 1.0, 10.5)
    }

    // 3. Building Pads & Gentle Driveway Corridors (masked outside roadbeds so driveways never hump the road)
    const drivewayRoadMask = THREE.MathUtils.smoothstep(minRoadPolylineDist, 4.4, 7.2)
    for (const b of buildings) {
      const cfg = BUILDING_PAD_TARGET_Y[b.id]
      if (!cfg) continue
      const dBldg = Math.hypot(x - b.x, z - b.z)
      const padMask = b.id === 'bldg_powerhouse' ? 1.0 : drivewayRoadMask
      accumulateFeature(dBldg, cfg.padY, 13.5, 24.0, padMask, 9.5)

      if (b.id !== 'bldg_island_pavilion') {
        const access = (b as { access_road_xz?: number[] }).access_road_xz
        if (access && access.length === 2) {
          const dx = access[0] - b.x
          const dz = access[1] - b.z
          const len = Math.hypot(dx, dz) || 1
          const startX = b.x + (dx / len) * 3.8
          const startZ = b.z + (dz / len) * 3.8
          const endStop = b.id === 'bldg_powerhouse' ? 0.0 : 5.2
          const endX = access[0] - (dx / len) * endStop
          const endZ = access[1] - (dz / len) * endStop
          const res = pointToSegmentDist2D(x, z, startX, startZ, endX, endZ)
          if (res.dist < 15.0) {
            const driveY = cfg.padY + res.t * (cfg.accessY - cfg.padY)
            accumulateFeature(res.dist, driveY, 7.5, 15.0, padMask, 3.2)
          }
        }
      }
    }

    if (sumWeight > 0 && maxBlend > 0) {
      const combinedTargetY = sumWeightedY / sumWeight
      sceneY = THREE.MathUtils.lerp(sceneY, combinedTargetY, maxBlend)
    }

    // Pin the inner core of every turnaround cul-de-sac and multi-way road junction to its exact coplanar targetY
    for (const plaza of TURNAROUND_PLAZAS) {
      const dPlaza = Math.hypot(x - plaza.x, z - plaza.z)
      if (dPlaza < plaza.innerR) {
        const pinT = THREE.MathUtils.smoothstep(plaza.innerR - dPlaza, 0, 5.5)
        sceneY = THREE.MathUtils.lerp(sceneY, plaza.targetY, pinT)
      }
    }

    // Excavate the concrete stilling basin & tailrace footprint so hillside building terraces never poke into the spillway bays
    const damLocalX = damUpstreamSignedDistance(x, z)
    const damLocalZ = (x + 5.0) * 0.6936 + z * 0.7203
    if (damLocalX >= -46.0 && damLocalX <= 2.0 && Math.abs(damLocalZ) <= 55.5) {
      sceneY = Math.min(sceneY, RIVER_WATER_Y - 3.6)
    }

    // Connect the Bến Thuyền Pavilion peninsula (196, 78) & Cây Còn plaza (205, 68) smoothly to the eastern meadow hill (224, 82)
    // so no pinched shallow water triangles form around the marina promenade shoreline
    const dMarinaSaddle = Math.min(
      Math.hypot(x - 224.0, z - 82.0),
      Math.hypot(x - 208.0, z - 72.0) * 1.15,
    )
    if (dMarinaSaddle < 36.0) {
      const sadT = THREE.MathUtils.smoothstep(36.0 - dMarinaSaddle, 0, 22.0)
      sceneY = THREE.MathUtils.lerp(sceneY, Math.max(sceneY, RESERVOIR_WATER_Y + 3.0), sadT)
    }

    return sceneY
  }

  const getWalkableSurfaceHeight = (x: number, z: number): number => {
    // 1. Na Hang Dam Crest Highway (`way_dam_crest_road`, (-135,-135) to (125,135))
    const damLocalX = damUpstreamSignedDistance(x, z)
    const damLocalZ = (x + 5.0) * 0.6936 + z * 0.7203
    if (Math.abs(damLocalX) <= 8.5 && Math.abs(damLocalZ) <= 192.0) {
      return DAM_CREST_Y + 1.2
    }

    // 2. Cầu Sông Gâm Bridge Deck & Graded Approach Ramps (`SongGamValleyBridge` at (-205, 105))
    const distBridge = Math.hypot(x + 205.0, z - 105.0)
    const bridgeDeckTopY = RIVER_WATER_Y + 7.22
    const roadDist = getRoadDistance(x, z)
    if (distBridge <= 53.0 && roadDist <= 8.0) {
      return bridgeDeckTopY
    }
    if (distBridge < 86.0 && roadDist <= 8.0) {
      const ramp = THREE.MathUtils.smoothstep(86.0 - distBridge, 0, 33.0)
      const baseRoadY = sampleTerrainHeightLut(x, z) + ROAD_SURFACE_OFFSET
      return THREE.MathUtils.lerp(baseRoadY, Math.max(baseRoadY, bridgeDeckTopY), ramp)
    }

    // 3. Bến Thuyền Marina Pier Deck (`(176, 54)` rotated by `0.68 rad`)
    const dxPier = x - 176.0
    const dzPier = z - 54.0
    const cosP = Math.cos(-0.68)
    const sinP = Math.sin(-0.68)
    const pierLocalX = dxPier * cosP - dzPier * sinP
    const pierLocalZ = dxPier * sinP + dzPier * cosP
    if (Math.abs(pierLocalX) <= 4.4 && Math.abs(pierLocalZ) <= 36.0) {
      return RESERVOIR_WATER_Y + 1.95
    }

    // 4. Turnaround Plazas & Intersection Roundels (`+0.06m` flush top surface)
    for (const plaza of TURNAROUND_PLAZAS) {
      if (Math.hypot(x - plaza.x, z - plaza.z) <= 9.6) {
        return plaza.targetY + ROAD_SURFACE_OFFSET
      }
    }

    // 5. Primary/Secondary Roads & Building Driveways (flush road surface `+0.06m` above graded terrain)
    const groundY = sampleTerrainHeightLut(x, z)
    if (roadDist <= 6.8) {
      return groundY + ROAD_SURFACE_OFFSET
    }

    return groundY
  }

  // Phase 2.10 Performance Optimization: Pre-baked 361x361 Float32Array Height Lookup Table (LUT)
  // Eliminates 900,000+ redundant analytical road/plaza/DEM evaluations during mesh build & 60 FPS loops
  const LUT_SEGS = 360
  const LUT_STRIDE = LUT_SEGS + 1
  const terrainHeightLut = new Float32Array(LUT_STRIDE * LUT_STRIDE)
  const halfW = WORLD_SIZE * 0.5
  const stepM = WORLD_SIZE / LUT_SEGS
  for (let iz = 0; iz < LUT_STRIDE; iz++) {
    const gz = -halfW + iz * stepM
    const rowOffset = iz * LUT_STRIDE
    for (let ix = 0; ix < LUT_STRIDE; ix++) {
      const gx = -halfW + ix * stepM
      terrainHeightLut[rowOffset + ix] = getRawCarvedHeight(gx, gz)
    }
  }

  const sampleTerrainHeightLut = (x: number, z: number): number => {
    const u = THREE.MathUtils.clamp((x + halfW) / WORLD_SIZE, 0, 0.999999)
    const v = THREE.MathUtils.clamp((z + halfW) / WORLD_SIZE, 0, 0.999999)
    const fx = u * LUT_SEGS
    const fz = v * LUT_SEGS
    const ix = Math.floor(fx)
    const iz = Math.floor(fz)
    const tx = fx - ix
    const tz = fz - iz
    const row0 = iz * LUT_STRIDE + ix
    const row1 = row0 + LUT_STRIDE
    const h00 = terrainHeightLut[row0]
    const h10 = terrainHeightLut[row0 + 1]
    const h01 = terrainHeightLut[row1]
    const h11 = terrainHeightLut[row1 + 1]
    const h0 = h00 + (h10 - h00) * tx
    const h1 = h01 + (h11 - h01) * tx
    return h0 + (h1 - h0) * tz
  }

  const getSlope = (x: number, z: number): number => {
    const eps = 3.0
    const hx = (sampleTerrainHeightLut(x + eps, z) - sampleTerrainHeightLut(x - eps, z)) / (2 * eps)
    const hz = (sampleTerrainHeightLut(x, z + eps) - sampleTerrainHeightLut(x, z - eps)) / (2 * eps)
    return Math.atan(Math.hypot(hx, hz))
  }

  const getWaterHeight = (x: number, z: number): number | null => {
    const y = sampleTerrainHeightLut(x, z)
    if (isUpstreamOfDam(x, z) && y < RESERVOIR_WATER_Y - 0.12) {
      return RESERVOIR_WATER_Y
    }
    if (!isUpstreamOfDam(x, z) && y < RIVER_WATER_Y - 0.1) {
      return RIVER_WATER_Y
    }
    return null
  }

  const getWorldCoverClass = (x: number, z: number): number => {
    if (getWaterHeight(x, z) !== null) return 80
    if (getRoadDistance(x, z) < 11) return 50
    const y = sampleTerrainHeightLut(x, z)
    if (!isUpstreamOfDam(x, z) && y < RIVER_WATER_Y + 18.0 && z > 100) {
      return 40 // Downstream valley rice terraces & farmland
    }
    if (y < RESERVOIR_WATER_Y + 16.0) {
      return 30 // Lakeside & valley lush meadow
    }
    return 10 // Limestone karst tropical forest
  }

  return {
    getTerrainHeight: sampleTerrainHeightLut,
    getWalkableSurfaceHeight,
    getWaterHeight,
    getSlope,
    getWorldCoverClass,
    getRoadDistance,
    getBuildingDistance,
    worldSize: WORLD_SIZE,
    reservoirWaterY: RESERVOIR_WATER_Y,
    riverWaterY: RIVER_WATER_Y,
  }
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/**
 * Generates a high-resolution (4096x4096) world-space CanvasTexture that paints all terrestrial
 * OpenStreetMap roads, coplanar road junctions, interior dead-end turnaround cul-de-sacs, and
 * building driveways directly onto the Copernicus DEM terrain surface.
 *
 * Multi-pass painter's union guarantees 100% seamless T-junctions, 4-way intersections, and
 * driveway throats with zero overlapping 3D ribbon meshes, zero UV seams, and zero elevation steps.
 */
function createTerrainRoadOverlayTexture(): THREE.CanvasTexture {
  const size = 4096
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas)
    fallback.needsUpdate = true
    return fallback
  }

  ctx.clearRect(0, 0, size, size)

  const toPxX = (x: number): number => ((x + WORLD_SIZE * 0.5) / WORLD_SIZE) * size
  const toPxY = (z: number): number => ((z + WORLD_SIZE * 0.5) / WORLD_SIZE) * size
  const mToPx = (m: number): number => (m / WORLD_SIZE) * size

  // 1. Create world-space tileable weathered asphalt & highland cobblestone patterns
  const createAsphaltPattern = (): CanvasPattern | string => {
    const pCanvas = document.createElement('canvas')
    pCanvas.width = 64
    pCanvas.height = 64
    const pCtx = pCanvas.getContext('2d')
    if (!pCtx) return '#484542'
    pCtx.fillStyle = '#484542'
    pCtx.fillRect(0, 0, 64, 64)
    const pRand = seededRandom(2791)
    for (let i = 0; i < 220; i++) {
      const px = Math.floor(pRand() * 64)
      const py = Math.floor(pRand() * 64)
      pCtx.fillStyle = i % 3 === 0 ? '#55514d' : i % 3 === 1 ? '#3f3c39' : '#5e5954'
      pCtx.fillRect(px, py, 2, 2)
    }
    return ctx.createPattern(pCanvas, 'repeat') ?? '#484542'
  }

  const createCobblestonePattern = (): CanvasPattern | string => {
    const pCanvas = document.createElement('canvas')
    pCanvas.width = 64
    pCanvas.height = 64
    const pCtx = pCanvas.getContext('2d')
    if (!pCtx) return '#b59b80'
    pCtx.fillStyle = '#967d63'
    pCtx.fillRect(0, 0, 64, 64)
    const shades = ['#bca287', '#b2977b', '#c4aa8e', '#a98e73']
    const rows = 4
    const cols = 4
    const rowH = 64 / rows
    const colW = 64 / cols
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (colW * 0.5)
      for (let c = -1; c <= cols; c++) {
        pCtx.fillStyle = shades[(r * 3 + c + 4) % shades.length]
        pCtx.fillRect(c * colW + offset + 1.5, r * rowH + 1.5, colW - 3, rowH - 3)
      }
    }
    return ctx.createPattern(pCanvas, 'repeat') ?? '#b59b80'
  }

  const asphaltStyle = createAsphaltPattern()
  const cobblestoneStyle = createCobblestonePattern()

  // 2. Sample smooth Catmull-Rom splines for all terrestrial roads
  interface SampledRoad {
    id: string
    isPrimary: boolean
    widthM: number
    segments: [number, number][][]
  }

  const sampledRoads: SampledRoad[] = []
  const primaryPolylines: number[][][] = []

  for (const road of blueprintData.openstreetmap.roads) {
    if (road.id === 'way_dam_crest_road') continue
    const isPrimary = road.highway === 'primary' || road.id === 'way_song_gam_valley_road'
    const widthM = road.highway === 'primary' ? 10.8 : road.id === 'way_pier_branch' ? 7.4 : 8.2
    const rawPts: number[][] = road.points_xz.map(([x, z]) => [x, z])
    if (road.id === 'way_pier_branch') {
      rawPts.push([190, 84])
    } else if (road.id === 'way_pac_ta_north_road') {
      rawPts.push([-237, -233])
    }
    if (isPrimary) {
      primaryPolylines.push(rawPts)
    }

    const curve = new THREE.CatmullRomCurve3(rawPts.map(([x, z]) => new THREE.Vector3(x, 0, z)))
    const pts = curve.getSpacedPoints(220)

    const segments: [number, number][][] = []
    let currentSeg: [number, number][] = []
    for (const p of pts) {
      // Clip the underwater river span of way_song_gam_valley_road where the elevated 3D bridge spans (-205, 105)
      if (road.id === 'way_song_gam_valley_road' && Math.hypot(p.x + 205.0, p.z - 105.0) < 49.5) {
        if (currentSeg.length > 1) segments.push(currentSeg)
        currentSeg = []
        continue
      }
      currentSeg.push([p.x, p.z])
    }
    if (currentSeg.length > 1) segments.push(currentSeg)
    sampledRoads.push({ id: road.id, isPrimary, widthM, segments })
  }

  const distToPrimaryRoad = (x: number, z: number): number => {
    let minD = Infinity
    for (const poly of primaryPolylines) {
      const d = pointToPolylineDist(x, z, poly)
      if (d < minD) minD = d
    }
    return minD
  }

  // 3. Collect all terrestrial building driveways
  interface SampledDriveway {
    id: string
    startX: number
    startZ: number
    endX: number
    endZ: number
    throatX: number
    throatZ: number
     flareX: number
    flareZ: number
    widthM: number
    connectsPrimary: boolean
  }

  const driveways: SampledDriveway[] = []
  for (const b of blueprintData.openstreetmap.buildings) {
    if (b.id === 'bldg_island_pavilion') continue
    const access = (b as { access_road_xz?: number[] }).access_road_xz
    if (!access || access.length !== 2) continue
    const dx = access[0] - b.x
    const dz = access[1] - b.z
    const len = Math.hypot(dx, dz) || 1
    const ux = dx / len
    const uz = dz / len
    const startX = b.x + ux * 3.0
    const startZ = b.z + uz * 3.0
    const endX = access[0]
    const endZ = access[1]
    const connectsPrimary = distToPrimaryRoad(endX, endZ) < 3.5
    const throatX = access[0] - ux * (connectsPrimary ? 2.6 : 0.0)
    const throatZ = access[1] - uz * (connectsPrimary ? 2.6 : 0.0)
    const flareX = access[0] - ux * (connectsPrimary ? 5.1 : 3.8)
    const flareZ = access[1] - uz * (connectsPrimary ? 5.1 : 3.8)
    driveways.push({
      id: b.id,
      startX,
      startZ,
      endX,
      endZ,
      throatX,
      throatZ,
      flareX,
      flareZ,
      widthM: 4.4,
      connectsPrimary,
    })
  }

  const strokeSegment = (pts: [number, number][], widthM: number, style: string | CanvasPattern) => {
    if (pts.length < 2) return
    ctx.beginPath()
    ctx.moveTo(toPxX(pts[0][0]), toPxY(pts[0][1]))
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(toPxX(pts[i][0]), toPxY(pts[i][1]))
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = mToPx(widthM)
    ctx.strokeStyle = style
    ctx.stroke()
  }

  const fillDisc = (x: number, z: number, radiusM: number, style: string | CanvasPattern) => {
    ctx.beginPath()
    ctx.arc(toPxX(x), toPxY(z), mToPx(radiusM), 0, Math.PI * 2)
    ctx.fillStyle = style
    ctx.fill()
  }

  // ── PASS 1: Feathered Compacted Earth / Gravel Road Shoulder Halo ──
  for (const [extraW, alpha] of [
    [3.2, 'rgba(154, 124, 92, 0.42)'],
    [1.8, 'rgba(166, 136, 102, 0.78)'],
  ] as const) {
    for (const r of sampledRoads) {
      for (const seg of r.segments) {
        strokeSegment(seg, r.widthM + extraW, alpha)
      }
    }
    for (const d of driveways) {
      strokeSegment(
        [
          [d.startX, d.startZ],
          [d.endX, d.endZ],
        ],
        d.widthM + extraW * 0.85,
        alpha,
      )
      fillDisc(d.startX, d.startZ, d.widthM * 0.58 + extraW * 0.45, alpha)
      fillDisc(d.flareX, d.flareZ, d.widthM * 0.68 + extraW * 0.45, alpha)
    }
    for (const plaza of TURNAROUND_PLAZAS) {
      const baseR = plaza.isDeadEnd ? 8.8 : 6.4
      fillDisc(plaza.x, plaza.z, baseR + extraW * 0.55, alpha)
    }
  }

  // ── PASS 2: Continuous Outer Stone Curb Border Around the Entire Unioned Network ──
  const curbOuterColor = '#bcb4a5'
  const curbInnerColor = '#ded8cb'
  for (const [curbAdd, col] of [
    [0.95, curbOuterColor],
    [0.55, curbInnerColor],
  ] as const) {
    for (const r of sampledRoads) {
      for (const seg of r.segments) {
        strokeSegment(seg, r.widthM + curbAdd, col)
      }
    }
    for (const d of driveways) {
      strokeSegment(
        [
          [d.startX, d.startZ],
          [d.endX, d.endZ],
        ],
        d.widthM + curbAdd,
        col,
      )
      fillDisc(d.startX, d.startZ, (d.widthM + curbAdd) * 0.56, col)
      fillDisc(d.flareX, d.flareZ, (d.widthM + curbAdd) * 0.68, col)
    }
    for (const plaza of TURNAROUND_PLAZAS) {
      const baseR = plaza.isDeadEnd ? 8.8 : 6.4
      fillDisc(plaza.x, plaza.z, baseR + curbAdd * 0.55, col)
    }
  }

  // ── PASS 3: Secondary Roads, Turnaround Cul-de-sacs & Secondary Driveways Cobblestone Interior ──
  for (const plaza of TURNAROUND_PLAZAS) {
    const baseR = plaza.isDeadEnd ? 8.4 : 6.0
    fillDisc(plaza.x, plaza.z, baseR, cobblestoneStyle)
  }
  for (const r of sampledRoads) {
    if (!r.isPrimary) {
      for (const seg of r.segments) {
        strokeSegment(seg, r.widthM - 0.35, cobblestoneStyle)
      }
    }
  }
  for (const d of driveways) {
    strokeSegment(
      [
        [d.startX, d.startZ],
        [d.throatX, d.throatZ],
      ],
      d.widthM - 0.25,
      cobblestoneStyle,
    )
    fillDisc(d.startX, d.startZ, (d.widthM - 0.25) * 0.56, cobblestoneStyle)
    fillDisc(d.flareX, d.flareZ, (d.widthM - 0.25) * 0.68, cobblestoneStyle)
  }

  // ── PASS 4: Primary Highway Outer White Edge Stripe ──
  for (const r of sampledRoads) {
    if (r.isPrimary) {
      for (const seg of r.segments) {
        strokeSegment(seg, r.widthM - 0.3, '#f3f0e8')
      }
    }
  }

  // ── PASS 5: Re-open Secondary Branch & Driveway Throats Across Primary Highway Edge Lines ──
  for (const r of sampledRoads) {
    if (!r.isPrimary) {
      for (const seg of r.segments) {
        strokeSegment(seg, r.widthM - 0.45, cobblestoneStyle)
      }
    }
  }
  for (const d of driveways) {
    if (d.connectsPrimary) {
      strokeSegment(
        [
          [d.startX, d.startZ],
          [d.throatX, d.throatZ],
        ],
        d.widthM - 0.3,
        cobblestoneStyle,
      )
      fillDisc(d.flareX, d.flareZ, (d.widthM - 0.3) * 0.68, cobblestoneStyle)
    }
  }

  // ── PASS 6: Primary Highway Unbroken Dark Asphalt Carriageway (9.2m wide) ──
  for (const r of sampledRoads) {
    if (r.isPrimary) {
      for (const seg of r.segments) {
        strokeSegment(seg, r.widthM - 1.4, asphaltStyle)
      }
    }
  }
  for (const plaza of TURNAROUND_PLAZAS) {
    if (!plaza.isDeadEnd) {
      fillDisc(plaza.x, plaza.z, 4.7, asphaltStyle)
    }
  }

  // ── PASS 7: Primary Highway Dashed Yellow Centerline (Paused Inside Multi-Way Intersections) ──
  ctx.save()
  ctx.setLineDash([mToPx(3.4), mToPx(2.8)])
  for (const r of sampledRoads) {
    if (!r.isPrimary) continue
    for (const seg of r.segments) {
      let subSeg: [number, number][] = []
      for (const [px, pz] of seg) {
        const nearJunction = TURNAROUND_PLAZAS.some(
          (pl) => !pl.isDeadEnd && Math.hypot(px - pl.x, pz - pl.z) < 7.2,
        )
        if (nearJunction) {
          if (subSeg.length > 1) strokeSegment(subSeg, 0.34, '#f0be42')
          subSeg = []
        } else {
          subSeg.push([px, pz])
        }
      }
      if (subSeg.length > 1) strokeSegment(subSeg, 0.34, '#f0be42')
    }
  }
  ctx.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 8
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export const sharedTerrainWeatherUniforms = {
  uSnowFrost: { value: 0.0 },
  uWetness: { value: 0.0 },
  uSunDirection: { value: new THREE.Vector3(0.52, 0.78, 0.34).normalize() },
  uDayFactor: { value: 1.0 },
  uGoldenFactor: { value: 0.0 },
  uSkyHorizonColor: { value: new THREE.Color('#e8f6f9') },
  uSkyZenithColor: { value: new THREE.Color('#2f80ed') },
}

/**
 * Builds the polished 3D terrain & limestone karst mountain group for Hồ thủy điện Na Hang,
 * including terrain-integrated roads, driveways, turnaround plazas, procedural limestone rock crags,
 * cliff strata, and riverbank boulders.
 */
export function buildNaHangTerrainAndMountains(
  sampler: NaHangHeightSampler,
  assets?: NaHangAssetBundle,
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'NaHangTerrainAndMountains'

  const segs = 360
  const geom = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs)
  geom.rotateX(-Math.PI / 2)

  const pos = geom.attributes.position
  const colors = new Float32Array(pos.count * 3)

  // Sentinel-2 + Studio Ghibli Painterly Palette
  const colLakeBed = new THREE.Color('#0f5349')
  const colSandShore = new THREE.Color('#d8c9a3')
  const colTerraceGold = new THREE.Color('#b8d14b')
  const colTerraceBund = new THREE.Color('#6b8f35')
  const colLushMeadow = new THREE.Color('#68b03e')
  const colKarstForest = new THREE.Color('#275e2b')
  const colKarstForestSun = new THREE.Color('#488a35')
  const colKarstCliff = new THREE.Color('#8c9490')
  const colKarstCliffDark = new THREE.Color('#676e6b')
  const colKarstMoss = new THREE.Color('#4d7a3e')
  const colRoadShoulder = new THREE.Color('#b8875e')
  const tmpColor = new THREE.Color()

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const y = sampler.getTerrainHeight(x, z)
    pos.setY(i, y)

    const slope = sampler.getSlope(x, z)
    const roadDist = sampler.getRoadDistance(x, z)
    const wc = sampler.getWorldCoverClass(x, z)
    const waterY = sampler.getWaterHeight(x, z)

    if (waterY !== null) {
      const depth = Math.max(0, waterY - y)
      if (isUpstreamOfDam(x, z)) {
        tmpColor.lerpColors(colSandShore, colLakeBed, Math.min(1, depth / 4.0))
      } else {
        tmpColor.lerpColors(colLushMeadow, colLakeBed, Math.min(1, depth / 2.2))
      }
    } else if (roadDist < 8.0) {
      tmpColor.copy(colRoadShoulder)
    } else if (slope > 0.58 && y > RESERVOIR_WATER_Y + 12.0) {
      // Exposed Copernicus DEM Limestone Karst Cliff with geological strata bands on high peaks
      const strata = 0.5 + 0.5 * Math.sin(y * 0.65 + x * 0.05)
      tmpColor.lerpColors(colKarstCliffDark, colKarstCliff, strata)
      if (slope < 0.72) {
        tmpColor.lerp(colKarstMoss, 0.35)
      }
    } else if (wc === 40) {
      // Golden-green stepped rice terraces in the Sông Gâm valley
      const stepPhase = Math.abs(Math.sin(y * 1.45))
      tmpColor.lerpColors(colTerraceBund, colTerraceGold, stepPhase)
    } else if (wc === 30) {
      const sunPatch = 0.5 + 0.5 * Math.sin(x * 0.022 + z * 0.018)
      tmpColor.lerpColors(colLushMeadow, colTerraceGold, sunPatch * 0.32)
    } else {
      // ESA WorldCover Class 10: Tropical Karst Forest
      const canopyVar = 0.5 + 0.5 * Math.cos(x * 0.028 - z * 0.024)
      tmpColor.lerpColors(colKarstForest, colKarstForestSun, canopyVar * 0.6)
      if (slope > 0.48 && y > RESERVOIR_WATER_Y + 14.0) {
        tmpColor.lerp(colKarstCliff, Math.min(1.0, (slope - 0.48) / 0.22))
      }
    }

    colors[i * 3] = tmpColor.r
    colors[i * 3 + 1] = tmpColor.g
    colors[i * 3 + 2] = tmpColor.b
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geom.computeVertexNormals()

  const roadOverlayTex = createTerrainRoadOverlayTexture()
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
  })
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadOverlayMap = { value: roadOverlayTex }
    shader.uniforms.uSnowFrost = sharedTerrainWeatherUniforms.uSnowFrost
    shader.uniforms.uWetness = sharedTerrainWeatherUniforms.uWetness
    shader.uniforms.uSunDirection = sharedTerrainWeatherUniforms.uSunDirection
    shader.uniforms.uDayFactor = sharedTerrainWeatherUniforms.uDayFactor
    shader.uniforms.uGoldenFactor = sharedTerrainWeatherUniforms.uGoldenFactor
    shader.uniforms.uSkyHorizonColor = sharedTerrainWeatherUniforms.uSkyHorizonColor
    shader.uniforms.uSkyZenithColor = sharedTerrainWeatherUniforms.uSkyZenithColor
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vRoadUv;
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTerrainWorldPos = position.xyz;
vTerrainWorldNormal = normalize(normal);
vRoadUv = vec2((position.x + 600.0) / 1200.0, 1.0 - (position.z + 600.0) / 1200.0);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uRoadOverlayMap;
uniform float uSnowFrost;
uniform float uWetness;
uniform vec3 uSunDirection;
uniform float uDayFactor;
uniform float uGoldenFactor;
uniform vec3 uSkyHorizonColor;
uniform vec3 uSkyZenithColor;
varying vec2 vRoadUv;
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec4 roadSample = texture2D(uRoadOverlayMap, vRoadUv);
if (roadSample.a > 0.01) {
  float microGrain = 0.96 + 0.04 * sin(vTerrainWorldPos.x * 3.8 + cos(vTerrainWorldPos.z * 4.1));
  diffuseColor.rgb = mix(diffuseColor.rgb, roadSample.rgb * microGrain, roadSample.a);
}
if (uWetness > 0.01) {
  float wetDarken = 1.0 - uWetness * (roadSample.a > 0.1 ? 0.24 : 0.14);
  diffuseColor.rgb *= wetDarken;
}
if (uSnowFrost > 0.01) {
  float elevFactor = smoothstep(8.0, 48.0, vTerrainWorldPos.y);
  float snowDrift = 0.5 + 0.5 * sin(vTerrainWorldPos.x * 0.055 + cos(vTerrainWorldPos.z * 0.048) * 2.2);
  float roadMask = 1.0 - roadSample.a * 0.48;
  float snowMix = clamp(uSnowFrost * (0.42 + 0.45 * elevFactor + 0.25 * snowDrift) * roadMask, 0.0, 0.92);
  vec3 snowCol = vec3(0.91, 0.96, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowMix);
}
// Phase 2.11: Warm-to-Cool Ghibli Halftone Shadow Terminator & Cobalt Shadow Chromaticity Lift
float ndlTerrain = dot(normalize(vTerrainWorldNormal), normalize(uSunDirection));
float terminatorWarmth = smoothstep(-0.18, 0.06, ndlTerrain) * (1.0 - smoothstep(0.06, 0.38, ndlTerrain)) * uDayFactor;
diffuseColor.rgb += vec3(1.0, 0.54, 0.26) * terminatorWarmth * (0.07 + 0.11 * uGoldenFactor);
float shadowCoolMask = (1.0 - smoothstep(-0.35, 0.02, ndlTerrain)) * uDayFactor;
vec3 shadowCoolTint = mix(uSkyZenithColor, vec3(0.18, 0.34, 0.58), 0.55);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72 + shadowCoolTint * 0.28, shadowCoolMask * 0.32);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// Phase 2.11: Dynamic Wet-Surface Specular Micro-Reflections (rain/drizzle road & stone sheen)
if (uWetness > 0.01) {
  float targetWetRough = roadSample.a > 0.1 ? 0.20 : 0.34;
  roughnessFactor = mix(roughnessFactor, targetWetRough, uWetness);
}`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
  // Phase 2.11: Dual-Tone Height-Stratified Valley Mist + Directional Solar Mie Aerial Perspective
  vec3 viewDirWorld = normalize(vTerrainWorldPos - cameraPosition);
  float mieScatter = pow(max(dot(viewDirWorld, normalize(uSunDirection)), 0.0), 4.0) * uDayFactor;
  float valleyMistFactor = exp(-max(0.0, vTerrainWorldPos.y - 24.0) * 0.016);
  float effectiveFogDensity = fogDensity * (0.76 + 0.44 * valleyMistFactor);
  float fogFactor = 1.0 - exp(-effectiveFogDensity * effectiveFogDensity * vFogDepth * vFogDepth);
  vec3 mieWarmGlow = mix(uSkyHorizonColor, vec3(1.0, 0.76, 0.46), 0.45 + 0.45 * uGoldenFactor);
  vec3 antiSolarCool = mix(fogColor, uSkyZenithColor, 0.18);
  vec3 dualToneFogColor = mix(antiSolarCool, mieWarmGlow, clamp(mieScatter * 0.75 + uGoldenFactor * 0.22, 0.0, 1.0));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, dualToneFogColor, clamp(fogFactor, 0.0, 1.0));
#endif`,
      )
  }
  terrainMat.customProgramCacheKey = () => 'na_hang_terrain_with_integrated_roads_v3_light_eng'

  const terrainMesh = new THREE.Mesh(geom, terrainMat)
  terrainMesh.receiveShadow = true
  terrainMesh.castShadow = true
  terrainMesh.name = 'CopernicusDEMTerrain'
  group.add(terrainMesh)

  // Phase 2.3 HardCore Polish: Layered Limestone Karst Cliff Ledges (wide geological strata, never tall pinecones)
  const rand = seededRandom(9964)
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#9aa39e',
    roughness: 0.88,
    flatShading: true,
  })
  const mossCapMat = new THREE.MeshStandardMaterial({
    color: '#467d3b',
    roughness: 0.86,
    flatShading: true,
  })

  const cragCount = 165
  const cragGeom = new THREE.DodecahedronGeometry(1.0, 1)
  const capGeom = new THREE.DodecahedronGeometry(0.9, 1)
  const cragInst = new THREE.InstancedMesh(cragGeom, rockMat, cragCount)
  const capInst = new THREE.InstancedMesh(capGeom, mossCapMat, cragCount)
  cragInst.castShadow = true
  cragInst.receiveShadow = true
  capInst.castShadow = true

  const dummy = new THREE.Object3D()
  let cragsPlaced = 0
  for (let i = 0; i < cragCount * 10 && cragsPlaced < cragCount; i++) {
    const rx = (rand() - 0.5) * 1100
    const rz = (rand() - 0.5) * 1100
    if (sampler.getWaterHeight(rx, rz) !== null) continue
    if (sampler.getRoadDistance(rx, rz) < 22) continue
    if (sampler.getBuildingDistance(rx, rz) < 32) continue
    if (sampler.getWorldCoverClass(rx, rz) === 40) continue
    const ry = sampler.getTerrainHeight(rx, rz)
    const slope = sampler.getSlope(rx, rz)

    // Only place limestone cliff ledges on genuinely steep karst mountain faces
    if (slope < 0.52 && ry < RESERVOIR_WATER_Y + 42) continue

    const sx = 5.0 + rand() * 6.5
    const sy = 2.8 + rand() * 3.8
    const sz = 5.0 + rand() * 6.5
    const rotY = rand() * Math.PI * 2

    dummy.position.set(rx, ry + sy * 0.12, rz)
    dummy.rotation.set((rand() - 0.5) * 0.18, rotY, (rand() - 0.5) * 0.18)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    cragInst.setMatrixAt(cragsPlaced, dummy.matrix)

    // Green moss cap on top of each limestone ledge
    dummy.position.set(rx, ry + sy * 0.52, rz)
    dummy.scale.set(sx * 0.88, sy * 0.28, sz * 0.88)
    dummy.updateMatrix()
    capInst.setMatrixAt(cragsPlaced, dummy.matrix)
    cragsPlaced++
  }
  cragInst.count = cragsPlaced
  capInst.count = cragsPlaced
  group.add(cragInst, capInst)

  // Phase 2.1 Detail: Riverbank & Lake-Shoreline Boulders with Painted Stone Masonry Texture
  const boulderMat = new THREE.MeshStandardMaterial({
    color: '#9ca39f',
    map: assets?.textures.stoneMasonry ?? null,
    roughness: 0.85,
  })
  const boulderCount = 160
  const boulderGeom = new THREE.IcosahedronGeometry(1.0, 1)
  const boulderInst = new THREE.InstancedMesh(boulderGeom, boulderMat, boulderCount)
  boulderInst.castShadow = true
  boulderInst.receiveShadow = true

  let bouldersPlaced = 0
  for (let i = 0; i < boulderCount * 12 && bouldersPlaced < boulderCount; i++) {
    const bx = (rand() - 0.5) * 1060
    const bz = (rand() - 0.5) * 1060
    if (sampler.getRoadDistance(bx, bz) < 12) continue
    if (sampler.getBuildingDistance(bx, bz) < 22) continue
    const by = sampler.getTerrainHeight(bx, bz)
    const upstream = isUpstreamOfDam(bx, bz)
    const targetShoreY = upstream ? RESERVOIR_WATER_Y : RIVER_WATER_Y
    if (Math.abs(by - targetShoreY) > 2.6) continue

    const bs = 0.9 + rand() * 2.2
    dummy.position.set(bx, by + bs * 0.2, bz)
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5)
    dummy.scale.set(bs * 1.3, bs * 0.75, bs * 1.1)
    dummy.updateMatrix()
    boulderInst.setMatrixAt(bouldersPlaced++, dummy.matrix)
  }
  boulderInst.count = bouldersPlaced
  group.add(boulderInst)

  // Phase 2.10 Static Matrix Freezing for Static Terrain & Instanced Rock/Boulder Meshes
  for (const staticObj of [terrainMesh, cragInst, capInst, boulderInst]) {
    staticObj.matrixAutoUpdate = false
    staticObj.updateMatrix()
  }

  return group
}
