/**
 * Na Hang 3D Interactive Player Drop & Control System
 *
 * Implements:
 *  1. Curated Named Drop Places across Na Hang (guaranteed walkable & scenic)
 *  2. Bidirectional Reverie Tile `[0..139, 0..99]` <-> Diorama Meter `[-720..720, -560..560]` mapping
 *  3. Terrain, Bridge-Deck, Shoreline, Spillway & Cliff Walkability + Smooth Deflection Sliding
 *  4. Road- & Bridge-Aware Multi-Waypoint Path Planner for Click-to-Walk across rivers/gorges
 *  5. Zero-GC 3D Studio Ghibli Player Rig, Drop Preview Beacon, & Click-to-Walk Waypoint Marker
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import type { LandmarkCategory, NaHangWorldModel, Vec2XZ } from './core/worldTypes'
import { sampleTravelingWindGust, type GhibliShaderUniforms } from './GhibliMaterials'
import {
  NA_HANG_PERSONAS,
  PERSONA_DIORAMA_SCALE,
  SHOE_SOLE_OFFSET_M,
  buildPersonaRig3D,
  createPersonaResourceRegistry,
  disposePersonaResourceRegistry,
  type BuiltPersonaRig,
  type NaHangPersonaDef,
} from './AgentAvatar3D'

export const REVERIE_MAX_TILE_X = 139
export const REVERIE_MAX_TILE_Y = 99

export const PLAYER_WALK_SPEED_MPS = 5.4
export const PLAYER_RUN_SPEED_MPS = 11.6
export const MAX_STEP_HEIGHT_DELTA_M = 2.8

export interface DropPlaceOption {
  id: string
  name: string
  shortName: string
  icon: string
  category: LandmarkCategory
  description: string
  x: number
  y: number
  z: number
  yawRad: number
  camPos: [number, number, number]
}

export interface PlayerStylePreset {
  index: number
  id: string
  label: string
  icon: string
  accentHex: string
  roleHint: string
}

export const PLAYER_STYLE_PRESETS: readonly PlayerStylePreset[] = [
  {
    index: 6,
    id: 'explorer_artist',
    label: 'Valley Explorer',
    icon: '🧭',
    accentHex: KAZUO_OGA_PALETTE.strawOchre,
    roleHint: 'Canvas sun hat & ochre field smock',
  },
  {
    index: 3,
    id: 'cafe_host',
    label: 'Garden Barista',
    icon: '☕',
    accentHex: KAZUO_OGA_PALETTE.richMoss,
    roleHint: 'Moss linen apron & riverside phin tray',
  },
  {
    index: 5,
    id: 'river_skipper',
    label: 'Cove Skipper',
    icon: '🛥️',
    accentHex: KAZUO_OGA_PALETTE.tourBoatTealTrim,
    roleHint: 'Skipper cap & cream-terracotta vest',
  },
  {
    index: 1,
    id: 'tay_artisan',
    label: 'Tày Brocade Artisan',
    icon: '🧶',
    accentHex: KAZUO_OGA_PALETTE.tayIndigo,
    roleHint: 'Hand-dyed indigo tunic & woven basket',
  },
  {
    index: 0,
    id: 'dam_engineer',
    label: 'Dam Engineer',
    icon: '📋',
    accentHex: KAZUO_OGA_PALETTE.lanternAmber,
    roleHint: 'Amber hard hat & inspector vest',
  },
  {
    index: 2,
    id: 'grid_specialist',
    label: '220kV Grid Tech',
    icon: '⚡',
    accentHex: KAZUO_OGA_PALETTE.steelBlueGrey,
    roleHint: 'Switchyard coveralls & insulated meter',
  },
  {
    index: 4,
    id: 'cove_angler',
    label: 'Sông Gâm Angler',
    icon: '🐟',
    accentHex: KAZUO_OGA_PALETTE.bambooJade,
    roleHint: 'Conical nón lá & bamboo fish trap',
  },
  {
    index: 7,
    id: 'valley_sprinter',
    label: 'Pinwheel Walker',
    icon: '🎐',
    accentHex: KAZUO_OGA_PALETTE.terracottaRoof,
    roleHint: 'Red kerchief & spinning wind pinwheel',
  },
]

export interface PlayerCharacterSpec {
  /** Backend character PK if backed by `/api/v1/characters/`, else null */
  characterId?: number | null
  /** Simulation agent ID (usually character name) when inside `/simulate/:id` */
  agentId?: string | null
  name: string
  pronunciatio: string
  styleIndex: number
  traits?: string
  currently?: string
}

export interface WalkablePointResult {
  x: number
  y: number
  z: number
  snapped: boolean
}

// ============================================================================
// Coordinate Conversions (Reverie Logical Tiles <-> Na Hang Diorama Meters)
// ============================================================================
export function worldXZToTile(
  world: Pick<NaHangWorldModel, 'HALF_WORLD_W' | 'HALF_WORLD_D' | 'WORLD_WIDTH_M' | 'WORLD_DEPTH_M'>,
  x: number,
  z: number,
): { x: number; y: number } {
  const u01 = THREE.MathUtils.clamp((x + world.HALF_WORLD_W) / world.WORLD_WIDTH_M, 0, 1)
  const v01 = THREE.MathUtils.clamp((z + world.HALF_WORLD_D) / world.WORLD_DEPTH_M, 0, 1)
  return {
    x: Math.round(u01 * REVERIE_MAX_TILE_X),
    y: Math.round(v01 * REVERIE_MAX_TILE_Y),
  }
}

export function tileToWorldXZ(
  world: Pick<NaHangWorldModel, 'HALF_WORLD_W' | 'HALF_WORLD_D' | 'WORLD_WIDTH_M' | 'WORLD_DEPTH_M'>,
  tileX: number,
  tileY: number,
): Vec2XZ {
  const u01 = THREE.MathUtils.clamp(tileX / REVERIE_MAX_TILE_X, 0, 1)
  const v01 = THREE.MathUtils.clamp(tileY / REVERIE_MAX_TILE_Y, 0, 1)
  return [
    u01 * world.WORLD_WIDTH_M - world.HALF_WORLD_W,
    v01 * world.WORLD_DEPTH_M - world.HALF_WORLD_D,
  ]
}

// ============================================================================
// Walkability, Shoreline Snapping & Smooth Obstacle Deflection
// ============================================================================
const SOLID_HOMESTEAD_IDS = [
  'tay_homestead_west_1',
  'tay_homestead_west_2',
  'tay_homestead_west_3',
  'tay_homestead_west_4',
  'tay_homestead_south_1',
  'tay_homestead_south_2',
  'tay_homestead_south_3',
] as const

