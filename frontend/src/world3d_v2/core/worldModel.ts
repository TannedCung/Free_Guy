/**
 * Na Hang V2 — World Model (height field, hydrology, terrain-integrated road grading).
 *
 * Pure TypeScript; no three.js. Runs in the browser (scene construction + runtime queries) and in Node
 * (validators execute this exact code through `node --experimental-strip-types`).
 *
 * Pipeline per (x, z):
 *   1. Copernicus GLO-30 bicubic elevation -> scene Y  ((elev - BASE) * VEX)
 *   2. Hydrology carve from signed-distance fields (reservoir from DEM, river from WorldCover class 80)
 *   3. CFRD dam embankment (crest, 1:1.4 upstream face, 1:1.5 bermed downstream face) max-blended
 *   4. Spillway chute + tailrace canal overrides
 *   5. Terrain-integrated road benches, driveways & building pads (ROAD_SURFACE_OFFSET = 0)
 *   6. Baked into a 361 x 361 Float32Array LUT (terrainHeightLut) -> O(1) runtime sampling
 */
import type { BlueprintJson, BuildingJson, LayoutJson, RoadJson, XZ } from './types.ts'
import {
  clamp,
  closestOnPolyline,
  cumulativeLengths,
  fbm,
  lerp,
  orientedRectDistance,
  pointAtStation,
  smoothstep,
} from './mathUtils.ts'

export const WORLD_SIZE = 1200
export const HALF_WORLD = WORLD_SIZE / 2
export const TERRAIN_SEGMENTS = 360
export const LUT_N = TERRAIN_SEGMENTS + 1
export const ROAD_SURFACE_OFFSET = 0.0
/** Interior vs map-boundary road endpoints (dead-end turnaround exception). */
export const MAP_BOUNDARY_ABS = 540
export const CREST_HALF_WIDTH = 6.0
const MASK_N = 241 // 5 m hydrology grid
const MASK_STEP = WORLD_SIZE / (MASK_N - 1)
const ROAD_SAMPLE_STEP = 3.0

export type WaterKind = 'reservoir' | 'river' | null

export interface GradedRoad {
  id: string
  name: string
  cls: 'primary' | 'secondary' | 'driveway'
  width: number
  points: XZ[]
  cum: number[]
  /** dense samples every ~3 m */
  samples: XZ[]
  sampleCum: number[]
  profileY: Float32Array
  bridgeSpans: { from: number; to: number; deckY: number; id: string }[]
  flatHalfW: number
  shoulder: number
  bbox: [number, number, number, number]
  buildingId?: string
}

export interface PadInfo {
  id: string
  x: number
  z: number
  yaw: number
  halfW: number
  halfD: number
  padY: number
  footprint: [number, number]
}

export interface TurnaroundInfo {
  roadId: string
  endX: number
  endZ: number
  x: number
  z: number
  radius: number
  y: number
  atStart: boolean
}

export interface JunctionInfo {
  x: number
  z: number
  y: number
  roads: string[]
}

export interface WorldModel {
  layout: LayoutJson
  blueprint: BlueprintJson
  RESERVOIR_WATER_Y: number
  RIVER_WATER_Y: number
  DAM_CREST_Y: number
  roads: GradedRoad[]
  pads: PadInfo[]
  junctions: JunctionInfo[]
  turnarounds: TurnaroundInfo[]
  terrainHeightLut: Float32Array
  damAxis: { ax: number; az: number; dx: number; dz: number; nx: number; nz: number; length: number; crestLine: XZ[]; crestLength: number }
  damFrame(x: number, z: number): { t: number; s: number }
  damProfileY(x: number, z: number): number
  rawDemElev(x: number, z: number): number
  rawDemSceneY(x: number, z: number): number
  coverClass(x: number, z: number): number
  coverWeights(x: number, z: number): Record<number, number>
  ndvi(x: number, z: number): number
  damUpstreamSignedDistance(x: number, z: number): number
  reservoirDistance(x: number, z: number): number
  riverDistance(x: number, z: number): number
  riverFlowAt(x: number, z: number): [number, number]
  maskGrid: { n: number; step: number; resSdf: Float32Array; rivSdf: Float32Array; flowX: Float32Array; flowZ: Float32Array }
  getRawCarvedHeight(x: number, z: number): number
  getSkirtHeight(x: number, z: number): number
  computeGradedHeight(x: number, z: number): number
  sampleTerrainHeightLut(x: number, z: number): number
  getTerrainHeight(x: number, z: number): number
  getWaterHeight(x: number, z: number): number | null
  getWaterKind(x: number, z: number): WaterKind
  getWalkableSurfaceHeight(x: number, z: number): number
  getRoadDistance(x: number, z: number): number
  getRoadInfo(x: number, z: number): { dist: number; road: GradedRoad | null; station: number }
  getBuildingDistance(x: number, z: number): number
  isOnBridge(x: number, z: number): { deckY: number; id: string } | null
  getSlope(x: number, z: number): number
  surfaceZone(x: number, z: number): string
}

// --------------------------------------------------------------------------------------------
// Grid helpers
// --------------------------------------------------------------------------------------------
function bilinearGrid(grid: Float32Array, n: number, x: number, z: number): number {
  // grid index i -> x = -HALF + i * step ; j -> z = -HALF + j * step  (row j grows SOUTH in scene z)
  const step = WORLD_SIZE / (n - 1)
  const u = clamp((x + HALF_WORLD) / step, 0, n - 1.0001)
  const v = clamp((z + HALF_WORLD) / step, 0, n - 1.0001)
  const i = Math.floor(u)
  const j = Math.floor(v)
  const fu = u - i
  const fv = v - j
  const a = grid[j * n + i]
  const b = grid[j * n + i + 1]
  const c = grid[(j + 1) * n + i]
  const d = grid[(j + 1) * n + i + 1]
  return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv
}

