/**
 * Na Hang 3D Living Diorama — Zero-GC 2.5D Surface-Height & 16m Spatial-Hash Capsule Collision Engine
 *
 * Provides:
 *  1. Exact visual walkable surface height (`sampleTrueWalkableSurfaceY`) fusing carved terrain
 *     (`sampleRenderedTerrainHeight`), `NaHangWorldModel` road `deckSpans` / dam crest caps, and
 *     3D structural `walkableDecks` (cambered bridges, courtyard plinths, piers, arched footbridges)
 *     with `refY` vertical layer disambiguation (walking ON vs UNDER elevated spans).
 *  2. Flat `16m` Int32Array spatial-hash grid indexing static OBBs & circles (with automatic
 *     fallback collider synthesis from `placedStructures`) plus zero-GC per-frame dynamic circles
 *     for villagers, craft artisans, buffaloes, dogs, and road scooters.
 *  3. Anti-tunneling sub-stepped (`<= 0.35m`) & 3-iteration circle-vs-OBB / circle-vs-circle
 *     capsule sliding solver (`resolveCapsuleMoveZeroGC`), enforcing shoreline/water blocking
 *     (except on valid elevated decks), world bounds, spillway chute exclusion, and `0.72m`
 *     cliff/bridge-drop protection while reporting tactile `hitObstacleId` & `hitTag`.
 */
import type { NaHangWorldModel } from './core/worldTypes'

export const SPATIAL_HASH_CELL_SIZE_M = 16.0
export const MAX_CAPSULE_SUBSTEP_M = 0.28
export const DEFAULT_MAX_STEP_HEIGHT_DELTA_M = 0.72
export const DEFAULT_CHARACTER_HEIGHT_M = 1.72
export const DEFAULT_WORLD_BORDER_MARGIN_M = 10.0

/** Minimum clear vertical headroom (m) required to walk underneath an overhead bridge/deck */
const UNDERPASS_MIN_HEADROOM_M = 2.1
/** Maximum vertical snap window (m) from `refY` up onto an elevated overhead deck span */
const OVERHEAD_DECK_SNAP_TOLERANCE_M = 2.4
/** Vertical sole clearance (m) above ground `Y` so under-deck piers/footings never snag shoes */
const FOOT_SOLE_VERTICAL_CLEARANCE_M = 0.12
/** Tiny outward skin epsilon (m) after pushout so resolved points strictly clear collider faces */
const PUSHOUT_SKIN_EPS_M = 1e-5
/** Penetration tolerance (m) for point walkability & post-iteration squeeze verification */
const PENETRATION_TOLERANCE_M = 1e-4
/** Minimum horizontal travel (m) above skin-epsilon settling to count as forward/sliding progress */
const MIN_MEANINGFUL_MOVE_M = 1e-3
/** Maximum natural terrain slope (`|grad h|`) walkable off-road/off-deck */
const MAX_WALKABLE_TERRAIN_SLOPE = 1.22

const COLLIDER_KIND_CIRCLE = 0
const COLLIDER_KIND_OBB = 1

const SHORELINE_DEFLECTION_HALF_ANGLES_RAD = [0.38, 0.76, 1.12, 1.38] as const

export interface WorldStaticColliderInput {
  readonly id: string
  readonly parentStructureId?: string
  readonly kind: 'obb' | 'circle'
  readonly x: number
  readonly z: number
  readonly yawRad: number
  readonly halfExtentsXZ?: readonly [number, number]
  readonly radiusM?: number
  readonly bottomY?: number
  readonly topY?: number
  readonly tag?: string
}

export interface WalkableDeckInput {
  readonly id: string
  readonly kind?: string
  readonly x?: number
  readonly z?: number
  readonly yawRad?: number
  readonly halfWidthX?: number
  readonly halfDepthZ?: number
  sampleSurfaceY(worldX: number, worldZ: number): number | null
}

export interface PlacedStructureFallbackInput {
  readonly id: string
  readonly category?: string
  readonly seatingMode?: string
  readonly worldX: number
  readonly worldY: number
  readonly worldZ: number
  readonly yawRad: number
  readonly footprintM: readonly [number, number]
}

export interface CapsuleMoveResult {
  x: number
  y: number
  z: number
  blocked: boolean
  hitObstacleId: string | null
  hitTag: string | null
}

export interface WorldCollisionAndSurfaceOptions {
  readonly world: NaHangWorldModel
  readonly sampleRenderedTerrainHeight?: (x: number, z: number) => number
  readonly staticColliders?: ReadonlyArray<WorldStaticColliderInput>
  readonly walkableDecks?: ReadonlyArray<WalkableDeckInput>
  readonly placedStructures?: ReadonlyArray<PlacedStructureFallbackInput>
  readonly maxStepHeightDeltaM?: number
  readonly characterHeightM?: number
  readonly worldBorderMarginM?: number
}

export interface WorldCollisionAndSurfaceSystem {
  readonly cellSizeM: number
  getStaticColliderCount(): number
  getDynamicColliderCount(): number

  registerStaticCircle(
    x: number,
    z: number,
    radiusM: number,
    bottomY?: number,
    topY?: number,
    id?: string,
    tag?: string,
  ): void

  registerStaticCollider(spec: WorldStaticColliderInput): void

  beginDynamicFrame(): void

  pushDynamicCircle(
    x: number,
    z: number,
    radiusM: number,
    id?: string,
    tag?: string,
    bottomY?: number,
    topY?: number,
  ): void

  sampleTrueWalkableSurfaceY(x: number, z: number, refY?: number): number
  sampleGroundY(x: number, z: number, refY?: number): number

  /** True if any static or dynamic solid collider overlaps `(x, z)` at `radiusM` */
  hasColliderOverlap(
    x: number,
    z: number,
    radiusM?: number,
    refY?: number,
    ignoreObstacleId?: string | null,
  ): boolean

  isCapsulePointWalkable(x: number, z: number, radiusM?: number, refY?: number): boolean
  isPointWalkable(x: number, z: number, radiusM?: number, refY?: number): boolean

  isCapsuleSegmentWalkable(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    radiusM?: number,
    refStartY?: number,
  ): boolean
  isSegmentWalkable(ax: number, az: number, bx: number, bz: number, radiusM?: number): boolean

  resolveCapsuleMoveZeroGC(
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetZ: number,
    capsuleRadiusM: number,
    outResult: CapsuleMoveResult,
    ignoreObstacleId?: string | null,
  ): boolean

  resolveCapsuleMove(
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetZ: number,
    radiusM: number,
    out: CapsuleMoveResult,
  ): boolean
}

function growFloat64(src: Float64Array, nextCap: number): Float64Array {
  const dst = new Float64Array(nextCap)
  dst.set(src)
  return dst
}

function growUint8(src: Uint8Array, nextCap: number): Uint8Array {
  const dst = new Uint8Array(nextCap)
  dst.set(src)
  return dst
}

function growUint32(src: Uint32Array, nextCap: number): Uint32Array {
  const dst = new Uint32Array(nextCap)
  dst.set(src)
  return dst
}

function growInt32(src: Int32Array, nextCap: number): Int32Array {
  const dst = new Int32Array(nextCap)
  dst.set(src)
  return dst
}

/**
 * Synthesizes conservative solid OBB/circle colliders from coarse `placedStructures`
 * when explicit sub-structure `staticColliders` are not supplied.
 */