/**
 * Evaluates whether `(x, z)` is a safe, dry walkable surface for a foot character,
 * including highway bridges (`gam_river_bridge_span`) and dam crest decks (`spillway_crest_bridge_span`).
 */
export function isPointWalkable(world: NaHangWorldModel, x: number, z: number): boolean {
  const margin = 10
  if (
    x < -world.HALF_WORLD_W + margin ||
    x > world.HALF_WORLD_W - margin ||
    z < -world.HALF_WORLD_D + margin ||
    z > world.HALF_WORLD_D - margin
  ) {
    return false
  }

  const roadHit = world.queryRoadNearest(x, z)
  if (roadHit.corridorId) {
    const rd = world.roads[roadHit.corridorId]
    const safeRoadHalfW = rd ? Math.min(rd.flatHalfW, 5.4) : 4.8
    if (roadHit.distanceM <= safeRoadHalfW) {
      const waterY = world.getWaterSurfaceY(x, z)
      if (
        roadHit.onDeck ||
        waterY === null ||
        world.getWalkableHeight(x, z) >= waterY + 0.15
      ) {
        return true
      }
    }
  }

  // Open water bodies are blocked when not on a bridge deck
  if (world.isReservoirWater(x, z) || world.isTailraceWater(x, z)) {
    return false
  }

  // Block the roaring concrete ski-jump spillway chute interior
  const sp = world.spillwayProfile
  const rxCh = x - sp.weirCenter[0]
  const rzCh = z - sp.weirCenter[1]
  const sCh = rxCh * sp.flowDir[0] + rzCh * sp.flowDir[1]
  const lCh = Math.abs(rxCh * sp.weirAxisDir[0] + rzCh * sp.weirAxisDir[1])
  if (sCh > 6.5 && sCh < sp.chuteLengthM + 22.0 && lCh < 29.0) {
    return false
  }

  // Block sheer karst cliffs
  if (world.getTerrainSlope(x, z) > 1.22) {
    return false
  }

  // Block inner solid walls of Powerhouse turbine hall (while keeping its forecourt deck open)
  const ph = world.landmarks.powerhouse
  const dxPh = x - ph.x
  const dzPh = z - ph.z
  const cosPh = Math.cos(ph.yawRad)
  const sinPh = Math.sin(ph.yawRad)
  const lxPh = Math.abs(dxPh * cosPh - dzPh * sinPh)
  const lzPh = Math.abs(dxPh * sinPh + dzPh * cosPh)
  if (lxPh < 34.0 && lzPh < 13.5) {
    return false
  }

  // Block tight central stilt-house cores while keeping courtyards & gardens open
  for (let i = 0; i < SOLID_HOMESTEAD_IDS.length; i++) {
    const lm = world.landmarks[SOLID_HOMESTEAD_IDS[i]]
    if (Math.hypot(x - lm.x, z - lm.z) < 5.6) {
      return false
    }
  }

  return true
}

/**
 * Resolves any map click or landmark coordinate `(x, z)` onto the nearest clean walkable surface.
 */
export function resolveNearestWalkablePoint(
  world: NaHangWorldModel,
  x: number,
  z: number,
  maxSearchRadiusM = 110,
): WalkablePointResult {
  const clampedX = THREE.MathUtils.clamp(x, -world.HALF_WORLD_W + 12, world.HALF_WORLD_W - 12)
  const clampedZ = THREE.MathUtils.clamp(z, -world.HALF_WORLD_D + 12, world.HALF_WORLD_D - 12)

  if (isPointWalkable(world, clampedX, clampedZ)) {
    return {
      x: clampedX,
      y: world.getWalkableHeight(clampedX, clampedZ),
      z: clampedZ,
      snapped: Math.hypot(clampedX - x, clampedZ - z) > 0.5,
    }
  }

  const angles = 20
  for (let r = 3; r <= maxSearchRadiusM; r += 3.5) {
    for (let k = 0; k < angles; k++) {
      const ang = (k / angles) * Math.PI * 2
      const tx = clampedX + Math.cos(ang) * r
      const tz = clampedZ + Math.sin(ang) * r
      if (isPointWalkable(world, tx, tz)) {
        return {
          x: tx,
          y: world.getWalkableHeight(tx, tz),
          z: tz,
          snapped: true,
        }
      }
    }
  }

  // Ultimate fallback: snap onto nearest road centerline
  const rd = world.queryRoadNearest(clampedX, clampedZ)
  const rx = rd.closestXZ[0]
  const rz = rd.closestXZ[1]
  return {
    x: rx,
    y: world.getWalkableHeight(rx, rz),
    z: rz,
    snapped: true,
  }
}

const DEFLECTION_ANGLES_RAD = [
  0,
  0.38,
  -0.38,
  0.78,
  -0.78,
  1.18,
  -1.18,
  1.45,
  -1.45,
] as const

/**
 * Advances `(curX, curZ)` by `(dx, dz)` while enforcing shoreline/cliff/bridge-parapet collision
 * and smoothly sliding along boundaries instead of snagging.
 */
export function stepWalkableMove(
  world: NaHangWorldModel,
  curX: number,
  curZ: number,
  dx: number,
  dz: number,
  outXZ: Vec2XZ,
): boolean {
  const stepLen = Math.hypot(dx, dz)
  if (stepLen < 1e-6) {
    outXZ[0] = curX
    outXZ[1] = curZ
    return false
  }

  const curY = world.getWalkableHeight(curX, curZ)
  const baseAng = Math.atan2(dz, dx)

  for (let i = 0; i < DEFLECTION_ANGLES_RAD.length; i++) {
    const deltaAng = DEFLECTION_ANGLES_RAD[i]
    const scale = i === 0 ? 1.0 : Math.max(0.35, Math.cos(deltaAng))
    const tryAng = baseAng + deltaAng
    const nx = curX + Math.cos(tryAng) * stepLen * scale
    const nz = curZ + Math.sin(tryAng) * stepLen * scale
    if (!isPointWalkable(world, nx, nz)) continue
    const ny = world.getWalkableHeight(nx, nz)
    // Prevent stepping off the side of a high bridge deck or leaping up sheer walls
    if (Math.abs(ny - curY) > MAX_STEP_HEIGHT_DELTA_M) continue
    outXZ[0] = nx
    outXZ[1] = nz
    return true
  }

  outXZ[0] = curX
  outXZ[1] = curZ
  return false
}

