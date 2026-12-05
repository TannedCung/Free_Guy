import blueprintRaw from '@regions/na_hang/nahang_blueprint.json' with { type: 'json' }
import type {
  BiomeSample,
  BiomeSampler,
  BlueprintJsonData,
  HillsideTerraceSpec,
  LandmarkAnchor,
  LandmarkId,
  NaHangWorldModel,
  RoadCorridor,
  RoadCorridorId,
  RoadDeckSpan,
  RoadQueryHit,
  RoadSamplePoint,
  SpillwayHydraulicProfile,
  Vec2XZ,
  Vec3XYZ,
  WaterBodyKind,
} from './worldTypes.ts'

// ============================================================================
// Master World & Hydraulic Constants
// ============================================================================
export const WORLD_WIDTH_M = 1440
export const WORLD_DEPTH_M = 1120
export const HALF_WORLD_W = WORLD_WIDTH_M / 2 // 720m
export const HALF_WORLD_D = WORLD_DEPTH_M / 2 // 560m
export const SKIRT_HALF_EXTENT_M = 1280
export const HEIGHT_LUT_N = 257
export const ROAD_SURFACE_OFFSET = 0.0

/** Strict end-to-end hydraulic monotonicity: 96.5 > 92.0 > 89.5 > chuteY(t) > 42.0 */
export const DAM_CREST_Y = 96.5
export const RESERVOIR_WATER_Y = 92.0
export const SPILLWAY_WEIR_Y = 89.5
export const TAILRACE_WATER_Y = 42.0

// ============================================================================
// Smooth C^infinity Living Diorama Coordinate Warp (Invertible Tanh Compression)
// ============================================================================
const WARP_X = { rc: -30.0, sInner: 0.9, sOuter: 0.5, kneeM: 380.0, offsetM: -24.0 } as const
const WARP_Z = { rc: -35.0, sInner: 0.88, sOuter: 0.5, kneeM: 320.0, offsetM: -16.0 } as const

function warp1D(
  r: number,
  cfg: { rc: number; sInner: number; sOuter: number; kneeM: number; offsetM: number },
): number {
  const u = r - cfg.rc
  return (
    cfg.offsetM +
    cfg.sOuter * u +
    (cfg.sInner - cfg.sOuter) * cfg.kneeM * Math.tanh(u / cfg.kneeM)
  )
}

function warp1DDeriv(
  r: number,
  cfg: { rc: number; sInner: number; sOuter: number; kneeM: number },
): number {
  const ch = Math.cosh((r - cfg.rc) / cfg.kneeM)
  return cfg.sOuter + (cfg.sInner - cfg.sOuter) / (ch * ch)
}

function unwarp1D(
  w: number,
  cfg: { rc: number; sInner: number; sOuter: number; kneeM: number; offsetM: number },
): number {
  let r = cfg.rc + (w - cfg.offsetM) / (0.5 * (cfg.sInner + cfg.sOuter))
  for (let iter = 0; iter < 7; iter++) {
    const err = warp1D(r, cfg) - w
    if (Math.abs(err) < 1e-9) break
    r -= err / warp1DDeriv(r, cfg)
  }
  return r
}

export function projectRealMetersToDiorama(rx: number, rz: number): Vec2XZ {
  return [warp1D(rx, WARP_X), warp1D(rz, WARP_Z)]
}

export function unprojectDioramaToRealMeters(x: number, z: number): Vec2XZ {
  return [unwarp1D(x, WARP_X), unwarp1D(z, WARP_Z)]
}

export function getLocalCompressionScale(x: number, z: number): { sx: number; sz: number } {
  const [rx, rz] = unprojectDioramaToRealMeters(x, z)
  return { sx: warp1DDeriv(rx, WARP_X), sz: warp1DDeriv(rz, WARP_Z) }
}

const DEFAULT_META = (blueprintRaw as unknown as BlueprintJsonData).meta

export function projectWgs84ToWorld(lat: number, lon: number): Vec2XZ {
  const rx = (lon - DEFAULT_META.center_lon) * DEFAULT_META.m_per_deg.lon
  const rz = -(lat - DEFAULT_META.center_lat) * DEFAULT_META.m_per_deg.lat
  return projectRealMetersToDiorama(rx, rz)
}

export function unprojectWorldToWgs84(x: number, z: number): { lat: number; lon: number } {
  const [rx, rz] = unprojectDioramaToRealMeters(x, z)
  return {
    lat: DEFAULT_META.center_lat - rz / DEFAULT_META.m_per_deg.lat,
    lon: DEFAULT_META.center_lon + rx / DEFAULT_META.m_per_deg.lon,
  }
}

// ============================================================================
// Pure Math & Geometry Helpers
// ============================================================================
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Quintic C^2 smoothstep: 0 for t <= 0, 1 for t >= 1, zero 1st & 2nd derivatives at endpoints */
function quinticSmooth01(t: number): number {
  const u = clamp(t, 0, 1)
  return u * u * u * (u * (u * 6 - 15) + 10)
}

/** Quintic C^2 falloff: 1 at d <= 0, 0 at d >= width */
function quinticFalloff(d: number, width: number): number {
  if (d <= 0) return 1
  if (d >= width || width <= 1e-6) return 0
  return 1 - quinticSmooth01(d / width)
}

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}

function sampleGridBicubicSouthFirst(
  rows: number[][],
  gridH: number,
  gridW: number,
  u01: number,
  vSouth01: number,
): number {
  const fx = clamp(u01, 0, 1) * (gridW - 1)
  const fy = clamp(vSouth01, 0, 1) * (gridH - 1)
  const ix = Math.floor(fx)
  const iy = Math.floor(fy)
  const tx = fx - ix
  const ty = fy - iy

  const colVals = [0, 0, 0, 0]
  for (let m = -1; m <= 2; m++) {
    const ry = clamp(iy + m, 0, gridH - 1)
    const row = rows[ry]
    const c0 = row[clamp(ix - 1, 0, gridW - 1)]
    const c1 = row[clamp(ix, 0, gridW - 1)]
    const c2 = row[clamp(ix + 1, 0, gridW - 1)]
    const c3 = row[clamp(ix + 2, 0, gridW - 1)]
    colVals[m + 1] = catmullRom1D(c0, c1, c2, c3, tx)
  }
  return catmullRom1D(colVals[0], colVals[1], colVals[2], colVals[3], ty)
}

function sampleGridBilinearSouthFirst(
  rows: number[][],
  gridH: number,
  gridW: number,
  u01: number,
  vSouth01: number,
): number {
  const fx = clamp(u01, 0, 1) * (gridW - 1)
  const fy = clamp(vSouth01, 0, 1) * (gridH - 1)
  const i0 = Math.min(gridW - 2, Math.max(0, Math.floor(fx)))
  const j0 = Math.min(gridH - 2, Math.max(0, Math.floor(fy)))
  const tx = fx - i0
  const ty = fy - j0
  const r0 = rows[j0]
  const r1 = rows[j0 + 1]
  return lerp(lerp(r0[i0], r0[i0 + 1], tx), lerp(r1[i0], r1[i0 + 1], tx), ty)
}

function pointInPolygonXZ(x: number, z: number, poly: readonly Vec2XZ[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0]
    const zi = poly[i][1]
    const xj = poly[j][0]
    const zj = poly[j][1]
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

interface PolylineHitScratch {
  dist: number
  station: number
  cx: number
  cz: number
  tx: number
  tz: number
  signedLeft: number
}

const _barrierHitScratch: PolylineHitScratch = {
  dist: 0,
  station: 0,
  cx: 0,
  cz: 0,
  tx: 1,
  tz: 0,
  signedLeft: 0,
}

const _flowHitScratch: PolylineHitScratch = {
  dist: 0,
  station: 0,
  cx: 0,
  cz: 0,
  tx: 1,
  tz: 0,
  signedLeft: 0,
}

function closestPointOnPolylineInto(
  x: number,
  z: number,
  pts: readonly Vec2XZ[],
  cumLen: readonly number[],
  out: PolylineHitScratch,
): PolylineHitScratch {
  let bestD2 = Infinity
  let bestStation = 0
  let bestCx = pts[0][0]
  let bestCz = pts[0][1]
  let bestTx = 1
  let bestTz = 0
  let bestLeft = 0

  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0]
    const az = pts[i][1]
    const bx = pts[i + 1][0]
    const bz = pts[i + 1][1]
    const dx = bx - ax
    const dz = bz - az
    const segL2 = dx * dx + dz * dz
    if (segL2 < 1e-9) continue
    const t = clamp(((x - ax) * dx + (z - az) * dz) / segL2, 0, 1)
    const qx = ax + dx * t
    const qz = az + dz * t
    const ex = x - qx
    const ez = z - qz
    const d2 = ex * ex + ez * ez
    if (d2 < bestD2) {
      bestD2 = d2
      const segL = Math.sqrt(segL2)
      bestStation = cumLen[i] + t * segL
      bestCx = qx
      bestCz = qz
      bestTx = dx / segL
      bestTz = dz / segL
      // For NW -> SE polyline (+dx, +dz), left-hand normal (+dz, -dx) points NE (upstream reservoir)
      bestLeft = ex * bestTz - ez * bestTx
    }
  }
  out.dist = Math.sqrt(bestD2)
  out.station = bestStation
  out.cx = bestCx
  out.cz = bestCz
  out.tx = bestTx
  out.tz = bestTz
  out.signedLeft = bestLeft
  return out
}

function closestPointOnPolyline(
  x: number,
  z: number,
  pts: readonly Vec2XZ[],
  cumLen: readonly number[],
): PolylineHitScratch {
  return closestPointOnPolylineInto(x, z, pts, cumLen, {
    dist: 0,
    station: 0,
    cx: 0,
    cz: 0,
    tx: 1,
    tz: 0,
    signedLeft: 0,
  })
}

function polylineCumLengths(pts: readonly Vec2XZ[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  }
  return cum
}

function orientedRoundedRectDist(
  x: number,
  z: number,
  cx: number,
  cz: number,
  yawRad: number,
  halfW: number,
  halfD: number,
  cornerR = 10.0,
): number {
  const c = Math.cos(yawRad)
  const s = Math.sin(yawRad)
  const dx = x - cx
  const dz = z - cz
  const lx = Math.abs(dx * c - dz * s)
  const lz = Math.abs(dx * s + dz * c)
  const r = Math.min(cornerR, halfW * 0.45, halfD * 0.45)
  const qx = Math.max(lx - (halfW - r), 0)
  const qz = Math.max(lz - (halfD - r), 0)
  return Math.max(0, Math.hypot(qx, qz) - r)
}

/** Chamfer 5-7 Euclidean signed distance transform (+ inside mask, - outside mask) in meters */
function computeSignedDistanceGrid(
  mask: Uint8Array,
  gridW: number,
  gridH: number,
  stepX: number,
  stepZ: number,
): Float32Array {
  const INF = 1e6
  const dIn = new Float32Array(gridW * gridH)
  const dOut = new Float32Array(gridW * gridH)
  for (let k = 0; k < gridW * gridH; k++) {
    dIn[k] = mask[k] ? INF : 0
    dOut[k] = mask[k] ? 0 : INF
  }
  const diag = Math.hypot(stepX, stepZ)
  const sweep = (d: Float32Array) => {
    for (let j = 0; j < gridH; j++) {
      for (let i = 0; i < gridW; i++) {
        const k = j * gridW + i
        let v = d[k]
        if (i > 0) v = Math.min(v, d[k - 1] + stepX)
        if (j > 0) v = Math.min(v, d[k - gridW] + stepZ)
        if (i > 0 && j > 0) v = Math.min(v, d[k - gridW - 1] + diag)
        if (i < gridW - 1 && j > 0) v = Math.min(v, d[k - gridW + 1] + diag)
        d[k] = v
      }
    }
    for (let j = gridH - 1; j >= 0; j--) {
      for (let i = gridW - 1; i >= 0; i--) {
        const k = j * gridW + i
        let v = d[k]
        if (i < gridW - 1) v = Math.min(v, d[k + 1] + stepX)
        if (j < gridH - 1) v = Math.min(v, d[k + gridW] + stepZ)
        if (i < gridW - 1 && j < gridH - 1) v = Math.min(v, d[k + gridW + 1] + diag)
        if (i > 0 && j < gridH - 1) v = Math.min(v, d[k + gridW - 1] + diag)
        d[k] = v
      }
    }
  }
  sweep(dIn)
  sweep(dOut)
  const sdf = new Float32Array(gridW * gridH)
  const halfStep = 0.25 * (stepX + stepZ)
  for (let k = 0; k < gridW * gridH; k++) {
    sdf[k] = mask[k] ? dIn[k] - halfStep : -(dOut[k] - halfStep)
  }
  return sdf
}

function sampleGrid2D(
  grid: Float32Array,
  gridW: number,
  gridH: number,
  x: number,
  z: number,
): number {
  const u = clamp(((x + HALF_WORLD_W) / WORLD_WIDTH_M) * (gridW - 1), 0, gridW - 1.0001)
  const v = clamp(((z + HALF_WORLD_D) / WORLD_DEPTH_M) * (gridH - 1), 0, gridH - 1.0001)
  const i = Math.floor(u)
  const j = Math.floor(v)
  const fu = u - i
  const fv = v - j
  const k = j * gridW + i
  const a = grid[k]
  const b = grid[k + 1]
  const c = grid[k + gridW]
  const d = grid[k + gridW + 1]
  return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv
}