/** Chamfer (5-7) distance transform; returns signed distance in metres (+ inside mask). */
function signedDistanceField(mask: Uint8Array, n: number, step: number): Float32Array {
  const INF = 1e9
  const dIn = new Float32Array(n * n)
  const dOut = new Float32Array(n * n)
  for (let k = 0; k < n * n; k++) {
    dIn[k] = mask[k] ? INF : 0
    dOut[k] = mask[k] ? 0 : INF
  }
  const a = step
  const b = step * Math.SQRT2
  const pass = (d: Float32Array) => {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i
        let v = d[k]
        if (i > 0) v = Math.min(v, d[k - 1] + a)
        if (j > 0) {
          v = Math.min(v, d[k - n] + a)
          if (i > 0) v = Math.min(v, d[k - n - 1] + b)
          if (i < n - 1) v = Math.min(v, d[k - n + 1] + b)
        }
        d[k] = v
      }
    for (let j = n - 1; j >= 0; j--)
      for (let i = n - 1; i >= 0; i--) {
        const k = j * n + i
        let v = d[k]
        if (i < n - 1) v = Math.min(v, d[k + 1] + a)
        if (j < n - 1) {
          v = Math.min(v, d[k + n] + a)
          if (i < n - 1) v = Math.min(v, d[k + n + 1] + b)
          if (i > 0) v = Math.min(v, d[k + n - 1] + b)
        }
        d[k] = v
      }
  }
  pass(dIn)
  pass(dOut)
  const out = new Float32Array(n * n)
  // half-cell offset so the zero crossing sits between a wet and a dry sample
  for (let k = 0; k < n * n; k++) out[k] = mask[k] ? dIn[k] - step * 0.5 : -(dOut[k] - step * 0.5)
  return out
}

function boxSmoothMask(mask: Uint8Array, n: number, threshold: number): Uint8Array {
  const out = new Uint8Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s = 0
      let c = 0
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
          s += mask[jj * n + ii]
          c++
        }
      out[j * n + i] = s / c >= threshold ? 1 : 0
    }
  return out
}