// ============================================================================
// Curated Named Drop Places Across Na Hang
// ============================================================================
export function buildNaHangDropPlaces(world: NaHangWorldModel): DropPlaceOption[] {
  const lm = world.landmarks
  const rawSpecs: Array<{
    id: string
    name: string
    shortName: string
    icon: string
    category: LandmarkCategory
    description: string
    targetXZ: Vec2XZ
    yawRad: number
    camOffset: [number, number, number]
  }> = [
    {
      id: 'la_ca_quan_cafe',
      name: 'La Cà Quán Riverside Café',
      shortName: 'La Cà Quán Café',
      icon: '☕',
      category: 'social_hub',
      description: 'Warm lantern-lit garden café overlooking Sông Gâm',
      targetXZ: [lm.la_ca_quan_cafe.x + 8, lm.la_ca_quan_cafe.z - 8],
      yawRad: -0.6,
      camOffset: [26, 14, -28],
    },
    {
      id: 'gam_river_bridge',
      name: 'Cầu Sông Gâm Highway Bridge',
      shortName: 'Sông Gâm Bridge',
      icon: '🌉',
      category: 'infrastructure',
      description: 'Multi-span bridge deck crossing the emerald Sông Gâm gorge',
      targetXZ: [lm.gam_river_bridge.x, lm.gam_river_bridge.z],
      yawRad: 0.42,
      camOffset: [32, 16, 26],
    },
    {
      id: 'na_hang_camping',
      name: 'Na Hang Riverside Camping',
      shortName: 'Riverside Camping',
      icon: '⛺',
      category: 'social_hub',
      description: 'Sunny riverside glamping meadow near SE bridgehead',
      targetXZ: [lm.na_hang_camping.x + 6, lm.na_hang_camping.z - 6],
      yawRad: 0.5,
      camOffset: [24, 13, -24],
    },
    {
      id: 'cfrd_dam_crest',
      name: 'Đập Thủy Điện Crest Promenade',
      shortName: 'Dam Crest Road',
      icon: '🏗️',
      category: 'hydro_engineering',
      description: 'Monumental 96.5m dam crest overlooking reservoir & valley',
      targetXZ: world.roads.dam_crest_road.samples[Math.floor(world.roads.dam_crest_road.samples.length * 0.42)]
        ? [
            world.roads.dam_crest_road.samples[Math.floor(world.roads.dam_crest_road.samples.length * 0.42)].x,
            world.roads.dam_crest_road.samples[Math.floor(world.roads.dam_crest_road.samples.length * 0.42)].z,
          ]
        : [lm.cfrd_dam.x, lm.cfrd_dam.z],
      yawRad: -0.85,
      camOffset: [-28, 15, 26],
    },
    {
      id: 'se_dam_viewpoint',
      name: 'SE Dam Panoramic Viewpoint',
      shortName: 'Dam Viewpoint',
      icon: '🏔️',
      category: 'social_hub',
      description: 'Stone balustrade overlook above the CFRD dam & island',
      targetXZ: [lm.se_dam_viewpoint.x - 6, lm.se_dam_viewpoint.z - 4],
      yawRad: -1.1,
      camOffset: [26, 15, 24],
    },
    {
      id: 'tay_village',
      name: 'Bản Tày Ven Đồi (Stilt Village)',
      shortName: 'Tày Stilt Village',
      icon: '🏡',
      category: 'vernacular_homestead',
      description: 'Indigo weaving stilt houses along Đường Trần Nhật Duật',
      targetXZ: lm.tay_homestead_west_2.accessXZ,
      yawRad: 0.45,
      camOffset: [26, 14, 24],
    },
    {
      id: 'hao_nam_pier',
      name: 'Bến Thuyền Du Lịch Hào Nam',
      shortName: 'Hào Nam Boat Pier',
      icon: '🛥️',
      category: 'waterfront',
      description: 'Sheltered NW reservoir cove landing for tour boats',
      targetXZ: lm.hao_nam_pier.accessXZ,
      yawRad: 0.72,
      camOffset: [-24, 14, -24],
    },
    {
      id: 'powerhouse_forecourt',
      name: '342 MW Powerhouse Forecourt',
      shortName: 'Powerhouse Deck',
      icon: '⚡',
      category: 'hydro_engineering',
      description: 'Downstream Francis turbine hall forecourt & tailrace deck',
      targetXZ: lm.powerhouse.accessXZ,
      yawRad: -0.3,
      camOffset: [-30, 15, 30],
    },
    {
      id: 'substation_220kv',
      name: 'Trạm Biến Áp 220kV Terrace',
      shortName: '220kV Switchyard',
      icon: '🔌',
      category: 'infrastructure',
      description: 'Southern hillside 220kV switchyard promenade off QL279',
      targetXZ: lm.substation_220kv.accessXZ,
      yawRad: 0.24,
      camOffset: [-28, 15, -26],
    },
    {
      id: 'diem_cau_ca',
      name: 'Điểm Câu Cá SE Cove',
      shortName: 'Fishing Cove',
      icon: '🎣',
      category: 'waterfront',
      description: 'Peaceful reed-lined reservoir angling spot off SE QL279',
      targetXZ: lm.diem_cau_ca_fishing_spot.accessXZ,
      yawRad: -0.35,
      camOffset: [-24, 14, -24],
    },
  ]

  return rawSpecs.map((sp) => {
    const resolved = resolveNearestWalkablePoint(world, sp.targetXZ[0], sp.targetXZ[1], 80)
    const cx = THREE.MathUtils.clamp(resolved.x + sp.camOffset[0], -world.HALF_WORLD_W + 18, world.HALF_WORLD_W - 18)
    const cz = THREE.MathUtils.clamp(resolved.z + sp.camOffset[2], -world.HALF_WORLD_D + 18, world.HALF_WORLD_D - 18)
    const groundAtCam = Math.max(
      world.getWalkableHeight(cx, cz),
      world.getWaterSurfaceY(cx, cz) ?? -Infinity,
    )
    const cy = Math.max(resolved.y + sp.camOffset[1], groundAtCam + 6.5)
    return {
      id: sp.id,
      name: sp.name,
      shortName: sp.shortName,
      icon: sp.icon,
      category: sp.category,
      description: sp.description,
      x: Math.round(resolved.x * 100) / 100,
      y: Math.round(resolved.y * 100) / 100,
      z: Math.round(resolved.z * 100) / 100,
      yawRad: sp.yawRad,
      camPos: [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10, Math.round(cz * 10) / 10],
    }
  })
}