/** Map Copernicus DEM meters a.s.l. (`42m` river, `104m` reservoir) into stylized world Y (`42m -> 92m`) */
function demMetersToStylizedY(elevM: number): number {
  const kBelow = (RESERVOIR_WATER_Y - TAILRACE_WATER_Y) / (104.0 - 42.0) // 50 / 62 = 0.80645
  if (elevM <= 104.0) {
    return TAILRACE_WATER_Y + (elevM - 42.0) * kBelow
  }
  const dh = elevM - 104.0
  // Smooth C^1 transition from 0.8065 at waterline up to 0.88 on surrounding karst peaks
  return RESERVOIR_WATER_Y + dh * (kBelow + 0.075 * (1 - Math.exp(-dh / 85.0)))
}

// ============================================================================
// World Model Builder & Singleton Cache
// ============================================================================
let cachedModel: NaHangWorldModel | null = null

export function createNaHangWorldModel(
  blueprint: BlueprintJsonData = blueprintRaw as unknown as BlueprintJsonData,
): NaHangWorldModel {
  const realW = blueprint.meta.real_width_m
  const realD = blueprint.meta.real_depth_m
  const skirtW = blueprint.meta.skirt_width_m
  const skirtD = blueprint.meta.skirt_depth_m

  const demCoreN = blueprint.copernicus_dem.core_n
  const demCore = blueprint.copernicus_dem.core_elev_m
  const demSkirtN = blueprint.copernicus_dem.skirt_n
  const demSkirt = blueprint.copernicus_dem.skirt_elev_m

  const s2W = blueprint.sentinel2.width
  const s2H = blueprint.sentinel2.height
  const ndviGrid = blueprint.sentinel2.ndvi_grid
  const waterMaskGrid = blueprint.sentinel2.water_mask_grid
  const coverGrid = blueprint.esa_worldcover.class_grid

  // --- 1. Raw DEM & Skirt Sampling (Zero Synthetic Bowls) ---
  const sampleRealDemMeters = (rx: number, rz: number): number => {
    const uCore = (rx + realW * 0.5) / realW
    const vSouthCore = (realD * 0.5 - rz) / realD
    const uSkirt = (rx + skirtW * 0.5) / skirtW
    const vSouthSkirt = (skirtD * 0.5 - rz) / skirtD

    const skirtElev = sampleGridBicubicSouthFirst(demSkirt, demSkirtN, demSkirtN, uSkirt, vSouthSkirt)
    const edgeFrac = Math.max(Math.abs(rx) / (realW * 0.5), Math.abs(rz) / (realD * 0.5))
    if (edgeFrac >= 0.98) {
      return skirtElev
    }
    const coreElev = sampleGridBicubicSouthFirst(demCore, demCoreN, demCoreN, uCore, vSouthCore)
    if (edgeFrac <= 0.82) {
      return coreElev
    }
    const t = quinticSmooth01((edgeFrac - 0.82) / 0.16)
    return lerp(coreElev, skirtElev, t)
  }

  const sampleNaturalBaseY = (x: number, z: number): number => {
    const [rx, rz] = unprojectDioramaToRealMeters(x, z)
    return demMetersToStylizedY(sampleRealDemMeters(rx, rz))
  }

  // --- 2. Dam Crest, Waterproof Barrier, Spillway Chute & Dividing Mole ---
  // Extended NW-SE waterproof barrier from deep inside NW ridge to deep inside SE ridge
  const damWaterproofRealPts: Vec2XZ[] = [
    [-460.0, -520.0],
    [-250.0, -340.0],
    [-166.39, -271.76],
    [-127.17, -205.93],
    [-89.62, -170.27],
    [-61.45, -149.97],
    [14.76, -118.71],
    [92.36, -123.09],
    [140.67, -100.88],
    [178.23, -45.48],
    [257.75, 63.97],
    [345.01, 188.48],
    [424.54, 309.45],
    [484.28, 401.17],
    [610.0, 545.0],
    [780.0, 720.0],
  ]
  const damWaterproofBarrier = damWaterproofRealPts.map(([rx, rz]) =>
    projectRealMetersToDiorama(rx, rz),
  )
  const damWaterproofBarrierCum = polylineCumLengths(damWaterproofBarrier)

  // Visible playable dam crest & waterproof face polyline (NW spillway abutment -> SE CFRD abutment)
  const damCrestRealPts: Vec2XZ[] = [
    [-183.51, -282.73],
    [-166.39, -271.76],
    [-127.17, -205.93],
    [-89.62, -170.27],
    [-61.45, -149.97],
    [14.76, -118.71],
    [92.36, -123.09],
    [140.67, -100.88],
    [178.23, -45.48],
    [257.75, 63.97],
    [345.01, 188.48],
    [424.54, 309.45],
    [484.28, 401.17],
  ]
  const damCrestPolyline = damCrestRealPts.map(([rx, rz]) => projectRealMetersToDiorama(rx, rz))
  const damCrestCum = polylineCumLengths(damCrestPolyline)
  const damCrestTotalLen = damCrestCum[damCrestCum.length - 1]
  // Slight NE offset (~5.5m) from crest center marks exact reservoir waterline on concrete slab
  const damWaterproofPolyline: Vec2XZ[] = damCrestPolyline.map(([x, z], idx) => {
    const i0 = Math.max(0, idx - 1)
    const i1 = Math.min(damCrestPolyline.length - 1, idx + 1)
    const dx = damCrestPolyline[i1][0] - damCrestPolyline[i0][0]
    const dz = damCrestPolyline[i1][1] - damCrestPolyline[i0][1]
    const l = Math.hypot(dx, dz) || 1
    return [x + (dz / l) * 5.5, z - (dx / l) * 5.5]
  })

  // Spillway station window along damCrestPolyline (4 radial gates on NW flank)
  const spillStartHit = closestPointOnPolyline(
    ...projectRealMetersToDiorama(-154.0, -250.0),
    damCrestPolyline,
    damCrestCum,
  )
  const spillEndHit = closestPointOnPolyline(
    ...projectRealMetersToDiorama(-84.0, -166.0),
    damCrestPolyline,
    damCrestCum,
  )
  const spillStationMin = Math.min(spillStartHit.station, spillEndHit.station)
  const spillStationMax = Math.max(spillStartHit.station, spillEndHit.station)

  // Spillway hydraulic profile (NW radial-gate weir -> SW ski-jump chute -> rectangular plunge pool)
  const weirCenter = projectRealMetersToDiorama(-118.5, -198.0)
  const chuteEnd = projectRealMetersToDiorama(-205.0, -58.0)
  const plungePoolCenter = projectRealMetersToDiorama(-258.0, 56.0)
  const tailraceMergeXZ = projectRealMetersToDiorama(-235.0, 315.0)
  const chuteDx = chuteEnd[0] - weirCenter[0]
  const chuteDz = chuteEnd[1] - weirCenter[1]
  const chuteLengthM = Math.hypot(chuteDx, chuteDz)
  const flowDir: Vec2XZ = [chuteDx / chuteLengthM, chuteDz / chuteLengthM]
  const weirAxisDir: Vec2XZ = [-flowDir[1], flowDir[0]]

  const sampleChuteY = (tNormalized: number): number => {
    const t = clamp(tNormalized, 0, 1)
    // Strictly monotonic parabolic-linear chute drop: dY/dt = -47.5 * (0.72 + 0.56*t) < 0 everywhere
    return SPILLWAY_WEIR_Y - (SPILLWAY_WEIR_Y - TAILRACE_WATER_Y) * (0.72 * t + 0.28 * t * t)
  }

  const spillwayProfile: SpillwayHydraulicProfile = {
    weirCenter,
    chuteEnd,
    plungePoolCenter,
    tailraceMergeXZ,
    flowDir,
    weirAxisDir,
    chuteLengthM,
    weirWidthM: Math.max(46, spillStationMax - spillStationMin),
    chuteEndWidthM: 52.0,
    sampleChuteY,
    sampleHydraulicChainY(stationFromWeirM: number) {
      if (stationFromWeirM < -12.0) {
        return { y: RESERVOIR_WATER_Y, zone: 'reservoir' }
      }
      if (stationFromWeirM <= 0.0) {
        // Smooth hydraulic drawdown acceleration over the ogee approach sill (-12m .. 0m)
        const u = quinticSmooth01((stationFromWeirM + 12.0) / 12.0)
        return {
          y: lerp(RESERVOIR_WATER_Y, SPILLWAY_WEIR_Y, u),
          zone: stationFromWeirM > -1.5 ? 'weir' : 'reservoir',
        }
      }
      if (stationFromWeirM < chuteLengthM) {
        return {
          y: sampleChuteY(stationFromWeirM / chuteLengthM),
          zone: 'chute',
        }
      }
      return {
        y: TAILRACE_WATER_Y,
        zone: stationFromWeirM < chuteLengthM + 145.0 ? 'plunge_pool' : 'tailrace',
      }
    },
  }

  // Concrete-armored dividing mole polygon (separating NW plunge pool from SE powerhouse tailrace,
  // extended flush back to Spillway SE training wall & Powerhouse W wing-wall per ref_05.jpg)
  const dividingMoleRealPoly: Vec2XZ[] = [
    [-150.0, -70.0],
    [-104.0, -52.0],
    [-100.0, -26.0],
    [-108.0, 22.0],
    [-136.0, 136.0],
    [-178.0, 248.0],
    [-214.0, 268.0],
    [-286.0, 265.0],
    [-336.0, 282.0],
    [-256.0, 132.0],
    [-170.0, -36.0],
  ]
  const dividingMolePolygon = dividingMoleRealPoly.map(([rx, rz]) =>
    projectRealMetersToDiorama(rx, rz),
  )
  const moleCenterLine: Vec2XZ[] = [
    projectRealMetersToDiorama(-128.0, -56.0),
    projectRealMetersToDiorama(-142.0, -16.0),
    projectRealMetersToDiorama(-178.0, 92.0),
    projectRealMetersToDiorama(-252.0, 236.0),
    projectRealMetersToDiorama(-296.0, 268.0),
  ]
  const moleCum = polylineCumLengths(moleCenterLine)

  // Project OSM downstream river polygon (way 1341735947: plunge pool + tailrace + Sông Gâm)
  const osmRiverPolys: Vec2XZ[][] = []
  for (const wa of blueprint.openstreetmap.water_areas) {
    for (const ring of wa.rings) {
      if (ring.role !== 'inner' && ring.points.length >= 4) {
        osmRiverPolys.push(ring.points.map(([rx, rz]) => projectRealMetersToDiorama(rx, rz)))
      }
    }
  }

  // --- 2b. Pre-Project OSM Road Polylines & Structural Deck Bounds (For Hydrology Road-Clearance) ---
  const findOsmWay = (id: number): Vec2XZ[] => {
    const hit = blueprint.openstreetmap.roads.find((r) => r.id === id)
    return hit ? hit.points : []
  }

  const chainRealWays = (specs: { id: number; rev?: boolean }[]): Vec2XZ[] => {
    const out: Vec2XZ[] = []
    for (const sp of specs) {
      const raw = findOsmWay(sp.id)
      if (!raw.length) continue
      const pts = sp.rev ? [...raw].reverse() : raw
      for (const p of pts) {
        const w = projectRealMetersToDiorama(p[0], p[1])
        if (
          out.length === 0 ||
          Math.hypot(w[0] - out[out.length - 1][0], w[1] - out[out.length - 1][1]) > 2.0
        ) {
          out.push(w)
        }
      }
    }
    return out
  }

  // Corridor 1: QL279 Main Highway (SE entry -> SE Dam Viewpoint -> 220kV -> La Cà Quán & Camping -> Sông Gâm Bridge -> West Bank)
  const ql279Pts = chainRealWays([
    { id: 942506400 },
    { id: 1183371528 },
    { id: 936399261 },
    { id: 1030713273 },
    { id: 932657205, rev: true },
    { id: 932657207, rev: true }, // Sông Gâm Bridge!
    { id: 932657206, rev: true },
    { id: 764079093, rev: true },
  ]).filter(([x, z]) => x >= -HALF_WORLD_W - 40 && x <= HALF_WORLD_W + 40 && z <= HALF_WORLD_D + 40)

  // Corridor 2: Dam Crest & Spillway Bridge Road (SE Viewpoint -> CFRD Crest -> Spillway Bridge -> NW Headworks)
  const damCrestRoadPts: Vec2XZ[] = [
    projectRealMetersToDiorama(585.53, 316.58),
    ...chainRealWays([
      { id: 938727073, rev: true },
      { id: 938726542, rev: true },
      { id: 938726543, rev: true }, // Spillway Crest Bridge!
      { id: 938726544, rev: true },
    ]),
  ]

  // Corridor 3: Powerhouse & 220kV Access Road (DL 279 branching from QL279 along CFRD toe to Powerhouse Forecourt)
  const rawPhWay = chainRealWays([{ id: 764079089 }])
  const powerhouseRoadPts: Vec2XZ[] = [
    ...rawPhWay.slice(0, Math.max(2, rawPhWay.length - 4)),
    projectRealMetersToDiorama(28.0, -64.0),
    projectRealMetersToDiorama(-22.0, -76.0),
  ]

  // Corridor 4: Đường Trần Nhật Duật (West Bank Bridgehead -> Tày Western Foothills -> Northern Cove Junction)
  const tranNhatDuatPts = chainRealWays([{ id: 932657214, rev: true }])

  // Corridor 5: Pier & Floating Village Access Road (NW Headworks Junction -> Làng Chài / Bè Cá Cove)
  const pierAccessPts: Vec2XZ[] = [
    projectRealMetersToDiorama(-472.24, -436.23),
    ...chainRealWays([{ id: 938722714 }]),
    projectRealMetersToDiorama(62.0, -648.0),
  ]

  const ql279CumPre = polylineCumLengths(ql279Pts)
  const damCrestRoadCumPre = polylineCumLengths(damCrestRoadPts)
  const powerhouseRoadCumPre = polylineCumLengths(powerhouseRoadPts)
  const tranNhatDuatCumPre = polylineCumLengths(tranNhatDuatPts)
  const pierAccessCumPre = polylineCumLengths(pierAccessPts)

  const gamBridgePortalEast = projectRealMetersToDiorama(-960.27, 697.98)
  const gamBridgePortalWest = projectRealMetersToDiorama(-1024.39, 543.86)
  const gamHitA = closestPointOnPolyline(gamBridgePortalEast[0], gamBridgePortalEast[1], ql279Pts, ql279CumPre)
  const gamHitB = closestPointOnPolyline(gamBridgePortalWest[0], gamBridgePortalWest[1], ql279Pts, ql279CumPre)
  const gamBridgeS0 = Math.max(0, Math.min(gamHitA.station, gamHitB.station) - 4.0)
  const gamBridgeS1 = Math.min(
    ql279CumPre[ql279CumPre.length - 1] || 1,
    Math.max(gamHitA.station, gamHitB.station) + 4.0,
  )

  // CFRD downstream rockfill spine matching WorldAssembly (`connector[1..2]` + `kneePt -> seCrestEnd`)
  const cfrdRockfillSpine: Vec2XZ[] = [
    damCrestPolyline[5],
    damCrestPolyline[6],
    damCrestPolyline[7],
    damCrestPolyline[damCrestPolyline.length - 1],
  ]
  const cfrdRockfillCum = polylineCumLengths(cfrdRockfillSpine)
  const cfrdRockfillLen = cfrdRockfillCum[cfrdRockfillCum.length - 1] || 1

  const computeDam3dCrestCapWeight = (x: number, z: number): number => {
    const dHit = closestPointOnPolyline(x, z, damCrestPolyline, damCrestCum)
    const dEnd =
      dHit.station <= 0
        ? Math.hypot(x - damCrestPolyline[0][0], z - damCrestPolyline[0][1])
        : dHit.station >= damCrestTotalLen
          ? Math.hypot(
              x - damCrestPolyline[damCrestPolyline.length - 1][0],
              z - damCrestPolyline[damCrestPolyline.length - 1][1],
            )
          : 0
    const inWeir =
      dHit.station >= spillStationMin - 2.0 &&
      dHit.station <= spillStationMax + 2.0 &&
      Math.abs(dHit.signedLeft) <= 16.0
    if (inWeir) return 0.0

    const wPoly =
      quinticFalloff(Math.max(0, dHit.dist - 10.5), 11.5) *
      quinticFalloff(Math.max(0, dEnd - 6.5), 15.5)

    // Include full NW non-overflow concrete wing & intake monolith (`seLat in [-90..120]`)
    const rxW = x - weirCenter[0]
    const rzW = z - weirCenter[1]
    const sCh = rxW * flowDir[0] + rzW * flowDir[1]
    const seLat = -(rxW * weirAxisDir[0] + rzW * weirAxisDir[1])
    const wNwWing =
      Math.abs(seLat) <= 38.0
        ? 0.0
        : quinticFalloff(Math.max(0, Math.abs(sCh) - 8.0), 10.0) *
          quinticFalloff(Math.max(0, -90.0 - seLat), 14.0) *
          quinticFalloff(Math.max(0, seLat - 120.0), 14.0)

    const cfHit = closestPointOnPolyline(x, z, cfrdRockfillSpine, cfrdRockfillCum)
    const cfEnd =
      cfHit.station <= 0
        ? Math.hypot(x - cfrdRockfillSpine[0][0], z - cfrdRockfillSpine[0][1])
        : cfHit.station >= cfrdRockfillLen
          ? Math.hypot(
              x - cfrdRockfillSpine[cfrdRockfillSpine.length - 1][0],
              z - cfrdRockfillSpine[cfrdRockfillSpine.length - 1][1],
            )
          : 0
    const wSeChord =
      quinticFalloff(Math.max(0, cfHit.dist - 9.0), 10.5) *
      quinticFalloff(Math.max(0, cfEnd - 5.0), 14.0)

    return Math.max(wPoly, wNwWing, wSeChord)
  }

  // Clear water masks within `flatHalfW + 5.0m` of every terrestrial (non-bridge, non-dam-face) road segment
  const isNearTerrestrialRoad = (x: number, z: number): boolean => {
    const hQl = closestPointOnPolyline(x, z, ql279Pts, ql279CumPre)
    if (hQl.dist <= 8.5 + 5.0 && (hQl.station < gamBridgeS0 + 3.0 || hQl.station > gamBridgeS1 - 3.0)) {
      return true
    }
    const hPh = closestPointOnPolyline(x, z, powerhouseRoadPts, powerhouseRoadCumPre)
    if (hPh.dist <= 7.6 + 5.0) return true
    const hTn = closestPointOnPolyline(x, z, tranNhatDuatPts, tranNhatDuatCumPre)
    if (hTn.dist <= 7.4 + 5.0) return true
    const hPa = closestPointOnPolyline(x, z, pierAccessPts, pierAccessCumPre)
    if (hPa.dist <= 7.2 + 5.0) return true

    // Protect terrestrial approaches of `dam_crest_road` beyond the 3D dam waterproof slab
    const hDc = closestPointOnPolyline(x, z, damCrestRoadPts, damCrestRoadCumPre)
    if (hDc.dist <= 8.0 + 5.0) {
      const dHit = closestPointOnPolyline(x, z, damCrestPolyline, damCrestCum)
      const dEnd =
        dHit.station <= 0
          ? Math.hypot(x - damCrestPolyline[0][0], z - damCrestPolyline[0][1])
          : dHit.station >= damCrestTotalLen
            ? Math.hypot(
                x - damCrestPolyline[damCrestPolyline.length - 1][0],
                z - damCrestPolyline[damCrestPolyline.length - 1][1],
              )
            : 0
      if (dEnd > 6.0) return true
    }
    return false
  }

  // --- 3. High-Resolution 257x257 Hydrology Masks & Signed Distance Fields ---
  const maskN = HEIGHT_LUT_N
  const stepX = WORLD_WIDTH_M / (maskN - 1)
  const stepZ = WORLD_DEPTH_M / (maskN - 1)
  const resMask = new Uint8Array(maskN * maskN)
  const tailMask = new Uint8Array(maskN * maskN)

  // Eastern Forested Island & NE Oval Islet anchors (guaranteed dry forested islands in reservoir)
  const neIsletCenter = projectRealMetersToDiorama(848.0, -830.0)
  const eastIslandCenter = projectRealMetersToDiorama(925.0, -20.0)

  for (let j = 0; j < maskN; j++) {
    const z = -HALF_WORLD_D + j * stepZ
    for (let i = 0; i < maskN; i++) {
      const x = -HALF_WORLD_W + i * stepX
      const k = j * maskN + i

      const barrierHit = closestPointOnPolyline(x, z, damWaterproofBarrier, damWaterproofBarrierCum)
      const upstreamSigned = barrierHit.signedLeft

      const [rx, rz] = unprojectDioramaToRealMeters(x, z)
      const uS2 = (rx + realW * 0.5) / realW
      const vSouthS2 = (realD * 0.5 - rz) / realD
      const satWater =
        uS2 >= 0 && uS2 <= 1 && vSouthS2 >= 0 && vSouthS2 <= 1
          ? sampleGridBilinearSouthFirst(waterMaskGrid, s2H, s2W, uS2, vSouthS2)
          : 0

      if (upstreamSigned >= 4.0) {
        // Upstream NE Reservoir side: fuse satellite 10m water mask + DEM < 105.5m
        const realElev = sampleRealDemMeters(rx, rz)
        const inNeIslet = Math.hypot((x - neIsletCenter[0]) * 1.15, z - neIsletCenter[1]) < 34.0
        const isRes = !inNeIslet && (satWater > 0.45 || (uS2 > 0.99 && realElev < 105.5))
        // Right against the waterproof face (4m..28m NE), ensure reservoir meets concrete slab cleanly
        const atDamUpstreamFace =
          upstreamSigned >= 4.0 &&
          upstreamSigned <= 32.0 &&
          barrierHit.station >= 260.0 &&
          barrierHit.station <= damWaterproofBarrierCum[damWaterproofBarrierCum.length - 3] &&
          realElev < 112.0
        if (isRes || atDamUpstreamFace) {
          resMask[k] = 1
        }
      } else if (upstreamSigned < -6.0) {
        // Downstream SW side: fuse OSM Sông Gâm polygon with open-dataset water truth
        // (Sentinel-2 water_mask_grid > 0.45 || ESA WorldCover == 80 at Copernicus DEM <= 46.5m)
        // AND the full rectangular spillway plunge/stilling basin, strictly excluding dividing mole & powerhouse!
        let inOsmRiver = false
        for (const poly of osmRiverPolys) {
          if (pointInPolygonXZ(x, z, poly)) {
            inOsmRiver = true
            break
          }
        }
        const realElev = sampleRealDemMeters(rx, rz)
        const colWc = clamp(Math.round(uS2 * (s2W - 1)), 0, s2W - 1)
        const rowWc = clamp(Math.round(vSouthS2 * (s2H - 1)), 0, s2H - 1)
        const worldCover =
          uS2 >= 0 && uS2 <= 1 && vSouthS2 >= 0 && vSouthS2 <= 1 ? coverGrid[rowWc][colWc] : 0
        const inMole = pointInPolygonXZ(x, z, dividingMolePolygon)
        // Exclude powerhouse building hall itself (`rx in [-92, 42], rz in [-128, -42]`)
        const inPowerhouseHall = rx >= -90.0 && rx <= 44.0 && rz >= -130.0 && rz <= -44.0
        // Full rectangular stilling/plunge basin from flip-bucket cutoff wall (`sCh >= 94m`) through `chuteLengthM + 215m`
        const relChuteX = x - weirCenter[0]
        const relChuteZ = z - weirCenter[1]
        const sCh = relChuteX * flowDir[0] + relChuteZ * flowDir[1]
        const seLat = -(relChuteX * weirAxisDir[0] + relChuteZ * weirAxisDir[1])
        // Enforce canonical valley corridor (`x <= -8.0` or plunge/tailrace corridor) so the dry quarry depression
        // behind the SE CFRD dam NEVER floods as a phantom tailrace puddle (1:1 parity with compile_region.py)!
        const inValleyCorridor = x <= -8.0 || (seLat <= 135.0 && sCh <= chuteLengthM + 240.0)
        const inOpenDataRiver =
          inValleyCorridor &&
          (satWater > 0.45 || worldCover === 80) &&
          realElev <= 46.5 &&
          rx >= -385.0 &&
          rx <= 115.0 &&
          rz >= -85.0 &&
          rz <= 285.0
        const inPlungeBasin =
          sCh >= 94.0 &&
          sCh <= chuteLengthM + 215.0 &&
          seLat >= -46.0 &&
          seLat <= 28.5
        if (!inMole && !inPowerhouseHall && (inOsmRiver || inOpenDataRiver || inPlungeBasin)) {
          tailMask[k] = 1
        }
      }
    }
  }

  // 3b. Enforce Zero Water Intrusion Onto Non-Deck Terrestrial Roads & La Cà Quán Dry Garden Terrace
  for (let j = 0; j < maskN; j++) {
    const z = -HALF_WORLD_D + j * stepZ
    for (let i = 0; i < maskN; i++) {
      const k = j * maskN + i
      if (resMask[k] === 0 && tailMask[k] === 0) continue
      const x = -HALF_WORLD_W + i * stepX
      if (isNearTerrestrialRoad(x, z)) {
        resMask[k] = 0
        tailMask[k] = 0
      } else if (x >= -558.5 && x <= -533.0 && z >= 392.0 && z <= 420.0) {
        tailMask[k] = 0
      }
    }
  }

  // 3c. Two-Pass Majority Smoothing + Post-Smoothing Morphological Hole-Fill in Open Reservoir Cove
  // (eliminates fish-cage/raft NDWI mud-pancake islands while preserving `neIslet`, `eastIsland` & roads)
  {
    const nextRes = new Uint8Array(resMask.length)
    for (let pass = 0; pass < 2; pass++) {
      nextRes.set(resMask)
      for (let j = 1; j < maskN - 1; j++) {
        const z = -HALF_WORLD_D + j * stepZ
        for (let i = 1; i < maskN - 1; i++) {
          const k = j * maskN + i
          if (resMask[k] === 1) continue
          const x = -HALF_WORLD_W + i * stepX
          if (
            isNearTerrestrialRoad(x, z) ||
            Math.hypot((x - neIsletCenter[0]) * 1.15, z - neIsletCenter[1]) < 42.0 ||
            Math.hypot((x - eastIslandCenter[0]) * 0.85, (z - eastIslandCenter[1]) * 0.52) < 150.0
          ) {
            continue
          }
          const bHit = closestPointOnPolyline(x, z, damWaterproofBarrier, damWaterproofBarrierCum)
          if (bHit.signedLeft < 6.0) continue
          let wetNeighbors = 0
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              if (di === 0 && dj === 0) continue
              if (resMask[(j + dj) * maskN + (i + di)] === 1) wetNeighbors++
            }
          }
          if (wetNeighbors >= 5) {
            nextRes[k] = 1
          }
        }
      }
      resMask.set(nextRes)
    }

    const visited = new Uint8Array(maskN * maskN)
    const queue = new Int32Array(maskN * maskN)
    for (let j = 0; j < maskN; j++) {
      for (let i = 0; i < maskN; i++) {
        const startK = j * maskN + i
        if (resMask[startK] === 1 || visited[startK]) continue
        let qHead = 0
        let qTail = 0
        queue[qTail++] = startK
        visited[startK] = 1
        let touchesBorder = false
        let touchesProtected = false
        while (qHead < qTail) {
          const cur = queue[qHead++]
          const ci = cur % maskN
          const cj = (cur - ci) / maskN
          if (ci === 0 || ci === maskN - 1 || cj === 0 || cj === maskN - 1) {
            touchesBorder = true
          }
          const cx = -HALF_WORLD_W + ci * stepX
          const cz = -HALF_WORLD_D + cj * stepZ
          if (
            isNearTerrestrialRoad(cx, cz) ||
            Math.hypot((cx - neIsletCenter[0]) * 1.15, cz - neIsletCenter[1]) < 42.0 ||
            Math.hypot((cx - eastIslandCenter[0]) * 0.85, (cz - eastIslandCenter[1]) * 0.52) < 150.0
          ) {
            touchesProtected = true
          }
          for (let dj = -1; dj <= 1; dj++) {
            const nj = cj + dj
            if (nj < 0 || nj >= maskN) continue
            for (let di = -1; di <= 1; di++) {
              if (di === 0 && dj === 0) continue
              const ni = ci + di
              if (ni < 0 || ni >= maskN) continue
              const nk = nj * maskN + ni
              if (resMask[nk] === 0 && !visited[nk]) {
                visited[nk] = 1
                queue[qTail++] = nk
              }
            }
          }
        }
        if (!touchesBorder && !touchesProtected && qTail <= 250) {
          for (let q = 0; q < qTail; q++) {
            resMask[queue[q]] = 1
          }
        }
      }
    }
  }

  const resSdf = computeSignedDistanceGrid(resMask, maskN, maskN, stepX, stepZ)
  const tailSdf = computeSignedDistanceGrid(tailMask, maskN, maskN, stepX, stepZ)

  // --- 4. Wide C^2 Quintic Hillside Terraces (38m-50m Blend — Zero Volcano Pads!) ---
  const mkTerrace = (
    id: string,
    label: string,
    rx: number,
    rz: number,
    yawRad: number,
    halfWidthM: number,
    halfDepthM: number,
    blendWidthM: number,
    targetY: number,
  ): HillsideTerraceSpec => {
    const [cx, cz] = projectRealMetersToDiorama(rx, rz)
    return { id, label, centerX: cx, centerZ: cz, yawRad, halfWidthM, halfDepthM, blendWidthM, targetY }
  }

  const mkWorldTerrace = (
    id: string,
    label: string,
    centerX: number,
    centerZ: number,
    yawRad: number,
    halfWidthM: number,
    halfDepthM: number,
    blendWidthM: number,
    targetY: number,
  ): HillsideTerraceSpec => ({
    id,
    label,
    centerX,
    centerZ,
    yawRad,
    halfWidthM,
    halfDepthM,
    blendWidthM,
    targetY,
  })

  const terraces: HillsideTerraceSpec[] = [
    mkTerrace('powerhouse_forecourt', 'Powerhouse Forecourt & Draft-Tube Deck', -42.0, -74.0, -0.3, 34.0, 16.0, 22.0, 48.0),
    mkTerrace('substation_220kv', 'Trạm 220kV TĐ Tuyên Quang Switchyard', -211.0, 566.0, 0.24, 56.0, 26.0, 50.0, 72.5),
    mkTerrace('se_dam_viewpoint', 'SE Dam Panoramic Viewpoint', 575.0, 304.0, -0.55, 26.0, 20.0, 45.0, 97.2),
    mkWorldTerrace('la_ca_quan_bench', 'La Cà Quán & Men Lá Riverside Terrace', -548.5, 404.5, -0.32, 21.0, 16.0, 38.0, 47.2),
    mkTerrace('na_hang_camping_bench', 'Na hang Camping Bridgehead Meadow', -918.0, 732.0, -0.62, 28.0, 20.0, 46.0, 47.5),
    mkWorldTerrace('riverside_festival_meadow_bench', 'Riverside Cây Nêu & Forest Bee Meadow', -593.0, 474.5, -0.58, 20.0, 14.0, 40.0, 47.5),
    mkWorldTerrace('tay_south_3_bridgehead_bench', 'SW Bridgehead Homestead Terrace', -641.3, 514.2, -0.68, 18.0, 15.0, 38.0, 49.45),
    mkTerrace('hao_nam_cove_bench', 'Thuyền Du Lịch Hào Nam Cove Landing', -452.0, -258.0, 0.45, 20.0, 15.0, 42.0, 94.6),
    mkWorldTerrace('tay_west_south_bench', 'Tày Craft Village & Foothill Compound', -601.0, 251.5, 0.0, 41.0, 43.0, 44.0, 66.2),
    mkTerrace('tay_west_mid_bench', 'Tày Foothill Bench (Trần Nhật Duật Mid)', -745.0, 18.0, 0.35, 34.0, 20.0, 48.0, 82.0),
    mkTerrace('tay_west_north_bench', 'Tày Foothill Bench (Hào Nam Ridge)', -585.0, -355.0, 0.25, 30.0, 18.0, 46.0, 106.5),
    mkTerrace('tay_south_valley_bench', 'Tày Valley Foothill Bench (South QL279)', -535.0, 625.0, -0.22, 40.0, 22.0, 48.0, 58.5),
    mkTerrace('diem_cau_ca_bench', 'Điểm Câu Cá Tự Nhiên Shoreline Bench', 715.0, 615.0, -0.35, 22.0, 16.0, 44.0, 95.2),
    // Subtle C^2 earthen footing benches for the 3 hillside 220kV lattice pylons
    mkWorldTerrace('hv_pylon_1_pad', '220kV Lattice Pylon #1 Footing Bench', 5.2, 67.6, 0.0, 9.5, 9.5, 38.0, 50.0),
    mkWorldTerrace('hv_pylon_2_pad', '220kV Lattice Pylon #2 Footing Bench', -22.8, 199.9, 0.0, 9.5, 9.5, 38.0, 45.8),
    mkWorldTerrace('hv_pylon_3_pad', '220kV Lattice Pylon #3 Footing Bench', -92.7, 313.9, 0.0, 9.5, 9.5, 38.0, 49.6),
    // Engineered Bridge Approach Embankment Pads at East & West Cầu Sông Gâm portals (flush 50.2m deck entry)
    mkWorldTerrace('bridge_portal_east', 'Cầu Sông Gâm East Approach Embankment', gamBridgePortalEast[0], gamBridgePortalEast[1], -0.39, 12.0, 12.0, 46.0, 50.2),
    mkWorldTerrace('bridge_portal_west', 'Cầu Sông Gâm West Approach Embankment', gamBridgePortalWest[0], gamBridgePortalWest[1], -0.39, 12.0, 12.0, 46.0, 50.2),
  ]

  // --- 5. Pre-Road Carved + Embankment + Terrace Elevation Function ---
  const computePreRoadHeight = (x: number, z: number): number => {
    let h = sampleNaturalBaseY(x, z)

    const resD = sampleGrid2D(resSdf, maskN, maskN, x, z)
    const tailD = sampleGrid2D(tailSdf, maskN, maskN, x, z)

    // 5a. Preserve NE oval islet & Eastern Forested Island cleanly above RESERVOIR_WATER_Y
    const dNeIslet = Math.hypot((x - neIsletCenter[0]) * 1.15, z - neIsletCenter[1])
    if (dNeIslet < 44.0) {
      const crown = RESERVOIR_WATER_Y + 6.8 * quinticFalloff(dNeIslet, 44.0)
      h = Math.max(h, crown)
    }
    const dEastIsland = Math.hypot((x - eastIslandCenter[0]) * 0.85, (z - eastIslandCenter[1]) * 0.52)
    if (dEastIsland < 145.0 && resD < 0) {
      h = Math.max(h, RESERVOIR_WATER_Y + 2.4 + 13.5 * quinticFalloff(dEastIsland, 145.0))
    }

    // 5b. Carve smooth Reservoir Bathymetry strictly NE of waterproof barrier (resD >= 0.5 strictly < 89.2m)
    if (resD > -12.5) {
      const targetBath = RESERVOIR_WATER_Y - clamp(2.85 + 0.2 * Math.max(0, resD), 2.85, 18.5)
      const wRes = quinticSmooth01((resD + 12.5) / 13.0)
      h = lerp(h, Math.min(h, targetBath), wRes)
    }
    // Deepen offshore Hào Nam tour-boat mooring pocket (`z < -291.2m`) without shifting pier shoreline landing (`z ~ -289.5m`)
    if (z < -291.2) {
      const dHaoNamMoor = Math.hypot(x - -267.8, z - -304.0)
      if (dHaoNamMoor < 19.0) {
        const wMoor =
          quinticFalloff(dHaoNamMoor, 19.0) * quinticSmooth01((-291.2 - z) / 2.6)
        h = lerp(h, Math.min(h, RESERVOIR_WATER_Y - 2.8), wMoor)
      }
    }

    const relX = x - weirCenter[0]
    const relZ = z - weirCenter[1]
    const sChute = relX * flowDir[0] + relZ * flowDir[1]
    const seLat = -(relX * weirAxisDir[0] + relZ * weirAxisDir[1])
    const lChute = Math.abs(seLat)

    // 5c. Carve smooth Downstream Plunge Pool, Powerhouse Tailrace & Sông Gâm Bathymetry
    if (tailD > -12.0) {
      const dPlunge = Math.hypot(x - plungePoolCenter[0], z - plungePoolCenter[1])
      const inPlungeCorridor =
        quinticSmooth01((sChute - 90.0) / 10.0) *
        quinticFalloff(Math.max(0, sChute - (chuteLengthM + 175.0)), 40.0) *
        quinticSmooth01((seLat + 46.0) / 6.0) *
        quinticFalloff(Math.max(0, seLat - 25.0), 6.0)
      const extraPlunge = Math.max(3.2 * quinticFalloff(dPlunge, 95.0), 3.4 * inPlungeCorridor)
      const targetRiver =
        TAILRACE_WATER_Y - clamp(2.1 + 0.14 * Math.max(0, tailD) + extraPlunge, 2.1, 9.2)
      const wTail = Math.max(
        quinticSmooth01((tailD + 12.0) / 18.0),
        inPlungeCorridor * quinticSmooth01((tailD + 4.0) / 5.0),
      )
      h = lerp(h, Math.min(h, targetRiver), wTail)
    }

    // 5d. Sculpt Concrete-Armored Dividing Mole between Plunge Pool and Tailrace
    const moleHit = closestPointOnPolyline(x, z, moleCenterLine, moleCum)
    const moleLen = moleCum[moleCum.length - 1] || 1
    const moleHalfTop = lerp(22.0, 10.0, clamp(moleHit.station / moleLen, 0, 1))
    const moleTipDist =
      moleHit.station <= 0
        ? Math.hypot(x - moleCenterLine[0][0], z - moleCenterLine[0][1])
        : moleHit.station >= moleLen
          ? Math.hypot(
              x - moleCenterLine[moleCenterLine.length - 1][0],
              z - moleCenterLine[moleCenterLine.length - 1][1],
            )
          : 0
    const moleWaterGuard = quinticFalloff(Math.max(0, tailD + 1.5), 3.5)
    const moleTopY = TAILRACE_WATER_Y + 5.5 // Crisp 47.5m crown (5.5m above tailrace water)
    if (moleWaterGuard > 0.001 && moleTipDist < 18.0 && moleHit.dist < moleHalfTop + 18.0) {
      const dOut = Math.max(0, moleHit.dist - moleHalfTop)
      const moleY = Math.max(TAILRACE_WATER_Y + 0.8, moleTopY - dOut * 0.42)
      const wMole = quinticFalloff(dOut, 18.0) * quinticFalloff(moleTipDist, 18.0) * moleWaterGuard
      h = lerp(h, moleY, wMole)
    }
    if (moleWaterGuard > 0.001 && h > moleTopY && pointInPolygonXZ(x, z, dividingMolePolygon)) {
      h = lerp(h, moleTopY, moleWaterGuard)
    }

    // 5e. Sculpt Monumental NW-SE CFRD Embankment, Downstream Rockfill Subgrade & Gravity Headworks
    // NEVER extrude downstream damY NW of the spillway (`station < spillStationMin + 2.0` when `signedUp < -crestHalfW`)
    // or inside `tailD > -6.0` — NW of spillway follows natural Copernicus DEM + 1:1.6 excavated bench!
    const damHit = closestPointOnPolyline(x, z, damCrestPolyline, damCrestCum)
    const endDist =
      damHit.station <= 0
        ? Math.hypot(x - damCrestPolyline[0][0], z - damCrestPolyline[0][1])
        : damHit.station >= damCrestTotalLen
          ? Math.hypot(
              x - damCrestPolyline[damCrestPolyline.length - 1][0],
              z - damCrestPolyline[damCrestPolyline.length - 1][1],
            )
          : 0
    if (endDist < 36.0 && damHit.dist < 145.0) {
      const crestHalfW = 8.5
      const signedUp = damHit.signedLeft // + NE (reservoir), - SW (downstream rockfill)
      const inSpillwayWeir =
        damHit.station >= spillStationMin + 3.0 && damHit.station <= spillStationMax - 3.0
      const localCrestY = inSpillwayWeir ? SPILLWAY_WEIR_Y : DAM_CREST_Y - 0.25

      let damWeight = quinticFalloff(endDist, 36.0)
      let damY = localCrestY
      if (signedUp > crestHalfW) {
        // 1 : 1.4 concrete waterproof upstream face descending into reservoir
        damY = localCrestY - (signedUp - crestHalfW) / 1.4
      } else if (signedUp < -crestHalfW) {
        if (damHit.station < spillStationMin + 2.0 || tailD > -6.0) {
          damWeight = 0.0
        } else {
          const nwDownFade =
            quinticSmooth01((damHit.station - (spillStationMin + 2.0)) / 8.0) *
            quinticFalloff(Math.max(0, tailD + 12.0), 6.0)
          damWeight *= nwDownFade
          const isRockfillSection = damHit.station > spillStationMax + 95.0
          const slopeInv = isRockfillSection ? 1.45 : 0.62
          damY = localCrestY - (-signedUp - crestHalfW) / slopeInv
        }
      } else if (tailD > -6.0) {
        damWeight = 0.0
      }
      if (damWeight > 0.001 && damY > h) {
        h = lerp(h, damY, damWeight)
      }
      // Carve open spillway weir notch cleanly through crest to SPILLWAY_WEIR_Y
      if (inSpillwayWeir && Math.abs(signedUp) <= crestHalfW + 6.0) {
        const edgeFade = quinticSmooth01(
          Math.min(
            damHit.station - (spillStationMin + 3.0),
            spillStationMax - 3.0 - damHit.station,
          ) / 5.0,
        )
        h = lerp(h, SPILLWAY_WEIR_Y, edgeFade)
      }
    }

    // 5e-bis. Grade Active Downstream CFRD Rockfill Prism & SE Bottom Berm Both Up & Down
    // Uses true signed axial station along `cfrdRockfillSpine` so `station == 0` NEVER projects West of `spine[0]`!
    const cfrdHit = closestPointOnPolyline(x, z, cfrdRockfillSpine, cfrdRockfillCum)
    const cfrdAxialS =
      cfrdHit.station <= 0.001
        ? (x - cfrdRockfillSpine[0][0]) * cfrdHit.tx + (z - cfrdRockfillSpine[0][1]) * cfrdHit.tz
        : cfrdHit.station >= cfrdRockfillLen - 0.001
          ? cfrdRockfillLen +
            (x - cfrdRockfillSpine[cfrdRockfillSpine.length - 1][0]) * cfrdHit.tx +
            (z - cfrdRockfillSpine[cfrdRockfillSpine.length - 1][1]) * cfrdHit.tz
          : cfrdHit.station
    const cfrdDownDist = -cfrdHit.signedLeft
    if (
      tailD < -6.0 &&
      cfrdAxialS >= -14.0 &&
      cfrdAxialS <= cfrdRockfillLen - 16.0 &&
      cfrdHit.dist <= 84.0 &&
      cfrdDownDist >= 5.2 &&
      cfrdDownDist <= 82.0
    ) {
      const cfrdSubgradeY = Math.max(
        67.45,
        DAM_CREST_Y - 1.95 - Math.max(0, cfrdDownDist - 5.5) / 1.45,
      )
      const wAxialStart = quinticSmooth01((cfrdAxialS + 14.0) / 16.0)
      const wAxialEnd = quinticFalloff(
        Math.max(0, cfrdAxialS - (cfrdRockfillLen - 34.0)),
        18.0,
      )
      const wDownIn = quinticSmooth01((cfrdDownDist - 5.2) / 2.4)
      const wDownOut =
        cfrdDownDist <= 56.0 ? 1.0 : quinticFalloff(cfrdDownDist - 56.0, 26.0)
      const wTailGuard = quinticFalloff(Math.max(0, tailD + 14.0), 8.0)
      const wRockfill = wAxialStart * wAxialEnd * wDownIn * wDownOut * wTailGuard
      h = lerp(h, cfrdSubgradeY, wRockfill)
    }

    // 5f. Carve Monotonic Ski-Jump Spillway Chute + NW 1:1.6 Excavated Rock Bench + Unified Civil Saddle
    if (sChute >= -6.0 && sChute <= chuteLengthM + 28.0) {
      const t = clamp(sChute / chuteLengthM, 0, 1)
      // Narrow at weir gate bay (`24.8m` half-width inside piers) flaring smoothly to `35.6m` chute downstream
      const halfW = lerp(24.8, 35.6, quinticSmooth01((sChute - 3.0) / 15.0))
      const wallBlendM = lerp(4.2, 14.0, quinticSmooth01((sChute - 5.0) / 16.0))
      if (lChute < halfW + wallBlendM) {
        const apronSubmerge = 14.0 * quinticSmooth01((sChute - 82.0) / 18.0)
        const floorY = Math.max(
          TAILRACE_WATER_Y - 7.5,
          (sChute < 0 ? SPILLWAY_WEIR_Y : sampleChuteY(t)) - 1.2 - apronSubmerge,
        )
        const wallLift = Math.max(0, lChute - halfW) * 0.55
        const targetY = floorY + wallLift
        const wLat = quinticFalloff(Math.max(0, lChute - halfW), wallBlendM)
        const wLong =
          quinticSmooth01((sChute + 6.0) / 6.0) *
          quinticFalloff(Math.max(0, sChute - (chuteLengthM + 10.0)), 18.0)
        h = lerp(h, Math.min(h, targetY), wLat * wLong)
      }
    }

    // Guard dam crest polyline (`signedLeft > -9.5m`) from downstream saddle/intake/bench cuts
    const downstreamOfCrestGuard = quinticSmooth01((-damHit.signedLeft - 9.0) / 6.0)

    // Smooth 1:1.6 excavated rock slope cap behind NW concrete spillway training wall & plunge revetment (`ref_02.jpg`, `ref_05.jpg`)
    if (
      downstreamOfCrestGuard > 0.001 &&
      tailD < -2.0 &&
      seLat >= -112.0 &&
      seLat <= -35.0 &&
      sChute >= 10.0 &&
      sChute <= chuteLengthM + 170.0
    ) {
      const dcDistNw = closestPointOnPolyline(x, z, damCrestRoadPts, damCrestRoadCumPre).dist
      const roadClearGuard = quinticSmooth01((dcDistNw - 16.0) / 10.0)
      const tailGuardNw = quinticFalloff(Math.max(0, tailD + 6.0), 4.0)
      const nwWallBaseY =
        sChute <= 88.0
          ? lerp(84.0, 46.5, quinticSmooth01((sChute - 10.0) / 78.0))
          : 46.5
      const nwBenchCapY = nwWallBaseY + Math.max(0, -39.0 - seLat) / 1.6
      const wNwBench =
        downstreamOfCrestGuard *
        roadClearGuard *
        tailGuardNw *
        quinticSmooth01((-35.0 - seLat) / 6.0) *
        quinticFalloff(Math.max(0, -86.0 - seLat), 26.0) *
        quinticSmooth01((sChute - 10.0) / 8.0) *
        quinticFalloff(Math.max(0, sChute - (chuteLengthM + 135.0)), 35.0)
      if (wNwBench > 0.001 && h > nwBenchCapY) {
        h = lerp(h, nwBenchCapY, wNwBench)
      }
    }

    // Unified Spillway-to-Powerhouse Civil Saddle Cap & Dividing Mole Root (`ref_05.jpg` — ZERO 62m-65m camel humps!)
    if (
      downstreamOfCrestGuard > 0.001 &&
      tailD < -2.0 &&
      seLat >= 26.0 &&
      seLat <= 176.0 &&
      sChute >= 8.0 &&
      sChute <= chuteLengthM + 65.0
    ) {
      const saddleCapY =
        sChute <= 30.0
          ? lerp(DAM_CREST_Y - 0.4, 49.6, quinticSmooth01((sChute - 8.0) / 22.0))
          : sChute <= 64.0
            ? lerp(49.6, 48.0, quinticSmooth01((sChute - 30.0) / 34.0))
            : lerp(48.0, TAILRACE_WATER_Y + 5.5, quinticSmooth01((sChute - 64.0) / 48.0))
      const maxSeLat = lerp(164.0, 136.0, quinticSmooth01((sChute - 34.0) / 24.0))
      const wLatIn = quinticSmooth01((seLat - 26.0) / 6.0)
      const wLatOut = seLat <= maxSeLat ? 1.0 : quinticFalloff(seLat - maxSeLat, 14.0)
      const wLongIn = quinticSmooth01((sChute - 8.0) / 5.0)
      const wLongOut =
        sChute <= chuteLengthM + 40.0
          ? 1.0
          : quinticFalloff(sChute - (chuteLengthM + 40.0), 25.0)
      const wTailGuard = quinticFalloff(Math.max(0, tailD + 6.0), 4.0)
      const wSaddle = downstreamOfCrestGuard * wLatIn * wLatOut * wLongIn * wLongOut * wTailGuard
      if (wSaddle > 0.001 && h > saddleCapY) {
        h = lerp(h, saddleCapY, wSaddle)
      }
      // Keep the engineered Dividing Mole root between Spillway SE wall & Powerhouse W wall crisp at 47.5m..48.0m
      if (
        sChute >= 68.0 &&
        sChute <= chuteLengthM + 35.0 &&
        seLat >= 35.0 &&
        seLat <= 82.0 &&
        tailD <= -5.0 &&
        h < TAILRACE_WATER_Y + 5.5
      ) {
        const wRootFill =
          quinticSmooth01((sChute - 68.0) / 14.0) *
          quinticFalloff(Math.max(0, sChute - (chuteLengthM + 18.0)), 17.0) *
          quinticSmooth01((seLat - 35.0) / 5.0) *
          quinticFalloff(Math.max(0, seLat - 72.0), 10.0) *
          quinticSmooth01((-5.0 - tailD) / 4.0)
        h = lerp(h, TAILRACE_WATER_Y + 5.5, wRootFill)
      }
    }

    // 5g. Wide C^2 Quintic Hillside Terraces (Zero Volcano Pimples; Protected Water/Dam Masks)
    const waterGuard = quinticFalloff(Math.max(resD, tailD) + 6.0, 14.0)
    const damGuard = damHit.dist < 28.0 ? 0.0 : quinticSmooth01((damHit.dist - 28.0) / 18.0)
    for (const ter of terraces) {
      const isShorelinePromenade =
        ter.id === 'bridge_portal_east' ||
        ter.id === 'bridge_portal_west' ||
        ter.id === 'la_ca_quan_bench'
      const guard =
        ter.id === 'powerhouse_forecourt'
          ? quinticFalloff(tailD + 2.0, 8.0)
          : isShorelinePromenade
            ? quinticFalloff(Math.max(0, tailD + 1.0), 4.5) * damGuard
            : waterGuard * damGuard
      if (guard <= 0.001) continue
      const dRect = orientedRoundedRectDist(
        x,
        z,
        ter.centerX,
        ter.centerZ,
        ter.yawRad,
        ter.halfWidthM,
        ter.halfDepthM,
        10.0,
      )
      if (dRect < ter.blendWidthM) {
        const w = quinticFalloff(dRect, ter.blendWidthM) * guard
        h = lerp(h, ter.targetY, w)
      }
    }

    // 5h. Enforce Solid 3D Dam Crest Subgrade (`96.25m` across crest core, capped `<= 96.25m` across shoulders)
    const wCrestCap = computeDam3dCrestCapWeight(x, z)
    if (wCrestCap > 0.001) {
      if (h > DAM_CREST_Y - 0.25) {
        h = lerp(h, DAM_CREST_Y - 0.25, wCrestCap)
      } else if (
        endDist < 12.0 &&
        Math.abs(damHit.signedLeft) <= 6.2 &&
        (damHit.station <= spillStationMin - 2.0 || damHit.station >= spillStationMax + 2.0) &&
        h < DAM_CREST_Y - 0.25
      ) {
        h = lerp(h, DAM_CREST_Y - 0.25, wCrestCap)
      }
    }

    return h
  }

  // --- 6. Build Continuous Road Corridors From Real OSM Polylines & Grade 0.0m Roadbeds ---
  const minTerrestrialRoadY = (x: number, z: number): number => {
    const bHit = closestPointOnPolyline(x, z, damWaterproofBarrier, damWaterproofBarrierCum)
    return bHit.signedLeft >= -2.0 ? RESERVOIR_WATER_Y + 1.5 : TAILRACE_WATER_Y + 1.75
  }

  const buildCorridor = (
    id: RoadCorridorId,
    name: string,
    roadClass: RoadCorridor['roadClass'],
    widthM: number,
    flatHalfW: number,
    shoulderBlendM: number,
    points: Vec2XZ[],
    rawDeckMarkers: { id: string; aReal: Vec2XZ; bReal: Vec2XZ; fixedY?: number }[],
  ): RoadCorridor => {
    const cum = polylineCumLengths(points)
    const totalLengthM = cum[cum.length - 1] || 1
    const sampleStep = 2.5
    const nSamples = Math.max(2, Math.ceil(totalLengthM / sampleStep) + 1)

    const deckSpans: RoadDeckSpan[] = rawDeckMarkers.map((dm) => {
      const ha = closestPointOnPolyline(
        ...projectRealMetersToDiorama(dm.aReal[0], dm.aReal[1]),
        points,
        cum,
      )
      const hb = closestPointOnPolyline(
        ...projectRealMetersToDiorama(dm.bReal[0], dm.bReal[1]),
        points,
        cum,
      )
      const s0 = Math.max(0, Math.min(ha.station, hb.station) - 4.0)
      const s1 = Math.min(totalLengthM, Math.max(ha.station, hb.station) + 4.0)
      const y0 = dm.fixedY ?? computePreRoadHeight(ha.cx, ha.cz)
      const y1 = dm.fixedY ?? computePreRoadHeight(hb.cx, hb.cz)
      return {
        id: dm.id,
        fromStationM: s0,
        toStationM: s1,
        startDeckY: Math.max(y0, TAILRACE_WATER_Y + 7.2),
        endDeckY: Math.max(y1, TAILRACE_WATER_Y + 7.2),
      }
    })

    const xs = new Float64Array(nSamples)
    const zs = new Float64Array(nSamples)
    const dxs = new Float64Array(nSamples)
    const dzs = new Float64Array(nSamples)
    const st = new Float64Array(nSamples)
    const ys = new Float64Array(nSamples)
    const onDeckArr = new Uint8Array(nSamples)
    const on3dDamArr = new Uint8Array(nSamples)

    let segIdx = 0
    for (let k = 0; k < nSamples; k++) {
      const s = (k / (nSamples - 1)) * totalLengthM
      st[k] = s
      while (segIdx < cum.length - 2 && cum[segIdx + 1] < s) segIdx++
      const segLen = Math.max(1e-6, cum[segIdx + 1] - cum[segIdx])
      const t = clamp((s - cum[segIdx]) / segLen, 0, 1)
      const x = lerp(points[segIdx][0], points[segIdx + 1][0], t)
      const z = lerp(points[segIdx][1], points[segIdx + 1][1], t)
      xs[k] = x
      zs[k] = z
      dxs[k] = (points[segIdx + 1][0] - points[segIdx][0]) / segLen
      dzs[k] = (points[segIdx + 1][1] - points[segIdx][1]) / segLen

      const is3dDamCrest = id === 'dam_crest_road' && computeDam3dCrestCapWeight(x, z) >= 0.65
      if (is3dDamCrest) {
        on3dDamArr[k] = 1
        ys[k] = DAM_CREST_Y
      } else {
        ys[k] = Math.max(computePreRoadHeight(x, z), minTerrestrialRoadY(x, z))
      }

      for (const sp of deckSpans) {
        if (s >= sp.fromStationM && s <= sp.toStationM) {
          onDeckArr[k] = 1
          const u = (s - sp.fromStationM) / Math.max(1e-6, sp.toStationM - sp.fromStationM)
          ys[k] = lerp(sp.startDeckY, sp.endDeckY, u)
        }
      }
    }

    // 40-pass longitudinal smoothing (ramping approaches gently onto bridge decks & re-clamping shoreline freeboard)
    const tmp = new Float64Array(nSamples)
    for (let pass = 0; pass < 40; pass++) {
      tmp.set(ys)
      if (!onDeckArr[0] && !on3dDamArr[0]) {
        ys[0] = Math.max(minTerrestrialRoadY(xs[0], zs[0]), 0.65 * tmp[0] + 0.35 * tmp[1])
      }
      if (!onDeckArr[nSamples - 1] && !on3dDamArr[nSamples - 1]) {
        ys[nSamples - 1] = Math.max(
          minTerrestrialRoadY(xs[nSamples - 1], zs[nSamples - 1]),
          0.65 * tmp[nSamples - 1] + 0.35 * tmp[nSamples - 2],
        )
      }
      for (let k = 1; k < nSamples - 1; k++) {
        if (onDeckArr[k]) continue
        if (on3dDamArr[k]) {
          ys[k] = DAM_CREST_Y
          continue
        }
        const smoothed = 0.25 * tmp[k - 1] + 0.5 * tmp[k] + 0.25 * tmp[k + 1]
        ys[k] = Math.max(minTerrestrialRoadY(xs[k], zs[k]), smoothed)
      }
    }

    let minX = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxZ = -Infinity
    const samples: RoadSamplePoint[] = []
    for (let k = 0; k < nSamples; k++) {
      minX = Math.min(minX, xs[k])
      maxX = Math.max(maxX, xs[k])
      minZ = Math.min(minZ, zs[k])
      maxZ = Math.max(maxZ, zs[k])
      samples.push({
        x: xs[k],
        z: zs[k],
        y: ys[k],
        stationM: st[k],
        dirX: dxs[k],
        dirZ: dzs[k],
        onDeck: onDeckArr[k] === 1,
      })
    }
    const pad = flatHalfW + shoulderBlendM + 4.0
    return {
      id,
      name,
      roadClass,
      widthM,
      flatHalfW,
      shoulderBlendM,
      points,
      samples,
      totalLengthM,
      deckSpans,
      bbox: [minX - pad, minZ - pad, maxX + pad, maxZ + pad],
    }
  }

  const ql279Main = buildCorridor(
    'ql279_main',
    'Quốc lộ 279 (Đ. 279 / DL 279)',
    'highway',
    9.0,
    8.5,
    34.0,
    ql279Pts,
    [{ id: 'gam_river_bridge_span', aReal: [-960.27, 697.98], bReal: [-1024.39, 543.86], fixedY: 50.2 }],
  )

  const damCrestRoad = buildCorridor(
    'dam_crest_road',
    'Đường Đỉnh Đập & Cầu Tràn Thủy Điện',
    'crest',
    8.5,
    8.0,
    28.0,
    damCrestRoadPts,
    [
      { id: 'spillway_crest_bridge_span', aReal: [-156.0, -252.0], bReal: [-78.0, -160.0], fixedY: DAM_CREST_Y },
    ],
  )

  const powerhouseRoad = buildCorridor(
    'powerhouse_road',
    'Đường Vận Hành Nhà Máy & Trạm 220kV (DL 279)',
    'access',
    7.5,
    7.6,
    30.0,
    powerhouseRoadPts,
    [],
  )

  const tranNhatDuat = buildCorridor(
    'tran_nhat_duat',
    'Đường Trần Nhật Duật',
    'secondary',
    7.0,
    7.4,
    32.0,
    tranNhatDuatPts,
    [],
  )

  const pierAccessRoad = buildCorridor(
    'pier_access_road',
    'Đường Bến Du Thuyền Hào Nam & Làng Chài',
    'access',
    6.0,
    7.2,
    28.0,
    pierAccessPts,
    [],
  )

  const roads: Record<RoadCorridorId, RoadCorridor> = {
    ql279_main: ql279Main,
    dam_crest_road: damCrestRoad,
    powerhouse_road: powerhouseRoad,
    tran_nhat_duat: tranNhatDuat,
    pier_access_road: pierAccessRoad,
  }
  const roadList = Object.values(roads)

  // --- 7. Pre-Bake 257x257 Float32Array Heightfield LUT (With 0.0m Cross-Slope Road Grading) ---
  const heightLut = new Float32Array(HEIGHT_LUT_N * HEIGHT_LUT_N)

  const _roadSampleScratch = {
    dist: 0,
    cx: 0,
    cz: 0,
    sample: {
      x: 0,
      z: 0,
      y: 0,
      stationM: 0,
      dirX: 1,
      dirZ: 0,
      onDeck: false,
    },
  }

  const nearestRoadSampleInto = (
    x: number,
    z: number,
    rd: RoadCorridor,
    out: typeof _roadSampleScratch,
  ): boolean => {
    if (x < rd.bbox[0] || z < rd.bbox[1] || x > rd.bbox[2] || z > rd.bbox[3]) return false
    let bestD2 = Infinity
    let bestIdx = 0
    const sArr = rd.samples
    // Coarse stride-4 scan followed by local +/-4 refinement for fast baking & runtime queries
    for (let i = 0; i < sArr.length; i += 4) {
      const dx = x - sArr[i].x
      const dz = z - sArr[i].z
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestIdx = i
      }
    }
    const lo = Math.max(0, bestIdx - 4)
    const hi = Math.min(sArr.length - 1, bestIdx + 4)
    for (let i = lo; i <= hi; i++) {
      const dx = x - sArr[i].x
      const dz = z - sArr[i].z
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestIdx = i
      }
    }
    // Project onto adjacent segment for exact perpendicular distance & interpolated Y
    const i0 = Math.max(0, bestIdx - 1)
    const i1 = Math.min(sArr.length - 1, bestIdx + 1)
    const ax = sArr[i0].x
    const az = sArr[i0].z
    const bx = sArr[i1].x
    const bz = sArr[i1].z
    const vx = bx - ax
    const vz = bz - az
    const l2 = vx * vx + vz * vz
    if (l2 < 1e-8) {
      const s = sArr[bestIdx]
      out.dist = Math.sqrt(bestD2)
      out.cx = ax
      out.cz = az
      out.sample.x = s.x
      out.sample.z = s.z
      out.sample.y = s.y
      out.sample.stationM = s.stationM
      out.sample.dirX = s.dirX
      out.sample.dirZ = s.dirZ
      out.sample.onDeck = s.onDeck
      return true
    }
    const t = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1)
    const cx = ax + vx * t
    const cz = az + vz * t
    out.dist = Math.hypot(x - cx, z - cz)
    out.cx = cx
    out.cz = cz
    out.sample.x = cx
    out.sample.z = cz
    out.sample.y = lerp(sArr[i0].y, sArr[i1].y, t)
    out.sample.stationM = lerp(sArr[i0].stationM, sArr[i1].stationM, t)
    out.sample.dirX = sArr[bestIdx].dirX
    out.sample.dirZ = sArr[bestIdx].dirZ
    out.sample.onDeck = sArr[i0].onDeck || sArr[i1].onDeck
    return true
  }

  const nearestRoadSample = (x: number, z: number, rd: RoadCorridor) => {
    if (!nearestRoadSampleInto(x, z, rd, _roadSampleScratch)) return null
    return {
      dist: _roadSampleScratch.dist,
      cx: _roadSampleScratch.cx,
      cz: _roadSampleScratch.cz,
      sample: { ..._roadSampleScratch.sample },
    }
  }

  for (let j = 0; j < HEIGHT_LUT_N; j++) {
    const z = -HALF_WORLD_D + j * stepZ
    for (let i = 0; i < HEIGHT_LUT_N; i++) {
      const x = -HALF_WORLD_W + i * stepX
      let h = computePreRoadHeight(x, z)

      const resD = resSdf[j * maskN + i]
      const tailD = tailSdf[j * maskN + i]
      // Protect open water channels (`resD/tailD >= 1.0m`) so shoreline road shoulders never raise mud shoals in coves,
      // while keeping dry shoreline roadbeds & bridge abutments (`resD/tailD <= -0.8m`) 100% flat
      const roadWaterMask = quinticFalloff(Math.max(0, Math.max(resD, tailD) + 0.8), 1.8)

      let minFlatRoadDist = Infinity
      if (roadWaterMask > 0.001) {
        let sumW = 0
        let sumWY = 0
        let maxW = 0
        let flatSumW = 0
        let flatSumY = 0
        for (const rd of roadList) {
          const hit = nearestRoadSample(x, z, rd)
          if (!hit) continue
          // Only skip `onDeck` over actual river/reservoir water or spillway crest bridge;
          // grade dry riverbank abutment earth (`tailD <= -1.0 && resD <= -1.0`) seamlessly up to bridge portal!
          let deckAbutmentWeight = 1.0
          if (hit.sample.onDeck) {
            if (rd.id === 'dam_crest_road' || tailD > -1.0 || resD > -1.0) continue
            deckAbutmentWeight = quinticSmooth01((-1.0 - Math.max(resD, tailD)) / 3.0)
            if (deckAbutmentWeight <= 0.001) continue
          }
          // Ensure `dam_crest_road` NW hillside switchback (`way 938726544`) never grades a road shelf into the plunge pool (`tailD > -10.0`)
          if (rd.id === 'dam_crest_road') {
            if (tailD > -10.0) continue
            deckAbutmentWeight *= quinticFalloff(Math.max(0, tailD + 16.0), 6.0)
            if (deckAbutmentWeight <= 0.001) continue
          }

          const cfHitRd = closestPointOnPolyline(x, z, cfrdRockfillSpine, cfrdRockfillCum)
          const onSeRockfillDownstream = cfHitRd.station >= 76.0 && -cfHitRd.signedLeft > 0.0
          const on3dDam = rd.id === 'dam_crest_road' && computeDam3dCrestCapWeight(hit.cx, hit.cz) >= 0.45
          const effFlatHalfW = on3dDam ? (onSeRockfillDownstream ? 5.6 : 9.2) : rd.flatHalfW
          const effShoulderM = on3dDam ? (onSeRockfillDownstream ? 2.4 : 8.5) : rd.shoulderBlendM
          const targetRoadY = on3dDam
            ? DAM_CREST_Y - 0.24
            : hit.sample.onDeck
              ? hit.sample.y
              : Math.max(hit.sample.y, minTerrestrialRoadY(hit.cx, hit.cz))

          const maxR = effFlatHalfW + effShoulderM
          if (hit.dist >= maxR) continue
          if (hit.dist <= effFlatHalfW) {
            minFlatRoadDist = Math.min(minFlatRoadDist, hit.dist)
            if (deckAbutmentWeight > 0.99) {
              const fw = 1.0 / (0.25 + hit.dist * hit.dist)
              flatSumW += fw
              flatSumY += fw * targetRoadY
            }
          }
          const w =
            hit.dist <= effFlatHalfW
              ? 1.0
              : quinticFalloff(hit.dist - effFlatHalfW, effShoulderM)
          const wg = w * roadWaterMask * deckAbutmentWeight
          if (wg > 0.001) {
            const boost = wg * wg * wg
            sumW += boost
            sumWY += boost * targetRoadY
            if (wg > maxW) maxW = wg
          }
        }
        if (flatSumW > 0 && roadWaterMask > 0.99) {
          h = flatSumY / flatSumW
        } else if (maxW > 0.001 && sumW > 0) {
          const blendedRoadY = sumWY / sumW
          h = lerp(h, blendedRoadY, maxW)
        }
      }

      // Guard 3D CFRD stone-riprap slope & bottom berm against nearby road-shoulder lift
      if (minFlatRoadDist > 8.2) {
        const cfHit = closestPointOnPolyline(x, z, cfrdRockfillSpine, cfrdRockfillCum)
        const cfDown = -cfHit.signedLeft
        if (
          cfHit.station >= 76.0 &&
          cfHit.station <= cfrdRockfillLen - 22.0 &&
          cfDown >= 6.4 &&
          cfDown <= 54.0
        ) {
          const maxRiprapSubgrade = Math.max(
            68.35,
            DAM_CREST_Y - 0.42 - (cfDown - 6.2) / 1.45,
          )
          if (h > maxRiprapSubgrade) {
            const wGuard =
              quinticSmooth01((cfDown - 6.4) / 2.0) *
              quinticFalloff(Math.max(0, cfDown - 48.0), 6.0)
            h = lerp(h, maxRiprapSubgrade, wGuard)
          }
        }
      }

      // Cap dam crest approach shoulders (`s in [58 .. totalLengthM - 82]`) so adjacent hillocks never poke above 96.5m,
      // and support non-deck dam crest carriageway (`s in [58 .. totalLengthM - 84]`) cleanly at `>= 96.20m` (zero holes)
      const dcHit = nearestRoadSample(x, z, damCrestRoad)
      if (
        dcHit &&
        dcHit.sample.stationM >= 58.0 &&
        dcHit.sample.stationM <= damCrestRoad.totalLengthM - 82.0 &&
        dcHit.dist <= 13.5
      ) {
        if (h > DAM_CREST_Y - 0.16) {
          const wDcCap =
            quinticFalloff(Math.max(0, dcHit.dist - 9.0), 4.5) *
            quinticSmooth01((dcHit.sample.stationM - 58.0) / 8.0) *
            quinticSmooth01((damCrestRoad.totalLengthM - 82.0 - dcHit.sample.stationM) / 10.0)
          h = lerp(h, DAM_CREST_Y - 0.16, wDcCap)
        }
        const cfHitDc = closestPointOnPolyline(x, z, cfrdRockfillSpine, cfrdRockfillCum)
        const onSeSlopeDc = cfHitDc.station >= 76.0 && -cfHitDc.signedLeft > 5.8
        if (
          !onSeSlopeDc &&
          !dcHit.sample.onDeck &&
          dcHit.sample.stationM >= 58.0 &&
          dcHit.sample.stationM <= damCrestRoad.totalLengthM - 84.0 &&
          Math.abs(dcHit.sample.y - DAM_CREST_Y) < 1.15 &&
          dcHit.dist <= 11.5 &&
          h < DAM_CREST_Y - 0.24
        ) {
          const wDcSupport =
            quinticFalloff(Math.max(0, dcHit.dist - 7.8), 3.7) *
            quinticSmooth01((dcHit.sample.stationM - 58.0) / 5.0) *
            quinticSmooth01((damCrestRoad.totalLengthM - 84.0 - dcHit.sample.stationM) / 6.0)
          h = lerp(h, DAM_CREST_Y - 0.24, wDcSupport)
        }
      }

      // Final 3D Dam Crest Cap so zero terrain cells ever poke above `DAM_CREST_Y - 0.24m` (`96.26m`)
      const wCap = computeDam3dCrestCapWeight(x, z)
      if (wCap > 0.001 && h > DAM_CREST_Y - 0.24) {
        h = lerp(h, DAM_CREST_Y - 0.24, wCap)
      }

      heightLut[j * HEIGHT_LUT_N + i] = h
    }
  }

  // --- 8. Fast Runtime Samplers (`O(1)` Heightfield LUT, Skirt, Normals, Hydrology, Biome) ---
  const sampleCoreLut = (x: number, z: number): number =>
    sampleGrid2D(heightLut, HEIGHT_LUT_N, HEIGHT_LUT_N, x, z)

  const getSkirtTerrainHeight = (x: number, z: number): number => {
    const [rx, rz] = unprojectDioramaToRealMeters(x, z)
    const uSkirt = (rx + skirtW * 0.5) / skirtW
    const vSouthSkirt = (skirtD * 0.5 - rz) / skirtD
    const elev = sampleGridBicubicSouthFirst(demSkirt, demSkirtN, demSkirtN, uSkirt, vSouthSkirt)
    let y = demMetersToStylizedY(elev)
    // Carve northern distant reservoir channel & SW distant Sông Gâm gorge cleanly on skirt
    if (z < -HALF_WORLD_D && x > -260 && x < 760 && y < RESERVOIR_WATER_Y + 4.0) {
      y = Math.min(y, RESERVOIR_WATER_Y - 6.0)
    } else if (x < -HALF_WORLD_W && z > 220 && y < TAILRACE_WATER_Y + 6.0) {
      y = Math.min(y, TAILRACE_WATER_Y - 4.0)
    }
    return y
  }

  const getTerrainHeight = (x: number, z: number): number => {
    const overX = Math.max(0, Math.abs(x) - HALF_WORLD_W)
    const overZ = Math.max(0, Math.abs(z) - HALF_WORLD_D)
    const over = Math.hypot(overX, overZ)
    if (over <= 0) {
      return sampleCoreLut(x, z)
    }
    const skirtY = getSkirtTerrainHeight(x, z)
    if (over >= 90.0) {
      return skirtY
    }
    const edgeCoreY = sampleCoreLut(
      clamp(x, -HALF_WORLD_W, HALF_WORLD_W),
      clamp(z, -HALF_WORLD_D, HALF_WORLD_D),
    )
    return lerp(edgeCoreY, skirtY, quinticSmooth01(over / 90.0))
  }

  const getTerrainNormal = (
    x: number,
    z: number,
    out?: Vec3XYZ | { x: number; y: number; z: number },
  ): Vec3XYZ => {
    const eps = 2.0
    const dhdx = (getTerrainHeight(x + eps, z) - getTerrainHeight(x - eps, z)) / (2.0 * eps)
    const dhdz = (getTerrainHeight(x, z + eps) - getTerrainHeight(x, z - eps)) / (2.0 * eps)
    const invLen = 1.0 / Math.sqrt(dhdx * dhdx + 1.0 + dhdz * dhdz)
    const nx = -dhdx * invLen
    const ny = invLen
    const nz = -dhdz * invLen
    if (out) {
      if (Array.isArray(out)) {
        out[0] = nx
        out[1] = ny
        out[2] = nz
      } else {
        out.x = nx
        out.y = ny
        out.z = nz
      }
    }
    return [nx, ny, nz]
  }

  const getTerrainSlope = (x: number, z: number): number => {
    const eps = 2.0
    const dhdx = (getTerrainHeight(x + eps, z) - getTerrainHeight(x - eps, z)) / (2.0 * eps)
    const dhdz = (getTerrainHeight(x, z + eps) - getTerrainHeight(x, z - eps)) / (2.0 * eps)
    return Math.hypot(dhdx, dhdz)
  }

  const isReservoirWater = (x: number, z: number): boolean => {
    const barrierHit = closestPointOnPolylineInto(
      x,
      z,
      damWaterproofBarrier,
      damWaterproofBarrierCum,
      _barrierHitScratch,
    )
    // Strict clip along true NW-SE waterproof face: NEVER overhang downstream!
    if (barrierHit.signedLeft < 0.0) return false
    return getTerrainHeight(x, z) < RESERVOIR_WATER_Y - 0.12
  }

  const isTailraceWater = (x: number, z: number): boolean => {
    const barrierHit = closestPointOnPolylineInto(
      x,
      z,
      damWaterproofBarrier,
      damWaterproofBarrierCum,
      _barrierHitScratch,
    )
    if (barrierHit.signedLeft >= -2.0) return false
    const tailD = sampleGrid2D(tailSdf, maskN, maskN, x, z)
    return tailD > -3.5 && getTerrainHeight(x, z) < TAILRACE_WATER_Y - 0.12
  }

  const getWaterKind = (x: number, z: number): WaterBodyKind => {
    const barrierHit = closestPointOnPolylineInto(
      x,
      z,
      damWaterproofBarrier,
      damWaterproofBarrierCum,
      _barrierHitScratch,
    )
    if (barrierHit.signedLeft >= 0.0) {
      return getTerrainHeight(x, z) < RESERVOIR_WATER_Y - 0.12 ? 'reservoir' : null
    }
    if (barrierHit.signedLeft >= -2.0) return null
    const tailD = sampleGrid2D(tailSdf, maskN, maskN, x, z)
    if (!(tailD > -3.5 && getTerrainHeight(x, z) < TAILRACE_WATER_Y - 0.12)) return null
    const [rx, rz] = unprojectDioramaToRealMeters(x, z)
    if (rz < 285.0 && rx < -150.0) return 'plunge_pool'
    if (rz < 295.0 && rx >= -150.0) return 'tailrace'
    return 'gam_river'
  }

  const getWaterSurfaceY = (x: number, z: number): number | null => {
    const barrierHit = closestPointOnPolylineInto(
      x,
      z,
      damWaterproofBarrier,
      damWaterproofBarrierCum,
      _barrierHitScratch,
    )
    if (barrierHit.signedLeft >= 0.0) {
      return getTerrainHeight(x, z) < RESERVOIR_WATER_Y - 0.12 ? RESERVOIR_WATER_Y : null
    }
    if (barrierHit.signedLeft >= -2.0) return null
    const tailD = sampleGrid2D(tailSdf, maskN, maskN, x, z)
    return tailD > -3.5 && getTerrainHeight(x, z) < TAILRACE_WATER_Y - 0.12
      ? TAILRACE_WATER_Y
      : null
  }

  const getWaterDepth = (x: number, z: number): number => {
    const wy = getWaterSurfaceY(x, z)
    if (wy === null) return 0
    return Math.max(0, wy - getTerrainHeight(x, z))
  }

  const riverCenterReal: Vec2XZ[] = [
    [-55.0, -45.0],
    [-85.0, 145.0],
    [-225.0, 335.0],
    [-485.0, 405.0],
    [-725.0, 495.0],
    [-992.0, 621.0],
    [-1280.0, 810.0],
  ]
  const riverCenterWorld = riverCenterReal.map(([rx, rz]) => projectRealMetersToDiorama(rx, rz))
  const riverCenterCum = polylineCumLengths(riverCenterWorld)

  const getRiverFlowVector = (x: number, z: number): Vec2XZ => {
    const kind = getWaterKind(x, z)
    if (kind === 'reservoir') return [-0.12, 0.16]
    if (kind === 'plunge_pool') return flowDir
    const hit = closestPointOnPolylineInto(x, z, riverCenterWorld, riverCenterCum, _flowHitScratch)
    return [hit.tx, hit.tz]
  }

  const queryRoadNearest = (x: number, z: number): RoadQueryHit => {
    let bestDist = Infinity
    let bestCorridorId: RoadCorridor['id'] | null = null
    let bestStationM = 0
    let bestRoadY = getTerrainHeight(x, z)
    let bestCx = x
    let bestCz = z
    let bestDirX = 1
    let bestDirZ = 0
    let bestOnDeck = false
    for (let i = 0; i < roadList.length; i++) {
      const rd = roadList[i]
      if (nearestRoadSampleInto(x, z, rd, _roadSampleScratch) && _roadSampleScratch.dist < bestDist) {
        bestDist = _roadSampleScratch.dist
        bestCorridorId = rd.id
        bestStationM = _roadSampleScratch.sample.stationM
        bestRoadY = _roadSampleScratch.sample.y + ROAD_SURFACE_OFFSET
        bestCx = _roadSampleScratch.cx
        bestCz = _roadSampleScratch.cz
        bestDirX = _roadSampleScratch.sample.dirX
        bestDirZ = _roadSampleScratch.sample.dirZ
        bestOnDeck = _roadSampleScratch.sample.onDeck
      }
    }
    return {
      corridorId: bestCorridorId,
      distanceM: bestDist,
      stationM: bestStationM,
      roadY: bestRoadY,
      closestXZ: [bestCx, bestCz],
      tangentXZ: [bestDirX, bestDirZ],
      onDeck: bestOnDeck,
    }
  }

  const getWalkableHeight = (x: number, z: number): number => {
    const terrH = getTerrainHeight(x, z)
    for (let i = 0; i < roadList.length; i++) {
      const rd = roadList[i]
      if (!nearestRoadSampleInto(x, z, rd, _roadSampleScratch)) continue
      if (_roadSampleScratch.dist > rd.flatHalfW + 0.5) continue
      if (_roadSampleScratch.sample.onDeck) {
        return _roadSampleScratch.sample.y
      }
      if (rd.id === 'dam_crest_road') {
        const wDam = computeDam3dCrestCapWeight(_roadSampleScratch.cx, _roadSampleScratch.cz)
        if (wDam > 0.05) {
          return lerp(terrH, DAM_CREST_Y, quinticSmooth01((wDam - 0.05) / 0.45))
        }
      }
    }
    return terrH
  }

  // --- 9. Multi-Source Biome Sampler (Sentinel-2 NDVI + ESA WorldCover 10m + Slope/Shoreline) ---
  const biomeSampler: BiomeSampler = {
    sampleNdvi(x: number, z: number): number {
      const [rx, rz] = unprojectDioramaToRealMeters(x, z)
      const u = (rx + realW * 0.5) / realW
      const vSouth = (realD * 0.5 - rz) / realD
      return sampleGridBilinearSouthFirst(ndviGrid, s2H, s2W, u, vSouth)
    },
    sampleWorldCoverClass(x: number, z: number): number {
      const [rx, rz] = unprojectDioramaToRealMeters(x, z)
      const col = clamp(Math.round(((rx + realW * 0.5) / realW) * (s2W - 1)), 0, s2W - 1)
      const row = clamp(Math.round(((realD * 0.5 - rz) / realD) * (s2H - 1)), 0, s2H - 1)
      return coverGrid[row][col]
    },
    sampleBiome(x: number, z: number): BiomeSample {
      const ndvi = this.sampleNdvi(x, z)
      const wc = this.sampleWorldCoverClass(x, z)
      const slope = getTerrainSlope(x, z)
      const h = getTerrainHeight(x, z)
      const waterY = getWaterSurfaceY(x, z)

      if (waterY !== null) {
        return { forest: 0, meadow: 0, rock: 0.1, built: 0, water: 1.0, ndvi }
      }

      // Drawdown limestone/ochre band within 2.8m above reservoir surface or steep cliffs (slope > 0.78)
      const resDrawdown =
        sampleGrid2D(resSdf, maskN, maskN, x, z) > -26.0 &&
        h >= RESERVOIR_WATER_Y &&
        h <= RESERVOIR_WATER_Y + 2.8
          ? quinticFalloff(h - RESERVOIR_WATER_Y, 2.8) * 0.72
          : 0.0

      let rock = clamp(quinticSmooth01((slope - 0.62) / 0.45) + resDrawdown + (wc === 60 ? 0.65 : 0), 0, 1)
      const rdHit = queryRoadNearest(x, z)
      const nearRoad = rdHit.distanceM < 7.5 ? 0.85 : 0.0
      let built = clamp(Math.max(nearRoad, wc === 50 ? 0.75 : 0), 0, 1)
      let forest = clamp(
        (wc === 10 ? 0.72 : 0.15) + 0.42 * clamp((ndvi - 0.35) / 0.42, 0, 1) - 0.55 * rock - 0.7 * built,
        0,
        1,
      )
      let meadow = clamp(1.0 - forest - rock - built, 0.05, 1.0)
      const sum = forest + meadow + rock + built || 1
      forest /= sum
      meadow /= sum
      rock /= sum
      built /= sum
      return { forest, meadow, rock, built, water: 0, ndvi }
    },
  }

  // --- 10. Exact Landmark Anchors (All 21 Playable Landmarks Seated Cleanly on Terrain/Water) ---
  const anchorFromReal = (
    id: LandmarkId,
    realWorldName: string,
    category: LandmarkAnchor['category'],
    rx: number,
    rz: number,
    yawRad: number,
    footprintM: [number, number],
    notes: string,
    fixedY?: number,
  ): LandmarkAnchor => {
    const [x, z] = projectRealMetersToDiorama(rx, rz)
    const y = fixedY ?? getWalkableHeight(x, z)
    const rd = queryRoadNearest(x, z)
    return {
      id,
      realWorldName,
      category,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      y: Math.round(y * 100) / 100,
      yawRad: Math.round(yawRad * 1000) / 1000,
      footprintM,
      realXZ: [Math.round(rx * 10) / 10, Math.round(rz * 10) / 10],
      accessXZ: [Math.round(rd.closestXZ[0] * 10) / 10, Math.round(rd.closestXZ[1] * 10) / 10],
      notes,
    }
  }

  const landmarks: Record<LandmarkId, LandmarkAnchor> = {
    cfrd_dam: anchorFromReal(
      'cfrd_dam',
      'Đập Thủy điện Tuyên Quang (CFRD Embankment)',
      'hydro_engineering',
      295.0,
      118.0,
      -0.96,
      [480, 150],
      'Monumental NW-SE concrete-faced rockfill dam crest & 1:1.58 riprap slope',
      DAM_CREST_Y,
    ),
    spillway_chute: anchorFromReal(
      'spillway_chute',
      'Tràn Xả Lũ Thủy Điện Tuyên Quang (Radial-Gate Ski-Jump Spillway)',
      'hydro_engineering',
      -118.5,
      -198.0,
      -0.7,
      [68, 135],
      '4-bay red Tainter radial gates + deep sluices discharging SW into rectangular plunge pool',
      SPILLWAY_WEIR_Y,
    ),
    dividing_mole: anchorFromReal(
      'dividing_mole',
      'Đê Phân Lưu Bê Tông (Concrete-Armored Dividing Mole)',
      'hydro_engineering',
      -165.0,
      125.0,
      -0.42,
      [32, 245],
      'Trapezoidal concrete-armored training wall with sage-grass crown separating plunge pool & tailrace',
      TAILRACE_WATER_Y + 5.5,
    ),
    powerhouse: anchorFromReal(
      'powerhouse',
      'Nhà Máy Thủy Điện Tuyên Quang (342 MW Turbine Hall)',
      'hydro_engineering',
      -32.6,
      -80.1,
      -0.3,
      [96, 44],
      'Terracotta-roofed 3-unit Francis turbine hall & draft-tube piers at downstream dam toe',
      48.0,
    ),
    substation_220kv: anchorFromReal(
      'substation_220kv',
      'Trạm Biến Áp 220kV TĐ Tuyên Quang',
      'infrastructure',
      -211.0,
      566.0,
      0.24,
      [110, 52],
      'Graded southern hillside switchyard terrace with steel HV gantries & ochre perimeter wall',
    ),
    gam_river_bridge: anchorFromReal(
      'gam_river_bridge',
      'Cầu Sông Gâm (QL279 Bridge)',
      'infrastructure',
      -992.3,
      620.9,
      -0.39,
      [14, 112],
      'Multi-span concrete girder highway bridge carrying QL279 across downstream Sông Gâm',
      50.2,
    ),
    la_ca_quan_cafe: anchorFromReal(
      'la_ca_quan_cafe',
      'La Cà Quán (Riverside Garden Café)',
      'social_hub',
      -792.0,
      575.0,
      -0.52,
      [34, 24],
      'Warm lantern-lit timber/thatch riverside café overlooking Sông Gâm upstream of the bridge',
    ),
    na_hang_camping: anchorFromReal(
      'na_hang_camping',
      'Na Hang Camping (SE Bridgehead Meadow Camp)',
      'social_hub',
      -918.0,
      732.0,
      -0.62,
      [44, 32],
      'Grassy riverside glamping & gathering lawn adjacent to the SE Sông Gâm bridgehead',
    ),
    hao_nam_pier: anchorFromReal(
      'hao_nam_pier',
      'Bến Thuyền Du Lịch Hào Nam (NW Reservoir Cove Pier)',
      'waterfront',
      -316.0,
      -410.0,
      0.72,
      [38, 28],
      'Sheltered NW reservoir cove boat landing for DU LỊCH NA HANG tour boats',
      RESERVOIR_WATER_Y,
    ),
    lang_chai_floating_village: anchorFromReal(
      'lang_chai_floating_village',
      'Ẩm Thực Làng Chài Tuấn Hoài (Floating Raft Village)',
      'waterfront',
      48.0,
      -704.0,
      0.18,
      [58, 46],
      'Floating timber/blue-pontoon restaurant & fisherfolk raft houses in northern reservoir cove',
      RESERVOIR_WATER_Y,
    ),
    be_ca_fish_cages: anchorFromReal(
      'be_ca_fish_cages',
      'Bè Cá Hồ Thủy Điện Na Hang (Floating Aquaculture Cages)',
      'waterfront',
      52.0,
      -808.0,
      0.12,
      [64, 52],
      'Grid of bamboo/timber walkways & blue-drum fish cages anchored in emerald northern cove',
      RESERVOIR_WATER_Y,
    ),
    tay_homestead_west_1: anchorFromReal(
      'tay_homestead_west_1',
      'Bản Tày Ven Đồi Tây 1 (Lower Trần Nhật Duật Stilt Compound)',
      'vernacular_homestead',
      -930.0,
      345.0,
      0.52,
      [26, 22],
      'Timber Tày Nhà sàn compound with bamboo/banana grove overlooking lower Sông Gâm',
    ),
    tay_homestead_west_2: anchorFromReal(
      'tay_homestead_west_2',
      'Bản Tày Ven Đồi Tây 2 (Mid-South Trần Nhật Duật Stilt Compound)',
      'vernacular_homestead',
      -895.0,
      275.0,
      0.46,
      [26, 22],
      'Shared contour foothill homestead along Đường Trần Nhật Duật',
    ),
    tay_homestead_west_3: anchorFromReal(
      'tay_homestead_west_3',
      'Bản Tày Ven Đồi Tây 3 (Mid-North Foothill Stilt Compound)',
      'vernacular_homestead',
      -745.0,
      18.0,
      0.35,
      [28, 22],
      'Hillside Tày stilt home & drying courtyard nestled into mid-west broadleaf slope',
    ),
    tay_homestead_west_4: anchorFromReal(
      'tay_homestead_west_4',
      'Bản Tày Ven Đồi Tây 4 (Hào Nam Ridge Saddle Homestead)',
      'vernacular_homestead',
      -585.0,
      -355.0,
      0.25,
      [26, 20],
      'Upper NW foothill Tày stilt house overlooking Hào Nam reservoir cove',
    ),
    tay_homestead_south_1: anchorFromReal(
      'tay_homestead_south_1',
      'Nếp Nhà Chân Đồi Nam 1 (South QL279 Valley Homestead)',
      'vernacular_homestead',
      -515.0,
      622.0,
      -0.22,
      [26, 22],
      'Southern valley Tày homestead & orchard along QL279 between 220kV and La Cà Quán',
    ),
    tay_homestead_south_2: anchorFromReal(
      'tay_homestead_south_2',
      'Nếp Nhà Chân Đồi Nam 2 (West South-Bank Homestead)',
      'vernacular_homestead',
      -565.0,
      635.0,
      -0.25,
      [24, 20],
      'Neighboring vernacular house sharing the wide southern QL279 foothill bench',
    ),
    tay_homestead_south_3: anchorFromReal(
      'tay_homestead_south_3',
      'Nếp Nhà Chân Đồi Nam 3 (SW Bridgehead Town Cluster)',
      'vernacular_homestead',
      -965.0,
      785.0,
      -0.68,
      [28, 22],
      'Riverside town shop-house & stilt compound just south of Na hang Camping along DL 279',
    ),
    se_dam_viewpoint: anchorFromReal(
      'se_dam_viewpoint',
      'Điểm Ngắm Cảnh Đập Thủy Điện (SE QL279 Overlook)',
      'social_hub',
      575.0,
      304.0,
      -0.55,
      [32, 24],
      'Panoramic SE abutment pavilion & stone balustrade overlooking CFRD dam and forested island',
    ),
    forested_eastern_island: anchorFromReal(
      'forested_eastern_island',
      'Đảo Rừng Hồ Thủy Điện (Eastern Forested Reservoir Island)',
      'natural_feature',
      925.0,
      -20.0,
      0.0,
      [175, 310],
      'Lush broadleaf-forested reservoir island/peninsula with buff-limestone drawdown shoreline',
    ),
    diem_cau_ca_fishing_spot: anchorFromReal(
      'diem_cau_ca_fishing_spot',
      'Điểm Câu Cá Tự Nhiên (SE Cove Fishing Spot)',
      'waterfront',
      715.0,
      615.0,
      -0.35,
      [26, 20],
      'Quiet reed-lined southern cove angling spot off SE QL279',
    ),
  }

  return {
    WORLD_WIDTH_M,
    WORLD_DEPTH_M,
    HALF_WORLD_W,
    HALF_WORLD_D,
    SKIRT_HALF_EXTENT_M,
    RESERVOIR_WATER_Y,
    DAM_CREST_Y,
    SPILLWAY_WEIR_Y,
    TAILRACE_WATER_Y,
    ROAD_SURFACE_OFFSET,
    heightLut,
    heightLutN: HEIGHT_LUT_N,
    getTerrainHeight,
    getTerrainNormal,
    getTerrainSlope,
    getSkirtTerrainHeight,
    isReservoirWater,
    isTailraceWater,
    getWaterKind,
    getWaterSurfaceY,
    getWaterDepth,
    getRiverFlowVector,
    getWalkableHeight,
    queryRoadNearest,
    projectWgs84ToWorld,
    unprojectWorldToWgs84,
    projectRealMetersToDiorama,
    unprojectDioramaToRealMeters,
    damWaterproofPolyline,
    damCrestPolyline,
    dividingMolePolygon,
    spillwayProfile,
    landmarks,
    roads,
    terraces,
    biomeSampler,
  }
}

export function getNaHangWorldModel(): NaHangWorldModel {
  if (!cachedModel) {
    cachedModel = createNaHangWorldModel()
  }
  return cachedModel
}

export const LANDMARK_ANCHORS: Record<LandmarkId, LandmarkAnchor> = getNaHangWorldModel().landmarks
export const ROAD_CORRIDORS: Record<RoadCorridorId, RoadCorridor> = getNaHangWorldModel().roads
export const BIOME_SAMPLER: BiomeSampler = getNaHangWorldModel().biomeSampler