function buildFallbackCollidersFromStructures(
  structures: ReadonlyArray<PlacedStructureFallbackInput>,
): WorldStaticColliderInput[] {
  const out: WorldStaticColliderInput[] = []
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i]
    const id = st.id
    if (
      id === 'cfrd_dam' ||
      id === 'cfrd_dam_nw_headworks' ||
      id === 'cfrd_dam_spillway' ||
      id === 'dividing_mole' ||
      id === 'hao_nam_pier' ||
      id === 'se_dam_viewpoint_pavilion' ||
      id === 'diem_cau_ca_fishing_spot' ||
      id === 'na_hang_camping' ||
      id === 'forested_eastern_island'
    ) {
      continue
    }

    if (id === 'gam_river_bridge') {
      // Keep the roadway deck open while blocking both longitudinal side parapets
      const halfSpanX = Math.max(12.0, st.footprintM[0] * 0.5)
      const lateralOffsetZ = 5.45
      const cos = Math.cos(st.yawRad)
      const sin = Math.sin(st.yawRad)
      for (let side = -1; side <= 1; side += 2) {
        const lz = side * lateralOffsetZ
        const wx = st.worldX + lz * sin
        const wz = st.worldZ + lz * cos
        out.push({
          id: `${id}_parapet_${side < 0 ? 'north' : 'south'}`,
          parentStructureId: id,
          kind: 'obb',
          x: wx,
          z: wz,
          yawRad: st.yawRad,
          halfExtentsXZ: [halfSpanX, 0.22],
          bottomY: st.worldY + 6.5,
          topY: st.worldY + 13.5,
          tag: 'railing_parapet',
        })
      }
      continue
    }

    if (id.startsWith('cay_neu_')) {
      out.push({
        id: `${id}_pedestal`,
        parentStructureId: id,
        kind: 'circle',
        x: st.worldX,
        z: st.worldZ,
        yawRad: 0,
        radiusM: 0.95,
        bottomY: st.worldY - 1.5,
        topY: st.worldY + 12.0,
        tag: 'craft_station',
      })
      continue
    }

    if (st.category === 'grid_pylon' || id.startsWith('hv_lattice_pylon_')) {
      out.push({
        id: `${id}_base`,
        parentStructureId: id,
        kind: 'obb',
        x: st.worldX,
        z: st.worldZ,
        yawRad: st.yawRad,
        halfExtentsXZ: [2.8, 2.8],
        bottomY: st.worldY - 4.0,
        topY: st.worldY + 28.0,
        tag: 'infrastructure',
      })
      continue
    }

    if (id === 'powerhouse_342mw' || id === 'powerhouse') {
      out.push({
        id: `${id}_hall`,
        parentStructureId: id,
        kind: 'obb',
        x: st.worldX,
        z: st.worldZ,
        yawRad: st.yawRad,
        halfExtentsXZ: [34.0, 13.5],
        bottomY: st.worldY - 6.0,
        topY: st.worldY + 24.0,
        tag: 'building_wall',
      })
      continue
    }

    const isHomesteadOrSocial =
      id.startsWith('tay_homestead_') ||
      st.category === 'vernacular_homestead' ||
      st.category === 'social_hub' ||
      st.category === 'micro_courtyard'
    const shrink = isHomesteadOrSocial ? 0.32 : 0.42
    const hx = Math.max(0.65, st.footprintM[0] * shrink)
    const hz = Math.max(0.65, st.footprintM[1] * shrink)
    out.push({
      id: `${id}_core`,
      parentStructureId: id,
      kind: 'obb',
      x: st.worldX,
      z: st.worldZ,
      yawRad: st.yawRad,
      halfExtentsXZ: [hx, hz],
      bottomY: st.worldY - 4.0,
      topY: st.worldY + 12.0,
      tag: st.category === 'moored_vessel' ? 'vessel' : 'building_wall',
    })
  }
  return out
}