// ============================================================================
// Lightweight Road- & Bridge-Aware Waypoint Graph for Click-to-Walk
// ============================================================================
interface NavGraphNode {
  x: number
  y: number
  z: number
  edges: Array<{ to: number; cost: number }>
}

function isSegmentWalkable(
  world: NaHangWorldModel,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  sampleStepM = 2.6,
): boolean {
  const dist = Math.hypot(bx - ax, bz - az)
  if (dist < 0.25) return isPointWalkable(world, bx, bz)
  const steps = Math.max(1, Math.ceil(dist / sampleStepM))
  let prevY = world.getWalkableHeight(ax, az)
  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    const px = ax + (bx - ax) * t
    const pz = az + (bz - az) * t
    if (!isPointWalkable(world, px, pz)) return false
    const py = world.getWalkableHeight(px, pz)
    if (Math.abs(py - prevY) > MAX_STEP_HEIGHT_DELTA_M) return false
    prevY = py
  }
  return true
}

export interface WalkableNavGraph {
  nodes: NavGraphNode[]
}

export function buildWalkableNavGraph(world: NaHangWorldModel): WalkableNavGraph {
  const nodes: NavGraphNode[] = []
  const roadCorridors = Object.values(world.roads)

  // 1. Sample nodes every ~22m along each road/bridge corridor and link sequential corridor samples
  for (const rd of roadCorridors) {
    const stride = Math.max(1, Math.round(22 / 2.5))
    let prevNodeIdx = -1
    for (let i = 0; i < rd.samples.length; i += stride) {
      const smp = rd.samples[i]
      if (!isPointWalkable(world, smp.x, smp.z)) continue
      const idx = nodes.length
      nodes.push({ x: smp.x, y: world.getWalkableHeight(smp.x, smp.z), z: smp.z, edges: [] })
      if (prevNodeIdx >= 0) {
        const prev = nodes[prevNodeIdx]
        const d = Math.hypot(smp.x - prev.x, smp.z - prev.z)
        nodes[prevNodeIdx].edges.push({ to: idx, cost: d })
        nodes[idx].edges.push({ to: prevNodeIdx, cost: d })
      }
      prevNodeIdx = idx
    }
    // Always include the exact final sample of each corridor so junctions connect cleanly
    const lastSmp = rd.samples[rd.samples.length - 1]
    if (lastSmp && isPointWalkable(world, lastSmp.x, lastSmp.z)) {
      const prev = prevNodeIdx >= 0 ? nodes[prevNodeIdx] : null
      if (!prev || Math.hypot(lastSmp.x - prev.x, lastSmp.z - prev.z) > 3.0) {
        const idx = nodes.length
        nodes.push({
          x: lastSmp.x,
          y: world.getWalkableHeight(lastSmp.x, lastSmp.z),
          z: lastSmp.z,
          edges: [],
        })
        if (prevNodeIdx >= 0 && prev) {
          const d = Math.hypot(lastSmp.x - prev.x, lastSmp.z - prev.z)
          nodes[prevNodeIdx].edges.push({ to: idx, cost: d })
          nodes[idx].edges.push({ to: prevNodeIdx, cost: d })
        }
      }
    }
  }

  // 2. Link cross-corridor junctions where two nodes lie within 42m & walkable segment connects them
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z)
      if (d > 42.0) continue
      if (Math.abs(nodes[i].y - nodes[j].y) > 8.5) continue
      const alreadyLinked = nodes[i].edges.some((e) => e.to === j)
      if (alreadyLinked) continue
      if (isSegmentWalkable(world, nodes[i].x, nodes[i].z, nodes[j].x, nodes[j].z, 2.5)) {
        nodes[i].edges.push({ to: j, cost: d })
        nodes[j].edges.push({ to: i, cost: d })
      }
    }
  }

  return { nodes }
}

/**
 * Computes a clean walkable `[x, z][]` waypoint path from `(startX, startZ)` to `(rawGoalX, rawGoalZ)`.
 * Uses direct line-of-sight when clear, or routes smoothly across Na Hang roads & bridges via Dijkstra.
 */
export function planWalkWaypoints(
  world: NaHangWorldModel,
  navGraph: WalkableNavGraph,
  startX: number,
  startZ: number,
  rawGoalX: number,
  rawGoalZ: number,
): Vec2XZ[] {
  const goal = resolveNearestWalkablePoint(world, rawGoalX, rawGoalZ, 110)

  if (isSegmentWalkable(world, startX, startZ, goal.x, goal.z, 2.5)) {
    return [[goal.x, goal.z]]
  }

  const n = navGraph.nodes.length
  if (n === 0) {
    return [[goal.x, goal.z]]
  }

  // Virtual node `n` = start, `n + 1` = goal
  const total = n + 2
  const startIdx = n
  const goalIdx = n + 1
  const dist = new Float64Array(total).fill(Infinity)
  const prev = new Int32Array(total).fill(-1)
  const visited = new Uint8Array(total)
  dist[startIdx] = 0

  const startLinks: Array<{ to: number; cost: number }> = []
  const goalFromNodeCost = new Float64Array(n).fill(Infinity)

  for (let i = 0; i < n; i++) {
    const nd = navGraph.nodes[i]
    const ds = Math.hypot(nd.x - startX, nd.z - startZ)
    if (ds <= 165 && isSegmentWalkable(world, startX, startZ, nd.x, nd.z, 3.0)) {
      startLinks.push({ to: i, cost: ds })
    }
    const dg = Math.hypot(nd.x - goal.x, nd.z - goal.z)
    if (dg <= 165 && isSegmentWalkable(world, nd.x, nd.z, goal.x, goal.z, 3.0)) {
      goalFromNodeCost[i] = dg
    }
  }

  // Fallback if start or goal is deep in a meadow >165m from a road node: connect to closest 3 nodes
  if (startLinks.length === 0) {
    let bestI = 0
    let bestD = Infinity
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(navGraph.nodes[i].x - startX, navGraph.nodes[i].z - startZ)
      if (d < bestD) {
        bestD = d
        bestI = i
      }
    }
    startLinks.push({ to: bestI, cost: bestD * 1.5 })
  }
  let hasGoalLink = false
  for (let i = 0; i < n; i++) {
    if (goalFromNodeCost[i] < Infinity) {
      hasGoalLink = true
      break
    }
  }
  if (!hasGoalLink) {
    let bestI = 0
    let bestD = Infinity
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(navGraph.nodes[i].x - goal.x, navGraph.nodes[i].z - goal.z)
      if (d < bestD) {
        bestD = d
        bestI = i
      }
    }
    goalFromNodeCost[bestI] = bestD * 1.5
  }

  for (let step = 0; step < total; step++) {
    let u = -1
    let best = Infinity
    for (let i = 0; i < total; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i]
        u = i
      }
    }
    if (u === -1 || u === goalIdx) break
    visited[u] = 1

    if (u === startIdx) {
      for (const e of startLinks) {
        const nd = best + e.cost
        if (nd < dist[e.to]) {
          dist[e.to] = nd
          prev[e.to] = startIdx
        }
      }
    } else if (u < n) {
      for (const e of navGraph.nodes[u].edges) {
        const nd = best + e.cost
        if (nd < dist[e.to]) {
          dist[e.to] = nd
          prev[e.to] = u
        }
      }
      if (goalFromNodeCost[u] < Infinity) {
        const ng = best + goalFromNodeCost[u]
        if (ng < dist[goalIdx]) {
          dist[goalIdx] = ng
          prev[goalIdx] = u
        }
      }
    }
  }

  if (prev[goalIdx] === -1) {
    return [[goal.x, goal.z]]
  }

  const rawPts: Vec2XZ[] = [[goal.x, goal.z]]
  let cur = prev[goalIdx]
  while (cur !== -1 && cur !== startIdx) {
    rawPts.push([navGraph.nodes[cur].x, navGraph.nodes[cur].z])
    cur = prev[cur]
  }
  rawPts.reverse()

  // String-pull redundant intermediate waypoints where direct walkable sightline exists
  const smoothed: Vec2XZ[] = []
  let anchorX = startX
  let anchorZ = startZ
  let idx = 0
  while (idx < rawPts.length) {
    let furthest = idx
    for (let probe = rawPts.length - 1; probe > idx; probe--) {
      if (isSegmentWalkable(world, anchorX, anchorZ, rawPts[probe][0], rawPts[probe][1], 2.5)) {
        furthest = probe
        break
      }
    }
    smoothed.push(rawPts[furthest])
    anchorX = rawPts[furthest][0]
    anchorZ = rawPts[furthest][1]
    idx = furthest + 1
  }

  return smoothed
}