// --------------------------------------------------------------------------------------------
// Factory
// --------------------------------------------------------------------------------------------
export function createWorldModel(blueprint: BlueprintJson, layout: LayoutJson): WorldModel {
  const datum = layout.datum
  const BASE = datum.base_elev_m
  const VEX = datum.vertical_exaggeration
  const RES_Y = datum.RESERVOIR_WATER_Y
  const RIV_Y = datum.RIVER_WATER_Y
  const CREST_Y = datum.DAM_CREST_Y

  // ---- 1. DEM (row 0 = south) ---------------------------------------------------------------
  const demN = blueprint.copernicus_dem.grid_n
  const dem = blueprint.copernicus_dem.elevation_grid_m
  const demAt = (i: number, j: number) => dem[clamp(j, 0, demN - 1)][clamp(i, 0, demN - 1)]
  const cubic = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
  function rawDemElev(x: number, z: number): number {
    const u = clamp((x + HALF_WORLD) / WORLD_SIZE, 0, 0.99999) * (demN - 1)
    const vLat = clamp((HALF_WORLD - z) / WORLD_SIZE, 0, 0.99999) * (demN - 1)
    const i = Math.floor(u)
    const j = Math.floor(vLat)
    const fu = u - i
    const fv = vLat - j
    const rows = [-1, 0, 1, 2].map((dj) => cubic(demAt(i - 1, j + dj), demAt(i, j + dj), demAt(i + 1, j + dj), demAt(i + 2, j + dj), fu))
    return cubic(rows[0], rows[1], rows[2], rows[3], fv)
  }
  const rawDemSceneY = (x: number, z: number) => (rawDemElev(x, z) - BASE) * VEX

  const coverN = blueprint.esa_worldcover.grid_n
  const coverGrid = blueprint.esa_worldcover.class_grid
  function coverClass(x: number, z: number): number {
    const i = clamp(Math.floor(((x + HALF_WORLD) / WORLD_SIZE) * coverN), 0, coverN - 1)
    const j = clamp(Math.floor(((HALF_WORLD - z) / WORLD_SIZE) * coverN), 0, coverN - 1)
    return coverGrid[j][i]
  }
  /** Organic (domain-warped, 3x3 jittered) WorldCover class weights so 10 m pixels never read as blocks. */
  function coverWeights(x: number, z: number): Record<number, number> {
    const wx = x + fbm(x * 0.011, z * 0.011, 3, 91) * 22
    const wz = z + fbm(x * 0.011 + 40, z * 0.011, 3, 92) * 22
    const out: Record<number, number> = {}
    let n = 0
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const c = coverClass(wx + di * 8, wz + dj * 8)
        const w = di === 0 && dj === 0 ? 2 : 1
        out[c] = (out[c] ?? 0) + w
        n += w
      }
    for (const k in out) out[k] /= n
    return out
  }
  const ndviN = blueprint.sentinel2.ndvi_grid_n
  const ndviGrid = blueprint.sentinel2.ndvi_grid
  function ndvi(x: number, z: number): number {
    const u = clamp(((x + HALF_WORLD) / WORLD_SIZE) * ndviN - 0.5, 0, ndviN - 1.001)
    const v = clamp(((HALF_WORLD - z) / WORLD_SIZE) * ndviN - 0.5, 0, ndviN - 1.001)
    const i = Math.floor(u)
    const j = Math.floor(v)
    const fu = u - i
    const fv = v - j
    const g = (ii: number, jj: number) => ndviGrid[jj][ii]
    return lerp(lerp(g(i, j), g(i + 1, j), fu), lerp(g(i, j + 1), g(i + 1, j + 1), fu), fv)
  }

  // ---- 2. Water divide & dam axis ----------------------------------------------------------
  const divide = layout.dam.water_divide
  const divideCum = cumulativeLengths(divide)
  function damUpstreamSignedDistance(x: number, z: number): number {
    // reservoir lies on the LEFT of the divide travel direction (NW -> SE), i.e. signed < 0 in
    // closestOnPolyline's right-positive convention.
    const h = closestOnPolyline(x, z, divide, divideCum)
    return -h.signed
  }
  // crest polyline (OSM crest road): s > 0 upstream (reservoir on the left of travel), t = station
  const crestLine = layout.dam.axis.map((p) => [p[0], p[1]] as XZ)
  const crestCum = cumulativeLengths(crestLine)
  const crestLen = crestCum[crestCum.length - 1]
  const [A, B] = [crestLine[crestLine.length - 2], crestLine[crestLine.length - 1]]
  const axLen = Math.hypot(B[0] - A[0], B[1] - A[1])
  const adx = (B[0] - A[0]) / axLen
  const adz = (B[1] - A[1]) / axLen
  const damAxis = { ax: A[0], az: A[1], dx: adx, dz: adz, nx: adz, nz: -adx, length: axLen, crestLine, crestLength: crestLen }
  /** (t along crest, s signed + upstream). Beyond the ends t < 0 or t > length. */
  function damFrame(x: number, z: number): { t: number; s: number } {
    const h = closestOnPolyline(x, z, crestLine, crestCum)
    let t = h.station
    if (h.segment === 0 && h.t <= 0) {
      const dx0 = crestLine[1][0] - crestLine[0][0]
      const dz0 = crestLine[1][1] - crestLine[0][1]
      const L0 = Math.hypot(dx0, dz0)
      t = ((x - crestLine[0][0]) * dx0 + (z - crestLine[0][1]) * dz0) / L0
    } else if (h.segment === crestLine.length - 2 && h.t >= 1) {
      t = crestLen + ((x - B[0]) * adx + (z - B[1]) * adz)
    }
    const sAbs = t < 0 || t > crestLen ? Math.abs(h.signed) : h.dist
    return { t, s: (h.signed > 0 ? -1 : 1) * sAbs }
  }

  // ---- 3. Hydrology masks + SDFs (5 m) -------------------------------------------------------
  const resMask = new Uint8Array(MASK_N * MASK_N)
  const rivMask = new Uint8Array(MASK_N * MASK_N)
  const tail = layout.powerhouse.tailrace
  const tailCum = cumulativeLengths(tail)
  for (let j = 0; j < MASK_N; j++)
    for (let i = 0; i < MASK_N; i++) {
      const x = -HALF_WORLD + i * MASK_STEP
      const z = -HALF_WORLD + j * MASK_STEP
      const up = damUpstreamSignedDistance(x, z) > 0
      const e = rawDemElev(x, z)
      const k = j * MASK_N + i
      if (up) {
        resMask[k] = e < datum.base_elev_m + RES_Y / VEX + 0.2 ? 1 : 0
      } else {
        const wc = coverClass(x, z) === 80 && e < 50
        const tr = closestOnPolyline(x, z, tail, tailCum).dist < 10.5
        rivMask[k] = wc || tr ? 1 : 0
      }
    }
  // keep only river components hydraulically connected to the map-edge outlets (isolated WorldCover
  // ponds would otherwise be carved into deep pits far below their real surroundings)
  {
    const sm = boxSmoothMask(rivMask, MASK_N, 0.45)
    const keep = new Uint8Array(MASK_N * MASK_N)
    const stack: number[] = []
    for (let j = 0; j < MASK_N; j++)
      for (let i = 0; i < MASK_N; i++)
        if ((i === 0 || j === 0 || i === MASK_N - 1 || j === MASK_N - 1) && sm[j * MASK_N + i]) {
          keep[j * MASK_N + i] = 1
          stack.push(j * MASK_N + i)
        }
    while (stack.length) {
      const k = stack.pop()!
      const i = k % MASK_N
      const j = (k - i) / MASK_N
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= MASK_N || jj >= MASK_N) continue
          const kk = jj * MASK_N + ii
          if (sm[kk] && !keep[kk]) {
            keep[kk] = 1
            stack.push(kk)
          }
        }
    }
    rivMask.set(keep)
  }
  const resSdf = signedDistanceField(boxSmoothMask(resMask, MASK_N, 0.5), MASK_N, MASK_STEP)
  const rivSdf = signedDistanceField(rivMask, MASK_N, MASK_STEP)
  const shoreNoise = (x: number, z: number) => fbm(x * 0.021, z * 0.021, 3, 11) * 4.0
  const reservoirDistance = (x: number, z: number) => bilinearGrid(resSdf, MASK_N, x, z) + shoreNoise(x, z)
  const riverDistance = (x: number, z: number) => bilinearGrid(rivSdf, MASK_N, x, z) + shoreNoise(x + 300, z) * 0.5

  // ---- 3b. River flow field: geodesic BFS distance to the map-edge outlets over the river mask; flow =
  //          descending distance gradient (strictly away from the dam tailrace / spillway plunge pool).
  const rivWet = new Uint8Array(MASK_N * MASK_N)
  for (let k = 0; k < MASK_N * MASK_N; k++) rivWet[k] = rivSdf[k] > -3 ? 1 : 0
  const geo = new Float32Array(MASK_N * MASK_N).fill(1e9)
  for (let j = 0; j < MASK_N; j++)
    for (let i = 0; i < MASK_N; i++) {
      const k = j * MASK_N + i
      if (rivWet[k] && (i === 0 || j === MASK_N - 1)) {
        geo[k] = 0
      }
    }
  // 8-connected chamfer relaxation (isotropic geodesic distance) restricted to wet cells
  const nb: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2]]
  for (let it = 0; it < 14; it++) {
    let changed = false
    const order = it % 2 === 0 ? 1 : -1
    for (let jj0 = 0; jj0 < MASK_N; jj0++) {
      const j = order > 0 ? jj0 : MASK_N - 1 - jj0
      for (let ii0 = 0; ii0 < MASK_N; ii0++) {
        const i = order > 0 ? ii0 : MASK_N - 1 - ii0
        const k = j * MASK_N + i
        if (!rivWet[k]) continue
        let best = geo[k]
        for (const [di, dj, c] of nb) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= MASK_N || jj >= MASK_N) continue
          const v = geo[jj * MASK_N + ii] + c
          if (v < best) best = v
        }
        if (best < geo[k]) {
          geo[k] = best
          changed = true
        }
      }
    }
    if (!changed) break
  }
  const flowX = new Float32Array(MASK_N * MASK_N)
  const flowZ = new Float32Array(MASK_N * MASK_N)
  for (let j = 1; j < MASK_N - 1; j++)
    for (let i = 1; i < MASK_N - 1; i++) {
      const k = j * MASK_N + i
      if (geo[k] >= 1e9) continue
      const g = (kk: number) => (geo[kk] >= 1e9 ? geo[k] + 1 : geo[kk])
      let gx = g(k + 1) - g(k - 1)
      let gz = g(k + MASK_N) - g(k - MASK_N)
      const L = Math.hypot(gx, gz) || 1
      gx /= L
      gz /= L
      flowX[k] = -gx
      flowZ[k] = -gz
    }
  // 2 smoothing passes so the flow map has no 4-connectivity staircase
  for (let pass = 0; pass < 3; pass++) {
    const fx2 = flowX.slice()
    const fz2 = flowZ.slice()
    for (let j = 1; j < MASK_N - 1; j++)
      for (let i = 1; i < MASK_N - 1; i++) {
        const k = j * MASK_N + i
        if (geo[k] >= 1e9) continue
        let sx = 0
        let sz = 0
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            sx += fx2[k + dj * MASK_N + di]
            sz += fz2[k + dj * MASK_N + di]
          }
        const L = Math.hypot(sx, sz) || 1
        flowX[k] = sx / L
        flowZ[k] = sz / L
      }
  }
  const riverFlowAt = (x: number, z: number): [number, number] => {
    const fx = bilinearGrid(flowX, MASK_N, x, z)
    const fz = bilinearGrid(flowZ, MASK_N, x, z)
    const L = Math.hypot(fx, fz)
    return L > 1e-4 ? [fx / L, fz / L] : [0, 0]
  }

  // ---- 4. Spillway frame ---------------------------------------------------------------------
  const sp = layout.spillway
  const spFlow = sp.flow_dir
  const spCenter = sp.centerline.map((p) => [p[0], p[1]] as XZ)
  const approachLen = 46
  const spLine: XZ[] = [[spCenter[0][0] - spFlow[0] * approachLen, spCenter[0][1] - spFlow[1] * approachLen], ...spCenter]
  const spCum = cumulativeLengths(spLine)
  const spTotal = spCum[spCum.length - 1]
  const chuteLen = spTotal - approachLen
  function spillwayHalfWidth(sChute: number): number {
    if (sChute < 0) return sp.weir_width_m / 2 + (-sChute) * 0.35
    return lerp(sp.weir_width_m / 2, sp.end_width_m / 2, smoothstep(0, chuteLen * 0.7, sChute))
  }
  function spillwayFloorY(sChute: number): number {
    if (sChute < 0) return sp.sill_y - 5
    const t = clamp(sChute / chuteLen, 0, 1)
    // ogee crest (first 8 %) -> steep linear chute -> flip-bucket lip -> plunge pool
    const ogee = sp.sill_y - 3 * smoothstep(0, 0.08, t)
    const chute = lerp(sp.sill_y - 3, sp.basin_y + 6, smoothstep(0.08, 0.86, t))
    const bucket = t > 0.86 ? lerp(sp.basin_y + 6, sp.basin_y + 7.5, smoothstep(0.86, 0.93, t)) : chute
    const plunge = t > 0.93 ? lerp(sp.basin_y + 7.5, sp.basin_y, smoothstep(0.93, 1.0, t)) : bucket
    return t < 0.08 ? ogee : plunge
  }
  function spillwayQuery(x: number, z: number): { inside: boolean; blend: number; floor: number; sChute: number; lateral: number } {
    const h = closestOnPolyline(x, z, spLine, spCum)
    const sChute = h.station - approachLen
    if (h.station <= 0.01 || h.station >= spTotal - 0.01) return { inside: false, blend: 0, floor: 0, sChute, lateral: h.dist }
    const hw = spillwayHalfWidth(sChute)
    const floor = spillwayFloorY(sChute)
    const inside = h.dist <= hw
    const blend = inside ? 1 : 1 - smoothstep(hw, hw + 3.0, h.dist)
    return { inside, blend, floor, sChute, lateral: h.dist }
  }

  // ---- 5. Natural carved height (no roads) ---------------------------------------------------
  function damProfileY(x: number, z: number): number {
    const { t, s } = damFrame(x, z)
    if (t < -40 || t > crestLen + 40) return -Infinity
    let y: number
    const as = Math.abs(s)
    if (as <= CREST_HALF_WIDTH) y = CREST_Y
    else if (s > 0) y = CREST_Y - (s - CREST_HALF_WIDTH) / 1.4
    else {
      // downstream rock-fill face 1V:1.6H with 7 m berms every 20 m of drop (avg ~1:1.95)
      const h = as - CREST_HALF_WIDTH
      const cycle = 20 * 1.6 + 7
      const cycles = Math.floor(h / cycle)
      const rem = h - cycles * cycle
      y = CREST_Y - cycles * 20 - Math.min(rem / 1.6, 20)
    }
    if (t < 0) y -= -t * 2.2
    else if (t > crestLen) y -= (t - crestLen) * 2.2
    return y
  }

  /** Valley-floor height 150 m downstream of the crest point at station t (natural DEM, river-floored). */
  const toeCache = new Map<number, number>()
  function toeGroundY(t: number): number {
    const key = Math.round(t / 4)
    const hit = toeCache.get(key)
    if (hit !== undefined) return hit
    const st = key * 4
    const p = pointAtStation(crestLine, crestCum, st)
    // right normal (downstream) = (-tz, tx)
    let g = Infinity
    for (const dist of [135, 150, 165]) {
      const gx = p.x - p.tz * dist
      const gz = p.z + p.tx * dist
      g = Math.min(g, rawDemSceneY(gx, gz))
    }
    g = Math.max(g, RIV_Y + 1.4)
    toeCache.set(key, g)
    return g
  }

  /**
   * Beyond the 1200 m window: continue the edge terrain, keep water open for ~40 m, then raise a curved
   * karst amphitheater (cove harmonics + FBM) so the reservoir/river never end at a straight world edge.
   */
  function getSkirtHeight(x: number, z: number): number {
    const ex = clamp(x, -HALF_WORLD + 1, HALF_WORLD - 1)
    const ez = clamp(z, -HALF_WORLD + 1, HALF_WORLD - 1)
    const d = Math.hypot(x - ex, z - ez)
    const edgeY = getRawCarvedHeight(ex, ez)
    const ang = Math.atan2(z, x)
    const cove = 0.5 + 0.5 * Math.sin(ang * 7 + 1.3) * Math.sin(ang * 3 - 0.4)
    const start = 30 + cove * 60
    const rise = smoothstep(start, start + 260, d)
    const peaks = 70 + 120 * (0.5 + 0.5 * fbm(x * 0.0032, z * 0.0032, 4, 77)) + 45 * Math.abs(fbm(x * 0.011, z * 0.011, 2, 78))
    return edgeY + rise * peaks
  }

  function getRawCarvedHeight(x: number, z: number): number {
    if (Math.abs(x) > HALF_WORLD || Math.abs(z) > HALF_WORLD) return getSkirtHeight(x, z)
    let y = rawDemSceneY(x, z)
    const upstream = damUpstreamSignedDistance(x, z) > 0
    // Ghibli micro-relief on dry land
    y += fbm(x * 0.045, z * 0.045, 3, 5) * 0.9
    if (upstream) {
      const d = reservoirDistance(x, z)
      const fr = damFrame(x, z)
      const onDamFace = fr.t > -8 && fr.t < crestLen + 8 && fr.s > 0 && fr.s < 60
      if (d > 0) y = Math.min(y, RES_Y - (0.35 + Math.min(24, d * 0.33)))
      else if (d > -14 && !onDamFace) y = Math.max(y, RES_Y - 0.35 + 1.15 * smoothstep(0, 8, -d))
    } else {
      const d = riverDistance(x, z)
      if (d > 0) y = RIV_Y - (0.35 + Math.min(3.85, d * 0.32))
      else y = Math.max(y, RIV_Y - 0.35 + 1.75 * smoothstep(0, 7, -d) + Math.min(1.4, -d * 0.02))
    }
    // CFRD embankment. Upstream: max-blend (lake bed is carved below the face). Downstream: GLO-30 is a
    // DSM, so the real dam is already in `y` as a soft ramp; where that ramp lies within ~18 m of the
    // engineered profile we REPLACE it by the bermed 1:1.6 face clamped to the valley floor at the toe.
    const dy = damProfileY(x, z)
    if (dy > -Infinity) {
      const fr = damFrame(x, z)
      if (fr.s < -CREST_HALF_WIDTH && fr.t > 8 && fr.t < crestLen - 8 && y > dy) {
        const toeGround = toeGroundY(fr.t)
        const w = 1 - smoothstep(12, 22, y - dy)
        y = lerp(y, Math.max(dy, toeGround), w)
      } else if (dy > y) y = dy
    }
    // spillway chute (concrete floor set into the gorge) — cut, never fill above crest
    const q = spillwayQuery(x, z)
    if (q.blend > 0) y = lerp(y, q.floor, q.blend)
    return y
  }

  // ---- 6. Roads, driveways, pads -------------------------------------------------------------
  const buildings: BuildingJson[] = layout.buildings
  const ph = layout.powerhouse

  function makeRoad(r: RoadJson | { id: string; name: string; class: 'driveway'; width_m: number; points: XZ[] }, buildingId?: string): GradedRoad {
    const pts = r.points.map((p) => [p[0], p[1]] as XZ)
    const cum = cumulativeLengths(pts)
    const total = cum[cum.length - 1]
    const n = Math.max(2, Math.ceil(total / ROAD_SAMPLE_STEP) + 1)
    const samples: XZ[] = []
    for (let k = 0; k < n; k++) {
      const p = pointAtStation(pts, cum, (k / (n - 1)) * total)
      samples.push([p.x, p.z])
    }
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    for (const [x, z] of pts) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
    }
    const cls = r.class
    // flat bench extends > one LUT cell (3.33 m) beyond the kerb so bilinear sampling across the carriageway stays flush
    const flatHalfW = r.width_m / 2 + (cls === 'primary' ? 3.6 : cls === 'secondary' ? 3.5 : 3.4)
    const shoulder = cls === 'driveway' ? 6 : 9
    const pad = flatHalfW + shoulder + 1
    const spans = 'bridge_spans' in r && r.bridge_spans ? r.bridge_spans.map((b) => ({ from: b.from_station, to: b.to_station, deckY: b.deck_y, id: b.id })) : []
    return {
      id: r.id, name: r.name, cls, width: r.width_m, points: pts, cum, samples, sampleCum: cumulativeLengths(samples),
      profileY: new Float32Array(n), bridgeSpans: spans, flatHalfW, shoulder,
      bbox: [minX - pad, minZ - pad, maxX + pad, maxZ + pad], buildingId,
    }
  }

  const roads: GradedRoad[] = layout.roads.map((r) => makeRoad(r))

  // building pads (+ powerhouse) ----------------------------------------------------------
  const pads: PadInfo[] = []
  const padNatural = (x: number, z: number, yaw: number, hw: number, hd: number) => {
    let s = 0
    let c = 0
    for (const fx of [-1, -0.5, 0, 0.5, 1])
      for (const fz of [-1, -0.5, 0, 0.5, 1]) {
        const lx = fx * hw
        const lz = fz * hd
        const wx = x + lx * Math.cos(yaw) + lz * Math.sin(yaw)
        const wz = z - lx * Math.sin(yaw) + lz * Math.cos(yaw)
        s += getRawCarvedHeight(wx, wz)
        c++
      }
    return s / c
  }
  for (const b of buildings) {
    const hw = b.footprint[0] / 2 + 3
    const hd = b.footprint[1] / 2 + 3
    let padY = padNatural(b.x, b.z, b.yaw, hw, hd)
    if (damUpstreamSignedDistance(b.x, b.z) > 0) padY = Math.max(padY, RES_Y + 3.0)
    else padY = Math.max(padY, RIV_Y + 4.0)
    pads.push({ id: b.id, x: b.x, z: b.z, yaw: b.yaw, halfW: hw, halfD: hd, padY, footprint: b.footprint })
  }
  pads.push({
    id: ph.id, x: ph.x, z: ph.z, yaw: ph.yaw, halfW: ph.w / 2 + 3, halfD: ph.d / 2 + 3,
    padY: ph.pad_y ?? padNatural(ph.x, ph.z, ph.yaw, ph.w / 2, ph.d / 2), footprint: [ph.w, ph.d],
  })
  const padById = new Map(pads.map((p) => [p.id, p]))

  // driveways: building front-edge midpoint -> access point on its road -----------------
  const driveways: GradedRoad[] = []
  const frontOf = (x: number, z: number, yaw: number, halfD: number): XZ => [x + Math.sin(yaw) * halfD, z + Math.cos(yaw) * halfD]
  for (const b of buildings) {
    const f = frontOf(b.x, b.z, b.yaw, b.footprint[1] / 2)
    driveways.push(makeRoad({ id: `drive_${b.id}`, name: `Lối vào ${b.name}`, class: 'driveway', width_m: 4.2, points: [f, b.access_road_xz] }, b.id))
  }
  const allRoads = [...roads, ...driveways]

  // junction detection (endpoints touching another road) --------------------------------
  const junctions: JunctionInfo[] = []
  const addJunction = (x: number, z: number, ids: string[]) => {
    const j = junctions.find((q) => Math.hypot(q.x - x, q.z - z) < 4)
    if (j) {
      for (const id of ids) if (!j.roads.includes(id)) j.roads.push(id)
    } else junctions.push({ x, z, y: 0, roads: [...ids] })
  }
  for (const r of roads) {
    for (const end of [r.points[0], r.points[r.points.length - 1]]) {
      for (const o of roads) {
        if (o === r) continue
        const h = closestOnPolyline(end[0], end[1], o.points, o.cum)
        if (h.dist < 3.5) addJunction(h.cx, h.cz, [r.id, o.id])
      }
    }
  }

  // interior dead ends -> turnaround cul-de-sac plazas (map-boundary endpoints follow the DEM) ----
  const turnarounds: TurnaroundInfo[] = []
  for (const r of roads) {
    const ends: [XZ, XZ][] = [
      [r.points[0], r.points[1]],
      [r.points[r.points.length - 1], r.points[r.points.length - 2]],
    ]
    for (const [end, prev] of ends) {
      if (Math.abs(end[0]) >= MAP_BOUNDARY_ABS || Math.abs(end[1]) >= MAP_BOUNDARY_ABS) continue
      if (junctions.some((j) => Math.hypot(j.x - end[0], j.z - end[1]) < 6)) continue
      const L = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1
      const tx = (end[0] - prev[0]) / L
      const tz = (end[1] - prev[1]) / L
      turnarounds.push({ roadId: r.id, endX: end[0], endZ: end[1], x: end[0] + tx * 4, z: end[1] + tz * 4, radius: 10.5, y: 0, atStart: end === r.points[0] })
    }
  }

  // profile grading -----------------------------------------------------------------------
  const inDamCrest = (x: number, z: number) => {
    const { t, s } = damFrame(x, z)
    return t >= -2 && t <= crestLen + 2 && Math.abs(s) <= CREST_HALF_WIDTH + 0.5
  }
  const waterClamp = (x: number, z: number, y: number) => {
    if (damUpstreamSignedDistance(x, z) > 0) {
      if (reservoirDistance(x, z) > -16) return Math.max(y, RES_Y + 2.4)
    } else if (riverDistance(x, z) > -16) return Math.max(y, RIV_Y + 2.8)
    return y
  }

  function gradeRoad(r: GradedRoad, pins: { station: number; y: number }[]) {
    const n = r.samples.length
    const y = new Float64Array(n)
    const pinned = new Int8Array(n)
    for (let k = 0; k < n; k++) {
      const [x, z] = r.samples[k]
      y[k] = waterClamp(x, z, getRawCarvedHeight(x, z))
      const st = r.sampleCum[k]
      for (const b of r.bridgeSpans) {
        // deck + 8 m level approach aprons so portals are coplanar with the terrain road
        if (st >= b.from - 8 && st <= b.to + 8) {
          y[k] = b.deckY
          pinned[k] = 1
        }
      }
      if (inDamCrest(x, z)) {
        y[k] = CREST_Y
        pinned[k] = 1
      }
    }
    for (const p of pins) {
      const k = Math.round((p.station / r.sampleCum[n - 1]) * (n - 1))
      for (let q = Math.max(0, k - 1); q <= Math.min(n - 1, k + 1); q++) {
        y[q] = p.y
        pinned[q] = 1
      }
    }
    // Laplacian relaxation between pins (longitudinal smoothing ~25 m), re-clamped above water
    for (let it = 0; it < 70; it++) {
      for (let k = 1; k < n - 1; k++) if (!pinned[k]) y[k] = 0.5 * y[k] + 0.25 * (y[k - 1] + y[k + 1])
      if (it % 10 === 9) for (let k = 0; k < n; k++) if (!pinned[k]) y[k] = waterClamp(r.samples[k][0], r.samples[k][1], y[k])
    }
    for (let k = 0; k < n; k++) r.profileY[k] = y[k]
  }
  const profileAt = (r: GradedRoad, station: number) => {
    const n = r.samples.length
    const f = clamp((station / r.sampleCum[n - 1]) * (n - 1), 0, n - 1)
    const k = Math.floor(f)
    const t = f - k
    return k >= n - 1 ? r.profileY[n - 1] : lerp(r.profileY[k], r.profileY[k + 1], t)
  }

  // 1) grade every road freely, 2) fix one shared elevation per junction (dam crest > primary > mean),
  // 3) re-grade every road with its junction pins so meeting nodes are exactly coplanar (dy = 0.00 m).
  for (const r of roads) gradeRoad(r, [])
  for (const j of junctions) {
    const members = j.roads.map((id) => roads.find((q) => q.id === id)!)
    const prim = members.find((r) => r.cls === 'primary')
    const jf = damFrame(j.x, j.z)
    // junction clusters at the crest ends (within 12 m of the crest line) share the crest elevation
    if (inDamCrest(j.x, j.z) || (jf.t > -12 && jf.t < crestLen + 12 && Math.abs(jf.s) <= 12)) j.y = CREST_Y
    else if (prim) j.y = profileAt(prim, closestOnPolyline(j.x, j.z, prim.samples, prim.sampleCum).station)
    else j.y = members.reduce((a, r) => a + profileAt(r, closestOnPolyline(j.x, j.z, r.samples, r.sampleCum).station), 0) / members.length
  }
  const pinsFor = (r: GradedRoad) => {
    const pins = junctions.filter((j) => j.roads.includes(r.id)).map((j) => ({ station: closestOnPolyline(j.x, j.z, r.samples, r.sampleCum).station, y: j.y }))
    const total = r.sampleCum[r.sampleCum.length - 1]
    for (const [end, station] of [[r.points[0], 0], [r.points[r.points.length - 1], total]] as [XZ, number][]) {
      const pad = pads.find((p) => orientedRectDistance(end[0], end[1], p.x, p.z, p.yaw, p.halfW, p.halfD) < 8)
      if (pad) pins.push({ station, y: pad.padY })
    }
    return pins
  }
  // grade in priority order; where a lower-priority road physically overlaps an already-graded carriageway
  // (diverging at a shallow angle near a junction) it is pinned to that carriageway until the benches separate.
  const order = [...roads].sort((a, b) => (a.cls === 'primary' ? 0 : 1) - (b.cls === 'primary' ? 0 : 1))
  const graded: GradedRoad[] = []
  for (const r of order) {
    const pins = pinsFor(r)
    for (let k = 0; k < r.samples.length; k++) {
      const [x, z] = r.samples[k]
      for (const o of graded) {
        const h = closestOnPolyline(x, z, o.samples, o.sampleCum)
        if (h.dist < (r.width + o.width) / 2 + 6) pins.push({ station: r.sampleCum[k], y: profileAt(o, h.station) })
      }
    }
    gradeRoad(r, pins)
    graded.push(r)
  }
  for (const t of turnarounds) {
    const r = roads.find((q) => q.id === t.roadId)!
    t.y = t.atStart ? r.profileY[0] : r.profileY[r.profileY.length - 1]
  }
  for (const d of driveways) {
    const p = padById.get(d.buildingId!)!
    const access = d.points[1]
    let accessY = 0
    let best = Infinity
    let accessRoad: GradedRoad | null = null
    for (const r of roads) {
      const h = closestOnPolyline(access[0], access[1], r.samples, r.sampleCum)
      if (h.dist < best) {
        best = h.dist
        accessY = profileAt(r, h.station)
        accessRoad = r
      }
    }
    const total = d.sampleCum[d.sampleCum.length - 1]
    // driveway = level pad apron -> ramp (<= 15 % grade) -> level throat across the road's own bench
    const apron = Math.min(4, total * 0.3)
    const throat = Math.min(total * 0.45, (accessRoad?.flatHalfW ?? 6) + 0.5)
    const ramp = Math.max(2, total - apron - throat)
    const maxDy = 0.15 * ramp
    p.padY = clamp(p.padY, accessY - maxDy, accessY + maxDy)
    for (let k = 0; k < d.samples.length; k++) {
      const st = d.sampleCum[k]
      d.profileY[k] = st <= apron ? p.padY : st >= total - throat ? accessY : lerp(p.padY, accessY, smoothstep(0, 1, (st - apron) / ramp))
    }
  }

  // ---- 7. Graded height (roads + pads), then LUT bake ---------------------------------------
  /**
   * Terrain-integrated road union. Priority tiers keep every carriageway exactly on its own profile:
   * inside the flat bench of a primary road nothing else may pull the surface; inside a secondary bench only
   * secondaries blend (they are pinned coplanar at junctions); driveways, turnarounds and pads fill the rest.
   */
  function roadContribution(x: number, z: number): { y: number; w: number } {
    const tierSY = [0, 0, 0]
    const tierSW = [0, 0, 0]
    const tierFlat = [false, false, false]
    let sw = 0
    let sy = 0
    let wMax = 0
    const add = (tier: number, y: number, w: number, boost: number, dist: number) => {
      const ww = w * w * boost + 1e-6
      sy += y * ww
      sw += ww
      wMax = Math.max(wMax, w)
      if (w >= 0.999) {
        // soft-min by distance: each carriageway keeps its own profile where benches overlap
        const k = Math.exp(-dist / 1.2)
        tierFlat[tier] = true
        tierSY[tier] += y * k
        tierSW[tier] += k
      }
    }
    for (const r of allRoads) {
      if (x < r.bbox[0] || x > r.bbox[2] || z < r.bbox[1] || z > r.bbox[3]) continue
      const h = closestOnPolyline(x, z, r.samples, r.sampleCum)
      if (h.dist > r.flatHalfW + r.shoulder) continue
      let onBridge = false
      for (const b of r.bridgeSpans) if (h.station > b.from + 4 && h.station < b.to - 4) onBridge = true
      if (onBridge) continue
      const w = 1 - smoothstep(r.flatHalfW, r.flatHalfW + r.shoulder, h.dist)
      add(r.cls === 'primary' ? 0 : r.cls === 'secondary' ? 1 : 2, profileAt(r, h.station), w, 1, h.dist)
    }
    for (const t of turnarounds) {
      const d = Math.hypot(x - t.x, z - t.z)
      if (d > t.radius + 8) continue
      add(2, t.y, 1 - smoothstep(t.radius, t.radius + 8, d), 2, Math.max(0, d - t.radius))
    }
    for (const p of pads) {
      const d = orientedRectDistance(x, z, p.x, p.z, p.yaw, p.halfW, p.halfD)
      if (d > 8) continue
      add(2, p.padY, 1 - smoothstep(0, 8, d), 4, d)
    }
    for (let tier = 0; tier < 3; tier++) if (tierFlat[tier]) return { y: tierSY[tier] / tierSW[tier], w: 1 }
    return sw > 0 ? { y: sy / sw, w: wMax } : { y: 0, w: 0 }
  }

  function computeGradedHeight(x: number, z: number): number {
    const nat = getRawCarvedHeight(x, z)
    const rc = roadContribution(x, z)
    return rc.w > 0 ? lerp(nat, rc.y, rc.w) : nat
  }

  const terrainHeightLut = new Float32Array(LUT_N * LUT_N)
  const lutStep = WORLD_SIZE / TERRAIN_SEGMENTS
  for (let j = 0; j < LUT_N; j++)
    for (let i = 0; i < LUT_N; i++) terrainHeightLut[j * LUT_N + i] = computeGradedHeight(-HALF_WORLD + i * lutStep, -HALF_WORLD + j * lutStep)

  const sampleTerrainHeightLut = (x: number, z: number) => bilinearGrid(terrainHeightLut, LUT_N, x, z)

  // ---- 8. Runtime queries --------------------------------------------------------------------
  function isOnBridge(x: number, z: number): { deckY: number; id: string } | null {
    for (const r of roads) {
      if (!r.bridgeSpans.length) continue
      const h = closestOnPolyline(x, z, r.samples, r.sampleCum)
      if (h.dist > r.width / 2 + 0.6) continue
      for (const b of r.bridgeSpans) if (h.station >= b.from && h.station <= b.to) return { deckY: b.deckY, id: b.id }
    }
    return null
  }
  function getWaterKind(x: number, z: number): WaterKind {
    const ty = sampleTerrainHeightLut(x, z)
    if (damUpstreamSignedDistance(x, z) > 0) return ty < RES_Y - 0.02 ? 'reservoir' : null
    return ty < RIV_Y - 0.02 ? 'river' : null
  }
  function getWaterHeight(x: number, z: number): number | null {
    const k = getWaterKind(x, z)
    return k === 'reservoir' ? RES_Y : k === 'river' ? RIV_Y : null
  }
  function getRoadInfo(x: number, z: number) {
    let best = { dist: Infinity, road: null as GradedRoad | null, station: 0 }
    for (const r of allRoads) {
      if (x < r.bbox[0] - 30 || x > r.bbox[2] + 30 || z < r.bbox[1] - 30 || z > r.bbox[3] + 30) continue
      const h = closestOnPolyline(x, z, r.points, r.cum)
      if (h.dist < best.dist) best = { dist: h.dist, road: r, station: h.station }
    }
    return best
  }
  const getRoadDistance = (x: number, z: number) => getRoadInfo(x, z).dist
  function getBuildingDistance(x: number, z: number): number {
    let d = Infinity
    for (const p of pads) d = Math.min(d, orientedRectDistance(x, z, p.x, p.z, p.yaw, p.footprint[0] / 2, p.footprint[1] / 2))
    return d
  }
  function getWalkableSurfaceHeight(x: number, z: number): number {
    const br = isOnBridge(x, z)
    if (br) return br.deckY + ROAD_SURFACE_OFFSET
    return sampleTerrainHeightLut(x, z) + ROAD_SURFACE_OFFSET
  }
  function getSlope(x: number, z: number): number {
    const h = 2.5
    const gx = (sampleTerrainHeightLut(x + h, z) - sampleTerrainHeightLut(x - h, z)) / (2 * h)
    const gz = (sampleTerrainHeightLut(x, z + h) - sampleTerrainHeightLut(x, z - h)) / (2 * h)
    return Math.atan(Math.hypot(gx, gz))
  }
  function surfaceZone(x: number, z: number): string {
    const { t, s } = damFrame(x, z)
    if (t > -6 && t < crestLen + 6) {
      if (Math.abs(s) <= CREST_HALF_WIDTH) return 'dam_crest'
      const y = sampleTerrainHeightLut(x, z)
      const dp = damProfileY(x, z)
      if (s > CREST_HALF_WIDTH && Math.abs(y - dp) < 0.8) return 'dam_concrete_face'
      if (s < -CREST_HALF_WIDTH && Math.abs(y - dp) < 0.8) return 'dam_rockfill'
    }
    const q = spillwayQuery(x, z)
    if (q.inside && q.sChute > -40) return 'spillway_concrete'
    if (damUpstreamSignedDistance(x, z) > 0) {
      const d = reservoirDistance(x, z)
      if (d > 0) return 'reservoir_bed'
      if (d > -10) return 'shore'
    } else {
      const d = riverDistance(x, z)
      if (d > 0) return 'river_bed'
      if (d > -8) return 'shore'
    }
    return 'natural'
  }

  return {
    layout, blueprint, RESERVOIR_WATER_Y: RES_Y, RIVER_WATER_Y: RIV_Y, DAM_CREST_Y: CREST_Y,
    roads: allRoads, pads, junctions, turnarounds, terrainHeightLut, damAxis, damFrame, damProfileY,
    rawDemElev, rawDemSceneY, coverClass, coverWeights, ndvi, damUpstreamSignedDistance, reservoirDistance, riverDistance, riverFlowAt,
    maskGrid: { n: MASK_N, step: MASK_STEP, resSdf, rivSdf, flowX, flowZ },
    getRawCarvedHeight, getSkirtHeight, computeGradedHeight, sampleTerrainHeightLut,
    getTerrainHeight: sampleTerrainHeightLut, getWaterHeight, getWaterKind, getWalkableSurfaceHeight,
    getRoadDistance, getRoadInfo, getBuildingDistance, isOnBridge, getSlope, surfaceZone,
  }
}