export function createWorldCollisionAndSurface(
  options: WorldCollisionAndSurfaceOptions,
): WorldCollisionAndSurfaceSystem {
  const world = options.world
  const sampleRenderedTerrainHeight = options.sampleRenderedTerrainHeight
  const walkableDecks = options.walkableDecks ?? []
  const maxStepHeightDeltaM = options.maxStepHeightDeltaM ?? DEFAULT_MAX_STEP_HEIGHT_DELTA_M
  const characterHeightM = options.characterHeightM ?? DEFAULT_CHARACTER_HEIGHT_M
  const worldBorderMarginM = options.worldBorderMarginM ?? DEFAULT_WORLD_BORDER_MARGIN_M

  // --- 1. Flat 16m Spatial-Hash Grid Geometry ---
  const cellSizeM = SPATIAL_HASH_CELL_SIZE_M
  const invCellSize = 1.0 / cellSizeM
  const gridPadM = 64.0
  const gridMinX = -world.HALF_WORLD_W - gridPadM
  const gridMinZ = -world.HALF_WORLD_D - gridPadM
  const gridCols = Math.max(4, Math.ceil((world.WORLD_WIDTH_M + gridPadM * 2) * invCellSize))
  const gridRows = Math.max(4, Math.ceil((world.WORLD_DEPTH_M + gridPadM * 2) * invCellSize))
  const numCells = gridCols * gridRows

  const clampCol = (x: number): number => {
    const c = Math.floor((x - gridMinX) * invCellSize)
    return c < 0 ? 0 : c >= gridCols ? gridCols - 1 : c
  }

  const clampRow = (z: number): number => {
    const r = Math.floor((z - gridMinZ) * invCellSize)
    return r < 0 ? 0 : r >= gridRows ? gridRows - 1 : r
  }

  // --- 2. Pre-Index Zero-GC Road Segments & Elevated Road Deck Spans from `world.roads` ---
  const roadList = Object.values(world.roads ?? {})
  const hasWorldRoads = roadList.length > 0
  const damCrestBbox = world.roads?.dam_crest_road?.bbox ?? null

  let roadSegCount = 0
  for (let i = 0; i < roadList.length; i++) {
    const sLen = roadList[i].samples.length
    if (sLen >= 2) roadSegCount += sLen - 1
  }

  const rSegAx = new Float64Array(roadSegCount)
  const rSegAz = new Float64Array(roadSegCount)
  const rSegVx = new Float64Array(roadSegCount)
  const rSegVz = new Float64Array(roadSegCount)
  const rSegInvL2 = new Float64Array(roadSegCount)
  const rSegY0 = new Float64Array(roadSegCount)
  const rSegY1 = new Float64Array(roadSegCount)
  const rSegDeckHalfW = new Float64Array(roadSegCount)
  const rSegSafeHalfW = new Float64Array(roadSegCount)
  const rSegOnDeck = new Uint8Array(roadSegCount)
  const rSegStamp = new Uint32Array(roadSegCount)

  const roadCellHead = new Int32Array(numCells).fill(-1)
  let roadNodeCap = Math.max(64, roadSegCount * 4)
  let roadNodeSegIdx = new Int32Array(roadNodeCap)
  let roadNodeNext = new Int32Array(roadNodeCap)
  let roadNodeCount = 0

  let segCursor = 0
  for (let rIdx = 0; rIdx < roadList.length; rIdx++) {
    const rd = roadList[rIdx]
    const sArr = rd.samples
    const deckHalfW = rd.flatHalfW + 0.5
    const safeHalfW = Math.min(rd.flatHalfW, 5.4)
    const reach = Math.max(deckHalfW, safeHalfW)
    for (let i = 0; i < sArr.length - 1; i++) {
      const s0 = sArr[i]
      const s1 = sArr[i + 1]
      const vx = s1.x - s0.x
      const vz = s1.z - s0.z
      const l2 = vx * vx + vz * vz
      const idx = segCursor++
      rSegAx[idx] = s0.x
      rSegAz[idx] = s0.z
      rSegVx[idx] = vx
      rSegVz[idx] = vz
      rSegInvL2[idx] = l2 > 1e-8 ? 1.0 / l2 : 0.0
      rSegY0[idx] = s0.y
      rSegY1[idx] = s1.y
      rSegDeckHalfW[idx] = deckHalfW
      rSegSafeHalfW[idx] = safeHalfW
      rSegOnDeck[idx] = s0.onDeck || s1.onDeck ? 1 : 0

      const minX = (s0.x < s1.x ? s0.x : s1.x) - reach
      const maxX = (s0.x > s1.x ? s0.x : s1.x) + reach
      const minZ = (s0.z < s1.z ? s0.z : s1.z) - reach
      const maxZ = (s0.z > s1.z ? s0.z : s1.z) + reach
      const c0 = clampCol(minX)
      const c1 = clampCol(maxX)
      const r0 = clampRow(minZ)
      const r1 = clampRow(maxZ)
      for (let row = r0; row <= r1; row++) {
        const rowOff = row * gridCols
        for (let col = c0; col <= c1; col++) {
          if (roadNodeCount >= roadNodeCap) {
            roadNodeCap *= 2
            roadNodeSegIdx = growInt32(roadNodeSegIdx, roadNodeCap)
            roadNodeNext = growInt32(roadNodeNext, roadNodeCap)
          }
          const cell = rowOff + col
          const nIdx = roadNodeCount++
          roadNodeSegIdx[nIdx] = idx
          roadNodeNext[nIdx] = roadCellHead[cell]
          roadCellHead[cell] = nIdx
        }
      }
    }
  }

  // --- 3. Static OBB & Circle Spatial-Hash Storage (Zero-GC SoA) ---
  let staticCap = Math.max(128, (options.staticColliders?.length ?? 0) + 64)
  let staticCount = 0
  let sKind = new Uint8Array(staticCap)
  let sCx = new Float64Array(staticCap)
  let sCz = new Float64Array(staticCap)
  let sCos = new Float64Array(staticCap)
  let sSin = new Float64Array(staticCap)
  let sHx = new Float64Array(staticCap)
  let sHz = new Float64Array(staticCap)
  let sRadius = new Float64Array(staticCap)
  let sBottomY = new Float64Array(staticCap)
  let sTopY = new Float64Array(staticCap)
  let sMinX = new Float64Array(staticCap)
  let sMinZ = new Float64Array(staticCap)
  let sMaxX = new Float64Array(staticCap)
  let sMaxZ = new Float64Array(staticCap)
  let sStamp = new Uint32Array(staticCap)
  const sId: string[] = []
  const sTag: Array<string | null> = []

  const staticCellHead = new Int32Array(numCells).fill(-1)
  let staticNodeCap = staticCap * 4
  let staticNodeColIdx = new Int32Array(staticNodeCap)
  let staticNodeNext = new Int32Array(staticNodeCap)
  let staticNodeCount = 0

  const ensureStaticCap = (needed: number): void => {
    if (needed <= staticCap) return
    const nextCap = Math.max(needed, staticCap * 2)
    sKind = growUint8(sKind, nextCap)
    sCx = growFloat64(sCx, nextCap)
    sCz = growFloat64(sCz, nextCap)
    sCos = growFloat64(sCos, nextCap)
    sSin = growFloat64(sSin, nextCap)
    sHx = growFloat64(sHx, nextCap)
    sHz = growFloat64(sHz, nextCap)
    sRadius = growFloat64(sRadius, nextCap)
    sBottomY = growFloat64(sBottomY, nextCap)
    sTopY = growFloat64(sTopY, nextCap)
    sMinX = growFloat64(sMinX, nextCap)
    sMinZ = growFloat64(sMinZ, nextCap)
    sMaxX = growFloat64(sMaxX, nextCap)
    sMaxZ = growFloat64(sMaxZ, nextCap)
    sStamp = growUint32(sStamp, nextCap)
    staticCap = nextCap
  }

  const insertStaticIntoGrid = (idx: number, minX: number, minZ: number, maxX: number, maxZ: number): void => {
    const c0 = clampCol(minX)
    const c1 = clampCol(maxX)
    const r0 = clampRow(minZ)
    const r1 = clampRow(maxZ)
    for (let row = r0; row <= r1; row++) {
      const rowOff = row * gridCols
      for (let col = c0; col <= c1; col++) {
        if (staticNodeCount >= staticNodeCap) {
          staticNodeCap *= 2
          staticNodeColIdx = growInt32(staticNodeColIdx, staticNodeCap)
          staticNodeNext = growInt32(staticNodeNext, staticNodeCap)
        }
        const cell = rowOff + col
        const nIdx = staticNodeCount++
        staticNodeColIdx[nIdx] = idx
        staticNodeNext[nIdx] = staticCellHead[cell]
        staticCellHead[cell] = nIdx
      }
    }
  }

  const registerStaticCollider = (spec: WorldStaticColliderInput): void => {
    ensureStaticCap(staticCount + 1)
    const idx = staticCount++
    const bottomY = spec.bottomY !== undefined ? spec.bottomY : -Infinity
    const topY = spec.topY !== undefined ? spec.topY : Infinity
    sId[idx] = spec.id
    sTag[idx] = spec.tag ?? null
    sCx[idx] = spec.x
    sCz[idx] = spec.z
    sBottomY[idx] = bottomY
    sTopY[idx] = topY
    sStamp[idx] = 0

    if (spec.kind === 'circle') {
      const r = Math.max(0.02, spec.radiusM ?? 0.35)
      sKind[idx] = COLLIDER_KIND_CIRCLE
      sCos[idx] = 1.0
      sSin[idx] = 0.0
      sHx[idx] = r
      sHz[idx] = r
      sRadius[idx] = r
      sMinX[idx] = spec.x - r
      sMinZ[idx] = spec.z - r
      sMaxX[idx] = spec.x + r
      sMaxZ[idx] = spec.z + r
    } else {
      const hx = Math.max(0.02, spec.halfExtentsXZ?.[0] ?? 0.5)
      const hz = Math.max(0.02, spec.halfExtentsXZ?.[1] ?? 0.5)
      const cos = Math.cos(spec.yawRad)
      const sin = Math.sin(spec.yawRad)
      // World AABB of rotated local [-hx..hx, -hz..hz] under Three.js R_y(yawRad):
      // dx = lx * cos + lz * sin, dz = -lx * sin + lz * cos
      const extX = Math.abs(cos) * hx + Math.abs(sin) * hz
      const extZ = Math.abs(sin) * hx + Math.abs(cos) * hz
      sKind[idx] = COLLIDER_KIND_OBB
      sCos[idx] = cos
      sSin[idx] = sin
      sHx[idx] = hx
      sHz[idx] = hz
      sRadius[idx] = Math.hypot(hx, hz)
      sMinX[idx] = spec.x - extX
      sMinZ[idx] = spec.z - extZ
      sMaxX[idx] = spec.x + extX
      sMaxZ[idx] = spec.z + extZ
    }
    insertStaticIntoGrid(idx, sMinX[idx], sMinZ[idx], sMaxX[idx], sMaxZ[idx])
  }

  const registerStaticCircle = (
    x: number,
    z: number,
    radiusM: number,
    bottomY = -Infinity,
    topY = Infinity,
    id?: string,
    tag = 'foliage_trunk',
  ): void => {
    registerStaticCollider({
      id: id ?? `static_circle_${staticCount}`,
      kind: 'circle',
      x,
      z,
      yawRad: 0,
      radiusM,
      bottomY,
      topY,
      tag,
    })
  }

  if (options.staticColliders && options.staticColliders.length > 0) {
    for (let i = 0; i < options.staticColliders.length; i++) {
      registerStaticCollider(options.staticColliders[i])
    }
  } else if (options.placedStructures && options.placedStructures.length > 0) {
    const fallback = buildFallbackCollidersFromStructures(options.placedStructures)
    for (let i = 0; i < fallback.length; i++) {
      registerStaticCollider(fallback[i])
    }
  }

  // --- 4. Per-Frame Dynamic Circle Spatial-Hash Storage (100% Zero-GC) ---
  let dynCap = 128
  let dynCount = 0
  let dCx = new Float64Array(dynCap)
  let dCz = new Float64Array(dynCap)
  let dRadius = new Float64Array(dynCap)
  let dBottomY = new Float64Array(dynCap)
  let dTopY = new Float64Array(dynCap)
  let dStamp = new Uint32Array(dynCap)
  const dId: string[] = []
  const dTag: Array<string | null> = []

  const dynCellHead = new Int32Array(numCells).fill(-1)
  const dynCellTouchedFlag = new Uint8Array(numCells)
  let dynTouchedCells = new Int32Array(512)
  let dynTouchedCount = 0
  let dynNodeCap = 512
  let dynNodeColIdx = new Int32Array(dynNodeCap)
  let dynNodeNext = new Int32Array(dynNodeCap)
  let dynNodeCount = 0

  const beginDynamicFrame = (): void => {
    for (let i = 0; i < dynTouchedCount; i++) {
      const cell = dynTouchedCells[i]
      dynCellHead[cell] = -1
      dynCellTouchedFlag[cell] = 0
    }
    dynTouchedCount = 0
    dynCount = 0
    dynNodeCount = 0
  }

  const pushDynamicCircle = (
    x: number,
    z: number,
    radiusM: number,
    id?: string,
    tag?: string,
    bottomY = -Infinity,
    topY = Infinity,
  ): void => {
    if (radiusM <= 0 || !Number.isFinite(x) || !Number.isFinite(z)) return
    if (dynCount >= dynCap) {
      const nextCap = dynCap * 2
      dCx = growFloat64(dCx, nextCap)
      dCz = growFloat64(dCz, nextCap)
      dRadius = growFloat64(dRadius, nextCap)
      dBottomY = growFloat64(dBottomY, nextCap)
      dTopY = growFloat64(dTopY, nextCap)
      dStamp = growUint32(dStamp, nextCap)
      dynCap = nextCap
    }
    const idx = dynCount++
    const r = Math.max(0.02, radiusM)
    dCx[idx] = x
    dCz[idx] = z
    dRadius[idx] = r
    dBottomY[idx] = bottomY
    dTopY[idx] = topY
    dStamp[idx] = 0
    dId[idx] = id ?? `dyn_circle_${idx}`
    dTag[idx] = tag ?? null

    const c0 = clampCol(x - r)
    const c1 = clampCol(x + r)
    const r0 = clampRow(z - r)
    const r1 = clampRow(z + r)
    for (let row = r0; row <= r1; row++) {
      const rowOff = row * gridCols
      for (let col = c0; col <= c1; col++) {
        const cell = rowOff + col
        if (dynCellTouchedFlag[cell] === 0) {
          dynCellTouchedFlag[cell] = 1
          if (dynTouchedCount >= dynTouchedCells.length) {
            dynTouchedCells = growInt32(dynTouchedCells, dynTouchedCells.length * 2)
          }
          dynTouchedCells[dynTouchedCount++] = cell
        }
        if (dynNodeCount >= dynNodeCap) {
          dynNodeCap *= 2
          dynNodeColIdx = growInt32(dynNodeColIdx, dynNodeCap)
          dynNodeNext = growInt32(dynNodeNext, dynNodeCap)
        }
        const nIdx = dynNodeCount++
        dynNodeColIdx[nIdx] = idx
        dynNodeNext[nIdx] = dynCellHead[cell]
        dynCellHead[cell] = nIdx
      }
    }
  }

  // --- 5. Zero-GC Surface-Height & Deck Layer Disambiguation ---
  let queryStamp = 1
  const nextStamp = (): number => {
    queryStamp = (queryStamp + 1) >>> 0
    if (queryStamp === 0) {
      rSegStamp.fill(0)
      sStamp.fill(0)
      dStamp.fill(0)
      queryStamp = 1
    }
    return queryStamp
  }

  // Pre-allocated scratch buffers & output registers for zero-GC surface queries
  const _deckYScratch = new Float64Array(24)
  const _elevDeckScratch = new Float64Array(24)
  let _evalSurfaceY = 0.0
  let _evalOnDeck = false
  let _evalOnRoad = false

  const evaluateSurfaceInternal = (x: number, z: number, refY?: number): void => {
    const baseTerrainY = sampleRenderedTerrainHeight
      ? sampleRenderedTerrainHeight(x, z)
      : world.getTerrainHeight(x, z)

    let deckCount = 0
    for (let i = 0; i < walkableDecks.length; i++) {
      const dy = walkableDecks[i].sampleSurfaceY(x, z)
      if (dy !== null && Number.isFinite(dy) && deckCount < _deckYScratch.length) {
        _deckYScratch[deckCount++] = dy
      }
    }
    const customDeckCount = deckCount

    // Query pre-indexed road segments in the single 16m cell containing (x, z)
    let onRoad = false
    let bestRoadDeckDist2 = Infinity
    let bestRoadDeckY = 0.0
    let foundRoadDeck = false

    if (hasWorldRoads) {
      const cell = clampRow(z) * gridCols + clampCol(x)
      let node = roadCellHead[cell]
      const stamp = nextStamp()
      while (node !== -1) {
        const seg = roadNodeSegIdx[node]
        node = roadNodeNext[node]
        if (rSegStamp[seg] === stamp) continue
        rSegStamp[seg] = stamp

        const ax = rSegAx[seg]
        const az = rSegAz[seg]
        const vx = rSegVx[seg]
        const vz = rSegVz[seg]
        const invL2 = rSegInvL2[seg]
        let t = 0.0
        if (invL2 > 0.0) {
          t = ((x - ax) * vx + (z - az) * vz) * invL2
          if (t < 0.0) t = 0.0
          else if (t > 1.0) t = 1.0
        }
        const dx = x - (ax + vx * t)
        const dz = z - (az + vz * t)
        const d2 = dx * dx + dz * dz

        const safeHalfW = rSegSafeHalfW[seg]
        if (d2 <= safeHalfW * safeHalfW) {
          onRoad = true
        }
        if (rSegOnDeck[seg] === 1) {
          const deckHalfW = rSegDeckHalfW[seg]
          if (d2 <= deckHalfW * deckHalfW && d2 < bestRoadDeckDist2) {
            bestRoadDeckDist2 = d2
            bestRoadDeckY = rSegY0[seg] + (rSegY1[seg] - rSegY0[seg]) * t
            foundRoadDeck = true
          }
        }
      }

      // Check 3D CFRD Dam Crest concrete cap where heightLut is recessed 0.24m below DAM_CREST_Y
      if (
        !foundRoadDeck &&
        damCrestBbox !== null &&
        x >= damCrestBbox[0] &&
        z >= damCrestBbox[1] &&
        x <= damCrestBbox[2] &&
        z <= damCrestBbox[3]
      ) {
        const walkH = world.getWalkableHeight(x, z)
        const rawDemH = world.getTerrainHeight(x, z)
        if (walkH > rawDemH + 0.02) {
          bestRoadDeckY = walkH
          foundRoadDeck = true
          onRoad = true
        }
      }
    } else {
      // Synthetic mock world fallback when `world.roads` is empty
      const walkH = world.getWalkableHeight(x, z)
      const rawDemH = world.getTerrainHeight(x, z)
      if (Math.abs(walkH - rawDemH) > 0.05) {
        bestRoadDeckY = walkH
        foundRoadDeck = true
      }
    }

    if (foundRoadDeck && deckCount < _deckYScratch.length) {
      // Only add coarse worldModel road deck height if no precise 3D walkableDeck already covers this layer
      let supersededBy3dDeck = false
      for (let i = 0; i < customDeckCount; i++) {
        if (Math.abs(_deckYScratch[i] - bestRoadDeckY) <= 3.8) {
          supersededBy3dDeck = true
          break
        }
      }
      if (!supersededBy3dDeck) {
        _deckYScratch[deckCount++] = bestRoadDeckY
      }
    }

    if (deckCount === 0) {
      _evalSurfaceY = baseTerrainY
      _evalOnDeck = false
      _evalOnRoad = onRoad
      return
    }

    const isWater = world.isReservoirWater(x, z) || world.isTailraceWater(x, z)

    // Partition decks into:
    //  - Ground-attached plinths / approach slabs (`dy <= baseTerrainY + UNDERPASS_MIN_HEADROOM_M` when dry,
    //    or `dy <= waterSurfaceY + 1.4` at shallow piers/footbridges? No: over water, ANY walkable deck is `onDeck = true`!)
    //  - True overhead spans with walkable clearance underneath (`dy > baseTerrainY + UNDERPASS_MIN_HEADROOM_M`)
    let groundLayerY = baseTerrainY
    let groundLayerIsDeck = false
    let elevCount = 0

    for (let i = 0; i < deckCount; i++) {
      const dy = _deckYScratch[i]
      if (!isWater && dy >= baseTerrainY - 0.5 && dy <= baseTerrainY + UNDERPASS_MIN_HEADROOM_M) {
        if (dy > groundLayerY || !groundLayerIsDeck) {
          if (dy >= groundLayerY - 0.15) {
            groundLayerY = Math.max(groundLayerY, dy)
            groundLayerIsDeck = true
          }
        }
      } else if (isWater && dy <= baseTerrainY + UNDERPASS_MIN_HEADROOM_M) {
        if (!groundLayerIsDeck || dy > groundLayerY) {
          groundLayerY = dy
          groundLayerIsDeck = true
        }
      } else {
        _elevDeckScratch[elevCount++] = dy
      }
    }

    const hasRefY = refY !== undefined && Number.isFinite(refY)
    if (!hasRefY) {
      // Default top-down query: select highest valid walkable surface
      let bestY = groundLayerY
      let bestIsDeck = groundLayerIsDeck
      for (let i = 0; i < elevCount; i++) {
        if (_elevDeckScratch[i] > bestY || (isWater && !bestIsDeck)) {
          bestY = _elevDeckScratch[i]
          bestIsDeck = true
        }
      }
      _evalSurfaceY = bestY
      _evalOnDeck = bestIsDeck
      _evalOnRoad = onRoad
      return
    }

    // `refY` is supplied: disambiguate between ground/underpass and overhead spans
    let bestElevY = 0.0
    let bestElevDiff = Infinity
    for (let i = 0; i < elevCount; i++) {
      const dy = _elevDeckScratch[i]
      // Reachable if character is within step/snap tolerance of the deck OR airborne above it (jumping on bridge)
      if (Math.abs(dy - refY) <= OVERHEAD_DECK_SNAP_TOLERANCE_M || refY >= dy - 1.6) {
        const diff = Math.abs(dy - refY)
        if (diff < bestElevDiff) {
          bestElevDiff = diff
          bestElevY = dy
        }
      }
    }

    if (isWater && !groundLayerIsDeck) {
      // Underlying terrain is submerged riverbed/reservoir floor: only reachable elevated deck is walkable
      if (bestElevDiff < Infinity) {
        _evalSurfaceY = bestElevY
        _evalOnDeck = true
      } else {
        _evalSurfaceY = baseTerrainY
        _evalOnDeck = false
      }
      _evalOnRoad = onRoad
      return
    }

    // Both `groundLayerY` and any reachable `bestElevY` are physically walkable layers; pick closest to `refY`
    const groundDiff = Math.abs(groundLayerY - refY)
    if (bestElevDiff < groundDiff) {
      _evalSurfaceY = bestElevY
      _evalOnDeck = true
    } else {
      _evalSurfaceY = groundLayerY
      _evalOnDeck = groundLayerIsDeck
    }
    _evalOnRoad = onRoad
  }

  const sampleTrueWalkableSurfaceY = (x: number, z: number, refY?: number): number => {
    evaluateSurfaceInternal(x, z, refY)
    return _evalSurfaceY
  }

  // --- 6. Zero-GC Collider Overlap Measurement & Iterative Pushout ---
  let _pushX = 0.0
  let _pushZ = 0.0
  let _pushHitId: string | null = null
  let _pushHitTag: string | null = null
  let _pushBestPen = 0.0

  const measureMaxPenetration = (
    px: number,
    pz: number,
    footY: number,
    radiusM: number,
    ignoreObstacleId: string | null,
  ): number => {
    if (radiusM <= 0) return 0.0
    const charBottomY = footY + FOOT_SOLE_VERTICAL_CLEARANCE_M
    const charTopY = footY + characterHeightM
    const c0 = clampCol(px - radiusM)
    const c1 = clampCol(px + radiusM)
    const r0 = clampRow(pz - radiusM)
    const r1 = clampRow(pz + radiusM)
    const stamp = nextStamp()
    let maxPen = 0.0

    for (let row = r0; row <= r1; row++) {
      const rowOff = row * gridCols
      for (let col = c0; col <= c1; col++) {
        const cell = rowOff + col

        let sNode = staticCellHead[cell]
        while (sNode !== -1) {
          const idx = staticNodeColIdx[sNode]
          sNode = staticNodeNext[sNode]
          if (sStamp[idx] === stamp) continue
          sStamp[idx] = stamp
          if (charTopY <= sBottomY[idx] || charBottomY >= sTopY[idx]) continue
          if (ignoreObstacleId !== null && sId[idx] === ignoreObstacleId) continue

          if (sKind[idx] === COLLIDER_KIND_CIRCLE) {
            const cr = sRadius[idx] + radiusM
            const dx = px - sCx[idx]
            const dz = pz - sCz[idx]
            const d2 = dx * dx + dz * dz
            if (d2 < cr * cr) {
              const pen = cr - Math.sqrt(d2)
              if (pen > maxPen) maxPen = pen
            }
          } else {
            const dx = px - sCx[idx]
            const dz = pz - sCz[idx]
            const cos = sCos[idx]
            const sin = sSin[idx]
            const lx = dx * cos - dz * sin
            const lz = dx * sin + dz * cos
            const hx = sHx[idx]
            const hz = sHz[idx]
            if (Math.abs(lx) >= hx + radiusM || Math.abs(lz) >= hz + radiusM) continue
            const qx = lx < -hx ? -hx : lx > hx ? hx : lx
            const qz = lz < -hz ? -hz : lz > hz ? hz : lz
            const dlx = lx - qx
            const dlz = lz - qz
            const d2 = dlx * dlx + dlz * dlz
            if (d2 < radiusM * radiusM) {
              const pen =
                d2 > 1e-12
                  ? radiusM - Math.sqrt(d2)
                  : Math.min(hx - Math.abs(lx), hz - Math.abs(lz)) + radiusM
              if (pen > maxPen) maxPen = pen
            }
          }
        }

        let dNode = dynCellHead[cell]
        while (dNode !== -1) {
          const idx = dynNodeColIdx[dNode]
          dNode = dynNodeNext[dNode]
          if (dStamp[idx] === stamp) continue
          dStamp[idx] = stamp
          if (charTopY <= dBottomY[idx] || charBottomY >= dTopY[idx]) continue
          if (ignoreObstacleId !== null && dId[idx] === ignoreObstacleId) continue

          const cr = dRadius[idx] + radiusM
          const dx = px - dCx[idx]
          const dz = pz - dCz[idx]
          const d2 = dx * dx + dz * dz
          if (d2 < cr * cr) {
            const pen = cr - Math.sqrt(d2)
            if (pen > maxPen) maxPen = pen
          }
        }
      }
    }

    return maxPen
  }

  /**
   * Runs 3 zero-GC Gauss-Seidel overlap resolution iterations against static OBBs/circles
   * and per-frame dynamic circles for silky-smooth wall & corner sliding.
   */
  const resolveColliderOverlaps3Iter = (
    startX: number,
    startZ: number,
    candX: number,
    candZ: number,
    footY: number,
    radiusM: number,
    ignoreObstacleId: string | null,
  ): void => {
    let px = candX
    let pz = candZ
    _pushHitId = null
    _pushHitTag = null
    _pushBestPen = 0.0

    if (radiusM <= 0) {
      _pushX = px
      _pushZ = pz
      return
    }

    const charBottomY = footY + FOOT_SOLE_VERTICAL_CLEARANCE_M
    const charTopY = footY + characterHeightM

    for (let iter = 0; iter < 3; iter++) {
      let movedInIter = false
      const reach = radiusM + 0.05
      const c0 = clampCol(px - reach)
      const c1 = clampCol(px + reach)
      const r0 = clampRow(pz - reach)
      const r1 = clampRow(pz + reach)
      const stamp = nextStamp()

      for (let row = r0; row <= r1; row++) {
        const rowOff = row * gridCols
        for (let col = c0; col <= c1; col++) {
          const cell = rowOff + col

          // 1. Static OBB & Circle Colliders
          let sNode = staticCellHead[cell]
          while (sNode !== -1) {
            const idx = staticNodeColIdx[sNode]
            sNode = staticNodeNext[sNode]
            if (sStamp[idx] === stamp) continue
            sStamp[idx] = stamp
            if (charTopY <= sBottomY[idx] || charBottomY >= sTopY[idx]) continue
            if (ignoreObstacleId !== null && sId[idx] === ignoreObstacleId) continue

            if (sKind[idx] === COLLIDER_KIND_CIRCLE) {
              const cx = sCx[idx]
              const cz = sCz[idx]
              const combinedR = sRadius[idx] + radiusM
              const dx = px - cx
              const dz = pz - cz
              const d2 = dx * dx + dz * dz
              if (d2 >= combinedR * combinedR) continue

              let pen: number
              if (d2 > 1e-12) {
                const d = Math.sqrt(d2)
                pen = combinedR - d
                const scale = (pen + PUSHOUT_SKIN_EPS_M) / d
                px += dx * scale
                pz += dz * scale
              } else {
                const adx = startX - cx
                const adz = startZ - cz
                const ad = Math.hypot(adx, adz)
                const nx = ad > 1e-9 ? adx / ad : -1.0
                const nz = ad > 1e-9 ? adz / ad : 0.0
                pen = combinedR
                px = cx + nx * (combinedR + PUSHOUT_SKIN_EPS_M)
                pz = cz + nz * (combinedR + PUSHOUT_SKIN_EPS_M)
              }
              movedInIter = true
              if (pen > _pushBestPen || _pushHitId === null) {
                if (pen > _pushBestPen) _pushBestPen = pen
                _pushHitId = sId[idx]
                _pushHitTag = sTag[idx]
              }
            } else {
              const ox = sCx[idx]
              const oz = sCz[idx]
              const cos = sCos[idx]
              const sin = sSin[idx]
              const hx = sHx[idx]
              const hz = sHz[idx]
              const dx = px - ox
              const dz = pz - oz
              const lx = dx * cos - dz * sin
              const lz = dx * sin + dz * cos
              if (Math.abs(lx) >= hx + radiusM || Math.abs(lz) >= hz + radiusM) continue

              // Approach-side local coordinates at start of sub-step prevent back-side pop-through
              const dx0 = startX - ox
              const dz0 = startZ - oz
              const lx0 = dx0 * cos - dz0 * sin
              const lz0 = dx0 * sin + dz0 * cos

              const qx = lx < -hx ? -hx : lx > hx ? hx : lx
              const qz = lz < -hz ? -hz : lz > hz ? hz : lz
              const dlx = lx - qx
              const dlz = lz - qz
              const d2 = dlx * dlx + dlz * dlz
              if (d2 >= radiusM * radiusM) continue

              let deltaLx = 0.0
              let deltaLz = 0.0
              let pen = 0.0

              if (d2 > 1e-12) {
                const d = Math.sqrt(d2)
                pen = radiusM - d
                const scale = (pen + PUSHOUT_SKIN_EPS_M) / d
                deltaLx = dlx * scale
                deltaLz = dlz * scale
              } else {
                // Circle center is inside OBB [-hx..hx, -hz..hz]; push out toward entry face
                const penX = hx - Math.abs(lx)
                const penZ = hz - Math.abs(lz)
                if (penX <= penZ) {
                  const signX =
                    lx0 <= -hx ? -1.0 : lx0 >= hx ? 1.0 : lx < 0.0 || (lx === 0.0 && lx0 <= 0.0) ? -1.0 : 1.0
                  const targetLx = signX * (hx + radiusM + PUSHOUT_SKIN_EPS_M)
                  deltaLx = targetLx - lx
                  pen = Math.abs(deltaLx)
                } else {
                  const signZ =
                    lz0 <= -hz ? -1.0 : lz0 >= hz ? 1.0 : lz < 0.0 || (lz === 0.0 && lz0 <= 0.0) ? -1.0 : 1.0
                  const targetLz = signZ * (hz + radiusM + PUSHOUT_SKIN_EPS_M)
                  deltaLz = targetLz - lz
                  pen = Math.abs(deltaLz)
                }
              }

              px += deltaLx * cos + deltaLz * sin
              pz += -deltaLx * sin + deltaLz * cos
              movedInIter = true
              if (pen > _pushBestPen || _pushHitId === null) {
                if (pen > _pushBestPen) _pushBestPen = pen
                _pushHitId = sId[idx]
                _pushHitTag = sTag[idx]
              }
            }
          }

          // 2. Per-Frame Dynamic Circle Obstacles (Villagers, Artisans, Fauna, Scooters)
          let dNode = dynCellHead[cell]
          while (dNode !== -1) {
            const idx = dynNodeColIdx[dNode]
            dNode = dynNodeNext[dNode]
            if (dStamp[idx] === stamp) continue
            dStamp[idx] = stamp
            if (charTopY <= dBottomY[idx] || charBottomY >= dTopY[idx]) continue
            if (ignoreObstacleId !== null && dId[idx] === ignoreObstacleId) continue

            const cx = dCx[idx]
            const cz = dCz[idx]
            const combinedR = dRadius[idx] + radiusM
            const dx = px - cx
            const dz = pz - cz
            const d2 = dx * dx + dz * dz
            if (d2 >= combinedR * combinedR) continue

            let pen: number
            if (d2 > 1e-12) {
              const d = Math.sqrt(d2)
              pen = combinedR - d
              const scale = (pen + PUSHOUT_SKIN_EPS_M) / d
              px += dx * scale
              pz += dz * scale
            } else {
              const adx = startX - cx
              const adz = startZ - cz
              const ad = Math.hypot(adx, adz)
              const nx = ad > 1e-9 ? adx / ad : -1.0
              const nz = ad > 1e-9 ? adz / ad : 0.0
              pen = combinedR
              px = cx + nx * (combinedR + PUSHOUT_SKIN_EPS_M)
              pz = cz + nz * (combinedR + PUSHOUT_SKIN_EPS_M)
            }
            movedInIter = true
            if (pen > _pushBestPen || _pushHitId === null) {
              if (pen > _pushBestPen) _pushBestPen = pen
              _pushHitId = dId[idx]
              _pushHitTag = dTag[idx]
            }
          }
        }
      }

      if (!movedInIter) break
    }

    _pushX = px
    _pushZ = pz
  }

  // --- 7. Environmental Surface Walkability Check (Bounds, Water, Spillway Chute, Cliffs) ---
  const isEnvironmentWalkableAfterEval = (x: number, z: number, radiusM: number): boolean => {
    const margin = Math.max(worldBorderMarginM, radiusM)
    if (
      x < -world.HALF_WORLD_W + margin ||
      x > world.HALF_WORLD_W - margin ||
      z < -world.HALF_WORLD_D + margin ||
      z > world.HALF_WORLD_D - margin
    ) {
      return false
    }

    const surfY = _evalSurfaceY
    const onDeck = _evalOnDeck
    const onRoad = _evalOnRoad

    if (!onDeck) {
      if (world.isReservoirWater(x, z) || world.isTailraceWater(x, z)) {
        const waterY = world.getWaterSurfaceY(x, z)
        if (!(onRoad && waterY !== null && surfY >= waterY + 0.15)) {
          return false
        }
      }

      // Exclude the concrete ski-jump spillway chute whitewater trough
      const sp = world.spillwayProfile
      if (sp) {
        const rxCh = x - sp.weirCenter[0]
        const rzCh = z - sp.weirCenter[1]
        const sCh = rxCh * sp.flowDir[0] + rzCh * sp.flowDir[1]
        const lCh = Math.abs(rxCh * sp.weirAxisDir[0] + rzCh * sp.weirAxisDir[1])
        if (sCh > 6.5 && sCh < sp.chuteLengthM + 22.0 && lCh < 29.0) {
          return false
        }
      }

      if (!onRoad && world.getTerrainSlope(x, z) > MAX_WALKABLE_TERRAIN_SLOPE) {
        return false
      }
    }

    return true
  }

  const hasColliderOverlap = (
    x: number,
    z: number,
    radiusM = 0.42,
    refY?: number,
    ignoreObstacleId: string | null = null,
  ): boolean => {
    const effR = Math.max(0, radiusM)
    evaluateSurfaceInternal(x, z, refY)
    if (measureMaxPenetration(x, z, _evalSurfaceY, effR, ignoreObstacleId) > PENETRATION_TOLERANCE_M) {
      return true
    }
    if (refY !== undefined && Number.isFinite(refY)) {
      return measureMaxPenetration(x, z, refY, effR, ignoreObstacleId) > PENETRATION_TOLERANCE_M
    }
    return false
  }

  const isCapsulePointWalkable = (
    x: number,
    z: number,
    radiusM = 0.42,
    refY?: number,
  ): boolean => {
    const effR = Math.max(0, radiusM)
    evaluateSurfaceInternal(x, z, refY)
    if (!isEnvironmentWalkableAfterEval(x, z, effR)) {
      return false
    }
    const maxPen = measureMaxPenetration(x, z, _evalSurfaceY, effR, null)
    return maxPen <= PENETRATION_TOLERANCE_M
  }

  const isCapsuleSegmentWalkable = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    radiusM = 0.42,
    refStartY?: number,
  ): boolean => {
    const effR = Math.max(0, radiusM)
    const dist = Math.hypot(bx - ax, bz - az)
    if (dist < 0.05) {
      return isCapsulePointWalkable(bx, bz, effR, refStartY)
    }
    const sampleStepM = Math.max(0.22, Math.min(0.42, Math.max(0.18, effR) * 0.92))
    const steps = Math.max(1, Math.ceil(dist / sampleStepM))
    let prevY = sampleTrueWalkableSurfaceY(ax, az, refStartY)

    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const px = ax + (bx - ax) * t
      const pz = az + (bz - az) * t
      evaluateSurfaceInternal(px, pz, prevY)
      if (!isEnvironmentWalkableAfterEval(px, pz, effR)) {
        return false
      }
      const py = _evalSurfaceY
      if (Math.abs(py - prevY) > maxStepHeightDeltaM) {
        return false
      }
      if (measureMaxPenetration(px, pz, py, effR, null) > PENETRATION_TOLERANCE_M) {
        return false
      }
      prevY = py
    }
    return true
  }

  // --- 8. Zero-GC Sub-Stepped Capsule Movement & Wall/Shoreline Sliding ---
  const tryValidSubStepCandidate = (
    subStartX: number,
    subStartY: number,
    subStartZ: number,
    originX: number,
    originY: number,
    originZ: number,
    rawCandX: number,
    rawCandZ: number,
    effR: number,
    initPen: number,
    ignoreObstacleId: string | null,
  ): boolean => {
    resolveColliderOverlaps3Iter(subStartX, subStartZ, rawCandX, rawCandZ, subStartY, effR, ignoreObstacleId)
    const rx = _pushX
    const rz = _pushZ

    evaluateSurfaceInternal(rx, rz, subStartY)
    if (!isEnvironmentWalkableAfterEval(rx, rz, effR)) {
      return false
    }

    const ry = _evalSurfaceY
    if (Math.abs(ry - subStartY) > maxStepHeightDeltaM) {
      return false
    }

    // Prevent scaling sheer multi-substep walls while allowing normal <= 42% road/hillside grades
    const horizFromOrigin = Math.hypot(rx - originX, rz - originZ)
    const maxCumulativeRise = Math.max(maxStepHeightDeltaM, horizFromOrigin * 0.44)
    if (Math.abs(ry - originY) > maxCumulativeRise) {
      return false
    }

    const finalPen = measureMaxPenetration(rx, rz, ry, effR, ignoreObstacleId)
    if (finalPen > PENETRATION_TOLERANCE_M && !(initPen > PENETRATION_TOLERANCE_M && finalPen < initPen - 1e-5)) {
      return false
    }

    return true
  }

  const resolveCapsuleMoveZeroGC = (
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetZ: number,
    capsuleRadiusM: number,
    outResult: CapsuleMoveResult,
    ignoreObstacleId: string | null = null,
  ): boolean => {
    const effR = Math.max(0, capsuleRadiusM)
    const totalDx = targetX - curX
    const totalDz = targetZ - curZ
    const totalDist = Math.hypot(totalDx, totalDz)

    const groundedStartY = sampleTrueWalkableSurfaceY(curX, curZ, curY)
    const startRefY = Math.abs(curY - groundedStartY) <= 1.65 ? groundedStartY : curY

    // Anti-tunneling sub-step ceiling (`<= 0.28m <= 0.35m` and `< 0.65 * r` for thin 0.22m parapets)
    const maxSubStep = Math.min(MAX_CAPSULE_SUBSTEP_M, Math.max(0.05, effR > 0 ? effR * 0.65 : MAX_CAPSULE_SUBSTEP_M))
    const numSubSteps = totalDist > 1e-7 ? Math.max(1, Math.ceil(totalDist / maxSubStep)) : 1
    const stepDx = totalDist > 1e-7 ? totalDx / numSubSteps : 0.0
    const stepDz = totalDist > 1e-7 ? totalDz / numSubSteps : 0.0

    let subX = curX
    let subY = startRefY
    let subZ = curZ
    let recordedHitId: string | null = null
    let recordedHitTag: string | null = null
    let envBlocked = false

    for (let step = 0; step < numSubSteps; step++) {
      const initPen = measureMaxPenetration(subX, subZ, subY, effR, ignoreObstacleId)
      const candX = subX + stepDx
      const candZ = subZ + stepDz

      if (
        tryValidSubStepCandidate(
          subX,
          subY,
          subZ,
          curX,
          startRefY,
          curZ,
          candX,
          candZ,
          effR,
          initPen,
          ignoreObstacleId,
        )
      ) {
        if (_pushHitId !== null && recordedHitId === null) {
          recordedHitId = _pushHitId
          recordedHitTag = _pushHitTag
        }
        subX = _pushX
        subY = _evalSurfaceY
        subZ = _pushZ
        continue
      }

      // Preserve collider contact metadata even when direct pushout hit water/cliff/corner
      if (_pushHitId !== null && recordedHitId === null) {
        recordedHitId = _pushHitId
        recordedHitTag = _pushHitTag
      }
      envBlocked = true

      if (totalDist <= 1e-7) {
        break
      }

      // Try symmetric pairs of shoreline / cliff / deck-edge deflection angles:
      // oblique approaches slide smoothly along the single valid side, while pure 90° head-on
      // impacts against an edge stop cleanly instead of crab-walking sideways.
      const subLen = Math.hypot(stepDx, stepDz)
      const baseAng = Math.atan2(stepDz, stepDx)
      let deflected = false

      for (let k = 0; k < SHORELINE_DEFLECTION_HALF_ANGLES_RAD.length; k++) {
        const deltaAng = SHORELINE_DEFLECTION_HALF_ANGLES_RAD[k]
        const scale = Math.max(0.35, Math.cos(deltaAng))
        const stepR = subLen * scale

        const posAng = baseAng + deltaAng
        const posOk = tryValidSubStepCandidate(
          subX,
          subY,
          subZ,
          curX,
          startRefY,
          curZ,
          subX + Math.cos(posAng) * stepR,
          subZ + Math.sin(posAng) * stepR,
          effR,
          initPen,
          ignoreObstacleId,
        )
        const posX = _pushX
        const posY = _evalSurfaceY
        const posZ = _pushZ
        const posHitId = _pushHitId
        const posHitTag = _pushHitTag

        const negAng = baseAng - deltaAng
        const negOk = tryValidSubStepCandidate(
          subX,
          subY,
          subZ,
          curX,
          startRefY,
          curZ,
          subX + Math.cos(negAng) * stepR,
          subZ + Math.sin(negAng) * stepR,
          effR,
          initPen,
          ignoreObstacleId,
        )

        if (posOk && !negOk) {
          if (posHitId !== null && recordedHitId === null) {
            recordedHitId = posHitId
            recordedHitTag = posHitTag
          }
          subX = posX
          subY = posY
          subZ = posZ
          deflected = true
          break
        }
        if (negOk && !posOk) {
          if (_pushHitId !== null && recordedHitId === null) {
            recordedHitId = _pushHitId
            recordedHitTag = _pushHitTag
          }
          subX = _pushX
          subY = _evalSurfaceY
          subZ = _pushZ
          deflected = true
          break
        }
        if (posOk && negOk) {
          // Symmetric 90° head-on contact with shoreline/edge — halt cleanly without lateral drift
          break
        }
      }

      if (!deflected) {
        break
      }
    }

    const netMoved = Math.hypot(subX - curX, subZ - curZ)
    const moved = netMoved > MIN_MEANINGFUL_MOVE_M
    const blocked = totalDist > MIN_MEANINGFUL_MOVE_M && !moved && (recordedHitId !== null || envBlocked)

    outResult.x = subX
    outResult.y = subY
    outResult.z = subZ
    outResult.blocked = blocked
    outResult.hitObstacleId = recordedHitId
    outResult.hitTag = recordedHitTag
    return moved
  }

  const resolveCapsuleMove = (
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetZ: number,
    radiusM: number,
    out: CapsuleMoveResult,
  ): boolean => resolveCapsuleMoveZeroGC(curX, curY, curZ, targetX, targetZ, radiusM, out, null)

  return {
    cellSizeM,
    getStaticColliderCount: () => staticCount,
    getDynamicColliderCount: () => dynCount,
    registerStaticCircle,
    registerStaticCollider,
    beginDynamicFrame,
    pushDynamicCircle,
    sampleTrueWalkableSurfaceY,
    sampleGroundY: sampleTrueWalkableSurfaceY,
    hasColliderOverlap,
    isCapsulePointWalkable,
    isPointWalkable: isCapsulePointWalkable,
    isCapsuleSegmentWalkable,
    isSegmentWalkable: isCapsuleSegmentWalkable,
    resolveCapsuleMoveZeroGC,
    resolveCapsuleMove,
  }
}