// ============================================================================
// 3D Player Avatar, Ground Beacon & Real-Time Controller
// ============================================================================
function createPlayerBadgeTexture(name: string, pronunciatio: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 104
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(22, 38, 44, 0.92)'
  ctx.strokeStyle = '#f6b94d'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(4, 4, w - 8, h - 8, 44)
  ctx.fill()
  ctx.stroke()

  const shortName = name.length > 22 ? `${name.slice(0, 20)}…` : name
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 27px system-ui, sans-serif'
  ctx.fillStyle = '#fffaf0'
  ctx.fillText(`${pronunciatio} ${shortName}`, w * 0.5, h * 0.38)

  ctx.font = '600 18px system-ui, sans-serif'
  ctx.fillStyle = '#7fe3cf'
  ctx.fillText('YOU • CONTROLLABLE', w * 0.5, h * 0.73)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function buildPersonaDefForPlayer(spec: PlayerCharacterSpec): NaHangPersonaDef {
  const safeIdx = ((spec.styleIndex % NA_HANG_PERSONAS.length) + NA_HANG_PERSONAS.length) % NA_HANG_PERSONAS.length
  const template = NA_HANG_PERSONAS[safeIdx]
  return {
    ...template,
    id: spec.agentId || `player_${spec.characterId ?? 'local'}`,
    name: spec.name.trim() || 'Explorer',
    shortName: spec.name.trim() || 'Explorer',
    pronunciatio: spec.pronunciatio || '🧭',
    currently: spec.currently || 'Exploring Na Hang Valley',
  }
}

export interface PlayerTelemetrySnapshot {
  x: number
  y: number
  z: number
  tileX: number
  tileY: number
  locationLabel: string
  isMoving: boolean
  isRunning: boolean
  hasDestination: boolean
}

export interface NaHangPlayerControllerHandle {
  readonly group: THREE.Group
  readonly navGraph: WalkableNavGraph
  readonly dropPlaces: readonly DropPlaceOption[]
  hasActivePlayer(): boolean
  getPlayerSpec(): PlayerCharacterSpec | null
  getPosition(out: THREE.Vector3): boolean
  getHeadingYaw(): number
  /** Drops / spawns or teleports the player character onto the nearest walkable point around `(x, z)` */
  dropPlayerAt(
    spec: PlayerCharacterSpec,
    x: number,
    z: number,
    yawRad?: number,
  ): WalkablePointResult
  /** Updates live 3D drop-preview ring & light beam during "Pick a Place" mode */
  setDropPreviewPoint(point: { x: number; z: number } | null): WalkablePointResult | null
  /** Sets a click-to-walk target on the map (`run = true` for brisk jog) */
  setWalkDestination(x: number, z: number, run?: boolean): WalkablePointResult | null
  clearWalkDestination(): void
  removePlayer(): void
  /** Zero-GC per-frame update. When `acceptKeyboardInput` is true, WASD/Arrows/Shift/Space move the player. */
  update(
    dtSec: number,
    elapsedSec: number,
    camera: THREE.Camera,
    pressedKeys: ReadonlySet<string>,
    acceptKeyboardInput: boolean,
    windStrength: number,
  ): void
  sampleTelemetry(): PlayerTelemetrySnapshot | null
  dispose(): void
}

const _camFwdXZ = new THREE.Vector3()
const _camRightXZ = new THREE.Vector3()
const _worldUp = new THREE.Vector3(0, 1, 0)
const _stepOutXZ: Vec2XZ = [0, 0]

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  return current + (target - current) * (1.0 - Math.exp(-stiffness * dt))
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  const diff = Math.atan2(Math.sin(targetRad - currentRad), Math.cos(targetRad - currentRad))
  return currentRad + diff * (1.0 - Math.exp(-stiffness * dt))
}

export function createNaHangPlayerController(options: {
  world: NaHangWorldModel
  sharedUniforms?: GhibliShaderUniforms
  onMaterialCreated?: (root: THREE.Object3D) => void
}): NaHangPlayerControllerHandle {
  const { world, sharedUniforms, onMaterialCreated } = options
  const reg = createPersonaResourceRegistry(sharedUniforms)
  const navGraph = buildWalkableNavGraph(world)
  const dropPlaces = buildNaHangDropPlaces(world)

  const group = new THREE.Group()
  group.name = 'na_hang_player_controller'

  // 1. 3D Drop Preview Beacon (shown while picking a place on the map)
  const previewGroup = new THREE.Group()
  previewGroup.name = 'drop_place_preview_beacon'
  previewGroup.visible = false
  const prevOuterGeo = new THREE.RingGeometry(1.15, 1.48, 32)
  prevOuterGeo.rotateX(-Math.PI * 0.5)
  reg.geometries.add(prevOuterGeo)
  const prevOuterMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  reg.basicMaterials.add(prevOuterMat)
  const prevOuterRing = new THREE.Mesh(prevOuterGeo, prevOuterMat)
  prevOuterRing.position.y = 0.08
  previewGroup.add(prevOuterRing)

  const prevBeamGeo = new THREE.CylinderGeometry(0.42, 0.92, 9.5, 20, 1, true)
  prevBeamGeo.translate(0, 4.75, 0)
  reg.geometries.add(prevBeamGeo)
  const prevBeamMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  reg.basicMaterials.add(prevBeamMat)
  const prevBeam = new THREE.Mesh(prevBeamGeo, prevBeamMat)
  previewGroup.add(prevBeam)

  const prevPinGeo = new THREE.ConeGeometry(0.55, 1.25, 6)
  prevPinGeo.rotateX(Math.PI)
  reg.geometries.add(prevPinGeo)
  const prevPinMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
  })
  reg.basicMaterials.add(prevPinMat)
  const prevPin = new THREE.Mesh(prevPinGeo, prevPinMat)
  prevPin.position.y = 3.2
  previewGroup.add(prevPin)
  group.add(previewGroup)

  // 2. 3D Click-to-Walk Destination Marker
  const waypointGroup = new THREE.Group()
  waypointGroup.name = 'player_walk_waypoint_marker'
  waypointGroup.visible = false
  const wpRingGeo = new THREE.RingGeometry(0.52, 0.74, 28)
  wpRingGeo.rotateX(-Math.PI * 0.5)
  reg.geometries.add(wpRingGeo)
  const wpRingMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  reg.basicMaterials.add(wpRingMat)
  const wpRing = new THREE.Mesh(wpRingGeo, wpRingMat)
  wpRing.position.y = 0.06
  waypointGroup.add(wpRing)

  const wpDiamondGeo = new THREE.OctahedronGeometry(0.28, 0)
  reg.geometries.add(wpDiamondGeo)
  const wpDiamondMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
  })
  reg.basicMaterials.add(wpDiamondMat)
  const wpDiamond = new THREE.Mesh(wpDiamondGeo, wpDiamondMat)
  wpDiamond.position.y = 1.15
  waypointGroup.add(wpDiamond)
  group.add(waypointGroup)

  // 3. Player Ground Aura Halo Geometry & Material (reused across character switches)
  const auraOuterGeo = new THREE.RingGeometry(0.54, 0.72, 28)
  auraOuterGeo.rotateX(-Math.PI * 0.5)
  reg.geometries.add(auraOuterGeo)
  const auraOuterMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  })
  reg.basicMaterials.add(auraOuterMat)

  const auraInnerGeo = new THREE.RingGeometry(0.36, 0.46, 24)
  auraInnerGeo.rotateX(-Math.PI * 0.5)
  reg.geometries.add(auraInnerGeo)
  const auraInnerMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  })
  reg.basicMaterials.add(auraInnerMat)

  let activeSpec: PlayerCharacterSpec | null = null
  let builtRig: BuiltPersonaRig | null = null
  let badgeSprite: THREE.Sprite | null = null
  let badgeMat: THREE.SpriteMaterial | null = null
  let badgeTex: THREE.CanvasTexture | null = null
  let auraGroup: THREE.Group | null = null

  let posX = 0
  let posY = 0
  let posZ = 0
  let headingYaw = 0
  let targetYaw = 0
  let gaitBlend = 0
  let runBlend = 0
  let stridePhase = 0
  let gazeYaw = 0

  // Parachute/hop entrance & Spacebar jump physics
  let dropEntranceRemSec = 0
  const dropEntranceDurSec = 0.46
  let jumpOffsetY = 0
  let jumpVelY = 0
  let spaceWasDown = false

  // Click-to-walk queue
  let waypoints: Vec2XZ[] = []
  let waypointIdx = 0
  let walkToRunMode = false
  let isCurrentlyMoving = false
  let isCurrentlyRunning = false

  function rebuildPlayerRig(spec: PlayerCharacterSpec): void {
    if (builtRig) {
      if (builtRig.root.parent) builtRig.root.parent.remove(builtRig.root)
      builtRig = null
    }
    if (badgeTex) {
      badgeTex.dispose()
      badgeTex = null
    }
    if (badgeMat) {
      badgeMat.dispose()
      badgeMat = null
    }

    const personaDef = buildPersonaDefForPlayer(spec)
    const built = buildPersonaRig3D(personaDef, reg)
    onMaterialCreated?.(built.root)

    auraGroup = new THREE.Group()
    auraGroup.position.y = 0.025
    auraGroup.add(new THREE.Mesh(auraOuterGeo, auraOuterMat))
    auraGroup.add(new THREE.Mesh(auraInnerGeo, auraInnerMat))
    built.root.add(auraGroup)

    badgeTex = createPlayerBadgeTexture(spec.name, spec.pronunciatio)
    badgeMat = new THREE.SpriteMaterial({
      ...(badgeTex ? { map: badgeTex } : {}),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      sizeAttenuation: true,
    })
    badgeSprite = new THREE.Sprite(badgeMat)
    badgeSprite.position.set(0, built.scaledHeightM + 0.68, 0)
    badgeSprite.scale.set(3.2, 0.7, 1)
    built.root.add(badgeSprite)

    group.add(built.root)
    builtRig = built
  }

  function dropPlayerAt(
    spec: PlayerCharacterSpec,
    x: number,
    z: number,
    yawRad?: number,
  ): WalkablePointResult {
    const resolved = resolveNearestWalkablePoint(world, x, z, 110)
    const specChanged =
      !activeSpec ||
      activeSpec.name !== spec.name ||
      activeSpec.pronunciatio !== spec.pronunciatio ||
      activeSpec.styleIndex !== spec.styleIndex ||
      activeSpec.agentId !== spec.agentId ||
      activeSpec.characterId !== spec.characterId

    activeSpec = { ...spec }
    if (specChanged || !builtRig) {
      rebuildPlayerRig(activeSpec)
    }

    posX = resolved.x
    posY = resolved.y
    posZ = resolved.z
    if (typeof yawRad === 'number') {
      headingYaw = yawRad
      targetYaw = yawRad
    }
    waypoints = []
    waypointIdx = 0
    waypointGroup.visible = false
    previewGroup.visible = false
    dropEntranceRemSec = dropEntranceDurSec
    jumpOffsetY = 0
    jumpVelY = 0

    if (builtRig) {
      builtRig.root.visible = true
      builtRig.root.position.set(posX, posY + SHOE_SOLE_OFFSET_M + 5.5, posZ)
      builtRig.root.rotation.y = headingYaw
    }
    return resolved
  }

  function setDropPreviewPoint(point: { x: number; z: number } | null): WalkablePointResult | null {
    if (!point) {
      previewGroup.visible = false
      return null
    }
    const resolved = resolveNearestWalkablePoint(world, point.x, point.z, 110)
    previewGroup.visible = true
    previewGroup.position.set(resolved.x, resolved.y, resolved.z)
    return resolved
  }

  function setWalkDestination(x: number, z: number, run = false): WalkablePointResult | null {
    if (!builtRig || !activeSpec) return null
    const resolved = resolveNearestWalkablePoint(world, x, z, 110)
    waypoints = planWalkWaypoints(world, navGraph, posX, posZ, resolved.x, resolved.z)
    waypointIdx = 0
    walkToRunMode = run
    if (waypoints.length > 0) {
      const finalPt = waypoints[waypoints.length - 1]
      const fy = world.getWalkableHeight(finalPt[0], finalPt[1])
      waypointGroup.position.set(finalPt[0], fy, finalPt[1])
      waypointGroup.visible = true
    }
    return resolved
  }

  function clearWalkDestination(): void {
    waypoints = []
    waypointIdx = 0
    waypointGroup.visible = false
  }

  function removePlayer(): void {
    activeSpec = null
    clearWalkDestination()
    previewGroup.visible = false
    if (builtRig) {
      if (builtRig.root.parent) builtRig.root.parent.remove(builtRig.root)
      builtRig = null
    }
  }

  function resolveLocationLabel(x: number, z: number): string {
    let bestName = ''
    let bestD = 92
    for (const lm of Object.values(world.landmarks)) {
      const d = Math.hypot(x - lm.x, z - lm.z)
      if (d < bestD) {
        bestD = d
        bestName = lm.realWorldName.split('(')[0].trim()
      }
    }
    if (bestName) return bestName
    const rd = world.queryRoadNearest(x, z)
    if (rd.corridorId && rd.distanceM < 28) {
      return world.roads[rd.corridorId].name.split('(')[0].trim()
    }
    return 'Na Hang Valley'
  }

  function update(
    rawDtSec: number,
    elapsedSec: number,
    camera: THREE.Camera,
    pressedKeys: ReadonlySet<string>,
    acceptKeyboardInput: boolean,
    windStrength: number,
  ): void {
    const dt = Math.max(0.001, Math.min(0.08, rawDtSec))

    if (previewGroup.visible) {
      prevOuterRing.rotation.z = elapsedSec * 1.1
      const pulse = 1 + Math.sin(elapsedSec * 4.2) * 0.08
      prevOuterRing.scale.setScalar(pulse)
      prevPin.position.y = 3.1 + Math.sin(elapsedSec * 3.8) * 0.35
      prevPin.rotation.y = elapsedSec * 1.8
    }

    if (waypointGroup.visible) {
      const pulse = 1 + Math.sin(elapsedSec * 5.0) * 0.12
      wpRing.scale.setScalar(pulse)
      wpDiamond.position.y = 1.05 + Math.sin(elapsedSec * 4.4) * 0.18
      wpDiamond.rotation.y = elapsedSec * 2.4
    }

    if (!builtRig || !activeSpec) return

    // 1. Directional input (WASD / Arrow keys relative to current camera horizontal heading)
    let moveInX = 0
    let moveInZ = 0
    let shiftHeld = false
    let spaceDown = false

    if (acceptKeyboardInput) {
      if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveInZ += 1
      if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveInZ -= 1
      if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveInX += 1
      if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveInX -= 1
      shiftHeld = pressedKeys.has('shift')
      spaceDown = pressedKeys.has(' ')
    }

    if (spaceDown && !spaceWasDown && jumpOffsetY <= 0.01 && dropEntranceRemSec <= 0) {
      jumpVelY = 6.6
    }
    spaceWasDown = spaceDown

    let desiredDirX = 0
    let desiredDirZ = 0
    let activeSpeed = 0
    isCurrentlyRunning = false

    if (moveInX !== 0 || moveInZ !== 0) {
      // Manual keyboard input cancels click-to-walk destination
      if (waypoints.length > 0) clearWalkDestination()

      camera.getWorldDirection(_camFwdXZ)
      _camFwdXZ.y = 0
      if (_camFwdXZ.lengthSq() > 1e-6) _camFwdXZ.normalize()
      else _camFwdXZ.set(0, 0, -1)
      _camRightXZ.crossVectors(_camFwdXZ, _worldUp).normalize()

      desiredDirX = _camFwdXZ.x * moveInZ + _camRightXZ.x * moveInX
      desiredDirZ = _camFwdXZ.z * moveInZ + _camRightXZ.z * moveInX
      const dirLen = Math.hypot(desiredDirX, desiredDirZ)
      if (dirLen > 1e-5) {
        desiredDirX /= dirLen
        desiredDirZ /= dirLen
      }
      isCurrentlyRunning = shiftHeld
      activeSpeed = shiftHeld ? PLAYER_RUN_SPEED_MPS : PLAYER_WALK_SPEED_MPS
    } else if (waypointIdx < waypoints.length) {
      const wp = waypoints[waypointIdx]
      const dx = wp[0] - posX
      const dz = wp[1] - posZ
      const dist = Math.hypot(dx, dz)
      const reachRadius = waypointIdx < waypoints.length - 1 ? 1.8 : 0.65
      if (dist <= reachRadius) {
        waypointIdx++
        if (waypointIdx >= waypoints.length) {
          clearWalkDestination()
        }
      } else {
        desiredDirX = dx / dist
        desiredDirZ = dz / dist
        isCurrentlyRunning = walkToRunMode || shiftHeld
        const baseSpd = isCurrentlyRunning ? PLAYER_RUN_SPEED_MPS : PLAYER_WALK_SPEED_MPS
        // Smooth deceleration into final target point
        const slowFactor =
          waypointIdx === waypoints.length - 1 ? Math.min(1, Math.max(0.32, dist / 2.8)) : 1
        activeSpeed = baseSpd * slowFactor
      }
    }

    let movedThisFrame = false
    if (activeSpeed > 0.01 && dropEntranceRemSec <= 0.12) {
      const stepDist = activeSpeed * dt
      movedThisFrame = stepWalkableMove(
        world,
        posX,
        posZ,
        desiredDirX * stepDist,
        desiredDirZ * stepDist,
        _stepOutXZ,
      )
      if (movedThisFrame) {
        posX = _stepOutXZ[0]
        posZ = _stepOutXZ[1]
        targetYaw = Math.atan2(desiredDirX, desiredDirZ)
      } else if (waypointIdx < waypoints.length) {
        // Reached shoreline/guardrail boundary during click-to-walk — stop cleanly
        clearWalkDestination()
      }
    }

    isCurrentlyMoving = movedThisFrame
    posY = world.getWalkableHeight(posX, posZ)

    // 2. Drop-in entrance & Jump vertical arcs
    let extraLiftY = 0
    if (dropEntranceRemSec > 0) {
      dropEntranceRemSec = Math.max(0, dropEntranceRemSec - dt)
      const u = dropEntranceRemSec / dropEntranceDurSec // 1 -> 0
      extraLiftY = u * u * 5.8
    } else if (jumpOffsetY > 0 || jumpVelY > 0) {
      jumpOffsetY += jumpVelY * dt
      jumpVelY -= 22.5 * dt
      if (jumpOffsetY <= 0) {
        jumpOffsetY = 0
        jumpVelY = 0
      }
      extraLiftY = jumpOffsetY
    }

    builtRig.root.position.set(posX, posY + SHOE_SOLE_OFFSET_M + extraLiftY, posZ)
    headingYaw = expDampAngle(headingYaw, targetYaw, 10.5, dt)
    builtRig.root.rotation.y = headingYaw

    // 3. Articulated Studio Ghibli Stride, Run Lean & Breathing Animation
    const targetGait = movedThisFrame ? 1.0 : 0.0
    const targetRun = movedThisFrame && isCurrentlyRunning ? 1.0 : 0.0
    gaitBlend = expDamp(gaitBlend, targetGait, 8.5, dt)
    runBlend = expDamp(runBlend, targetRun, 7.5, dt)

    const cadence = 6.8 + runBlend * 5.4
    stridePhase = (stridePhase + dt * cadence * Math.max(0.15, gaitBlend)) % (Math.PI * 2)
    const swingAmp = (0.52 + runBlend * 0.34) * gaitBlend
    const swing = Math.sin(stridePhase) * swingAmp
    const idleBreath = Math.sin(elapsedSec * 2.2) * (1.0 - gaitBlend * 0.65)

    const windDirX = sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = sharedUniforms?.uWindDir.value.y ?? 0.57
    const gust = sampleTravelingWindGust(posX, posZ, elapsedSec, windDirX, windDirZ, windStrength)

    builtRig.legL.rotation.x = swing
    builtRig.legR.rotation.x = -swing
    builtRig.armL.rotation.x = -swing * 0.84 + idleBreath * 0.03
    builtRig.armL.rotation.z = -0.07 - gust * 0.04
    builtRig.armR.rotation.x =
      builtRig.restArmRPitchRad +
      swing * 0.32 +
      (1.0 - gaitBlend) * -0.09 * Math.sin(elapsedSec * 2.6)
    builtRig.armR.rotation.z = builtRig.restArmRRollRad + gust * 0.03

    // Positive-only mid-stride bounce + subtle forward sprint lean
    builtRig.bodyGroup.position.y =
      Math.abs(Math.sin(stridePhase)) * (0.018 + runBlend * 0.016) * gaitBlend
    builtRig.bodyGroup.rotation.x = runBlend * 0.095
    builtRig.bodyGroup.rotation.z = Math.sin(stridePhase) * 0.025 * gaitBlend

    const targetGaze = movedThisFrame ? 0 : Math.sin(elapsedSec * 0.85) * 0.18
    gazeYaw = expDamp(gazeYaw, targetGaze, 4.5, dt)
    builtRig.headPivot.rotation.y = gazeYaw
    builtRig.headPivot.rotation.x = idleBreath * 0.028 - runBlend * 0.04
    builtRig.headPivot.rotation.z = gust * 0.04

    if (builtRig.pinwheelRotor) {
      builtRig.pinwheelRotor.rotation.z += dt * (4.8 + gust * 9.0 + gaitBlend * 5.0 + runBlend * 6.0)
    }
    if (auraGroup) {
      auraGroup.rotation.z = elapsedSec * 0.85
      const s = 1 + Math.sin(elapsedSec * 3.2) * 0.04
      auraGroup.scale.setScalar(s)
    }

    // Distance-adaptive overhead badge scale so player remains easy to spot even from overview height
    if (badgeSprite) {
      const camDist = camera.position.distanceTo(builtRig.root.position)
      const scaleMul = THREE.MathUtils.clamp(camDist / 42, 0.85, 2.8)
      badgeSprite.scale.set(2.9 * scaleMul, 0.64 * scaleMul, 1)
      badgeSprite.position.y =
        builtRig.scaledHeightM + 0.62 + (scaleMul - 1) * 0.35 / PERSONA_DIORAMA_SCALE
    }
  }

  function sampleTelemetry(): PlayerTelemetrySnapshot | null {
    if (!activeSpec || !builtRig) return null
    const tile = worldXZToTile(world, posX, posZ)
    return {
      x: Math.round(posX * 10) / 10,
      y: Math.round(posY * 10) / 10,
      z: Math.round(posZ * 10) / 10,
      tileX: tile.x,
      tileY: tile.y,
      locationLabel: resolveLocationLabel(posX, posZ),
      isMoving: isCurrentlyMoving,
      isRunning: isCurrentlyRunning,
      hasDestination: waypointIdx < waypoints.length,
    }
  }

  function dispose(): void {
    if (badgeTex) badgeTex.dispose()
    if (badgeMat) badgeMat.dispose()
    disposePersonaResourceRegistry(reg)
    group.clear()
    if (group.parent) group.parent.remove(group)
  }

  return {
    group,
    navGraph,
    dropPlaces,
    hasActivePlayer: () => Boolean(activeSpec && builtRig),
    getPlayerSpec: () => (activeSpec ? { ...activeSpec } : null),
    getPosition: (out: THREE.Vector3) => {
      if (!activeSpec || !builtRig) return false
      out.set(posX, posY, posZ)
      return true
    },
    getHeadingYaw: () => headingYaw,
    dropPlayerAt,
    setDropPreviewPoint,
    setWalkDestination,
    clearWalkDestination,
    removePlayer,
    update,
    sampleTelemetry,
    dispose,
  }
}