/**
 * Class wrapper around `createWorldCollisionAndSurface` with pre-bound methods so callers can
 * instantiate with `new WorldCollisionAndSurface(opts)` or pass methods directly as callbacks.
 */
export class WorldCollisionAndSurface implements WorldCollisionAndSurfaceSystem {
  readonly cellSizeM: number
  readonly getStaticColliderCount: () => number
  readonly getDynamicColliderCount: () => number
  readonly registerStaticCircle: WorldCollisionAndSurfaceSystem['registerStaticCircle']
  readonly registerStaticCollider: WorldCollisionAndSurfaceSystem['registerStaticCollider']
  readonly beginDynamicFrame: WorldCollisionAndSurfaceSystem['beginDynamicFrame']
  readonly pushDynamicCircle: WorldCollisionAndSurfaceSystem['pushDynamicCircle']
  readonly sampleTrueWalkableSurfaceY: WorldCollisionAndSurfaceSystem['sampleTrueWalkableSurfaceY']
  readonly sampleGroundY: WorldCollisionAndSurfaceSystem['sampleGroundY']
  readonly hasColliderOverlap: WorldCollisionAndSurfaceSystem['hasColliderOverlap']
  readonly isCapsulePointWalkable: WorldCollisionAndSurfaceSystem['isCapsulePointWalkable']
  readonly isPointWalkable: WorldCollisionAndSurfaceSystem['isPointWalkable']
  readonly isCapsuleSegmentWalkable: WorldCollisionAndSurfaceSystem['isCapsuleSegmentWalkable']
  readonly isSegmentWalkable: WorldCollisionAndSurfaceSystem['isSegmentWalkable']
  readonly resolveCapsuleMoveZeroGC: WorldCollisionAndSurfaceSystem['resolveCapsuleMoveZeroGC']
  readonly resolveCapsuleMove: WorldCollisionAndSurfaceSystem['resolveCapsuleMove']

  constructor(options: WorldCollisionAndSurfaceOptions) {
    const sys = createWorldCollisionAndSurface(options)
    this.cellSizeM = sys.cellSizeM
    this.getStaticColliderCount = sys.getStaticColliderCount
    this.getDynamicColliderCount = sys.getDynamicColliderCount
    this.registerStaticCircle = sys.registerStaticCircle
    this.registerStaticCollider = sys.registerStaticCollider
    this.beginDynamicFrame = sys.beginDynamicFrame
    this.pushDynamicCircle = sys.pushDynamicCircle
    this.sampleTrueWalkableSurfaceY = sys.sampleTrueWalkableSurfaceY
    this.sampleGroundY = sys.sampleGroundY
    this.hasColliderOverlap = sys.hasColliderOverlap
    this.isCapsulePointWalkable = sys.isCapsulePointWalkable
    this.isPointWalkable = sys.isPointWalkable
    this.isCapsuleSegmentWalkable = sys.isCapsuleSegmentWalkable
    this.isSegmentWalkable = sys.isSegmentWalkable
    this.resolveCapsuleMoveZeroGC = sys.resolveCapsuleMoveZeroGC
    this.resolveCapsuleMove = sys.resolveCapsuleMove
  }
}
